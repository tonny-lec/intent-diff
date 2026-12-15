import type { EvidenceAnchor, RiskSeverity } from "../domain/anchor-schema.js";
import type {
  AuthorAnnotation,
  AuthorBriefDocument,
  BriefGroup,
} from "../domain/brief-schema.js";
import { hashDocument } from "../domain/brief-schema.js";
import {
  encodeBundleScriptTag,
  type HtmlBundle,
  type PreviousReview,
} from "../domain/bundle-schema.js";
import type { DiffHunk, DiffPacket, FileDiff } from "../domain/diff-types.js";
import { isNonMechanicalFile } from "../domain/file-helpers.js";
import type {
  IntentJudgment,
  ReviewComment,
  ReviewDocument,
  RiskItem,
} from "../domain/review-schema.js";
import type { Verification } from "../verification/schema.js";
import { renderChangeMapSvg } from "./change-map.js";
import { CLIENT_SCRIPT } from "./client-script.js";
import { evidenceView } from "./evidence.js";
import {
  renderChangedFilesSection,
  renderDiffFileSidebar,
  renderDiffstatBar,
  renderFileStats,
  renderStatusBadge,
  renderStatusBreakdownLine,
} from "./file-summary.js";
import { escapeHtml, serializeJsonForScript } from "./html-escape.js";
import { EVIDENCE_CSS, REPORT_CSS } from "./styles.js";

export { escapeHtml, serializeJsonForScript };

export const LARGE_DIFF_FILE_THRESHOLD = 30;
export const LARGE_DIFF_LINE_THRESHOLD = 2000;

export interface RenderHtmlOptions {
  readonly bundleGzipThresholdBytes?: number;
  readonly verification?: Verification;
  readonly previousReviews?: PreviousReview[];
}

const RISK_RANK: Readonly<Record<RiskSeverity, number>> = {
  high: 0,
  medium: 1,
  low: 2,
};

function renderEvidenceLinks(
  evidence: readonly EvidenceAnchor[],
  fileIdByPath: ReadonlyMap<string, string>,
): string {
  if (evidence.length === 0) {
    return "";
  }
  const items = evidence
    .map((anchor) => {
      const fileId = fileIdByPath.get(anchor.path);
      const label =
        anchor.side !== undefined && anchor.line !== undefined
          ? `${anchor.path}:${anchor.side}:${anchor.line}`
          : anchor.path;
      const href =
        fileId !== undefined &&
        anchor.side !== undefined &&
        anchor.line !== undefined
          ? `#line-${fileId}-${anchor.side}-${anchor.line}`
          : fileId !== undefined
            ? `#file-${fileId}`
            : "#";
      const jumpAttrs =
        anchor.side !== undefined && anchor.line !== undefined
          ? `data-jump-path="${escapeHtml(anchor.path)}" data-jump-side="${anchor.side}" data-jump-line="${anchor.line}"`
          : `data-jump-path="${escapeHtml(anchor.path)}"`;
      return `<a class="evidence-link" href="${escapeHtml(href)}" ${jumpAttrs}>${escapeHtml(label)}</a>`;
    })
    .join(" ");
  return `<div class="evidence-list">${items}</div>`;
}

function severityTagClass(severity: RiskSeverity): string {
  if (severity === "high") return "tag-danger";
  if (severity === "medium") return "tag-warn";
  return "";
}

function verdictPillInfo(review: ReviewDocument | undefined): {
  pillClass: string;
  dotClass: string;
  label: string;
} {
  if (review === undefined) {
    return {
      pillClass: "status-dot-label",
      dotClass: "status-dot",
      label: "review pending",
    };
  }
  if (review.verdict === "block") {
    return {
      pillClass: "status-dot-label status-pill-danger",
      dotClass: "status-dot status-dot-danger",
      label: "block",
    };
  }
  if (review.verdict === "needs-attention") {
    return {
      pillClass: "status-dot-label status-pill-warn",
      dotClass: "status-dot status-dot-warn",
      label: "needs-attention",
    };
  }
  return {
    pillClass: "status-dot-label status-pill-ok",
    dotClass: "status-dot status-dot-ok",
    label: "ready",
  };
}

function selectFileHunks(
  file: FileDiff,
  hunkIds?: readonly string[],
): readonly DiffHunk[] {
  if (hunkIds === undefined) {
    return file.hunks;
  }
  const wanted = new Set(hunkIds);
  return file.hunks.filter((h) => wanted.has(h.hunkId));
}

function countAnchoredItemsInHunks<
  T extends { readonly side: string; readonly line: number },
>(
  items: readonly T[] | undefined,
  hunks: readonly DiffHunk[],
  hunkIds: readonly string[] | undefined,
): number {
  if (items === undefined || items.length === 0) {
    return 0;
  }
  if (hunkIds === undefined) {
    return items.length;
  }
  const lineKeys = new Set<string>();
  for (const h of hunks) {
    for (const line of h.lines) {
      if (line.oldLine !== null) {
        lineKeys.add(`old:${line.oldLine}`);
      }
      if (line.newLine !== null) {
        lineKeys.add(`new:${line.newLine}`);
      }
    }
  }
  let count = 0;
  for (const item of items) {
    if (lineKeys.has(`${item.side}:${item.line}`)) {
      count += 1;
    }
  }
  return count;
}

function renderGroupFile(
  groupId: string,
  file: FileDiff,
  hunkIds: readonly string[] | undefined,
  note: string | undefined,
  annotationsByPath: ReadonlyMap<string, readonly AuthorAnnotation[]>,
  commentsByPath: ReadonlyMap<string, readonly ReviewComment[]>,
  seenFileIds: Set<string>,
  isLargeDiff: boolean,
  forFile?: (path: string) => string,
): string {
  const pathLabel =
    file.oldPath !== null ? `${file.oldPath} → ${file.path}` : file.path;
  const hunksToRender = selectFileHunks(file, hunkIds);
  const fileLineCount = hunksToRender.reduce(
    (sum, h) => sum + h.lines.length,
    0,
  );

  const body = file.contentOmitted
    ? `<div class="empty-note">Diff content omitted (${escapeHtml(file.categoryReason)}).</div>`
    : hunksToRender.length === 0
      ? `<div class="empty-note">No textual hunks (mode-only or empty file change).</div>`
      : `<div class="file-diff-mount" data-render-state="idle"></div>`;

  const noteBanner =
    note !== undefined && note.trim().length > 0
      ? `<div class="file-note"><strong>Author Note:</strong> ${escapeHtml(note)}</div>`
      : "";

  const authorCount = countAnchoredItemsInHunks(
    annotationsByPath.get(file.path),
    hunksToRender,
    hunkIds,
  );
  const reviewerCount = countAnchoredItemsInHunks(
    commentsByPath.get(file.path),
    hunksToRender,
    hunkIds,
  );
  const badgeParts: string[] = [];
  if (authorCount > 0) {
    badgeParts.push(
      `<span class="quiet-tag tag-accent">${authorCount} note${authorCount === 1 ? "" : "s"}</span>`,
    );
  }
  if (reviewerCount > 0) {
    badgeParts.push(
      `<span class="quiet-tag tag-warn">${reviewerCount} review</span>`,
    );
  }
  const headerBadges =
    badgeParts.length > 0
      ? `<span class="file-header-badges">${badgeParts.join("")}</span>`
      : "";

  const fileIdAttr = seenFileIds.has(file.fileId)
    ? ""
    : `id="file-${escapeHtml(file.fileId)}" `;
  seenFileIds.add(file.fileId);

  const hunkIdsAttr =
    hunkIds !== undefined
      ? ` data-hunk-ids="${escapeHtml(hunkIds.join(","))}"`
      : "";
  const openAttr = isLargeDiff ? "" : " open";

  return `<details ${fileIdAttr}class="file-block" data-group-id="${escapeHtml(groupId)}" data-file-id="${escapeHtml(file.fileId)}" data-file-section="${escapeHtml(file.path)}" data-file-collapse-key="${escapeHtml(`${groupId}::${file.path}`)}"${hunkIdsAttr} data-line-count="${fileLineCount}"${openAttr}>
  <summary class="file-header">
    <div class="file-header-main">
      <span class="file-chevron" aria-hidden="true"></span>
      ${renderStatusBadge(file.status)}
      <span class="file-header-path"><strong>${escapeHtml(pathLabel)}</strong></span>
      <span class="muted">${escapeHtml(file.status)}</span>
      ${headerBadges}
    </div>
    ${renderFileStats(file)}
  </summary>
  ${forFile?.(file.path) ?? ""}
  ${noteBanner}
  ${body}
</details>`;
}

function renderTopicGroup(
  group: BriefGroup,
  groupRisk: RiskSeverity | undefined,
  hasFinding: boolean,
  hasReviewerComment: boolean,
  hasAuthorAnnotation: boolean,
  fileByPath: ReadonlyMap<string, FileDiff>,
  annotationsByPath: ReadonlyMap<string, readonly AuthorAnnotation[]>,
  commentsByPath: ReadonlyMap<string, readonly ReviewComment[]>,
  seenFileIds: Set<string>,
  isLargeDiff: boolean,
  forFile?: (path: string) => string,
): string {
  const filesHtml = group.files
    .map((ref) => {
      const file = fileByPath.get(ref.path);
      if (file === undefined) {
        return "";
      }
      return renderGroupFile(
        group.id,
        file,
        ref.hunkIds,
        ref.note,
        annotationsByPath,
        commentsByPath,
        seenFileIds,
        isLargeDiff,
        forFile,
      );
    })
    .join("\n");

  const riskBadge =
    groupRisk === undefined
      ? ""
      : groupRisk === "low"
        ? `<span class="muted">low risk</span>`
        : `<span class="quiet-tag ${severityTagClass(groupRisk)}"><span class="status-dot ${groupRisk === "high" ? "status-dot-danger" : "status-dot-warn"}"></span>${escapeHtml(groupRisk)} risk</span>`;

  return `<section class="topic-group" id="group-${escapeHtml(group.id)}" data-group-id="${escapeHtml(group.id)}" data-has-finding="${hasFinding ? "true" : "false"}" data-has-reviewer-comment="${hasReviewerComment ? "true" : "false"}" data-has-author-annotation="${hasAuthorAnnotation ? "true" : "false"}">
  <div class="group-head">
    <div class="group-head-main">
      <span class="group-num">#${group.order}</span>
      <h3>${escapeHtml(group.title)}</h3>
      ${riskBadge}
    </div>
    <label class="review-checkbox-label">
      <input type="checkbox" data-group-toggle="${escapeHtml(group.id)}">
      Reviewed
    </label>
  </div>
  <div class="group-summary">${escapeHtml(group.summary)}</div>
  ${filesHtml}
</section>`;
}

function renderActionNeededSection(
  review: ReviewDocument,
  fileIdByPath: ReadonlyMap<string, string>,
): string {
  const sortedRisks = [...review.risks].sort(
    (a, b) => RISK_RANK[a.severity] - RISK_RANK[b.severity],
  );

  const risksHtml =
    sortedRisks.length > 0
      ? `<div class="compact-list">
  ${sortedRisks
    .map((risk: RiskItem) => {
      const openAttr = risk.severity === "high" ? " open" : "";
      const tagClass = severityTagClass(risk.severity);
      return `<div class="compact-row risk-item" data-risk-id="${escapeHtml(risk.id)}">
  <details class="compact-details"${openAttr}>
    <summary>
      <div class="compact-summary-left">
        <span class="compact-caret">&#9656;</span>
        <span class="quiet-tag ${tagClass}">${escapeHtml(risk.severity)}</span>
        <span class="compact-summary-title">${escapeHtml(risk.id)}: ${escapeHtml(risk.title)}</span>
        ${renderEvidenceLinks(risk.evidence, fileIdByPath)}
      </div>
      <div class="whisper-actions">
        <button type="button" class="whisper-btn triage-btn" data-triage-type="risk" data-triage-id="${escapeHtml(risk.id)}" data-triage="fix" aria-pressed="${risk.severity === "high" ? "true" : "false"}">Fix</button>
        <button type="button" class="whisper-btn triage-btn" data-triage-type="risk" data-triage-id="${escapeHtml(risk.id)}" data-triage="dismiss" aria-pressed="false">Dismiss</button>
      </div>
    </summary>
    <div class="compact-body">
      <div>${escapeHtml(risk.detail)}</div>
    </div>
  </details>
</div>`;
    })
    .join("\n  ")}
</div>`
      : `<div class="muted">No risks flagged by independent review. ${escapeHtml(review.overview)}</div>`;

  const concernCount = review.rubric.filter(
    (r) => r.status === "concern",
  ).length;
  const passCount = review.rubric.filter((r) => r.status === "pass").length;
  const naCount = review.rubric.filter((r) => r.status === "n/a").length;
  const rubricSummaryParts = [
    `${concernCount} concern${concernCount === 1 ? "" : "s"}`,
    `${passCount} pass`,
    ...(naCount > 0 ? [`${naCount} n/a`] : []),
  ];

  const rubricItemsHtml = review.rubric
    .map((entry, idx) => {
      const statusClass =
        entry.status === "concern" ? "quiet-tag tag-danger" : "quiet-tag";
      return `<li>
  <code>${idx + 1}. ${escapeHtml(entry.aspect)}</code>
  <span class="${statusClass}">${escapeHtml(entry.status)}</span>
  <span>${escapeHtml(entry.rationale)}</span>
</li>`;
    })
    .join("\n");

  return `<section id="sec-actions" class="doc-section">
  <div class="section-title-bar">
    <h2 class="doc-h2">Action Needed</h2>
    <span class="doc-hint">${sortedRisks.length} finding(s) · ${escapeHtml(review.verdict)}</span>
  </div>
  ${risksHtml}
  <details class="rubric-disclosure">
    <summary>
      <span>6-Aspect Rubric: ${escapeHtml(rubricSummaryParts.join(" · "))}</span>
      <span>展開 &#9662;</span>
    </summary>
    <ul class="rubric-list">
      ${rubricItemsHtml}
    </ul>
  </details>
</section>`;
}

function renderVerificationListItems(items: readonly string[]): string {
  if (items.length === 0) {
    return `<li class="muted">(none)</li>`;
  }
  return items.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n");
}

function buildIndexMap<T>(
  items: readonly T[],
  keyFn: (item: T) => string,
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyFn(item);
    const list = map.get(key);
    if (list === undefined) {
      map.set(key, [item]);
    } else {
      list.push(item);
    }
  }
  return map;
}

/** Renders a self-contained single-file HTML report (A3 Brief + v2 Code Diff) from DiffPacket, AuthorBrief, and optional ReviewDocument. */
export function renderHtmlReport(
  packet: DiffPacket,
  brief: AuthorBriefDocument,
  briefHash: string,
  review?: ReviewDocument,
  options?: RenderHtmlOptions,
): string {
  const fileByPath = new Map<string, FileDiff>();
  const fileIdByPath = new Map<string, string>();
  for (const file of packet.files) {
    fileByPath.set(file.path, file);
    fileIdByPath.set(file.path, file.fileId);
  }

  const annotationsByPath = buildIndexMap(brief.annotations, (a) => a.path);
  const commentsByPath = buildIndexMap(review?.comments ?? [], (c) => c.path);
  const judgmentByIntent = new Map<string, IntentJudgment>();
  for (const j of review?.intentJudgments ?? []) {
    judgmentByIntent.set(j.intentId, j);
  }
  const groupRiskById = new Map<string, RiskSeverity>();
  for (const gr of review?.groupRisks ?? []) {
    groupRiskById.set(gr.groupId, gr.risk);
  }
  const commentPaths = new Set((review?.comments ?? []).map((c) => c.path));
  const annotationPaths = new Set(brief.annotations.map((a) => a.path));

  const sortedGroups = [...brief.groups].sort((a, b) => a.order - b.order);
  const nonMechanicalFiles = packet.files.filter(isNonMechanicalFile);
  const mechanicalFiles = packet.files.filter((f) => !isNonMechanicalFile(f));
  let totalDiffLines = 0;
  for (const file of nonMechanicalFiles) {
    for (const hunk of file.hunks) {
      totalDiffLines += hunk.lines.length;
    }
  }
  const isLargeDiff =
    nonMechanicalFiles.length > LARGE_DIFF_FILE_THRESHOLD ||
    totalDiffLines > LARGE_DIFF_LINE_THRESHOLD;

  const pill = verdictPillInfo(review);
  const workingTreeBadge = packet.includeWorkingTree
    ? `<span class="quiet-tag tag-accent">+working-tree</span>`
    : "";

  const changeMapSvg = renderChangeMapSvg(
    sortedGroups,
    brief.relations,
    fileByPath,
    review !== undefined ? groupRiskById : undefined,
  );

  const statusBreakdown = renderStatusBreakdownLine(packet.files);
  const changedFilesSection = renderChangedFilesSection(
    packet,
    sortedGroups,
    review,
  );
  const diffSidebarHtml = renderDiffFileSidebar(packet, sortedGroups, review);

  const verification = options?.verification;
  const view = verification
    ? evidenceView(
        verification,
        brief,
        !!review,
        options?.previousReviews ?? [],
        (anchors) => renderEvidenceLinks(anchors, fileIdByPath),
      )
    : undefined;
  const tocItems = [
    `<a class="toc-link is-active" href="#sec-overview">Overview</a>`,
    ...(sortedGroups.length > 0
      ? [`<a class="toc-link" href="#sec-map">Change Map</a>`]
      : []),
    ...(packet.files.length > 0
      ? [
          `<a class="toc-link" href="#sec-files"><span>Changed Files</span><span class="toc-count">${packet.files.length}</span></a>`,
        ]
      : []),
    ...(review !== undefined
      ? [
          `<a class="toc-link" href="#sec-actions"><span>Action Needed</span>${
            review.risks.length > 0
              ? `<span class="toc-badge">${review.risks.length}</span>`
              : ""
          }</a>`,
        ]
      : []),
    `<a class="toc-link" href="#sec-intents">Intents</a>`,
    `<a class="toc-link" href="#sec-decisions">Decisions</a>`,
    view ? "" : `<a class="toc-link" href="#sec-verification">Verification</a>`,
  ].join("\n      ");

  const changeMapSection =
    sortedGroups.length > 0
      ? `<section id="sec-map" class="doc-section">
        <div class="section-title-bar">
          <h2 class="doc-h2">Change Map</h2>
          <span class="doc-hint">クリックで Code Diff へ移動</span>
        </div>
        <div class="figure-svg-wrap">
          ${changeMapSvg}
        </div>
      </section>`
      : "";

  const actionNeededSection =
    review !== undefined ? renderActionNeededSection(review, fileIdByPath) : "";

  const intentRowsHtml = brief.intents
    .map((intent) => {
      const judgment = judgmentByIntent.get(intent.id);
      const statusLabel = judgment !== undefined ? judgment.status : "pending";
      const statusTagClass =
        judgment === undefined
          ? "quiet-tag"
          : judgment.status === "drift"
            ? "quiet-tag tag-danger"
            : judgment.status === "partial" || judgment.status === "unverified"
              ? "quiet-tag tag-warn"
              : "quiet-tag";
      const openByDefault =
        judgment === undefined || judgment.status !== "aligned";

      const allEvidence = [...intent.evidence, ...(judgment?.evidence ?? [])];
      const reviewLine =
        judgment !== undefined
          ? `<div><strong>Review:</strong> ${escapeHtml(judgment.rationale)}</div>`
          : "";

      return `<div class="compact-row">
  <details class="compact-details"${openByDefault ? " open" : ""}>
    <summary>
      <div class="compact-summary-left">
        <span class="compact-caret">&#9656;</span>
        <code>${escapeHtml(intent.id)}</code>
        <span class="${statusTagClass}">${escapeHtml(statusLabel)}</span>
        <span class="compact-summary-title">${escapeHtml(intent.statement)}</span>
        ${renderEvidenceLinks(allEvidence, fileIdByPath)}
      </div>
    </summary>
    <div class="compact-body">
      <div><strong>Author:</strong> ${escapeHtml(intent.authorSummary)}</div>
      ${reviewLine}
      ${view?.forIntent(intent.id) ?? ""}
      <div class="intent-inline-controls">
        <button type="button" class="whisper-btn decision-btn" data-intent-id="${escapeHtml(intent.id)}" data-decision="agreed" aria-pressed="false">Agreed</button>
        <button type="button" class="whisper-btn decision-btn" data-intent-id="${escapeHtml(intent.id)}" data-decision="needs-fix" aria-pressed="false">Needs Fix</button>
        <input type="text" class="inline-input" data-intent-note="${escapeHtml(intent.id)}" placeholder="Optional note...">
      </div>
    </div>
  </details>
</div>`;
    })
    .join("\n");

  const decisionsBodyHtml =
    brief.decisions.length > 0
      ? `<div class="compact-list">
  ${brief.decisions
    .map(
      (d) => `<div class="compact-row">
  <details class="compact-details">
    <summary>
      <div class="compact-summary-left">
        <span class="compact-caret">&#9656;</span>
        <span class="compact-summary-title">${escapeHtml(d.id)}: ${escapeHtml(d.title)}</span>
        <span class="compact-summary-note">— ${escapeHtml(d.choice)}</span>
        ${renderEvidenceLinks(d.evidence, fileIdByPath)}
      </div>
    </summary>
    <div class="compact-body">
      <div><strong>Choice:</strong> ${escapeHtml(d.choice)}</div>
      <div><strong>Why:</strong> ${escapeHtml(d.reason)}</div>
      <div><strong>Alternatives:</strong> ${escapeHtml(d.alternatives)}</div>
    </div>
  </details>
</div>`,
    )
    .join("\n  ")}
</div>`
      : `<div class="muted">${escapeHtml(brief.noDecisionsReason ?? "No architectural decisions recorded.")}</div>`;

  const jumpPillsHtml = sortedGroups
    .map(
      (g) =>
        `<button type="button" class="jump-pill" data-jump-group="${escapeHtml(g.id)}">#${g.order} ${escapeHtml(g.title)}</button>`,
    )
    .join("\n        ");

  const seenFileIds = new Set<string>();
  const groupsHtml =
    sortedGroups.length > 0
      ? sortedGroups
          .map((g) => {
            const gRisk = groupRiskById.get(g.id);
            const hasReviewerComment = g.files.some((ref) =>
              commentPaths.has(ref.path),
            );
            const hasAuthorAnnotation = g.files.some((ref) =>
              annotationPaths.has(ref.path),
            );
            const hasFinding =
              gRisk === "high" || gRisk === "medium" || hasReviewerComment;
            return renderTopicGroup(
              g,
              gRisk,
              hasFinding,
              hasReviewerComment,
              hasAuthorAnnotation,
              fileByPath,
              annotationsByPath,
              commentsByPath,
              seenFileIds,
              isLargeDiff,
              view?.forFile,
            );
          })
          .join("\n")
      : `<section class="topic-group"><div class="empty-note">No non-mechanical changes to review.</div></section>`;

  const mechanicalSection =
    mechanicalFiles.length > 0
      ? `<details class="mechanical-details">
      <summary>Mechanical / Low-Risk Changes (${mechanicalFiles.length} file(s) omitted from reading order)</summary>
      <ul class="mechanical-list">
        ${mechanicalFiles
          .map(
            (f) => `<li data-mechanical-file="${escapeHtml(f.path)}">
          <span class="mechanical-file-main">${renderStatusBadge(f.status)} <strong>${escapeHtml(f.oldPath !== null ? `${f.oldPath} → ${f.path}` : f.path)}</strong> <span class="muted">(${escapeHtml(f.categoryReason)})</span></span>
          <span class="file-stat-wrap"><span class="stat-add">+${f.additions}</span><span class="stat-del">-${f.deletions}</span>${renderDiffstatBar(f.additions, f.deletions)}</span>
        </li>`,
          )
          .join("\n        ")}
      </ul>
    </details>`
      : "";

  const bundlePayload: HtmlBundle = {
    ...(verification
      ? {
          schemaVersion: "2.1" as const,
          verification,
          verificationHash: hashDocument(verification),
          previousReviews: options?.previousReviews ?? [],
        }
      : { schemaVersion: "2.0" as const }),
    packet,
    brief,
    briefHash,
    ...(review !== undefined ? { review } : {}),
  };

  const notes = `        <div class="compact-list">
          <div class="compact-row">
            <div class="verify-heading">
              <span class="status-dot" style="background:var(--accent);"></span>
              <span>Unverified / Assumptions</span>
            </div>
            <ul class="verify-list">
              ${renderVerificationListItems(brief.verification.unverified)}
            </ul>
          </div>
          <div class="compact-row">
            <div class="verify-heading">
              <span class="status-dot status-dot-ok"></span>
              <span>Verified</span>
            </div>
            <ul class="verify-list">
              ${renderVerificationListItems(brief.verification.verified)}
            </ul>
          </div>
        </div>
`;
  const statusSubline =
    review !== undefined
      ? `Author Brief ＋ Independent Review (${escapeHtml(review.verdict)})`
      : "Author Brief（Review Pending — run intent-diff-review in a separate session）";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <script>
    try {
      const saved = localStorage.getItem("intent-diff:color-scheme");
      if (saved === "light" || saved === "dark") {
        document.querySelector('meta[name="color-scheme"]').setAttribute("content", saved);
      }
    } catch {
      // ignore SecurityError under restricted file:// storage
    }
  </script>
  <title>intent-diff: ${escapeHtml(packet.repoName)} (${escapeHtml(packet.baseRef)}..${escapeHtml(packet.headRef)})</title>
  <style>${REPORT_CSS}${view ? EVIDENCE_CSS : ""}</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-left">
      <span class="repo-title">${escapeHtml(packet.repoName)}</span>
      <span class="branch-text">${escapeHtml(packet.baseRef)} &larr; ${escapeHtml(packet.headRef)}</span>
      ${workingTreeBadge}
      <span id="review-state-badge" class="${pill.pillClass}">
        <span class="${pill.dotClass}"></span>
        <span>${escapeHtml(pill.label)}</span>
      </span>
    </div>

    <div class="tab-group" role="tablist" aria-label="Report views">
      <button id="tab-btn-brief" type="button" class="tab-btn" role="tab" aria-selected="true" aria-controls="panel-brief">
        Brief
      </button>
      ${view ? `<button id="tab-btn-evidence" type="button" class="tab-btn" role="tab" aria-selected="false" aria-controls="panel-evidence">Evidence</button>` : ""}
      <button id="tab-btn-diff" type="button" class="tab-btn" role="tab" aria-selected="false" aria-controls="panel-diff">
        Code Diff <span class="tab-count">${nonMechanicalFiles.length} files</span>
      </button>
    </div>

    <div class="topbar-right">
      <button id="theme-toggle-btn" type="button" class="btn btn-subtle">Theme</button>
      <button id="open-feedback-btn" type="button" class="btn btn-primary">Copy Feedback</button>
    </div>
  </header>

  <main id="panel-brief" class="editorial-shell" role="tabpanel" aria-labelledby="tab-btn-brief">
    <nav class="toc-rail" aria-label="Document sections">
      <div class="toc-heading">Contents</div>
      ${tocItems}
    </nav>

    <article class="editorial-doc">
      <section id="sec-overview" class="doc-section">
        <div class="doc-title-row">
          <h1 class="doc-title">${escapeHtml(brief.summary.headline)}</h1>
          <span class="branch-text">${escapeHtml(packet.mergeBaseCommit.slice(0, 8))}..${escapeHtml(packet.headCommit.slice(0, 8))}</span>
        </div>
        <p class="doc-lead">${escapeHtml(brief.summary.overview)}</p>
        <div class="doc-meta-line">
          <span><span class="stat-add">+${packet.stats.additions}</span> <span class="stat-del">-${packet.stats.deletions}</span> (${packet.stats.totalFiles} files)</span>
          ${statusBreakdown.length > 0 ? `<span>·</span>\n          <span>${statusBreakdown}</span>` : ""}
          <span>·</span>
          <span id="brief-progress-text">0 / ${sortedGroups.length} groups reviewed</span>
          <span>·</span>
          <span>${statusSubline}</span>
        </div>
        ${view?.summary ?? ""}
      </section>

      ${changeMapSection}
      ${changedFilesSection}
      ${actionNeededSection}

      <section id="sec-intents" class="doc-section">
        <div class="section-title-bar">
          <h2 class="doc-h2">Intents</h2>
          <span class="doc-hint">${brief.intents.length} intent(s)</span>
        </div>
        <div class="compact-list">
          ${intentRowsHtml}
        </div>
      </section>

      <section id="sec-decisions" class="doc-section">
        <div class="section-title-bar">
          <h2 class="doc-h2">Design Decisions</h2>
          <span class="doc-hint">${brief.decisions.length} decision(s)</span>
        </div>
        ${decisionsBodyHtml}
      </section>

      ${
        view
          ? ""
          : `      <section id="sec-verification" class="doc-section">
        <div class="section-title-bar">
          <h2 class="doc-h2">Verification</h2>
          <span class="doc-hint">Verified: ${brief.verification.verified.length} · Unverified: ${brief.verification.unverified.length}</span>
        </div>
${notes}      </section>`
      }
    </article>
  </main>

  ${view?.panel(notes) ?? ""}
  <main id="panel-diff" class="container-wide hidden-by-tab" role="tabpanel" aria-labelledby="tab-btn-diff" data-large-diff="${isLargeDiff ? "true" : "false"}">
    <div class="diff-toolbar">
      <div class="toolbar-group">
        <button id="toggle-sidebar-btn" type="button" class="btn btn-sm" aria-expanded="true" aria-controls="diff-file-sidebar">Hide Files</button>
        <span class="muted" style="margin-right:2px;">Jump:</span>
        ${jumpPillsHtml}
      </div>
      <div class="toolbar-group">
        <button type="button" class="filter-btn" data-filter="all" aria-pressed="true">All</button>
        <button type="button" class="filter-btn" data-filter="needs-attention" aria-pressed="false">Needs Attention</button>
        <button type="button" class="filter-btn" data-filter="author-only" aria-pressed="false">Author</button>
        <button type="button" class="filter-btn" data-filter="reviewer-only" aria-pressed="false">Reviewer</button>
      </div>
      <div class="toolbar-group">
        <label class="review-checkbox-label"><input type="checkbox" id="hide-reviewed-checkbox"> Hide Reviewed</label>
        <button id="toggle-all-files-btn" type="button" class="btn btn-sm">${isLargeDiff ? "Expand All" : "Collapse All"}</button>
      </div>
    </div>

    <div class="code-search-bar" role="search" aria-label="Search diff code">
      <input id="code-search-input" type="search" class="code-search-input" placeholder="Search code in diff... (Cmd/Ctrl+K)" aria-label="Search code in diff">
      <div class="code-search-scope" role="group" aria-label="Line change filter">
        <button type="button" class="filter-btn code-search-kind-btn" data-code-search-kind="all" aria-pressed="true">All</button>
        <button type="button" class="filter-btn code-search-kind-btn" data-code-search-kind="add" aria-pressed="false">+ Added</button>
        <button type="button" class="filter-btn code-search-kind-btn" data-code-search-kind="delete" aria-pressed="false">- Deleted</button>
      </div>
      <span id="code-search-status" class="code-search-status" role="status"></span>
      <div class="code-search-nav">
        <button id="code-search-prev" type="button" class="btn btn-sm" disabled>Prev</button>
        <button id="code-search-next" type="button" class="btn btn-sm" disabled>Next</button>
        <button id="code-search-toggle-list" type="button" class="btn btn-sm hidden-by-filter" aria-expanded="false">Results</button>
      </div>
    </div>
    <div id="code-search-results" class="code-search-results hidden-by-filter" role="region" aria-label="Code search matches"></div>

    <div id="diff-layout" class="diff-layout">
      ${diffSidebarHtml}
      <div class="diff-main">
        ${groupsHtml}
        ${mechanicalSection}
      </div>
    </div>
  </main>

  <dialog id="feedback-dialog" closedby="any" aria-labelledby="feedback-dialog-title">
    <div class="dialog-inner">
      <div class="dialog-head">
        <h2 id="feedback-dialog-title">Feedback for Implementation Agent</h2>
        <button id="close-feedback-btn" type="button" class="btn btn-sm">Close</button>
      </div>
      <label for="general-note"><strong>General Note</strong></label>
      <textarea id="general-note" class="note-textarea" rows="3" placeholder="Overall instructions or follow-up changes..."></textarea>
      <label for="feedback-markdown"><strong>Structured Markdown Preview</strong></label>
      <textarea id="feedback-markdown" class="feedback-preview" readonly></textarea>
      <div class="dialog-footer">
        <div style="display:flex;align-items:center;gap:10px;">
          <button id="copy-feedback-btn" type="button" class="btn btn-primary">Copy Markdown</button>
          <span id="copy-status" class="copy-status" role="status"></span>
        </div>
        <button id="reset-state-btn" type="button" class="btn">Reset Local State</button>
      </div>
    </div>
  </dialog>

  ${encodeBundleScriptTag(bundlePayload, options?.bundleGzipThresholdBytes)}
  <script>${CLIENT_SCRIPT}</script>
</body>
</html>
`;
}
