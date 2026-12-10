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
  guideTab: string;
  sourceTab: string;
  tocHeading: string;
  tocOverview: string;
  tocAlgorithm: string;
  tocDeclarative: string;
  tocMechanics: string;
  tocBoundaries: string;
  tocIdioms: string;
  tocWatchouts: string;
  tocApplied: string;
  hideCode: string;
  showCode: string;
  themeToggle: string;
  linesUnit: string;
  focusPrefix: string;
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
  backToGuide: string;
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
  guideTab: "ガイド",
  sourceTab: "コード",
  tocHeading: "目次",
  tocOverview: "全体像・入出力",
  tocAlgorithm: "アルゴリズム",
  tocDeclarative: "ルール・契約",
  tocMechanics: "構文・仕組み",
  tocBoundaries: "外部境界",
  tocIdioms: "普遍概念・イディオム",
  tocWatchouts: "前提・違和感",
  tocApplied: "語彙・思考実験",
  hideCode: "コードを隠す",
  showCode: "コードを表示",
  themeToggle: "テーマ",
  linesUnit: "行",
  focusPrefix: "範囲",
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
  flowTitle: "処理・データフロー",
  supportingGroupTitle: "補助処理",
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
  impactLabel: "影響",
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
  backToGuide: "← ガイド",
  clearHighlight: "解除",
  activeRangeNone: "解説や行リンクをクリック",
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
  guideTab: "Guide",
  sourceTab: "Code",
  tocHeading: "Contents",
  tocOverview: "Overview",
  tocAlgorithm: "Algorithm",
  tocDeclarative: "Contracts",
  tocMechanics: "Mechanics",
  tocBoundaries: "Boundaries",
  tocIdioms: "Idioms",
  tocWatchouts: "Watchouts",
  tocApplied: "Prompting & Quiz",
  hideCode: "Hide Code",
  showCode: "Show Code",
  themeToggle: "Theme",
  linesUnit: "lines",
  focusPrefix: "Focus",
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
  backToGuide: "← Guide",
  clearHighlight: "Clear",
  activeRangeNone: "Click any block or line link",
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

function renderLineLink(range: LineRange): string {
  return `<button type="button" class="cg-line-link" data-jump-start="${range.startLine}" data-jump-end="${range.endLine}">${escapeHtml(formatLineLabel(range))}</button>`;
}

function syncAttrs(range: LineRange | undefined, priority: number): string {
  if (range === undefined) {
    return "";
  }
  return ` data-sync-start="${range.startLine}" data-sync-end="${range.endLine}" data-sync-priority="${priority}"`;
}

function renderEvidenceTag(kind: EvidenceKind, labels: UiLabels): string {
  return `<span class="cg-quiet-tag cg-ev-${escapeHtml(kind)}">${escapeHtml(labels.evidence[kind])}</span>`;
}

function renderCopyButton(text: string, labels: UiLabels): string {
  return `<button type="button" class="cg-btn cg-btn-sm cg-copy" data-copy-text="${escapeHtml(text)}" data-copy-label="${escapeHtml(labels.copyLabel)}" data-copied-label="${escapeHtml(labels.copiedLabel)}">${escapeHtml(labels.copyLabel)}</button>`;
}

function renderFlowTimeline(
  steps: readonly FlowStep[],
  labels: UiLabels,
): string {
  const items = steps
    .map((step, index) => {
      const jump =
        step.lineRange !== undefined ? renderLineLink(step.lineRange) : "";
      return `<li class="cg-flow-step cg-flow-${escapeHtml(step.kind)}"${syncAttrs(step.lineRange, 4)}>
  <span class="cg-flow-dot" aria-hidden="true">${index + 1}</span>
  <div class="cg-flow-content">
    <div class="cg-flow-title-row">
      <div class="cg-flow-title-left">
        <span class="cg-quiet-tag">${escapeHtml(labels.flowKinds[step.kind])}</span>
        <strong>${escapeHtml(step.label)}</strong>
      </div>
      ${jump}
    </div>
    <p class="cg-flow-detail">${escapeHtml(step.detail)}</p>
  </div>
</li>`;
    })
    .join("");

  return `<div class="cg-subsection">
  <h3 class="cg-subhead">${escapeHtml(labels.flowTitle)}</h3>
  <ol class="cg-flow-timeline">${items}</ol>
</div>`;
}

function renderSectionItem(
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
      ? `<p class="cg-ev-note">${escapeHtml(section.evidenceNote)}</p>`
      : "";

  if (compact) {
    return `<div class="cg-row-item"${syncAttrs(section.lineRange, 2)}>
  <div class="cg-row-head">
    <div class="cg-row-title">
      <span class="cg-quiet-tag">${escapeHtml(labels.tiers[section.tier])}</span>
      <strong>${escapeHtml(section.title)}</strong>
      ${renderEvidenceTag(section.evidence, labels)}
    </div>
    ${renderLineLink(section.lineRange)}
  </div>
  ${symbolsHtml}
  <p class="cg-row-body">${escapeHtml(section.what)} <span class="cg-muted">— ${escapeHtml(section.why)}</span></p>
  ${evidenceNoteHtml}
</div>`;
  }

  const altHtml =
    section.alternative !== undefined
      ? `<div class="cg-prose-block">
    <div class="cg-prose-label">${escapeHtml(labels.alternativeLabel)}</div>
    <p>${escapeHtml(section.alternative)}</p>
  </div>`
      : "";

  const traceHtml =
    section.traceExample !== undefined
      ? `<div class="cg-trace-block">
    <div class="cg-prose-label">${escapeHtml(labels.traceTitle)}: ${escapeHtml(section.traceExample.scenario)}</div>
    <ol class="cg-trace-list">
      ${section.traceExample.steps
        .map(
          (st) => `<li>
        <span class="cg-trace-label">${escapeHtml(st.label)}</span>
        <code class="cg-trace-val">${escapeHtml(st.value)}</code>
        ${st.note !== undefined ? `<span class="cg-muted">— ${escapeHtml(st.note)}</span>` : ""}
      </li>`,
        )
        .join("")}
    </ol>
  </div>`
      : "";

  return `<article class="cg-core-entry"${syncAttrs(section.lineRange, 1)}>
  <div class="cg-row-head">
    <div class="cg-row-title">
      <h3 class="cg-h3">${escapeHtml(section.title)}</h3>
      ${renderEvidenceTag(section.evidence, labels)}
    </div>
    ${renderLineLink(section.lineRange)}
  </div>
  ${symbolsHtml}
  ${evidenceNoteHtml}
  <div class="cg-prose-block">
    <div class="cg-prose-label">${escapeHtml(labels.whatLabel)}</div>
    <p>${escapeHtml(section.what)}</p>
  </div>
  <div class="cg-prose-block">
    <div class="cg-prose-label">${escapeHtml(labels.whyLabel)}</div>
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

  return `<div class="cg-row-list">
  ${items
    .map((item) => {
      const kindLabel =
        item.kind === "explicit-import"
          ? labels.explicitImport
          : labels.implicitFramework;
      const tagClass = item.kind === "implicit-framework" ? "cg-tag-warn" : "";
      const jump =
        item.lineRange !== undefined ? renderLineLink(item.lineRange) : "";
      return `<div class="cg-row-item"${syncAttrs(item.lineRange, 3)}>
    <div class="cg-row-head">
      <div class="cg-row-title">
        <span class="cg-quiet-tag ${tagClass}">${escapeHtml(kindLabel)}</span>
        <code>${escapeHtml(item.name)}</code>
        ${renderEvidenceTag(item.evidence, labels)}
      </div>
      ${jump}
    </div>
    <p class="cg-row-body">${escapeHtml(item.assumption)}</p>
  </div>`;
    })
    .join("")}
</div>`;
}

function renderIdioms(items: readonly IdiomCard[], labels: UiLabels): string {
  if (items.length === 0) {
    return `<p class="cg-muted">${escapeHtml(labels.noIdioms)}</p>`;
  }

  return `<div class="cg-bar-list">
  ${items
    .map(
      (
        item,
      ) => `<div class="cg-bar-item cg-bar-accent"${syncAttrs(item.lineRange, 3)}>
    <div class="cg-row-head">
      <div class="cg-row-title">
        <span class="cg-quiet-tag cg-tag-accent">${escapeHtml(labels.idiomAxes[item.axis])}</span>
      </div>
      ${renderLineLink(item.lineRange)}
    </div>
    <div class="cg-idiom-pair">
      <div><span class="cg-prose-label">${escapeHtml(labels.universalConcept)}:</span> ${escapeHtml(item.universalConcept)}</div>
      <div><span class="cg-prose-label">${escapeHtml(labels.languageForm)}:</span> <code>${escapeHtml(item.languageForm)}</code></div>
    </div>
    <p class="cg-row-body">${escapeHtml(item.explanation)}</p>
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

  return `<div class="cg-bar-list">
  ${items
    .map((item) => {
      const barClass =
        item.kind === "failure-mode"
          ? "cg-bar-danger"
          : item.kind === "ai-watchout"
            ? "cg-bar-warn"
            : "cg-bar-accent";
      const tagClass =
        item.kind === "failure-mode"
          ? "cg-tag-danger"
          : item.kind === "ai-watchout"
            ? "cg-tag-warn"
            : "cg-tag-accent";
      const jump =
        item.lineRange !== undefined ? renderLineLink(item.lineRange) : "";
      return `<div class="cg-bar-item ${barClass}"${syncAttrs(item.lineRange, 3)}>
    <div class="cg-row-head">
      <div class="cg-row-title">
        <span class="cg-quiet-tag ${tagClass}">${escapeHtml(labels.watchoutKinds[item.kind])}</span>
        <strong>${escapeHtml(item.title)}</strong>
        ${renderEvidenceTag(item.evidence, labels)}
      </div>
      ${jump}
    </div>
    <p class="cg-row-body">${escapeHtml(item.detail)}</p>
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
  --bg: light-dark(#fcfcfd, #0d1117);
  --surface: light-dark(#ffffff, #161b22);
  --surface-subtle: light-dark(#f4f5f7, #1c2128);
  --border: light-dark(#e5e7eb, #2d333b);
  --border-strong: light-dark(#d0d7de, #3b434d);
  --text: light-dark(#17191c, #e6edf3);
  --text-muted: light-dark(#646c75, #8b949e);
  --accent: light-dark(#0969da, #58a6ff);
  --accent-soft: light-dark(#edf5ff, #15253a);
  --ok: light-dark(#1a7f37, #3fb950);
  --ok-soft: light-dark(#eafaf1, #13281d);
  --warn: light-dark(#9a6700, #d29922);
  --warn-soft: light-dark(#fff8db, #2a2112);
  --danger: light-dark(#cf222e, #f85149);
  --danger-soft: light-dark(#ffebe9, #31171a);
  --highlight: light-dark(#fff8c5, #3b2e13);
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
:root:has(> head > meta[name="color-scheme"][content="dark"]) { color-scheme: dark; }
:root:has(> head > meta[name="color-scheme"][content="light"]) { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: var(--sans);
  font-size: 14.5px;
  line-height: 1.72;
  color: var(--text);
  background: var(--bg);
}
code {
  font-family: var(--mono);
  font-size: 12.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--surface-subtle);
}
p { margin: 0; }
.cg-topbar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 24px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}
.cg-topbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.cg-brand { font-weight: 700; font-size: 15px; }
.cg-filepath {
  font-family: var(--mono);
  font-size: 12.5px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
}
.cg-tab-group {
  display: none;
  padding: 3px;
  border-radius: 8px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  gap: 2px;
}
.cg-tab-btn {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  padding: 4px 12px;
  border-radius: 6px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.cg-tab-btn[aria-selected="true"] {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
.cg-tab-count { font-family: var(--mono); font-size: 11px; color: var(--text-muted); }
.cg-topbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.cg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 28px;
  padding: 3px 10px;
  border-radius: 6px;
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.cg-btn:hover { background: var(--surface-subtle); }
.cg-btn-sm { min-height: 24px; padding: 2px 8px; font-size: 11.5px; }
.cg-btn-subtle {
  border-color: transparent;
  background: transparent;
  color: var(--text-muted);
}
.cg-btn-subtle:hover { background: var(--surface-subtle); color: var(--text); }

/* Editorial + Synchronized Code Layout */
.cg-layout {
  max-width: 1560px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 168px minmax(460px, 680px) minmax(420px, 1fr);
  gap: 0 28px;
  align-items: start;
  padding-left: 20px;
}
.cg-toc-rail {
  position: sticky;
  top: 52px;
  padding: 28px 0;
  display: grid;
  gap: 3px;
  font-size: 12.5px;
  max-height: calc(100vh - 52px);
  overflow-y: auto;
}
.cg-toc-heading {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: 4px;
  padding-left: 8px;
}
.cg-toc-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 5px;
  color: var(--text-muted);
  font-weight: 500;
  text-decoration: none;
  border-left: 2px solid transparent;
}
.cg-toc-link:hover { background: var(--surface-subtle); color: var(--text); }
.cg-toc-link.is-active {
  color: var(--text);
  font-weight: 600;
  border-left-color: var(--accent);
}
.cg-toc-count {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--text-muted);
}
.cg-editorial-doc {
  padding: 28px 8px 84px 0;
  display: grid;
  gap: 0;
  min-width: 0;
}
.cg-code-pane {
  position: sticky;
  top: 50px;
  height: calc(100vh - 50px);
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--border);
  background: var(--surface);
  min-width: 0;
}
.cg-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-subtle);
  flex-shrink: 0;
}
.cg-code-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.cg-code-header-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.cg-code-status {
  font-family: var(--mono);
  font-size: 11.5px;
  color: var(--text-muted);
  white-space: nowrap;
}
.cg-code-scroll {
  flex: 1 1 auto;
  overflow: auto;
  position: relative;
}
.cg-back-btn { display: none; }

/* Code hidden (focused editorial reading) */
.cg-layout.is-code-hidden {
  max-width: 1000px;
  grid-template-columns: 185px minmax(0, 740px);
  gap: 40px;
  padding: 0 24px;
}
.cg-layout.is-code-hidden .cg-code-pane { display: none; }
.cg-layout.is-code-hidden .cg-editorial-doc { padding-right: 0; }

/* Medium desktop: keep Guide + Code side by side, flatten TOC strip above Guide */
@media (max-width: 1279px) and (min-width: 960px) {
  .cg-layout {
    grid-template-columns: minmax(420px, 1.05fr) minmax(380px, 1fr);
    gap: 0 20px;
    padding-left: 20px;
  }
  .cg-toc-rail {
    grid-column: 1;
    position: static;
    max-height: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 16px 0 10px;
    border-bottom: 1px solid var(--border);
  }
  .cg-toc-heading { display: none; }
  .cg-toc-link { border-left: none; padding: 3px 8px; }
  .cg-editorial-doc { grid-column: 1; padding-top: 20px; }
  .cg-code-pane { grid-column: 2; grid-row: 1 / span 2; }
  .cg-layout.is-code-hidden {
    max-width: 780px;
    grid-template-columns: 1fr;
    gap: 0;
    padding: 0 24px;
  }
}

/* Narrow viewport: tab switch fallback */
@media (max-width: 959px) {
  .cg-topbar { flex-wrap: wrap; padding: 10px 16px; }
  .cg-tab-group { display: inline-flex; }
  .cg-desktop-only { display: none; }
  .cg-layout {
    grid-template-columns: 1fr;
    padding: 0 16px 64px;
  }
  .cg-toc-rail {
    position: static;
    max-height: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 14px 0 10px;
    border-bottom: 1px solid var(--border);
  }
  .cg-toc-heading { display: none; }
  .cg-toc-link { border-left: none; padding: 3px 8px; }
  .cg-editorial-doc { padding: 20px 0 48px; }
  .cg-code-pane {
    position: static;
    height: auto;
    border-left: none;
    margin: 0 -16px;
  }
  .cg-back-btn { display: inline-flex; }
  .cg-layout[data-mobile-view="guide"] .cg-code-pane { display: none; }
  .cg-layout[data-mobile-view="source"] .cg-toc-rail,
  .cg-layout[data-mobile-view="source"] .cg-editorial-doc { display: none; }
}

/* Boxless Editorial Typography & Sections */
.cg-doc-section {
  padding: 32px 0;
  border-top: 1px solid var(--border);
  scroll-margin-top: 68px;
}
.cg-doc-section:first-child { padding-top: 0; border-top: none; }
.cg-doc-title {
  margin: 0 0 8px;
  font-size: 26px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.015em;
  word-break: break-word;
}
.cg-doc-lead { font-size: 15.5px; line-height: 1.68; color: var(--text); }
.cg-meta-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  font-size: 12.5px;
  color: var(--text-muted);
  font-family: var(--mono);
}
.cg-h2 { margin: 0 0 18px; font-size: 17px; font-weight: 700; line-height: 1.4; }
.cg-h3 { margin: 0; font-size: 15px; font-weight: 700; line-height: 1.45; }
.cg-subhead {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-muted);
  margin: 22px 0 10px;
}
.cg-muted { color: var(--text-muted); font-size: 13px; }
.cg-quiet-tag {
  display: inline-flex;
  align-items: center;
  font-size: 11.5px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--surface-subtle);
  color: var(--text-muted);
}
.cg-tag-accent, .cg-ev-idiom { background: var(--accent-soft); color: var(--accent); }
.cg-ev-fact { background: var(--ok-soft); color: var(--ok); }
.cg-tag-warn, .cg-ev-inference { background: var(--warn-soft); color: var(--warn); }
.cg-tag-danger { background: var(--danger-soft); color: var(--danger); }

.cg-line-link {
  border: none;
  background: transparent;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--accent);
  border-bottom: 1px dashed var(--accent);
  padding: 0 2px;
  cursor: pointer;
  white-space: nowrap;
}
.cg-line-link:hover { background: var(--accent-soft); }

.cg-context-quote {
  margin: 20px 0 0;
  padding: 4px 0 4px 16px;
  border-left: 2.5px solid var(--border-strong);
  color: var(--text);
}
.cg-context-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
  margin-bottom: 2px;
}
.cg-kv-list { margin-top: 20px; border-top: 1px solid var(--border); }
.cg-kv-row {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  gap: 14px;
  padding: 12px 0;
  border-bottom: 1px solid var(--border);
  align-items: baseline;
}
@media (max-width: 640px) {
  .cg-kv-row { grid-template-columns: 1fr; gap: 4px; }
}
.cg-kv-key { font-size: 12.5px; font-weight: 700; color: var(--text-muted); }
.cg-kv-val ul { margin: 0; padding-left: 18px; display: grid; gap: 4px; }

/* Vertical Flow Timeline */
.cg-subsection { margin-top: 22px; }
.cg-flow-timeline {
  list-style: none;
  margin: 0;
  padding: 4px 0 0 12px;
  border-left: 2px solid var(--border);
  display: grid;
  gap: 16px;
}
.cg-flow-step { position: relative; padding-left: 18px; }
.cg-flow-dot {
  position: absolute;
  left: -23px;
  top: 2px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--surface);
  border: 1.5px solid var(--accent);
  color: var(--accent);
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.cg-flow-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.cg-flow-title-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cg-flow-detail { margin-top: 3px; color: var(--text-muted); font-size: 13.5px; }

/* Algorithm list */
.cg-algo-list { margin: 0; padding-left: 22px; display: grid; gap: 12px; }
.cg-algo-item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border);
}
.cg-algo-item:last-child { border-bottom: none; padding-bottom: 0; }

/* Boxless Core Mechanics & Left-Bar Lists */
.cg-core-list { display: grid; gap: 28px; }
.cg-core-entry {
  border-left: 2.5px solid var(--accent);
  padding-left: 16px;
  transition: background-color 0.15s ease;
}
[data-sync-start] {
  cursor: pointer;
  border-radius: 4px;
  transition: background-color 0.12s ease;
}
[data-sync-start]:hover {
  background: var(--surface-subtle);
}
[data-sync-start].is-sync-active {
  background: linear-gradient(90deg, var(--accent-soft), transparent 78%);
}
.cg-row-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.cg-row-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.cg-symbol-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.cg-ev-note { margin-top: 6px; font-size: 12.5px; color: var(--warn); }
.cg-prose-block { margin-top: 12px; }
.cg-prose-label { font-size: 12px; font-weight: 700; color: var(--text-muted); margin-bottom: 2px; }
.cg-trace-block {
  margin-top: 14px;
  padding: 10px 0 4px 14px;
  border-left: 2px solid var(--border-strong);
}
.cg-trace-list {
  margin: 6px 0 0;
  padding-left: 18px;
  display: grid;
  gap: 5px;
  font-size: 13.5px;
}
.cg-trace-label { font-weight: 600; margin-right: 6px; }

.cg-row-list { border-top: 1px solid var(--border); }
.cg-row-item { padding: 14px 0; border-bottom: 1px solid var(--border); }
.cg-row-body { margin-top: 6px; }

.cg-boilerplate, .cg-reveal {
  margin-top: 18px;
  padding-top: 12px;
  border-top: 1px dashed var(--border-strong);
}
.cg-boilerplate > summary, .cg-reveal > summary {
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
}
.cg-boilerplate > summary:hover, .cg-reveal > summary:hover { color: var(--text); }
.cg-boilerplate > .cg-row-list { margin-top: 12px; }

.cg-bar-list { display: grid; gap: 20px; }
.cg-bar-item { padding-left: 16px; border-left: 2.5px solid var(--border-strong); }
.cg-bar-accent { border-left-color: var(--accent); }
.cg-bar-warn { border-left-color: var(--warn); }
.cg-bar-danger { border-left-color: var(--danger); }
.cg-idiom-pair { margin-top: 6px; display: grid; gap: 4px; font-size: 14px; }
.cg-impact { margin-top: 6px; font-size: 13px; color: var(--danger); }

.cg-vocab-phrase {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
  padding: 6px 0 6px 12px;
  border-left: 2px solid var(--accent);
  font-family: var(--mono);
  font-size: 12.5px;
}
.cg-thought-block {
  margin-top: 24px;
  padding-left: 16px;
  border-left: 2.5px solid var(--accent);
}
.cg-thought-q { font-size: 15.5px; font-weight: 600; margin-top: 4px; }
.cg-reveal-body { margin-top: 12px; display: grid; gap: 4px; }

/* Code Table */
.cg-code-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--mono);
  font-size: 12px;
  line-height: 1.55;
}
.cg-line { cursor: pointer; }
.cg-line:hover { background: var(--surface-subtle); }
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
  const layout = document.getElementById("cg-layout");
  const codeScroll = document.getElementById("cg-code-scroll");
  const statusEl = document.getElementById("cg-active-range");
  const clearBtn = document.getElementById("cg-clear-highlight");
  const toggleCodeBtn = document.getElementById("cg-toggle-code");
  const backBtn = document.getElementById("cg-back-to-guide");
  const themeBtn = document.getElementById("cg-theme-toggle");
  const tabBtns = document.querySelectorAll("[data-tab]");

  let savedGuideScrollY = 0;

  function isNarrowViewport() {
    return window.innerWidth < 960;
  }

  function switchMobileTab(nextTab) {
    if (!layout) return;
    if (nextTab === "source" && layout.getAttribute("data-mobile-view") !== "source") {
      savedGuideScrollY = window.scrollY;
    }
    layout.setAttribute("data-mobile-view", nextTab);
    tabBtns.forEach((btn) => {
      btn.setAttribute("aria-selected", btn.getAttribute("data-tab") === nextTab ? "true" : "false");
    });
    if (nextTab === "guide") {
      window.scrollTo({ top: savedGuideScrollY, behavior: "instant" });
    }
  }

  function clearHighlights() {
    document.querySelectorAll(".cg-line.is-highlighted").forEach((row) => {
      row.classList.remove("is-highlighted");
    });
    document.querySelectorAll("[data-sync-start].is-sync-active").forEach((el) => {
      el.classList.remove("is-sync-active");
    });
    if (statusEl) {
      statusEl.textContent = statusEl.getAttribute("data-empty-label") || "";
    }
  }

  function highlightCodeRange(start, end, scrollCode, sourceEl) {
    clearHighlights();
    if (sourceEl) {
      sourceEl.classList.add("is-sync-active");
    }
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
    if (scrollCode && firstRow) {
      if (isNarrowViewport()) {
        firstRow.scrollIntoView({ behavior: "smooth", block: "center" });
      } else if (codeScroll) {
        const targetTop = Math.max(0, firstRow.offsetTop - codeScroll.clientHeight * 0.25);
        codeScroll.scrollTo({ top: targetTop, behavior: "smooth" });
      }
    }
  }

  function findBestGuideBlock(lineNum) {
    const candidates = Array.from(document.querySelectorAll("[data-sync-start][data-sync-end]"));
    let best = null;
    let bestPriority = Infinity;
    let bestSpan = Infinity;
    for (const el of candidates) {
      const start = Number.parseInt(el.getAttribute("data-sync-start") || "", 10);
      const end = Number.parseInt(el.getAttribute("data-sync-end") || "", 10);
      if (!Number.isInteger(start) || !Number.isInteger(end)) continue;
      if (lineNum < start || lineNum > end) continue;
      const priority = Number.parseInt(el.getAttribute("data-sync-priority") || "9", 10);
      const span = end - start;
      if (priority < bestPriority || (priority === bestPriority && span < bestSpan)) {
        best = { el, start, end };
        bestPriority = priority;
        bestSpan = span;
      }
    }
    return best;
  }

  function setCodeHidden(hidden) {
    if (!layout || !toggleCodeBtn) return;
    layout.classList.toggle("is-code-hidden", hidden);
    const showLabel = toggleCodeBtn.getAttribute("data-show-label") || "Show Code";
    const hideLabel = toggleCodeBtn.getAttribute("data-hide-label") || "Hide Code";
    toggleCodeBtn.textContent = hidden ? showLabel : hideLabel;
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const tabBtn = target.closest("[data-tab]");
    if (tabBtn) {
      const next = tabBtn.getAttribute("data-tab");
      if (next === "guide" || next === "source") {
        switchMobileTab(next);
      }
      return;
    }

    const jumpBtn = target.closest("[data-jump-start][data-jump-end]");
    if (jumpBtn) {
      event.preventDefault();
      event.stopPropagation();
      const start = Number.parseInt(jumpBtn.getAttribute("data-jump-start") || "", 10);
      const end = Number.parseInt(jumpBtn.getAttribute("data-jump-end") || "", 10);
      if (Number.isInteger(start) && Number.isInteger(end)) {
        if (isNarrowViewport()) {
          switchMobileTab("source");
        } else if (layout && layout.classList.contains("is-code-hidden")) {
          setCodeHidden(false);
        }
        const host = jumpBtn.closest("[data-sync-start]");
        highlightCodeRange(start, end, true, host);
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
      return;
    }

    const selection = window.getSelection();
    if (selection && selection.toString().length > 0) {
      return;
    }

    const codeRow = target.closest("tr.cg-line[data-line]");
    if (codeRow) {
      const lineNum = Number.parseInt(codeRow.getAttribute("data-line") || "", 10);
      if (Number.isInteger(lineNum)) {
        const match = findBestGuideBlock(lineNum);
        if (match) {
          let parentDetails = match.el.closest("details");
          while (parentDetails) {
            parentDetails.open = true;
            parentDetails = parentDetails.parentElement ? parentDetails.parentElement.closest("details") : null;
          }
          if (isNarrowViewport()) {
            switchMobileTab("guide");
          }
          highlightCodeRange(match.start, match.end, false, match.el);
          match.el.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
          highlightCodeRange(lineNum, lineNum, false, null);
        }
      }
      return;
    }

    if (!target.closest("a, summary, button, input, textarea")) {
      const syncBlock = target.closest("[data-sync-start][data-sync-end]");
      if (syncBlock) {
        const start = Number.parseInt(syncBlock.getAttribute("data-sync-start") || "", 10);
        const end = Number.parseInt(syncBlock.getAttribute("data-sync-end") || "", 10);
        if (Number.isInteger(start) && Number.isInteger(end)) {
          highlightCodeRange(start, end, !isNarrowViewport(), syncBlock);
        }
      }
    }
  });

  if (clearBtn) {
    clearBtn.addEventListener("click", clearHighlights);
  }
  if (backBtn) {
    backBtn.addEventListener("click", () => switchMobileTab("guide"));
  }
  if (toggleCodeBtn && layout) {
    toggleCodeBtn.addEventListener("click", () => {
      setCodeHidden(!layout.classList.contains("is-code-hidden"));
    });
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      clearHighlights();
    }
  });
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

  const tocLinks = Array.from(document.querySelectorAll(".cg-toc-link"));
  const sections = tocLinks
    .map((link) => {
      const href = link.getAttribute("href") || "";
      return href.startsWith("#") ? document.getElementById(href.slice(1)) : null;
    })
    .filter((el) => el !== null);

  if ("IntersectionObserver" in window && sections.length > 0) {
    const tocObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute("id");
            tocLinks.forEach((link) => {
              link.classList.toggle("is-active", link.getAttribute("href") === "#" + id);
            });
          }
        }
      },
      { rootMargin: "-18% 0px -70% 0px", threshold: 0 },
    );
    sections.forEach((sec) => tocObserver.observe(sec));
  }
})();
`;

/** Renders a self-contained, offline Editorial HTML guide paired with a click-synchronized Source Code column. */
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
  const tocSec2Label =
    guide.archetype === "declarative"
      ? labels.tocDeclarative
      : labels.tocAlgorithm;

  const metaParts = [
    packet.language,
    `${packet.totalLines} ${labels.linesUnit}`,
    ...(packet.focus !== undefined
      ? [
          `${labels.focusPrefix}: ${packet.focus.query} (L${packet.focus.startLine}–L${packet.focus.endLine})`,
        ]
      : []),
    ...(packet.gitCommit !== undefined ? [`git:${packet.gitCommit}`] : []),
    `sha:${packet.fileSha256.slice(0, 12)}`,
    packet.extractedAt,
  ];

  const callersHtml =
    guide.overview.callers.length > 0
      ? `<ul>${guide.overview.callers
          .map(
            (c) =>
              `<li><code>${escapeHtml(c.location)}</code> — ${escapeHtml(c.role)} ${renderEvidenceTag(c.evidence, labels)}</li>`,
          )
          .join("")}</ul>`
      : `<span class="cg-muted">${escapeHtml(labels.noCallers)}</span>`;

  const sideEffectsHtml =
    guide.overview.sideEffects.length > 0
      ? `<ul>${guide.overview.sideEffects.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ul>`
      : `<span class="cg-muted">${escapeHtml(labels.noneLabel)}</span>`;

  const inputsHtml =
    guide.overview.inputs.length > 0
      ? `<ul>${guide.overview.inputs.map((i) => `<li><code>${escapeHtml(i.name)}</code>${i.typeHint !== undefined ? ` (<code>${escapeHtml(i.typeHint)}</code>)` : ""}: ${escapeHtml(i.description)}</li>`).join("")}</ul>`
      : `<span class="cg-muted">${escapeHtml(labels.noneLabel)}</span>`;

  const outputsHtml =
    guide.overview.outputs.length > 0
      ? `<ul>${guide.overview.outputs.map((o) => `<li><code>${escapeHtml(o.name)}</code>${o.typeHint !== undefined ? ` (<code>${escapeHtml(o.typeHint)}</code>)` : ""}: ${escapeHtml(o.description)}</li>`).join("")}</ul>`
      : `<span class="cg-muted">${escapeHtml(labels.noneLabel)}</span>`;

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

  const tocItems = [
    {
      href: "#sec-overview",
      label: labels.tocOverview,
      count: `${guide.overview.flowSteps.length}`,
    },
    {
      href: "#sec-algorithm",
      label: tocSec2Label,
      count: `${guide.algorithm.length}`,
    },
    {
      href: "#sec-mechanics",
      label: labels.tocMechanics,
      count: `${guide.sections.length}`,
    },
    {
      href: "#sec-boundaries",
      label: labels.tocBoundaries,
      count: `${guide.boundaries.length}`,
    },
    {
      href: "#sec-idioms",
      label: labels.tocIdioms,
      count: `${guide.idioms.length}`,
    },
    {
      href: "#sec-watchouts",
      label: labels.tocWatchouts,
      count: `${guide.watchouts.length}`,
    },
    {
      href: "#sec-applied",
      label: labels.tocApplied,
      count: `${guide.vocabulary.length}`,
    },
  ];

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
    <div class="cg-topbar-left">
      <span class="cg-brand">code-guide</span>
      <span class="cg-filepath">${escapeHtml(packet.displayPath)}</span>
      <span class="cg-quiet-tag cg-tag-accent">${escapeHtml(labels.archetypes[guide.archetype])}</span>
    </div>
    <div class="cg-tab-group" role="tablist">
      <button type="button" class="cg-tab-btn" role="tab" aria-selected="true" data-tab="guide">${escapeHtml(labels.guideTab)}</button>
      <button type="button" class="cg-tab-btn" role="tab" aria-selected="false" data-tab="source">${escapeHtml(labels.sourceTab)} <span class="cg-tab-count">${packet.totalLines}</span></button>
    </div>
    <div class="cg-topbar-right">
      <button type="button" id="cg-toggle-code" class="cg-btn cg-btn-subtle cg-desktop-only" data-hide-label="${escapeHtml(labels.hideCode)}" data-show-label="${escapeHtml(labels.showCode)}">${escapeHtml(labels.hideCode)}</button>
      <button type="button" id="cg-theme-toggle" class="cg-btn cg-btn-subtle">${escapeHtml(labels.themeToggle)}</button>
    </div>
  </header>

  <main class="cg-layout" id="cg-layout" data-mobile-view="guide">
    <nav class="cg-toc-rail" aria-label="${escapeHtml(labels.tocHeading)}">
      <div class="cg-toc-heading">${escapeHtml(labels.tocHeading)}</div>
      ${tocItems
        .map(
          (item, idx) =>
            `<a class="cg-toc-link${idx === 0 ? " is-active" : ""}" href="${item.href}"><span>${escapeHtml(item.label)}</span><span class="cg-toc-count">${escapeHtml(item.count)}</span></a>`,
        )
        .join("")}
    </nav>

    <article class="cg-editorial-doc">
      <section class="cg-doc-section" id="sec-overview">
        <h1 class="cg-doc-title">${escapeHtml(packet.displayPath)}</h1>
        <p class="cg-doc-lead">${escapeHtml(guide.overview.oneLineSummary)}</p>
        <div class="cg-meta-line">${escapeHtml(metaParts.join(" · "))}</div>

        <blockquote class="cg-context-quote">
          <div class="cg-context-label">${escapeHtml(labels.businessContext)}</div>
          <p>${escapeHtml(guide.overview.businessContext)}</p>
        </blockquote>

        <div class="cg-kv-list">
          <div class="cg-kv-row">
            <div class="cg-kv-key">${escapeHtml(labels.inputs)}</div>
            <div class="cg-kv-val">${inputsHtml}</div>
          </div>
          <div class="cg-kv-row">
            <div class="cg-kv-key">${escapeHtml(labels.outputs)}</div>
            <div class="cg-kv-val">${outputsHtml}</div>
          </div>
          <div class="cg-kv-row">
            <div class="cg-kv-key">${escapeHtml(labels.sideEffects)}</div>
            <div class="cg-kv-val">${sideEffectsHtml}</div>
          </div>
          <div class="cg-kv-row">
            <div class="cg-kv-key">${escapeHtml(labels.callers)}</div>
            <div class="cg-kv-val">${callersHtml}</div>
          </div>
        </div>

        ${renderFlowTimeline(guide.overview.flowSteps, labels)}
      </section>

      <section class="cg-doc-section" id="sec-algorithm">
        <h2 class="cg-h2">${escapeHtml(section2Title)}</h2>
        <ol class="cg-algo-list">
          ${guide.algorithm
            .map(
              (a) => `<li class="cg-algo-item"${syncAttrs(a.lineRange, 4)}>
            <span>${escapeHtml(a.summary)}</span>
            ${renderLineLink(a.lineRange)}
          </li>`,
            )
            .join("")}
        </ol>
      </section>

      <section class="cg-doc-section" id="sec-mechanics">
        <h2 class="cg-h2">${escapeHtml(labels.sec3Title)}</h2>
        ${
          coreSections.length > 0
            ? `<div class="cg-core-list">
          ${coreSections.map((s) => renderSectionItem(s, labels, false)).join("")}
        </div>`
            : ""
        }
        ${
          supportingSections.length > 0
            ? `<h3 class="cg-subhead">${escapeHtml(labels.supportingGroupTitle)}</h3>
        <div class="cg-row-list">
          ${supportingSections.map((s) => renderSectionItem(s, labels, true)).join("")}
        </div>`
            : ""
        }
        ${
          boilerplateSections.length > 0
            ? `<details class="cg-boilerplate">
          <summary>${escapeHtml(labels.boilerplateSummary(boilerplateSections.length))}</summary>
          <div class="cg-row-list">
            ${boilerplateSections.map((s) => renderSectionItem(s, labels, true)).join("")}
          </div>
        </details>`
            : ""
        }
      </section>

      <section class="cg-doc-section" id="sec-boundaries">
        <h2 class="cg-h2">${escapeHtml(labels.sec4Title)}</h2>
        ${renderBoundaries(guide.boundaries, labels)}
      </section>

      <section class="cg-doc-section" id="sec-idioms">
        <h2 class="cg-h2">${escapeHtml(labels.sec5Title)}</h2>
        ${renderIdioms(guide.idioms, labels)}
      </section>

      <section class="cg-doc-section" id="sec-watchouts">
        <h2 class="cg-h2">${escapeHtml(labels.sec6Title)}</h2>
        ${renderWatchouts(guide.watchouts, labels)}
      </section>

      <section class="cg-doc-section" id="sec-applied">
        <h2 class="cg-h2">${escapeHtml(labels.sec7Title)}</h2>
        <h3 class="cg-subhead">${escapeHtml(labels.vocabularyTitle)}</h3>
        <div class="cg-row-list">
          ${guide.vocabulary
            .map(
              (v) => `<div class="cg-row-item">
            <strong>${escapeHtml(v.term)}</strong>
            <p class="cg-muted">${escapeHtml(v.universalMeaning)}</p>
            <div class="cg-vocab-phrase">
              <span><strong>${escapeHtml(labels.aiPromptPhrase)}:</strong> ${escapeHtml(v.aiPromptPhrase)}</span>
              ${renderCopyButton(v.aiPromptPhrase, labels)}
            </div>
          </div>`,
            )
            .join("")}
        </div>

        <div class="cg-thought-block">
          <div class="cg-prose-label">${escapeHtml(labels.thoughtTitle)}</div>
          <p class="cg-thought-q">${escapeHtml(guide.thoughtExperiment.question)}</p>
          <details class="cg-reveal">
            <summary>${escapeHtml(labels.revealSummary)}</summary>
            <div class="cg-reveal-body">
              <div class="cg-prose-block">
                <div class="cg-prose-label">${escapeHtml(labels.targetLinesLabel)}</div>
                <div class="cg-symbol-row">
                  ${guide.thoughtExperiment.answer.targetLines.map(renderLineLink).join(" ")}
                </div>
              </div>
              <div class="cg-prose-block">
                <div class="cg-prose-label">${escapeHtml(labels.approachLabel)}</div>
                <p>${escapeHtml(guide.thoughtExperiment.answer.approach)}</p>
              </div>
              <div class="cg-prose-block">
                <div class="cg-prose-label">${escapeHtml(labels.aiPromptExampleLabel)}</div>
                <div class="cg-vocab-phrase">
                  <span>${escapeHtml(guide.thoughtExperiment.answer.aiPromptExample)}</span>
                  ${renderCopyButton(guide.thoughtExperiment.answer.aiPromptExample, labels)}
                </div>
              </div>
              <div class="cg-prose-block">
                <div class="cg-prose-label">${escapeHtml(labels.pitfallLabel)}</div>
                <p class="cg-impact">${escapeHtml(guide.thoughtExperiment.answer.pitfall)}</p>
              </div>
            </div>
          </details>
        </div>
      </section>
    </article>

    <aside class="cg-code-pane" id="cg-code-pane">
      <div class="cg-code-header">
        <div class="cg-code-header-left">
          <button type="button" id="cg-back-to-guide" class="cg-btn cg-btn-sm cg-back-btn">${escapeHtml(labels.backToGuide)}</button>
          <span class="cg-filepath">${escapeHtml(packet.displayPath)}</span>
          <span id="cg-active-range" class="cg-code-status" data-empty-label="${escapeHtml(labels.activeRangeNone)}">${escapeHtml(labels.activeRangeNone)}</span>
        </div>
        <div class="cg-code-header-right">
          <button type="button" id="cg-clear-highlight" class="cg-btn cg-btn-sm">${escapeHtml(labels.clearHighlight)}</button>
        </div>
      </div>
      <div class="cg-code-scroll" id="cg-code-scroll">
        <table class="cg-code-table">
          <tbody>
            ${codeRows}
          </tbody>
        </table>
      </div>
    </aside>
  </main>

  <script>${CODE_GUIDE_SCRIPT}</script>
</body>
</html>
`;
}
