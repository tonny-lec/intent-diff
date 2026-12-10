import type { BriefGroup } from "../domain/brief-schema.js";
import type {
  DiffPacket,
  FileChangeStatus,
  FileDiff,
} from "../domain/diff-types.js";
import { isNonMechanicalFile } from "../domain/file-helpers.js";
import type { ReviewDocument } from "../domain/review-schema.js";
import { escapeHtml } from "./html-escape.js";

export const BRIEF_FILES_COMPACT_THRESHOLD = 50;
export const BRIEF_FILES_PAGE_SIZE = 100;

export const FILE_STATUS_ORDER: readonly FileChangeStatus[] = [
  "added",
  "modified",
  "deleted",
  "renamed",
];

const STATUS_LETTER: Readonly<Record<FileChangeStatus, string>> = {
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
};

export interface FileTreeDirNode {
  readonly kind: "dir";
  readonly name: string;
  readonly fullPath: string;
  readonly dirs: readonly FileTreeDirNode[];
  readonly files: readonly FileDiff[];
}

interface FileMetadataIndex {
  readonly fileByPath: ReadonlyMap<string, FileDiff>;
  readonly groupsByPath: ReadonlyMap<string, readonly BriefGroup[]>;
  readonly notesByPath: ReadonlyMap<string, readonly string[]>;
  readonly findingPaths: ReadonlySet<string>;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function splitPathParts(filePath: string): { dir: string; base: string } {
  const idx = filePath.lastIndexOf("/");
  if (idx === -1) {
    return { dir: "", base: filePath };
  }
  return {
    dir: filePath.slice(0, idx + 1),
    base: filePath.slice(idx + 1),
  };
}

function renderSplitFilePath(file: FileDiff): string {
  const { dir, base } = splitPathParts(file.path);
  const renamePrefix =
    file.oldPath !== null
      ? `<span class="rename-arrow">${escapeHtml(file.oldPath)} &rarr; </span>`
      : "";
  const dirPart =
    dir.length > 0
      ? `<span class="changed-file-dir">${escapeHtml(dir)}</span>`
      : "";
  return `${renamePrefix}${dirPart}<span class="changed-file-name">${escapeHtml(base)}</span>`;
}

/** Counts changed files by git change status. */
export function countFileStatuses(
  files: readonly FileDiff[],
): Record<FileChangeStatus, number> {
  const counts: Record<FileChangeStatus, number> = {
    added: 0,
    modified: 0,
    deleted: 0,
    renamed: 0,
  };
  for (const file of files) {
    counts[file.status] += 1;
  }
  return counts;
}

/** Renders a GitHub-style single-letter status badge (A/M/D/R). */
export function renderStatusBadge(status: FileChangeStatus): string {
  const letter = STATUS_LETTER[status];
  return `<span class="status-badge status-${status}" title="${status}" aria-label="${status}">${letter}</span>`;
}

/** Renders a compact inline status breakdown for the Overview metadata line. */
export function renderStatusBreakdownLine(files: readonly FileDiff[]): string {
  if (files.length === 0) {
    return "";
  }
  const counts = countFileStatuses(files);
  const parts: string[] = [];
  for (const status of FILE_STATUS_ORDER) {
    const count = counts[status];
    if (count > 0) {
      parts.push(
        `<span class="status-count status-count-${status}">${count} ${status}</span>`,
      );
    }
  }
  return parts.join(" · ");
}

/** Computes GitHub-style 5-block diffstat counts for additions, deletions, and neutral blocks. */
export function computeDiffstatBlocks(
  additions: number,
  deletions: number,
  totalBlocks = 5,
): { addBlocks: number; delBlocks: number; neutralBlocks: number } {
  const safeAdd = Math.max(0, additions);
  const safeDel = Math.max(0, deletions);
  const total = safeAdd + safeDel;

  if (total === 0) {
    return { addBlocks: 0, delBlocks: 0, neutralBlocks: totalBlocks };
  }
  if (total <= totalBlocks) {
    return {
      addBlocks: safeAdd,
      delBlocks: safeDel,
      neutralBlocks: totalBlocks - total,
    };
  }
  if (safeAdd > 0 && safeDel > 0) {
    const addBlocks = Math.max(
      1,
      Math.min(totalBlocks - 1, Math.round((safeAdd / total) * totalBlocks)),
    );
    return {
      addBlocks,
      delBlocks: totalBlocks - addBlocks,
      neutralBlocks: 0,
    };
  }
  if (safeAdd > 0) {
    return { addBlocks: totalBlocks, delBlocks: 0, neutralBlocks: 0 };
  }
  return { addBlocks: 0, delBlocks: totalBlocks, neutralBlocks: 0 };
}

/** Renders a 5-block GitHub-style diffstat bar. */
export function renderDiffstatBar(
  additions: number,
  deletions: number,
): string {
  const { addBlocks, delBlocks, neutralBlocks } = computeDiffstatBlocks(
    additions,
    deletions,
  );
  const blocks: string[] = [];
  for (let i = 0; i < addBlocks; i += 1) {
    blocks.push(`<span class="diffstat-block diffstat-add"></span>`);
  }
  for (let i = 0; i < delBlocks; i += 1) {
    blocks.push(`<span class="diffstat-block diffstat-del"></span>`);
  }
  for (let i = 0; i < neutralBlocks; i += 1) {
    blocks.push(`<span class="diffstat-block diffstat-neutral"></span>`);
  }
  return `<span class="diffstat-bar" aria-hidden="true">${blocks.join("")}</span>`;
}

/** Renders line change counters alongside the 5-block diffstat bar (or binary indicator). */
export function renderFileStats(file: FileDiff): string {
  if (file.isBinary && file.additions === 0 && file.deletions === 0) {
    return `<span class="file-stat-wrap"><span class="muted">binary</span>${renderDiffstatBar(0, 0)}</span>`;
  }
  return `<span class="file-stat-wrap"><span class="stat-add">+${file.additions}</span><span class="stat-del">-${file.deletions}</span>${renderDiffstatBar(file.additions, file.deletions)}</span>`;
}

interface MutableTreeDir {
  readonly name: string;
  readonly fullPath: string;
  readonly dirs: Map<string, MutableTreeDir>;
  readonly files: FileDiff[];
}

function finalizeTreeDir(
  node: MutableTreeDir,
  isRoot: boolean,
): FileTreeDirNode {
  const sortedDirs = [...node.dirs.values()]
    .map((child) => finalizeTreeDir(child, false))
    .sort((a, b) => compareStrings(a.name, b.name));

  const sortedFiles = [...node.files].sort((a, b) => {
    const baseCmp = compareStrings(
      splitPathParts(a.path).base,
      splitPathParts(b.path).base,
    );
    return baseCmp !== 0 ? baseCmp : compareStrings(a.path, b.path);
  });

  if (!isRoot && sortedDirs.length === 1 && sortedFiles.length === 0) {
    const onlyChild = sortedDirs[0];
    if (onlyChild !== undefined) {
      return {
        kind: "dir",
        name: `${node.name}/${onlyChild.name}`,
        fullPath: onlyChild.fullPath,
        dirs: onlyChild.dirs,
        files: onlyChild.files,
      };
    }
  }

  return {
    kind: "dir",
    name: node.name,
    fullPath: node.fullPath,
    dirs: sortedDirs,
    files: sortedFiles,
  };
}

/** Builds a directory tree with GitHub-style single-child folder compression. */
export function buildCompressedFileTree(
  files: readonly FileDiff[],
): FileTreeDirNode {
  const root: MutableTreeDir = {
    name: "",
    fullPath: "",
    dirs: new Map(),
    files: [],
  };

  for (const file of files) {
    const segments = file.path.split("/").filter((s) => s.length > 0);
    if (segments.length <= 1) {
      root.files.push(file);
      continue;
    }

    let cursor = root;
    for (let i = 0; i < segments.length - 1; i += 1) {
      const seg = segments[i];
      if (seg === undefined) {
        continue;
      }
      let next = cursor.dirs.get(seg);
      if (next === undefined) {
        next = {
          name: seg,
          fullPath:
            cursor.fullPath.length > 0 ? `${cursor.fullPath}/${seg}` : seg,
          dirs: new Map(),
          files: [],
        };
        cursor.dirs.set(seg, next);
      }
      cursor = next;
    }
    cursor.files.push(file);
  }

  return finalizeTreeDir(root, true);
}

function buildFileMetadataIndex(
  packet: DiffPacket,
  sortedGroups: readonly BriefGroup[],
  review: ReviewDocument | undefined,
): FileMetadataIndex {
  const fileByPath = new Map<string, FileDiff>();
  for (const file of packet.files) {
    fileByPath.set(file.path, file);
  }

  const groupsByPath = new Map<string, BriefGroup[]>();
  const notesByPath = new Map<string, string[]>();

  for (const group of sortedGroups) {
    const seenInGroup = new Set<string>();
    for (const ref of group.files) {
      if (!seenInGroup.has(ref.path)) {
        seenInGroup.add(ref.path);
        const list = groupsByPath.get(ref.path);
        if (list === undefined) {
          groupsByPath.set(ref.path, [group]);
        } else {
          list.push(group);
        }
      }
      const trimmedNote = ref.note?.trim();
      if (trimmedNote !== undefined && trimmedNote.length > 0) {
        const notes = notesByPath.get(ref.path);
        if (notes === undefined) {
          notesByPath.set(ref.path, [trimmedNote]);
        } else if (!notes.includes(trimmedNote)) {
          notes.push(trimmedNote);
        }
      }
    }
  }

  const findingPaths = new Set<string>();
  if (review !== undefined) {
    for (const comment of review.comments) {
      findingPaths.add(comment.path);
    }
    for (const risk of review.risks) {
      for (const anchor of risk.evidence) {
        findingPaths.add(anchor.path);
      }
    }
  }

  return { fileByPath, groupsByPath, notesByPath, findingPaths };
}

function renderGroupChips(groups: readonly BriefGroup[] | undefined): string {
  if (groups === undefined || groups.length === 0) {
    return "";
  }
  return groups
    .map(
      (g) =>
        `<span class="group-chip" title="${escapeHtml(`#${g.order} ${g.title}`)}">#${g.order}</span>`,
    )
    .join("");
}

function renderChangedFileRow(
  file: FileDiff,
  options: {
    readonly groups?: readonly BriefGroup[] | undefined;
    readonly notes?: readonly string[] | undefined;
    readonly hasFinding: boolean;
    readonly jumpGroupId?: string | undefined;
    readonly isMechanical?: boolean | undefined;
  },
): string {
  const jumpAttr = options.isMechanical
    ? `data-jump-mechanical="${escapeHtml(file.path)}"`
    : `data-jump-path="${escapeHtml(file.path)}"${
        options.jumpGroupId !== undefined
          ? ` data-jump-group-target="${escapeHtml(options.jumpGroupId)}"`
          : ""
      }`;

  const rowClass = options.isMechanical
    ? "changed-file-row changed-file-row-mechanical"
    : "changed-file-row";
  const reasonTag = options.isMechanical
    ? `<span class="muted">(${escapeHtml(file.categoryReason)})</span>`
    : "";
  const findingDot = options.hasFinding
    ? `<span class="tree-finding-dot" title="Has review finding" aria-label="Has review finding"></span>`
    : "";
  const groupChips = renderGroupChips(options.groups);
  const noteHtml =
    options.notes !== undefined && options.notes.length > 0
      ? `<div class="changed-file-note">${escapeHtml(options.notes.join(" / "))}</div>`
      : "";

  return `<div class="${rowClass}" data-file-status="${file.status}">
  <button type="button" class="changed-file-link" ${jumpAttr}>
    <span class="changed-file-main">
      ${renderStatusBadge(file.status)}
      <span class="changed-file-path">${renderSplitFilePath(file)}</span>
      ${reasonTag}
      ${groupChips}
      ${findingDot}
    </span>
    ${renderFileStats(file)}
  </button>
  ${noteHtml}
</div>`;
}

/** Renders the Brief tab Changed Files overview section with status filters, Path/Groups view, and mechanical disclosure. */
export function renderChangedFilesSection(
  packet: DiffPacket,
  sortedGroups: readonly BriefGroup[],
  review?: ReviewDocument,
): string {
  if (packet.files.length === 0) {
    return "";
  }

  const index = buildFileMetadataIndex(packet, sortedGroups, review);
  const counts = countFileStatuses(packet.files);
  const isLazy = packet.files.length > BRIEF_FILES_COMPACT_THRESHOLD;
  const nonMechanicalFiles = packet.files
    .filter(isNonMechanicalFile)
    .sort((a, b) => compareStrings(a.path, b.path));
  const mechanicalFiles = packet.files
    .filter((f) => !isNonMechanicalFile(f))
    .sort((a, b) => compareStrings(a.path, b.path));

  const filterChips = [
    `<button type="button" class="status-chip" data-status-filter="all" aria-pressed="true">All <span class="status-chip-count">${packet.files.length}</span></button>`,
    ...FILE_STATUS_ORDER.filter((status) => counts[status] > 0).map(
      (status) =>
        `<button type="button" class="status-chip" data-status-filter="${status}" aria-pressed="false">${renderStatusBadge(status)} <span>${status}</span> <span class="status-chip-count">${counts[status]}</span></button>`,
    ),
  ].join("\n    ");

  const initialPathFiles = isLazy
    ? nonMechanicalFiles.slice(0, BRIEF_FILES_PAGE_SIZE)
    : nonMechanicalFiles;

  const pathRowsHtml =
    initialPathFiles.length > 0
      ? `<div class="changed-files-list">
    ${initialPathFiles
      .map((file) =>
        renderChangedFileRow(file, {
          groups: index.groupsByPath.get(file.path),
          notes: index.notesByPath.get(file.path),
          hasFinding: index.findingPaths.has(file.path),
        }),
      )
      .join("\n    ")}
  </div>${isLazy ? `\n  <div class="files-load-more" data-brief-more="path"></div>` : ""}`
      : `<div class="muted">No non-mechanical files changed.</div>`;

  const groupsHtml = isLazy
    ? ""
    : sortedGroups.length > 0
      ? sortedGroups
          .map((group) => {
            const seenPaths = new Set<string>();
            const groupFiles: Array<{ file: FileDiff; notes: string[] }> = [];
            const notesByFile = new Map<string, string[]>();

            for (const ref of group.files) {
              const trimmedNote = ref.note?.trim();
              if (trimmedNote !== undefined && trimmedNote.length > 0) {
                const list = notesByFile.get(ref.path) ?? [];
                if (!list.includes(trimmedNote)) {
                  list.push(trimmedNote);
                }
                notesByFile.set(ref.path, list);
              }
              if (!seenPaths.has(ref.path)) {
                seenPaths.add(ref.path);
                const file = index.fileByPath.get(ref.path);
                if (file !== undefined) {
                  groupFiles.push({ file, notes: [] });
                }
              }
            }

            let additions = 0;
            let deletions = 0;
            const rowsHtml = groupFiles
              .map(({ file }) => {
                additions += file.additions;
                deletions += file.deletions;
                return renderChangedFileRow(file, {
                  notes: notesByFile.get(file.path),
                  hasFinding: index.findingPaths.has(file.path),
                  jumpGroupId: group.id,
                });
              })
              .join("\n      ");

            return `<div class="changed-file-group" data-changed-group-id="${escapeHtml(group.id)}">
    <div class="changed-file-group-head">
      <span><span class="group-num">#${group.order}</span> <strong>${escapeHtml(group.title)}</strong> <span class="muted">(${groupFiles.length} file${groupFiles.length === 1 ? "" : "s"})</span></span>
      <span class="file-stat-wrap"><span class="stat-add">+${additions}</span><span class="stat-del">-${deletions}</span></span>
    </div>
    <div class="changed-files-list">
      ${rowsHtml}
    </div>
  </div>`;
          })
          .join("\n  ")
      : `<div class="muted">No topic groups defined.</div>`;

  const mechanicalDisclosure =
    mechanicalFiles.length > 0
      ? `<details class="brief-mechanical-details" data-brief-mechanical="true">
    <summary>Mechanical / Low-Risk (${mechanicalFiles.length} file(s))</summary>
    <div class="changed-files-list">
      ${mechanicalFiles
        .map((file) =>
          renderChangedFileRow(file, {
            hasFinding: index.findingPaths.has(file.path),
            isMechanical: true,
          }),
        )
        .join("\n      ")}
    </div>
  </details>`
      : "";

  const lazySectionAttr = isLazy ? ` data-brief-files-lazy="true"` : "";
  const panelScrollClass = isLazy ? " is-scrollable-files" : "";
  const groupsLazyAttr = isLazy ? ` data-lazy-mount="brief-groups"` : "";

  return `<section id="sec-files" class="doc-section"${lazySectionAttr}>
  <div class="section-title-bar">
    <div class="section-title-left">
      <h2 class="doc-h2">Changed Files</h2>
      <span class="doc-hint">${packet.files.length} file(s) · クリックで Code Diff へ移動</span>
    </div>
    <div class="files-view-toggle" role="group" aria-label="Changed files ordering">
      <button type="button" class="btn btn-sm" data-files-view="path" aria-pressed="true">Path</button>
      <button type="button" class="btn btn-sm" data-files-view="groups" aria-pressed="false">Groups</button>
    </div>
  </div>
  <div class="status-filter-bar" role="group" aria-label="Filter changed files by status">
    ${filterChips}
  </div>
  <div class="changed-files-panel${panelScrollClass}" data-files-view-panel="path">
    ${pathRowsHtml}
  </div>
  <div class="changed-files-panel hidden-by-filter${panelScrollClass}" data-files-view-panel="groups"${groupsLazyAttr}>
    ${groupsHtml}
  </div>
  <div id="brief-files-empty" class="muted hidden-by-filter">No files match the selected status filter.</div>
  ${mechanicalDisclosure}
</section>`;
}

function renderSidebarFileButton(
  file: FileDiff,
  options: {
    readonly groupIds: readonly string[];
    readonly hasFinding: boolean;
    readonly jumpGroupId?: string | undefined;
    readonly isMechanical?: boolean | undefined;
  },
): string {
  const { base } = splitPathParts(file.path);
  const searchKey = (
    file.oldPath !== null ? `${file.oldPath} ${file.path}` : file.path
  ).toLowerCase();
  const tooltipBase =
    file.oldPath !== null ? `${file.oldPath} -> ${file.path}` : file.path;
  const tooltip = `${tooltipBase} (${file.status}, +${file.additions} -${file.deletions})`;
  const jumpAttr = options.isMechanical
    ? `data-jump-mechanical="${escapeHtml(file.path)}"`
    : `data-jump-path="${escapeHtml(file.path)}"${
        options.jumpGroupId !== undefined
          ? ` data-jump-group-target="${escapeHtml(options.jumpGroupId)}"`
          : ""
      }`;
  const groupsAttr =
    options.groupIds.length > 0
      ? ` data-file-groups="${escapeHtml(options.groupIds.join(","))}"`
      : "";
  const findingDot = options.hasFinding
    ? `<span class="tree-finding-dot" title="Has review finding" aria-label="Has review finding"></span>`
    : "";
  const statText =
    file.isBinary && file.additions === 0 && file.deletions === 0
      ? `<span class="tree-file-stats muted">bin</span>`
      : `<span class="tree-file-stats"><span class="stat-add">+${file.additions}</span><span class="stat-del">-${file.deletions}</span></span>`;

  return `<button type="button" class="tree-file-btn" ${jumpAttr} data-file-path-lower="${escapeHtml(searchKey)}"${groupsAttr} title="${escapeHtml(tooltip)}">
  <span class="tree-file-main">
    ${renderStatusBadge(file.status)}
    <span class="tree-file-name">${escapeHtml(base)}</span>
    ${findingDot}
  </span>
  <span class="tree-file-right">
    ${statText}
    <span class="tree-reviewed-mark" aria-hidden="true">&#10003;</span>
  </span>
</button>`;
}

function renderTreeDirChildren(
  node: FileTreeDirNode,
  index: FileMetadataIndex,
): string {
  const dirsHtml = node.dirs
    .map(
      (dir) => `<details class="tree-dir" open>
  <summary class="tree-dir-summary">
    <span class="tree-caret" aria-hidden="true"></span>
    <span class="tree-dir-name">${escapeHtml(dir.name)}</span>
  </summary>
  <div class="tree-children">
    ${renderTreeDirChildren(dir, index)}
  </div>
</details>`,
    )
    .join("\n");

  const filesHtml = node.files
    .map((file) => {
      const groupIds = (index.groupsByPath.get(file.path) ?? []).map(
        (g) => g.id,
      );
      return renderSidebarFileButton(file, {
        groupIds,
        hasFinding: index.findingPaths.has(file.path),
      });
    })
    .join("\n");

  if (dirsHtml.length > 0 && filesHtml.length > 0) {
    return `${dirsHtml}\n${filesHtml}`;
  }
  return dirsHtml || filesHtml;
}

/** Renders the Code Diff tab left sidebar with collapsible compressed file tree, search, and Tree/Groups switcher. */
export function renderDiffFileSidebar(
  packet: DiffPacket,
  sortedGroups: readonly BriefGroup[],
  review?: ReviewDocument,
): string {
  const index = buildFileMetadataIndex(packet, sortedGroups, review);
  const counts = countFileStatuses(packet.files);
  const nonMechanicalFiles = packet.files.filter(isNonMechanicalFile);
  const mechanicalFiles = packet.files
    .filter((f) => !isNonMechanicalFile(f))
    .sort((a, b) => compareStrings(a.path, b.path));

  const miniCounts = FILE_STATUS_ORDER.filter((s) => counts[s] > 0)
    .map(
      (s) =>
        `<span class="status-count status-count-${s}">${STATUS_LETTER[s]}:${counts[s]}</span>`,
    )
    .join(" ");

  const treeRoot = buildCompressedFileTree(nonMechanicalFiles);
  const treeContent = renderTreeDirChildren(treeRoot, index);

  const mechanicalDirHtml =
    mechanicalFiles.length > 0
      ? `<details class="tree-dir tree-mechanical-dir">
  <summary class="tree-dir-summary">
    <span class="tree-caret" aria-hidden="true"></span>
    <span class="tree-dir-name">Mechanical (${mechanicalFiles.length})</span>
  </summary>
  <div class="tree-children">
    ${mechanicalFiles
      .map((file) =>
        renderSidebarFileButton(file, {
          groupIds: [],
          hasFinding: index.findingPaths.has(file.path),
          isMechanical: true,
        }),
      )
      .join("\n    ")}
  </div>
</details>`
      : "";

  const isLazySidebar = packet.files.length > BRIEF_FILES_COMPACT_THRESHOLD;

  const groupsPanelHtml = isLazySidebar
    ? ""
    : sortedGroups
        .map((group) => {
          const seenPaths = new Set<string>();
          const buttons: string[] = [];
          for (const ref of group.files) {
            if (seenPaths.has(ref.path)) {
              continue;
            }
            seenPaths.add(ref.path);
            const file = index.fileByPath.get(ref.path);
            if (file === undefined) {
              continue;
            }
            buttons.push(
              renderSidebarFileButton(file, {
                groupIds: [group.id],
                hasFinding: index.findingPaths.has(file.path),
                jumpGroupId: group.id,
              }),
            );
          }

          return `<details class="tree-dir" data-sidebar-group="${escapeHtml(group.id)}" open>
  <summary class="tree-dir-summary">
    <span class="tree-caret" aria-hidden="true"></span>
    <span class="tree-dir-name">#${group.order} ${escapeHtml(group.title)}</span>
    <span class="tree-reviewed-mark" aria-hidden="true">&#10003;</span>
  </summary>
  <div class="tree-children">
    ${buttons.join("\n    ")}
  </div>
</details>`;
        })
        .join("\n");

  const groupsPanelBody = isLazySidebar
    ? ""
    : `${groupsPanelHtml.length > 0 ? groupsPanelHtml : `<div class="muted" style="padding:4px 6px;">No topic groups.</div>`}\n      ${mechanicalDirHtml}`;

  return `<aside id="diff-file-sidebar" class="diff-sidebar" aria-label="Changed files navigation">
  <div class="sidebar-head">
    <div class="sidebar-title-row">
      <strong class="sidebar-title">Files (${packet.files.length})</strong>
      <div class="sidebar-mini-counts">${miniCounts}</div>
    </div>
    <input id="sidebar-file-search" type="search" class="sidebar-search-input" placeholder="Filter files..." aria-label="Filter changed files">
    <div class="sidebar-view-toggle" role="group" aria-label="Sidebar view">
      <button type="button" class="btn btn-sm" data-sidebar-view="tree" aria-pressed="true">Tree</button>
      <button type="button" class="btn btn-sm" data-sidebar-view="groups" aria-pressed="false">Groups</button>
    </div>
  </div>
  <div class="sidebar-body">
    <div data-sidebar-panel="tree">
      ${treeContent}
      ${mechanicalDirHtml}
    </div>
    <div data-sidebar-panel="groups" class="hidden-by-filter"${isLazySidebar ? ` data-lazy-mount="sidebar-groups"` : ""}>
      ${groupsPanelBody}
    </div>
    <div id="sidebar-empty-msg" class="sidebar-empty hidden-by-filter">No matching files.</div>
  </div>
</aside>`;
}
