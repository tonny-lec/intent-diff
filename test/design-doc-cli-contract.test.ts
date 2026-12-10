import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { z } from "zod";

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, "../..");
const AUTHOR_BUNDLE_PATH = resolve(
  REPO_ROOT,
  "skills/design-doc/scripts/design-doc.mjs",
);
const REVIEW_BUNDLE_PATH = resolve(
  REPO_ROOT,
  "skills/design-doc-review/scripts/design-doc.mjs",
);
const AUTHOR_SKILL_MD_PATH = resolve(REPO_ROOT, "skills/design-doc/SKILL.md");
const REVIEW_SKILL_MD_PATH = resolve(
  REPO_ROOT,
  "skills/design-doc-review/SKILL.md",
);
const PACKAGE_JSON_PATH = resolve(REPO_ROOT, "package.json");

describe("design-doc skill and bundle contracts", () => {
  it("keeps both design-doc skill bundles in sync with src/cli/design-doc.ts", async () => {
    const buildResult = await esbuild.build({
      entryPoints: [resolve(REPO_ROOT, "src/cli/design-doc.ts")],
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      write: false,
    });

    const expectedBundle = buildResult.outputFiles[0]?.text;
    assert.ok(expectedBundle, "esbuild produced no output");
    for (const bundlePath of [AUTHOR_BUNDLE_PATH, REVIEW_BUNDLE_PATH]) {
      const committedBundle = readFileSync(bundlePath, "utf8");
      assert.equal(
        committedBundle,
        expectedBundle,
        `Bundled CLI at ${bundlePath} is stale; run: npm run bundle:skill`,
      );
    }
  });

  it("runs standalone outside the repository without node_modules", () => {
    const workRoot = mkdtempSync(join(tmpdir(), "design-doc-standalone-"));
    const standaloneCli = join(workRoot, "design-doc.mjs");

    try {
      copyFileSync(AUTHOR_BUNDLE_PATH, standaloneCli);
      const pkg = z
        .object({ version: z.string().min(1) })
        .parse(JSON.parse(readFileSync(PACKAGE_JSON_PATH, "utf8")) as unknown);

      const versionRes = spawnSync(
        process.execPath,
        [standaloneCli, "--version"],
        { cwd: workRoot, encoding: "utf8" },
      );
      assert.equal(versionRes.status, 0, versionRes.stderr);
      assert.equal(versionRes.stdout.trim(), pkg.version);

      const docPath = join(workRoot, "sample.md");
      const docContent = [
        "---",
        'title: "Standalone Check"',
        "mode: light",
        "status: draft",
        "updated: 2026-12-10",
        "---",
        "",
        "## Goal & Context",
        "Keep CLI standalone.",
        "",
        "## Non-Goals",
        "- No HTML renderer.",
        "",
        "## Proposed Design",
        "- Validate Markdown deterministically.",
        "",
        "## Alternatives Considered",
        "### Alternative A: Manual Checklist",
        "- Rejected because manual checks miss broken links and TBD omissions; revisit if zero automation is desired.",
        "",
        "## Concerns & Risks",
        "### Residual Risks",
        "- Regex heading heuristics could miss unusual titles.",
        "",
        "### Help Wanted",
        "- None at this time; asking reviewers to sanity-check aliases.",
        "",
        "## Undecided / TBD",
        "No undecided items — all standalone CLI options are fixed in this doc.",
        "",
        "## Verification & Acceptance",
        "- Run validate and validate-review via bundled CLI.",
      ].join("\n");
      writeFileSync(docPath, docContent, "utf8");

      const detectRes = spawnSync(
        process.execPath,
        [
          standaloneCli,
          "detect-path",
          "--slug",
          "demo",
          "--cwd",
          workRoot,
          "--json",
        ],
        { cwd: workRoot, encoding: "utf8" },
      );
      assert.equal(detectRes.status, 0, detectRes.stderr);
      const detected = JSON.parse(detectRes.stdout) as {
        suggestedPath: string;
      };
      assert.match(
        detected.suggestedPath,
        /docs\/design-docs\/\d{4}-\d{2}-\d{2}-demo\.md/,
      );

      const validateRes = spawnSync(
        process.execPath,
        [
          standaloneCli,
          "validate",
          "--doc",
          docPath,
          "--cwd",
          workRoot,
          "--json",
        ],
        { cwd: workRoot, encoding: "utf8" },
      );
      assert.equal(validateRes.status, 0, validateRes.stderr);

      const hashRes = spawnSync(
        process.execPath,
        [standaloneCli, "hash", "--doc", docPath],
        { cwd: workRoot, encoding: "utf8" },
      );
      assert.equal(hashRes.status, 0, hashRes.stderr);
      const sha = hashRes.stdout.trim();
      assert.match(sha, /^[0-9a-f]{64}$/);

      const reviewPath = join(workRoot, "sample.review.md");
      const reviewContent = [
        "---",
        `doc: "${docPath}"`,
        `doc_sha256: "${sha}"`,
        "verdict: approve",
        "reviewed: 2026-12-10",
        "---",
        "",
        "## Summary",
        "Clean standalone contract.",
        "",
        "## 6-Aspect Rubric",
        "| Aspect | Status | Rationale | Findings |",
        "| :--- | :--- | :--- | :--- |",
        "| `problem-and-scope` | pass | Clear scope. | - |",
        "| `alternatives-depth` | pass | Clear alternative and revisit trigger. | - |",
        "| `concerns-honesty` | pass | Residual risk and question included. | - |",
        "| `undecided-hygiene` | pass | Explicit rationale for zero TBD items. | - |",
        "| `agent-shared-ground` | pass | Clear boundaries and verification command. | - |",
        "| `codebase-grounding` | pass | No invalid paths referenced. | - |",
        "",
        "## Findings",
        "No findings.",
      ].join("\n");
      writeFileSync(reviewPath, reviewContent, "utf8");

      const valReviewRes = spawnSync(
        process.execPath,
        [
          standaloneCli,
          "validate-review",
          "--doc",
          docPath,
          "--review",
          reviewPath,
          "--json",
        ],
        { cwd: workRoot, encoding: "utf8" },
      );
      assert.equal(valReviewRes.status, 0, valReviewRes.stderr);
    } finally {
      rmSync(workRoot, { recursive: true, force: true });
    }
  });

  it("keeps design-doc SKILL.md and references aligned with CLI flags and files", () => {
    const authorMd = readFileSync(AUTHOR_SKILL_MD_PATH, "utf8");
    for (const token of [
      "scripts/design-doc.mjs",
      "detect-path",
      "validate",
      "--slug",
      "--cwd",
      "--date",
      "--doc",
      "--json",
      "references/template-light.md",
      "references/template-standard.md",
      "references/quality-principles.md",
    ]) {
      assert.ok(
        authorMd.includes(token),
        `design-doc SKILL.md is missing expected reference: ${token}`,
      );
    }

    for (const relRef of [
      "references/template-light.md",
      "references/template-standard.md",
      "references/quality-principles.md",
    ]) {
      assert.equal(
        existsSync(resolve(REPO_ROOT, "skills/design-doc", relRef)),
        true,
        `Missing reference file: skills/design-doc/${relRef}`,
      );
    }

    const reviewMd = readFileSync(REVIEW_SKILL_MD_PATH, "utf8");
    for (const token of [
      "scripts/design-doc.mjs",
      "validate",
      "hash",
      "validate-review",
      "--doc",
      "--review",
      "--cwd",
      "--json",
      "references/review-template.md",
    ]) {
      assert.ok(
        reviewMd.includes(token),
        `design-doc-review SKILL.md is missing expected reference: ${token}`,
      );
    }

    assert.equal(
      existsSync(
        resolve(
          REPO_ROOT,
          "skills/design-doc-review/references/review-template.md",
        ),
      ),
      true,
      "Missing reference file: skills/design-doc-review/references/review-template.md",
    );
  });
});
