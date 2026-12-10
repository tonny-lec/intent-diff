export const REPORT_CSS = `
:root {
  color-scheme: light dark;
  --bg: light-dark(#f6f8fa, #0d1117);
  --surface: light-dark(#ffffff, #161b22);
  --surface-muted: light-dark(#f3f4f6, #1f242c);
  --border: light-dark(#d0d7de, #30363d);
  --text: light-dark(#1f2328, #e6edf3);
  --text-muted: light-dark(#656d76, #8b949e);
  --accent: light-dark(#0969da, #58a6ff);
  --accent-soft: light-dark(#ddf4ff, #13233a);
  --ok: light-dark(#1a7f37, #3fb950);
  --ok-soft: light-dark(#dafbe1, #12261e);
  --warn: light-dark(#9a6700, #d29922);
  --warn-soft: light-dark(#fff8c5, #2b2111);
  --danger: light-dark(#cf222e, #f85149);
  --danger-soft: light-dark(#ffebe9, #31171a);
  --diff-add-bg: light-dark(#e6ffec, #12261e);
  --diff-add-gutter: light-dark(#ccffd8, #193829);
  --diff-del-bg: light-dark(#ffebe9, #31171a);
  --diff-del-gutter: light-dark(#ffd7d5, #4b1d22);
  --diff-ctx-gutter: light-dark(#f6f8fa, #161b22);
  --highlight: light-dark(#fff8c5, #3b2e13);
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

:root:has(> head > meta[name="color-scheme"][content="dark"]) {
  color-scheme: dark;
}

:root:has(> head > meta[name="color-scheme"][content="light"]) {
  color-scheme: light;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: var(--sans);
  font-size: 14px;
  line-height: 1.5;
  color: var(--text);
  background: var(--bg);
}

a {
  color: var(--accent);
  text-decoration: none;
}

a:hover {
  text-decoration: underline;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 20px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.topbar-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.repo-title {
  font-weight: 700;
  font-size: 16px;
}

.branch-pill,
.stat-pill,
.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid var(--border);
  background: var(--surface-muted);
}

.branch-pill {
  font-family: var(--mono);
  font-weight: 500;
}

.stat-add {
  color: var(--ok);
}

.stat-del {
  color: var(--danger);
}

.badge-aligned,
.badge-ready,
.badge-low {
  color: var(--ok);
  background: var(--ok-soft);
  border-color: transparent;
}

.badge-partial,
.badge-needs-attention,
.badge-medium,
.badge-question {
  color: var(--warn);
  background: var(--warn-soft);
  border-color: transparent;
}

.badge-drift,
.badge-block,
.badge-high,
.badge-risk {
  color: var(--danger);
  background: var(--danger-soft);
  border-color: transparent;
}

.badge-unverified,
.badge-intent-check,
.badge-note {
  color: var(--accent);
  background: var(--accent-soft);
  border-color: transparent;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  padding: 5px 12px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.btn:hover {
  background: var(--surface-muted);
}

.btn-primary {
  background: var(--accent);
  color: #ffffff;
  border-color: transparent;
}

.btn-primary:hover {
  opacity: 0.92;
  background: var(--accent);
}

.btn-sm {
  min-height: 24px;
  padding: 2px 8px;
  font-size: 12px;
}

.container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
  display: grid;
  gap: 20px;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
}

.card-header {
  padding: 12px 16px;
  background: var(--surface-muted);
  border-bottom: 1px solid var(--border);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.card-body {
  padding: 16px;
}

h1, h2, h3 {
  margin: 0;
}

.summary-overview {
  margin: 8px 0 0;
  color: var(--text-muted);
}

.intent-table {
  width: 100%;
  border-collapse: collapse;
}

.intent-table th,
.intent-table td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  vertical-align: top;
}

.intent-table th {
  font-size: 12px;
  color: var(--text-muted);
  background: var(--surface-muted);
}

.intent-table tr:last-child td {
  border-bottom: none;
}

.evidence-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}

.evidence-link {
  font-family: var(--mono);
  font-size: 12px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface-muted);
  border: 1px solid var(--border);
}

.intent-controls {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 170px;
}

.intent-decision-group {
  display: flex;
  gap: 4px;
}

.decision-btn[aria-pressed="true"][data-decision="agreed"] {
  background: var(--ok-soft);
  color: var(--ok);
  border-color: var(--ok);
}

.decision-btn[aria-pressed="true"][data-decision="needs-fix"] {
  background: var(--danger-soft);
  color: var(--danger);
  border-color: var(--danger);
}

.inline-input,
.note-textarea {
  width: 100%;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}

.risk-list {
  display: grid;
  gap: 10px;
  padding: 14px 16px;
}

.risk-item {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
}

.risk-item-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}

.risk-item p {
  margin: 6px 0 0;
  color: var(--text-muted);
}

.topic-group {
  display: grid;
  gap: 12px;
}

.group-title-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.order-badge {
  font-family: var(--mono);
  font-size: 12px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--accent);
  color: #ffffff;
}

.review-checkbox-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  cursor: pointer;
}

.file-block {
  border-top: 1px solid var(--border);
}

.file-header {
  list-style: none;
  cursor: pointer;
  padding: 8px 16px;
  background: var(--surface-muted);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-family: var(--mono);
  font-size: 13px;
  user-select: none;
}

.file-header::-webkit-details-marker {
  display: none;
}

.file-header:hover {
  background: var(--bg);
}

details.file-block[open] > summary.file-header {
  border-bottom: 1px solid var(--border);
}

.file-header-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.file-chevron {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  color: var(--text-muted);
  transition: transform 0.12s ease;
}

.file-chevron::before {
  content: "\\25B8";
}

details.file-block[open] > summary .file-chevron {
  transform: rotate(90deg);
}

.file-note {
  padding: 8px 16px;
  background: var(--accent-soft);
  border-bottom: 1px solid var(--border);
  font-size: 13px;
}

.hunk-header {
  padding: 4px 16px;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--text-muted);
  background: var(--surface-muted);
  border-bottom: 1px solid var(--border);
}

.diff-scroll {
  overflow-x: auto;
}

.diff-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--mono);
  font-size: 12.5px;
  line-height: 1.45;
}

.diff-row td {
  padding: 0;
  vertical-align: top;
}

.diff-row.flash-target td {
  background: var(--highlight) !important;
}

.diff-act {
  width: 28px;
  min-width: 28px;
  text-align: center;
  background: var(--diff-ctx-gutter);
  border-right: 1px solid var(--border);
  user-select: none;
}

.line-note-trigger {
  opacity: 0.4;
  border: none;
  background: transparent;
  color: var(--accent);
  font-weight: 700;
  cursor: pointer;
  width: 24px;
  height: 20px;
  padding: 0;
}

.diff-row:hover .line-note-trigger,
.line-note-trigger:focus-visible {
  opacity: 1;
}

.diff-num {
  width: 48px;
  min-width: 48px;
  padding: 0 8px !important;
  text-align: right;
  color: var(--text-muted);
  background: var(--diff-ctx-gutter);
  border-right: 1px solid var(--border);
  user-select: none;
}

.diff-code {
  padding: 0 12px !important;
  white-space: pre;
}

.diff-row.kind-add td.diff-code {
  background: var(--diff-add-bg);
}

.diff-row.kind-add td.diff-num,
.diff-row.kind-add td.diff-act {
  background: var(--diff-add-gutter);
}

.diff-row.kind-delete td.diff-code {
  background: var(--diff-del-bg);
}

.diff-row.kind-delete td.diff-num,
.diff-row.kind-delete td.diff-act {
  background: var(--diff-del-gutter);
}

.comment-thread-row td {
  padding: 8px 16px;
  background: var(--bg);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
}

.ai-comment {
  border: 1px solid var(--border);
  border-left: 4px solid var(--accent);
  border-radius: 6px;
  background: var(--surface);
  padding: 8px 12px;
  font-family: var(--sans);
}

.ai-comment[data-kind="risk"] {
  border-left-color: var(--danger);
}

.ai-comment[data-kind="question"] {
  border-left-color: var(--warn);
}

.ai-comment-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 12px;
}

.ai-comment-body {
  white-space: pre-wrap;
}

.user-note-box {
  border: 1px solid var(--accent);
  border-radius: 6px;
  background: var(--surface);
  padding: 10px 12px;
  font-family: var(--sans);
  display: grid;
  gap: 8px;
}

.user-note-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.mechanical-details summary {
  padding: 12px 16px;
  font-weight: 600;
  cursor: pointer;
  background: var(--surface-muted);
}

.mechanical-list {
  margin: 0;
  padding: 12px 16px;
  list-style: none;
  display: grid;
  gap: 8px;
}

.mechanical-list li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
  font-family: var(--mono);
  font-size: 13px;
}

.mechanical-list li:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

dialog {
  width: min(760px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
}

dialog::backdrop {
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(2px);
}

.dialog-inner {
  padding: 16px;
  display: grid;
  gap: 12px;
}

.dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.feedback-preview {
  width: 100%;
  min-height: 220px;
  padding: 10px;
  font-family: var(--mono);
  font-size: 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text);
}

.dialog-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.copy-status {
  font-size: 12px;
  font-weight: 600;
  color: var(--ok);
  min-height: 18px;
}

.empty-note {
  padding: 12px 16px;
  color: var(--text-muted);
  font-style: italic;
}
`;
