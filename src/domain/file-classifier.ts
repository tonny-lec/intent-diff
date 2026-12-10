import type { FileCategory } from "./diff-types.js";

export interface FileClassificationInput {
  readonly path: string;
  readonly isBinary: boolean;
}

export interface FileClassificationResult {
  readonly category: FileCategory;
  readonly reason: string;
}

const LOCKFILE_BASENAMES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "Cargo.lock",
  "Gemfile.lock",
  "poetry.lock",
  "uv.lock",
  "composer.lock",
  "go.sum",
  "Podfile.lock",
  "flake.lock",
]);

const DOC_EXTENSIONS = [".md", ".mdx", ".rst", ".adoc", ".txt"] as const;

const DOC_BASENAMES = new Set([
  "README",
  "LICENSE",
  "CHANGELOG",
  "CONTRIBUTING",
]);

const GENERATED_SUFFIXES = [
  ".snap",
  ".min.js",
  ".min.css",
  ".map",
  ".pb.go",
  ".pb.ts",
] as const;

const GENERATED_DIR_PREFIXES = ["dist/", "build/", "coverage/"] as const;

function getBasename(filePath: string): string {
  const slashIndex = filePath.lastIndexOf("/");
  return slashIndex === -1 ? filePath : filePath.slice(slashIndex + 1);
}

function isGeneratedOrSnapshot(
  normalizedPath: string,
  basename: string,
): boolean {
  for (const prefix of GENERATED_DIR_PREFIXES) {
    if (
      normalizedPath.startsWith(prefix) ||
      normalizedPath.includes(`/${prefix}`)
    ) {
      return true;
    }
  }

  for (const suffix of GENERATED_SUFFIXES) {
    if (basename.endsWith(suffix)) {
      return true;
    }
  }

  return basename.includes(".generated.") || basename.includes(".gen.");
}

function isDocumentation(basename: string): boolean {
  const lower = basename.toLowerCase();
  for (const ext of DOC_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      return true;
    }
  }

  const dotIndex = basename.indexOf(".");
  const stem = dotIndex === -1 ? basename : basename.slice(0, dotIndex);
  return DOC_BASENAMES.has(stem.toUpperCase());
}

/** Classifies a changed file into code, doc, or mechanical using deterministic rules. */
export function classifyFile(
  input: FileClassificationInput,
): FileClassificationResult {
  if (input.isBinary) {
    return { category: "mechanical", reason: "binary" };
  }

  const normalizedPath = input.path.replaceAll("\\", "/");
  const basename = getBasename(normalizedPath);

  if (LOCKFILE_BASENAMES.has(basename)) {
    return { category: "mechanical", reason: "lockfile" };
  }

  if (isGeneratedOrSnapshot(normalizedPath, basename)) {
    return { category: "mechanical", reason: "generated-or-snapshot" };
  }

  if (isDocumentation(basename)) {
    return { category: "doc", reason: "documentation" };
  }

  return { category: "code", reason: "source-code" };
}
