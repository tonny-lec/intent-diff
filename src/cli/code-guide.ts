#!/usr/bin/env node

import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { ZodError } from "zod";
import { extractCodeGuidePacket } from "../code-guide/extractor.js";
import {
  generateCodeGuideWorksheet,
  getCodeGuideJsonSchema,
} from "../code-guide/guide-schema.js";
import { renderCodeGuideHtml } from "../code-guide/html-renderer.js";
import {
  type CodeGuidePacket,
  parseCodeGuidePacket,
} from "../code-guide/packet-schema.js";
import {
  type CodeGuideValidationIssue,
  validateCodeGuide,
} from "../code-guide/validator.js";
import {
  readJsonFile,
  writeTextFile,
  writeTextFileAtomic,
} from "../infra/fs.js";

const VERSION = "0.3.0";

const HELP_TEXT = `code-guide v${VERSION}

Usage:
  code-guide extract --file <path> [--cwd <dir>] [--focus <symbol|start-end>] [--lang ja|en] [--out <packet.json>] [--worksheet <worksheet.json>]
  code-guide schema [--out <path>]
  code-guide validate --packet <packet.json> --guide <guide.json> [--json]
  code-guide build --packet <packet.json> --guide <guide.json> [--out <html-path>]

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

function readPacketAtBoundary(packetPath: string): CodeGuidePacket {
  const raw = readJsonFile(resolve(packetPath));
  try {
    return parseCodeGuidePacket(raw);
  } catch (err: unknown) {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const location =
        first && first.path.length > 0 ? first.path.join(".") : "$";
      throw new CliUsageError(
        `Invalid CodeGuidePacket in "${packetPath}" at ${location}: ${first?.message ?? err.message}`,
      );
    }
    throw err;
  }
}

function formatIssues(issues: readonly CodeGuideValidationIssue[]): string {
  return issues
    .map((issue) => {
      const hint = issue.hint !== undefined ? `\n    hint: ${issue.hint}` : "";
      return `  [${issue.code}] ${issue.path}: ${issue.message}${hint}`;
    })
    .join("\n");
}

function defaultHtmlOutPath(displayPath: string): string {
  const base = basename(displayPath, extname(displayPath));
  const slug =
    base
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "file";
  return join(tmpdir(), `${slug}-guide.html`);
}

function handleExtract(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      file: { type: "string" },
      cwd: { type: "string" },
      focus: { type: "string" },
      lang: { type: "string" },
      out: { type: "string" },
      worksheet: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  const filePath = requireOption(values.file, "--file");
  const lang = values.lang ?? "ja";
  if (lang !== "ja" && lang !== "en") {
    throw new CliUsageError(`Invalid --lang "${lang}". Expected "ja" or "en".`);
  }

  const packet = extractCodeGuidePacket({
    filePath,
    ...(values.cwd !== undefined ? { cwd: values.cwd } : {}),
    ...(values.focus !== undefined ? { focus: values.focus } : {}),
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
    const worksheet = generateCodeGuideWorksheet(packet, lang);
    writeTextFile(worksheetPath, `${JSON.stringify(worksheet, null, 2)}\n`);
    process.stdout.write(`${worksheetPath}\n`);
  }

  return 0;
}

function handleSchema(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      out: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  const serialized = `${JSON.stringify(getCodeGuideJsonSchema(), null, 2)}\n`;
  if (values.out !== undefined) {
    const outPath = resolve(values.out);
    writeTextFile(outPath, serialized);
    process.stdout.write(`${outPath}\n`);
  } else {
    process.stdout.write(serialized);
  }
  return 0;
}

function handleValidate(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      packet: { type: "string" },
      guide: { type: "string" },
      json: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });

  const packetPath = requireOption(values.packet, "--packet");
  const guidePath = requireOption(values.guide, "--guide");
  const packet = readPacketAtBoundary(packetPath);
  const rawGuide = readJsonFile(resolve(guidePath));
  const result = validateCodeGuide(packet, rawGuide);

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
      `Validation failed (${result.issues.length} issue(s)):\n${formatIssues(result.issues)}\n`,
    );
  }
  return 1;
}

function handleBuild(args: readonly string[]): number {
  const { values } = parseArgs({
    args: [...args],
    options: {
      packet: { type: "string" },
      guide: { type: "string" },
      out: { type: "string" },
    },
    strict: true,
    allowPositionals: false,
  });

  const packetPath = requireOption(values.packet, "--packet");
  const guidePath = requireOption(values.guide, "--guide");
  const packet = readPacketAtBoundary(packetPath);
  const rawGuide = readJsonFile(resolve(guidePath));
  const result = validateCodeGuide(packet, rawGuide);

  if (!result.ok || result.guide === undefined) {
    process.stderr.write(
      `Cannot build HTML; validation failed (${result.issues.length} issue(s)):\n${formatIssues(result.issues)}\n`,
    );
    return 1;
  }

  const outPath =
    values.out !== undefined
      ? resolve(values.out)
      : defaultHtmlOutPath(packet.displayPath);
  const html = renderCodeGuideHtml(packet, result.guide);
  writeTextFileAtomic(outPath, html);
  process.stdout.write(`${outPath}\n`);
  return 0;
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
      return handleExtract(subArgs);
    case "schema":
      return handleSchema(subArgs);
    case "validate":
      return handleValidate(subArgs);
    case "build":
      return handleBuild(subArgs);
    default:
      throw new CliUsageError(
        `Unknown subcommand "${first}". Run "code-guide --help" for usage.`,
      );
  }
}

try {
  process.exitCode = main();
} catch (err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Error: ${msg}\n`);
  process.exitCode = 1;
}
