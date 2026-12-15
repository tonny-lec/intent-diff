import { EVIDENCE_CLIENT } from "./evidence-client.js";
export const CLIENT_SCRIPT = `
(async () => {
  const bundleEl = document.getElementById("intent-diff-bundle");
  if (!bundleEl || !bundleEl.textContent) return;

  function showBundleError(message) {
    const banner = document.createElement("div");
    banner.className = "bundle-error-banner";
    banner.setAttribute("role", "alert");
    banner.textContent = message;
    document.body.prepend(banner);
  }

  async function loadBundle(el) {
    const encoding = (el.getAttribute("data-encoding") || "").toLowerCase();
    const raw = (el.textContent || "").trim();
    if (!encoding) {
      return JSON.parse(raw);
    }
    if (encoding === "gzip-base64") {
      if (typeof DecompressionStream !== "function") {
        throw new Error("Browser does not support DecompressionStream('gzip').");
      }
      const cleaned = raw.replace(/\\s+/g, "");
      const bin = atob(cleaned);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const jsonText = await new Response(stream).text();
      return JSON.parse(jsonText);
    }
    throw new Error("Unsupported bundle encoding: " + encoding);
  }

  let bundle;
  try {
    bundle = await loadBundle(bundleEl);
  } catch (err) {
    showBundleError(
      "Failed to load embedded report data: " +
        (err && err.message ? err.message : String(err))
    );
    return;
  }

  const packet = bundle.packet;
  const brief = bundle.brief;
  const review = bundle.review || null;
  const STORAGE_KEY = "intent-diff:v2:" + packet.packetHash;
  const THEME_KEY = "intent-diff:color-scheme";

  const FILE_INITIAL_LINE_BUDGET = 500;
  const FILE_LOAD_STEP = 500;
  const CONTEXT_RADIUS = 15;
  const JUMP_BEFORE = 25;
  const JUMP_AFTER = 75;
  const BRIEF_FILES_PAGE_SIZE = 100;
  const MAX_SEARCH_RESULTS = 200;

  let memoryState = null;

  function defaultState() {
    const riskTriage = {};
    if (review && Array.isArray(review.risks)) {
      for (const r of review.risks) {
        if (r.severity === "high") riskTriage[r.id] = "fix";
      }
    }
    return {
      activeTab: "brief", evidence: {},
      reviewedGroups: {},
      collapsedFiles: {},
      sidebarCollapsed: false,
      intentDecisions: {},
      intentNotes: {},
      riskTriage,
      commentTriage: {},
      lineNotes: {},
      generalNote: "",
    };
  }

  function loadState() {
    if (memoryState) return memoryState;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        activeTab: parsed.activeTab,
        evidence: parsed.evidence && typeof parsed.evidence === "object" ? parsed.evidence : {},
        reviewedGroups: parsed.reviewedGroups || {},
        collapsedFiles: parsed.collapsedFiles || {},
        sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
        intentDecisions: parsed.intentDecisions || {},
        intentNotes: parsed.intentNotes || {},
        riskTriage: parsed.riskTriage || {},
        commentTriage: parsed.commentTriage || {},
        lineNotes: parsed.lineNotes || {},
        generalNote: typeof parsed.generalNote === "string" ? parsed.generalNote : "",
      };
    } catch {
      return defaultState();
    }
  }

  function saveState(next) {
    memoryState = next;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // restricted file:// storage falls back to in-memory state
    }
  }

  let state = loadState();
  let activeFilter = "all";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function anchorKey(path, side, line) {
    return path + "\\0" + side + "\\0" + String(line);
  }

  function addToIndexMap(map, key, item) {
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }

  function compareStrings(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function splitPathParts(filePath) {
    const idx = filePath.lastIndexOf("/");
    if (idx === -1) return { dir: "", base: filePath };
    return { dir: filePath.slice(0, idx + 1), base: filePath.slice(idx + 1) };
  }

  function isNonMechanical(file) {
    return file.category !== "mechanical" && !file.isBinary;
  }

  const fileByPath = new Map();
  for (const file of packet.files) {
    fileByPath.set(file.path, file);
  }

  const nonMechanicalFiles = packet.files
    .filter(isNonMechanical)
    .sort((a, b) => compareStrings(a.path, b.path));
  const mechanicalFiles = packet.files
    .filter((f) => !isNonMechanical(f))
    .sort((a, b) => compareStrings(a.path, b.path));

  const sortedGroups = [...brief.groups].sort((a, b) => a.order - b.order);
  const groupsByPath = new Map();
  const notesByPath = new Map();
  for (const group of sortedGroups) {
    const seenInGroup = new Set();
    for (const ref of group.files) {
      if (!seenInGroup.has(ref.path)) {
        seenInGroup.add(ref.path);
        addToIndexMap(groupsByPath, ref.path, group);
      }
      const trimmedNote = typeof ref.note === "string" ? ref.note.trim() : "";
      if (trimmedNote.length > 0) {
        const list = notesByPath.get(ref.path);
        if (!list) notesByPath.set(ref.path, [trimmedNote]);
        else if (!list.includes(trimmedNote)) list.push(trimmedNote);
      }
    }
  }

  const annotationMap = new Map();
  for (const a of brief.annotations || []) {
    addToIndexMap(annotationMap, anchorKey(a.path, a.side, a.line), a);
  }

  const commentMap = new Map();
  const findingPaths = new Set();
  if (review) {
    for (const c of review.comments || []) {
      addToIndexMap(commentMap, anchorKey(c.path, c.side, c.line), c);
      findingPaths.add(c.path);
    }
    for (const r of review.risks || []) {
      for (const anchor of r.evidence || []) {
        findingPaths.add(anchor.path);
      }
    }
  }

  function lookupLineSnippet(path, side, lineNum) {
    const file = fileByPath.get(path);
    if (!file) return "";
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (side === "old" ? line.oldLine === lineNum : line.newLine === lineNum) {
          return line.content;
        }
      }
    }
    return "";
  }

  // Shared UI element builders for dynamic Brief / Sidebar / Diff rendering
  const STATUS_LETTER = { added: "A", modified: "M", deleted: "D", renamed: "R" };

  function createStatusBadgeEl(status) {
    const badge = el("span", "status-badge status-" + status, STATUS_LETTER[status] || "?");
    badge.setAttribute("title", status);
    badge.setAttribute("aria-label", status);
    return badge;
  }

  function computeDiffstatBlocks(additions, deletions) {
    const totalBlocks = 5;
    const safeAdd = Math.max(0, additions);
    const safeDel = Math.max(0, deletions);
    const total = safeAdd + safeDel;
    if (total === 0) return { addBlocks: 0, delBlocks: 0, neutralBlocks: totalBlocks };
    if (total <= totalBlocks) {
      return { addBlocks: safeAdd, delBlocks: safeDel, neutralBlocks: totalBlocks - total };
    }
    if (safeAdd > 0 && safeDel > 0) {
      const addBlocks = Math.max(1, Math.min(totalBlocks - 1, Math.round((safeAdd / total) * totalBlocks)));
      return { addBlocks, delBlocks: totalBlocks - addBlocks, neutralBlocks: 0 };
    }
    if (safeAdd > 0) return { addBlocks: totalBlocks, delBlocks: 0, neutralBlocks: 0 };
    return { addBlocks: 0, delBlocks: totalBlocks, neutralBlocks: 0 };
  }

  function createFileStatsEl(file) {
    const wrap = el("span", "file-stat-wrap");
    if (file.isBinary && file.additions === 0 && file.deletions === 0) {
      wrap.appendChild(el("span", "muted", "binary"));
    } else {
      wrap.appendChild(el("span", "stat-add", "+" + String(file.additions)));
      wrap.appendChild(el("span", "stat-del", "-" + String(file.deletions)));
    }
    const bar = el("span", "diffstat-bar");
    bar.setAttribute("aria-hidden", "true");
    const counts = file.isBinary && file.additions === 0 && file.deletions === 0
      ? { addBlocks: 0, delBlocks: 0, neutralBlocks: 5 }
      : computeDiffstatBlocks(file.additions, file.deletions);
    for (let i = 0; i < counts.addBlocks; i += 1) bar.appendChild(el("span", "diffstat-block diffstat-add"));
    for (let i = 0; i < counts.delBlocks; i += 1) bar.appendChild(el("span", "diffstat-block diffstat-del"));
    for (let i = 0; i < counts.neutralBlocks; i += 1) bar.appendChild(el("span", "diffstat-block diffstat-neutral"));
    wrap.appendChild(bar);
    return wrap;
  }

  // TOC active highlight
  const tocLinks = Array.from(document.querySelectorAll(".toc-link"));
  for (const link of tocLinks) {
    link.addEventListener("click", () => {
      for (const l of tocLinks) l.classList.remove("is-active");
      link.classList.add("is-active");
    });
  }

  // Theme toggle
  const themeMeta = document.querySelector('meta[name="color-scheme"]');
  const themeBtn = document.getElementById("theme-toggle-btn");

  function getSystemScheme() {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function getRenderedScheme() {
    const content = themeMeta ? themeMeta.getAttribute("content") : "light dark";
    if (content === "dark" || content === "light") return content;
    return getSystemScheme();
  }

  function syncThemeButton() {
    if (!themeBtn) return;
    themeBtn.textContent = getRenderedScheme() === "dark" ? "Dark" : "Light";
  }

  if (themeBtn && themeMeta) {
    syncThemeButton();
    themeBtn.addEventListener("click", () => {
      const target = getRenderedScheme() === "dark" ? "light" : "dark";
      const system = getSystemScheme();
      try {
        if (target === system) {
          localStorage.removeItem(THEME_KEY);
          themeMeta.setAttribute("content", "light dark");
        } else {
          localStorage.setItem(THEME_KEY, target);
          themeMeta.setAttribute("content", target);
        }
      } catch {
        themeMeta.setAttribute("content", target === system ? "light dark" : target);
      }
      syncThemeButton();
    });

    window.addEventListener("storage", (event) => {
      if (event.key === THEME_KEY) {
        themeMeta.setAttribute("content", event.newValue || "light dark");
        syncThemeButton();
      }
    });
  }

  const panelDiff = document.getElementById("panel-diff");
  const isLargeDiff = Boolean(panelDiff && panelDiff.getAttribute("data-large-diff") === "true");
  const tabs = ["brief","evidence","diff"].filter(key => document.getElementById("tab-btn-"+key));

  function setActiveTab(tab) {
    state.activeTab = tabs.includes(tab) ? tab : "brief";
    for (const key of tabs) {
      const active = state.activeTab === key;
      const button = document.getElementById("tab-btn-"+key);
      button.setAttribute("aria-selected",String(active));
      button.tabIndex = active ? 0 : -1;
      document.getElementById("panel-"+key).classList.toggle("hidden-by-tab",!active);
    }
    if (state.activeTab !== "evidence") stopEvidence();
    if (state.activeTab === "diff") mountVisibleOpenFiles();
    saveState(state);
  }
  for (const [i,key] of tabs.entries()) {
    const btn = document.getElementById("tab-btn-"+key);
    btn.addEventListener("click", () => setActiveTab(key));
    btn.addEventListener("keydown", event => {
      const {key:pressed}=event;
      const moves = { ArrowRight:i+1, ArrowLeft:i-1, Home:0, End:tabs.length-1 };
      if (!Object.hasOwn(moves,pressed)) return;
      event.preventDefault();
      const next = tabs[(moves[pressed]+tabs.length)%tabs.length];
      setActiveTab(next);
      document.getElementById("tab-btn-"+next).focus();
    });
  }

  // Focus filters in Code Diff tab
  const hideReviewedCb = document.getElementById("hide-reviewed-checkbox");
  const groupSections = Array.from(document.querySelectorAll("section.topic-group"));

  function applyCommentFilterToContainer(container) {
    for (const comment of container.querySelectorAll(".ai-comment[data-author-role]")) {
      const role = comment.getAttribute("data-author-role");
      let hideComment = false;
      if (activeFilter === "author-only" && role !== "author") hideComment = true;
      if (activeFilter === "reviewer-only" && role !== "reviewer") hideComment = true;
      if (activeFilter === "needs-attention" && role === "author") hideComment = true;
      comment.classList.toggle("hidden-by-filter", hideComment);
    }

    for (const row of container.querySelectorAll(".comment-thread-row[data-ai-thread]")) {
      const cards = Array.from(row.querySelectorAll(".ai-comment"));
      if (cards.length > 0) {
        const anyVisible = cards.some((c) => !c.classList.contains("hidden-by-filter"));
        row.classList.toggle("hidden-by-filter", !anyVisible);
      }
    }
  }

  function applyFilters() {
    const hideReviewed = Boolean(hideReviewedCb && hideReviewedCb.checked);
    if (panelDiff) applyCommentFilterToContainer(panelDiff);

    for (const group of groupSections) {
      const gid = group.getAttribute("data-group-id");
      const isReviewed = gid ? Boolean(state.reviewedGroups[gid]) : false;
      const hasFinding = group.getAttribute("data-has-finding") === "true";
      const hasReviewerComment = group.getAttribute("data-has-reviewer-comment") === "true";

      let hideGroup = false;
      if (hideReviewed && isReviewed) hideGroup = true;
      if (activeFilter === "needs-attention" && !hasFinding) hideGroup = true;
      if (activeFilter === "reviewer-only" && !hasReviewerComment) hideGroup = true;

      group.classList.toggle("hidden-by-filter", hideGroup);
    }
  }

  for (const btn of document.querySelectorAll(".filter-btn[data-filter]")) {
    btn.addEventListener("click", () => {
      activeFilter = btn.getAttribute("data-filter") || "all";
      for (const sib of document.querySelectorAll(".filter-btn[data-filter]")) {
        sib.setAttribute("aria-pressed", sib === btn ? "true" : "false");
      }
      applyFilters();
    });
  }
  if (hideReviewedCb) hideReviewedCb.addEventListener("change", applyFilters);

  // Group review checkboxes
  const groupCheckboxes = Array.from(document.querySelectorAll("[data-group-toggle]"));
  const briefProgressText = document.getElementById("brief-progress-text");

  function updateProgress() {
    const total = groupCheckboxes.length;
    const done = groupCheckboxes.filter((cb) => cb.checked).length;
    if (briefProgressText) {
      briefProgressText.textContent = String(done) + " / " + String(total) + " groups reviewed";
    }
  }

  for (const cb of groupCheckboxes) {
    const gid = cb.getAttribute("data-group-toggle");
    if (!gid) continue;
    cb.checked = Boolean(state.reviewedGroups[gid]);
    cb.addEventListener("change", () => {
      state.reviewedGroups[gid] = cb.checked;
      saveState(state);
      updateProgress();
      applyFilters();
      syncSidebarReviewed();
    });
  }
  updateProgress();

  ${EVIDENCE_CLIENT}
  // Feedback counter
  const openFeedbackBtn = document.getElementById("open-feedback-btn");
  function updateFeedbackButtonCount() {
    if (!openFeedbackBtn) return;
    let count = 0;
    if (review) {
      for (const risk of review.risks || []) {
        if (state.riskTriage[risk.id] === "fix") count += 1;
      }
      for (const comment of review.comments || []) {
        if (state.commentTriage[comment.id] === "fix") count += 1;
      }
    }
    for (const intent of brief.intents) {
      if (state.intentDecisions[intent.id] === "needs-fix" || (state.intentNotes[intent.id] || "").trim()) {
        count += 1;
      }
    }
    count += evidenceFeedback().length;
    count += Object.keys(state.lineNotes).length;
    if ((state.generalNote || "").trim()) count += 1;
    openFeedbackBtn.textContent = count > 0 ? "Copy Feedback (" + String(count) + ")" : "Copy Feedback";
  }

  // Intent controls
  for (const btn of document.querySelectorAll(".decision-btn")) {
    const intentId = btn.getAttribute("data-intent-id");
    const decision = btn.getAttribute("data-decision");
    if (!intentId || !decision) continue;
    btn.setAttribute("aria-pressed", state.intentDecisions[intentId] === decision ? "true" : "false");
    btn.addEventListener("click", () => {
      if (state.intentDecisions[intentId] === decision) {
        delete state.intentDecisions[intentId];
      } else {
        state.intentDecisions[intentId] = decision;
      }
      saveState(state);
      for (const sib of document.querySelectorAll('.decision-btn[data-intent-id="' + CSS.escape(intentId) + '"]')) {
        sib.setAttribute("aria-pressed", state.intentDecisions[intentId] === sib.getAttribute("data-decision") ? "true" : "false");
      }
      updateFeedbackButtonCount();
    });
  }

  for (const input of document.querySelectorAll("[data-intent-note]")) {
    const intentId = input.getAttribute("data-intent-note");
    if (!intentId) continue;
    input.value = state.intentNotes[intentId] || "";
    input.addEventListener("input", () => {
      const val = input.value.trim();
      if (val) state.intentNotes[intentId] = input.value;
      else delete state.intentNotes[intentId];
      saveState(state);
      updateFeedbackButtonCount();
    });
  }

  // Fix / Dismiss triage buttons (initial static risk cards + delegated comment cards)
  function syncTriageUI(type, id) {
    const map = type === "risk" ? state.riskTriage : state.commentTriage;
    const current = map[id] || "";
    for (const btn of document.querySelectorAll('.triage-btn[data-triage-type="' + CSS.escape(type) + '"][data-triage-id="' + CSS.escape(id) + '"]')) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-triage") === current ? "true" : "false");
    }
    const card = type === "risk"
      ? document.querySelector('.risk-item[data-risk-id="' + CSS.escape(id) + '"]')
      : document.querySelector('.ai-comment[data-comment-id="' + CSS.escape(id) + '"]');
    if (card) card.classList.toggle("is-dismissed", current === "dismiss");
  }

  for (const btn of document.querySelectorAll('.triage-btn[data-triage-type="risk"]')) {
    const id = btn.getAttribute("data-triage-id");
    if (id) syncTriageUI("risk", id);
  }

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest(".triage-btn") : null;
    if (!target) return;
    const type = target.getAttribute("data-triage-type");
    const id = target.getAttribute("data-triage-id");
    const triage = target.getAttribute("data-triage");
    if (!type || !id || !triage) return;
    event.preventDefault();
    event.stopPropagation();
    const map = type === "risk" ? state.riskTriage : state.commentTriage;
    if (map[id] === triage) delete map[id];
    else map[id] = triage;
    saveState(state);
    syncTriageUI(type, id);
    updateFeedbackButtonCount();
  });

  // User inline line notes helpers
  function noteKey(path, side, line) {
    return path + "::" + side + "::" + String(line);
  }

  function parseNoteKey(key) {
    const parts = key.split("::");
    const line = Number(parts.pop());
    const side = parts.pop() || "new";
    const path = parts.join("::");
    return { path, side, line };
  }

  const lineNotesByPath = new Map();
  function rebuildLineNotesByPath() {
    lineNotesByPath.clear();
    for (const key of Object.keys(state.lineNotes)) {
      const parsed = parseNoteKey(key);
      let set = lineNotesByPath.get(parsed.path);
      if (!set) {
        set = new Set();
        lineNotesByPath.set(parsed.path, set);
      }
      set.add(parsed.side + "\\0" + String(parsed.line));
    }
  }
  rebuildLineNotesByPath();

  function buildUserNoteRowEl(row, path, side, line, startEditing) {
    const key = noteKey(path, side, line);
    const saved = state.lineNotes[key];
    if (!saved && !startEditing) return null;

    const noteRow = document.createElement("tr");
    noteRow.className = "comment-thread-row user-note-row";
    noteRow.setAttribute("data-note-key", key);

    const cell = document.createElement("td");
    cell.colSpan = 4;

    const box = document.createElement("div");
    box.className = "user-note-box";

    const header = document.createElement("div");
    header.className = "ai-comment-head";
    const meta = document.createElement("div");
    meta.className = "ai-comment-meta";
    const title = document.createElement("strong");
    title.textContent = "Your Note (" + side + ":" + String(line) + ")";
    meta.appendChild(title);
    header.appendChild(meta);
    box.appendChild(header);

    if (startEditing) {
      const textarea = document.createElement("textarea");
      textarea.className = "note-textarea";
      textarea.rows = 3;
      textarea.placeholder = "Write feedback for the coding agent...";
      textarea.value = saved ? saved.body : "";

      const actions = document.createElement("div");
      actions.className = "user-note-actions";

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn btn-sm";
      cancelBtn.textContent = "Cancel";
      cancelBtn.addEventListener("click", () => {
        renderUserNoteForRow(row, path, side, line, false);
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn btn-sm";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", () => {
        delete state.lineNotes[key];
        rebuildLineNotesByPath();
        saveState(state);
        renderUserNoteForRow(row, path, side, line, false);
        updateFeedbackButtonCount();
      });

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn btn-sm btn-primary";
      saveBtn.textContent = "Save Note";
      saveBtn.addEventListener("click", () => {
        const text = textarea.value.trim();
        if (!text) {
          delete state.lineNotes[key];
        } else {
          state.lineNotes[key] = {
            path,
            side,
            line,
            snippet: lookupLineSnippet(path, side, line),
            body: text,
          };
        }
        rebuildLineNotesByPath();
        saveState(state);
        renderUserNoteForRow(row, path, side, line, false);
        updateFeedbackButtonCount();
      });

      actions.append(cancelBtn, deleteBtn, saveBtn);
      box.append(textarea, actions);
      cell.appendChild(box);
      noteRow.appendChild(cell);
      noteRow._focusTarget = textarea;
    } else if (saved) {
      const bodyEl = document.createElement("div");
      bodyEl.className = "ai-comment-body";
      bodyEl.textContent = saved.body;

      const actions = document.createElement("div");
      actions.className = "user-note-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-sm";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => {
        renderUserNoteForRow(row, path, side, line, true);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-sm";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => {
        delete state.lineNotes[key];
        rebuildLineNotesByPath();
        saveState(state);
        renderUserNoteForRow(row, path, side, line, false);
        updateFeedbackButtonCount();
      });

      actions.append(editBtn, delBtn);
      box.append(bodyEl, actions);
      cell.appendChild(box);
      noteRow.appendChild(cell);
    }

    return noteRow;
  }

  function renderUserNoteForRow(row, path, side, line, startEditing) {
    const tbody = row.parentElement;
    if (!tbody) return;
    const key = noteKey(path, side, line);
    const existingThread = tbody.querySelector('tr.user-note-row[data-note-key="' + CSS.escape(key) + '"]');
    if (existingThread) existingThread.remove();

    const noteRow = buildUserNoteRowEl(row, path, side, line, startEditing);
    if (!noteRow) return;
    row.after(noteRow);
    if (noteRow._focusTarget) noteRow._focusTarget.focus();
  }

  // Lazy progressive diff renderer
  function formatLineSpan(line, endLine) {
    return endLine !== undefined && endLine > line ? "L" + String(line) + "–L" + String(endLine) : "L" + String(line);
  }

  function createAuthorCardEl(a) {
    const card = el("div", "ai-comment");
    card.setAttribute("data-author-role", "author");
    card.setAttribute("data-kind", a.kind);
    const head = el("div", "ai-comment-head");
    const meta = el("div", "ai-comment-meta");
    meta.appendChild(el("strong", "", "Author · " + a.kind));
    meta.appendChild(el("span", "", a.side + ":" + formatLineSpan(a.line, a.endLine)));
    head.appendChild(meta);
    card.appendChild(head);
    card.appendChild(el("div", "ai-comment-body", a.body));
    return card;
  }

  function createReviewerCardEl(c) {
    const currentTriage = state.commentTriage[c.id] || "";
    const card = el("div", currentTriage === "dismiss" ? "ai-comment is-dismissed" : "ai-comment");
    card.setAttribute("data-author-role", "reviewer");
    card.setAttribute("data-kind", c.kind);
    card.setAttribute("data-comment-id", c.id);

    const head = el("div", "ai-comment-head");
    const meta = el("div", "ai-comment-meta");
    const tagClass =
      c.kind === "contradiction" || c.kind === "drift"
        ? "quiet-tag tag-danger"
        : c.kind === "risk" || c.kind === "question"
          ? "quiet-tag tag-warn"
          : "quiet-tag";
    meta.appendChild(el("span", tagClass, "Reviewer · " + c.kind));
    meta.appendChild(el("span", "", c.side + ":" + formatLineSpan(c.line, c.endLine)));

    const triageGroup = el("div", "triage-group");
    const fixBtn = el("button", "btn btn-sm triage-btn", "Fix");
    fixBtn.type = "button";
    fixBtn.setAttribute("data-triage-type", "comment");
    fixBtn.setAttribute("data-triage-id", c.id);
    fixBtn.setAttribute("data-triage", "fix");
    fixBtn.setAttribute("aria-pressed", currentTriage === "fix" ? "true" : "false");

    const dismissBtn = el("button", "btn btn-sm triage-btn", "Dismiss");
    dismissBtn.type = "button";
    dismissBtn.setAttribute("data-triage-type", "comment");
    dismissBtn.setAttribute("data-triage-id", c.id);
    dismissBtn.setAttribute("data-triage", "dismiss");
    dismissBtn.setAttribute("aria-pressed", currentTriage === "dismiss" ? "true" : "false");

    triageGroup.append(fixBtn, dismissBtn);
    head.append(meta, triageGroup);
    card.appendChild(head);
    card.appendChild(el("div", "ai-comment-body", c.body));
    return card;
  }

  function collectAnchoredItems(filePath, line, itemMap) {
    const result = [];
    if (line.oldLine !== null) {
      const oldMatches = itemMap.get(anchorKey(filePath, "old", line.oldLine));
      if (oldMatches) result.push(...oldMatches);
    }
    if (line.newLine !== null) {
      const newMatches = itemMap.get(anchorKey(filePath, "new", line.newLine));
      if (newMatches) result.push(...newMatches);
    }
    return result;
  }

  function addInterval(intervals, start, end, maxLen) {
    const s = Math.max(0, start);
    const e = Math.min(maxLen, end);
    if (s >= e) return;
    intervals.push([s, e]);
    intervals.sort((a, b) => a[0] - b[0]);
    const merged = [intervals[0]];
    for (let i = 1; i < intervals.length; i += 1) {
      const prev = merged[merged.length - 1];
      const curr = intervals[i];
      if (curr[0] <= prev[1] + 10) {
        prev[1] = Math.max(prev[1], curr[1]);
      } else {
        merged.push(curr);
      }
    }
    intervals.length = 0;
    intervals.push(...merged);
  }

  function selectFileHunks(file, hunkIdsRaw) {
    if (!hunkIdsRaw) return file.hunks;
    const wanted = new Set(hunkIdsRaw.split(",").filter(Boolean));
    return file.hunks.filter((h) => wanted.has(h.hunkId));
  }

  function initIntervals(record) {
    const intervalsByHunk = record.hunks.map(() => []);
    if (record.totalLines <= FILE_INITIAL_LINE_BUDGET) {
      for (let i = 0; i < record.hunks.length; i += 1) {
        const len = record.hunks[i].lines.length;
        if (len > 0) intervalsByHunk[i].push([0, len]);
      }
      record.intervalsByHunk = intervalsByHunk;
      return;
    }

    let remaining = FILE_INITIAL_LINE_BUDGET;
    const fileNotes = lineNotesByPath.get(record.file.path);

    for (let hIdx = 0; hIdx < record.hunks.length; hIdx += 1) {
      const hunk = record.hunks[hIdx];
      const len = hunk.lines.length;
      if (remaining > 0 && len > 0) {
        const take = Math.min(len, remaining);
        addInterval(intervalsByHunk[hIdx], 0, take, len);
        remaining -= take;
      }

      for (let lIdx = 0; lIdx < len; lIdx += 1) {
        const line = hunk.lines[lIdx];
        const hasAuthor = collectAnchoredItems(record.file.path, line, annotationMap).length > 0;
        const hasReviewer = collectAnchoredItems(record.file.path, line, commentMap).length > 0;
        let hasUserNote = false;
        if (fileNotes) {
          if (line.oldLine !== null && fileNotes.has("old\\0" + String(line.oldLine))) hasUserNote = true;
          if (line.newLine !== null && fileNotes.has("new\\0" + String(line.newLine))) hasUserNote = true;
        }
        if (hasAuthor || hasReviewer || hasUserNote) {
          addInterval(intervalsByHunk[hIdx], lIdx - CONTEXT_RADIUS, lIdx + CONTEXT_RADIUS + 1, len);
        }
      }
    }

    record.intervalsByHunk = intervalsByHunk;
  }

  function buildGapRowEl(hunkIdx, gapStart, gapEnd) {
    const gapLen = gapEnd - gapStart;
    const tr = el("tr", "diff-gap-row");
    const td = document.createElement("td");
    td.colSpan = 4;

    const bar = el("div", "diff-gap-bar");
    bar.appendChild(el("span", "muted", String(gapLen) + " hidden line" + (gapLen === 1 ? "" : "s")));

    const actions = el("div", "diff-gap-actions");
    if (gapLen > FILE_LOAD_STEP) {
      const stepBtn = el("button", "btn btn-sm diff-gap-btn", "Show next " + String(FILE_LOAD_STEP) + " lines");
      stepBtn.type = "button";
      stepBtn.setAttribute("data-hunk-index", String(hunkIdx));
      stepBtn.setAttribute("data-gap-start", String(gapStart));
      stepBtn.setAttribute("data-gap-end", String(gapEnd));
      stepBtn.setAttribute("data-gap-action", "step");
      actions.appendChild(stepBtn);
    }

    const allLabel = gapLen > FILE_LOAD_STEP ? "Show all (" + String(gapLen) + " lines)" : "Show " + String(gapLen) + " hidden lines";
    const allBtn = el("button", "btn btn-sm diff-gap-btn", allLabel);
    allBtn.type = "button";
    allBtn.setAttribute("data-hunk-index", String(hunkIdx));
    allBtn.setAttribute("data-gap-start", String(gapStart));
    allBtn.setAttribute("data-gap-end", String(gapEnd));
    allBtn.setAttribute("data-gap-action", "all");
    actions.appendChild(allBtn);

    bar.appendChild(actions);
    td.appendChild(bar);
    tr.appendChild(td);
    return tr;
  }

  function buildHunkTbodyContent(record, hunkIdx) {
    const frag = document.createDocumentFragment();
    const file = record.file;
    const hunk = record.hunks[hunkIdx];
    const intervals = record.intervalsByHunk[hunkIdx] || [];
    const lines = hunk.lines;
    let cursor = 0;

    for (const [start, end] of intervals) {
      if (start > cursor) {
        frag.appendChild(buildGapRowEl(hunkIdx, cursor, start));
      }
      for (let i = start; i < end; i += 1) {
        const line = lines[i];
        const prefix = line.kind === "add" ? "+" : line.kind === "delete" ? "-" : " ";
        const primarySide = line.newLine !== null ? "new" : "old";
        const primaryNum = line.newLine !== null ? line.newLine : line.oldLine;

        const tr = el("tr", "diff-row kind-" + line.kind);
        tr.id = "line-" + file.fileId + "-" + primarySide + "-" + String(primaryNum);
        tr.setAttribute("data-file-id", file.fileId);
        tr.setAttribute("data-file-path", file.path);
        if (line.oldLine !== null) tr.setAttribute("data-old-line", String(line.oldLine));
        if (line.newLine !== null) tr.setAttribute("data-new-line", String(line.newLine));

        const actTd = el("td", "diff-act");
        const noteBtn = el("button", "line-note-trigger", "+");
        noteBtn.type = "button";
        noteBtn.title = "Add line note";
        noteBtn.setAttribute("aria-label", "Add note on line " + String(primaryNum));
        actTd.appendChild(noteBtn);

        const oldTd = el("td", "diff-num", line.oldLine !== null ? String(line.oldLine) : "");
        if (line.kind === "context" && line.oldLine !== null) {
          oldTd.id = "line-" + file.fileId + "-old-" + String(line.oldLine);
        }
        const newTd = el("td", "diff-num", line.newLine !== null ? String(line.newLine) : "");
        const codeTd = el("td", "diff-code", prefix + line.content);

        tr.append(actTd, oldTd, newTd, codeTd);
        frag.appendChild(tr);

        const matchedAnnotations = collectAnchoredItems(file.path, line, annotationMap);
        const matchedComments = collectAnchoredItems(file.path, line, commentMap);
        if (matchedAnnotations.length > 0 || matchedComments.length > 0) {
          const threadRow = el("tr", "comment-thread-row");
          threadRow.setAttribute("data-ai-thread", "true");
          const threadTd = document.createElement("td");
          threadTd.colSpan = 4;
          const stack = el("div", "thread-stack");
          for (const a of matchedAnnotations) stack.appendChild(createAuthorCardEl(a));
          for (const c of matchedComments) stack.appendChild(createReviewerCardEl(c));
          threadTd.appendChild(stack);
          threadRow.appendChild(threadTd);
          frag.appendChild(threadRow);
        }

        const noteRow = buildUserNoteRowEl(tr, file.path, primarySide, primaryNum, false);
        if (noteRow) {
          frag.appendChild(noteRow);
        }
      }
      cursor = end;
    }

    if (cursor < lines.length) {
      frag.appendChild(buildGapRowEl(hunkIdx, cursor, lines.length));
    }

    applyCommentFilterToContainer(frag);
    return frag;
  }

  function mountFileRecord(record) {
    if (record.mounted) return;
    if (!record.intervalsByHunk) initIntervals(record);

    const frag = document.createDocumentFragment();
    for (let hIdx = 0; hIdx < record.hunks.length; hIdx += 1) {
      const hunk = record.hunks[hIdx];
      frag.appendChild(el("div", "hunk-header", hunk.hunkId + " · " + hunk.header));
      const scroll = el("div", "diff-scroll");
      const table = el("table", "diff-table");
      const tbody = document.createElement("tbody");
      tbody.setAttribute("data-hunk-index", String(hIdx));
      tbody.appendChild(buildHunkTbodyContent(record, hIdx));
      table.appendChild(tbody);
      scroll.appendChild(table);
      frag.appendChild(scroll);
    }

    record.mountEl.replaceChildren(frag);
    record.mountEl.setAttribute("data-render-state", "mounted");
    record.mounted = true;
  }

  function rerenderHunkTbody(record, hunkIdx) {
    const tbody = record.mountEl.querySelector('tbody[data-hunk-index="' + String(hunkIdx) + '"]');
    if (!tbody) return;
    tbody.replaceChildren(buildHunkTbodyContent(record, hunkIdx));
  }

  function findRowInDetails(detailsEl, side, lineNum) {
    const attr = side === "old" ? "data-old-line" : "data-new-line";
    return detailsEl.querySelector('tr.diff-row[' + attr + '="' + String(lineNum) + '"]');
  }

  function ensureLineVisible(detailsEl, side, lineNum) {
    const record = fileRecordMap.get(detailsEl);
    if (!record) return null;

    const existing = record.mounted ? findRowInDetails(detailsEl, side, lineNum) : null;
    if (existing) return existing;

    for (let hIdx = 0; hIdx < record.hunks.length; hIdx += 1) {
      const hunk = record.hunks[hIdx];
      for (let lIdx = 0; lIdx < hunk.lines.length; lIdx += 1) {
        const line = hunk.lines[lIdx];
        const matched = side === "old" ? line.oldLine === lineNum : line.newLine === lineNum;
        if (matched) {
          if (!record.intervalsByHunk) initIntervals(record);
          addInterval(record.intervalsByHunk[hIdx], lIdx - JUMP_BEFORE, lIdx + JUMP_AFTER, hunk.lines.length);
          if (!record.mounted) mountFileRecord(record);
          else rerenderHunkTbody(record, hIdx);
          return findRowInDetails(detailsEl, side, lineNum);
        }
      }
    }

    if (!record.mounted) mountFileRecord(record);
    return null;
  }

  const fileDetailsList = Array.from(document.querySelectorAll("details.file-block[data-file-collapse-key]"));
  const fileRecordMap = new Map();
  for (const detailsEl of fileDetailsList) {
    const path = detailsEl.getAttribute("data-file-section");
    const headerPath = detailsEl.querySelector(".file-header-path");
    if (path && headerPath) headerPath.appendChild(createPathCopyButton(path));
    const groupId = detailsEl.getAttribute("data-group-id") || "";
    const hunkIdsRaw = detailsEl.getAttribute("data-hunk-ids");
    const mountEl = detailsEl.querySelector(".file-diff-mount");
    const file = path ? fileByPath.get(path) : null;
    if (!mountEl || !file) continue;
    const hunks = selectFileHunks(file, hunkIdsRaw);
    let totalLines = 0;
    for (const h of hunks) totalLines += h.lines.length;
    fileRecordMap.set(detailsEl, {
      detailsEl,
      mountEl,
      file,
      groupId,
      hunks,
      totalLines,
      intervalsByHunk: null,
      mounted: false,
    });
  }

  function isElementNearViewport(node, marginPx) {
    if (typeof node.getBoundingClientRect !== "function") return true;
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    const vh = window.innerHeight || 800;
    return rect.bottom >= -marginPx && rect.top <= vh + marginPx;
  }

  function mountVisibleOpenFiles() {
    if (state.activeTab !== "diff") return;
    for (const record of fileRecordMap.values()) {
      if (!record.mounted && record.detailsEl.open && isElementNearViewport(record.detailsEl, 700)) {
        mountFileRecord(record);
      }
    }
  }

  let fileObserver = null;
  if (typeof IntersectionObserver === "function") {
    fileObserver = new IntersectionObserver(
      (entries) => {
        if (state.activeTab !== "diff") return;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const record = fileRecordMap.get(entry.target);
          if (record && !record.mounted && record.detailsEl.open) {
            mountFileRecord(record);
          }
        }
      },
      { root: null, rootMargin: "600px 0px", threshold: 0 }
    );
    for (const record of fileRecordMap.values()) {
      fileObserver.observe(record.detailsEl);
    }
  }

  // Collapse / expand files (with batched bulk state updates)
  const toggleAllFilesBtn = document.getElementById("toggle-all-files-btn");
  let bulkToggling = false;

  function defaultFileOpen() {
    return !isLargeDiff;
  }

  function getInitialFileOpen(collapseKey) {
    if (Object.prototype.hasOwnProperty.call(state.collapsedFiles, collapseKey)) {
      return !state.collapsedFiles[collapseKey];
    }
    return defaultFileOpen();
  }

  function setCollapsedOverride(collapseKey, isOpen) {
    if (isOpen === defaultFileOpen()) {
      delete state.collapsedFiles[collapseKey];
    } else {
      state.collapsedFiles[collapseKey] = !isOpen;
    }
  }

  function syncToggleAllButton() {
    if (!toggleAllFilesBtn) return;
    const anyOpen = fileDetailsList.some((d) => d.open);
    toggleAllFilesBtn.textContent = anyOpen ? "Collapse All" : "Expand All";
  }

  for (const detailsEl of fileDetailsList) {
    const collapseKey = detailsEl.getAttribute("data-file-collapse-key");
    if (!collapseKey) continue;
    detailsEl.open = getInitialFileOpen(collapseKey);
  }
  syncToggleAllButton();

  if (panelDiff) {
    panelDiff.addEventListener(
      "toggle",
      (event) => {
        if (bulkToggling) return;
        const detailsEl = event.target;
        if (!(detailsEl instanceof Element) || !detailsEl.classList.contains("file-block")) return;
        const collapseKey = detailsEl.getAttribute("data-file-collapse-key");
        if (collapseKey) {
          setCollapsedOverride(collapseKey, detailsEl.open);
          saveState(state);
        }
        syncToggleAllButton();
        if (detailsEl.open) {
          const record = fileRecordMap.get(detailsEl);
          if (record && !record.mounted) mountFileRecord(record);
        }
      },
      true
    );

    panelDiff.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const noteTrigger = target.closest(".line-note-trigger");
      if (noteTrigger) {
        const row = noteTrigger.closest("tr.diff-row");
        if (!row) return;
        const path = row.getAttribute("data-file-path");
        const newLine = row.getAttribute("data-new-line");
        const oldLine = row.getAttribute("data-old-line");
        if (!path) return;
        const side = newLine ? "new" : "old";
        const line = Number(newLine || oldLine);
        if (!Number.isFinite(line)) return;
        renderUserNoteForRow(row, path, side, line, true);
        return;
      }

      const gapBtn = target.closest(".diff-gap-btn");
      if (gapBtn) {
        const detailsEl = gapBtn.closest("details.file-block");
        const record = detailsEl ? fileRecordMap.get(detailsEl) : null;
        if (!record) return;
        const hIdx = Number(gapBtn.getAttribute("data-hunk-index"));
        const gapStart = Number(gapBtn.getAttribute("data-gap-start"));
        const gapEnd = Number(gapBtn.getAttribute("data-gap-end"));
        const action = gapBtn.getAttribute("data-gap-action");
        const hunk = record.hunks[hIdx];
        if (!hunk) return;
        const nextEnd = action === "step" ? Math.min(gapEnd, gapStart + FILE_LOAD_STEP) : gapEnd;
        addInterval(record.intervalsByHunk[hIdx], gapStart, nextEnd, hunk.lines.length);
        rerenderHunkTbody(record, hIdx);
      }
    });
  }

  if (toggleAllFilesBtn) {
    toggleAllFilesBtn.addEventListener("click", () => {
      const nextOpen = !fileDetailsList.some((d) => d.open);
      bulkToggling = true;
      for (const detailsEl of fileDetailsList) {
        const collapseKey = detailsEl.getAttribute("data-file-collapse-key");
        detailsEl.open = nextOpen;
        if (collapseKey) setCollapsedOverride(collapseKey, nextOpen);
      }
      bulkToggling = false;
      saveState(state);
      syncToggleAllButton();
      if (nextOpen) {
        if (!fileObserver) {
          for (const record of fileRecordMap.values()) {
            if (!record.mounted) mountFileRecord(record);
          }
        } else {
          mountVisibleOpenFiles();
        }
      }
    });
  }

  // Brief Changed Files (paginated/lazy on >50 files + Path/Groups view switcher)
  let activeBriefStatus = "all";
  let activeBriefFilesView = "path";
  let briefPathLimit = BRIEF_FILES_PAGE_SIZE;
  function createPathCopyButton(path) {
    const button = el("button", "copy-file-path");
    button.type = "button";
    button.title = "Copy file path";
    button.setAttribute("aria-label", "Copy file path: " + path);
    button.setAttribute("aria-live", "polite");
    let timer;
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      const ok = await copyText(path);
      clearTimeout(timer);
      button.title = ok ? "Copied!" : "Copy failed";
      button.textContent = ok ? "✓" : "!";
      button.setAttribute("aria-label", button.title);
      timer = setTimeout(() => {
        button.textContent = "";
        button.title = "Copy file path";
        button.setAttribute("aria-label", "Copy file path: " + path);
      }, 2000);
    });
    return button;
  }

  for (const link of document.querySelectorAll(".changed-file-link")) {
    const path = link.getAttribute("data-jump-path") || link.getAttribute("data-jump-mechanical");
    if (path) link.parentElement.appendChild(createPathCopyButton(path));
  }

  const briefFilesSection = document.getElementById("sec-files");
  const briefFilesEmpty = document.getElementById("brief-files-empty");
  const isBriefLazy = Boolean(briefFilesSection && briefFilesSection.getAttribute("data-brief-files-lazy") === "true");

  function createChangedFileRowEl(file, opts) {
    const row = el(
      "div",
      opts.isMechanical ? "changed-file-row changed-file-row-mechanical" : "changed-file-row"
    );
    row.setAttribute("data-file-status", file.status);

    const btn = el("button", "changed-file-link");
    btn.type = "button";
    if (opts.isMechanical) {
      btn.setAttribute("data-jump-mechanical", file.path);
    } else {
      btn.setAttribute("data-jump-path", file.path);
      if (opts.jumpGroupId) btn.setAttribute("data-jump-group-target", opts.jumpGroupId);
    }

    const main = el("span", "changed-file-main");
    main.appendChild(createStatusBadgeEl(file.status));

    const pathWrap = el("span", "changed-file-path");
    if (file.oldPath !== null) {
      pathWrap.appendChild(el("span", "rename-arrow", file.oldPath + " → "));
    }
    const parts = splitPathParts(file.path);
    if (parts.dir.length > 0) {
      pathWrap.appendChild(el("span", "changed-file-dir", parts.dir));
    }
    pathWrap.appendChild(el("span", "changed-file-name", parts.base));
    main.appendChild(pathWrap);

    if (opts.isMechanical) {
      main.appendChild(el("span", "muted", "(" + file.categoryReason + ")"));
    }
    if (opts.groups && opts.groups.length > 0) {
      for (const g of opts.groups) {
        const chip = el("span", "group-chip", "#" + String(g.order));
        chip.title = "#" + String(g.order) + " " + g.title;
        main.appendChild(chip);
      }
    }
    if (opts.hasFinding) {
      const dot = el("span", "tree-finding-dot");
      dot.title = "Has review finding";
      dot.setAttribute("aria-label", "Has review finding");
      main.appendChild(dot);
    }

    btn.append(main, createFileStatsEl(file));
    row.append(btn, createPathCopyButton(file.path));

    if (opts.notes && opts.notes.length > 0) {
      row.appendChild(el("div", "changed-file-note", opts.notes.join(" / ")));
    }
    return row;
  }

  function renderLazyBriefPathPanel() {
    if (!briefFilesSection || !isBriefLazy) return;
    const panel = briefFilesSection.querySelector('[data-files-view-panel="path"]');
    if (!panel) return;

    const matching =
      activeBriefStatus === "all"
        ? nonMechanicalFiles
        : nonMechanicalFiles.filter((f) => f.status === activeBriefStatus);

    const listEl = panel.querySelector(".changed-files-list");
    const moreEl = panel.querySelector('[data-brief-more="path"]');

    if (matching.length === 0) {
      if (listEl) listEl.replaceChildren();
      if (moreEl) moreEl.replaceChildren();
    } else {
      const shown = matching.slice(0, briefPathLimit);
      const frag = document.createDocumentFragment();
      for (const file of shown) {
        frag.appendChild(
          createChangedFileRowEl(file, {
            groups: groupsByPath.get(file.path),
            notes: notesByPath.get(file.path),
            hasFinding: findingPaths.has(file.path),
          })
        );
      }
      if (listEl) listEl.replaceChildren(frag);

      if (moreEl) {
        moreEl.replaceChildren();
        if (matching.length > shown.length) {
          const remaining = matching.length - shown.length;
          const info = el("span", "muted", "Showing " + String(shown.length) + " of " + String(matching.length) + " files");
          const nextBtn = el("button", "btn btn-sm", "Show next " + String(Math.min(BRIEF_FILES_PAGE_SIZE, remaining)));
          nextBtn.type = "button";
          nextBtn.addEventListener("click", () => {
            briefPathLimit += BRIEF_FILES_PAGE_SIZE;
            renderLazyBriefPathPanel();
          });
          const allBtn = el("button", "btn btn-sm", "Show all (" + String(matching.length) + ")");
          allBtn.type = "button";
          allBtn.addEventListener("click", () => {
            briefPathLimit = matching.length;
            renderLazyBriefPathPanel();
          });
          moreEl.append(info, nextBtn, allBtn);
        }
      }
    }
  }

  function mountBriefGroupsIfNeeded() {
    if (!briefFilesSection) return;
    const groupsPanel = briefFilesSection.querySelector('[data-files-view-panel="groups"][data-lazy-mount="brief-groups"]');
    if (!groupsPanel) return;

    const frag = document.createDocumentFragment();
    if (sortedGroups.length === 0) {
      frag.appendChild(el("div", "muted", "No topic groups defined."));
    } else {
      for (const group of sortedGroups) {
        const seenPaths = new Set();
        const groupFiles = [];
        const notesByFile = new Map();
        for (const ref of group.files) {
          const trimmedNote = typeof ref.note === "string" ? ref.note.trim() : "";
          if (trimmedNote.length > 0) {
            const list = notesByFile.get(ref.path) || [];
            if (!list.includes(trimmedNote)) list.push(trimmedNote);
            notesByFile.set(ref.path, list);
          }
          if (!seenPaths.has(ref.path)) {
            seenPaths.add(ref.path);
            const file = fileByPath.get(ref.path);
            if (file) groupFiles.push(file);
          }
        }

        let additions = 0;
        let deletions = 0;
        const box = el("div", "changed-file-group");
        box.setAttribute("data-changed-group-id", group.id);
        const list = el("div", "changed-files-list");
        for (const file of groupFiles) {
          additions += file.additions;
          deletions += file.deletions;
          list.appendChild(
            createChangedFileRowEl(file, {
              notes: notesByFile.get(file.path),
              hasFinding: findingPaths.has(file.path),
              jumpGroupId: group.id,
            })
          );
        }

        const head = el("div", "changed-file-group-head");
        const left = document.createElement("span");
        left.append(
          el("span", "group-num", "#" + String(group.order)),
          document.createTextNode(" "),
          el("strong", "", group.title),
          document.createTextNode(" "),
          el("span", "muted", "(" + String(groupFiles.length) + " file" + (groupFiles.length === 1 ? "" : "s") + ")")
        );
        const right = el("span", "file-stat-wrap");
        right.append(el("span", "stat-add", "+" + String(additions)), el("span", "stat-del", "-" + String(deletions)));
        head.append(left, right);
        box.append(head, list);
        frag.appendChild(box);
      }
    }

    groupsPanel.replaceChildren(frag);
    groupsPanel.removeAttribute("data-lazy-mount");
  }

  function applyBriefFileFilters() {
    if (!briefFilesSection) return;
    if (isBriefLazy && activeBriefFilesView === "path") {
      renderLazyBriefPathPanel();
    } else {
      const targetScope = isBriefLazy
        ? briefFilesSection.querySelector('[data-files-view-panel="groups"]')
        : briefFilesSection;
      if (targetScope) {
        for (const row of targetScope.querySelectorAll(".changed-file-row[data-file-status]")) {
          const status = row.getAttribute("data-file-status");
          const hidden = activeBriefStatus !== "all" && status !== activeBriefStatus;
          row.classList.toggle("hidden-by-filter", hidden);
        }
        for (const groupBox of targetScope.querySelectorAll(".changed-file-group")) {
          const anyVisible = Array.from(groupBox.querySelectorAll(".changed-file-row")).some(
            (r) => !r.classList.contains("hidden-by-filter")
          );
          groupBox.classList.toggle("hidden-by-filter", !anyVisible);
        }
      }
    }

    const mechBox = briefFilesSection.querySelector("[data-brief-mechanical]");
    let mechVisible = false;
    if (mechBox) {
      for (const row of mechBox.querySelectorAll(".changed-file-row[data-file-status]")) {
        const status = row.getAttribute("data-file-status");
        const hidden = activeBriefStatus !== "all" && status !== activeBriefStatus;
        row.classList.toggle("hidden-by-filter", hidden);
        if (!hidden) mechVisible = true;
      }
      mechBox.classList.toggle("hidden-by-filter", !mechVisible);
    }

    let panelVisible = false;
    if (isBriefLazy && activeBriefFilesView === "path") {
      panelVisible =
        activeBriefStatus === "all"
          ? nonMechanicalFiles.length > 0
          : nonMechanicalFiles.some((f) => f.status === activeBriefStatus);
    } else {
      const activePanel = briefFilesSection.querySelector(
        '.changed-files-panel[data-files-view-panel="' + CSS.escape(activeBriefFilesView) + '"]'
      );
      panelVisible = activePanel
        ? Array.from(activePanel.querySelectorAll(".changed-file-row")).some(
            (r) => !r.classList.contains("hidden-by-filter")
          )
        : false;
    }

    if (briefFilesEmpty) {
      briefFilesEmpty.classList.toggle("hidden-by-filter", panelVisible || mechVisible);
    }
  }

  for (const btn of document.querySelectorAll("[data-files-view]")) {
    btn.addEventListener("click", () => {
      activeBriefFilesView = btn.getAttribute("data-files-view") || "path";
      if (activeBriefFilesView === "groups") {
        mountBriefGroupsIfNeeded();
      }
      for (const sib of document.querySelectorAll("[data-files-view]")) {
        sib.setAttribute("aria-pressed", sib === btn ? "true" : "false");
      }
      for (const panel of document.querySelectorAll("[data-files-view-panel]")) {
        const isTarget = panel.getAttribute("data-files-view-panel") === activeBriefFilesView;
        panel.classList.toggle("hidden-by-filter", !isTarget);
      }
      applyBriefFileFilters();
    });
  }

  for (const chip of document.querySelectorAll("[data-status-filter]")) {
    chip.addEventListener("click", () => {
      activeBriefStatus = chip.getAttribute("data-status-filter") || "all";
      briefPathLimit = BRIEF_FILES_PAGE_SIZE;
      for (const sib of document.querySelectorAll("[data-status-filter]")) {
        sib.setAttribute("aria-pressed", sib === chip ? "true" : "false");
      }
      applyBriefFileFilters();
    });
  }

  // Code Diff file tree sidebar (toggle, debounced cached search, lazy Groups, reviewed sync)
  const diffLayout = document.getElementById("diff-layout");
  const toggleSidebarBtn = document.getElementById("toggle-sidebar-btn");
  const sidebarSearchInput = document.getElementById("sidebar-file-search");
  const sidebarEmptyMsg = document.getElementById("sidebar-empty-msg");
  let activeSidebarView = "tree";

  function syncSidebarCollapsed() {
    const collapsed = Boolean(state.sidebarCollapsed);
    if (diffLayout) diffLayout.classList.toggle("is-sidebar-collapsed", collapsed);
    if (toggleSidebarBtn) {
      toggleSidebarBtn.textContent = collapsed ? "Show Files" : "Hide Files";
      toggleSidebarBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    }
  }

  if (toggleSidebarBtn) {
    toggleSidebarBtn.addEventListener("click", () => {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      saveState(state);
      syncSidebarCollapsed();
    });
  }
  syncSidebarCollapsed();

  function createSidebarFileBtnEl(file, opts) {
    const { base } = splitPathParts(file.path);
    const searchKey = (file.oldPath !== null ? file.oldPath + " " + file.path : file.path).toLowerCase();
    const tooltipBase = file.oldPath !== null ? file.oldPath + " -> " + file.path : file.path;

    const btn = el("button", "tree-file-btn");
    btn.type = "button";
    btn.title = tooltipBase + " (" + file.status + ", +" + String(file.additions) + " -" + String(file.deletions) + ")";
    btn.setAttribute("data-file-path-lower", searchKey);
    if (opts.isMechanical) {
      btn.setAttribute("data-jump-mechanical", file.path);
    } else {
      btn.setAttribute("data-jump-path", file.path);
      if (opts.jumpGroupId) btn.setAttribute("data-jump-group-target", opts.jumpGroupId);
    }
    if (opts.groupIds && opts.groupIds.length > 0) {
      btn.setAttribute("data-file-groups", opts.groupIds.join(","));
    }

    const main = el("span", "tree-file-main");
    main.appendChild(createStatusBadgeEl(file.status));
    main.appendChild(el("span", "tree-file-name", base));
    if (opts.hasFinding) {
      const dot = el("span", "tree-finding-dot");
      dot.title = "Has review finding";
      dot.setAttribute("aria-label", "Has review finding");
      main.appendChild(dot);
    }

    const right = el("span", "tree-file-right");
    const stats = el("span", file.isBinary && file.additions === 0 && file.deletions === 0 ? "tree-file-stats muted" : "tree-file-stats");
    if (file.isBinary && file.additions === 0 && file.deletions === 0) {
      stats.textContent = "bin";
    } else {
      stats.append(el("span", "stat-add", "+" + String(file.additions)), el("span", "stat-del", "-" + String(file.deletions)));
    }
    const mark = el("span", "tree-reviewed-mark", "\\u2713");
    mark.setAttribute("aria-hidden", "true");
    right.append(stats, mark);

    btn.append(main, right);
    return btn;
  }

  const sidebarPanelCache = new Map();
  function indexSidebarPanel(panel) {
    const view = panel.getAttribute("data-sidebar-panel");
    if (!view) return;
    const buttons = Array.from(panel.querySelectorAll(".tree-file-btn")).map((btn) => ({
      el: btn,
      lower: btn.getAttribute("data-file-path-lower") || "",
    }));
    const dirs = Array.from(panel.querySelectorAll("details.tree-dir"))
      .reverse()
      .map((dir) => ({
        el: dir,
        buttons: Array.from(dir.querySelectorAll(".tree-file-btn")),
      }));
    sidebarPanelCache.set(view, { panel, buttons, dirs });
  }

  for (const panel of document.querySelectorAll("[data-sidebar-panel]")) {
    if (!panel.hasAttribute("data-lazy-mount")) {
      indexSidebarPanel(panel);
    }
  }

  function mountSidebarGroupsIfNeeded() {
    const panel = document.querySelector('[data-sidebar-panel="groups"][data-lazy-mount="sidebar-groups"]');
    if (!panel) return;
    const frag = document.createDocumentFragment();
    if (sortedGroups.length === 0) {
      const empty = el("div", "muted", "No topic groups.");
      empty.style.padding = "4px 6px";
      frag.appendChild(empty);
    } else {
      for (const group of sortedGroups) {
        const dir = el("details", "tree-dir");
        dir.setAttribute("data-sidebar-group", group.id);
        dir.open = true;

        const summary = el("summary", "tree-dir-summary");
        const caret = el("span", "tree-caret");
        caret.setAttribute("aria-hidden", "true");
        const name = el("span", "tree-dir-name", "#" + String(group.order) + " " + group.title);
        const mark = el("span", "tree-reviewed-mark", "\\u2713");
        mark.setAttribute("aria-hidden", "true");
        summary.append(caret, name, mark);

        const children = el("div", "tree-children");
        const seenPaths = new Set();
        for (const ref of group.files) {
          if (seenPaths.has(ref.path)) continue;
          seenPaths.add(ref.path);
          const file = fileByPath.get(ref.path);
          if (!file) continue;
          children.appendChild(
            createSidebarFileBtnEl(file, {
              groupIds: [group.id],
              hasFinding: findingPaths.has(file.path),
              jumpGroupId: group.id,
            })
          );
        }
        dir.append(summary, children);
        frag.appendChild(dir);
      }
    }

    if (mechanicalFiles.length > 0) {
      const mechDir = el("details", "tree-dir tree-mechanical-dir");
      const summary = el("summary", "tree-dir-summary");
      const caret = el("span", "tree-caret");
      caret.setAttribute("aria-hidden", "true");
      summary.append(caret, el("span", "tree-dir-name", "Mechanical (" + String(mechanicalFiles.length) + ")"));
      const children = el("div", "tree-children");
      for (const file of mechanicalFiles) {
        children.appendChild(
          createSidebarFileBtnEl(file, {
            groupIds: [],
            hasFinding: findingPaths.has(file.path),
            isMechanical: true,
          })
        );
      }
      mechDir.append(summary, children);
      frag.appendChild(mechDir);
    }

    panel.replaceChildren(frag);
    panel.removeAttribute("data-lazy-mount");
    indexSidebarPanel(panel);
    syncSidebarReviewed();
  }

  function syncSidebarReviewed() {
    for (const btn of document.querySelectorAll(".tree-file-btn[data-file-groups]")) {
      const raw = btn.getAttribute("data-file-groups") || "";
      const gids = raw.split(",").filter(Boolean);
      const allReviewed = gids.length > 0 && gids.every((gid) => Boolean(state.reviewedGroups[gid]));
      btn.classList.toggle("is-reviewed", allReviewed);
    }
    for (const dir of document.querySelectorAll("[data-sidebar-group]")) {
      const gid = dir.getAttribute("data-sidebar-group");
      dir.classList.toggle("is-reviewed", Boolean(gid && state.reviewedGroups[gid]));
    }
  }

  function applySidebarSearch() {
    const query = (sidebarSearchInput ? sidebarSearchInput.value : "").trim().toLowerCase();
    const cached = sidebarPanelCache.get(activeSidebarView);
    let anyVisibleActive = false;

    if (cached) {
      for (const item of cached.buttons) {
        const match = query.length === 0 || item.lower.includes(query);
        item.el.classList.toggle("hidden-by-filter", !match);
        if (match) anyVisibleActive = true;
      }
      for (const dir of cached.dirs) {
        const anyVisible = dir.buttons.some((b) => !b.classList.contains("hidden-by-filter"));
        dir.el.classList.toggle("hidden-by-filter", !anyVisible);
        if (query.length > 0 && anyVisible) {
          dir.el.open = true;
        }
      }
    }

    if (sidebarEmptyMsg) {
      sidebarEmptyMsg.classList.toggle("hidden-by-filter", anyVisibleActive);
    }
  }

  if (sidebarSearchInput) {
    let sidebarSearchTimer = null;
    sidebarSearchInput.addEventListener("input", () => {
      clearTimeout(sidebarSearchTimer);
      sidebarSearchTimer = setTimeout(applySidebarSearch, 120);
    });
  }

  for (const btn of document.querySelectorAll("[data-sidebar-view]")) {
    btn.addEventListener("click", () => {
      activeSidebarView = btn.getAttribute("data-sidebar-view") || "tree";
      if (activeSidebarView === "groups") {
        mountSidebarGroupsIfNeeded();
      }
      for (const sib of document.querySelectorAll("[data-sidebar-view]")) {
        sib.setAttribute("aria-pressed", sib === btn ? "true" : "false");
      }
      for (const panel of document.querySelectorAll("[data-sidebar-panel]")) {
        const isTarget = panel.getAttribute("data-sidebar-panel") === activeSidebarView;
        panel.classList.toggle("hidden-by-filter", !isTarget);
      }
      applySidebarSearch();
    });
  }

  function setActiveSidebarFile(path, isMechanical) {
    for (const btn of document.querySelectorAll(".tree-file-btn")) {
      const btnPath = btn.getAttribute(isMechanical ? "data-jump-mechanical" : "data-jump-path");
      btn.classList.toggle("is-active-file", btnPath === path);
    }
  }

  // Cross-tab jump helpers & delegated jump links
  function flashTarget(targetEl) {
    if (typeof targetEl.scrollIntoView === "function") {
      targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    targetEl.classList.add("flash-target");
    setTimeout(() => targetEl.classList.remove("flash-target"), 1600);
  }

  function findTargetDetails(path, groupId) {
    const scope = groupId
      ? document.querySelector('section.topic-group[data-group-id="' + CSS.escape(groupId) + '"]')
      : null;
    return (
      (scope && scope.querySelector('details.file-block[data-file-section="' + CSS.escape(path) + '"]')) ||
      document.querySelector('details.file-block[data-file-section="' + CSS.escape(path) + '"]')
    );
  }

  function jumpToFileLine(path, side, lineNum, groupTarget) {
    setActiveTab("diff");
    setActiveSidebarFile(path, false);

    let detailsEl = findTargetDetails(path, groupTarget);
    if (!detailsEl) return;

    const parentGroup = detailsEl.closest("section.topic-group");
    if (parentGroup) parentGroup.classList.remove("hidden-by-filter");
    if (!detailsEl.open) detailsEl.open = true;

    if (side && Number.isFinite(lineNum)) {
      let row = ensureLineVisible(detailsEl, side, lineNum);
      if (!row && groupTarget) {
        const fallback = findTargetDetails(path, null);
        if (fallback && fallback !== detailsEl) {
          const fbGroup = fallback.closest("section.topic-group");
          if (fbGroup) fbGroup.classList.remove("hidden-by-filter");
          if (!fallback.open) fallback.open = true;
          row = ensureLineVisible(fallback, side, lineNum);
          if (row) detailsEl = fallback;
        }
      }
      if (row) {
        flashTarget(row);
        return;
      }
    } else {
      const record = fileRecordMap.get(detailsEl);
      if (record && !record.mounted) mountFileRecord(record);
    }

    if (typeof detailsEl.scrollIntoView === "function") {
      detailsEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    detailsEl.classList.add("flash-target");
    setTimeout(() => detailsEl.classList.remove("flash-target"), 1600);
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const pathLink = target.closest("[data-jump-path]");
    if (pathLink) {
      const path = pathLink.getAttribute("data-jump-path");
      if (!path) return;
      const side = pathLink.getAttribute("data-jump-side");
      const lineRaw = pathLink.getAttribute("data-jump-line");
      const groupTarget = pathLink.getAttribute("data-jump-group-target");
      event.preventDefault();
      event.stopPropagation();
      jumpToFileLine(path, side, lineRaw ? Number(lineRaw) : NaN, groupTarget);
      return;
    }

    const mechLink = target.closest("[data-jump-mechanical]");
    if (mechLink) {
      const path = mechLink.getAttribute("data-jump-mechanical");
      if (!path) return;
      event.preventDefault();
      event.stopPropagation();
      setActiveTab("diff");
      setActiveSidebarFile(path, true);
      const mechDetails = document.querySelector("#panel-diff .mechanical-details");
      if (mechDetails) {
        mechDetails.open = true;
        const item = mechDetails.querySelector('li[data-mechanical-file="' + CSS.escape(path) + '"]');
        if (item) {
          flashTarget(item);
        } else if (typeof mechDetails.scrollIntoView === "function") {
          mechDetails.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    }
  });

  for (const node of document.querySelectorAll("[data-jump-group]")) {
    const jumpToGroup = () => {
      const gid = node.getAttribute("data-jump-group");
      if (!gid) return;
      setActiveTab("diff");
      const groupEl = document.querySelector('section.topic-group[data-group-id="' + CSS.escape(gid) + '"]');
      if (groupEl) {
        groupEl.classList.remove("hidden-by-filter");
        mountVisibleOpenFiles();
        if (typeof groupEl.scrollIntoView === "function") {
          groupEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        groupEl.classList.add("flash-target");
        setTimeout(() => groupEl.classList.remove("flash-target"), 1600);
      }
    };
    node.addEventListener("click", jumpToGroup);
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        jumpToGroup();
      }
    });
  }

  // Code Search inside Code Diff (scans packet lines in memory, even when collapsed/unmounted)
  const codeSearchInput = document.getElementById("code-search-input");
  const codeSearchStatus = document.getElementById("code-search-status");
  const codeSearchPrev = document.getElementById("code-search-prev");
  const codeSearchNext = document.getElementById("code-search-next");
  const codeSearchToggleList = document.getElementById("code-search-toggle-list");
  const codeSearchResultsEl = document.getElementById("code-search-results");

  const searchableHunks = [];
  for (const group of sortedGroups) {
    for (const ref of group.files) {
      const file = fileByPath.get(ref.path);
      if (!file || file.contentOmitted) continue;
      const hunks = ref.hunkIds
        ? file.hunks.filter((h) => ref.hunkIds.includes(h.hunkId))
        : file.hunks;
      for (const hunk of hunks) {
        searchableHunks.push({ groupId: group.id, filePath: file.path, hunk });
      }
    }
  }

  let searchKind = "all";
  let searchMatches = [];
  let searchTotalCount = 0;
  let activeMatchIdx = -1;
  let resultsListOpen = false;
  let lastSearchSig = "";

  function syncResultsVisibility() {
    if (!codeSearchResultsEl || !codeSearchToggleList) return;
    const hasMatches = searchMatches.length > 0;
    codeSearchToggleList.classList.toggle("hidden-by-filter", !hasMatches);
    codeSearchToggleList.setAttribute("aria-expanded", hasMatches && resultsListOpen ? "true" : "false");
    codeSearchResultsEl.classList.toggle("hidden-by-filter", !(hasMatches && resultsListOpen));
  }

  function syncSearchStatus() {
    if (!codeSearchStatus) return;
    if (searchTotalCount === 0) {
      const q = codeSearchInput ? codeSearchInput.value.trim() : "";
      codeSearchStatus.textContent = q.length > 0 ? "0 matches" : "";
      return;
    }
    const posPrefix = activeMatchIdx >= 0 ? String(activeMatchIdx + 1) + " / " : "";
    const shownCount = String(searchMatches.length);
    if (searchTotalCount > searchMatches.length) {
      codeSearchStatus.textContent = posPrefix + shownCount + " (" + String(searchTotalCount) + " total)";
    } else {
      codeSearchStatus.textContent = posPrefix + shownCount + (activeMatchIdx >= 0 ? "" : searchMatches.length === 1 ? " match" : " matches");
    }
  }

  function createSnippetEl(content, matchStart, matchLen) {
    const span = el("span", "code-search-snippet");
    const winStart = Math.max(0, matchStart - 28);
    const winEnd = Math.min(content.length, matchStart + matchLen + 60);
    const prefix = (winStart > 0 ? "..." : "") + content.slice(winStart, matchStart);
    const hit = content.slice(matchStart, matchStart + matchLen);
    const suffix = content.slice(matchStart + matchLen, winEnd) + (winEnd < content.length ? "..." : "");
    if (prefix) span.appendChild(document.createTextNode(prefix));
    span.appendChild(el("mark", "", hit));
    if (suffix) span.appendChild(document.createTextNode(suffix));
    return span;
  }

  function renderSearchResults() {
    if (!codeSearchResultsEl) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < searchMatches.length; i += 1) {
      const m = searchMatches[i];
      const item = el("button", i === activeMatchIdx ? "code-search-item is-active" : "code-search-item");
      item.type = "button";
      item.setAttribute("data-search-index", String(i));

      const kindTag = el(
        "span",
        m.kind === "add" ? "stat-add" : m.kind === "delete" ? "stat-del" : "muted",
        m.kind === "add" ? "+" : m.kind === "delete" ? "-" : " "
      );
      const loc = el("span", "code-search-loc", m.filePath + ":" + m.side + ":" + String(m.line));
      item.append(kindTag, loc, createSnippetEl(m.content, m.matchStart, m.matchLen));
      frag.appendChild(item);
    }
    codeSearchResultsEl.replaceChildren(frag);
  }

  function jumpToSearchMatch(index) {
    if (searchMatches.length === 0) return;
    activeMatchIdx = ((index % searchMatches.length) + searchMatches.length) % searchMatches.length;
    syncSearchStatus();
    if (codeSearchResultsEl) {
      for (const item of codeSearchResultsEl.querySelectorAll(".code-search-item")) {
        const idx = Number(item.getAttribute("data-search-index"));
        const isCurr = idx === activeMatchIdx;
        item.classList.toggle("is-active", isCurr);
        if (isCurr && typeof item.scrollIntoView === "function") {
          item.scrollIntoView({ block: "nearest" });
        }
      }
    }
    const m = searchMatches[activeMatchIdx];
    jumpToFileLine(m.filePath, m.side, m.line, m.groupId);
  }

  function runCodeSearch() {
    const raw = codeSearchInput ? codeSearchInput.value.trim() : "";
    lastSearchSig = raw + "\\0" + searchKind;
    searchMatches = [];
    searchTotalCount = 0;
    activeMatchIdx = -1;

    if (raw.length === 0) {
      resultsListOpen = false;
      if (codeSearchPrev) codeSearchPrev.disabled = true;
      if (codeSearchNext) codeSearchNext.disabled = true;
      if (codeSearchResultsEl) codeSearchResultsEl.replaceChildren();
      syncSearchStatus();
      syncResultsVisibility();
      return;
    }

    const q = raw.toLowerCase();
    const qLen = q.length;
    for (const entry of searchableHunks) {
      for (const line of entry.hunk.lines) {
        if (searchKind === "add" && line.kind !== "add") continue;
        if (searchKind === "delete" && line.kind !== "delete") continue;
        const idx = line.content.toLowerCase().indexOf(q);
        if (idx === -1) continue;
        searchTotalCount += 1;
        if (searchMatches.length < MAX_SEARCH_RESULTS) {
          searchMatches.push({
            groupId: entry.groupId,
            filePath: entry.filePath,
            side: line.newLine !== null ? "new" : "old",
            line: line.newLine !== null ? line.newLine : line.oldLine,
            kind: line.kind,
            content: line.content,
            matchStart: idx,
            matchLen: qLen,
          });
        }
      }
    }

    const hasMatches = searchMatches.length > 0;
    if (codeSearchPrev) codeSearchPrev.disabled = !hasMatches;
    if (codeSearchNext) codeSearchNext.disabled = !hasMatches;
    resultsListOpen = hasMatches;
    renderSearchResults();
    syncSearchStatus();
    syncResultsVisibility();
  }

  if (codeSearchInput) {
    let codeSearchTimer = null;
    codeSearchInput.addEventListener("input", () => {
      clearTimeout(codeSearchTimer);
      codeSearchTimer = setTimeout(runCodeSearch, 180);
    });
    codeSearchInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        clearTimeout(codeSearchTimer);
        const curSig = codeSearchInput.value.trim() + "\\0" + searchKind;
        if (curSig !== lastSearchSig) {
          runCodeSearch();
        }
        if (searchMatches.length > 0) {
          const delta = event.shiftKey ? -1 : 1;
          const nextIdx = activeMatchIdx < 0 ? (event.shiftKey ? searchMatches.length - 1 : 0) : activeMatchIdx + delta;
          jumpToSearchMatch(nextIdx);
        }
      } else if (event.key === "Escape") {
        resultsListOpen = false;
        syncResultsVisibility();
        codeSearchInput.blur();
      }
    });
  }

  for (const btn of document.querySelectorAll(".code-search-kind-btn")) {
    btn.addEventListener("click", () => {
      searchKind = btn.getAttribute("data-code-search-kind") || "all";
      for (const sib of document.querySelectorAll(".code-search-kind-btn")) {
        sib.setAttribute("aria-pressed", sib === btn ? "true" : "false");
      }
      runCodeSearch();
    });
  }

  if (codeSearchPrev) {
    codeSearchPrev.addEventListener("click", () => {
      jumpToSearchMatch(activeMatchIdx <= 0 ? searchMatches.length - 1 : activeMatchIdx - 1);
    });
  }
  if (codeSearchNext) {
    codeSearchNext.addEventListener("click", () => {
      jumpToSearchMatch(activeMatchIdx < 0 ? 0 : activeMatchIdx + 1);
    });
  }
  if (codeSearchToggleList) {
    codeSearchToggleList.addEventListener("click", () => {
      resultsListOpen = !resultsListOpen;
      syncResultsVisibility();
    });
  }
  if (codeSearchResultsEl) {
    codeSearchResultsEl.addEventListener("click", (event) => {
      const item = event.target instanceof Element ? event.target.closest(".code-search-item") : null;
      if (!item) return;
      const idx = Number(item.getAttribute("data-search-index"));
      if (Number.isFinite(idx)) jumpToSearchMatch(idx);
    });
  }

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      setActiveTab("diff");
      if (codeSearchInput) {
        codeSearchInput.focus();
        codeSearchInput.select();
      }
    }
  });

  // Feedback Dialog
  const dialog = document.getElementById("feedback-dialog");
  const closeFeedbackBtn = document.getElementById("close-feedback-btn");
  const generalNoteEl = document.getElementById("general-note");
  const previewEl = document.getElementById("feedback-markdown");
  const copyBtn = document.getElementById("copy-feedback-btn");
  const copyStatusEl = document.getElementById("copy-status");
  const resetStateBtn = document.getElementById("reset-state-btn");

  function formatFirstAnchor(evidence) {
    if (!Array.isArray(evidence) || evidence.length === 0) return "";
    const first = evidence[0];
    if (!first) return "";
    return first.side && first.line
      ? first.path + ":" + first.side + ":" + String(first.line)
      : first.path;
  }

  function buildFeedbackMarkdown() {
    const lines = [
      "## Review Feedback: " + packet.repoName + " (" + packet.baseRef + " <- " + packet.headRef + ")",
      "Packet Hash: \`" + packet.packetHash + "\`",
      "",
    ];

    const fixRisks = [];
    const fixComments = [];
    if (review) {
      for (const risk of review.risks || []) {
        if (state.riskTriage[risk.id] === "fix") {
          const anchor = formatFirstAnchor(risk.evidence);
          const anchorStr = anchor ? " \`" + anchor + "\`" : "";
          fixRisks.push("- [" + risk.id + "] (" + risk.severity.toUpperCase() + ")" + anchorStr + " — " + risk.title + ": " + risk.detail);
        }
      }
      for (const comment of review.comments || []) {
        if (state.commentTriage[comment.id] === "fix") {
          fixComments.push("- [" + comment.id + "] (" + comment.kind + ") \`" + comment.path + ":" + comment.side + ":" + String(comment.line) + "\`: " + comment.body);
        }
      }
    }

    if (fixRisks.length > 0 || fixComments.length > 0) {
      lines.push("### Accepted Reviewer Findings (Fix)");
      lines.push(...fixRisks, ...fixComments, "");
    }

    const judgmentByIntent = {};
    if (review && Array.isArray(review.intentJudgments)) {
      for (const j of review.intentJudgments) {
        judgmentByIntent[j.intentId] = j;
      }
    }

    const flaggedIntents = [];
    for (const intent of brief.intents) {
      const decision = state.intentDecisions[intent.id];
      const note = (state.intentNotes[intent.id] || "").trim();
      const reviewStatus = judgmentByIntent[intent.id] ? judgmentByIntent[intent.id].status : "pending";
      if (decision === "needs-fix" || note.length > 0 || reviewStatus === "drift") {
        const tag = decision ? decision.toUpperCase() : reviewStatus.toUpperCase();
        flaggedIntents.push("- [" + intent.id + "] (" + tag + ") " + intent.statement + (note ? " — Note: " + note : ""));
      }
    }

    if (flaggedIntents.length > 0) {
      lines.push("### Intent Checks");
      lines.push(...flaggedIntents, "");
    }

    const noteEntries = Object.values(state.lineNotes).sort((a, b) => {
      const pathCmp = a.path.localeCompare(b.path);
      return pathCmp !== 0 ? pathCmp : a.line - b.line;
    });

    if (noteEntries.length > 0) {
      lines.push("### Your Line Notes");
      for (const entry of noteEntries) {
        const snippet = entry.snippet ? " (\`" + entry.snippet.trim().slice(0, 80) + "\`)" : "";
        lines.push("- \`" + entry.path + ":" + entry.side + ":" + String(entry.line) + "\`" + snippet + ": " + entry.body);
      }
      lines.push("");
    }

    const requests = evidenceFeedback();
    if (requests.length) lines.push("### Evidence", ...requests, "");
    const general = (state.generalNote || "").trim();
    if (general.length > 0) {
      lines.push("### General Note");
      lines.push(general, "");
    }

    if (!requests.length && fixRisks.length === 0 && fixComments.length === 0 && flaggedIntents.length === 0 && noteEntries.length === 0 && general.length === 0) {
      lines.push(bundle.verification ? "No feedback recorded. Acceptance remains a human decision." : "No issues or notes flagged. Changes look aligned with stated intent.");
    }

    return lines.join("\\n");
  }

  function refreshFeedbackPreview() {
    if (previewEl) {
      previewEl.value = buildFeedbackMarkdown();
    }
  }

  if (generalNoteEl) {
    generalNoteEl.value = state.generalNote || "";
    generalNoteEl.addEventListener("input", () => {
      state.generalNote = generalNoteEl.value;
      saveState(state);
      refreshFeedbackPreview();
      updateFeedbackButtonCount();
    });
  }

  if (openFeedbackBtn && dialog) {
    openFeedbackBtn.addEventListener("click", () => {
      refreshFeedbackPreview();
      if (copyStatusEl) copyStatusEl.textContent = "";
      dialog.showModal();
    });
  }

  if (closeFeedbackBtn && dialog) {
    closeFeedbackBtn.addEventListener("click", () => dialog.close());
  }

  if (dialog && !("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    });
  }

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement("textarea"), { value: text });
    field.setAttribute("readonly", "");
    field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
    document.body.append(field);
    field.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
      if (previousFocus && typeof previousFocus.focus === "function") {
        previousFocus.focus({ preventScroll: true });
      }
    }
  }

  async function copyText(text) {
    if (!navigator.clipboard?.writeText) return legacyCopy(text);
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return legacyCopy(text);
    }
  }

  let copyTimer = null;
  let lastStatusMsg = "";
  if (copyBtn && previewEl && copyStatusEl) {
    copyBtn.addEventListener("click", async () => {
      const text = previewEl.value;
      if (!text) return;
      const ok = await copyText(text);
      clearTimeout(copyTimer);
      let msg = ok ? "Copied Markdown feedback" : "Copy failed — select from preview box";
      if (msg === lastStatusMsg) msg += "\\u00A0";
      lastStatusMsg = msg;
      copyStatusEl.textContent = msg;
      copyTimer = setTimeout(() => {
        copyStatusEl.textContent = "";
      }, 2500);
    });
  }

  if (resetStateBtn) {
    resetStateBtn.addEventListener("click", () => {
      state = defaultState();
      memoryState = state;
      try {
        for (const entry of evidenceRows) localStorage.removeItem(entry.storageKey);
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore SecurityError under restricted file:// storage
      }
      window.location.reload();
    });
  }

  if (bundle.verification) setupEvidence();
  setActiveTab(state.activeTab);
  applyFilters();
  applyBriefFileFilters();
  syncSidebarReviewed();
  applySidebarSearch();
  updateFeedbackButtonCount();
})();
`;
