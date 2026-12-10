export const CLIENT_SCRIPT = `
(() => {
  const bundleEl = document.getElementById("intent-diff-bundle");
  if (!bundleEl || !bundleEl.textContent) return;

  const bundle = JSON.parse(bundleEl.textContent);
  const packet = bundle.packet;
  const brief = bundle.brief;
  const review = bundle.review || null;
  const STORAGE_KEY = "intent-diff:v2:" + packet.packetHash;
  const THEME_KEY = "intent-diff:color-scheme";

  let memoryState = null;

  function defaultState() {
    const riskTriage = {};
    if (review && Array.isArray(review.risks)) {
      for (const r of review.risks) {
        if (r.severity === "high") riskTriage[r.id] = "fix";
      }
    }
    return {
      activeTab: "brief",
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
        activeTab: parsed.activeTab === "diff" ? "diff" : "brief",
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

  // 2-Tab switcher (Brief / Code Diff)
  const tabBtnBrief = document.getElementById("tab-btn-brief");
  const tabBtnDiff = document.getElementById("tab-btn-diff");
  const panelBrief = document.getElementById("panel-brief");
  const panelDiff = document.getElementById("panel-diff");

  function setActiveTab(tab) {
    state.activeTab = tab === "diff" ? "diff" : "brief";
    saveState(state);
    const isDiff = state.activeTab === "diff";
    if (tabBtnBrief) tabBtnBrief.setAttribute("aria-selected", isDiff ? "false" : "true");
    if (tabBtnDiff) tabBtnDiff.setAttribute("aria-selected", isDiff ? "true" : "false");
    if (panelBrief) panelBrief.classList.toggle("hidden-by-tab", isDiff);
    if (panelDiff) panelDiff.classList.toggle("hidden-by-tab", !isDiff);
  }

  if (tabBtnBrief) tabBtnBrief.addEventListener("click", () => setActiveTab("brief"));
  if (tabBtnDiff) tabBtnDiff.addEventListener("click", () => setActiveTab("diff"));

  for (const tabBtn of [tabBtnBrief, tabBtnDiff]) {
    if (!tabBtn) continue;
    tabBtn.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const next = state.activeTab === "brief" ? "diff" : "brief";
        setActiveTab(next);
        const nextBtn = next === "diff" ? tabBtnDiff : tabBtnBrief;
        if (nextBtn) nextBtn.focus();
      }
    });
  }

  // Focus filters in Code Diff tab
  const hideReviewedCb = document.getElementById("hide-reviewed-checkbox");
  const groupSections = Array.from(document.querySelectorAll("section.topic-group"));

  function applyFilters() {
    const hideReviewed = Boolean(hideReviewedCb && hideReviewedCb.checked);

    for (const comment of document.querySelectorAll(".ai-comment[data-author-role]")) {
      const role = comment.getAttribute("data-author-role");
      let hideComment = false;
      if (activeFilter === "author-only" && role !== "author") hideComment = true;
      if (activeFilter === "reviewer-only" && role !== "reviewer") hideComment = true;
      if (activeFilter === "needs-attention" && role === "author") hideComment = true;
      comment.classList.toggle("hidden-by-filter", hideComment);
    }

    for (const row of document.querySelectorAll(".comment-thread-row[data-ai-thread]")) {
      const cards = Array.from(row.querySelectorAll(".ai-comment"));
      if (cards.length > 0) {
        const anyVisible = cards.some((c) => !c.classList.contains("hidden-by-filter"));
        row.classList.toggle("hidden-by-filter", !anyVisible);
      }
    }

    for (const group of groupSections) {
      const gid = group.getAttribute("data-group-id");
      const isReviewed = gid ? Boolean(state.reviewedGroups[gid]) : false;
      const hasFinding = group.getAttribute("data-has-finding") === "true";
      const hasReviewerComment = Boolean(group.querySelector('.ai-comment[data-author-role="reviewer"]'));

      let hideGroup = false;
      if (hideReviewed && isReviewed) hideGroup = true;
      if (activeFilter === "needs-attention" && !hasFinding) hideGroup = true;
      if (activeFilter === "reviewer-only" && !hasReviewerComment) hideGroup = true;

      group.classList.toggle("hidden-by-filter", hideGroup);
    }
  }

  for (const btn of document.querySelectorAll(".filter-btn")) {
    btn.addEventListener("click", () => {
      activeFilter = btn.getAttribute("data-filter") || "all";
      for (const sib of document.querySelectorAll(".filter-btn")) {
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

  // Fix / Dismiss triage buttons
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

  for (const btn of document.querySelectorAll(".triage-btn")) {
    const type = btn.getAttribute("data-triage-type");
    const id = btn.getAttribute("data-triage-id");
    const triage = btn.getAttribute("data-triage");
    if (!type || !id || !triage) continue;
    syncTriageUI(type, id);
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const map = type === "risk" ? state.riskTriage : state.commentTriage;
      if (map[id] === triage) delete map[id];
      else map[id] = triage;
      saveState(state);
      syncTriageUI(type, id);
      updateFeedbackButtonCount();
    });
  }

  // Collapse / expand files
  const fileDetailsList = Array.from(document.querySelectorAll("details.file-block[data-file-collapse-key]"));
  const toggleAllFilesBtn = document.getElementById("toggle-all-files-btn");

  function syncToggleAllButton() {
    if (!toggleAllFilesBtn) return;
    const anyOpen = fileDetailsList.some((d) => d.open);
    toggleAllFilesBtn.textContent = anyOpen ? "Collapse All" : "Expand All";
  }

  for (const detailsEl of fileDetailsList) {
    const collapseKey = detailsEl.getAttribute("data-file-collapse-key");
    if (!collapseKey) continue;
    detailsEl.open = !Boolean(state.collapsedFiles[collapseKey]);
    detailsEl.addEventListener("toggle", () => {
      const shouldBeCollapsed = !detailsEl.open;
      if (Boolean(state.collapsedFiles[collapseKey]) !== shouldBeCollapsed) {
        if (shouldBeCollapsed) state.collapsedFiles[collapseKey] = true;
        else delete state.collapsedFiles[collapseKey];
        saveState(state);
      }
      syncToggleAllButton();
    });
  }
  syncToggleAllButton();

  if (toggleAllFilesBtn) {
    toggleAllFilesBtn.addEventListener("click", () => {
      const nextOpen = !fileDetailsList.some((d) => d.open);
      for (const detailsEl of fileDetailsList) {
        const collapseKey = detailsEl.getAttribute("data-file-collapse-key");
        detailsEl.open = nextOpen;
        if (collapseKey) {
          if (nextOpen) delete state.collapsedFiles[collapseKey];
          else state.collapsedFiles[collapseKey] = true;
        }
      }
      saveState(state);
      syncToggleAllButton();
    });
  }

  // Brief Changed Files (status filter + Path/Groups view switcher)
  let activeBriefStatus = "all";
  let activeBriefFilesView = "path";
  const briefFilesSection = document.getElementById("sec-files");
  const briefFilesEmpty = document.getElementById("brief-files-empty");

  function applyBriefFileFilters() {
    if (!briefFilesSection) return;
    const rows = Array.from(briefFilesSection.querySelectorAll(".changed-file-row[data-file-status]"));
    for (const row of rows) {
      const status = row.getAttribute("data-file-status");
      const hidden = activeBriefStatus !== "all" && status !== activeBriefStatus;
      row.classList.toggle("hidden-by-filter", hidden);
    }

    for (const groupBox of briefFilesSection.querySelectorAll(".changed-file-group")) {
      const anyVisible = Array.from(groupBox.querySelectorAll(".changed-file-row")).some(
        (r) => !r.classList.contains("hidden-by-filter")
      );
      groupBox.classList.toggle("hidden-by-filter", !anyVisible);
    }

    const mechBox = briefFilesSection.querySelector("[data-brief-mechanical]");
    let mechVisible = false;
    if (mechBox) {
      mechVisible = Array.from(mechBox.querySelectorAll(".changed-file-row")).some(
        (r) => !r.classList.contains("hidden-by-filter")
      );
      mechBox.classList.toggle("hidden-by-filter", !mechVisible);
    }

    const activePanel = briefFilesSection.querySelector(
      '.changed-files-panel[data-files-view-panel="' + CSS.escape(activeBriefFilesView) + '"]'
    );
    const panelVisible = activePanel
      ? Array.from(activePanel.querySelectorAll(".changed-file-row")).some(
          (r) => !r.classList.contains("hidden-by-filter")
        )
      : false;

    if (briefFilesEmpty) {
      briefFilesEmpty.classList.toggle("hidden-by-filter", panelVisible || mechVisible);
    }
  }

  for (const btn of document.querySelectorAll("[data-files-view]")) {
    btn.addEventListener("click", () => {
      activeBriefFilesView = btn.getAttribute("data-files-view") || "path";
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
      for (const sib of document.querySelectorAll("[data-status-filter]")) {
        sib.setAttribute("aria-pressed", sib === chip ? "true" : "false");
      }
      applyBriefFileFilters();
    });
  }

  // Code Diff file tree sidebar (toggle, search, Tree/Groups, reviewed sync)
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
    const panels = Array.from(document.querySelectorAll("[data-sidebar-panel]"));

    for (const panel of panels) {
      const fileBtns = Array.from(panel.querySelectorAll(".tree-file-btn"));
      for (const btn of fileBtns) {
        const hay = btn.getAttribute("data-file-path-lower") || "";
        const match = query.length === 0 || hay.includes(query);
        btn.classList.toggle("hidden-by-filter", !match);
      }

      const dirs = Array.from(panel.querySelectorAll("details.tree-dir")).reverse();
      for (const dir of dirs) {
        const anyVisible = Array.from(dir.querySelectorAll(".tree-file-btn")).some(
          (b) => !b.classList.contains("hidden-by-filter")
        );
        dir.classList.toggle("hidden-by-filter", !anyVisible);
        if (query.length > 0 && anyVisible) {
          dir.open = true;
        }
      }
    }

    if (sidebarEmptyMsg) {
      const activePanel = document.querySelector(
        '[data-sidebar-panel="' + CSS.escape(activeSidebarView) + '"]'
      );
      const anyVisible = activePanel
        ? Array.from(activePanel.querySelectorAll(".tree-file-btn")).some(
            (b) => !b.classList.contains("hidden-by-filter")
          )
        : false;
      sidebarEmptyMsg.classList.toggle("hidden-by-filter", anyVisible);
    }
  }

  if (sidebarSearchInput) {
    sidebarSearchInput.addEventListener("input", applySidebarSearch);
  }

  for (const btn of document.querySelectorAll("[data-sidebar-view]")) {
    btn.addEventListener("click", () => {
      activeSidebarView = btn.getAttribute("data-sidebar-view") || "tree";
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

  // Cross-tab jump links & Change Map SVG nodes
  function findLineRows(path, side, line, groupId) {
    const scope = groupId
      ? document.querySelector('section.topic-group[data-group-id="' + CSS.escape(groupId) + '"]')
      : document;
    const root = scope || document;
    const selector =
      side === "old"
        ? 'tr.diff-row[data-file-path="' + CSS.escape(path) + '"][data-old-line="' + String(line) + '"]'
        : 'tr.diff-row[data-file-path="' + CSS.escape(path) + '"][data-new-line="' + String(line) + '"]';
    return Array.from(root.querySelectorAll(selector));
  }

  function ensureFileExpanded(el) {
    const detailsEl = el.closest("details.file-block");
    if (detailsEl && !detailsEl.open) {
      detailsEl.open = true;
    }
  }

  function flashTarget(el) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("flash-target");
    setTimeout(() => el.classList.remove("flash-target"), 1600);
  }

  for (const link of document.querySelectorAll("[data-jump-path]")) {
    link.addEventListener("click", (event) => {
      const path = link.getAttribute("data-jump-path");
      const side = link.getAttribute("data-jump-side");
      const lineRaw = link.getAttribute("data-jump-line");
      const groupTarget = link.getAttribute("data-jump-group-target");
      if (!path) return;
      event.preventDefault();
      event.stopPropagation();
      setActiveTab("diff");
      setActiveSidebarFile(path, false);
      if (side && lineRaw) {
        let rows = findLineRows(path, side, Number(lineRaw), groupTarget);
        if (rows.length === 0 && groupTarget) {
          rows = findLineRows(path, side, Number(lineRaw), null);
        }
        if (rows[0]) {
          const parentGroup = rows[0].closest("section.topic-group");
          if (parentGroup) parentGroup.classList.remove("hidden-by-filter");
          ensureFileExpanded(rows[0]);
          flashTarget(rows[0]);
          return;
        }
      }
      const targetGroup = groupTarget
        ? document.querySelector('section.topic-group[data-group-id="' + CSS.escape(groupTarget) + '"]')
        : null;
      const fileEl =
        (targetGroup &&
          targetGroup.querySelector('[data-file-section="' + CSS.escape(path) + '"]')) ||
        document.querySelector('[data-file-section="' + CSS.escape(path) + '"]');
      if (fileEl) {
        const parentGroup = fileEl.closest("section.topic-group");
        if (parentGroup) parentGroup.classList.remove("hidden-by-filter");
        ensureFileExpanded(fileEl);
        fileEl.scrollIntoView({ behavior: "smooth", block: "start" });
        fileEl.classList.add("flash-target");
        setTimeout(() => fileEl.classList.remove("flash-target"), 1600);
      }
    });
  }

  for (const link of document.querySelectorAll("[data-jump-mechanical]")) {
    link.addEventListener("click", (event) => {
      const path = link.getAttribute("data-jump-mechanical");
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
        } else {
          mechDetails.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    });
  }

  for (const node of document.querySelectorAll("[data-jump-group]")) {
    const jumpToGroup = () => {
      const gid = node.getAttribute("data-jump-group");
      if (!gid) return;
      setActiveTab("diff");
      const groupEl = document.querySelector('section.topic-group[data-group-id="' + CSS.escape(gid) + '"]');
      if (groupEl) {
        groupEl.classList.remove("hidden-by-filter");
        groupEl.scrollIntoView({ behavior: "smooth", block: "start" });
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

  // User inline line notes (+)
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

  function renderUserNoteForRow(row, path, side, line, startEditing) {
    const tbody = row.parentElement;
    if (!tbody) return;
    const key = noteKey(path, side, line);
    const existingThread = tbody.querySelector('tr.user-note-row[data-note-key="' + CSS.escape(key) + '"]');
    if (existingThread) existingThread.remove();

    const saved = state.lineNotes[key];
    if (!saved && !startEditing) return;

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
            snippet: row.getAttribute("data-line-text") || "",
            body: text,
          };
        }
        saveState(state);
        renderUserNoteForRow(row, path, side, line, false);
        updateFeedbackButtonCount();
      });

      actions.append(cancelBtn, deleteBtn, saveBtn);
      box.append(textarea, actions);
      cell.appendChild(box);
      noteRow.appendChild(cell);
      row.after(noteRow);
      textarea.focus();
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
        saveState(state);
        renderUserNoteForRow(row, path, side, line, false);
        updateFeedbackButtonCount();
      });

      actions.append(editBtn, delBtn);
      box.append(bodyEl, actions);
      cell.appendChild(box);
      noteRow.appendChild(cell);
      row.after(noteRow);
    }
  }

  for (const btn of document.querySelectorAll(".line-note-trigger")) {
    btn.addEventListener("click", () => {
      const row = btn.closest("tr.diff-row");
      if (!row) return;
      const path = row.getAttribute("data-file-path");
      const newLine = row.getAttribute("data-new-line");
      const oldLine = row.getAttribute("data-old-line");
      if (!path) return;
      const side = newLine ? "new" : "old";
      const line = Number(newLine || oldLine);
      if (!Number.isFinite(line)) return;
      renderUserNoteForRow(row, path, side, line, true);
    });
  }

  for (const key of Object.keys(state.lineNotes)) {
    const parsed = parseNoteKey(key);
    const rows = findLineRows(parsed.path, parsed.side, parsed.line);
    if (rows[0]) {
      renderUserNoteForRow(rows[0], parsed.path, parsed.side, parsed.line, false);
    }
  }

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

    const general = (state.generalNote || "").trim();
    if (general.length > 0) {
      lines.push("### General Note");
      lines.push(general, "");
    }

    if (fixRisks.length === 0 && fixComments.length === 0 && flaggedIntents.length === 0 && noteEntries.length === 0 && general.length === 0) {
      lines.push("No issues or notes flagged. Changes look aligned with stated intent.");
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
    } finally {
      field.remove();
      if (previousFocus && typeof previousFocus.focus === "function") {
        previousFocus.focus({ preventScroll: true });
      }
    }
  }

  let copyTimer = null;
  let lastStatusMsg = "";
  if (copyBtn && previewEl && copyStatusEl) {
    copyBtn.addEventListener("click", async () => {
      const text = previewEl.value;
      if (!text) return;
      let ok = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          await navigator.clipboard.writeText(text);
          ok = true;
        } else {
          ok = legacyCopy(text);
        }
      } catch {
        ok = legacyCopy(text);
      }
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
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore SecurityError under restricted file:// storage
      }
      window.location.reload();
    });
  }

  setActiveTab(state.activeTab);
  applyFilters();
  applyBriefFileFilters();
  syncSidebarReviewed();
  applySidebarSearch();
  updateFeedbackButtonCount();
})();
`;
