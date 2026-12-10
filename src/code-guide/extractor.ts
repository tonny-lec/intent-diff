import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, dirname, extname, relative, resolve } from "node:path";
import type {
  CodeGuideArchetype,
  CodeGuidePacket,
  FocusRange,
  StaticImportHint,
  StaticSymbolHint,
} from "./packet-schema.js";

const MAX_UNFOCUSED_LINES = 5000;
const LONG_FILE_WARNING_LINES = 300;
const MAX_LINE_LENGTH = 10_000;
const BINARY_SCAN_BYTES = 8192;
const MAX_SYMBOL_FALLBACK_WINDOW = 200;

export class CodeGuideExtractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CodeGuideExtractError";
  }
}

export interface ExtractCodeGuideOptions {
  filePath: string;
  cwd?: string;
  focus?: string;
}

const LANGUAGE_BY_EXT: Record<string, string> = {
  ".ts": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".tsx": "tsx",
  ".js": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".jsx": "jsx",
  ".py": "python",
  ".go": "go",
  ".rs": "rust",
  ".java": "java",
  ".rb": "ruby",
  ".sh": "shell",
  ".bash": "shell",
  ".zsh": "shell",
  ".json": "json",
  ".yaml": "yaml",
  ".yml": "yaml",
};

function detectLanguage(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  return LANGUAGE_BY_EXT[ext] ?? "text";
}

function toDisplayPath(absPath: string, cwd: string): string {
  const rel = relative(cwd, absPath);
  if (
    rel.length > 0 &&
    !rel.startsWith("..") &&
    !rel.startsWith("/") &&
    !/^[A-Za-z]:/.test(rel)
  ) {
    return rel.replaceAll("\\", "/");
  }
  return basename(absPath);
}

function tryGetGitCommit(dir: string): string | undefined {
  try {
    const out = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
      cwd: dir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return /^[0-9a-f]{7,40}$/i.test(out) ? out : undefined;
  } catch {
    return undefined;
  }
}

function extractImports(lines: readonly string[]): StaticImportHint[] {
  const imports: StaticImportHint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? "";
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      continue;
    }
    const lineNum = i + 1;

    const jsFromMatch =
      /^(?:import|export)\s+.*?\sfrom\s+["']([^"']+)["']/.exec(trimmed);
    if (jsFromMatch?.[1] !== undefined) {
      imports.push({ line: lineNum, raw: trimmed, source: jsFromMatch[1] });
      continue;
    }

    const jsSideEffectMatch = /^import\s+["']([^"']+)["']/.exec(trimmed);
    if (jsSideEffectMatch?.[1] !== undefined) {
      imports.push({
        line: lineNum,
        raw: trimmed,
        source: jsSideEffectMatch[1],
      });
      continue;
    }

    const requireMatch = /\brequire\(\s*["']([^"']+)["']\s*\)/.exec(trimmed);
    if (requireMatch?.[1] !== undefined) {
      imports.push({ line: lineNum, raw: trimmed, source: requireMatch[1] });
      continue;
    }

    const pyFromMatch = /^from\s+([A-Za-z0-9_.]+)\s+import\b/.exec(trimmed);
    if (pyFromMatch?.[1] !== undefined) {
      imports.push({ line: lineNum, raw: trimmed, source: pyFromMatch[1] });
      continue;
    }

    const pyImportMatch = /^import\s+([A-Za-z0-9_.,\s]+)$/.exec(trimmed);
    if (pyImportMatch?.[1] !== undefined) {
      imports.push({
        line: lineNum,
        raw: trimmed,
        source: pyImportMatch[1].trim(),
      });
      continue;
    }

    const goImportMatch =
      /^(?:import\s+)?(?:[A-Za-z_][A-Za-z0-9_]*\s+)?["']([^"']+)["']$/.exec(
        trimmed,
      );
    if (
      goImportMatch?.[1] !== undefined &&
      (trimmed.startsWith("import ") || trimmed.startsWith('"'))
    ) {
      imports.push({ line: lineNum, raw: trimmed, source: goImportMatch[1] });
      continue;
    }

    const rustUseMatch = /^(?:pub\s+)?use\s+([^;]+);/.exec(trimmed);
    if (rustUseMatch?.[1] !== undefined) {
      imports.push({
        line: lineNum,
        raw: trimmed,
        source: rustUseMatch[1].trim(),
      });
    }
  }
  return imports;
}

function extractSymbols(
  lines: readonly string[],
  language: string,
): StaticSymbolHint[] {
  const symbols: StaticSymbolHint[] = [];
  const isComponentLang = language === "tsx" || language === "jsx";

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? "";
    const trimmed = raw.trim();
    if (
      trimmed.length === 0 ||
      trimmed.startsWith("//") ||
      trimmed.startsWith("#")
    ) {
      continue;
    }
    const lineNum = i + 1;

    const fnMatch =
      /^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(
        trimmed,
      );
    if (fnMatch?.[1] !== undefined) {
      const kind =
        isComponentLang && /^[A-Z]/.test(fnMatch[1]) ? "component" : "function";
      symbols.push({ line: lineNum, kind, name: fnMatch[1] });
      continue;
    }

    const classMatch =
      /^(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(
        trimmed,
      );
    if (classMatch?.[1] !== undefined) {
      symbols.push({ line: lineNum, kind: "class", name: classMatch[1] });
      continue;
    }

    const ifaceMatch =
      /^(?:export\s+)?interface\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(trimmed);
    if (ifaceMatch?.[1] !== undefined) {
      symbols.push({ line: lineNum, kind: "interface", name: ifaceMatch[1] });
      continue;
    }

    const typeMatch =
      /^(?:export\s+)?type\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=/.exec(trimmed);
    if (typeMatch?.[1] !== undefined) {
      symbols.push({ line: lineNum, kind: "type", name: typeMatch[1] });
      continue;
    }

    const constMatch =
      /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/.exec(
        trimmed,
      );
    if (constMatch?.[1] !== undefined && !raw.startsWith("  ")) {
      const name = constMatch[1];
      const isArrowComponent =
        isComponentLang &&
        /^[A-Z]/.test(name) &&
        (trimmed.includes("=>") || trimmed.includes("React."));
      symbols.push({
        line: lineNum,
        kind: isArrowComponent ? "component" : "const",
        name,
      });
      continue;
    }

    const pyMatch = /^(?:async\s+)?(def|class)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(
      trimmed,
    );
    if (pyMatch?.[1] !== undefined && pyMatch[2] !== undefined) {
      symbols.push({
        line: lineNum,
        kind: pyMatch[1] === "class" ? "class" : "function",
        name: pyMatch[2],
      });
      continue;
    }

    const goMatch = /^func\s+(?:\([^)]+\)\s+)?([A-Za-z_][A-Za-z0-9_]*)/.exec(
      trimmed,
    );
    if (goMatch?.[1] !== undefined) {
      symbols.push({ line: lineNum, kind: "function", name: goMatch[1] });
      continue;
    }

    const rustMatch =
      /^(?:pub\s+)?(?:async\s+)?(fn|struct|enum|trait)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(
        trimmed,
      );
    if (rustMatch?.[1] !== undefined && rustMatch[2] !== undefined) {
      const kind =
        rustMatch[1] === "fn"
          ? "function"
          : rustMatch[1] === "struct"
            ? "class"
            : "type";
      symbols.push({ line: lineNum, kind, name: rustMatch[2] });
    }
  }
  return symbols;
}

function suggestArchetype(
  language: string,
  text: string,
  symbols: readonly StaticSymbolHint[],
): CodeGuideArchetype {
  if (
    language === "tsx" ||
    language === "jsx" ||
    /\b(?:useState|useEffect|useMemo|useCallback|useRef|defineComponent)\b/.test(
      text,
    ) ||
    symbols.some((s) => s.kind === "component")
  ) {
    return "ui";
  }

  if (language === "json" || language === "yaml") {
    return "declarative";
  }

  const hasFunctionOrClass = symbols.some(
    (s) => s.kind === "function" || s.kind === "class",
  );
  const hasTypeOrInterface = symbols.some(
    (s) => s.kind === "interface" || s.kind === "type",
  );
  const hasControlFlow = /\b(?:if|for|while|switch|try|await)\b/.test(text);
  if (
    !hasFunctionOrClass &&
    !hasControlFlow &&
    (hasTypeOrInterface || /\bexport\s+\{/.test(text))
  ) {
    return "declarative";
  }

  if (
    /\b(?:async|await|fetch|readFile|writeFile|execFile|spawn|req|res|router|sql|prisma|db)\b/.test(
      text,
    )
  ) {
    return "workflow";
  }

  return "transform";
}

interface LexerState {
  inSingleQuote: boolean;
  inDoubleQuote: boolean;
  inTemplate: boolean;
  inBlockComment: boolean;
}

function nextNonEmptyTrimmed(
  lines: readonly string[],
  afterIdx: number,
): string {
  for (let i = afterIdx + 1; i < lines.length; i++) {
    const trimmed = (lines[i] ?? "").trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  return "";
}

function estimateSymbolEndLine(
  lines: readonly string[],
  matched: StaticSymbolHint,
  symbols: readonly StaticSymbolHint[],
): number {
  const startLine = matched.line;
  const isFnLike = matched.kind === "function" || matched.kind === "component";
  const isConst = matched.kind === "const";

  let parenDepth = 0;
  let seenParamsOpen = false;
  let paramsClosed = false;
  let seenEquals = false;
  let awaitArrowBody = false;
  let seenArrow = false;
  let braceDepth = 0;
  let seenBodyBrace = false;

  const lex: LexerState = {
    inSingleQuote: false,
    inDoubleQuote: false,
    inTemplate: false,
    inBlockComment: false,
  };

  for (let idx = startLine - 1; idx < lines.length; idx++) {
    const line = lines[idx] ?? "";
    let escaped = false;

    for (let c = 0; c < line.length; c++) {
      const ch = line[c] ?? "";
      const next = line[c + 1] ?? "";

      if (lex.inBlockComment) {
        if (ch === "*" && next === "/") {
          lex.inBlockComment = false;
          c++;
        }
        continue;
      }

      if (lex.inSingleQuote || lex.inDoubleQuote || lex.inTemplate) {
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          continue;
        }
        if (lex.inSingleQuote && ch === "'") {
          lex.inSingleQuote = false;
        } else if (lex.inDoubleQuote && ch === '"') {
          lex.inDoubleQuote = false;
        } else if (lex.inTemplate && ch === "`") {
          lex.inTemplate = false;
        }
        continue;
      }

      if (ch === "/" && next === "/") {
        break;
      }
      if (ch === "/" && next === "*") {
        lex.inBlockComment = true;
        c++;
        continue;
      }
      if (ch === "'") {
        lex.inSingleQuote = true;
        continue;
      }
      if (ch === '"') {
        lex.inDoubleQuote = true;
        continue;
      }
      if (ch === "`") {
        lex.inTemplate = true;
        continue;
      }

      if (ch === "(") {
        if (isFnLike && !paramsClosed) {
          seenParamsOpen = true;
        }
        if (isConst && seenEquals && !seenBodyBrace && !seenArrow) {
          awaitArrowBody = true;
        }
        parenDepth++;
        continue;
      }

      if (ch === ")") {
        if (parenDepth > 0) {
          parenDepth--;
        }
        if (isFnLike && seenParamsOpen && parenDepth === 0) {
          paramsClosed = true;
        }
        continue;
      }

      if (isConst && !seenEquals && parenDepth === 0 && ch === "=") {
        seenEquals = true;
        continue;
      }

      if (
        isConst &&
        seenEquals &&
        !seenBodyBrace &&
        parenDepth === 0 &&
        ch === "<"
      ) {
        awaitArrowBody = true;
        continue;
      }

      if (
        isConst &&
        seenEquals &&
        parenDepth === 0 &&
        ch === "=" &&
        next === ">"
      ) {
        seenArrow = true;
        awaitArrowBody = false;
        c++;
        continue;
      }

      if (
        ch === ";" &&
        isConst &&
        seenArrow &&
        !seenBodyBrace &&
        parenDepth === 0
      ) {
        return idx + 1;
      }

      const canTrackBodyBrace = isFnLike
        ? paramsClosed && parenDepth === 0
        : isConst
          ? (!awaitArrowBody || seenArrow) && parenDepth === 0
          : true;

      if (!canTrackBodyBrace && !seenBodyBrace) {
        continue;
      }

      if (ch === "{") {
        braceDepth++;
        seenBodyBrace = true;
      } else if (ch === "}") {
        braceDepth--;
      }
    }

    if (seenBodyBrace && braceDepth <= 0) {
      if (isFnLike && nextNonEmptyTrimmed(lines, idx).startsWith("{")) {
        seenBodyBrace = false;
        braceDepth = 0;
        continue;
      }
      return idx + 1;
    }
  }

  const nextSymbol = symbols.find((s) => s.line > startLine);
  if (nextSymbol !== undefined) {
    return Math.max(startLine, nextSymbol.line - 1);
  }

  return Math.min(lines.length, startLine + MAX_SYMBOL_FALLBACK_WINDOW - 1);
}

function resolveFocus(
  focusQuery: string,
  lines: readonly string[],
  symbols: readonly StaticSymbolHint[],
): FocusRange {
  const trimmed = focusQuery.trim();
  const rangeMatch = /^(\d+)-(\d+)$/.exec(trimmed);
  if (rangeMatch?.[1] !== undefined && rangeMatch[2] !== undefined) {
    const startLine = Number.parseInt(rangeMatch[1], 10);
    const endLine = Number.parseInt(rangeMatch[2], 10);
    if (
      !Number.isInteger(startLine) ||
      !Number.isInteger(endLine) ||
      startLine < 1 ||
      endLine < startLine ||
      endLine > lines.length
    ) {
      throw new CodeGuideExtractError(
        `Invalid --focus line range "${trimmed}" for file with ${lines.length} line(s).`,
      );
    }
    return {
      query: trimmed,
      startLine,
      endLine,
    };
  }

  const matched =
    symbols.find((s) => s.name === trimmed) ??
    symbols.find((s) => s.name.toLowerCase() === trimmed.toLowerCase());

  if (matched === undefined) {
    throw new CodeGuideExtractError(
      `Focus symbol "${trimmed}" was not found in static symbol hints. Pass a line range like --focus 10-60 instead.`,
    );
  }

  const endLine = estimateSymbolEndLine(lines, matched, symbols);
  return {
    query: trimmed,
    startLine: matched.line,
    endLine,
    matchedSymbol: matched.name,
  };
}

/** Deterministically extracts source lines, hashes, and static hints from a single file. */
export function extractCodeGuidePacket(
  options: ExtractCodeGuideOptions,
): CodeGuidePacket {
  const cwd = resolve(options.cwd ?? process.cwd());
  const absPath = resolve(cwd, options.filePath);

  let rawBuffer: Buffer;
  try {
    rawBuffer = readFileSync(absPath);
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new CodeGuideExtractError(`Failed to read "${absPath}": ${detail}`);
  }

  if (rawBuffer.length === 0) {
    throw new CodeGuideExtractError(`Target file "${absPath}" is empty.`);
  }

  const scanLimit = Math.min(rawBuffer.length, BINARY_SCAN_BYTES);
  for (let i = 0; i < scanLimit; i++) {
    if (rawBuffer[i] === 0) {
      throw new CodeGuideExtractError(
        `Target file "${absPath}" appears to be binary (NUL byte detected).`,
      );
    }
  }

  const normalized = rawBuffer
    .toString("utf8")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n");

  if (normalized.trim().length === 0) {
    throw new CodeGuideExtractError(
      `Target file "${absPath}" contains only whitespace.`,
    );
  }

  const lines = normalized.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  const tooLongIndex = lines.findIndex((line) => line.length > MAX_LINE_LENGTH);
  if (tooLongIndex !== -1) {
    throw new CodeGuideExtractError(
      `Target file "${absPath}" appears minified or single-line blob (line ${tooLongIndex + 1} exceeds ${MAX_LINE_LENGTH} characters).`,
    );
  }

  const totalLines = lines.length;
  if (totalLines > MAX_UNFOCUSED_LINES && options.focus === undefined) {
    throw new CodeGuideExtractError(
      `Target file "${absPath}" has ${totalLines} lines (> ${MAX_UNFOCUSED_LINES}). Pass --focus <start-end|symbol> to scope extraction.`,
    );
  }

  const language = detectLanguage(absPath);
  const imports = extractImports(lines);
  const symbols = extractSymbols(lines, language);
  const suggestedArchetype = suggestArchetype(language, normalized, symbols);
  const warnings: string[] = [];
  if (totalLines > LONG_FILE_WARNING_LINES && options.focus === undefined) {
    warnings.push(
      `File has ${totalLines} lines (> ${LONG_FILE_WARNING_LINES}); keep core sections focused (max 5) or re-run with --focus.`,
    );
  }

  const focus =
    options.focus !== undefined
      ? resolveFocus(options.focus, lines, symbols)
      : undefined;

  const fileSha256 = createHash("sha256")
    .update(normalized, "utf8")
    .digest("hex");
  const gitCommit = tryGetGitCommit(dirname(absPath));

  return {
    schemaVersion: "1.0",
    targetFile: absPath,
    displayPath: toDisplayPath(absPath, cwd),
    language,
    fileSha256,
    ...(gitCommit !== undefined ? { gitCommit } : {}),
    extractedAt: new Date().toISOString(),
    totalLines,
    lines,
    ...(focus !== undefined ? { focus } : {}),
    hints: {
      suggestedArchetype,
      imports,
      symbols,
      warnings,
    },
  };
}
