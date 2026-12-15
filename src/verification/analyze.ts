import {
  type AnalysisResult,
  type CheckResult,
  type Comparison,
  MiB,
  type Requirement,
  type TestTotals,
} from "./schema.js";

export function parseTap(text: string): TestTotals | undefined {
  const normalized = text.replaceAll("\r\n", "\n").trim();
  if (
    !normalized.startsWith("TAP version 13\n") ||
    /^Bail out!/m.test(normalized)
  )
    return;
  const m =
    /\n1\.\.(\d+)\n# tests (\d+)\n# suites (\d+)\n# pass (\d+)\n# fail (\d+)\n# cancelled (\d+)\n# skipped (\d+)\n# todo (\d+)\n# duration_ms \d+(?:\.\d+)?$/.exec(
      normalized,
    );
  if (!m) return;
  // Node prints an assertion for each suite as well as its individual tests.
  // Count the assertion lines independently of the footer, excluding suite results.
  const lines = { pass: 0, failed: 0, skipped: 0, todo: 0 };
  let top = 0;
  let suites = 0;
  let failedSuite = false;
  let last: { indent: number; result: keyof typeof lines } | undefined;
  for (const line of normalized.split("\n")) {
    const test = /^( *)(not )?ok (\d+)\b/.exec(line);
    if (test) {
      const indent = test[1]?.length ?? 0;
      if (!indent && Number(test[3]) !== ++top) return;
      const result = / # SKIP\b/i.test(line)
        ? "skipped"
        : / # TODO\b/i.test(line)
          ? "todo"
          : test[2]
            ? "failed"
            : "pass";
      lines[result]++;
      last = { indent, result };
    } else if (
      last &&
      /^ +type: 'suite'$/.test(line) &&
      line.indexOf("type:") === last.indent + 2
    ) {
      if (last.result === "failed") failedSuite = true;
      lines[last.result]--;
      suites++;
      last = undefined;
    }
  }
  if (top !== Number(m[1]) || suites !== Number(m[3])) return;
  const totals = {
    tests: Number(m[2]),
    pass: Number(m[4]),
    fail: Number(m[5]),
    cancelled: Number(m[6]),
    skipped: Number(m[7]),
    todo: Number(m[8]),
  };
  if (
    !Number.isSafeInteger(totals.tests) ||
    (failedSuite && lines.failed === 0) ||
    totals.pass !== lines.pass ||
    totals.fail + totals.cancelled !== lines.failed ||
    totals.skipped !== lines.skipped ||
    totals.todo !== lines.todo ||
    totals.tests !==
      totals.pass +
        totals.fail +
        totals.cancelled +
        totals.skipped +
        totals.todo
  )
    return;
  return totals;
}

// Preserve embedded newlines, doubled quotes and empty fields. Reject partial records.
function parseCsv(text: string): string[][] {
  if (!text) throw new Error("Empty CSV");
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let state: "field" | "quoted" | "closed" = "field";
  let cells = 0;
  function field() {
    if (++cells > 1000000 || row.length >= 256 || value.length > MiB)
      throw new Error("CSV exceeds cell limits");
    row.push(value);
    value = "";
    state = "field";
  }
  function record() {
    field();
    if (rows.length >= 200001) throw new Error("CSV exceeds row limit");
    if (rows[0] && row.length !== rows[0].length)
      throw new Error("Inconsistent CSV column count");
    rows.push(row);
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (state === "quoted") {
      if (c === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else state = "closed";
      } else value += c;
    } else if (c === ",") field();
    else if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      record();
    } else if (state === "closed")
      throw new Error("Trailing characters after quoted CSV field");
    else if (c === '"') {
      if (value) throw new Error("Unexpected quote in CSV field");
      state = "quoted";
    } else value += c;
  }
  if (state === "quoted") throw new Error("Unterminated CSV field");
  if (!/[\r\n]$/.test(text)) record();
  return rows;
}

function compare(
  check: Comparison,
  index: number,
  rows: unknown,
  columns?: string[],
): CheckResult {
  if (!Array.isArray(rows)) return { index, error: "Expected an array" };
  if (check.kind === "count")
    return {
      index,
      actual: rows.length,
      matches: rows.length === check.expected,
    };
  const col = columns?.indexOf(check.field);
  if (columns && (col === -1 || columns.lastIndexOf(check.field) !== col))
    return { index, error: "Missing or ambiguous column" };
  const remaining = new Set(check.expected);
  let unexpected = 0;
  for (const row of rows) {
    const id: unknown =
      col !== undefined
        ? row[col]
        : row && typeof row === "object" && Object.hasOwn(row, check.field)
          ? row[check.field]
          : undefined;
    if ((typeof id !== "string" && !Number.isSafeInteger(id)) || id === "")
      return { index, error: "Invalid or missing ID" };
    if (!remaining.delete(String(id))) unexpected++;
  }
  return {
    index,
    matches: !unexpected && !remaining.size,
    actual: `不足 ${remaining.size} 件 · 余分または重複 ${unexpected} 件`,
  };
}

const PREVIEW = 64 * 1024;
function preview(text: string) {
  return { text: text.slice(0, PREVIEW), truncated: text.length > PREVIEW };
}
// Preserve original numeric tokens (including IDs above Number.MAX_SAFE_INTEGER)
// while formatting only the visible prefix of already validated JSON.
function previewJson(text: string) {
  let depth = 0;
  let quoted = false;
  let escaped = false;
  let pretty = "";
  for (const c of text) {
    if (quoted) {
      if (!escaped && c === '"') quoted = false;
      escaped = !escaped && c === "\\";
      if (pretty.length <= PREVIEW) pretty += c;
      continue;
    }
    if (/\s/.test(c)) continue;
    if (c === '"') quoted = true;
    const start = c === "{" || c === "[";
    const end = c === "}" || c === "]";
    if (start && ++depth > 128) throw new Error("Excessive JSON depth");
    if (end) depth--;
    if (pretty.length > PREVIEW) continue;
    if (end) pretty += `\n${"  ".repeat(depth)}`;
    pretty += c;
    if (start || c === ",") pretty += `\n${"  ".repeat(depth)}`;
    if (c === ":") pretty += " ";
  }
  return preview(pretty);
}

export function analyze(
  req: Requirement,
  bytes: Buffer,
  checks: Comparison[],
): AnalysisResult {
  if (req.kind === "image" || req.kind === "video") return {};
  if (bytes.length > 8 * MiB)
    return { error: "Text exceeds 8 MiB analysis limit" };
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { error: "Expected UTF-8" };
  }
  const relevant = checks
    .map((c, index) => ({ c, index }))
    .filter(({ c }) => c.artifact === req.id);
  if (req.kind === "csv") {
    try {
      const rows = parseCsv(text);
      const columns = req.header ? rows.shift() : undefined;
      if (columns && !columns.some((c) => c.trim()))
        throw new Error("Empty CSV header");
      const results = relevant.map(({ c, index }) =>
        compare(c, index, rows, columns),
      );
      let budget = PREVIEW;
      let truncated = rows.length > 100;
      const clip = (value: string) => {
        const part = value.slice(0, Math.min(budget, 512));
        budget -= part.length;
        if (part.length < value.length) truncated = true;
        return part;
      };
      const headings = columns?.map(clip);
      const cells: string[][] = [];
      for (const row of rows.slice(0, 100)) {
        if (budget === 0) {
          truncated = true;
          break;
        }
        cells.push(row.map(clip));
      }
      return {
        rows: rows.length,
        ...(headings ? { columns: headings } : {}),
        cells,
        truncated,
        results,
      };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : "Invalid CSV",
        ...preview(text),
      };
    }
  }
  if (req.kind === "json") {
    try {
      const json: unknown = JSON.parse(text);
      const results = relevant.map(({ c, index }) => {
        const rows =
          c.arrayKey === undefined
            ? json
            : json &&
                typeof json === "object" &&
                Object.hasOwn(json, c.arrayKey)
              ? (json as Record<string, unknown>)[c.arrayKey]
              : undefined;
        return compare(c, index, rows);
      });
      return {
        ...previewJson(text),
        ...(Array.isArray(json) ? { rows: json.length } : {}),
        results,
      };
    } catch {
      return { error: "Invalid or excessively nested JSON", ...preview(text) };
    }
  }
  if (req.kind === "tap") {
    const tests = parseTap(text);
    return {
      ...preview(text),
      ...(tests
        ? { tests }
        : { error: "Incomplete or unsupported Node TAP output" }),
    };
  }
  return preview(text);
}
