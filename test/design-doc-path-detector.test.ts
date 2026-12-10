import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  detectDesignDocPath,
  sanitizeSlug,
} from "../src/design-doc/path-detector.js";

describe("design-doc path-detector", () => {
  it("sanitizes slugs into kebab-case", () => {
    assert.equal(sanitizeSlug("Auth Token Refresh!"), "auth-token-refresh");
    assert.equal(sanitizeSlug("___"), "design-doc");
  });

  it("recommends docs/design-docs by default when no doc-site or existing dir is present", () => {
    const dir = mkdtempSync(join(tmpdir(), "dd-path-clean-"));
    try {
      const res = detectDesignDocPath(dir, "Webhook Retry", "2026-12-10");
      assert.equal(res.recommendedDir, "docs/design-docs");
      assert.equal(res.docSiteDetected, false);
      assert.equal(
        res.suggestedPath,
        "docs/design-docs/2026-12-10-webhook-retry.md",
      );
      assert.equal(res.warning, undefined);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("detects public doc-site builders and redirects default path to .design-docs with warning", () => {
    const dir = mkdtempSync(join(tmpdir(), "dd-path-vitepress-"));
    try {
      mkdirSync(join(dir, "docs/.vitepress"), { recursive: true });
      writeFileSync(
        join(dir, "package.json"),
        JSON.stringify({ devDependencies: { vitepress: "^1.0.0" } }),
        "utf8",
      );

      const res = detectDesignDocPath(dir, "Billing Sync", "2026-12-10");
      assert.equal(res.docSiteDetected, true);
      assert.ok(res.docSiteSignals.includes("docs/.vitepress"));
      assert.ok(res.docSiteSignals.includes("package.json:vitepress"));
      assert.equal(res.recommendedDir, ".design-docs");
      assert.equal(
        res.suggestedPath,
        ".design-docs/2026-12-10-billing-sync.md",
      );
      assert.ok(res.warning?.toLowerCase().includes("public doc-site"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prefers existing design-doc directory and warns if under docs/ alongside a doc-site", () => {
    const dir = mkdtempSync(join(tmpdir(), "dd-path-existing-"));
    try {
      mkdirSync(join(dir, "docs/designs"), { recursive: true });
      writeFileSync(join(dir, "mkdocs.yml"), "site_name: Demo\n", "utf8");

      const res = detectDesignDocPath(dir, "Queue Cutover", "2026-12-10");
      assert.equal(res.existingDir, "docs/designs");
      assert.equal(res.recommendedDir, "docs/designs");
      assert.equal(
        res.suggestedPath,
        "docs/designs/2026-12-10-queue-cutover.md",
      );
      assert.ok(res.warning?.includes("docs/designs"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("captures git short HEAD SHA when inside a git repository", () => {
    const dir = mkdtempSync(join(tmpdir(), "dd-path-git-"));
    try {
      const runGit = (args: readonly string[]): void => {
        execFileSync("git", args, { cwd: dir, stdio: "pipe" });
      };
      runGit(["init", "-b", "main"]);
      runGit(["config", "user.name", "Test"]);
      runGit(["config", "user.email", "test@example.com"]);
      writeFileSync(join(dir, "README.md"), "# Demo\n", "utf8");
      runGit(["add", "."]);
      runGit(["commit", "-m", "init"]);

      const res = detectDesignDocPath(dir, "Auth", "2026-12-10");
      assert.match(res.baseCommit ?? "", /^[0-9a-f]{7,12}$/i);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
