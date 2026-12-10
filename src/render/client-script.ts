export const CLIENT_SCRIPT = `
(() => {
  const dataEl = document.getElementById("intent-diff-data");
  if (!dataEl || !dataEl.textContent) return;

  const payload = JSON.parse(dataEl.textContent);
  const STORAGE_KEY = "intent-diff:v1:" + payload.packetHash;
  const THEME_KEY = "intent-diff:color-scheme";

  let memoryState = null;

  function defaultState() {
    return {
      reviewedGroups: {},
      collapsedFiles: {},
      intentDecisions: {},
      intentNotes: {},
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
        reviewedGroups: parsed.reviewedGroups || {},
        collapsedFiles: parsed.collapsedFiles || {},
        intentDecisions: parsed.intentDecisions || {},
        intentNotes: parsed.intentNotes || {},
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

  // Color scheme toggle (follows Modern Web Guidance two-state override pattern)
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
    const current = getRenderedScheme();
    themeBtn.textContent = current === "dark" ? "Theme: Dark" : "Theme: Light";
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

  // Group review progress
  const groupCheckboxes = Array.from(document.querySelectorAll("[data-group-toggle]"));
  const progressEl = document.getElementById("review-progress");

  function updateProgress() {
    if (!progressEl) return;
    const total = groupCheckboxes.length;
    const done = groupCheckboxes.filter((cb) => cb.checked).length;
    progressEl.textContent = String(done) + " / " + String(total) + " groups reviewed";
  }

  for (const cb of groupCheckboxes) {
    const gid = cb.getAttribute("data-group-toggle");
    if (!gid) continue;
    cb.checked = Boolean(state.reviewedGroups[gid]);
    cb.addEventListener("change", () => {
      state.reviewedGroups[gid] = cb.checked;
      saveState(state);
      updateProgress();
    });
  }
  updateProgress();

  // Intent decisions and notes
  for (const btn of document.querySelectorAll(".decision-btn")) {
    const intentId = btn.getAttribute("data-intent-id");
    const decision = btn.getAttribute("data-decision");
    if (!intentId || !decision) continue;
    btn.setAttribute("aria-pressed", state.intentDecisions[intentId] === decision ? "true" : "false");
    btn.addEventListener("click", () => {
      const current = state.intentDecisions[intentId];
      if (current === decision) {
        delete state.intentDecisions[intentId];
      } else {
        state.intentDecisions[intentId] = decision;
      }
      saveState(state);
      for (const sibling of document.querySelectorAll('.decision-btn[data-intent-id="' + CSS.escape(intentId) + '"]')) {
        const sibDecision = sibling.getAttribute("data-decision");
        sibling.setAttribute("aria-pressed", state.intentDecisions[intentId] === sibDecision ? "true" : "false");
      }
    });
  }

  for (const input of document.querySelectorAll("[data-intent-note]")) {
    const intentId = input.getAttribute("data-intent-note");
    if (!intentId) continue;
    input.value = state.intentNotes[intentId] || "";
    input.addEventListener("input", () => {
      const val = input.value.trim();
      if (val) {
        state.intentNotes[intentId] = input.value;
      } else {
        delete state.intentNotes[intentId];
      }
      saveState(state);
    });
  }

  // User line notes (strict DOM construction, never innerHTML)
  function findLineRows(path, side, line) {
    const selector =
      side === "old"
        ? 'tr.diff-row[data-file-path="' + CSS.escape(path) + '"][data-old-line="' + String(line) + '"]'
        : 'tr.diff-row[data-file-path="' + CSS.escape(path) + '"][data-new-line="' + String(line) + '"]';
    return Array.from(document.querySelectorAll(selector));
  }

  function renderUserNoteForRow(row, path, side, line, startEditing) {
    const tbody = row.parentElement;
    if (!tbody) return;
    const key = noteKey(path, side, line);
    const existingThread = tbody.querySelector('tr.user-note-row[data-note-key="' + CSS.escape(key) + '"]');
    if (existingThread) {
      existingThread.remove();
    }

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
    const badge = document.createElement("span");
    badge.className = "badge badge-intent-check";
    badge.textContent = "Your Note (" + side + ":" + String(line) + ")";
    header.appendChild(badge);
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
      });

      actions.append(editBtn, delBtn);
      box.append(bodyEl, actions);
      cell.appendChild(box);
      noteRow.appendChild(cell);
      row.after(noteRow);
    }
  }

  // Attach click handlers on line '+' buttons and restore saved line notes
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

  // Collapsible file sections
  const fileDetailsList = Array.from(document.querySelectorAll("details.file-block[data-file-collapse-key]"));
  const toggleAllFilesBtn = document.getElementById("toggle-all-files-btn");

  function syncToggleAllButton() {
    if (!toggleAllFilesBtn) return;
    const anyOpen = fileDetailsList.some((d) => d.open);
    toggleAllFilesBtn.textContent = anyOpen ? "Collapse All Files" : "Expand All Files";
  }

  for (const detailsEl of fileDetailsList) {
    const collapseKey = detailsEl.getAttribute("data-file-collapse-key");
    if (!collapseKey) continue;
    detailsEl.open = !Boolean(state.collapsedFiles[collapseKey]);
    detailsEl.addEventListener("toggle", () => {
      const shouldBeCollapsed = !detailsEl.open;
      if (Boolean(state.collapsedFiles[collapseKey]) !== shouldBeCollapsed) {
        if (shouldBeCollapsed) {
          state.collapsedFiles[collapseKey] = true;
        } else {
          delete state.collapsedFiles[collapseKey];
        }
        saveState(state);
      }
      syncToggleAllButton();
    });
  }
  syncToggleAllButton();

  if (toggleAllFilesBtn) {
    toggleAllFilesBtn.addEventListener("click", () => {
      const anyOpen = fileDetailsList.some((d) => d.open);
      const nextOpen = !anyOpen;
      for (const detailsEl of fileDetailsList) {
        const collapseKey = detailsEl.getAttribute("data-file-collapse-key");
        detailsEl.open = nextOpen;
        if (collapseKey) {
          if (nextOpen) {
            delete state.collapsedFiles[collapseKey];
          } else {
            state.collapsedFiles[collapseKey] = true;
          }
        }
      }
      saveState(state);
      syncToggleAllButton();
    });
  }

  // Evidence jump links
  function ensureFileExpanded(el) {
    const detailsEl = el.closest("details.file-block");
    if (detailsEl && !detailsEl.open) {
      detailsEl.open = true;
    }
  }

  function flashRow(row) {
    ensureFileExpanded(row);
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    row.classList.add("flash-target");
    setTimeout(() => row.classList.remove("flash-target"), 1600);
  }

  for (const link of document.querySelectorAll("[data-jump-path]")) {
    link.addEventListener("click", (event) => {
      const path = link.getAttribute("data-jump-path");
      const side = link.getAttribute("data-jump-side");
      const lineRaw = link.getAttribute("data-jump-line");
      if (!path) return;
      if (side && lineRaw) {
        const rows = findLineRows(path, side, Number(lineRaw));
        if (rows[0]) {
          event.preventDefault();
          flashRow(rows[0]);
          return;
        }
      }
      const fileEl = document.querySelector('[data-file-section="' + CSS.escape(path) + '"]');
      if (fileEl) {
        event.preventDefault();
        ensureFileExpanded(fileEl);
        fileEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }

  // Feedback dialog & Markdown builder
  const dialog = document.getElementById("feedback-dialog");
  const openFeedbackBtn = document.getElementById("open-feedback-btn");
  const closeFeedbackBtn = document.getElementById("close-feedback-btn");
  const generalNoteEl = document.getElementById("general-note");
  const previewEl = document.getElementById("feedback-markdown");
  const copyBtn = document.getElementById("copy-feedback-btn");
  const copyStatusEl = document.getElementById("copy-status");
  const resetStateBtn = document.getElementById("reset-state-btn");

  function buildFeedbackMarkdown() {
    const lines = [
      "## Review Feedback: " + payload.repoName + " (" + payload.baseRef + " <- " + payload.headRef + ")",
      "Packet Hash: \`" + payload.packetHash + "\`",
      "",
    ];

    const flaggedIntents = [];
    for (const intent of payload.intents) {
      const decision = state.intentDecisions[intent.id];
      const note = (state.intentNotes[intent.id] || "").trim();
      if (decision === "needs-fix" || note.length > 0 || intent.status === "drift" || intent.status === "unverified") {
        const tag = decision ? decision.toUpperCase() : intent.status.toUpperCase();
        flaggedIntents.push("- [" + intent.id + "] (" + tag + ") " + intent.statement + (note ? " — Note: " + note : ""));
      }
    }

    if (flaggedIntents.length > 0) {
      lines.push("### Intent Checks");
      lines.push(...flaggedIntents);
      lines.push("");
    }

    const noteEntries = Object.values(state.lineNotes).sort((a, b) => {
      const pathCmp = a.path.localeCompare(b.path);
      return pathCmp !== 0 ? pathCmp : a.line - b.line;
    });

    if (noteEntries.length > 0) {
      lines.push("### Line Notes");
      for (const entry of noteEntries) {
        const snippet = entry.snippet ? " (\`" + entry.snippet.trim().slice(0, 80) + "\`)" : "";
        lines.push("- \`" + entry.path + ":" + entry.side + ":" + String(entry.line) + "\`" + snippet + ": " + entry.body);
      }
      lines.push("");
    }

    const general = (state.generalNote || "").trim();
    if (general.length > 0) {
      lines.push("### General Note");
      lines.push(general);
      lines.push("");
    }

    if (flaggedIntents.length === 0 && noteEntries.length === 0 && general.length === 0) {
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

  // Light-dismiss fallback for browsers without closedby attribute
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
      saveState(state);
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
      window.location.reload();
    });
  }
})();
`;
