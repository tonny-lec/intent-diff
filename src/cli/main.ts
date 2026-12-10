#!/usr/bin/env node

import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { ZodError } from "zod";
import {
  computeBriefHash,
  getBriefJsonSchema,
} from "../domain/brief-schema.js";
import {
  extractBundleFromHtml,
  type HtmlBundle,
} from "../domain/bundle-schema.js";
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
  readTextFile,
  writeTextFile,
  writeTextFileAtomic,
} from "../infra/fs.js";
import { extractDiffPacketFromGit } from "../infra/git.js";
import { renderHtmlReport } from "../render/html-renderer.js";

const VERSION = "0.2.0";

const HELP_TEXT = `intent-diff v${VERSION}

Usage:
  intent-diff extract [--base <ref>] [--working-tree] [--cwd <dir>] [--out <path>] [--worksheet <path>]
  intent-diff validate-brief --packet <path> --brief <path> [--json]
  intent-diff build --packet <path> --brief <path> [--out <path>]
  intent-diff unpack --html <path> [--out <path>]
  intent-diff validate-review --html <path> --review <path> [--json]
  intent-diff merge-review --html <path> --review <path> [--out <path>]
  intent-diff schema [--kind brief|review] [--out <path>]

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

function readBundleFromHtmlPath(htmlPath: string): HtmlBundle {
  const html = readTextFile(resolve(htmlPath));
  return extractBundleFromHtml(html);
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
    const worksheet = generateBriefWorksheet(packet);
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
  const html = renderHtmlReport(packet, result.brief, briefHash);
  if (values.out !== undefined) {
    const outPath = resolve(values.out);
    writeTextFileAtomic(outPath, html);
    process.stdout.write(`${outPath}\n`);
  } else {
    process.stdout.write(html);
  }
  return 0;
}

function handleUnpack(args: readonly string[]): void {
  const { values } = parseArgs({
    args: [...args],
    options: {
      html: { type: "string" },
      out: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.html === undefined) {
    throw new CliUsageError("unpack requires --html <path>.");
  }

  const bundle = readBundleFromHtmlPath(values.html);
  // Intentionally omit any prior bundle.review to prevent anchoring bias in re-reviews.
  const unpacked = {
    schemaVersion: "2.0" as const,
    packet: bundle.packet,
    brief: bundle.brief,
    briefHash: bundle.briefHash,
    worksheet: generateReviewWorksheet(
      bundle.packet,
      bundle.brief,
      bundle.briefHash,
    ),
  };

  const serialized = `${JSON.stringify(unpacked, null, 2)}\n`;
  if (values.out !== undefined) {
    const outPath = resolve(values.out);
    writeTextFile(outPath, serialized);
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

  const bundle = readBundleFromHtmlPath(values.html);
  const rawReview = readJsonFile(resolve(values.review));
  const result = validateIndependentReview(
    bundle.packet,
    bundle.brief,
    bundle.briefHash,
    rawReview,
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
  const bundle = readBundleFromHtmlPath(htmlPath);
  const rawReview = readJsonFile(resolve(values.review));
  const result = validateIndependentReview(
    bundle.packet,
    bundle.brief,
    bundle.briefHash,
    rawReview,
  );

  if (!result.ok) {
    process.stderr.write(
      `Validation failed (${result.issues.length} issue(s)):\n${formatValidationIssues(result.issues)}\n`,
    );
    return 1;
  }

  const mergedHtml = renderHtmlReport(
    bundle.packet,
    bundle.brief,
    bundle.briefHash,
    result.review,
  );
  const targetPath = values.out !== undefined ? resolve(values.out) : htmlPath;
  writeTextFileAtomic(targetPath, mergedHtml);
  process.stdout.write(`${targetPath}\n`);
  return 0;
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
  } else {
    throw new CliUsageError(
      `Unknown schema kind "${values.kind}". Expected "brief" or "review".`,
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

function main(): number {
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
  const exitCode = main();
  process.exitCode = exitCode;
} catch (err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Error: ${msg}\n`);
  process.exitCode = 1;
}
