#!/usr/bin/env node

import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { ZodError } from "zod";
import type { DiffPacket } from "../domain/diff-types.js";
import { parseDiffPacket } from "../domain/packet-schema.js";
import { getReviewJsonSchema } from "../domain/review-schema.js";
import { type ValidationIssue, validateReview } from "../domain/validator.js";
import { readJsonFile, writeTextFile } from "../infra/fs.js";
import { extractDiffPacketFromGit } from "../infra/git.js";
import { renderHtmlReport } from "../render/html-renderer.js";

const VERSION = "0.1.0";

const HELP_TEXT = `intent-diff v${VERSION}

Usage:
  intent-diff extract [--base <ref>] [--working-tree] [--cwd <dir>] [--out <path>]
  intent-diff validate --packet <path> --review <path> [--json]
  intent-diff build --packet <path> --review <path> [--out <path>]
  intent-diff schema [--out <path>]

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

function handleExtract(args: readonly string[]): void {
  const { values } = parseArgs({
    args: [...args],
    options: {
      base: { type: "string" },
      "working-tree": { type: "boolean", default: false },
      cwd: { type: "string" },
      out: { type: "string" },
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
}

function handleValidate(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      packet: { type: "string" },
      review: { type: "string" },
      json: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.packet === undefined || values.review === undefined) {
    throw new CliUsageError(
      "validate requires both --packet <path> and --review <path>.",
    );
  }

  const packet = readPacketAtBoundary(values.packet);
  const rawReview = readJsonFile(resolve(values.review));
  const result = validateReview(packet, rawReview);

  if (result.ok) {
    if (values.json) {
      process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
    } else {
      process.stdout.write("OK\n");
    }
    return 0;
  }

  if (values.json) {
    process.stdout.write(
      `${JSON.stringify({ ok: false, issues: result.issues }, null, 2)}\n`,
    );
  } else {
    process.stderr.write(
      `Validation failed (${result.issues.length} issue(s)):\n${formatValidationIssues(result.issues)}\n`,
    );
  }
  return 1;
}

function handleBuild(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      packet: { type: "string" },
      review: { type: "string" },
      out: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.packet === undefined || values.review === undefined) {
    throw new CliUsageError(
      "build requires both --packet <path> and --review <path>.",
    );
  }

  const packet = readPacketAtBoundary(values.packet);
  const rawReview = readJsonFile(resolve(values.review));
  const result = validateReview(packet, rawReview);

  if (!result.ok) {
    process.stderr.write(
      `Validation failed (${result.issues.length} issue(s)):\n${formatValidationIssues(result.issues)}\n`,
    );
    return 1;
  }

  const html = renderHtmlReport(packet, result.review);
  if (values.out !== undefined) {
    const outPath = resolve(values.out);
    writeTextFile(outPath, html);
    process.stdout.write(`${outPath}\n`);
  } else {
    process.stdout.write(html);
  }
  return 0;
}

function handleSchema(args: readonly string[]): void {
  const { values } = parseArgs({
    args: [...args],
    options: {
      out: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  const serialized = `${JSON.stringify(getReviewJsonSchema(), null, 2)}\n`;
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
    case "validate":
      return handleValidate(subArgs);
    case "build":
      return handleBuild(subArgs);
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
