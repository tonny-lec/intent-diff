import { createHash } from "node:crypto";

export interface FrontmatterParseResult {
  found: boolean;
  fields: Record<string, string>;
  lists: Record<string, string[]>;
  body: string;
  bodyStartLine: number;
}

export interface H2Section {
  heading: string;
  normalized: string;
  startLine: number;
  endLine: number;
  body: string;
}

export interface MarkdownTableRow {
  cells: string[];
  line: number;
}

export interface MarkdownTable {
  headers: string[];
  rows: MarkdownTableRow[];
}

export interface ExtractedPathRef {
  path: string;
  line: number;
  lineText: string;
}

interface FenceState {
  char: "`" | "~";
  length: number;
}

/** Normalizes CRLF/CR line endings to LF. */
export function normalizeLineEndings(content: string): string {
  return content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/** Computes canonical SHA-256 hex digest after line-ending normalization. */
export function computeCanonicalSha256(content: string): string {
  return createHash("sha256")
    .update(normalizeLineEndings(content), "utf8")
    .digest("hex");
}

function stripInlineYamlComment(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    return trimmed;
  }
  const commentMatch = /\s+#.*$/.exec(trimmed);
  return commentMatch ? trimmed.slice(0, commentMatch.index).trim() : trimmed;
}

function stripMatchingQuotes(value: string): string {
  const trimmed = stripInlineYamlComment(value);
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

function parseInlineBracketList(rawValue: string): string[] | undefined {
  const trimmed = rawValue.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) {
    return undefined;
  }
  const inner = trimmed.slice(1, -1).trim();
  if (inner.length === 0) {
    return [];
  }
  return inner
    .split(",")
    .map((part) => stripMatchingQuotes(part))
    .filter((item) => item.length > 0);
}

/** Parses top-of-file YAML frontmatter supporting scalar values, inline lists, and indented lists. */
export function parseFrontmatter(content: string): FrontmatterParseResult {
  const normalized = normalizeLineEndings(content);
  const lines = normalized.split("\n");

  if (lines[0]?.trim() !== "---") {
    return {
      found: false,
      fields: {},
      lists: {},
      body: normalized,
      bodyStartLine: 1,
    };
  }

  let closingIdx = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i]?.trim() === "---") {
      closingIdx = i;
      break;
    }
  }

  if (closingIdx === -1) {
    return {
      found: false,
      fields: {},
      lists: {},
      body: normalized,
      bodyStartLine: 1,
    };
  }

  const fields: Record<string, string> = {};
  const lists: Record<string, string[]> = {};
  let activeListKey: string | undefined;

  for (let i = 1; i < closingIdx; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }

    const listMatch = /^\s*-\s+(.*)$/.exec(line);
    if (listMatch && activeListKey !== undefined) {
      const item = stripMatchingQuotes(listMatch[1] ?? "");
      if (item.length > 0) {
        const list = lists[activeListKey] ?? [];
        list.push(item);
        lists[activeListKey] = list;
      }
      continue;
    }

    const kvMatch = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!kvMatch) {
      activeListKey = undefined;
      continue;
    }

    const key = kvMatch[1] ?? "";
    const rawVal = (kvMatch[2] ?? "").trim();

    if (rawVal.length === 0) {
      activeListKey = key;
      lists[key] = lists[key] ?? [];
      continue;
    }

    activeListKey = undefined;
    const inlineList = parseInlineBracketList(rawVal);
    if (inlineList !== undefined) {
      lists[key] = inlineList;
      continue;
    }

    fields[key] = stripMatchingQuotes(rawVal);
  }

  const bodyLines = lines.slice(closingIdx + 1);
  return {
    found: true,
    fields,
    lists,
    body: bodyLines.join("\n"),
    bodyStartLine: closingIdx + 2,
  };
}

function updateFenceState(
  trimmedLine: string,
  current: FenceState | undefined,
): { next: FenceState | undefined; toggled: boolean } {
  const match = /^(`{3,}|~{3,})(.*)$/.exec(trimmedLine);
  if (!match) {
    return { next: current, toggled: false };
  }
  const marker = match[1] ?? "";
  const rest = (match[2] ?? "").trim();
  const markerChar = marker[0] === "~" ? "~" : "`";

  if (current === undefined) {
    // CommonMark: backtick info strings cannot contain backticks
    if (markerChar === "`" && rest.includes("`")) {
      return { next: current, toggled: false };
    }
    return {
      next: { char: markerChar, length: marker.length },
      toggled: true,
    };
  }

  if (
    current.char === markerChar &&
    marker.length >= current.length &&
    rest.length === 0
  ) {
    return { next: undefined, toggled: true };
  }

  return { next: current, toggled: false };
}

/** Normalizes section headings by removing leading numbering and lowercasing ASCII. */
export function normalizeHeadingText(heading: string): string {
  return heading
    .trim()
    .replace(/^\d+(?:\.\d+)*\s*[.):、]\s*/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** Parses level-2 Markdown sections (`## Heading`), ignoring fenced code blocks. */
export function parseH2Sections(content: string, baseLine = 1): H2Section[] {
  const normalized = normalizeLineEndings(content);
  const lines = normalized.split("\n");
  const sections: H2Section[] = [];

  let fence: FenceState | undefined;
  let active:
    | {
        heading: string;
        normalized: string;
        startLine: number;
        bodyLines: string[];
      }
    | undefined;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    const fenceUpdate = updateFenceState(trimmed, fence);
    fence = fenceUpdate.next;

    if (fence === undefined && !fenceUpdate.toggled) {
      const h2Match = /^##(?!#)\s+(.+?)\s*$/.exec(trimmed);
      if (h2Match) {
        if (active !== undefined) {
          sections.push({
            heading: active.heading,
            normalized: active.normalized,
            startLine: active.startLine,
            endLine: baseLine + i - 1,
            body: active.bodyLines.join("\n"),
          });
        }
        const headingText = (h2Match[1] ?? "").replace(/\s+#+\s*$/, "").trim();
        active = {
          heading: headingText,
          normalized: normalizeHeadingText(headingText),
          startLine: baseLine + i,
          bodyLines: [],
        };
        continue;
      }
    }

    if (active !== undefined) {
      active.bodyLines.push(line);
    }
  }

  if (active !== undefined) {
    sections.push({
      heading: active.heading,
      normalized: active.normalized,
      startLine: active.startLine,
      endLine: baseLine + lines.length - 1,
      body: active.bodyLines.join("\n"),
    });
  }

  return sections;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith("|")) {
    trimmed = trimmed.slice(0, -1);
  }

  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i] ?? "";
    if (ch === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i += 1;
      continue;
    }
    if (ch === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function isTableDelimiterLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) {
    return false;
  }
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) {
    return false;
  }
  return cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s+/g, "")));
}

/** Parses GFM pipe tables inside a section body, ignoring fenced code blocks. */
export function parseMarkdownTables(
  sectionBody: string,
  sectionStartLine: number,
): MarkdownTable[] {
  const lines = normalizeLineEndings(sectionBody).split("\n");
  const tables: MarkdownTable[] = [];
  let fence: FenceState | undefined;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    const fenceUpdate = updateFenceState(trimmed, fence);
    fence = fenceUpdate.next;
    if (fence !== undefined || fenceUpdate.toggled) {
      i += 1;
      continue;
    }

    const nextLine = lines[i + 1];
    if (
      trimmed.includes("|") &&
      nextLine !== undefined &&
      isTableDelimiterLine(nextLine)
    ) {
      const headers = splitTableRow(trimmed);
      const rows: MarkdownTableRow[] = [];
      let j = i + 2;
      while (j < lines.length) {
        const rowLine = lines[j] ?? "";
        const rowTrimmed = rowLine.trim();
        const innerFence = updateFenceState(rowTrimmed, fence);
        if (innerFence.next !== undefined || innerFence.toggled) {
          break;
        }
        if (rowTrimmed.length === 0 || !rowTrimmed.includes("|")) {
          break;
        }
        rows.push({
          cells: splitTableRow(rowTrimmed),
          line: sectionStartLine + j,
        });
        j += 1;
      }
      tables.push({ headers, rows });
      i = j;
      continue;
    }

    i += 1;
  }

  return tables;
}

/** Returns fenced code block non-empty line counts across a Markdown document. */
export function getFencedCodeBlockSizes(content: string): number[] {
  const lines = normalizeLineEndings(content).split("\n");
  const sizes: number[] = [];
  let fence: FenceState | undefined;
  let nonEmptyCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    const wasInside = fence !== undefined;
    const fenceUpdate = updateFenceState(trimmed, fence);
    fence = fenceUpdate.next;

    if (fenceUpdate.toggled) {
      if (wasInside) {
        sizes.push(nonEmptyCount);
        nonEmptyCount = 0;
      } else {
        nonEmptyCount = 0;
      }
      continue;
    }

    if (wasInside && trimmed.length > 0) {
      nonEmptyCount += 1;
    }
  }

  return sizes;
}

const NEW_FILE_MARKER_RE =
  /(?:[（(]\s*(?:new|planned|create|tbd|新規|新規作成|作成予定)\s*[)）]|\b(?:new file|to be created)\b|新規作成|作成予定)/i;

/** Checks whether a line explicitly indicates a planned/new file rather than an existing file. */
export function hasNewFileMarker(lineText: string): boolean {
  return NEW_FILE_MARKER_RE.test(lineText);
}

function stripFragmentAndQuery(rawTarget: string): string {
  const cleaned = rawTarget.trim().replace(/^<|>$/g, "");
  const withoutTitle = cleaned.split(/\s+/)[0] ?? "";
  const hashIdx = withoutTitle.indexOf("#");
  const withoutHash =
    hashIdx === -1 ? withoutTitle : withoutTitle.slice(0, hashIdx);
  const queryIdx = withoutHash.indexOf("?");
  return queryIdx === -1 ? withoutHash : withoutHash.slice(0, queryIdx);
}

/** Extracts relative Markdown link targets `[label](target)` outside fenced code blocks. */
export function extractRelativeMarkdownLinks(
  content: string,
  baseLine = 1,
): ExtractedPathRef[] {
  const lines = normalizeLineEndings(content).split("\n");
  const refs: ExtractedPathRef[] = [];
  let fence: FenceState | undefined;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    const fenceUpdate = updateFenceState(trimmed, fence);
    fence = fenceUpdate.next;
    if (fence !== undefined || fenceUpdate.toggled) {
      continue;
    }

    const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
    for (const match of line.matchAll(linkRe)) {
      const rawTarget = (match[1] ?? "").trim();
      if (
        rawTarget.length === 0 ||
        rawTarget.startsWith("#") ||
        /^(?:https?:|mailto:|file:|tel:|data:)/i.test(rawTarget)
      ) {
        continue;
      }
      const target = stripFragmentAndQuery(rawTarget);
      if (target.length === 0 || target.startsWith("/")) {
        continue;
      }
      refs.push({
        path: target,
        line: baseLine + i,
        lineText: line,
      });
    }
  }

  return refs;
}

const MIME_PREFIX_RE =
  /^(?:application|text|image|audio|video|multipart|font)\//i;

/** Extracts backticked repo-relative file path candidates outside fenced code blocks. */
export function extractBacktickPaths(
  sectionBody: string,
  sectionStartLine: number,
): ExtractedPathRef[] {
  const lines = normalizeLineEndings(sectionBody).split("\n");
  const refs: ExtractedPathRef[] = [];
  let fence: FenceState | undefined;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    const fenceUpdate = updateFenceState(trimmed, fence);
    fence = fenceUpdate.next;
    if (fence !== undefined || fenceUpdate.toggled) {
      continue;
    }

    const codeRe = /`([^`\n]+)`/g;
    for (const match of line.matchAll(codeRe)) {
      const candidate = (match[1] ?? "").trim();
      if (
        candidate.length < 3 ||
        !candidate.includes("/") ||
        candidate.startsWith("/") ||
        MIME_PREFIX_RE.test(candidate) ||
        (!candidate.startsWith("./") &&
          /^(?:https?:|file:|npm:|node:)/i.test(candidate)) ||
        /[\s*?<>{}()[\]"']/.test(candidate) ||
        candidate.endsWith("/")
      ) {
        continue;
      }
      if (!/^[A-Za-z0-9._@-]+(?:\/[A-Za-z0-9._@-]+)+$/.test(candidate)) {
        continue;
      }
      refs.push({
        path: candidate,
        line: sectionStartLine + i,
        lineText: line,
      });
    }
  }

  return refs;
}
