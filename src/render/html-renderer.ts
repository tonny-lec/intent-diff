import type {
  DiffHunk,
  DiffLine,
  DiffPacket,
  DiffSide,
  FileDiff,
} from "../domain/diff-types.js";
import type {
  EvidenceAnchor,
  LineComment,
  ReviewDocument,
  RiskItem,
  TopicGroup,
} from "../domain/review-schema.js";
import { CLIENT_SCRIPT } from "./client-script.js";
import { REPORT_CSS } from "./styles.js";

const RISK_RANK: Readonly<Record<RiskItem["severity"], number>> = {
  high: 0,
  medium: 1,
  low: 2,
};

/** Escapes untrusted text for safe insertion into HTML text nodes and attributes. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Serializes JSON for safe embedding inside a `<script type="application/json">` tag. */
export function serializeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

function commentAnchorKey(path: string, side: DiffSide, line: number): string {
  return `${path}\0${side}\0${line}`;
}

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
    .join("");
  return `<div class="evidence-list">${items}</div>`;
}

function renderInlineComments(comments: readonly LineComment[]): string {
  if (comments.length === 0) {
    return "";
  }
  const blocks = comments
    .map((c) => {
      const rangeText =
        c.endLine !== undefined && c.endLine > c.line
          ? `L${c.line}–L${c.endLine}`
          : `L${c.line}`;
      return `<div class="ai-comment" data-kind="${escapeHtml(c.kind)}">
  <div class="ai-comment-head">
    <span class="badge badge-${escapeHtml(c.kind)}">${escapeHtml(c.kind)}</span>
    <span>${escapeHtml(c.side)}:${escapeHtml(rangeText)}</span>
  </div>
  <div class="ai-comment-body">${escapeHtml(c.body)}</div>
</div>`;
    })
    .join("\n");
  return `<tr class="comment-thread-row"><td colspan="4">${blocks}</td></tr>`;
}

function collectMatchingComments(
  filePath: string,
  line: DiffLine,
  commentMap: ReadonlyMap<string, readonly LineComment[]>,
): readonly LineComment[] {
  const result: LineComment[] = [];
  if (line.oldLine !== null) {
    const oldMatches = commentMap.get(
      commentAnchorKey(filePath, "old", line.oldLine),
    );
    if (oldMatches !== undefined) {
      result.push(...oldMatches);
    }
  }
  if (line.newLine !== null) {
    const newMatches = commentMap.get(
      commentAnchorKey(filePath, "new", line.newLine),
    );
    if (newMatches !== undefined) {
      result.push(...newMatches);
    }
  }
  return result;
}

function renderDiffLineRow(
  file: FileDiff,
  line: DiffLine,
  commentMap: ReadonlyMap<string, readonly LineComment[]>,
): string {
  const prefix = line.kind === "add" ? "+" : line.kind === "delete" ? "-" : " ";
  const primarySide: DiffSide = line.newLine !== null ? "new" : "old";
  const primaryNum = line.newLine ?? line.oldLine;
  const rowId = `line-${file.fileId}-${primarySide}-${primaryNum}`;
  const oldAttr =
    line.oldLine !== null ? ` data-old-line="${line.oldLine}"` : "";
  const newAttr =
    line.newLine !== null ? ` data-new-line="${line.newLine}"` : "";
  const contextOldId =
    line.kind === "context"
      ? ` id="${escapeHtml(`line-${file.fileId}-old-${line.oldLine}`)}"`
      : "";

  const row = `<tr id="${escapeHtml(rowId)}" class="diff-row kind-${line.kind}" data-file-id="${escapeHtml(file.fileId)}" data-file-path="${escapeHtml(file.path)}"${oldAttr}${newAttr} data-line-text="${escapeHtml(line.content)}">
  <td class="diff-act"><button type="button" class="line-note-trigger" title="Add line note" aria-label="Add note on line ${primaryNum}">+</button></td>
  <td${contextOldId} class="diff-num">${line.oldLine !== null ? line.oldLine : ""}</td>
  <td class="diff-num">${line.newLine !== null ? line.newLine : ""}</td>
  <td class="diff-code">${escapeHtml(prefix + line.content)}</td>
</tr>`;

  const matchedComments = collectMatchingComments(file.path, line, commentMap);
  const commentRow = renderInlineComments(matchedComments);
  return commentRow.length > 0 ? `${row}\n${commentRow}` : row;
}

function renderHunk(
  file: FileDiff,
  hunk: DiffHunk,
  commentMap: ReadonlyMap<string, readonly LineComment[]>,
): string {
  const rows = hunk.lines
    .map((line) => renderDiffLineRow(file, line, commentMap))
    .join("\n");
  return `<div class="hunk-header">${escapeHtml(hunk.hunkId)} · ${escapeHtml(hunk.header)}</div>
<div class="diff-scroll">
  <table class="diff-table">
    <tbody>
      ${rows}
    </tbody>
  </table>
</div>`;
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

function renderGroupFile(
  groupId: string,
  file: FileDiff,
  hunkIds: readonly string[] | undefined,
  note: string | undefined,
  commentMap: ReadonlyMap<string, readonly LineComment[]>,
  seenFileIds: Set<string>,
): string {
  const pathLabel =
    file.oldPath !== null ? `${file.oldPath} → ${file.path}` : file.path;
  const hunksToRender = selectFileHunks(file, hunkIds);

  const body = file.contentOmitted
    ? `<div class="empty-note">Diff content omitted (${escapeHtml(file.categoryReason)}).</div>`
    : hunksToRender.length === 0
      ? `<div class="empty-note">No textual hunks (mode-only or empty file change).</div>`
      : hunksToRender
          .map((hunk) => renderHunk(file, hunk, commentMap))
          .join("\n");

  const noteBanner =
    note !== undefined && note.trim().length > 0
      ? `<div class="file-note">${escapeHtml(note)}</div>`
      : "";

  const fileIdAttr = seenFileIds.has(file.fileId)
    ? ""
    : `id="file-${escapeHtml(file.fileId)}" `;
  seenFileIds.add(file.fileId);

  return `<details ${fileIdAttr}class="file-block" data-file-section="${escapeHtml(file.path)}" data-file-collapse-key="${escapeHtml(`${groupId}::${file.path}`)}" open>
  <summary class="file-header">
    <div class="file-header-main">
      <span class="file-chevron" aria-hidden="true"></span>
      <strong>${escapeHtml(pathLabel)}</strong>
      <span class="badge">${escapeHtml(file.status)}</span>
      <span class="badge">${escapeHtml(file.category)}</span>
    </div>
    <div>
      <span class="stat-add">+${file.additions}</span>
      <span class="stat-del">-${file.deletions}</span>
    </div>
  </summary>
  ${noteBanner}
  ${body}
</details>`;
}

function renderTopicGroup(
  group: TopicGroup,
  fileByPath: ReadonlyMap<string, FileDiff>,
  commentMap: ReadonlyMap<string, readonly LineComment[]>,
  seenFileIds: Set<string>,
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
        commentMap,
        seenFileIds,
      );
    })
    .join("\n");

  return `<section class="card topic-group" data-group-id="${escapeHtml(group.id)}">
  <div class="card-header">
    <div class="group-title-wrap">
      <span class="order-badge">#${group.order}</span>
      <h3>${escapeHtml(group.title)}</h3>
      <span class="badge badge-${escapeHtml(group.risk)}">risk: ${escapeHtml(group.risk)}</span>
    </div>
    <label class="review-checkbox-label">
      <input type="checkbox" data-group-toggle="${escapeHtml(group.id)}">
      Reviewed
    </label>
  </div>
  <div class="card-body">
    <div>${escapeHtml(group.summary)}</div>
  </div>
  ${filesHtml}
</section>`;
}

/** Renders a self-contained single-file HTML review brief from a DiffPacket and validated ReviewDocument. */
export function renderHtmlReport(
  packet: DiffPacket,
  review: ReviewDocument,
): string {
  const fileByPath = new Map<string, FileDiff>();
  const fileIdByPath = new Map<string, string>();
  for (const file of packet.files) {
    fileByPath.set(file.path, file);
    fileIdByPath.set(file.path, file.fileId);
  }

  const commentMap = new Map<string, LineComment[]>();
  for (const comment of review.comments) {
    const key = commentAnchorKey(comment.path, comment.side, comment.line);
    const list = commentMap.get(key);
    if (list === undefined) {
      commentMap.set(key, [comment]);
    } else {
      list.push(comment);
    }
  }

  const sortedRisks = [...review.risks].sort(
    (a, b) => RISK_RANK[a.severity] - RISK_RANK[b.severity],
  );
  const sortedGroups = [...review.groups].sort((a, b) => a.order - b.order);
  const mechanicalFiles = packet.files.filter(
    (f) => f.category === "mechanical" || f.isBinary,
  );

  const intentRows = review.intents
    .map(
      (intent) => `<tr>
  <td><code>${escapeHtml(intent.id)}</code></td>
  <td>${escapeHtml(intent.statement)}</td>
  <td><span class="badge badge-${escapeHtml(intent.status)}">${escapeHtml(intent.status)}</span></td>
  <td>
    <div>${escapeHtml(intent.rationale)}</div>
    ${renderEvidenceLinks(intent.evidence, fileIdByPath)}
  </td>
  <td>
    <div class="intent-controls">
      <div class="intent-decision-group">
        <button type="button" class="btn btn-sm decision-btn" data-intent-id="${escapeHtml(intent.id)}" data-decision="agreed" aria-pressed="false">Agreed</button>
        <button type="button" class="btn btn-sm decision-btn" data-intent-id="${escapeHtml(intent.id)}" data-decision="needs-fix" aria-pressed="false">Needs Fix</button>
      </div>
      <input type="text" class="inline-input" data-intent-note="${escapeHtml(intent.id)}" placeholder="Optional note...">
    </div>
  </td>
</tr>`,
    )
    .join("\n");

  const risksSection =
    sortedRisks.length > 0
      ? `<section class="card">
  <div class="card-header"><h2>Risks &amp; Unverified Assumptions</h2></div>
  <div class="risk-list">
    ${sortedRisks
      .map(
        (risk) => `<div class="risk-item">
      <div class="risk-item-head">
        <span class="badge badge-${escapeHtml(risk.severity)}">${escapeHtml(risk.severity)}</span>
        <span>${escapeHtml(risk.title)}</span>
      </div>
      <p>${escapeHtml(risk.detail)}</p>
      ${renderEvidenceLinks(risk.evidence, fileIdByPath)}
    </div>`,
      )
      .join("\n")}
  </div>
</section>`
      : "";

  const seenFileIds = new Set<string>();
  const groupsHtml =
    sortedGroups.length > 0
      ? sortedGroups
          .map((g) => renderTopicGroup(g, fileByPath, commentMap, seenFileIds))
          .join("\n")
      : `<section class="card"><div class="card-body"><div class="empty-note">No non-mechanical changes to review.</div></div></section>`;

  const mechanicalSection =
    mechanicalFiles.length > 0
      ? `<section class="card">
  <details class="mechanical-details">
    <summary>Mechanical / Low-Risk Changes (${mechanicalFiles.length} file(s) omitted from reading order)</summary>
    <ul class="mechanical-list">
      ${mechanicalFiles
        .map(
          (f) => `<li>
        <span><strong>${escapeHtml(f.path)}</strong> <span class="badge">${escapeHtml(f.categoryReason)}</span></span>
        <span><span class="stat-add">+${f.additions}</span> <span class="stat-del">-${f.deletions}</span></span>
      </li>`,
        )
        .join("\n")}
    </ul>
  </details>
</section>`
      : "";

  const embeddedPayload = {
    packetHash: packet.packetHash,
    repoName: packet.repoName,
    baseRef: packet.baseRef,
    headRef: packet.headRef,
    intents: review.intents.map((i) => ({
      id: i.id,
      statement: i.statement,
      status: i.status,
    })),
  };

  const workingTreeBadge = packet.includeWorkingTree
    ? `<span class="badge badge-question">+working-tree</span>`
    : "";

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
    } catch {}
  </script>
  <title>intent-diff: ${escapeHtml(packet.repoName)} (${escapeHtml(packet.baseRef)}..${escapeHtml(packet.headRef)})</title>
  <style>${REPORT_CSS}</style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-meta">
      <span class="repo-title">${escapeHtml(packet.repoName)}</span>
      <span class="branch-pill">${escapeHtml(packet.baseRef)} &larr; ${escapeHtml(packet.headRef)}</span>
      ${workingTreeBadge}
      <span class="badge badge-${escapeHtml(review.summary.verdict)}">${escapeHtml(review.summary.verdict)}</span>
      <span class="stat-pill"><span class="stat-add">+${packet.stats.additions}</span> <span class="stat-del">-${packet.stats.deletions}</span> (${packet.stats.totalFiles} files)</span>
      <span id="review-progress" class="stat-pill">0 / ${sortedGroups.length} groups reviewed</span>
    </div>
    <div class="topbar-actions">
      <button id="toggle-all-files-btn" type="button" class="btn">Collapse All Files</button>
      <button id="theme-toggle-btn" type="button" class="btn">Theme</button>
      <button id="open-feedback-btn" type="button" class="btn btn-primary">Copy Feedback for Agent</button>
    </div>
  </header>

  <main class="container">
    <section class="card">
      <div class="card-header">
        <h1>${escapeHtml(review.summary.headline)}</h1>
        <span class="branch-pill">${escapeHtml(packet.mergeBaseCommit.slice(0, 8))}..${escapeHtml(packet.headCommit.slice(0, 8))}</span>
      </div>
      <div class="card-body">
        <p class="summary-overview">${escapeHtml(review.summary.overview)}</p>
      </div>
    </section>

    <section class="card">
      <div class="card-header"><h2>Intent Alignment Matrix</h2></div>
      <div class="diff-scroll">
        <table class="intent-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Stated Intent</th>
              <th>Status</th>
              <th>Rationale &amp; Evidence</th>
              <th>Your Check</th>
            </tr>
          </thead>
          <tbody>
            ${intentRows}
          </tbody>
        </table>
      </div>
    </section>

    ${risksSection}
    ${groupsHtml}
    ${mechanicalSection}
  </main>

  <dialog id="feedback-dialog" closedby="any" aria-labelledby="feedback-dialog-title">
    <div class="dialog-inner">
      <div class="dialog-head">
        <h2 id="feedback-dialog-title">Feedback for Coding Agent</h2>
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

  <script id="intent-diff-data" type="application/json">${serializeJsonForScript(embeddedPayload)}</script>
  <script>${CLIENT_SCRIPT}</script>
</body>
</html>
`;
}
