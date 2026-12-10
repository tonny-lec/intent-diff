import { escapeHtml } from "../render/html-escape.js";
import type {
  BoundaryItem,
  CodeGuideDocument,
  CodeSection,
  EvidenceKind,
  FlowStep,
  IdiomAxis,
  IdiomCard,
  LineRange,
  WatchoutItem,
  WatchoutKind,
} from "./guide-schema.js";
import type { CodeGuideArchetype, CodeGuidePacket } from "./packet-schema.js";

interface UiLabels {
  pageSubtitle: string;
  themeToggle: string;
  linesUnit: string;
  focusPrefix: string;
  sec1Title: string;
  sec2Algorithm: string;
  sec2Declarative: string;
  sec3Title: string;
  sec4Title: string;
  sec5Title: string;
  sec6Title: string;
  sec7Title: string;
  businessContext: string;
  inputs: string;
  outputs: string;
  sideEffects: string;
  noneLabel: string;
  callers: string;
  noCallers: string;
  flowTitle: string;
  coreGroupTitle: string;
  supportingGroupTitle: string;
  boilerplateSummary: (count: number) => string;
  whatLabel: string;
  whyLabel: string;
  alternativeLabel: string;
  traceTitle: string;
  explicitImport: string;
  implicitFramework: string;
  noBoundaries: string;
  universalConcept: string;
  languageForm: string;
  noIdioms: string;
  impactLabel: string;
  noWatchouts: string;
  vocabularyTitle: string;
  aiPromptPhrase: string;
  copyLabel: string;
  copiedLabel: string;
  thoughtTitle: string;
  revealSummary: string;
  targetLinesLabel: string;
  approachLabel: string;
  aiPromptExampleLabel: string;
  pitfallLabel: string;
  codePaneTitle: string;
  clearHighlight: string;
  activeRangeNone: string;
  archetypes: Record<CodeGuideArchetype, string>;
  evidence: Record<EvidenceKind, string>;
  tiers: Record<"core" | "supporting" | "boilerplate", string>;
  watchoutKinds: Record<WatchoutKind, string>;
  idiomAxes: Record<IdiomAxis, string>;
  flowKinds: Record<FlowStep["kind"], string>;
}

const JA_LABELS: UiLabels = {
  pageSubtitle: "単一ファイル構造・設計ガイド",
  themeToggle: "テーマ切替",
  linesUnit: "行",
  focusPrefix: "フォーカス",
  sec1Title: "1. 全体像と入出力",
  sec2Algorithm: "2. 日本語アルゴリズム",
  sec2Declarative: "2. 定義するルール・契約一覧",
  sec3Title: "3. 構文・仕組みの解説",
  sec4Title: "4. 外部依存の境界",
  sec5Title: "5. 普遍概念 ↔ 言語・FWイディオム",
  sec6Title: "6. 暗黙の前提・壊れ方・違和感",
  sec7Title: "7. 言葉で組むための語彙と応用",
  businessContext: "業務コンテキスト（具体例）",
  inputs: "入力",
  outputs: "出力",
  sideEffects: "副作用",
  noneLabel: "なし",
  callers: "呼び出し元（裏取り）",
  noCallers: "該当なし / ファイル単体では未特定",
  flowTitle: "処理・データフロー図",
  coreGroupTitle: "中核ロジック（詳細解説）",
  supportingGroupTitle: "補助処理（要約）",
  boilerplateSummary: (count) =>
    `定型・決まり文句（${count}件・クリックで展開）`,
  whatLabel: "何をしているか",
  whyLabel: "なぜこの書き方か",
  alternativeLabel: "別の書き方との比較",
  traceTitle: "サンプル値トレース",
  explicitImport: "明示 import",
  implicitFramework: "暗黙のFW契約",
  noBoundaries: "外部依存・暗黙契約の特記事項なし",
  universalConcept: "普遍的な概念",
  languageForm: "この言語・FWでの書き方",
  noIdioms: "特筆すべき言語固有イディオムなし",
  impactLabel: "影響・リスク",
  noWatchouts: "特筆すべき違和感・壊れ方なし",
  vocabularyTitle: "AIに指示するための技術キーワード",
  aiPromptPhrase: "AIへの指示フレーズ",
  copyLabel: "コピー",
  copiedLabel: "コピー済み",
  thoughtTitle: "思考実験（仕様変更シミュレーション）",
  revealSummary: "解答とAIへの指示文例を見る（自分で考えた後に展開）",
  targetLinesLabel: "主な変更箇所",
  approachLabel: "設計上の直し方",
  aiPromptExampleLabel: "AIへの具体的指示文例",
  pitfallLabel: "壊しやすい注意点",
  codePaneTitle: "実ソースコード",
  clearHighlight: "選択解除",
  activeRangeNone: "行リンクをクリックして強調表示",
  archetypes: {
    transform: "データ変換",
    workflow: "I/O・制御フロー",
    ui: "UI・ライフサイクル",
    declarative: "宣言・型・設定",
  },
  evidence: {
    fact: "事実",
    idiom: "言語イディオム",
    inference: "推測（要確認）",
  },
  tiers: {
    core: "中核",
    supporting: "補助",
    boilerplate: "定型",
  },
  watchoutKinds: {
    invariant: "暗黙の前提",
    "failure-mode": "壊れ方",
    "ai-watchout": "AI実装の違和感",
  },
  idiomAxes: {
    "types-contracts": "型・契約",
    "async-time": "非同期・時間",
    "declarative-data": "宣言的データ操作",
    "side-effects-state": "副作用・状態",
    "language-framework-idiom": "言語・FW固有イディオム",
  },
  flowKinds: {
    input: "入力",
    step: "処理",
    decision: "分岐",
    io: "外部I/O",
    state: "状態",
    output: "出力",
  },
};

const EN_LABELS: UiLabels = {
  pageSubtitle: "Single-File Code Comprehension Guide",
  themeToggle: "Toggle Theme",
  linesUnit: "lines",
  focusPrefix: "Focus",
  sec1Title: "1. Overview & Contract",
  sec2Algorithm: "2. Plain-Language Algorithm",
  sec2Declarative: "2. Declared Rules & Contracts",
  sec3Title: "3. Mechanics & Syntax Walkthrough",
  sec4Title: "4. External Dependency Boundaries",
  sec5Title: "5. Universal Concepts ↔ Language Idioms",
  sec6Title: "6. Implicit Assumptions, Failure Modes & Watchouts",
  sec7Title: "7. Vocabulary & Thought Experiment",
  businessContext: "Domain Context Example",
  inputs: "Inputs",
  outputs: "Outputs",
  sideEffects: "Side Effects",
  noneLabel: "None",
  callers: "Verified Callers",
  noCallers: "None identified from local grounding",
  flowTitle: "Execution / Data Flow",
  coreGroupTitle: "Core Mechanics",
  supportingGroupTitle: "Supporting Logic",
  boilerplateSummary: (count) =>
    `Boilerplate & Plumbing (${count} item(s) — click to expand)`,
  whatLabel: "What it does",
  whyLabel: "Why written this way",
  alternativeLabel: "Compared to alternatives",
  traceTitle: "Sample Data Trace",
  explicitImport: "Explicit Import",
  implicitFramework: "Implicit Framework Contract",
  noBoundaries: "No notable external boundaries.",
  universalConcept: "Universal Concept",
  languageForm: "Form in This Language",
  noIdioms: "No notable language-specific idioms highlighted.",
  impactLabel: "Impact",
  noWatchouts: "No critical watchouts or failure modes flagged.",
  vocabularyTitle: "Keywords for Prompting AI",
  aiPromptPhrase: "AI Prompt Phrase",
  copyLabel: "Copy",
  copiedLabel: "Copied!",
  thoughtTitle: "Thought Experiment",
  revealSummary: "Reveal Answer & AI Prompt Example (think first, then expand)",
  targetLinesLabel: "Target Lines",
  approachLabel: "How to Restructure",
  aiPromptExampleLabel: "Example Prompt for AI",
  pitfallLabel: "Easy Pitfall to Avoid",
  codePaneTitle: "Source Code",
  clearHighlight: "Clear",
  activeRangeNone: "Click any line chip to highlight",
  archetypes: {
    transform: "Data Transform",
    workflow: "Workflow & I/O",
    ui: "UI & Lifecycle",
    declarative: "Declarative & Schema",
  },
  evidence: {
    fact: "Fact",
    idiom: "Idiom",
    inference: "Inference",
  },
  tiers: {
    core: "Core",
    supporting: "Supporting",
    boilerplate: "Boilerplate",
  },
  watchoutKinds: {
    invariant: "Invariant",
    "failure-mode": "Failure Mode",
    "ai-watchout": "AI Watchout",
  },
  idiomAxes: {
    "types-contracts": "Types & Contracts",
    "async-time": "Async & Time",
    "declarative-data": "Declarative Data",
    "side-effects-state": "Side Effects & State",
    "language-framework-idiom": "Language / FW Idiom",
  },
  flowKinds: {
    input: "Input",
    step: "Step",
    decision: "Branch",
    io: "I/O",
    state: "State",
    output: "Output",
  },
};

function formatLineLabel(range: LineRange): string {
  return range.startLine === range.endLine
    ? `L${range.startLine}`
    : `L${range.startLine}–L${range.endLine}`;
}

function renderLineJumpButton(range: LineRange): string {
  return `<button type="button" class="cg-jump" data-jump-start="${range.startLine}" data-jump-end="${range.endLine}">${escapeHtml(formatLineLabel(range))}</button>`;
}

function renderEvidenceBadge(kind: EvidenceKind, labels: UiLabels): string {
  return `<span class="cg-badge cg-ev-${escapeHtml(kind)}">${escapeHtml(labels.evidence[kind])}</span>`;
}

function renderCopyButton(text: string, labels: UiLabels): string {
  return `<button type="button" class="cg-copy" data-copy-text="${escapeHtml(text)}" data-copy-label="${escapeHtml(labels.copyLabel)}" data-copied-label="${escapeHtml(labels.copiedLabel)}">${escapeHtml(labels.copyLabel)}</button>`;
}

function renderFlowDiagram(
  steps: readonly FlowStep[],
  labels: UiLabels,
): string {
  const nodes = steps
    .map((step, index) => {
      const jump =
        step.lineRange !== undefined
          ? renderLineJumpButton(step.lineRange)
          : "";
      const arrow =
        index < steps.length - 1
          ? `<div class="cg-flow-arrow" aria-hidden="true">→</div>`
          : "";
      return `<div class="cg-flow-node cg-flow-${escapeHtml(step.kind)}">
  <div class="cg-flow-head">
    <span class="cg-flow-kind">${escapeHtml(labels.flowKinds[step.kind])}</span>
    ${jump}
  </div>
  <div class="cg-flow-label">${escapeHtml(step.label)}</div>
  <div class="cg-flow-detail">${escapeHtml(step.detail)}</div>
</div>${arrow}`;
    })
    .join("");

  return `<div class="cg-subsection">
  <div class="cg-subhead">${escapeHtml(labels.flowTitle)}</div>
  <div class="cg-flow-strip">${nodes}</div>
</div>`;
}

function renderSectionCard(
  section: CodeSection,
  labels: UiLabels,
  compact: boolean,
): string {
  const symbolsHtml =
    section.symbols !== undefined && section.symbols.length > 0
      ? `<div class="cg-symbol-row">${section.symbols.map((s) => `<code>${escapeHtml(s)}</code>`).join("")}</div>`
      : "";

  const evidenceNoteHtml =
    section.evidenceNote !== undefined
      ? `<div class="cg-ev-note">${escapeHtml(section.evidenceNote)}</div>`
      : "";

  if (compact) {
    return `<article class="cg-card cg-card-compact" data-jump-start="${section.lineRange.startLine}" data-jump-end="${section.lineRange.endLine}">
  <div class="cg-card-head">
    <div class="cg-card-title-wrap">
      <span class="cg-badge cg-tier-${escapeHtml(section.tier)}">${escapeHtml(labels.tiers[section.tier])}</span>
      <h4>${escapeHtml(section.title)}</h4>
    </div>
    <div class="cg-card-meta">
      ${renderEvidenceBadge(section.evidence, labels)}
      ${renderLineJumpButton(section.lineRange)}
    </div>
  </div>
  ${symbolsHtml}
  <p class="cg-compact-text">${escapeHtml(section.what)} — <span class="cg-muted">${escapeHtml(section.why)}</span></p>
  ${evidenceNoteHtml}
</article>`;
  }

  const altHtml =
    section.alternative !== undefined
      ? `<div class="cg-field">
      <div class="cg-field-label">${escapeHtml(labels.alternativeLabel)}</div>
      <p>${escapeHtml(section.alternative)}</p>
    </div>`
      : "";

  const traceHtml =
    section.traceExample !== undefined
      ? `<div class="cg-trace">
      <div class="cg-field-label">${escapeHtml(labels.traceTitle)}: ${escapeHtml(section.traceExample.scenario)}</div>
      <div class="cg-trace-steps">
        ${section.traceExample.steps
          .map(
            (st, idx) => `<div class="cg-trace-step">
          <span class="cg-trace-num">${idx + 1}</span>
          <div class="cg-trace-body">
            <div class="cg-trace-label">${escapeHtml(st.label)}</div>
            <code class="cg-trace-val">${escapeHtml(st.value)}</code>
            ${st.note !== undefined ? `<div class="cg-trace-note">${escapeHtml(st.note)}</div>` : ""}
          </div>
        </div>`,
          )
          .join("")}
      </div>
    </div>`
      : "";

  return `<article class="cg-card cg-card-core">
  <div class="cg-card-head">
    <div class="cg-card-title-wrap">
      <span class="cg-badge cg-tier-core">${escapeHtml(labels.tiers.core)}</span>
      <h4>${escapeHtml(section.title)}</h4>
    </div>
    <div class="cg-card-meta">
      ${renderEvidenceBadge(section.evidence, labels)}
      ${renderLineJumpButton(section.lineRange)}
    </div>
  </div>
  ${symbolsHtml}
  ${evidenceNoteHtml}
  <div class="cg-field">
    <div class="cg-field-label">${escapeHtml(labels.whatLabel)}</div>
    <p>${escapeHtml(section.what)}</p>
  </div>
  <div class="cg-field">
    <div class="cg-field-label">${escapeHtml(labels.whyLabel)}</div>
    <p>${escapeHtml(section.why)}</p>
  </div>
  ${altHtml}
  ${traceHtml}
</article>`;
}

function renderBoundaries(
  items: readonly BoundaryItem[],
  labels: UiLabels,
): string {
  if (items.length === 0) {
    return `<p class="cg-muted">${escapeHtml(labels.noBoundaries)}</p>`;
  }

  return `<div class="cg-list-grid">
  ${items
    .map((item) => {
      const kindLabel =
        item.kind === "explicit-import"
          ? labels.explicitImport
          : labels.implicitFramework;
      const jump =
        item.lineRange !== undefined
          ? renderLineJumpButton(item.lineRange)
          : "";
      return `<div class="cg-mini-card">
    <div class="cg-card-head">
      <div class="cg-card-title-wrap">
        <span class="cg-badge cg-boundary-${escapeHtml(item.kind)}">${escapeHtml(kindLabel)}</span>
        <code>${escapeHtml(item.name)}</code>
      </div>
      <div class="cg-card-meta">
        ${renderEvidenceBadge(item.evidence, labels)}
        ${jump}
      </div>
    </div>
    <p>${escapeHtml(item.assumption)}</p>
  </div>`;
    })
    .join("")}
</div>`;
}

function renderIdioms(items: readonly IdiomCard[], labels: UiLabels): string {
  if (items.length === 0) {
    return `<p class="cg-muted">${escapeHtml(labels.noIdioms)}</p>`;
  }

  return `<div class="cg-list-grid">
  ${items
    .map(
      (item) => `<div class="cg-mini-card">
    <div class="cg-card-head">
      <span class="cg-badge cg-axis">${escapeHtml(labels.idiomAxes[item.axis])}</span>
      ${renderLineJumpButton(item.lineRange)}
    </div>
    <div class="cg-contrast">
      <div class="cg-contrast-col">
        <div class="cg-field-label">${escapeHtml(labels.universalConcept)}</div>
        <div class="cg-contrast-val">${escapeHtml(item.universalConcept)}</div>
      </div>
      <div class="cg-contrast-arrow" aria-hidden="true">↔</div>
      <div class="cg-contrast-col">
        <div class="cg-field-label">${escapeHtml(labels.languageForm)}</div>
        <div class="cg-contrast-val"><code>${escapeHtml(item.languageForm)}</code></div>
      </div>
    </div>
    <p>${escapeHtml(item.explanation)}</p>
  </div>`,
    )
    .join("")}
</div>`;
}

function renderWatchouts(
  items: readonly WatchoutItem[],
  labels: UiLabels,
): string {
  if (items.length === 0) {
    return `<p class="cg-muted">${escapeHtml(labels.noWatchouts)}</p>`;
  }

  return `<div class="cg-list-grid">
  ${items
    .map((item) => {
      const jump =
        item.lineRange !== undefined
          ? renderLineJumpButton(item.lineRange)
          : "";
      return `<div class="cg-mini-card cg-watchout-${escapeHtml(item.kind)}">
    <div class="cg-card-head">
      <div class="cg-card-title-wrap">
        <span class="cg-badge cg-wk-${escapeHtml(item.kind)}">${escapeHtml(labels.watchoutKinds[item.kind])}</span>
        <h4>${escapeHtml(item.title)}</h4>
      </div>
      <div class="cg-card-meta">
        ${renderEvidenceBadge(item.evidence, labels)}
        ${jump}
      </div>
    </div>
    <p>${escapeHtml(item.detail)}</p>
    <p class="cg-impact"><strong>${escapeHtml(labels.impactLabel)}:</strong> ${escapeHtml(item.impact)}</p>
  </div>`;
    })
    .join("")}
</div>`;
}

function buildCoreLineSet(sections: readonly CodeSection[]): Set<number> {
  const set = new Set<number>();
  for (const section of sections) {
    if (section.tier !== "core") {
      continue;
    }
    for (
      let line = section.lineRange.startLine;
      line <= section.lineRange.endLine;
      line++
    ) {
      set.add(line);
    }
  }
  return set;
}

const CODE_GUIDE_CSS = `
:root {
  color-scheme: light dark;
  --bg: light-dark(#f8fafc, #0d1117);
  --surface: light-dark(#ffffff, #161b22);
  --surface-subtle: light-dark(#f1f5f9, #1c2128);
  --border: light-dark(#e2e8f0, #2d333b);
  --border-strong: light-dark(#cbd5e1, #3b434d);
  --text: light-dark(#0f172a, #e6edf3);
  --text-muted: light-dark(#475569, #8b949e);
  --accent: light-dark(#0969da, #58a6ff);
  --accent-soft: light-dark(#eff6ff, #15253a);
  --ok: light-dark(#15803d, #3fb950);
  --ok-soft: light-dark(#f0fdf4, #13281d);
  --warn: light-dark(#a16207, #d29922);
  --warn-soft: light-dark(#fefce8, #2a2112);
  --danger: light-dark(#b91c1c, #f85149);
  --danger-soft: light-dark(#fef2f2, #31171a);
  --highlight: light-dark(#fef08a, #3b2e13);
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
:root:has(> head > meta[name="color-scheme"][content="dark"]) { color-scheme: dark; }
:root:has(> head > meta[name="color-scheme"][content="light"]) { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: var(--sans);
  font-size: 14px;
  line-height: 1.6;
  color: var(--text);
  background: var(--bg);
}
code {
  font-family: var(--mono);
  font-size: 12px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--surface-subtle);
}
.cg-topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 10px 20px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}
.cg-title-group { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.cg-brand { font-weight: 700; font-size: 15px; }
.cg-filepath { font-family: var(--mono); font-size: 13px; color: var(--accent); font-weight: 600; }
.cg-meta-pills { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.cg-pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  color: var(--text-muted);
  font-family: var(--mono);
}
.cg-btn {
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text);
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
}
.cg-btn:hover { background: var(--surface-subtle); }
.cg-workspace {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0;
}
@media (min-width: 960px) {
  .cg-workspace {
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
    height: calc(100vh - 54px);
  }
  .cg-guide-pane, .cg-code-pane {
    overflow-y: auto;
    height: 100%;
  }
}
.cg-guide-pane {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.cg-code-pane {
  border-top: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
}
@media (min-width: 960px) {
  .cg-code-pane {
    border-top: none;
    border-left: 1px solid var(--border);
  }
}
.cg-code-header {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  background: var(--surface-subtle);
  border-bottom: 1px solid var(--border);
}
.cg-code-status { font-size: 12px; color: var(--text-muted); font-family: var(--mono); }
.cg-section {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px 18px;
}
.cg-section > h2 {
  margin: 0 0 12px;
  font-size: 16px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 8px;
}
.cg-one-liner {
  margin: 0 0 8px;
  font-size: 15px;
  font-weight: 600;
}
.cg-context-box {
  background: var(--accent-soft);
  border-left: 3px solid var(--accent);
  padding: 8px 12px;
  border-radius: 4px;
  margin-bottom: 12px;
  font-size: 13px;
}
.cg-contract-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}
.cg-contract-box {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px;
  background: var(--surface-subtle);
}
.cg-contract-box ul { margin: 6px 0 0; padding-left: 18px; font-size: 13px; }
.cg-subhead { font-size: 12px; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 6px; }
.cg-subsection { margin-top: 12px; }
.cg-flow-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 8px;
}
.cg-flow-node {
  flex: 1 1 140px;
  max-width: 240px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  padding: 8px 10px;
  background: var(--surface-subtle);
}
.cg-flow-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 4px; }
.cg-flow-kind { font-size: 11px; font-weight: 700; color: var(--accent); }
.cg-flow-label { font-weight: 600; font-size: 13px; }
.cg-flow-detail { font-size: 12px; color: var(--text-muted); margin-top: 2px; }
.cg-flow-arrow { display: flex; align-items: center; color: var(--text-muted); font-weight: 700; }
.cg-algo-list { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 8px; }
.cg-algo-item { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.cg-list-grid { display: flex; flex-direction: column; gap: 10px; }
.cg-group-label { font-size: 13px; font-weight: 700; margin: 10px 0 6px; color: var(--text-muted); }
.cg-card, .cg-mini-card {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px 14px;
  background: var(--bg);
}
.cg-card-core {
  border-left: 4px solid var(--accent);
  background: var(--surface);
}
.cg-card-compact { padding: 10px 12px; }
.cg-compact-text { margin: 6px 0 0; font-size: 13px; }
.cg-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cg-card-title-wrap { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cg-card-title-wrap h4 { margin: 0; font-size: 14px; }
.cg-card-meta { display: flex; align-items: center; gap: 6px; }
.cg-symbol-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.cg-field { margin-top: 10px; }
.cg-field p, .cg-mini-card p { margin: 4px 0 0; }
.cg-field-label { font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase; }
.cg-ev-note { margin-top: 6px; font-size: 12px; color: var(--warn); }
.cg-trace {
  margin-top: 10px;
  padding: 10px;
  border-radius: 6px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
}
.cg-trace-steps { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
.cg-trace-step { display: flex; align-items: flex-start; gap: 8px; }
.cg-trace-num {
  width: 20px; height: 20px; border-radius: 50%;
  background: var(--accent); color: #ffffff;
  font-size: 11px; font-weight: 700;
  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.cg-trace-body { font-size: 12px; }
.cg-trace-label { font-weight: 600; }
.cg-trace-note { color: var(--text-muted); margin-top: 2px; }
.cg-boilerplate, .cg-reveal {
  margin-top: 10px;
  border: 1px dashed var(--border-strong);
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--surface-subtle);
}
.cg-boilerplate > summary, .cg-reveal > summary {
  cursor: pointer;
  font-weight: 600;
  font-size: 13px;
}
.cg-boilerplate > .cg-list-grid { margin-top: 10px; }
.cg-contrast {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 8px;
  align-items: center;
  margin-top: 8px;
  padding: 8px;
  border-radius: 6px;
  background: var(--surface-subtle);
}
.cg-contrast-val { font-size: 13px; margin-top: 2px; }
.cg-contrast-arrow { font-weight: 700; color: var(--text-muted); }
.cg-vocab-item {
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--bg);
}
.cg-vocab-phrase {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 6px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--surface-subtle);
  font-family: var(--mono);
  font-size: 12px;
}
.cg-thought-card {
  margin-top: 12px;
  border: 1px solid var(--accent);
  border-radius: 8px;
  padding: 12px 14px;
  background: var(--accent-soft);
}
.cg-thought-q { font-weight: 600; margin: 4px 0 0; }
.cg-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid transparent;
}
.cg-archetype { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.cg-tier-core { background: var(--accent); color: #ffffff; }
.cg-tier-supporting { background: var(--surface-subtle); color: var(--text); border-color: var(--border-strong); }
.cg-tier-boilerplate { background: var(--surface-subtle); color: var(--text-muted); border-color: var(--border); }
.cg-ev-fact { background: var(--ok-soft); color: var(--ok); }
.cg-ev-idiom { background: var(--accent-soft); color: var(--accent); }
.cg-ev-inference { background: var(--warn-soft); color: var(--warn); }
.cg-wk-invariant { background: var(--accent-soft); color: var(--accent); }
.cg-wk-failure-mode { background: var(--danger-soft); color: var(--danger); }
.cg-wk-ai-watchout { background: var(--warn-soft); color: var(--warn); }
.cg-boundary-explicit-import { background: var(--surface-subtle); color: var(--text); border-color: var(--border-strong); }
.cg-boundary-implicit-framework { background: var(--warn-soft); color: var(--warn); }
.cg-axis { background: var(--accent-soft); color: var(--accent); }
.cg-jump {
  font-family: var(--mono);
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  cursor: pointer;
  white-space: nowrap;
}
.cg-jump:hover { background: var(--accent); color: #ffffff; }
.cg-copy {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 5px;
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
  flex-shrink: 0;
}
.cg-muted { color: var(--text-muted); }
.cg-impact { font-size: 13px; color: var(--danger); }
.cg-code-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--mono);
  font-size: 12px;
  line-height: 1.5;
}
.cg-line td { padding: 0 10px 0 0; vertical-align: top; }
.cg-line-num {
  width: 48px;
  text-align: right;
  padding: 0 10px 0 8px !important;
  color: var(--text-muted);
  user-select: none;
  border-right: 1px solid var(--border);
}
.cg-line.is-core-line .cg-line-num { border-left: 3px solid var(--accent); }
.cg-line.is-outside-focus { opacity: 0.45; }
.cg-line.is-highlighted { background: var(--highlight); }
.cg-line-code { white-space: pre-wrap; word-break: break-word; padding-left: 12px !important; }
`;

const CODE_GUIDE_SCRIPT = `
(() => {
  const codePane = document.getElementById("cg-code-pane");
  const statusEl = document.getElementById("cg-active-range");
  const clearBtn = document.getElementById("cg-clear-highlight");
  const themeBtn = document.getElementById("cg-theme-toggle");

  function clearHighlights() {
    document.querySelectorAll(".cg-line.is-highlighted").forEach((row) => {
      row.classList.remove("is-highlighted");
    });
    if (statusEl) {
      statusEl.textContent = statusEl.getAttribute("data-empty-label") || "";
    }
  }

  function highlightRange(start, end) {
    clearHighlights();
    let firstRow = null;
    for (let line = start; line <= end; line++) {
      const row = document.querySelector('tr.cg-line[data-line="' + line + '"]');
      if (row) {
        row.classList.add("is-highlighted");
        if (!firstRow) firstRow = row;
      }
    }
    if (statusEl) {
      statusEl.textContent = start === end ? "L" + start : "L" + start + "-L" + end;
    }
    if (firstRow) {
      firstRow.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (codePane) {
      codePane.scrollTop = 0;
    }
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const jumpBtn = target.closest("[data-jump-start][data-jump-end]");
    if (jumpBtn) {
      const start = Number.parseInt(jumpBtn.getAttribute("data-jump-start") || "", 10);
      const end = Number.parseInt(jumpBtn.getAttribute("data-jump-end") || "", 10);
      if (Number.isInteger(start) && Number.isInteger(end)) {
        highlightRange(start, end);
      }
      return;
    }

    const copyBtn = target.closest("[data-copy-text]");
    if (copyBtn) {
      const text = copyBtn.getAttribute("data-copy-text") || "";
      const copiedLabel = copyBtn.getAttribute("data-copied-label") || "Copied";
      const baseLabel = copyBtn.getAttribute("data-copy-label") || "Copy";
      const finish = () => {
        copyBtn.textContent = copiedLabel;
        window.setTimeout(() => {
          copyBtn.textContent = baseLabel;
        }, 1400);
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(text).then(finish).catch(finish);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        finish();
      }
    }
  });

  if (clearBtn) {
    clearBtn.addEventListener("click", clearHighlights);
  }

  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (!meta) return;
      const current = meta.getAttribute("content");
      if (current === "dark") {
        meta.setAttribute("content", "light");
      } else if (current === "light") {
        meta.setAttribute("content", "dark");
      } else {
        const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
        meta.setAttribute("content", prefersDark ? "light" : "dark");
      }
    });
  }
})();
`;

/** Renders a self-contained, offline 2-pane interactive HTML guide from packet + validated guide JSON. */
export function renderCodeGuideHtml(
  packet: CodeGuidePacket,
  guide: CodeGuideDocument,
): string {
  const labels = guide.lang === "en" ? EN_LABELS : JA_LABELS;
  const coreSections = guide.sections.filter((s) => s.tier === "core");
  const supportingSections = guide.sections.filter(
    (s) => s.tier === "supporting",
  );
  const boilerplateSections = guide.sections.filter(
    (s) => s.tier === "boilerplate",
  );
  const coreLines = buildCoreLineSet(guide.sections);

  const section2Title =
    guide.archetype === "declarative"
      ? labels.sec2Declarative
      : labels.sec2Algorithm;

  const focusPill =
    packet.focus !== undefined
      ? `<span class="cg-pill">${escapeHtml(labels.focusPrefix)}: ${escapeHtml(packet.focus.query)} (L${packet.focus.startLine}–L${packet.focus.endLine})</span>`
      : "";

  const commitPill =
    packet.gitCommit !== undefined
      ? `<span class="cg-pill">git:${escapeHtml(packet.gitCommit)}</span>`
      : "";

  const callersHtml =
    guide.overview.callers.length > 0
      ? `<ul>${guide.overview.callers
          .map(
            (c) =>
              `<li><code>${escapeHtml(c.location)}</code> — ${escapeHtml(c.role)} ${renderEvidenceBadge(c.evidence, labels)}</li>`,
          )
          .join("")}</ul>`
      : `<p class="cg-muted">${escapeHtml(labels.noCallers)}</p>`;

  const sideEffectsHtml =
    guide.overview.sideEffects.length > 0
      ? `<ul>${guide.overview.sideEffects.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ul>`
      : `<p class="cg-muted">${escapeHtml(labels.noneLabel)}</p>`;

  const codeRows = packet.lines
    .map((line, index) => {
      const lineNum = index + 1;
      const classes = ["cg-line"];
      if (coreLines.has(lineNum)) {
        classes.push("is-core-line");
      }
      if (
        packet.focus !== undefined &&
        (lineNum < packet.focus.startLine || lineNum > packet.focus.endLine)
      ) {
        classes.push("is-outside-focus");
      }
      return `<tr class="${classes.join(" ")}" data-line="${lineNum}">
  <td class="cg-line-num">${lineNum}</td>
  <td class="cg-line-code">${line.length > 0 ? escapeHtml(line) : " "}</td>
</tr>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="${escapeHtml(guide.lang)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>code-guide: ${escapeHtml(packet.displayPath)}</title>
  <style>${CODE_GUIDE_CSS}</style>
</head>
<body>
  <header class="cg-topbar">
    <div class="cg-title-group">
      <span class="cg-brand">code-guide</span>
      <span class="cg-muted">${escapeHtml(labels.pageSubtitle)}</span>
      <span class="cg-filepath">${escapeHtml(packet.displayPath)}</span>
      <span class="cg-badge cg-archetype">${escapeHtml(labels.archetypes[guide.archetype])}</span>
    </div>
    <div class="cg-meta-pills">
      <span class="cg-pill">${escapeHtml(packet.language)}</span>
      <span class="cg-pill">${packet.totalLines} ${escapeHtml(labels.linesUnit)}</span>
      ${focusPill}
      ${commitPill}
      <span class="cg-pill">sha:${escapeHtml(packet.fileSha256.slice(0, 12))}</span>
      <span class="cg-pill">${escapeHtml(packet.extractedAt)}</span>
      <button type="button" id="cg-theme-toggle" class="cg-btn">${escapeHtml(labels.themeToggle)}</button>
    </div>
  </header>

  <main class="cg-workspace">
    <section class="cg-guide-pane">
      <section class="cg-section">
        <h2>${escapeHtml(labels.sec1Title)}</h2>
        <p class="cg-one-liner">${escapeHtml(guide.overview.oneLineSummary)}</p>
        <div class="cg-context-box">
          <strong>${escapeHtml(labels.businessContext)}:</strong> ${escapeHtml(guide.overview.businessContext)}
        </div>
        <div class="cg-contract-grid">
          <div class="cg-contract-box">
            <div class="cg-subhead">${escapeHtml(labels.inputs)}</div>
            ${
              guide.overview.inputs.length > 0
                ? `<ul>${guide.overview.inputs.map((i) => `<li><code>${escapeHtml(i.name)}</code>${i.typeHint !== undefined ? ` (<code>${escapeHtml(i.typeHint)}</code>)` : ""}: ${escapeHtml(i.description)}</li>`).join("")}</ul>`
                : `<p class="cg-muted">${escapeHtml(labels.noneLabel)}</p>`
            }
          </div>
          <div class="cg-contract-box">
            <div class="cg-subhead">${escapeHtml(labels.outputs)}</div>
            ${
              guide.overview.outputs.length > 0
                ? `<ul>${guide.overview.outputs.map((o) => `<li><code>${escapeHtml(o.name)}</code>${o.typeHint !== undefined ? ` (<code>${escapeHtml(o.typeHint)}</code>)` : ""}: ${escapeHtml(o.description)}</li>`).join("")}</ul>`
                : `<p class="cg-muted">${escapeHtml(labels.noneLabel)}</p>`
            }
          </div>
          <div class="cg-contract-box">
            <div class="cg-subhead">${escapeHtml(labels.sideEffects)}</div>
            ${sideEffectsHtml}
          </div>
        </div>
        <div class="cg-subsection">
          <div class="cg-subhead">${escapeHtml(labels.callers)}</div>
          ${callersHtml}
        </div>
        ${renderFlowDiagram(guide.overview.flowSteps, labels)}
      </section>

      <section class="cg-section">
        <h2>${escapeHtml(section2Title)}</h2>
        <ol class="cg-algo-list">
          ${guide.algorithm
            .map(
              (a) => `<li class="cg-algo-item">
            <span>${escapeHtml(a.summary)}</span>
            ${renderLineJumpButton(a.lineRange)}
          </li>`,
            )
            .join("")}
        </ol>
      </section>

      <section class="cg-section">
        <h2>${escapeHtml(labels.sec3Title)}</h2>
        ${
          coreSections.length > 0
            ? `<div class="cg-group-label">${escapeHtml(labels.coreGroupTitle)}</div>
        <div class="cg-list-grid">
          ${coreSections.map((s) => renderSectionCard(s, labels, false)).join("")}
        </div>`
            : ""
        }
        ${
          supportingSections.length > 0
            ? `<div class="cg-group-label">${escapeHtml(labels.supportingGroupTitle)}</div>
        <div class="cg-list-grid">
          ${supportingSections.map((s) => renderSectionCard(s, labels, true)).join("")}
        </div>`
            : ""
        }
        ${
          boilerplateSections.length > 0
            ? `<details class="cg-boilerplate">
          <summary>${escapeHtml(labels.boilerplateSummary(boilerplateSections.length))}</summary>
          <div class="cg-list-grid">
            ${boilerplateSections.map((s) => renderSectionCard(s, labels, true)).join("")}
          </div>
        </details>`
            : ""
        }
      </section>

      <section class="cg-section">
        <h2>${escapeHtml(labels.sec4Title)}</h2>
        ${renderBoundaries(guide.boundaries, labels)}
      </section>

      <section class="cg-section">
        <h2>${escapeHtml(labels.sec5Title)}</h2>
        ${renderIdioms(guide.idioms, labels)}
      </section>

      <section class="cg-section">
        <h2>${escapeHtml(labels.sec6Title)}</h2>
        ${renderWatchouts(guide.watchouts, labels)}
      </section>

      <section class="cg-section">
        <h2>${escapeHtml(labels.sec7Title)}</h2>
        <div class="cg-subhead">${escapeHtml(labels.vocabularyTitle)}</div>
        <div class="cg-list-grid">
          ${guide.vocabulary
            .map(
              (v) => `<div class="cg-vocab-item">
            <strong>${escapeHtml(v.term)}</strong>
            <div class="cg-muted">${escapeHtml(v.universalMeaning)}</div>
            <div class="cg-vocab-phrase">
              <span><strong>${escapeHtml(labels.aiPromptPhrase)}:</strong> ${escapeHtml(v.aiPromptPhrase)}</span>
              ${renderCopyButton(v.aiPromptPhrase, labels)}
            </div>
          </div>`,
            )
            .join("")}
        </div>

        <div class="cg-thought-card">
          <div class="cg-subhead">${escapeHtml(labels.thoughtTitle)}</div>
          <p class="cg-thought-q">${escapeHtml(guide.thoughtExperiment.question)}</p>
          <details class="cg-reveal">
            <summary>${escapeHtml(labels.revealSummary)}</summary>
            <div class="cg-field">
              <div class="cg-field-label">${escapeHtml(labels.targetLinesLabel)}</div>
              <div class="cg-symbol-row">
                ${guide.thoughtExperiment.answer.targetLines.map(renderLineJumpButton).join("")}
              </div>
            </div>
            <div class="cg-field">
              <div class="cg-field-label">${escapeHtml(labels.approachLabel)}</div>
              <p>${escapeHtml(guide.thoughtExperiment.answer.approach)}</p>
            </div>
            <div class="cg-field">
              <div class="cg-field-label">${escapeHtml(labels.aiPromptExampleLabel)}</div>
              <div class="cg-vocab-phrase">
                <span>${escapeHtml(guide.thoughtExperiment.answer.aiPromptExample)}</span>
                ${renderCopyButton(guide.thoughtExperiment.answer.aiPromptExample, labels)}
              </div>
            </div>
            <div class="cg-field">
              <div class="cg-field-label">${escapeHtml(labels.pitfallLabel)}</div>
              <p class="cg-impact">${escapeHtml(guide.thoughtExperiment.answer.pitfall)}</p>
            </div>
          </details>
        </div>
      </section>
    </section>

    <aside class="cg-code-pane" id="cg-code-pane">
      <div class="cg-code-header">
        <div>
          <strong>${escapeHtml(labels.codePaneTitle)}</strong>
          <span id="cg-active-range" class="cg-code-status" data-empty-label="${escapeHtml(labels.activeRangeNone)}">${escapeHtml(labels.activeRangeNone)}</span>
        </div>
        <button type="button" id="cg-clear-highlight" class="cg-btn">${escapeHtml(labels.clearHighlight)}</button>
      </div>
      <table class="cg-code-table">
        <tbody>
          ${codeRows}
        </tbody>
      </table>
    </aside>
  </main>

  <script>${CODE_GUIDE_SCRIPT}</script>
</body>
</html>
`;
}
