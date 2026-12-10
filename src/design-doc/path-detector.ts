import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { DetectPathResult } from "./types.js";

const EXISTING_DESIGN_DIRS = [
  "docs/design-docs",
  "docs/design",
  "docs/designs",
  "docs/rfc",
  "docs/rfcs",
  ".design-docs",
] as const;

const DOC_SITE_FILES = [
  ".vitepress",
  "docs/.vitepress",
  "docusaurus.config.js",
  "docusaurus.config.ts",
  "docusaurus.config.mjs",
  "mkdocs.yml",
  "mkdocs.yaml",
  "docs/conf.py",
  "book.toml",
  ".gitbook.yaml",
  "mint.json",
  "docs.json",
] as const;

const DOC_SITE_PACKAGES = [
  "vitepress",
  "@docusaurus/core",
  "@astrojs/starlight",
  "nextra",
] as const;

export function sanitizeSlug(rawSlug: string): string {
  const cleaned = rawSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned : "design-doc";
}

function formatDateYmd(dateOverride?: string): string {
  if (dateOverride !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOverride)) {
      throw new Error(
        `Invalid --date "${dateOverride}". Expected YYYY-MM-DD format.`,
      );
    }
    return dateOverride;
  }
  return new Date().toISOString().slice(0, 10);
}

function detectDocSiteSignals(repoRoot: string): string[] {
  const signals: string[] = [];

  for (const candidate of DOC_SITE_FILES) {
    if (existsSync(join(repoRoot, candidate))) {
      signals.push(candidate);
    }
  }

  const pkgPath = join(repoRoot, "package.json");
  if (existsSync(pkgPath)) {
    try {
      const raw = JSON.parse(readFileSync(pkgPath, "utf8")) as Record<
        string,
        unknown
      >;
      const deps = {
        ...(typeof raw.dependencies === "object" && raw.dependencies !== null
          ? (raw.dependencies as Record<string, unknown>)
          : {}),
        ...(typeof raw.devDependencies === "object" &&
        raw.devDependencies !== null
          ? (raw.devDependencies as Record<string, unknown>)
          : {}),
      };
      for (const pkgName of DOC_SITE_PACKAGES) {
        if (Object.hasOwn(deps, pkgName)) {
          signals.push(`package.json:${pkgName}`);
        }
      }
    } catch {
      // Ignore invalid package.json in target repo
    }
  }

  return signals;
}

function resolveGitHeadShort(repoRoot: string): string | undefined {
  try {
    const out = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    return /^[0-9a-f]{7,40}$/i.test(out) ? out : undefined;
  } catch {
    return undefined;
  }
}

/** Detects safe Design Doc output directory, doc-site publication risks, and current git HEAD commit. */
export function detectDesignDocPath(
  cwd: string,
  slug: string,
  dateOverride?: string,
): DetectPathResult {
  const repoRoot = resolve(cwd);
  const safeSlug = sanitizeSlug(slug);
  const dateStr = formatDateYmd(dateOverride);
  const fileName = `${dateStr}-${safeSlug}.md`;

  const existingDir = EXISTING_DESIGN_DIRS.find((dir) =>
    existsSync(join(repoRoot, dir)),
  );
  const docSiteSignals = detectDocSiteSignals(repoRoot);
  const docSiteDetected = docSiteSignals.length > 0;
  const baseCommit = resolveGitHeadShort(repoRoot);

  let recommendedDir: string;
  let warning: string | undefined;

  if (existingDir !== undefined) {
    recommendedDir = existingDir;
    if (existingDir.startsWith("docs/") && docSiteDetected) {
      warning = `Existing directory "${existingDir}" is under docs/ while public doc-site signals were detected (${docSiteSignals.join(", ")}). Exclude "${existingDir}" from doc builds or move internal design docs to ".design-docs/".`;
    }
  } else if (docSiteDetected) {
    recommendedDir = ".design-docs";
    warning = `Public doc-site signals detected (${docSiteSignals.join(", ")}). Defaulting to ".design-docs/" instead of "docs/design-docs/" to avoid accidentally publishing internal design docs.`;
  } else {
    recommendedDir = "docs/design-docs";
  }

  const suggestedPath = `${recommendedDir}/${fileName}`;

  return {
    recommendedDir,
    ...(existingDir !== undefined ? { existingDir } : {}),
    docSiteDetected,
    docSiteSignals,
    suggestedPath,
    ...(baseCommit !== undefined ? { baseCommit } : {}),
    ...(warning !== undefined ? { warning } : {}),
  };
}
