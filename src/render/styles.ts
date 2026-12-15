export const REPORT_CSS = `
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
  --diff-add-bg: light-dark(#e8fced, #12261e);
  --diff-add-gutter: light-dark(#d3f9de, #183628);
  --diff-del-bg: light-dark(#ffebe9, #31171a);
  --diff-del-gutter: light-dark(#ffd7d5, #481c21);
  --diff-ctx-gutter: light-dark(#f8f9fb, #161b22);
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
  line-height: 1.55;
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

code {
  font-family: var(--mono);
  font-size: 12px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--surface-subtle);
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
  padding: 10px 24px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.topbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.repo-title {
  font-weight: 700;
  font-size: 15px;
}

.branch-text {
  font-family: var(--mono);
  font-size: 12px;
  color: var(--text-muted);
}

.status-dot-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-subtle);
  color: var(--text);
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-muted);
  flex-shrink: 0;
}

.status-dot-warn { background: var(--warn); }
.status-dot-danger { background: var(--danger); }
.status-dot-ok { background: var(--ok); }

.status-pill-warn { background: var(--warn-soft); color: var(--warn); }
.status-pill-danger { background: var(--danger-soft); color: var(--danger); }
.status-pill-ok { background: var(--ok-soft); color: var(--ok); }

.tab-group {
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  gap: 2px;
}

.tab-btn {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  padding: 5px 14px;
  border-radius: 6px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tab-btn:hover {
  color: var(--text);
}

.tab-btn[aria-selected="true"] {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.tab-count {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--text-muted);
}

.topbar-right {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 30px;
  padding: 4px 11px;
  border-radius: 6px;
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.btn:hover {
  background: var(--surface-subtle);
}

.btn-subtle {
  border-color: transparent;
  background: transparent;
  color: var(--text-muted);
}

.btn-subtle:hover {
  background: var(--surface-subtle);
  color: var(--text);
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

@media (max-width: 860px) {
  .topbar {
    grid-template-columns: 1fr;
    justify-items: start;
  }
  .topbar-right {
    justify-content: flex-start;
  }
}

/* A3 Editorial Shell */
.editorial-shell {
  max-width: 1000px;
  margin: 0 auto;
  padding: 28px 24px 64px;
  display: grid;
  grid-template-columns: 175px minmax(0, 740px);
  gap: 36px;
  align-items: start;
}

.toc-rail {
  position: sticky;
  top: 72px;
  display: grid;
  gap: 3px;
  font-size: 12px;
}

.toc-heading {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: 4px;
  padding-left: 8px;
}

.toc-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  border-radius: 5px;
  color: var(--text-muted);
  font-weight: 500;
  border-left: 2px solid transparent;
}

.toc-link:hover {
  background: var(--surface-subtle);
  color: var(--text);
  text-decoration: none;
}

.toc-link.is-active {
  color: var(--text);
  font-weight: 600;
  border-left-color: var(--accent);
}

.toc-badge {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--danger);
}

.toc-count {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--text-muted);
}

@media (max-width: 900px) {
  .editorial-shell {
    grid-template-columns: 1fr;
    gap: 18px;
    padding-top: 20px;
  }
  .toc-rail {
    position: static;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    border-bottom: 1px solid var(--border);
    padding-bottom: 10px;
  }
  .toc-heading {
    display: none;
  }
  .toc-link {
    border-left: none;
    padding: 3px 8px;
  }
}

.editorial-doc {
  display: grid;
  gap: 0;
}

.doc-section {
  padding: 20px 0;
  border-top: 1px solid var(--border);
  scroll-margin-top: 70px;
}

.doc-section:first-child {
  padding-top: 0;
  border-top: none;
}

.doc-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.doc-title {
  margin: 0 0 6px;
  font-size: 21px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.01em;
}

.doc-lead {
  margin: 0;
  font-size: 14px;
  color: var(--text-muted);
}

.doc-meta-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--text-muted);
}

.section-title-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.section-title-left {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
}

.doc-h2 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
}

.doc-hint {
  font-size: 12px;
  color: var(--text-muted);
}

.stat-add {
  color: var(--ok);
  font-family: var(--mono);
  font-weight: 600;
}

.stat-del {
  color: var(--danger);
  font-family: var(--mono);
  font-weight: 600;
}

.quiet-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--surface-subtle);
  color: var(--text-muted);
}

.tag-danger { background: var(--danger-soft); color: var(--danger); }
.tag-warn { background: var(--warn-soft); color: var(--warn); }
.tag-accent { background: var(--accent-soft); color: var(--accent); }
.tag-ok { background: var(--ok-soft); color: var(--ok); }

.evidence-link {
  font-family: var(--mono);
  font-size: 11.5px;
  color: var(--accent);
  border-bottom: 1px dashed var(--accent);
  padding: 0 2px;
}

.evidence-link:hover {
  text-decoration: none;
  background: var(--accent-soft);
}

.evidence-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

/* Slim Change Map SVG */
.figure-svg-wrap {
  padding: 4px 0;
  overflow-x: auto;
}

.change-map-svg {
  display: block;
  width: 100%;
  min-width: 540px;
  height: auto;
}

.map-node {
  cursor: pointer;
}

.map-node-box {
  fill: var(--surface);
  stroke: var(--border-strong);
  stroke-width: 1.2;
  transition: stroke 0.15s ease;
}

.map-node:hover .map-node-box,
.map-node:focus-visible .map-node-box {
  stroke: var(--accent);
  stroke-width: 1.8;
}

.map-edge-line {
  fill: none;
  stroke: var(--border-strong);
  stroke-width: 1.3;
}

.map-edge-label-bg {
  fill: var(--bg);
}

.map-edge-label {
  fill: var(--text-muted);
  font-family: var(--mono);
  font-size: 10.5px;
}

.map-node-title {
  fill: var(--text);
  font-family: var(--sans);
  font-size: 12.5px;
  font-weight: 600;
}

.map-node-sub {
  fill: var(--text-muted);
  font-family: var(--mono);
  font-size: 10.5px;
}

/* Compact 1-line summary + inline disclosure rows */
.compact-list {
  display: grid;
}

.compact-row {
  border-top: 1px solid var(--border);
  padding: 8px 0;
}

.compact-row:first-child {
  border-top: none;
  padding-top: 0;
}

.compact-row:last-child {
  padding-bottom: 0;
}

.compact-row.is-dismissed {
  opacity: 0.45;
}

.compact-details > summary {
  list-style: none;
  cursor: pointer;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 0;
}

.compact-details > summary::-webkit-details-marker {
  display: none;
}

.compact-summary-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.compact-caret {
  color: var(--text-muted);
  font-size: 11px;
  width: 12px;
  display: inline-block;
  transition: transform 0.12s ease;
}

.compact-details[open] > summary .compact-caret {
  transform: rotate(90deg);
}

.compact-summary-title {
  font-weight: 600;
  font-size: 13.5px;
}

.compact-summary-note {
  font-size: 12.5px;
  color: var(--text-muted);
}

.compact-body {
  margin: 6px 0 2px 20px;
  padding-left: 12px;
  border-left: 2px solid var(--border);
  font-size: 13px;
  color: var(--text-muted);
  display: grid;
  gap: 4px;
}

.compact-body strong {
  color: var(--text);
  font-weight: 600;
}

.whisper-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.whisper-btn {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  cursor: pointer;
}

.whisper-btn:hover {
  background: var(--surface-subtle);
  color: var(--text);
}

.whisper-btn[aria-pressed="true"][data-triage="fix"],
.whisper-btn[aria-pressed="true"][data-decision="needs-fix"] {
  background: var(--danger-soft);
  color: var(--danger);
}

.whisper-btn[aria-pressed="true"][data-triage="dismiss"] {
  background: var(--surface-subtle);
  color: var(--text);
  text-decoration: line-through;
}

.whisper-btn[aria-pressed="true"][data-decision="agreed"] {
  background: var(--ok-soft);
  color: var(--ok);
}

.inline-input,
.note-textarea {
  width: 100%;
  padding: 4px 8px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12px;
}

.intent-inline-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}

.intent-inline-controls .inline-input {
  width: 220px;
}

.rubric-disclosure {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed var(--border);
}

.rubric-disclosure summary {
  cursor: pointer;
  font-size: 12.5px;
  color: var(--text-muted);
  font-weight: 600;
  display: flex;
  justify-content: space-between;
  align-items: center;
  list-style: none;
}

.rubric-disclosure summary::-webkit-details-marker {
  display: none;
}

.rubric-list {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 6px;
}

.rubric-list li {
  display: grid;
  grid-template-columns: 210px auto 1fr;
  gap: 8px;
  align-items: baseline;
  font-size: 12.5px;
  padding-bottom: 5px;
  border-bottom: 1px solid var(--border);
}

.rubric-list li:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

@media (max-width: 680px) {
  .rubric-list li {
    grid-template-columns: 1fr;
    gap: 2px;
  }
}

.verify-heading {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 700;
  margin-bottom: 4px;
}

.verify-list {
  margin: 4px 0 0;
  padding-left: 18px;
  display: grid;
  gap: 4px;
  font-size: 13px;
  color: var(--text-muted);
}

/* Code Diff Tab */
.container-wide {
  max-width: 1380px;
  margin: 0 auto;
  padding: 24px 20px 48px;
  display: grid;
  gap: 18px;
}

.diff-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
}

.toolbar-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.muted {
  color: var(--text-muted);
  font-size: 12.5px;
}

.filter-btn {
  min-height: 26px;
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.filter-btn:hover {
  color: var(--text);
  background: var(--surface-subtle);
}

.filter-btn[aria-pressed="true"] {
  background: var(--text);
  color: var(--surface);
  border-color: transparent;
}

.jump-pill {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-subtle);
  color: var(--text);
  cursor: pointer;
  font-weight: 600;
}

.jump-pill:hover {
  border-color: var(--accent);
}

.topic-group {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  transition: box-shadow 0.2s ease;
  contain: layout style;
}

.topic-group.flash-target {
  box-shadow: 0 0 0 3px var(--accent);
}

.group-head {
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.group-head-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.group-head-main h3 {
  margin: 0;
  font-size: 14px;
}

.group-num {
  font-family: var(--mono);
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}

.group-summary {
  padding: 8px 16px;
  font-size: 13px;
  color: var(--text-muted);
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}

.review-checkbox-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
}

.file-block {
  border-top: 1px solid var(--border);
}

.file-block:first-of-type {
  border-top: none;
}

.file-header {
  list-style: none;
  cursor: pointer;
  padding: 8px 16px;
  background: var(--surface-subtle);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-family: var(--mono);
  font-size: 12.5px;
  user-select: none;
}

.file-header::-webkit-details-marker {
  display: none;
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

.file-header-path {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  overflow-wrap: anywhere;
}

.copy-file-path {
  position: relative;
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  font: bold 15px var(--mono);
}

.copy-file-path:hover,
.copy-file-path:focus-visible {
  background: var(--accent-soft);
  color: var(--accent);
}

.copy-file-path:empty::before,
.copy-file-path:empty::after {
  content: "";
  position: absolute;
  inset: 5px 9px 9px 5px;
  border: 1.5px solid currentColor;
  border-radius: 2px;
}

.copy-file-path:empty::after {
  inset: 9px 5px 5px 9px;
  background: var(--surface-subtle);
}

.file-chevron {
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
  background: var(--bg);
  border-bottom: 1px solid var(--border);
  font-size: 13px;
  color: var(--text-muted);
}

.hunk-header {
  padding: 4px 16px;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--text-muted);
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}

.diff-scroll {
  overflow-x: auto;
  contain: layout style;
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
  opacity: 0.35;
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
  width: 46px;
  min-width: 46px;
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

.diff-row.kind-add td.diff-code { background: var(--diff-add-bg); }
.diff-row.kind-add td.diff-num, .diff-row.kind-add td.diff-act { background: var(--diff-add-gutter); }
.diff-row.kind-delete td.diff-code { background: var(--diff-del-bg); }
.diff-row.kind-delete td.diff-num, .diff-row.kind-delete td.diff-act { background: var(--diff-del-gutter); }

.comment-thread-row td {
  padding: 10px 16px;
  background: var(--bg);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
}

.thread-stack {
  display: grid;
  gap: 8px;
  max-width: 860px;
}

.ai-comment {
  border: 1px solid var(--border);
  border-left: 3px solid var(--border-strong);
  border-radius: 6px;
  background: var(--surface);
  padding: 8px 12px;
  font-family: var(--sans);
}

.ai-comment[data-author-role="author"] {
  border-left-color: var(--accent);
}

.ai-comment[data-author-role="reviewer"] {
  margin-left: 18px;
  border-left-color: var(--warn);
}

.ai-comment[data-author-role="reviewer"][data-kind="contradiction"],
.ai-comment[data-author-role="reviewer"][data-kind="drift"] {
  border-left-color: var(--danger);
}

.ai-comment.is-dismissed {
  opacity: 0.52;
}

.ai-comment-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 12px;
}

.ai-comment-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--text-muted);
}

.ai-comment-meta strong {
  color: var(--text);
}

.ai-comment-body {
  white-space: pre-wrap;
  font-size: 13px;
}

.triage-group {
  display: inline-flex;
  gap: 4px;
}

.triage-btn[aria-pressed="true"][data-triage="fix"] {
  background: var(--danger-soft);
  color: var(--danger);
  border-color: var(--danger);
}

.triage-btn[aria-pressed="true"][data-triage="dismiss"] {
  background: var(--surface-subtle);
  color: var(--text-muted);
  border-color: var(--border-strong);
}

.user-note-box {
  border: 1px solid var(--accent);
  border-radius: 6px;
  background: var(--surface);
  padding: 10px 12px;
  font-family: var(--sans);
  display: grid;
  gap: 8px;
  max-width: 860px;
}

.user-note-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.mechanical-details {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
}

.mechanical-details summary {
  padding: 12px 16px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
}

.mechanical-list {
  margin: 0;
  padding: 0 16px 12px;
  list-style: none;
  display: grid;
  gap: 6px;
  font-family: var(--mono);
  font-size: 12.5px;
}

.mechanical-list li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 6px 4px 0;
  border-top: 1px solid var(--border);
  border-radius: 4px;
}

.mechanical-file-main {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.mechanical-list li.flash-target {
  background: var(--highlight);
}

.empty-note {
  padding: 12px 16px;
  color: var(--text-muted);
  font-style: italic;
}

dialog {
  width: min(720px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
}

dialog::backdrop {
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(2px);
}

.dialog-inner {
  padding: 18px;
  display: grid;
  gap: 12px;
}

.dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.dialog-head h2 {
  margin: 0;
  font-size: 15px;
}

.feedback-preview {
  width: 100%;
  min-height: 230px;
  padding: 10px;
  font-family: var(--mono);
  font-size: 12px;
  border: 1px solid var(--border-strong);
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
}

.hidden-by-tab,
.hidden-by-filter {
  display: none !important;
}

/* GitHub-style Status Badges & 5-Block Diffstat */
.status-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  border-radius: 4px;
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  border: 1px solid transparent;
}

.status-added {
  background: var(--ok-soft);
  color: var(--ok);
  border-color: color-mix(in srgb, var(--ok) 30%, transparent);
}

.status-modified {
  background: var(--warn-soft);
  color: var(--warn);
  border-color: color-mix(in srgb, var(--warn) 30%, transparent);
}

.status-deleted {
  background: var(--danger-soft);
  color: var(--danger);
  border-color: color-mix(in srgb, var(--danger) 30%, transparent);
}

.status-renamed {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 30%, transparent);
}

.status-count {
  font-weight: 600;
}

.status-count-added { color: var(--ok); }
.status-count-modified { color: var(--warn); }
.status-count-deleted { color: var(--danger); }
.status-count-renamed { color: var(--accent); }

.file-stat-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  font-family: var(--mono);
  font-size: 12px;
}

.diffstat-bar {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.diffstat-block {
  width: 7px;
  height: 7px;
  border-radius: 1.5px;
  display: inline-block;
}

.diffstat-add { background: var(--ok); }
.diffstat-del { background: var(--danger); }
.diffstat-neutral { background: var(--border-strong); opacity: 0.45; }

/* Brief Changed Files Section */
.files-view-toggle,
.sidebar-view-toggle {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
}

.files-view-toggle .btn,
.sidebar-view-toggle .btn {
  border-color: transparent;
  background: transparent;
  color: var(--text-muted);
  min-height: 22px;
  padding: 1px 8px;
  font-size: 11.5px;
}

.files-view-toggle .btn[aria-pressed="true"],
.sidebar-view-toggle .btn[aria-pressed="true"] {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.status-filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}

.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.status-chip:hover {
  color: var(--text);
  background: var(--surface-subtle);
}

.status-chip[aria-pressed="true"] {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--text);
}

.status-chip-count {
  font-family: var(--mono);
  font-size: 11px;
  opacity: 0.85;
}

.changed-files-list {
  display: grid;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  overflow: hidden;
}

.changed-file-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  border-top: 1px solid var(--border);
}

.changed-file-row:first-child {
  border-top: none;
}

.changed-file-link {
  width: 100%;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 7px 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  text-align: left;
}

.changed-file-link:hover {
  background: var(--surface-subtle);
}

.changed-file-main {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.changed-file-path {
  font-family: var(--mono);
  font-size: 12.5px;
  word-break: break-all;
}

.changed-file-dir {
  color: var(--text-muted);
}

.changed-file-name {
  font-weight: 600;
  color: var(--text);
}

.rename-arrow {
  color: var(--text-muted);
}

.group-chip {
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 600;
  padding: 0 5px;
  border-radius: 4px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  color: var(--text-muted);
}

.changed-file-row > .copy-file-path {
  grid-column: 2;
  grid-row: 1;
  margin-right: 8px;
}

.changed-file-note {
  grid-column: 1 / -1;
  padding: 0 12px 7px 37px;
  font-size: 12px;
  color: var(--text-muted);
}

.changed-file-group {
  margin-bottom: 10px;
}

.changed-file-group:last-child {
  margin-bottom: 0;
}

.changed-file-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 2px 6px;
  font-size: 12.5px;
}

.brief-mechanical-details {
  margin-top: 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  overflow: hidden;
}

.brief-mechanical-details > summary {
  padding: 8px 12px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
}

.brief-mechanical-details[open] > summary {
  border-bottom: 1px solid var(--border);
}

.brief-mechanical-details .changed-files-list {
  border: none;
  border-radius: 0;
}

/* Code Diff 2-Pane Layout & Sidebar */
.diff-layout {
  display: grid;
  grid-template-columns: 276px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}

.diff-layout.is-sidebar-collapsed {
  grid-template-columns: minmax(0, 1fr);
}

.diff-layout.is-sidebar-collapsed .diff-sidebar {
  display: none;
}

.diff-main {
  display: grid;
  gap: 18px;
  min-width: 0;
}

.diff-sidebar {
  position: sticky;
  top: 72px;
  max-height: calc(100vh - 88px);
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
}

.sidebar-head {
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  display: grid;
  gap: 8px;
  background: var(--surface);
}

.sidebar-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.sidebar-title {
  font-size: 12.5px;
}

.sidebar-mini-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-family: var(--mono);
  font-size: 11px;
}

.sidebar-search-input {
  width: 100%;
  padding: 5px 8px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 12px;
}

.sidebar-view-toggle {
  justify-self: start;
}

.sidebar-body {
  padding: 8px 6px;
  overflow-y: auto;
  display: grid;
  gap: 2px;
}

.tree-dir {
  display: block;
}

.tree-dir-summary {
  list-style: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 6px;
  border-radius: 6px;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--text-muted);
  user-select: none;
}

.tree-dir-summary::-webkit-details-marker {
  display: none;
}

.tree-dir-summary:hover {
  background: var(--surface-subtle);
  color: var(--text);
}

.tree-caret {
  width: 10px;
  flex-shrink: 0;
  color: var(--text-muted);
  transition: transform 0.12s ease;
}

.tree-caret::before {
  content: "\\25B8";
}

.tree-dir[open] > summary .tree-caret {
  transform: rotate(90deg);
}

.tree-dir-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.tree-children {
  padding-left: 12px;
  display: grid;
  gap: 1px;
}

.tree-file-btn {
  width: 100%;
  border: none;
  background: transparent;
  color: var(--text);
  font: inherit;
  padding: 4px 6px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  cursor: pointer;
  text-align: left;
}

.tree-file-btn:hover {
  background: var(--surface-subtle);
}

.tree-file-btn.is-active-file {
  background: var(--accent-soft);
  color: var(--accent);
}

.tree-file-main {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.tree-file-name {
  font-family: var(--mono);
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-file-right {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.tree-file-stats {
  display: inline-flex;
  gap: 4px;
  font-family: var(--mono);
  font-size: 11px;
}

.tree-finding-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--warn);
  flex-shrink: 0;
}

.tree-reviewed-mark {
  display: none;
  color: var(--ok);
  font-size: 11px;
  font-weight: 700;
}

.tree-file-btn.is-reviewed .tree-reviewed-mark,
.tree-dir.is-reviewed > summary .tree-reviewed-mark {
  display: inline;
}

.tree-file-btn.is-reviewed .tree-file-name {
  opacity: 0.65;
}

.tree-mechanical-dir {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--border);
}

.sidebar-empty {
  padding: 10px 8px;
  font-size: 12px;
  color: var(--text-muted);
  text-align: center;
}

.file-block.flash-target > summary.file-header {
  background: var(--highlight);
}

@media (max-width: 980px) {
  .diff-layout {
    grid-template-columns: 1fr;
  }
  .diff-sidebar {
    position: static;
    max-height: 320px;
  }
}

/* Bundle error banner */
.bundle-error-banner {
  margin: 16px auto;
  max-width: 920px;
  padding: 12px 16px;
  border-radius: 8px;
  border: 1px solid var(--danger);
  background: var(--danger-soft);
  color: var(--danger);
  font-weight: 600;
}

.file-header-badges {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.file-diff-mount[data-render-state="idle"] {
  min-height: 0;
}

/* Code Diff Search Bar & Results */
.code-search-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
}

.code-search-input {
  flex: 1 1 240px;
  min-width: 180px;
  padding: 5px 10px;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text);
  font-family: var(--mono);
  font-size: 12.5px;
}

.code-search-scope {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.code-search-status {
  font-family: var(--mono);
  font-size: 11.5px;
  color: var(--text-muted);
  min-width: 72px;
}

.code-search-nav {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.code-search-results {
  max-height: 240px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  display: grid;
}

.code-search-item {
  width: 100%;
  border: none;
  border-top: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font: inherit;
  padding: 6px 12px;
  display: grid;
  grid-template-columns: 14px minmax(160px, auto) minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  text-align: left;
  cursor: pointer;
}

.code-search-item:first-child {
  border-top: none;
}

.code-search-item:hover {
  background: var(--surface-subtle);
}

.code-search-item.is-active {
  background: var(--accent-soft);
}

.code-search-loc {
  font-family: var(--mono);
  font-size: 11.5px;
  color: var(--accent);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 340px;
}

.code-search-snippet {
  font-family: var(--mono);
  font-size: 12px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.code-search-snippet mark {
  background: var(--highlight);
  color: var(--text);
  padding: 0 2px;
  border-radius: 2px;
  font-weight: 600;
}

/* Progressive Hunk Gap Rows */
.diff-gap-row td {
  padding: 0;
  background: var(--surface-subtle);
  border-top: 1px dashed var(--border);
  border-bottom: 1px dashed var(--border);
}

.diff-gap-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 14px;
  font-family: var(--sans);
  font-size: 12px;
}

.diff-gap-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

/* Scrollable & Paginated Brief Changed Files */
.changed-files-panel.is-scrollable-files {
  max-height: 420px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  padding: 8px;
}

.changed-files-panel.is-scrollable-files[data-files-view-panel="path"] {
  padding: 0;
}

.changed-files-panel.is-scrollable-files[data-files-view-panel="path"] > .changed-files-list {
  border: none;
  border-radius: 0;
}

.files-load-more {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--border);
  background: var(--surface-subtle);
  font-size: 12px;
}

.files-load-more:empty {
  display: none;
}
`;

export const EVIDENCE_CSS = `
#panel-evidence .editorial-doc, #panel-evidence .doc-section, .ac-case, .ev-run, .ac-proof, .ev-index, #ev-nav, .ac-proof article { min-width: 0; overflow-wrap: anywhere; }
#panel-evidence [hidden] { display:none !important; }
.ev-index { top:96px; max-height:calc(100vh - 110px); overflow:auto; }
#ev-nav { display:grid; gap:4px; }
.ev-index .ev-group { margin:10px 0 2px; padding:0 8px; font-weight:600; color:var(--text-muted); }
.ev-index button {
  font:inherit; width:100%; background:none; cursor:pointer; border:0; border-left:2px solid transparent;
  padding:7px 8px; text-align:left; border-radius:5px; color:var(--text-muted); display:grid; gap:3px; overflow-wrap:anywhere;
}
.ev-index button:hover { background:var(--surface-subtle); color:var(--text); }
.ev-index button[aria-current=true] { color:var(--text); background:var(--accent-soft); border-color:var(--accent); font-weight:600; }
.ev-num { display:flex; align-items:center; justify-content:space-between; gap:5px; font:600 11px var(--mono); }
.ev-num small { font:500 11px var(--sans); flex-shrink:0; }
.ev-warn { color:var(--warn); }
.ev-ok { color:var(--ok); }
.ev-danger { color:var(--danger); }
.ac-toolbar { display:flex; align-items:center; flex-wrap:wrap; gap:8px; font-size:12px; min-width:0; }
.ac-ends { justify-content:space-between; }
.ac-summary { margin-top:12px; }
.ac-link { font:inherit; color:var(--accent); cursor:pointer; padding:0; border:0; background:none; text-align:left; overflow-wrap:anywhere; }
.ac-link:hover { text-decoration:underline; }
.ac-back { padding:8px 12px; background:var(--surface); border-bottom:1px solid var(--border); }
.ev-intent { margin-bottom:9px; color:var(--text-muted); }
.ev-heading { font-size:17px; display:flex; align-items:center; gap:8px; margin:0; flex-wrap:wrap; }
.ev-heading code { font-weight:500; }
.ac-case select { max-width:100%; }
.ev-run { margin:9px 0 0; display:grid; gap:10px; color:var(--text-muted); font-size:13px; grid-template-columns:minmax(0,1fr); }
.ac-line { display:grid; grid-template-columns:42px minmax(0,1fr); gap:7px; }
.ev-run strong { color:var(--text); }
.ac-proof { margin:4px 0; border:1px solid var(--border); border-radius:7px; background:var(--surface); overflow:hidden; }
.ac-proof nav { display:flex; align-items:center; flex-wrap:wrap; gap:5px; padding:6px; background:var(--surface-subtle); border-bottom:1px solid var(--border); }
.ac-proof nav button { padding:4px 11px; max-width:100%; white-space:normal; overflow-wrap:anywhere; }
.ac-proof nav button[aria-pressed=true] { color:var(--accent); background:var(--surface); border-color:var(--border-strong); }
.ac-proof article { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; padding:14px; }
.ac-scroll { overflow:auto; }
.ac-data { min-width:100%; border-collapse:collapse; font:12px var(--mono); color:var(--text); }
.ac-data td, .ac-data th { text-align:left; padding:8px; border-bottom:1px solid var(--border); white-space:pre; max-width:450px; overflow:auto; }
.ac-data th { background:var(--surface-subtle); }
.ev-run pre { margin:6px 0; font:12px/1.55 var(--mono); max-height:360px; overflow:auto; padding:10px; color:var(--text); background:var(--surface-subtle); border-radius:5px; }
.ev-run video, .ac-shot img { display:block; margin:auto; max-width:100%; max-height:435px; }
.ac-shot { display:block; max-width:100%; background:none; border:0; padding:0; cursor:zoom-in; }
#ev-zoom { padding:12px; max-width:96vw; width:fit-content; max-height:94vh; }
#ev-zoom img { display:block; max-width:90vw; margin-top:8px; }
.ac-extra { margin:1px 0 4px; font-size:12px; }
.ac-extra summary { cursor:pointer; }
.ac-extra > div { margin-top:7px; }
.ev-judge { border-top:1px solid var(--border); padding-top:11px; }
.ev-judge .evidence-link { overflow-wrap:anywhere; }
.ev-judge button:disabled { cursor:not-allowed; opacity:.5; }
.ev-judge [data-ev-mark=agreed][aria-pressed=true] { background:var(--ok-soft); color:var(--ok); }
.ev-judge [data-ev-mark=needs-fix][aria-pressed=true] { background:var(--danger-soft); color:var(--danger); }
.ac-request { border-left:2px solid var(--border); padding-left:12px; }
.ev-pager { padding-top:17px; gap:14px; }
.ev-pager .ac-link { min-height:26px; }
#ev-memos .compact-list { margin-top:14px; }
@media(max-width:900px) {
 .ev-index { max-height:none; }
 #ev-nav { width:100%; grid-template-columns:repeat(4,minmax(0,1fr)); }
 .ev-group { display:none; }
 .ev-index button { padding:5px; font-size:11.5px; line-height:1.45; }
 .ac-proof article { padding:8px; }
}
@media(max-width:620px) {
 #ev-nav { grid-template-columns:repeat(2,minmax(0,1fr)); }
 .tab-btn { padding:5px 9px; font-size:12px; }
 .topbar { padding:9px 14px; }
 .tab-group { max-width:100%; }
 .tab-count { display:none; }
 #panel-evidence { grid-template-columns:minmax(0,1fr); padding:15px; }
 .ac-proof nav button { padding:4px 7px; }
 .ac-data td { padding:6px 3px; }
 .ev-intent { font-size:11px; }
}
`;
