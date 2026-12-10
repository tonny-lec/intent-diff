import {
  type CodeGuideDocument,
  CodeGuideSchema,
  type LineRange,
} from "./guide-schema.js";
import type { CodeGuidePacket } from "./packet-schema.js";

export interface CodeGuideValidationIssue {
  code: string;
  path: string;
  message: string;
  hint?: string;
}

export interface CodeGuideValidationResult {
  ok: boolean;
  issues: CodeGuideValidationIssue[];
  guide?: CodeGuideDocument;
}

const MAX_CORE_SECTIONS = 5;
const MAX_PROSE_NEWLINES = 15;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function checkLineRange(
  range: LineRange,
  totalLines: number,
  path: string,
  issues: CodeGuideValidationIssue[],
): void {
  if (
    range.startLine < 1 ||
    range.endLine < range.startLine ||
    range.endLine > totalLines
  ) {
    issues.push({
      code: "INVALID_LINE_RANGE",
      path,
      message: `Line range ${range.startLine}..${range.endLine} is outside file bounds 1..${totalLines}.`,
      hint: "Copy exact 1-based line numbers from packet.lines.",
    });
  }
}

function checkProseDump(
  text: string,
  path: string,
  issues: CodeGuideValidationIssue[],
): void {
  if (/```|~~~/.test(text)) {
    issues.push({
      code: "PROSE_CODE_DUMP",
      path,
      message: "Prose field must not contain fenced code blocks.",
      hint: "Describe behavior in plain language and reference lines via lineRange.",
    });
    return;
  }

  const newlineCount = text.split("\n").length - 1;
  if (newlineCount > MAX_PROSE_NEWLINES) {
    issues.push({
      code: "PROSE_CODE_DUMP",
      path,
      message: `Prose field has ${newlineCount} newlines (> ${MAX_PROSE_NEWLINES}).`,
      hint: "Keep prose concise; source code is embedded automatically from packet.lines.",
    });
  }
}

function symbolExistsInText(symbol: string, text: string): boolean {
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(symbol)) {
    const pattern = new RegExp(
      `(?<![A-Za-z0-9_$])${escapeRegex(symbol)}(?![A-Za-z0-9_$])`,
    );
    return pattern.test(text);
  }
  return text.includes(symbol);
}

/** Validates a CodeGuide JSON document against schema rules and packet source truth. */
export function validateCodeGuide(
  packet: CodeGuidePacket,
  rawGuide: unknown,
): CodeGuideValidationResult {
  const parsed = CodeGuideSchema.safeParse(rawGuide);
  if (!parsed.success) {
    const issues: CodeGuideValidationIssue[] = parsed.error.issues.map(
      (issue) => ({
        code: "SCHEMA_ERROR",
        path: issue.path.length > 0 ? issue.path.join(".") : "$",
        message: issue.message,
      }),
    );
    return { ok: false, issues };
  }

  const guide = parsed.data;
  const issues: CodeGuideValidationIssue[] = [];

  if (guide.fileSha256 !== packet.fileSha256) {
    issues.push({
      code: "FILE_HASH_MISMATCH",
      path: "fileSha256",
      message: `fileSha256 (${guide.fileSha256}) does not match packet.fileSha256 (${packet.fileSha256}).`,
      hint: "Re-extract the packet or copy fileSha256 verbatim from packet.json.",
    });
  }

  for (let i = 0; i < guide.overview.flowSteps.length; i++) {
    const step = guide.overview.flowSteps[i];
    if (step?.lineRange !== undefined) {
      checkLineRange(
        step.lineRange,
        packet.totalLines,
        `overview.flowSteps.${i}.lineRange`,
        issues,
      );
    }
  }

  for (let i = 0; i < guide.algorithm.length; i++) {
    const step = guide.algorithm[i];
    if (step === undefined) {
      continue;
    }
    if (step.step !== i + 1) {
      issues.push({
        code: "INVALID_ALGORITHM_STEPS",
        path: `algorithm.${i}.step`,
        message: `Expected sequential step ${i + 1}, got ${step.step}.`,
      });
    }
    checkLineRange(
      step.lineRange,
      packet.totalLines,
      `algorithm.${i}.lineRange`,
      issues,
    );
  }

  const seenSectionIds = new Set<string>();
  let coreCount = 0;
  let coreWithTraceCount = 0;
  const fullFileText = packet.lines.join("\n");

  for (let i = 0; i < guide.sections.length; i++) {
    const section = guide.sections[i];
    if (section === undefined) {
      continue;
    }

    if (seenSectionIds.has(section.id)) {
      issues.push({
        code: "DUPLICATE_SECTION_ID",
        path: `sections.${i}.id`,
        message: `Duplicate section id "${section.id}".`,
      });
    }
    seenSectionIds.add(section.id);

    checkLineRange(
      section.lineRange,
      packet.totalLines,
      `sections.${i}.lineRange`,
      issues,
    );
    checkProseDump(section.what, `sections.${i}.what`, issues);
    checkProseDump(section.why, `sections.${i}.why`, issues);

    if (section.symbols !== undefined) {
      const slicedText = packet.lines
        .slice(
          Math.max(0, section.lineRange.startLine - 1),
          Math.min(packet.totalLines, section.lineRange.endLine),
        )
        .join("\n");

      for (let sIdx = 0; sIdx < section.symbols.length; sIdx++) {
        const sym = section.symbols[sIdx];
        if (sym === undefined) {
          continue;
        }
        if (
          !symbolExistsInText(sym, slicedText) &&
          !symbolExistsInText(sym, fullFileText)
        ) {
          issues.push({
            code: "SYMBOL_NOT_FOUND",
            path: `sections.${i}.symbols.${sIdx}`,
            message: `Referenced symbol "${sym}" does not exist in ${packet.displayPath}.`,
            hint: "Only cite exact identifiers present in the target file.",
          });
        }
      }
    }

    if (section.tier === "core") {
      coreCount++;
      if (section.traceExample !== undefined) {
        coreWithTraceCount++;
      }
      if (
        guide.archetype !== "declarative" &&
        (section.alternative === undefined ||
          section.alternative.trim().length === 0)
      ) {
        issues.push({
          code: "CORE_MISSING_ALTERNATIVE",
          path: `sections.${i}.alternative`,
          message: `Core section "${section.id}" must explain an alternative approach for non-declarative files.`,
        });
      }
    }
  }

  const minCore = guide.archetype === "declarative" ? 0 : 1;
  if (coreCount < minCore || coreCount > MAX_CORE_SECTIONS) {
    issues.push({
      code: "CORE_COUNT_OUT_OF_RANGE",
      path: "sections",
      message: `Found ${coreCount} core section(s); expected ${minCore}..${MAX_CORE_SECTIONS} for archetype "${guide.archetype}".`,
      hint: 'Move secondary helpers to tier "supporting" or "boilerplate".',
    });
  }

  if (guide.archetype !== "declarative" && coreWithTraceCount === 0) {
    issues.push({
      code: "MISSING_TRACE_EXAMPLE",
      path: "sections",
      message: `Archetype "${guide.archetype}" requires at least 1 core section with a traceExample.`,
    });
  }

  for (let i = 0; i < guide.boundaries.length; i++) {
    const boundary = guide.boundaries[i];
    if (boundary?.lineRange !== undefined) {
      checkLineRange(
        boundary.lineRange,
        packet.totalLines,
        `boundaries.${i}.lineRange`,
        issues,
      );
    }
  }

  for (let i = 0; i < guide.idioms.length; i++) {
    const idiom = guide.idioms[i];
    if (idiom !== undefined) {
      checkLineRange(
        idiom.lineRange,
        packet.totalLines,
        `idioms.${i}.lineRange`,
        issues,
      );
    }
  }

  for (let i = 0; i < guide.watchouts.length; i++) {
    const watchout = guide.watchouts[i];
    if (watchout === undefined) {
      continue;
    }
    checkProseDump(watchout.detail, `watchouts.${i}.detail`, issues);
    if (watchout.lineRange !== undefined) {
      checkLineRange(
        watchout.lineRange,
        packet.totalLines,
        `watchouts.${i}.lineRange`,
        issues,
      );
    }
  }

  checkProseDump(
    guide.thoughtExperiment.answer.approach,
    "thoughtExperiment.answer.approach",
    issues,
  );
  for (let i = 0; i < guide.thoughtExperiment.answer.targetLines.length; i++) {
    const range = guide.thoughtExperiment.answer.targetLines[i];
    if (range !== undefined) {
      checkLineRange(
        range,
        packet.totalLines,
        `thoughtExperiment.answer.targetLines.${i}`,
        issues,
      );
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, issues: [], guide };
}
