#!/usr/bin/env node

import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { computeCanonicalSha256 } from "../design-doc/markdown-parser.js";
import { detectDesignDocPath } from "../design-doc/path-detector.js";
import type { DesignDocIssue } from "../design-doc/types.js";
import {
  validateDesignDoc,
  validateDesignDocReview,
} from "../design-doc/validator.js";
import { readTextFile } from "../infra/fs.js";

const VERSION = "0.3.0";

const HELP_TEXT = `design-doc v${VERSION}

Usage:
  design-doc detect-path --slug <slug> [--cwd <dir>] [--date <YYYY-MM-DD>] [--json]
  design-doc validate --doc <path> [--cwd <dir>] [--json]
  design-doc hash --doc <path>
  design-doc validate-review --doc <path> --review <path> [--json]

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

function requireOption(value: string | undefined, flagName: string): string {
  if (value === undefined || value.trim().length === 0) {
    throw new CliUsageError(`Missing required option ${flagName}.`);
  }
  return value;
}

function formatIssue(issue: DesignDocIssue): string {
  const sev = issue.severity === "error" ? "ERROR" : "WARN";
  const locParts: string[] = [];
  if (issue.section !== undefined) {
    locParts.push(issue.section);
  }
  if (issue.line !== undefined) {
    locParts.push(`line ${issue.line}`);
  }
  const location = locParts.length > 0 ? ` (${locParts.join(" / ")})` : "";
  const hint = issue.hint !== undefined ? `\n    hint: ${issue.hint}` : "";
  return `  [${sev}] [${issue.code}]${location}: ${issue.message}${hint}`;
}

function handleDetectPath(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      slug: { type: "string" },
      cwd: { type: "string" },
      date: { type: "string" },
      json: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  const slug = requireOption(values.slug, "--slug");
  const cwd = values.cwd !== undefined ? resolve(values.cwd) : process.cwd();
  const result = detectDesignDocPath(cwd, slug, values.date);

  if (values.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    process.stdout.write(`Recommended path: ${result.suggestedPath}\n`);
    process.stdout.write(`Directory: ${result.recommendedDir}\n`);
    if (result.baseCommit !== undefined) {
      process.stdout.write(`Base commit: ${result.baseCommit}\n`);
    }
    if (result.warning !== undefined) {
      process.stdout.write(`Warning: ${result.warning}\n`);
    }
  }
  return 0;
}

function handleValidate(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      doc: { type: "string" },
      cwd: { type: "string" },
      json: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  const docArg = requireOption(values.doc, "--doc");
  const docPath = resolve(docArg);
  const markdown = readTextFile(docPath);
  const cwd = values.cwd !== undefined ? resolve(values.cwd) : process.cwd();

  const result = validateDesignDoc(markdown, { cwd, docPath });

  if (values.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    const modeLabel = result.mode ?? "unknown";
    const statusLabel = result.status ?? "unknown";
    process.stdout.write(
      `Design Doc (${modeLabel}, ${statusLabel}, ${result.lineCount} lines): ${result.valid ? "VALID" : "INVALID"}\n`,
    );
    for (const issue of [...result.errors, ...result.warnings]) {
      process.stdout.write(`${formatIssue(issue)}\n`);
    }
  }

  return result.valid ? 0 : 1;
}

function handleHash(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      doc: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  const docArg = requireOption(values.doc, "--doc");
  const markdown = readTextFile(resolve(docArg));
  process.stdout.write(`${computeCanonicalSha256(markdown)}\n`);
  return 0;
}

function handleValidateReview(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      doc: { type: "string" },
      review: { type: "string" },
      json: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  const docArg = requireOption(values.doc, "--doc");
  const reviewArg = requireOption(values.review, "--review");
  const docPath = resolve(docArg);
  const reviewPath = resolve(reviewArg);

  const docMarkdown = readTextFile(docPath);
  const reviewMarkdown = readTextFile(reviewPath);

  const result = validateDesignDocReview(reviewMarkdown, {
    docMarkdown,
    docPath,
  });

  if (values.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    const verdictLabel = result.verdict ?? "unknown";
    process.stdout.write(
      `Design Doc Review (verdict: ${verdictLabel}): ${result.valid ? "VALID" : "INVALID"}\n`,
    );
    for (const issue of [...result.errors, ...result.warnings]) {
      process.stdout.write(`${formatIssue(issue)}\n`);
    }
  }

  return result.valid ? 0 : 1;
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
    case "detect-path":
      return handleDetectPath(subArgs);
    case "validate":
      return handleValidate(subArgs);
    case "hash":
      return handleHash(subArgs);
    case "validate-review":
      return handleValidateReview(subArgs);
    default:
      throw new CliUsageError(
        `Unknown subcommand "${first}". Run "design-doc --help" for usage.`,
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
