#!/usr/bin/env node

import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { ZodError, z } from "zod";
import { extractPlan } from "../acceptance/acceptance.js";
import {
  computeBriefHash,
  getBriefJsonSchema,
  hashDocument,
} from "../domain/brief-schema.js";
import type { DiffPacket } from "../domain/diff-types.js";
import { parseDiffPacket } from "../domain/packet-schema.js";
import { getReviewJsonSchema } from "../domain/review-schema.js";
import {
  type ValidationIssue,
  validateAuthorBrief,
  validateIndependentReview,
} from "../domain/validator.js";
import {
  generateBriefWorksheet,
  generateReviewWorksheet,
} from "../domain/worksheet.js";
import {
  readJsonFile,
  writeTextFile,
  writeTextFileAtomic,
} from "../infra/fs.js";
import { extractDiffPacketFromGit } from "../infra/git.js";
import { captureCommand } from "../verification/capture.js";
import { loadVerification, recordImport } from "../verification/records.js";
import { PlanSchema } from "../verification/schema.js";
import {
  readReport,
  reviewEvidence,
  targetHash,
  writeReport,
} from "./reports.js";

const VERSION = "0.3.0";

const HELP_TEXT = `intent-diff v${VERSION}

Usage:
  intent-diff extract [--base <ref>] [--working-tree] [--cwd <dir>] [--out <path>] [--worksheet <path>] [--plan <path>]
      [--acceptance <path> ... | --design-doc <path>] [--baseline <previous-plan>]
  intent-diff capture command --packet <path> --plan <path> --verification <path> --scenario <id>
      [--cwd <dir>] [--timeout-ms <n>] [--save-output] [--tap] -- <program> [args...]
  intent-diff import --plan <path> --verification <path> --scenario <id> [--run <id>]
      [--root <dir> --source <label> --file <id>=<relative-path> ...]
      [--missing <id>=<reason> ...] [--not-run <reason> | --unavailable <reason>]
  intent-diff validate-brief --packet <path> --brief <path> [--plan <path> --verification <path>] [--json]
  intent-diff build --packet <path> --brief <path> [--plan <path> --verification <path>] [--out <path>]
  intent-diff unpack --html <path> [--out <path>] [--assets <directory>]
  intent-diff validate-review --html <path> --review <path> [--json]
  intent-diff merge-review --html <path> --review <path> [--out <path>]
  intent-diff schema [--kind brief|review|plan] [--out <path>]

Options:
  -h, --help      Show this help message
  -v, --version   Show version
`;

class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliUsageError";
  }
}

function readPacketAtBoundary(packetPath: string): DiffPacket {
  const raw = readJsonFile(resolve(packetPath));
  try {
    return parseDiffPacket(raw);
  } catch (err: unknown) {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const location =
        first && first.path.length > 0 ? first.path.join(".") : "$";
      throw new CliUsageError(
        `Invalid DiffPacket in "${packetPath}" at ${location}: ${first?.message ?? err.message}`,
      );
    }
    throw err;
  }
}

function formatValidationIssues(issues: readonly ValidationIssue[]): string {
  return issues
    .map((issue) => {
      const hint = issue.hint !== undefined ? `\n    hint: ${issue.hint}` : "";
      return `  [${issue.code}] ${issue.path}: ${issue.message}${hint}`;
    })
    .join("\n");
}

function emitValidationOutput(
  ok: boolean,
  issues: readonly ValidationIssue[],
  asJson: boolean,
): number {
  if (ok) {
    if (asJson) {
      process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
    } else {
      process.stdout.write("OK\n");
    }
    return 0;
  }

  if (asJson) {
    process.stdout.write(`${JSON.stringify({ ok: false, issues }, null, 2)}\n`);
  } else {
    process.stderr.write(
      `Validation failed (${issues.length} issue(s)):\n${formatValidationIssues(issues)}\n`,
    );
  }
  return 1;
}

function handleExtract(args: readonly string[]): void {
  const { values } = parseArgs({
    args: [...args],
    options: {
      base: { type: "string" },
      "working-tree": { type: "boolean", default: false },
      cwd: { type: "string" },
      out: { type: "string" },
      worksheet: { type: "string" },
      plan: { type: "string" },
      acceptance: { type: "string", multiple: true },
      "design-doc": { type: "string" },
      baseline: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  const cwd = resolve(values.cwd ?? process.cwd());
  const packet = extractDiffPacketFromGit({
    cwd,
    ...(values.base !== undefined ? { baseRef: values.base } : {}),
    includeWorkingTree: values["working-tree"],
  });

  if (
    !values.plan &&
    (values.acceptance || values["design-doc"] || values.baseline)
  )
    throw new CliUsageError("Use --plan to save acceptance inputs");
  const plan = values.plan
    ? extractPlan(packet, {
        cwd,
        acceptance: values.acceptance,
        designDoc: values["design-doc"],
        baseline: values.baseline,
      })
    : undefined;
  if (values.plan && plan)
    writeTextFileAtomic(
      resolve(values.plan),
      `${JSON.stringify(plan, null, 2)}\n`,
    );
  const serialized = `${JSON.stringify(packet, null, 2)}\n`;
  if (values.out !== undefined) {
    const outPath = resolve(values.out);
    writeTextFile(outPath, serialized);
    process.stdout.write(`${outPath}\n`);
  } else {
    process.stdout.write(serialized);
  }

  if (values.worksheet !== undefined) {
    const worksheetPath = resolve(values.worksheet);
    const worksheet = generateBriefWorksheet(packet, plan?.acceptance);
    writeTextFile(worksheetPath, `${JSON.stringify(worksheet, null, 2)}\n`);
    process.stdout.write(`${worksheetPath}\n`);
  }
}

function handleValidateBrief(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      packet: { type: "string" },
      brief: { type: "string" },
      plan: { type: "string" },
      verification: { type: "string" },
      json: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.packet === undefined || values.brief === undefined) {
    throw new CliUsageError(
      "validate-brief requires both --packet <path> and --brief <path>.",
    );
  }

  const packet = readPacketAtBoundary(values.packet);
  const rawBrief = readJsonFile(resolve(values.brief));
  const result = validateAuthorBrief(packet, rawBrief);
  if (result.ok) {
    try {
      loadVerification(packet, result.brief, values.plan, values.verification);
    } catch (err) {
      return emitValidationOutput(
        false,
        [
          {
            code: "INVALID_VERIFICATION",
            path: "verification",
            message:
              err instanceof Error ? err.message : "Invalid verification",
          },
        ],
        values.json,
      );
    }
  }
  return emitValidationOutput(
    result.ok,
    result.ok ? [] : result.issues,
    values.json,
  );
}

function handleBuild(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      packet: { type: "string" },
      brief: { type: "string" },
      plan: { type: "string" },
      verification: { type: "string" },
      out: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.packet === undefined || values.brief === undefined) {
    throw new CliUsageError(
      "build requires both --packet <path> and --brief <path>.",
    );
  }

  const packet = readPacketAtBoundary(values.packet);
  const rawBrief = readJsonFile(resolve(values.brief));
  const result = validateAuthorBrief(packet, rawBrief);

  if (!result.ok) {
    process.stderr.write(
      `Validation failed (${result.issues.length} issue(s)):\n${formatValidationIssues(result.issues)}\n`,
    );
    return 1;
  }

  const briefHash = computeBriefHash(result.brief);
  const verification = loadVerification(
    packet,
    result.brief,
    values.plan,
    values.verification,
  );
  const common = { packet, brief: result.brief, briefHash };
  writeReport(
    verification
      ? {
          schemaVersion: "2.1",
          ...common,
          verification,
          verificationHash: hashDocument(verification),
          previousReviews: [],
        }
      : { schemaVersion: "2.0", ...common },
    values.out,
    values.verification,
  );
  return 0;
}

function handleUnpack(args: readonly string[]): void {
  const { values } = parseArgs({
    args: [...args],
    options: {
      html: { type: "string" },
      assets: { type: "string" },
      out: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.html === undefined) {
    throw new CliUsageError("unpack requires --html <path>.");
  }

  if (values.out && resolve(values.out) === resolve(values.html))
    throw new CliUsageError("Unpack output must differ from the input HTML");
  const bundle = readReport(values.html);
  // Intentionally omit any prior bundle.review to prevent anchoring bias in re-reviews.
  const unpacked = {
    schemaVersion: bundle.schemaVersion,
    ...(bundle.schemaVersion === "2.1"
      ? {
          verification: reviewEvidence(bundle, values.html, values.assets),
          verificationHash: bundle.verificationHash,
        }
      : {}),
    packet: bundle.packet,
    brief: bundle.brief,
    briefHash: bundle.briefHash,
    worksheet: generateReviewWorksheet(
      bundle.packet,
      bundle.brief,
      bundle.briefHash,
      targetHash(bundle),
      bundle.schemaVersion === "2.1" ? bundle.verification : undefined,
    ),
  };

  const serialized = `${JSON.stringify(unpacked, null, 2)}\n`;
  if (values.out !== undefined) {
    const outPath = resolve(values.out);
    writeTextFileAtomic(outPath, serialized);
    process.stdout.write(`${outPath}\n`);
  } else {
    process.stdout.write(serialized);
  }
}

function handleValidateReview(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      html: { type: "string" },
      review: { type: "string" },
      json: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.html === undefined || values.review === undefined) {
    throw new CliUsageError(
      "validate-review requires both --html <path> and --review <path>.",
    );
  }

  const bundle = readReport(values.html);
  const rawReview = readJsonFile(resolve(values.review));
  const result = validateIndependentReview(
    bundle.packet,
    bundle.brief,
    bundle.briefHash,
    rawReview,
    targetHash(bundle),
  );

  return emitValidationOutput(
    result.ok,
    result.ok ? [] : result.issues,
    values.json,
  );
}

function handleMergeReview(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      html: { type: "string" },
      review: { type: "string" },
      out: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.html === undefined || values.review === undefined) {
    throw new CliUsageError(
      "merge-review requires both --html <path> and --review <path>.",
    );
  }

  const htmlPath = resolve(values.html);
  const bundle = readReport(htmlPath);
  const rawReview = readJsonFile(resolve(values.review));
  const result = validateIndependentReview(
    bundle.packet,
    bundle.brief,
    bundle.briefHash,
    rawReview,
    targetHash(bundle),
  );

  if (!result.ok) {
    process.stderr.write(
      `Validation failed (${result.issues.length} issue(s)):\n${formatValidationIssues(result.issues)}\n`,
    );
    return 1;
  }

  writeReport(
    { ...bundle, review: result.review },
    values.out ?? htmlPath,
    htmlPath,
    true,
  );
  return 0;
}

async function handleCapture(args: readonly string[]) {
  const delimiter = args.indexOf("--");
  if (args[0] !== "command" || delimiter < 1 || !args[delimiter + 1])
    throw new CliUsageError(
      "Use capture command [options] -- <program> [args...]",
    );
  const { values } = parseArgs({
    args: args.slice(1, delimiter),
    options: {
      packet: { type: "string" },
      plan: { type: "string" },
      verification: { type: "string" },
      scenario: { type: "string" },
      cwd: { type: "string" },
      "timeout-ms": { type: "string" },
      "save-output": { type: "boolean" },
      tap: { type: "boolean" },
    },
  });
  const { packet, plan, verification, scenario } = values;
  if (!packet || !plan || !verification || !scenario)
    throw new CliUsageError(
      "capture command requires --packet, --plan, --verification and --scenario",
    );
  const result = await captureCommand(
    readPacketAtBoundary(packet),
    plan,
    verification,
    scenario,
    {
      cwd: resolve(values.cwd ?? process.cwd()),
      argv: args.slice(delimiter + 1),
      timeout: Number(values["timeout-ms"] ?? 120000),
      saveOutput: !!values["save-output"],
      tap: !!values.tap,
    },
  );
  process.stdout.write(`${result.id}\n`);
  return result.ok ? 0 : 1;
}

function handleImport(args: readonly string[]) {
  const { values } = parseArgs({
    args: [...args],
    options: {
      plan: { type: "string" },
      verification: { type: "string" },
      scenario: { type: "string" },
      run: { type: "string" },
      root: { type: "string" },
      source: { type: "string" },
      file: { type: "string", multiple: true },
      missing: { type: "string", multiple: true },
      "not-run": { type: "string" },
      unavailable: { type: "string" },
    },
  });
  const { plan, verification, scenario } = values;
  if (!plan || !verification || !scenario)
    throw new CliUsageError(
      "import requires --plan, --verification and --scenario",
    );
  const id = recordImport({ ...values, plan, verification, scenario });
  process.stdout.write(`${id}\n`);
}
function handleSchema(args: readonly string[]): void {
  const { values } = parseArgs({
    args: [...args],
    options: {
      kind: { type: "string", default: "brief" },
      out: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  let schema: Record<string, unknown>;
  if (values.kind === "brief") {
    schema = getBriefJsonSchema();
  } else if (values.kind === "review") {
    schema = getReviewJsonSchema();
  } else if (values.kind === "plan") {
    schema = z.toJSONSchema(PlanSchema);
  } else {
    throw new CliUsageError(
      `Unknown schema kind "${values.kind}". Expected "brief", "review" or "plan".`,
    );
  }

  const serialized = `${JSON.stringify(schema, null, 2)}\n`;
  if (values.out !== undefined) {
    const outPath = resolve(values.out);
    writeTextFile(outPath, serialized);
    process.stdout.write(`${outPath}\n`);
  } else {
    process.stdout.write(serialized);
  }
}

async function main(): Promise<number> {
  const rawArgs = process.argv.slice(2);
  const first = rawArgs[0];

  if (first === undefined || first === "-h" || first === "--help") {
    process.stdout.write(HELP_TEXT);
    return 0;
  }

  if (first === "-v" || first === "--version") {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  const subArgs = rawArgs.slice(1);

  switch (first) {
    case "capture":
      return handleCapture(subArgs);
    case "import":
      handleImport(subArgs);
      return 0;
    case "extract":
      handleExtract(subArgs);
      return 0;
    case "validate-brief":
      return handleValidateBrief(subArgs);
    case "build":
      return handleBuild(subArgs);
    case "unpack":
      handleUnpack(subArgs);
      return 0;
    case "validate-review":
      return handleValidateReview(subArgs);
    case "merge-review":
      return handleMergeReview(subArgs);
    case "schema":
      handleSchema(subArgs);
      return 0;
    default:
      throw new CliUsageError(
        `Unknown subcommand "${first}". Run "intent-diff --help" for usage.`,
      );
  }
}

try {
  const exitCode = await main();
  process.exitCode = exitCode;
} catch (err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Error: ${msg}\n`);
  process.exitCode = 1;
}
