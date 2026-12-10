import { createHash } from "node:crypto";
import type {
  DiffHunk,
  DiffLine,
  DiffPacket,
  DiffPacketStats,
  FileChangeStatus,
  FileDiff,
} from "./diff-types.js";
import { classifyFile } from "./file-classifier.js";

export interface ParsedHunk {
  readonly header: string;
  readonly oldStart: number;
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
  readonly lines: readonly DiffLine[];
}

export interface ParsedFileDiff {
  readonly path: string;
  readonly oldPath: string | null;
  readonly status: FileChangeStatus;
  readonly isBinary: boolean;
  readonly additions: number;
  readonly deletions: number;
  readonly hunks: readonly ParsedHunk[];
}

export interface BuildDiffPacketInput {
  readonly rawDiff: string;
  readonly repoName: string;
  readonly baseRef: string;
  readonly baseCommit: string;
  readonly mergeBaseCommit: string;
  readonly headRef: string;
  readonly headCommit: string;
  readonly includeWorkingTree: boolean;
  readonly generatedAt?: string;
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

interface MutableFileState {
  aPath: string;
  bPath: string;
  status: FileChangeStatus;
  renameFrom: string | null;
  renameTo: string | null;
  isBinary: boolean;
  additions: number;
  deletions: number;
  hunks: MutableHunkState[];
  inHunkBody: boolean;
}

interface MutableHunkState {
  header: string;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  oldCursor: number;
  newCursor: number;
  lines: DiffLine[];
}

function unquoteGitPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replaceAll('\\"', '"').replaceAll("\\\\", "\\");
  }
  return trimmed;
}

function parseDiffGitHeader(line: string): { aPath: string; bPath: string } {
  const rest = line.slice("diff --git ".length);
  // Standard `a/... b/...` form (supports unquoted paths without ` b/` inside path, plus quoted paths)
  if (rest.startsWith('"')) {
    const firstEnd = rest.indexOf('" ', 1);
    if (firstEnd !== -1) {
      const first = unquoteGitPath(rest.slice(0, firstEnd + 1));
      const second = unquoteGitPath(rest.slice(firstEnd + 2));
      return {
        aPath: first.startsWith("a/") ? first.slice(2) : first,
        bPath: second.startsWith("b/") ? second.slice(2) : second,
      };
    }
  }

  const sep = rest.indexOf(" b/");
  if (sep !== -1 && rest.startsWith("a/")) {
    return {
      aPath: rest.slice(2, sep),
      bPath: rest.slice(sep + 3),
    };
  }

  const parts = rest.split(" ");
  const first = parts[0] ?? "";
  const second = parts[1] ?? first;
  return {
    aPath: first.startsWith("a/") ? first.slice(2) : first,
    bPath: second.startsWith("b/") ? second.slice(2) : second,
  };
}

function stripPrefixPath(raw: string, prefix: "a/" | "b/"): string | null {
  const unquoted = unquoteGitPath(raw);
  if (unquoted === "/dev/null") {
    return null;
  }
  return unquoted.startsWith(prefix) ? unquoted.slice(prefix.length) : unquoted;
}

function finalizeFile(state: MutableFileState): ParsedFileDiff {
  const path =
    state.status === "deleted"
      ? (state.renameFrom ?? state.aPath)
      : (state.renameTo ?? state.bPath);

  const oldPath =
    state.status === "renamed" ? (state.renameFrom ?? state.aPath) : null;

  const hunks: ParsedHunk[] = state.hunks.map((h) => ({
    header: h.header,
    oldStart: h.oldStart,
    oldCount: h.oldCount,
    newStart: h.newStart,
    newCount: h.newCount,
    lines: h.lines,
  }));

  return {
    path,
    oldPath,
    status: state.status,
    isBinary: state.isBinary,
    additions: state.additions,
    deletions: state.deletions,
    hunks,
  };
}

/** Parses unified git diff output into structured per-file hunks and anchored lines. */
export function parseUnifiedDiff(rawDiff: string): readonly ParsedFileDiff[] {
  if (rawDiff.trim().length === 0) {
    return [];
  }

  const rawLines = rawDiff.split(/\r?\n/);
  const files: ParsedFileDiff[] = [];
  let current: MutableFileState | null = null;
  let currentHunk: MutableHunkState | null = null;

  const flushCurrent = (): void => {
    if (current !== null) {
      files.push(finalizeFile(current));
      current = null;
      currentHunk = null;
    }
  };

  for (const line of rawLines) {
    if (line.startsWith("diff --git ")) {
      flushCurrent();
      const { aPath, bPath } = parseDiffGitHeader(line);
      current = {
        aPath,
        bPath,
        status: "modified",
        renameFrom: null,
        renameTo: null,
        isBinary: false,
        additions: 0,
        deletions: 0,
        hunks: [],
        inHunkBody: false,
      };
      continue;
    }

    if (current === null) {
      continue;
    }

    if (!current.inHunkBody) {
      if (line.startsWith("new file mode ")) {
        current.status = "added";
        continue;
      }
      if (line.startsWith("deleted file mode ")) {
        current.status = "deleted";
        continue;
      }
      if (line.startsWith("rename from ")) {
        current.status = "renamed";
        current.renameFrom = unquoteGitPath(line.slice("rename from ".length));
        continue;
      }
      if (line.startsWith("rename to ")) {
        current.status = "renamed";
        current.renameTo = unquoteGitPath(line.slice("rename to ".length));
        continue;
      }
      if (line.startsWith("Binary files ") || line === "GIT binary patch") {
        current.isBinary = true;
        continue;
      }
      if (line.startsWith("--- ")) {
        const parsed = stripPrefixPath(line.slice(4), "a/");
        if (parsed !== null) {
          current.aPath = parsed;
        }
        continue;
      }
      if (line.startsWith("+++ ")) {
        const parsed = stripPrefixPath(line.slice(4), "b/");
        if (parsed !== null) {
          current.bPath = parsed;
        }
        continue;
      }
    }

    const hunkMatch = HUNK_HEADER_RE.exec(line);
    if (hunkMatch !== null) {
      const oldStart = Number.parseInt(hunkMatch[1] ?? "0", 10);
      const oldCount = Number.parseInt(hunkMatch[2] ?? "1", 10);
      const newStart = Number.parseInt(hunkMatch[3] ?? "0", 10);
      const newCount = Number.parseInt(hunkMatch[4] ?? "1", 10);

      current.inHunkBody = true;
      currentHunk = {
        header: line,
        oldStart,
        oldCount,
        newStart,
        newCount,
        oldCursor: oldStart,
        newCursor: newStart,
        lines: [],
      };
      current.hunks.push(currentHunk);
      continue;
    }

    if (currentHunk === null) {
      continue;
    }

    if (line === "\\ No newline at end of file") {
      continue;
    }

    if (line.startsWith("+")) {
      currentHunk.lines.push({
        kind: "add",
        oldLine: null,
        newLine: currentHunk.newCursor,
        content: line.slice(1),
      });
      currentHunk.newCursor += 1;
      current.additions += 1;
      continue;
    }

    if (line.startsWith("-")) {
      currentHunk.lines.push({
        kind: "delete",
        oldLine: currentHunk.oldCursor,
        newLine: null,
        content: line.slice(1),
      });
      currentHunk.oldCursor += 1;
      current.deletions += 1;
      continue;
    }

    if (line.startsWith(" ")) {
      currentHunk.lines.push({
        kind: "context",
        oldLine: currentHunk.oldCursor,
        newLine: currentHunk.newCursor,
        content: line.slice(1),
      });
      currentHunk.oldCursor += 1;
      currentHunk.newCursor += 1;
    }
  }

  flushCurrent();
  return files;
}

/** Builds a deterministic, content-hashed DiffPacket from raw git diff and metadata. */
export function buildDiffPacket(input: BuildDiffPacketInput): DiffPacket {
  const parsedFiles = [...parseUnifiedDiff(input.rawDiff)].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );

  let codeFiles = 0;
  let docFiles = 0;
  let mechanicalFiles = 0;
  let totalAdditions = 0;
  let totalDeletions = 0;

  const files: FileDiff[] = parsedFiles.map((parsed, fileIndex) => {
    const { category, reason } = classifyFile({
      path: parsed.path,
      isBinary: parsed.isBinary,
    });

    switch (category) {
      case "code":
        codeFiles += 1;
        break;
      case "doc":
        docFiles += 1;
        break;
      case "mechanical":
        mechanicalFiles += 1;
        break;
      default: {
        const _exhaustive: never = category;
        throw new Error(`Unhandled file category: ${String(_exhaustive)}`);
      }
    }

    totalAdditions += parsed.additions;
    totalDeletions += parsed.deletions;

    const contentOmitted = category === "mechanical" || parsed.isBinary;
    const hunks: readonly DiffHunk[] = contentOmitted
      ? []
      : parsed.hunks.map((hunk, hunkIndex) => ({
          hunkId: `H${hunkIndex + 1}`,
          header: hunk.header,
          oldStart: hunk.oldStart,
          oldCount: hunk.oldCount,
          newStart: hunk.newStart,
          newCount: hunk.newCount,
          lines: hunk.lines,
        }));

    return {
      fileId: `F${fileIndex + 1}`,
      path: parsed.path,
      oldPath: parsed.oldPath,
      status: parsed.status,
      category,
      categoryReason: reason,
      isBinary: parsed.isBinary,
      additions: parsed.additions,
      deletions: parsed.deletions,
      contentOmitted,
      hunks,
    };
  });

  const stats: DiffPacketStats = {
    totalFiles: files.length,
    codeFiles,
    docFiles,
    mechanicalFiles,
    additions: totalAdditions,
    deletions: totalDeletions,
  };

  const hashPayload = {
    schemaVersion: "1.0" as const,
    repoName: input.repoName,
    baseRef: input.baseRef,
    baseCommit: input.baseCommit,
    mergeBaseCommit: input.mergeBaseCommit,
    headRef: input.headRef,
    headCommit: input.headCommit,
    includeWorkingTree: input.includeWorkingTree,
    stats,
    files,
  };

  const packetHash = createHash("sha256")
    .update(JSON.stringify(hashPayload))
    .digest("hex");

  return {
    ...hashPayload,
    packetHash,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
  };
}
