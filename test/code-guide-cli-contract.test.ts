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
const BUNDLE_PATH = resolve(
  REPO_ROOT,
  "skills/code-guide/scripts/code-guide.mjs",
);
const SKILL_MD_PATH = resolve(REPO_ROOT, "skills/code-guide/SKILL.md");
const PACKAGE_JSON_PATH = resolve(REPO_ROOT, "package.json");

describe("code-guide skill and bundle contracts", () => {
  it("keeps skills/code-guide/scripts/code-guide.mjs in sync with src/cli/code-guide.ts", async () => {
    const buildResult = await esbuild.build({
      entryPoints: [resolve(REPO_ROOT, "src/cli/code-guide.ts")],
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      write: false,
    });

    const expectedBundle = buildResult.outputFiles[0]?.text;
    assert.ok(expectedBundle, "esbuild produced no output");
    const committedBundle = readFileSync(BUNDLE_PATH, "utf8");
    assert.equal(
      committedBundle,
      expectedBundle,
      `Bundled CLI at ${BUNDLE_PATH} is stale; run: npm run bundle:skill`,
    );
  });

  it("runs standalone outside the repository without node_modules end-to-end", () => {
    const workRoot = mkdtempSync(join(tmpdir(), "code-guide-standalone-"));
    const standaloneCli = join(workRoot, "code-guide.mjs");

    try {
      copyFileSync(BUNDLE_PATH, standaloneCli);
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

      const schemaRes = spawnSync(process.execPath, [standaloneCli, "schema"], {
        cwd: workRoot,
        encoding: "utf8",
      });
      assert.equal(schemaRes.status, 0, schemaRes.stderr);
      const schemaObj = JSON.parse(schemaRes.stdout) as { type?: string };
      assert.equal(schemaObj.type, "object");

      const sampleFile = join(workRoot, "sum.ts");
      writeFileSync(
        sampleFile,
        [
          "export function sumPositive(nums: number[]): number {",
          "  return nums.filter((n) => n > 0).reduce((a, b) => a + b, 0);",
          "}",
        ].join("\n"),
        "utf8",
      );

      const packetPath = join(workRoot, "packet.json");
      const worksheetPath = join(workRoot, "worksheet.json");
      const extractRes = spawnSync(
        process.execPath,
        [
          standaloneCli,
          "extract",
          "--file",
          sampleFile,
          "--cwd",
          workRoot,
          "--out",
          packetPath,
          "--worksheet",
          worksheetPath,
        ],
        { cwd: workRoot, encoding: "utf8" },
      );
      assert.equal(extractRes.status, 0, extractRes.stderr);

      const worksheet = JSON.parse(readFileSync(worksheetPath, "utf8")) as {
        skeleton: Record<string, unknown>;
      };
      const guidePath = join(workRoot, "guide.json");
      writeFileSync(
        guidePath,
        JSON.stringify(worksheet.skeleton, null, 2),
        "utf8",
      );

      const validateRes = spawnSync(
        process.execPath,
        [
          standaloneCli,
          "validate",
          "--packet",
          packetPath,
          "--guide",
          guidePath,
          "--json",
        ],
        { cwd: workRoot, encoding: "utf8" },
      );
      assert.equal(validateRes.status, 0, validateRes.stderr);

      const htmlPath = join(workRoot, "sum-guide.html");
      const buildRes = spawnSync(
        process.execPath,
        [
          standaloneCli,
          "build",
          "--packet",
          packetPath,
          "--guide",
          guidePath,
          "--out",
          htmlPath,
        ],
        { cwd: workRoot, encoding: "utf8" },
      );
      assert.equal(buildRes.status, 0, buildRes.stderr);
      assert.equal(existsSync(htmlPath), true);
      const html = readFileSync(htmlPath, "utf8");
      assert.ok(html.includes("sumPositive"));
      assert.equal(html.includes("http://"), false);
      assert.equal(html.includes("https://"), false);
    } finally {
      rmSync(workRoot, { recursive: true, force: true });
    }
  });

  it("keeps skills/code-guide/SKILL.md aligned with CLI flags and files", () => {
    const skillMd = readFileSync(SKILL_MD_PATH, "utf8");
    for (const token of [
      "scripts/code-guide.mjs",
      "extract",
      "schema",
      "validate",
      "build",
      "--file",
      "--focus",
      "--packet",
      "--guide",
      "--out",
    ]) {
      assert.ok(
        skillMd.includes(token),
        `code-guide SKILL.md is missing expected reference: ${token}`,
      );
    }
  });
});
