import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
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
import { AuthorBriefSchema } from "../src/domain/brief-schema.js";
import { parseDiffPacket } from "../src/domain/packet-schema.js";
import { ReviewSchema } from "../src/domain/review-schema.js";

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, "../..");
const BRIEF_BUNDLE_PATH = resolve(
  REPO_ROOT,
  "skills/intent-diff/scripts/intent-diff.mjs",
);
const REVIEW_BUNDLE_PATH = resolve(
  REPO_ROOT,
  "skills/intent-diff-review/scripts/intent-diff.mjs",
);
const BRIEF_SKILL_MD_PATH = resolve(REPO_ROOT, "skills/intent-diff/SKILL.md");
const REVIEW_SKILL_MD_PATH = resolve(
  REPO_ROOT,
  "skills/intent-diff-review/SKILL.md",
);
const PLUGIN_JSON_PATH = resolve(REPO_ROOT, "plugin.json");
const PACKAGE_JSON_PATH = resolve(REPO_ROOT, "package.json");

const PluginManifestSchema = z
  .object({
    name: z.literal("intent-diff"),
    displayName: z.string().min(1),
    version: z.string().min(1),
    description: z.string().min(1),
    repository: z.string().url(),
    suggestedPrompts: z.array(z.string().min(1)).min(3).max(6),
  })
  .strict();

describe("skill and bundle contracts", () => {
  it("keeps both skill bundles in sync with src/cli/main.ts", async () => {
    const buildResult = await esbuild.build({
      entryPoints: [resolve(REPO_ROOT, "src/cli/main.ts")],
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      write: false,
    });

    const expectedBundle = buildResult.outputFiles[0]?.text;
    assert.ok(expectedBundle, "esbuild produced no output");
    for (const bundlePath of [BRIEF_BUNDLE_PATH, REVIEW_BUNDLE_PATH]) {
      const committedBundle = readFileSync(bundlePath, "utf8");
      assert.equal(
        committedBundle,
        expectedBundle,
        `Bundled CLI at ${bundlePath} is stale; run: npm run bundle:skill`,
      );
    }
  });

  it("runs standalone outside the repository without node_modules", () => {
    const workRoot = mkdtempSync(join(tmpdir(), "intent-diff-standalone-"));
    const standaloneCli = join(workRoot, "intent-diff.mjs");
    const repoDir = join(workRoot, "sample-repo");

    try {
      copyFileSync(BRIEF_BUNDLE_PATH, standaloneCli);
      mkdirSync(repoDir, { recursive: true });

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

      for (const kind of ["brief", "review"]) {
        const schemaRes = spawnSync(
          process.execPath,
          [standaloneCli, "schema", "--kind", kind],
          { cwd: workRoot, encoding: "utf8" },
        );
        assert.equal(schemaRes.status, 0, schemaRes.stderr);
        const parsedSchema = z
          .object({ type: z.literal("object") })
          .safeParse(JSON.parse(schemaRes.stdout) as unknown);
        assert.equal(parsedSchema.success, true);
      }

      const runGit = (args: readonly string[]): void => {
        execFileSync("git", args, { cwd: repoDir, stdio: "pipe" });
      };
      runGit(["init", "-b", "main"]);
      runGit(["config", "user.name", "Test"]);
      runGit(["config", "user.email", "test@example.com"]);
      writeFileSync(join(repoDir, "app.ts"), "export const v = 1;\n", "utf8");
      runGit(["add", "."]);
      runGit(["commit", "-m", "init"]);

      runGit(["checkout", "-b", "feat/x"]);
      writeFileSync(join(repoDir, "app.ts"), "export const v = 2;\n", "utf8");
      runGit(["add", "."]);
      runGit(["commit", "-m", "update"]);

      const extractRes = spawnSync(
        process.execPath,
        [standaloneCli, "extract", "--cwd", repoDir],
        { cwd: workRoot, encoding: "utf8" },
      );
      assert.equal(extractRes.status, 0, extractRes.stderr);
      const packet = parseDiffPacket(JSON.parse(extractRes.stdout) as unknown);
      assert.equal(packet.files.length, 1);
      assert.equal(packet.files[0]?.path, "app.ts");
    } finally {
      rmSync(workRoot, { recursive: true, force: true });
    }
  });

  it("keeps skills/intent-diff/SKILL.md aligned with CLI flags and AuthorBriefSchema", () => {
    const skillMd = readFileSync(BRIEF_SKILL_MD_PATH, "utf8");

    for (const token of [
      "scripts/intent-diff.mjs",
      "extract",
      "--worksheet",
      "validate-brief",
      "build",
      "schema --kind brief",
      "--base",
      "--working-tree",
      "--cwd",
      "--packet",
      "--brief",
      "--out",
    ]) {
      assert.ok(
        skillMd.includes(token),
        `intent-diff SKILL.md is missing expected reference: ${token}`,
      );
    }

    const jsonMatch = /```json\s*\n([\s\S]*?)\n```/.exec(skillMd);
    assert.ok(
      jsonMatch?.[1],
      "intent-diff SKILL.md must contain a fenced json example",
    );
    const exampleWithHash = jsonMatch[1].replace(
      "<exact 64-hex packetHash from packet.json>",
      "0".repeat(64),
    );
    const parsed = AuthorBriefSchema.safeParse(
      JSON.parse(exampleWithHash) as unknown,
    );
    assert.equal(parsed.success, true);
  });

  it("keeps skills/intent-diff-review/SKILL.md aligned with CLI flags and ReviewSchema", () => {
    const skillMd = readFileSync(REVIEW_SKILL_MD_PATH, "utf8");

    for (const token of [
      "scripts/intent-diff.mjs",
      "unpack",
      "validate-review",
      "merge-review",
      "schema --kind review",
      "--html",
      "--review",
      "--out",
    ]) {
      assert.ok(
        skillMd.includes(token),
        `intent-diff-review SKILL.md is missing expected reference: ${token}`,
      );
    }

    const jsonMatch = /```json\s*\n([\s\S]*?)\n```/.exec(skillMd);
    assert.ok(
      jsonMatch?.[1],
      "intent-diff-review SKILL.md must contain a fenced json example",
    );
    const exampleWithHashes = jsonMatch[1]
      .replace(
        "<exact 64-hex packetHash from unpacked context>",
        "0".repeat(64),
      )
      .replace(
        "<exact 64-hex briefHash from unpacked context>",
        "1".repeat(64),
      );
    const parsed = ReviewSchema.safeParse(
      JSON.parse(exampleWithHashes) as unknown,
    );
    assert.equal(parsed.success, true);
  });

  it("validates plugin.json against allowed Antigravity manifest fields and package version", () => {
    const pkg = z
      .object({ version: z.string().min(1) })
      .parse(JSON.parse(readFileSync(PACKAGE_JSON_PATH, "utf8")) as unknown);
    const rawPlugin = JSON.parse(
      readFileSync(PLUGIN_JSON_PATH, "utf8"),
    ) as unknown;
    const manifest = PluginManifestSchema.parse(rawPlugin);
    assert.equal(manifest.version, pkg.version);
  });
});
