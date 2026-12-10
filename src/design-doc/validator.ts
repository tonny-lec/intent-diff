import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import {
  computeCanonicalSha256,
  extractBacktickPaths,
  extractRelativeMarkdownLinks,
  getFencedCodeBlockSizes,
  type H2Section,
  hasNewFileMarker,
  type MarkdownTable,
  normalizeLineEndings,
  parseFrontmatter,
  parseH2Sections,
  parseMarkdownTables,
} from "./markdown-parser.js";
import {
  DESIGN_DOC_RUBRIC_ASPECTS,
  type DesignDocIssue,
  type DesignDocMode,
  DesignDocModeSchema,
  type DesignDocRubricAspect,
  type DesignDocStatus,
  DesignDocStatusSchema,
  type DesignDocValidationResult,
  type ReviewValidationResult,
  type ReviewVerdict,
  ReviewVerdictSchema,
  type RubricStatus,
  RubricStatusSchema,
} from "./types.js";

type CanonicalSectionId =
  | "goal"
  | "non-goals"
  | "current-state"
  | "design"
  | "alternatives"
  | "concerns"
  | "undecided"
  | "scale-and-ops"
  | "agent-boundaries"
  | "verification";

const SECTION_ALIASES: Record<CanonicalSectionId, readonly string[]> = {
  goal: [
    "goal & context",
    "goal",
    "goals",
    "purpose",
    "overview",
    "background & goal",
    "目的",
    "背景と目的",
    "概要",
  ],
  "non-goals": [
    "non-goals",
    "non goals",
    "out of scope",
    "scope & non-goals",
    "非ゴール",
    "スコープ外",
    "やらないこと",
  ],
  "current-state": [
    "current state",
    "current architecture",
    "background & current state",
    "現状",
    "現状と背景",
    "現行構成",
  ],
  design: [
    "proposed design",
    "design",
    "architecture & boundaries",
    "design & boundaries",
    "設計方針",
    "提案設計",
    "設計と境界",
  ],
  alternatives: [
    "alternatives considered",
    "alternatives",
    "代替案",
    "検討した代替案",
  ],
  concerns: [
    "concerns & risks",
    "concerns",
    "risks & concerns",
    "risks & open questions",
    "懸念点",
    "懸念点とリスク",
    "リスクと懸念点",
  ],
  undecided: [
    "undecided / tbd",
    "undecided",
    "open decisions",
    "tbd",
    "deferred decisions",
    "未決定事項",
    "未決事項",
  ],
  "scale-and-ops": [
    "scale, migration & operations",
    "scale & operations",
    "migration & operations",
    "rollout & rollback",
    "スケール・移行・運用",
    "中長期スケールと運用",
    "移行とロールバック",
  ],
  "agent-boundaries": [
    "agent working boundaries",
    "agent guardrails",
    "shared ground & constraints",
    "invariants & constraints",
    "エージェント作業境界",
    "エージェント向け制約",
    "不変条件と制約",
  ],
  verification: [
    "verification & acceptance",
    "verification",
    "acceptance criteria",
    "testing & verification",
    "検証基準",
    "完了条件と検証",
    "テスト・検証方針",
    "受け入れ条件",
  ],
};

const CORE_SECTIONS: readonly CanonicalSectionId[] = [
  "goal",
  "non-goals",
  "design",
  "alternatives",
  "concerns",
  "undecided",
  "verification",
];

const STANDARD_EXTRA_SECTIONS: readonly CanonicalSectionId[] = [
  "current-state",
  "scale-and-ops",
  "agent-boundaries",
];

const LINE_BUDGETS: Record<DesignDocMode, { warn: number; error: number }> = {
  light: { warn: 180, error: 300 },
  standard: { warn: 400, error: 650 },
};

const PLACEHOLDER_RE =
  /^(?:tbd|todo|n\/a|none|null|-+|_+|\?+|\.{3,}|…|未定|なし|特になし|該当なし)$/i;

const TRADEOFF_VOCAB_RE =
  /(?:trade-?off|reject(?:ed)?|not chosen|why not|\bcons\b|不採用|却下|採用しなかった|トレードオフ|デメリット)/i;

const REVISIT_VOCAB_RE =
  /(?:revisit|reconsider|trigger|\bif\b|\bwhen\b|再検討|見直し|切り替える条件|条件)/i;

const HELP_WANTED_VOCAB_RE =
  /(?:help wanted|question|reviewer|uncertain|open question|助けてほしい|相談|判断がつかない|レビュアー|確認したい|質問)/i;

const NO_UNDECIDED_EXEMPTION_RE =
  /(?:no undecided|no deferred|none\s*[—:-]|未決定事項(?:は)?なし|すべて決定済み)/i;

const IMPL_RECIPE_RE =
  /(?:^|\n)\s*(?:Step\s+\d+\s*:\s*Edit|手順\s*\d+\s*[:：]\s*.*(?:編集|修正|作成))/i;

const DATE_YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHA_HEX_RE = /^[0-9a-f]{7,40}$/i;

function pushIssue(
  errors: DesignDocIssue[],
  warnings: DesignDocIssue[],
  issue: DesignDocIssue,
): void {
  if (issue.severity === "error") {
    errors.push(issue);
  } else {
    warnings.push(issue);
  }
}

function matchCanonicalSection(
  normalizedHeading: string,
): CanonicalSectionId | undefined {
  for (const [id, aliases] of Object.entries(SECTION_ALIASES) as Array<
    [CanonicalSectionId, readonly string[]]
  >) {
    if (aliases.includes(normalizedHeading)) {
      return id;
    }
  }
  for (const [id, aliases] of Object.entries(SECTION_ALIASES) as Array<
    [CanonicalSectionId, readonly string[]]
  >) {
    for (const alias of aliases) {
      if (
        normalizedHeading.startsWith(`${alias} `) ||
        normalizedHeading.startsWith(`${alias}(`) ||
        normalizedHeading.startsWith(`${alias}（`) ||
        normalizedHeading.startsWith(`${alias}:`) ||
        normalizedHeading.startsWith(`${alias}：`)
      ) {
        return id;
      }
    }
  }
  return undefined;
}

function isPlaceholderOnly(body: string): boolean {
  const cleaned = body
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .map((line) => line.trim().replace(/^[-*]\s+/, ""))
    .filter((line) => line.length > 0 && !/^#{1,6}\s/.test(line));

  if (cleaned.length === 0) {
    return true;
  }
  return cleaned.every((line) => PLACEHOLDER_RE.test(line));
}

function countAlternatives(sectionBody: string): number {
  const lines = normalizeLineEndings(sectionBody).split("\n");
  let fenceOpen = false;
  let h3Count = 0;
  let topLevelListCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(?:`{3,}|~{3,})/.test(trimmed)) {
      fenceOpen = !fenceOpen;
      continue;
    }
    if (fenceOpen) {
      continue;
    }
    if (/^###(?!#)\s+\S/.test(trimmed)) {
      h3Count += 1;
      continue;
    }
    if (/^(?:[-*]|\d+\.)\s+(?:\*\*|Option|Alternative|案|代替案)/.test(line)) {
      topLevelListCount += 1;
    }
  }

  if (h3Count > 0) {
    return h3Count;
  }

  const tables = parseMarkdownTables(sectionBody, 1);
  const firstTable = tables[0];
  if (firstTable && firstTable.rows.length > 0) {
    return firstTable.rows.length;
  }

  if (topLevelListCount > 0) {
    return topLevelListCount;
  }

  // Fallback: count unindented list items
  let fallbackBullets = 0;
  fenceOpen = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(?:`{3,}|~{3,})/.test(trimmed)) {
      fenceOpen = !fenceOpen;
      continue;
    }
    if (!fenceOpen && /^(?:[-*]|\d+\.)\s+\S/.test(line)) {
      fallbackBullets += 1;
    }
  }
  return fallbackBullets;
}

function findColumnIndex(
  headers: readonly string[],
  aliases: readonly string[],
): number {
  const normalizedHeaders = headers.map((h) =>
    h.trim().toLowerCase().replace(/\s+/g, " "),
  );
  for (let i = 0; i < normalizedHeaders.length; i += 1) {
    const header = normalizedHeaders[i] ?? "";
    if (aliases.some((alias) => header === alias || header.includes(alias))) {
      return i;
    }
  }
  return -1;
}

function isNonEmptyCell(value: string | undefined): boolean {
  if (value === undefined) {
    return false;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 && !PLACEHOLDER_RE.test(trimmed);
}

function validateUndecidedSection(
  section: H2Section,
  errors: DesignDocIssue[],
  warnings: DesignDocIssue[],
): void {
  const plainText = section.body.replace(/<!--[\s\S]*?-->/g, "").trim();
  if (
    NO_UNDECIDED_EXEMPTION_RE.test(plainText) &&
    plainText.replace(/\s+/g, "").length >= 20
  ) {
    return;
  }

  const tables = parseMarkdownTables(section.body, section.startLine + 1);
  let matchedTable:
    | {
        table: MarkdownTable;
        itemCol: number;
        whyCol: number;
        whenCol: number;
        ownerCol: number;
      }
    | undefined;

  for (const table of tables) {
    const itemCol = findColumnIndex(table.headers, [
      "item",
      "decision",
      "topic",
      "項目",
      "未決定事項",
      "論点",
    ]);
    const whyCol = findColumnIndex(table.headers, [
      "why not now",
      "why defer",
      "reason",
      "今決めない理由",
      "先送り理由",
      "理由",
    ]);
    const whenCol = findColumnIndex(table.headers, [
      "when",
      "timing",
      "decision trigger",
      "trigger",
      "いつ決めるか",
      "決定時期",
      "時期",
      "タイミング",
    ]);
    const ownerCol = findColumnIndex(table.headers, [
      "owner",
      "who",
      "decider",
      "誰が決めるか",
      "決定者",
      "担当",
    ]);

    if (itemCol !== -1 && whyCol !== -1 && whenCol !== -1 && ownerCol !== -1) {
      matchedTable = { table, itemCol, whyCol, whenCol, ownerCol };
      break;
    }
  }

  if (matchedTable === undefined || matchedTable.table.rows.length === 0) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "UNDECIDED_TABLE_REQUIRED",
      section: section.heading,
      line: section.startLine,
      message:
        "Undecided / TBD section must contain a 4-column table (Item | Why Not Now | When | Owner) with at least one row, or an explicit 'None' explanation.",
      hint: "Use columns: | Item | Why Not Now | When | Owner | (or | 項目 | 今決めない理由 | いつ決めるか | 誰が決めるか |).",
    });
    return;
  }

  for (const row of matchedTable.table.rows) {
    const missingCols: string[] = [];
    if (!isNonEmptyCell(row.cells[matchedTable.itemCol])) {
      missingCols.push("Item");
    }
    if (!isNonEmptyCell(row.cells[matchedTable.whyCol])) {
      missingCols.push("Why Not Now");
    }
    if (!isNonEmptyCell(row.cells[matchedTable.whenCol])) {
      missingCols.push("When");
    }
    if (!isNonEmptyCell(row.cells[matchedTable.ownerCol])) {
      missingCols.push("Owner");
    }

    if (missingCols.length > 0) {
      pushIssue(errors, warnings, {
        severity: "error",
        code: "INCOMPLETE_TBD_ROW",
        section: section.heading,
        line: row.line,
        message: `Undecided table row is missing concrete values for: ${missingCols.join(", ")}.`,
        hint: "Replace empty cells or placeholders (TBD/N/A/未定) with the deferral reason, decision trigger/timing, and owner.",
      });
    }
  }
}

function resolveRepoCandidate(
  repoRoot: string,
  candidatePath: string,
  docDir?: string,
): { exists: boolean; repoRelativePath?: string } {
  const direct = resolve(repoRoot, candidatePath);
  const directRel = relative(repoRoot, direct);
  const directInside = !directRel.startsWith("..") && !isAbsolute(directRel);
  if (directInside && existsSync(direct)) {
    return {
      exists: true,
      repoRelativePath: directRel.replace(/\\/g, "/"),
    };
  }

  if (docDir !== undefined) {
    const fromDoc = resolve(docDir, candidatePath);
    const fromDocRel = relative(repoRoot, fromDoc);
    const fromDocInside =
      !fromDocRel.startsWith("..") && !isAbsolute(fromDocRel);
    if (fromDocInside && existsSync(fromDoc)) {
      return {
        exists: true,
        repoRelativePath: fromDocRel.replace(/\\/g, "/"),
      };
    }
  }

  return { exists: false };
}

function collectDriftedFiles(
  repoRoot: string,
  baseCommit: string,
  checkedPaths: readonly string[],
): string[] {
  if (checkedPaths.length === 0) {
    return [];
  }
  try {
    execFileSync("git", ["cat-file", "-e", `${baseCommit}^{commit}`], {
      cwd: repoRoot,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out = execFileSync(
      "git",
      ["diff", "--name-only", `${baseCommit}..HEAD`],
      {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const changedSet = new Set(
      out
        .split("\n")
        .map((line) => line.trim().replace(/\\/g, "/"))
        .filter((line) => line.length > 0),
    );
    return checkedPaths.filter((p) => changedSet.has(p));
  } catch {
    return [];
  }
}

/** Validates a Design Doc Markdown string against structural, quality, grounding, and drift rules. */
export function validateDesignDoc(
  markdown: string,
  options?: { cwd?: string; docPath?: string },
): DesignDocValidationResult {
  const normalized = normalizeLineEndings(markdown);
  const lines = normalized.split("\n");
  const lineCount = lines.length;
  const errors: DesignDocIssue[] = [];
  const warnings: DesignDocIssue[] = [];
  const checkedPathsSet = new Set<string>();

  const fm = parseFrontmatter(normalized);
  if (!fm.found) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "MISSING_FRONTMATTER",
      line: 1,
      message: "Missing YAML frontmatter block (`--- ... ---`) at top of file.",
      hint: "Add frontmatter with title, mode (light|standard), status, and updated (YYYY-MM-DD).",
    });
  }

  const title = fm.fields.title?.trim() ?? "";
  if (fm.found && title.length === 0) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "MISSING_TITLE",
      line: 1,
      message: "Frontmatter field `title` is required and must be non-empty.",
    });
  }

  const parsedMode = DesignDocModeSchema.safeParse(fm.fields.mode);
  let mode: DesignDocMode | undefined;
  if (parsedMode.success) {
    mode = parsedMode.data;
  } else if (fm.found) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "INVALID_MODE",
      line: 1,
      message: `Frontmatter field \`mode\` must be "light" or "standard" (got "${fm.fields.mode ?? ""}").`,
    });
  }

  const parsedStatus = DesignDocStatusSchema.safeParse(fm.fields.status);
  let status: DesignDocStatus | undefined;
  if (parsedStatus.success) {
    status = parsedStatus.data;
  } else if (fm.found) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "INVALID_STATUS",
      line: 1,
      message: `Frontmatter field \`status\` must be one of draft|in-review|approved|superseded|abandoned (got "${fm.fields.status ?? ""}").`,
    });
  }

  const updated = fm.fields.updated?.trim() ?? "";
  if (fm.found && !DATE_YMD_RE.test(updated)) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "INVALID_UPDATED_DATE",
      line: 1,
      message: `Frontmatter field \`updated\` must use YYYY-MM-DD format (got "${updated}").`,
    });
  }

  const rawBaseCommit = fm.fields.base_commit?.trim();
  let baseCommit: string | undefined;
  if (rawBaseCommit !== undefined && rawBaseCommit.length > 0) {
    if (SHA_HEX_RE.test(rawBaseCommit)) {
      baseCommit = rawBaseCommit;
    } else {
      pushIssue(errors, warnings, {
        severity: "error",
        code: "INVALID_BASE_COMMIT",
        line: 1,
        message: `Frontmatter field \`base_commit\` must be a 7-40 char hex commit SHA (got "${rawBaseCommit}").`,
      });
    }
  }

  const effectiveMode: DesignDocMode = mode ?? "standard";
  const budget = LINE_BUDGETS[effectiveMode];

  const sections = parseH2Sections(fm.body, fm.bodyStartLine);
  const sectionById = new Map<CanonicalSectionId, H2Section>();
  for (const section of sections) {
    const canonical = matchCanonicalSection(section.normalized);
    if (canonical !== undefined && !sectionById.has(canonical)) {
      sectionById.set(canonical, section);
    }
  }

  const requiredSections: CanonicalSectionId[] =
    effectiveMode === "standard"
      ? [...CORE_SECTIONS, ...STANDARD_EXTRA_SECTIONS]
      : [...CORE_SECTIONS];

  for (const reqId of requiredSections) {
    const found = sectionById.get(reqId);
    if (found === undefined) {
      const aliases = SECTION_ALIASES[reqId];
      pushIssue(errors, warnings, {
        severity: "error",
        code: "MISSING_SECTION",
        section: reqId,
        message: `Missing required section "${reqId}" for mode "${effectiveMode}".`,
        hint: `Accepted headings: ${aliases.slice(0, 4).join(" / ")}`,
      });
      continue;
    }

    if (reqId !== "undecided" && isPlaceholderOnly(found.body)) {
      pushIssue(errors, warnings, {
        severity: "error",
        code: "EMPTY_SECTION",
        section: found.heading,
        line: found.startLine,
        message: `Section "${found.heading}" is empty or contains only placeholder text.`,
      });
    }
  }

  const alternativesSection = sectionById.get("alternatives");
  if (
    alternativesSection !== undefined &&
    !isPlaceholderOnly(alternativesSection.body)
  ) {
    const minAlternatives = effectiveMode === "standard" ? 2 : 1;
    const altCount = countAlternatives(alternativesSection.body);
    if (altCount < minAlternatives) {
      pushIssue(errors, warnings, {
        severity: "error",
        code: "INSUFFICIENT_ALTERNATIVES",
        section: alternativesSection.heading,
        line: alternativesSection.startLine,
        message: `Mode "${effectiveMode}" requires at least ${minAlternatives} rejected alternative(s) (found ${altCount}).`,
        hint: "Add `### Alternative Name` subheadings or a comparison table row for each real alternative considered.",
      });
    }

    if (!TRADEOFF_VOCAB_RE.test(alternativesSection.body)) {
      pushIssue(errors, warnings, {
        severity: "error",
        code: "MISSING_ALTERNATIVE_TRADEOFFS",
        section: alternativesSection.heading,
        line: alternativesSection.startLine,
        message:
          "Alternatives section must explain trade-offs and why each alternative was rejected.",
        hint: "Include concrete trade-offs and rejection reasons (e.g., 'Rejected because...', 'Trade-off:', '不採用理由', 'トレードオフ').",
      });
    }

    if (!REVISIT_VOCAB_RE.test(alternativesSection.body)) {
      pushIssue(errors, warnings, {
        severity: "warning",
        code: "MISSING_REVISIT_TRIGGER",
        section: alternativesSection.heading,
        line: alternativesSection.startLine,
        message:
          "Alternatives section does not state conditions under which the decision should be revisited.",
        hint: "Add a revisit trigger (e.g., 'Revisit if QPS exceeds ...' / '再検討条件: ...').",
      });
    }
  }

  const concernsSection = sectionById.get("concerns");
  if (
    concernsSection !== undefined &&
    !isPlaceholderOnly(concernsSection.body)
  ) {
    if (!HELP_WANTED_VOCAB_RE.test(concernsSection.body)) {
      pushIssue(errors, warnings, {
        severity: "warning",
        code: "CONCERNS_MISSING_HELP_WANTED",
        section: concernsSection.heading,
        line: concernsSection.startLine,
        message:
          "Concerns section does not explicitly separate or state 'Help Wanted' / reviewer questions.",
        hint: "Add a 'Help Wanted' / '助けてほしい点' subsection listing open uncertainties for reviewers, or state explicitly that no open questions remain.",
      });
    }
  }

  const undecidedSection = sectionById.get("undecided");
  if (undecidedSection !== undefined) {
    validateUndecidedSection(undecidedSection, errors, warnings);
  }

  if (lineCount > budget.error) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "DESIGN_DOC_BLOATED",
      message: `Design Doc has ${lineCount} lines, exceeding the "${effectiveMode}" hard limit of ${budget.error} lines.`,
      hint: "Trim implementation walkthroughs or split unrelated scope into a separate Design Doc.",
    });
  } else if (lineCount > budget.warn) {
    pushIssue(errors, warnings, {
      severity: "warning",
      code: "LINE_BUDGET_EXCEEDED",
      message: `Design Doc has ${lineCount} lines, exceeding the "${effectiveMode}" target budget of ${budget.warn} lines.`,
      hint: "Keep the Design Doc concise so both humans and coding agents can read it without context rot.",
    });
  }

  const blockSizes = getFencedCodeBlockSizes(fm.body);
  const largestBlock = blockSizes.reduce((max, n) => Math.max(max, n), 0);
  if (largestBlock > 35 || IMPL_RECIPE_RE.test(fm.body)) {
    pushIssue(errors, warnings, {
      severity: "warning",
      code: "IMPLEMENTATION_STEPS_LEAK",
      message:
        largestBlock > 35
          ? `Found a ${largestBlock}-line fenced code block; Design Docs should specify boundaries/contracts rather than full code listings.`
          : "Detected step-by-step file edit instructions; keep Design Docs focused on intent, boundaries, and verification criteria.",
    });
  }

  let driftedFiles: string[] = [];
  if (options?.cwd !== undefined) {
    const repoRoot = resolve(options.cwd);
    const docDir =
      options.docPath !== undefined
        ? dirname(resolve(repoRoot, options.docPath))
        : undefined;

    for (const link of extractRelativeMarkdownLinks(
      fm.body,
      fm.bodyStartLine,
    )) {
      if (hasNewFileMarker(link.lineText)) {
        continue;
      }
      const res = resolveRepoCandidate(repoRoot, link.path, docDir);
      if (!res.exists) {
        pushIssue(errors, warnings, {
          severity: "error",
          code: "BROKEN_REPO_LINK",
          line: link.line,
          message: `Relative Markdown link target does not exist in repo: "${link.path}".`,
          hint: "Fix the path or mark planned new files with `(new)` / `（新規）` on the same line.",
        });
      } else if (res.repoRelativePath !== undefined) {
        checkedPathsSet.add(res.repoRelativePath);
      }
    }

    const groundedList = fm.lists.grounded_paths ?? [];
    for (const gp of groundedList) {
      const res = resolveRepoCandidate(repoRoot, gp, docDir);
      if (!res.exists) {
        pushIssue(errors, warnings, {
          severity: "error",
          code: "MISSING_GROUNDED_PATH",
          line: 1,
          message: `Frontmatter \`grounded_paths\` entry does not exist in repo: "${gp}".`,
        });
      } else if (res.repoRelativePath !== undefined) {
        checkedPathsSet.add(res.repoRelativePath);
      }
    }

    const currentStateSection = sectionById.get("current-state");
    if (currentStateSection !== undefined) {
      const refs = extractBacktickPaths(
        currentStateSection.body,
        currentStateSection.startLine + 1,
      );
      for (const ref of refs) {
        if (hasNewFileMarker(ref.lineText)) {
          continue;
        }
        const res = resolveRepoCandidate(repoRoot, ref.path, docDir);
        if (!res.exists) {
          pushIssue(errors, warnings, {
            severity: "error",
            code: "MISSING_GROUNDED_PATH",
            section: currentStateSection.heading,
            line: ref.line,
            message: `Referenced path in Current State does not exist in repo: "${ref.path}".`,
            hint: "Verify the path or mark planned new files with `(new)` / `（新規）`.",
          });
        } else if (res.repoRelativePath !== undefined) {
          checkedPathsSet.add(res.repoRelativePath);
        }
      }
    }

    if (baseCommit !== undefined) {
      driftedFiles = collectDriftedFiles(repoRoot, baseCommit, [
        ...checkedPathsSet,
      ]);
      if (driftedFiles.length > 0) {
        pushIssue(errors, warnings, {
          severity: "warning",
          code: "SPEC_DRIFT_DETECTED",
          message: `Files grounded in this Design Doc changed since base_commit ${baseCommit}: ${driftedFiles.join(", ")}.`,
          hint: "Re-verify assumptions in Current State and Proposed Design before implementing.",
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    ...(mode !== undefined ? { mode } : {}),
    ...(status !== undefined ? { status } : {}),
    lineCount,
    lineBudgetWarn: budget.warn,
    lineBudgetError: budget.error,
    errors,
    warnings,
    checkedPaths: [...checkedPathsSet].sort(),
    ...(baseCommit !== undefined ? { baseCommit } : {}),
    driftedFiles,
  };
}

function stripBackticks(value: string): string {
  return value.trim().replace(/^`|`$/g, "").trim();
}

interface ParsedFinding {
  id: string;
  severity: "blocking" | "high" | "medium" | "low";
  rawText: string;
  line: number;
}

function normalizeFindingSeverity(
  raw: string,
): "blocking" | "high" | "medium" | "low" | undefined {
  const lowered = raw.trim().toLowerCase();
  if (
    lowered === "blocking" ||
    lowered === "blocker" ||
    lowered === "ブロッカー"
  ) {
    return "blocking";
  }
  if (lowered === "high" || lowered === "高") {
    return "high";
  }
  if (lowered === "medium" || lowered === "中") {
    return "medium";
  }
  if (lowered === "low" || lowered === "低") {
    return "low";
  }
  return undefined;
}

interface PendingFinding {
  id: string;
  severity?: "blocking" | "high" | "medium" | "low";
  rawText: string;
  line: number;
}

function parseFindingsSection(section: H2Section): ParsedFinding[] {
  const findings: ParsedFinding[] = [];
  const seenIds = new Set<string>();

  const tables = parseMarkdownTables(section.body, section.startLine + 1);
  for (const table of tables) {
    const idCol = findColumnIndex(table.headers, ["id", "finding", "指摘id"]);
    const sevCol = findColumnIndex(table.headers, [
      "severity",
      "重要度",
      "深刻度",
    ]);
    if (idCol !== -1 && sevCol !== -1) {
      for (const row of table.rows) {
        const idToken = stripBackticks(row.cells[idCol] ?? "").toUpperCase();
        const sev = normalizeFindingSeverity(
          stripBackticks(row.cells[sevCol] ?? ""),
        );
        if (
          /^F\d+$/.test(idToken) &&
          sev !== undefined &&
          !seenIds.has(idToken)
        ) {
          seenIds.add(idToken);
          findings.push({
            id: idToken,
            severity: sev,
            rawText: row.cells.join(" | "),
            line: row.line,
          });
        }
      }
    }
  }

  const lines = normalizeLineEndings(section.body).split("\n");
  let fenceOpen = false;
  let current: PendingFinding | undefined;

  const flushCurrent = (): void => {
    if (
      current !== undefined &&
      current.severity !== undefined &&
      !seenIds.has(current.id)
    ) {
      seenIds.add(current.id);
      findings.push({
        id: current.id,
        severity: current.severity,
        rawText: current.rawText,
        line: current.line,
      });
    }
    current = undefined;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (/^(?:`{3,}|~{3,})/.test(trimmed)) {
      fenceOpen = !fenceOpen;
      continue;
    }
    if (fenceOpen) {
      continue;
    }

    const headingOrBullet =
      /^(?:###\s+|[-*]\s+)(?:\*\*)?(F\d+)(?:\*\*)?(?:\s*[:\-–—|[]|\s+)(.*)$/i.exec(
        trimmed,
      );
    if (headingOrBullet) {
      flushCurrent();
      const idToken = (headingOrBullet[1] ?? "").toUpperCase();
      const rest = headingOrBullet[2] ?? "";
      const sevMatch =
        /\b(blocking|blocker|high|medium|low)\b|(ブロッカー|高|中|低)/i.exec(
          rest,
        );
      const sev = sevMatch
        ? normalizeFindingSeverity(sevMatch[1] ?? sevMatch[2] ?? "")
        : undefined;
      current = {
        id: idToken,
        ...(sev !== undefined ? { severity: sev } : {}),
        rawText: trimmed,
        line: section.startLine + 1 + i,
      };
      continue;
    }

    if (current !== undefined && trimmed.length > 0) {
      current.rawText += `\n${trimmed}`;
      if (current.severity === undefined) {
        const lineSevMatch =
          /(?:severity|重要度|深刻度)\s*[:：]\s*`?(blocking|blocker|high|medium|low|ブロッカー|高|中|低)`?/i.exec(
            trimmed,
          );
        if (lineSevMatch) {
          const parsedSev = normalizeFindingSeverity(lineSevMatch[1] ?? "");
          if (parsedSev !== undefined) {
            current.severity = parsedSev;
          }
        }
      }
    }
  }

  flushCurrent();
  return findings;
}

/** Validates a sibling Design Doc independent review Markdown file against the source Design Doc. */
export function validateDesignDocReview(
  reviewMarkdown: string,
  options: { docMarkdown: string; docPath?: string },
): ReviewValidationResult {
  const normalizedReview = normalizeLineEndings(reviewMarkdown);
  const errors: DesignDocIssue[] = [];
  const warnings: DesignDocIssue[] = [];

  const fm = parseFrontmatter(normalizedReview);
  if (!fm.found) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "MISSING_FRONTMATTER",
      line: 1,
      message: "Review file must start with YAML frontmatter (`--- ... ---`).",
    });
  }

  const docPath = fm.fields.doc?.trim();
  if (fm.found && (docPath === undefined || docPath.length === 0)) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "MISSING_REVIEW_DOC",
      line: 1,
      message:
        "Review frontmatter field `doc` is required and must be non-empty.",
    });
  }

  const expectedHash = computeCanonicalSha256(options.docMarkdown);
  const actualHash = fm.fields.doc_sha256?.trim();
  if (fm.found && actualHash !== expectedHash) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "DOC_HASH_MISMATCH",
      line: 1,
      message: `Review \`doc_sha256\` does not match the target Design Doc (expected ${expectedHash}, got "${actualHash ?? ""}").`,
      hint: "Run `design-doc hash --doc <path>` and copy the exact SHA-256 into `doc_sha256`.",
    });
  }

  const parsedVerdict = ReviewVerdictSchema.safeParse(fm.fields.verdict);
  let verdict: ReviewVerdict | undefined;
  if (parsedVerdict.success) {
    verdict = parsedVerdict.data;
  } else if (fm.found) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "INVALID_VERDICT",
      line: 1,
      message: `Review frontmatter \`verdict\` must be approve|revise|block (got "${fm.fields.verdict ?? ""}").`,
    });
  }

  const reviewed = fm.fields.reviewed?.trim() ?? "";
  if (fm.found && !DATE_YMD_RE.test(reviewed)) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "INVALID_REVIEWED_DATE",
      line: 1,
      message: `Review frontmatter \`reviewed\` must use YYYY-MM-DD format (got "${reviewed}").`,
    });
  }

  const sections = parseH2Sections(fm.body, fm.bodyStartLine);
  const rubricSection = sections.find((s) =>
    [
      "rubric",
      "6-aspect rubric",
      "six-aspect rubric",
      "ルーブリック",
      "6観点ルーブリック",
      "観点別評価",
    ].includes(s.normalized),
  );

  const findingsSection = sections.find((s) =>
    ["findings", "review findings", "指摘事項", "指摘一覧"].includes(
      s.normalized,
    ),
  );
  const parsedFindings =
    findingsSection !== undefined ? parseFindingsSection(findingsSection) : [];
  const findingIds = new Set(parsedFindings.map((f) => f.id));

  const seenAspects = new Set<DesignDocRubricAspect>();
  const concernRows: Array<{
    aspect: DesignDocRubricAspect;
    rowText: string;
    line: number;
  }> = [];

  if (rubricSection === undefined) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "MISSING_RUBRIC_SECTION",
      message:
        "Review must contain a `## 6-Aspect Rubric` (or `## 観点別評価`) section.",
    });
  } else {
    const tables = parseMarkdownTables(
      rubricSection.body,
      rubricSection.startLine + 1,
    );
    let rubricTable:
      | {
          table: MarkdownTable;
          aspectCol: number;
          statusCol: number;
          rationaleCol: number;
          findingsCol: number;
        }
      | undefined;

    for (const table of tables) {
      const aspectCol = findColumnIndex(table.headers, [
        "aspect",
        "観点",
        "項目",
      ]);
      const statusCol = findColumnIndex(table.headers, [
        "status",
        "評価",
        "判定",
        "ステータス",
      ]);
      const rationaleCol = findColumnIndex(table.headers, [
        "rationale",
        "evidence",
        "理由",
        "根拠",
        "所見",
      ]);
      const findingsCol = findColumnIndex(table.headers, [
        "findings",
        "finding",
        "linked",
        "指摘",
        "関連指摘",
      ]);
      if (aspectCol !== -1 && statusCol !== -1 && rationaleCol !== -1) {
        rubricTable = {
          table,
          aspectCol,
          statusCol,
          rationaleCol,
          findingsCol,
        };
        break;
      }
    }

    if (rubricTable === undefined) {
      pushIssue(errors, warnings, {
        severity: "error",
        code: "MISSING_RUBRIC_TABLE",
        section: rubricSection.heading,
        line: rubricSection.startLine,
        message:
          "Rubric section must contain a Markdown table with Aspect, Status, and Rationale columns.",
      });
    } else {
      const aspectSet = new Set<string>(DESIGN_DOC_RUBRIC_ASPECTS);
      for (const row of rubricTable.table.rows) {
        const rawAspect = stripBackticks(
          row.cells[rubricTable.aspectCol] ?? "",
        );
        if (!aspectSet.has(rawAspect)) {
          pushIssue(errors, warnings, {
            severity: "error",
            code: "UNKNOWN_RUBRIC_ASPECT",
            section: rubricSection.heading,
            line: row.line,
            message: `Unknown rubric aspect "${rawAspect}". Expected one of: ${DESIGN_DOC_RUBRIC_ASPECTS.join(", ")}.`,
          });
          continue;
        }

        const aspect = rawAspect as DesignDocRubricAspect;
        if (seenAspects.has(aspect)) {
          pushIssue(errors, warnings, {
            severity: "error",
            code: "DUPLICATE_RUBRIC_ASPECT",
            section: rubricSection.heading,
            line: row.line,
            message: `Duplicate rubric aspect "${aspect}".`,
          });
        }
        seenAspects.add(aspect);

        const rawStatus = stripBackticks(
          row.cells[rubricTable.statusCol] ?? "",
        ).toLowerCase();
        const parsedRubricStatus = RubricStatusSchema.safeParse(rawStatus);
        let rowStatus: RubricStatus | undefined;
        if (parsedRubricStatus.success) {
          rowStatus = parsedRubricStatus.data;
        } else {
          pushIssue(errors, warnings, {
            severity: "error",
            code: "INVALID_RUBRIC_STATUS",
            section: rubricSection.heading,
            line: row.line,
            message: `Invalid rubric status "${rawStatus}" for "${aspect}". Expected pass|concern|n/a.`,
          });
        }

        const rationale = row.cells[rubricTable.rationaleCol] ?? "";
        if (!isNonEmptyCell(rationale)) {
          pushIssue(errors, warnings, {
            severity: "error",
            code: "EMPTY_RUBRIC_RATIONALE",
            section: rubricSection.heading,
            line: row.line,
            message: `Rubric aspect "${aspect}" requires a non-empty rationale.`,
          });
        }

        if (rowStatus === "concern") {
          const findingsCell =
            rubricTable.findingsCol !== -1
              ? (row.cells[rubricTable.findingsCol] ?? "")
              : "";
          concernRows.push({
            aspect,
            rowText: `${findingsCell} ${rationale}`,
            line: row.line,
          });
        }
      }

      for (const requiredAspect of DESIGN_DOC_RUBRIC_ASPECTS) {
        if (!seenAspects.has(requiredAspect)) {
          pushIssue(errors, warnings, {
            severity: "error",
            code: "MISSING_RUBRIC_ASPECT",
            section: rubricSection.heading,
            line: rubricSection.startLine,
            message: `Rubric table is missing required aspect "${requiredAspect}".`,
          });
        }
      }
    }
  }

  for (const concern of concernRows) {
    const referencedFindingIds = [...concern.rowText.matchAll(/\b(F\d+)\b/gi)]
      .map((m) => (m[1] ?? "").toUpperCase())
      .filter((id) => findingIds.has(id));
    const linkedByAspectMention = parsedFindings.some((f) =>
      f.rawText.toLowerCase().includes(concern.aspect),
    );
    if (referencedFindingIds.length === 0 && !linkedByAspectMention) {
      pushIssue(errors, warnings, {
        severity: "error",
        code: "UNLINKED_RUBRIC_CONCERN",
        line: concern.line,
        message: `Rubric aspect "${concern.aspect}" has status "concern" but is not linked to any parsed finding.`,
        hint: `Add a concrete finding (e.g., F1 with severity blocking|high|medium|low) under "## Findings" and reference its ID or "${concern.aspect}".`,
      });
    }
  }

  const highOrBlockingCount = parsedFindings.filter(
    (f) => f.severity === "blocking" || f.severity === "high",
  ).length;

  if (verdict === "approve" && highOrBlockingCount > 0) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "VERDICT_CONFLICTS_WITH_FINDINGS",
      line: 1,
      message: `Verdict cannot be "approve" while ${highOrBlockingCount} blocking/high finding(s) exist.`,
      hint: "Change verdict to `revise` or `block`, or downgrade resolved findings.",
    });
  }

  if (verdict === "block" && highOrBlockingCount === 0) {
    pushIssue(errors, warnings, {
      severity: "error",
      code: "BLOCK_REQUIRES_HIGH_FINDING",
      line: 1,
      message:
        'Verdict "block" requires at least one finding with severity `blocking` or `high`.',
    });
  }

  return {
    valid: errors.length === 0,
    ...(verdict !== undefined ? { verdict } : {}),
    ...(docPath !== undefined && docPath.length > 0 ? { docPath } : {}),
    docSha256: expectedHash,
    errors,
    warnings,
  };
}
