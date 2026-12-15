import type { EvidenceAnchor } from "../domain/anchor-schema.js";
import type { AuthorBriefDocument } from "../domain/brief-schema.js";
import { hashDocument } from "../domain/brief-schema.js";
import type { PreviousReview } from "../domain/bundle-schema.js";
import { indexRuns, observations } from "../verification/observations.js";
import { criteriaOf } from "../verification/plan.js";
import type { Criterion, Run, Verification } from "../verification/schema.js";
import { escapeHtml as esc } from "./html-escape.js";

const sources = {
  "user-stated": "ユーザー明示",
  spec: "仕様",
  "existing-test": "既存テスト",
  "agent-inferred": "AI推定",
};
const statuses = {
  completed: "コマンド完了",
  failed: "失敗",
  timeout: "タイムアウト",
  unavailable: "実行不可",
  "output-limit": "出力上限",
  "not-run": "未実行",
  interrupted: "中断",
  imported: "ファイル取込",
};
const number = (n: number) => n.toLocaleString("ja-JP");
const tag = (label: string, color = "") =>
  `<span class="quiet-tag ${color ? `tag-${color}` : ""}">${esc(label)}</span>`;
const open = (c: Criterion, label: string, runId?: string) =>
  `<button type="button" class="ac-link" data-ev-open="${esc(c.id)}"${runId ? ` data-ev-alert="${runId}"` : ""}>${esc(label)}</button>`;
const short = (c: Criterion) => c.id.split("/")[1] ?? c.id;

// Priority controls navigation only. It never sets a human decision.
const indicators = {
  mismatch: ["不一致", "danger"],
  "unknown-target": ["対象版要確認", "danger"],
  failed: ["失敗", "danger"],
  "tests-failed": ["テスト失敗", "danger"],
  timeout: ["タイムアウト", "danger"],
  interrupted: ["中断", "danger"],
  "output-limit": ["出力上限", "danger"],
  unavailable: ["実行不可", "warn"],
  "not-run": ["未実行", "warn"],
  missing: ["証拠不足", "warn"],
  partial: ["一部未照合", "warn"],
  manual: ["目視確認", "warn"],
  matched: ["照合一致", "ok"],
} as const;
function runFacts(v: Verification, run: Run, id: string) {
  const facts = observations(v, run, id);
  const [label, color] = indicators[facts.outcome];
  const rank = Object.keys(indicators).indexOf(facts.outcome);
  const alert = facts.outcome !== "matched" && facts.outcome !== "manual";
  const gaps = facts.gaps.map(({ label, reason }) => {
    const text =
      reason === "missing"
        ? "添付なし"
        : reason === "mismatch"
          ? "ハッシュ不一致"
          : reason === "not-collected"
            ? "未取得"
            : reason;
    return `${label} · ${text}`;
  });
  const observed = facts.observed.map(({ check, label, actual, matches }) => {
    if (!check) return `<div>${esc(label)} · ${number(Number(actual))}件</div>`;
    const metric =
      check.kind === "count"
        ? `${number(check.expected)}件 → ${number(Number(actual))}件`
        : `ID照合 · ${actual}`;
    const inferred =
      check.source === "agent-inferred" ? tag("AI推定による照合", "warn") : "";
    return `<div class="${matches ? "ev-ok" : "ev-danger"}">${esc(label)} · ${esc(metric)}（${matches ? "一致" : "不一致"}）${inferred}</div>`;
  });
  return { ...facts, label, color, rank, alert, gaps, observed };
}

function details(run: Run, criterion: Criterion) {
  const e = run.execution;
  const checks = run.scenario.checks
    .filter((c) => c.criterion === criterion.id)
    .map(
      (c) =>
        `<li>${esc(c.artifact)} · ${c.kind === "count" ? "件数" : `ID (${esc(c.field)})`} · ${sources[c.source]} · ${esc(c.basis)}<br>期待値 ${esc(JSON.stringify(c.expected))}</li>`,
    )
    .join("");
  return `<details class="ac-extra"><summary>検証方法・環境・取得元</summary>
 <div>${esc(criterion.id)} · ${esc(criterion.document ?? "事後定義")} ${esc(criterion.reference ?? "")}</div>
 <ol>${run.scenario.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
 ${checks ? `<ul>${checks}</ul>` : ""}
 <div>${esc(run.scenario.environment)} · ${run.recordedAt} · ${run.id}</div>
 ${
   e.kind === "command"
     ? `<div>${esc(e.cwd)} · ${e.startedAt} · ${e.durationMs} ms · exit ${e.exitCode ?? "—"} ${esc(e.signal ?? "")}</div>
 <pre>${esc(JSON.stringify(e.argv))}</pre><div>実行前 ${e.before ?? "不明"}<br>実行後 ${e.after ?? "不明"}<br>実行後の計画 ${e.planAfter ?? "不明"}</div>${e.omitted ? esc(e.omitted) : ""}`
     : ""
 }
 <div>差分 ${run.packetHash}<br>計画 ${run.planHash}<br>実行 ${run.runHash}</div>
 ${run.artifacts.map((a) => `<div>${esc(a.id)} · ${esc(a.source)} · ${a.recordedAt} · ${number(a.size)} B<br>SHA-256 ${a.sha256}</div>`).join("")}
 </details>`;
}

function runSection(
  v: Verification,
  run: Run,
  c: Criterion,
  active: boolean,
  current: boolean,
  latest: boolean,
  related: string,
  reviewed: boolean,
  history: PreviousReview[],
) {
  const f = runFacts(v, run, c.id);
  const e = run.execution;
  const tests = e.kind === "command" ? e.tests : undefined;
  const past = history.some((h) => h.runHashes.includes(run.runHash));
  const issue = v.attachmentIssues.some((i) => i.runId === run.id);
  const disabled =
    !current ||
    f.unknown ||
    "reason" in e ||
    issue ||
    f.status === "unavailable" ||
    (!run.artifacts.length && e.kind === "imported");
  const expected = [c.expected, ...c.and]
    .map(
      (s, i) =>
        "<div>" +
        esc(s) +
        (f.compared.size && !f.compared.has(i)
          ? ` ${tag("未照合", "warn")}`
          : "") +
        "</div>",
    )
    .join("");
  const currentReview = reviewed
    ? "独立レビュー対象"
    : past
      ? "前回レビューの対象 · 現在の版は未レビュー"
      : "独立レビュー待ち";
  const testLabel = tests
    ? `テスト ${tests.tests} 件 · 成功 ${tests.pass} · 失敗 ${tests.fail} · スキップ ${tests.skipped} · 中断 ${tests.cancelled} · TODO ${tests.todo}`
    : "";
  return `<section class="ev-run" data-retired="${esc(c.id)}" data-run="${run.id}" data-run-hash="${run.runHash}" data-current="${current}" data-latest="${latest}"${active ? "" : " hidden"}>
 <div class="ac-toolbar ac-ends"><span class="ac-toolbar">${tag(f.label, f.color)} ${!current ? tag("旧条件・旧版", "warn") : !latest ? tag("過去の実行") : ""} ${esc(run.scenario.title)}</span><span class="ev-human quiet-tag">未確認</span></div>
 <div>${sources[c.source]} · ${esc(c.given)} · ${esc(c.when)}</div>
 <div class="ac-line"><strong>期待</strong><div>${expected}</div></div>
 <div class="ac-line"><strong>実測</strong><div>${f.observed.join("") || ("reason" in e ? esc(e.reason) : run.artifacts.length ? "添付を確認してください" : "観測値なし")}</div></div>
 <div class="ac-toolbar">${tag(statuses[f.status])} ${testLabel} <span class="doc-hint">${currentReview}</span></div>
 ${f.status === "imported" ? '<div class="doc-hint">取得元は申告情報です。生成時の操作・日時・対象版は未確認です。</div>' : ""}
 ${f.unknown ? '<div class="ev-warn">実行前後で差分が異なるか、対象版を特定できません。</div>' : ""}
 ${f.gaps.map((g) => `<div class="ev-warn">${esc(g)}</div>`).join("")}
 ${run.artifacts.length || (e.kind === "command" && (e.stdout || e.stderr)) ? '<div class="ac-proof"></div>' : ""}
 ${details(run, c)}
 <div class="ac-toolbar ac-ends ev-judge">${related || "<span></span>"}<div class="ac-toolbar">
 <button type="button" class="whisper-btn" data-ev-mark="agreed" aria-pressed="false"${disabled ? " disabled" : ""}>Agreed</button>
 <button type="button" class="whisper-btn" data-ev-mark="needs-fix" aria-pressed="false">Needs Fix</button>
 <button type="button" class="btn btn-sm" data-ev-request aria-expanded="false">追加検証を依頼</button></div></div>
 <div class="ev-storage-warning ev-warn" role="status" hidden>このブラウザでは判断を保存できません。閉じる前に Copy Feedback で依頼をコピーしてください。</div>
 <div class="ac-request" hidden><textarea class="note-textarea" maxlength="2000" rows="2" aria-label="追加検証メモ" placeholder="追加で確認したい条件や操作"></textarea><div class="ac-toolbar">
 <button type="button" class="btn btn-primary btn-sm" data-ev-save>Copy Feedback に追加</button>
 <button type="button" class="btn btn-sm" data-ev-cancel>キャンセル</button><span role="status"></span></div></div>
 </section>`;
}

export function evidenceView(
  v: Verification,
  brief: AuthorBriefDocument,
  reviewed: boolean,
  history: PreviousReview[],
  links: (anchors: EvidenceAnchor[]) => string,
) {
  const criteria = criteriaOf(v.plan);
  const baseline = v.plan.acceptance.baseline;
  const { current, latest } = indexRuns(v);
  const items = criteria.map((c) => {
    const binding = v.plan.bindings.find((b) => b.criterion === c.id);
    const intent = brief.intents.find((i) => i.id === binding?.intentId);
    if (!intent) throw new Error("Invalid intent binding");
    const anchors = binding?.anchors ?? intent.evidence;
    const runs = v.runs.filter((r) => r.scenario.criteria.includes(c.id));
    const active = runs.filter((r) => latest.get(r.scenario.id) === r);
    const worst = active
      .map((r) => ({ ...runFacts(v, r, c.id), runId: r.id }))
      .sort((a, b) => a.rank - b.rank)[0];
    const before = baseline?.criteria.find((b) => b.id === c.id);
    const change = v.plan.postHoc.includes(c)
      ? "事後定義"
      : !baseline
        ? "作成時点未確認"
        : !before
          ? "追加"
          : hashDocument(before) !== hashDocument(c)
            ? "条件変更"
            : "基準版と同じ";
    return { c, intent, anchors, runs, active, worst, change, before };
  });
  items.sort(
    (a, b) => brief.intents.indexOf(a.intent) - brief.intents.indexOf(b.intent),
  );
  const alerts = items
    .filter((i) => i.worst?.alert)
    .sort((a, b) => (a.worst?.rank ?? 99) - (b.worst?.rank ?? 99));
  const first = alerts[0] ?? items[0];
  if (!first) throw new Error("Missing acceptance criteria");
  const summary = `<div class="ac-toolbar ac-summary">${alerts
    .slice(0, 3)
    .map(({ c, worst }) => tag(`${c.title} · ${worst?.label}`, worst?.color))
    .join(
      " ",
    )} ${open(first.c, "Evidence で確認 →", first.worst?.alert ? first.worst.runId : undefined)}</div>`;
  const inline = (matched: typeof items, cls = "") =>
    matched.length
      ? `<div class="ac-toolbar ${cls}">Evidence · ${matched.map(({ c }) => open(c, `${short(c)} ${c.title}`)).join("")}</div>`
      : "";
  const forIntent = (id: string) =>
    inline(items.filter((i) => i.intent?.id === id));
  const forFile = (path: string) =>
    inline(
      items.filter((i) => i.anchors.some((a) => a.path === path)),
      "ac-back",
    );
  const removed = [
    ...(baseline?.criteria ?? []),
    ...v.runs.flatMap((r) => r.criteria),
  ].filter((c) => !criteria.some((i) => i.id === c.id));
  const deleted = [...new Map(removed.map((c) => [c.id, c])).values()];
  const past = deleted
    .map(
      (
        c,
      ) => `<details class="doc-section"><summary>削除・対象外 · ${esc(c.id)} ${esc(c.title)}</summary>${esc(c.expected)}
 ${v.runs
   .filter((r) => r.scenario.criteria.includes(c.id))
   .map((r) =>
     runSection(
       v,
       r,
       r.criteria.find((old) => old.id === c.id) ?? c,
       true,
       false,
       false,
       "",
       false,
       history,
     ),
   )
   .join("")}</details>`,
    )
    .join("");
  const docs = new Set(criteria.map((c) => c.id.split("/")[0]));
  const nav = items
    .map(
      (
        { c, intent, worst },
        i,
      ) => `${!i || items[i - 1]?.intent !== intent ? `<div class="ev-group">${esc(intent?.id ?? c.intent)}　${esc(c.intentTitle)}</div>` : ""}
 <button type="button" class="ev-entry" data-ev-open="${esc(c.id)}" aria-current="${i === 0}"><span class="ev-num">${esc(docs.size > 1 ? c.id : short(c))}<small class="ev-${worst?.color}">${worst?.label}</small></span><span>${esc(c.title)}</span></button>`,
    )
    .join("");
  const cases = items
    .map(({ c, intent, anchors, runs, active, change, before }, i) => {
      const selected = active.at(-1);
      const prev = items[i - 1]?.c;
      const next = items[i + 1]?.c;
      return `<section class="ac-case" data-ev-key="${esc(c.id)}"${i ? " hidden" : ""}>
 <div class="ac-toolbar ac-ends ev-intent"><button class="ac-link" type="button" data-ev-intent="${esc(intent?.id ?? "")}">${esc(intent?.id ?? "")}　${esc(intent?.statement ?? c.intentTitle)} ↗</button><span>${i + 1} / ${items.length}</span></div>
 <div class="ac-toolbar ac-ends"><h2 class="ev-heading" tabindex="-1"><code>${esc(docs.size > 1 ? c.id : short(c))}</code>${esc(c.title)}</h2>
 <select class="btn btn-sm" aria-label="実行履歴">${runs.map((run, k) => `<option value="${run.id}"${selected === run ? " selected" : ""}>Run ${String(k + 1).padStart(2, "0")} · ${esc(run.scenario.environment)}${current.has(run) ? "" : " · 旧版"}</option>`).join("")}</select></div>
 <div class="doc-meta-line">${tag(change, change === "条件変更" ? "warn" : "")}<span class="ev-progress"></span></div>
 ${before && change === "条件変更" ? `<details><summary>基準版の条件</summary>${esc([before.given, before.when, before.expected, ...before.and].join(" · "))}</details>` : ""}
 ${runs.map((run) => runSection(v, run, run.criteria.find((old) => old.id === c.id) ?? c, run === selected, current.has(run), active.includes(run), current.has(run) ? links(anchors) : "", reviewed, history)).join("")}
 <div class="ac-toolbar ac-ends ev-pager">${prev ? open(prev, `← ${short(prev)} ${prev.title}`) : "<span></span>"}${next ? open(next, `${short(next)} ${next.title} →`) : ""}</div>
 </section>`;
    })
    .join("");
  const panel = (
    notes: string,
  ) => `<main id="panel-evidence" class="editorial-shell hidden-by-tab" role="tabpanel" aria-labelledby="tab-btn-evidence">
 <nav class="toc-rail ev-index" aria-label="受け入れ条件"><div class="toc-heading">Acceptance Criteria</div><div id="ev-nav">${nav}</div></nav>
 <article class="editorial-doc">
 <section class="doc-section" id="ev-overview"><div class="doc-title-row"><h1 class="doc-title">Evidence</h1><span class="branch-text">${v.plan.packetHash.slice(0, 8)}</span></div>
 <p class="doc-lead">${esc(brief.summary.headline)}</p>
 <div class="doc-meta-line">${criteria.length} criteria · ${v.runs.length} runs ${alerts.length ? tag(`要確認 ${alerts.length}件`, "warn") : ""} ${deleted.length ? tag(`削除・対象外 ${deleted.length}件`, "warn") : ""}</div></section>
 <section class="doc-section" id="ev-detail">${cases}</section>${past}
 ${history.length ? `<details class="doc-section"><summary>過去の独立レビュー（${history.length}）</summary>${history.map((h) => `<p>${esc(h.review.verdict)} · ${esc(h.review.overview)}</p><div class="doc-hint">対象版 ${h.review.verificationHash} · 実行 ${h.runHashes.map((r) => r.slice(0, 8)).join(", ")}</div>`).join("")}</details>` : ""}
 <details class="doc-section compact-details" id="ev-memos"><summary><span class="compact-summary-left"><span class="compact-caret">▸</span><span class="doc-h2">Verification notes</span></span><span class="doc-hint">実装者の検証メモ</span></summary>${notes}</details>
 </article></main><dialog id="ev-zoom" aria-label="画像の拡大"><button class="btn btn-sm" type="button">閉じる</button><img alt=""></dialog>`;
  return { summary, forIntent, forFile, panel };
}
