import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { parseDiffPacket } from "../src/domain/packet-schema.js";
import type { ReviewDocument } from "../src/domain/review-schema.js";

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const CLI_ENTRY = resolve(THIS_DIR, "../src/cli/main.js");

function git(cwd: string, args: readonly string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function runCli(args: readonly string[]): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const result = spawnSync(process.execPath, [CLI_ENTRY, ...args], {
    encoding: "utf8",
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

describe("e2e CLI pipeline", () => {
  it("extracts git diff packet, rejects broken review, builds single-file HTML, and detects working-tree edits", () => {
    const workRoot = mkdtempSync(join(tmpdir(), "intent-diff-e2e-"));
    const repoDir = join(workRoot, "sample-repo");
    const artifactsDir = join(workRoot, "artifacts");

    try {
      execFileSync("mkdir", ["-p", repoDir, artifactsDir]);
      git(repoDir, ["init", "-b", "main"]);
      git(repoDir, ["config", "user.name", "Test User"]);
      git(repoDir, ["config", "user.email", "test@example.com"]);

      writeFileSync(
        join(repoDir, "src-math.ts"),
        "export function add(a: number, b: number): number {\n  return a + b;\n}\n",
        "utf8",
      );
      writeFileSync(
        join(repoDir, "old-helper.ts"),
        "export const version = 1;\nexport function greet(): string {\n  return 'hi';\n}\n",
        "utf8",
      );
      writeFileSync(
        join(repoDir, "README.md"),
        "# Sample\n\nInitial docs.\n",
        "utf8",
      );
      writeFileSync(
        join(repoDir, "package-lock.json"),
        '{"lockfileVersion":3}\n',
        "utf8",
      );
      git(repoDir, ["add", "."]);
      git(repoDir, ["commit", "-m", "chore: initial baseline"]);

      git(repoDir, ["checkout", "-b", "feat/demo"]);
      writeFileSync(
        join(repoDir, "src-math.ts"),
        "export function add(a: number, b: number): number {\n  return a + b;\n}\n\nexport function multiply(a: number, b: number): number {\n  return a * b;\n}\n",
        "utf8",
      );
      writeFileSync(
        join(repoDir, "src-new.ts"),
        "export const featureEnabled = true;\n",
        "utf8",
      );
      git(repoDir, ["mv", "old-helper.ts", "helper.ts"]);
      writeFileSync(
        join(repoDir, "helper.ts"),
        "export const version = 2;\nexport function greet(): string {\n  return 'hi';\n}\n",
        "utf8",
      );
      writeFileSync(
        join(repoDir, "README.md"),
        "# Sample\n\nAdded multiply and helper v2.\n",
        "utf8",
      );
      writeFileSync(
        join(repoDir, "package-lock.json"),
        '{"lockfileVersion":3,"packages":{"":{}}}\n',
        "utf8",
      );
      git(repoDir, ["add", "."]);
      git(repoDir, [
        "commit",
        "-m",
        "feat: add multiply, new flag, rename helper",
      ]);

      const packetPath = join(artifactsDir, "packet.json");
      const extractRes = runCli([
        "extract",
        "--cwd",
        repoDir,
        "--base",
        "main",
        "--out",
        packetPath,
      ]);
      assert.equal(extractRes.status, 0, extractRes.stderr);

      const packet = parseDiffPacket(
        JSON.parse(readFileSync(packetPath, "utf8")) as unknown,
      );
      assert.equal(packet.baseRef, "main");
      assert.equal(packet.headRef, "feat/demo");
      assert.equal(packet.includeWorkingTree, false);
      assert.equal(packet.stats.totalFiles, 5);
      assert.equal(packet.stats.codeFiles, 3);
      assert.equal(packet.stats.docFiles, 1);
      assert.equal(packet.stats.mechanicalFiles, 1);

      const lockFile = packet.files.find((f) => f.path === "package-lock.json");
      assert.ok(lockFile);
      assert.equal(lockFile.contentOmitted, true);
      assert.equal(lockFile.hunks.length, 0);

      const renamedFile = packet.files.find((f) => f.path === "helper.ts");
      assert.ok(renamedFile);
      assert.equal(renamedFile.status, "renamed");
      assert.equal(renamedFile.oldPath, "old-helper.ts");

      // Deterministic packetHash across repeated extract
      const packetPath2 = join(artifactsDir, "packet2.json");
      const extractRes2 = runCli([
        "extract",
        "--cwd",
        repoDir,
        "--out",
        packetPath2,
      ]);
      assert.equal(extractRes2.status, 0, extractRes2.stderr);
      const packet2 = parseDiffPacket(
        JSON.parse(readFileSync(packetPath2, "utf8")) as unknown,
      );
      assert.equal(packet2.packetHash, packet.packetHash);

      // Broken review fails validation with structured diagnostics
      const brokenReviewPath = join(artifactsDir, "broken-review.json");
      const brokenReview: ReviewDocument = {
        schemaVersion: "1.0",
        packetHash: packet.packetHash,
        summary: {
          headline: "Broken",
          overview: "Has bad line number and uncovered file.",
          verdict: "needs-attention",
        },
        intents: [
          {
            id: "I1",
            statement: "Add multiply",
            status: "aligned",
            rationale: "Added in src-math.ts",
            evidence: [{ path: "src-math.ts", side: "new", line: 5 }],
          },
        ],
        risks: [],
        groups: [
          {
            id: "G1",
            order: 1,
            title: "Math only",
            summary: "Missing other files",
            risk: "low",
            files: [{ path: "src-math.ts" }],
          },
        ],
        comments: [
          {
            id: "C1",
            path: "src-math.ts",
            side: "new",
            line: 999,
            kind: "risk",
            body: "Out of range line",
          },
        ],
      };
      writeFileSync(brokenReviewPath, JSON.stringify(brokenReview), "utf8");
      const invalidRes = runCli([
        "validate",
        "--packet",
        packetPath,
        "--review",
        brokenReviewPath,
        "--json",
      ]);
      assert.equal(invalidRes.status, 1);
      const diag = JSON.parse(invalidRes.stdout) as {
        ok: boolean;
        issues: Array<{ code: string }>;
      };
      assert.equal(diag.ok, false);
      assert.ok(diag.issues.some((i) => i.code === "INVALID_LINE_ANCHOR"));
      assert.ok(diag.issues.some((i) => i.code === "UNCOVERED_FILE"));

      // Valid review succeeds and produces single-file HTML
      const validReviewPath = join(artifactsDir, "valid-review.json");
      const validReview: ReviewDocument = {
        schemaVersion: "1.0",
        packetHash: packet.packetHash,
        summary: {
          headline: "Demo feature implementation",
          overview: "Adds multiply, feature flag, helper v2, and README docs.",
          verdict: "ready",
        },
        intents: [
          {
            id: "I1",
            statement: "Implement multiply function",
            status: "aligned",
            rationale: "multiply exported from src-math.ts",
            evidence: [{ path: "src-math.ts", side: "new", line: 5 }],
          },
        ],
        risks: [
          {
            id: "R1",
            severity: "low",
            title: "Overflow on large inputs",
            detail: "Standard JS number multiplication.",
            evidence: [{ path: "src-math.ts", side: "new", line: 6 }],
          },
        ],
        groups: [
          {
            id: "G1",
            order: 1,
            title: "Core logic and helper rename",
            summary: "Arithmetic, feature flag, and renamed helper.",
            risk: "medium",
            files: [
              { path: "src-math.ts" },
              { path: "src-new.ts" },
              { path: "helper.ts" },
            ],
          },
          {
            id: "G2",
            order: 2,
            title: "Documentation",
            summary: "README update",
            risk: "low",
            files: [{ path: "README.md" }],
          },
        ],
        comments: [
          {
            id: "C1",
            path: "src-math.ts",
            side: "new",
            line: 5,
            kind: "intent-check",
            body: "Implements requested multiply operation.",
          },
        ],
      };
      writeFileSync(validReviewPath, JSON.stringify(validReview), "utf8");

      const reportPath = join(artifactsDir, "report.html");
      const buildRes = runCli([
        "build",
        "--packet",
        packetPath,
        "--review",
        validReviewPath,
        "--out",
        reportPath,
      ]);
      assert.equal(buildRes.status, 0, buildRes.stderr);

      const html = readFileSync(reportPath, "utf8");
      assert.ok(html.startsWith("<!DOCTYPE html>"));
      assert.ok(html.includes("Intent Alignment Matrix"));
      assert.ok(html.includes("Core logic and helper rename"));
      assert.ok(html.includes("Implements requested multiply operation."));
      assert.ok(html.includes('<details class="mechanical-details">'));
      assert.ok(html.includes("package-lock.json"));

      // --working-tree includes unstaged modifications and updates packetHash
      writeFileSync(
        join(repoDir, "src-math.ts"),
        "export function add(a: number, b: number): number {\n  return a + b;\n}\n\nexport function multiply(a: number, b: number): number {\n  return a * b;\n}\n// unstaged note\n",
        "utf8",
      );
      const wtPacketPath = join(artifactsDir, "wt-packet.json");
      const wtRes = runCli([
        "extract",
        "--cwd",
        repoDir,
        "--working-tree",
        "--out",
        wtPacketPath,
      ]);
      assert.equal(wtRes.status, 0, wtRes.stderr);
      const wtPacket = parseDiffPacket(
        JSON.parse(readFileSync(wtPacketPath, "utf8")) as unknown,
      );
      assert.equal(wtPacket.includeWorkingTree, true);
      assert.notEqual(wtPacket.packetHash, packet.packetHash);

      // CLI error paths and schema subcommand
      const schemaRes = runCli(["schema"]);
      assert.equal(schemaRes.status, 0);
      const schemaJson = JSON.parse(schemaRes.stdout) as { type?: string };
      assert.equal(schemaJson.type, "object");

      const badPacketPath = join(artifactsDir, "bad-packet.json");
      writeFileSync(badPacketPath, JSON.stringify({ invalid: true }), "utf8");
      const badPacketRes = runCli([
        "validate",
        "--packet",
        badPacketPath,
        "--review",
        validReviewPath,
      ]);
      assert.equal(badPacketRes.status, 1);
      assert.ok(badPacketRes.stderr.includes("Invalid DiffPacket"));

      const missingFlagRes = runCli(["validate", "--packet", packetPath]);
      assert.equal(missingFlagRes.status, 1);

      const unknownCmdRes = runCli(["unknown-cmd"]);
      assert.equal(unknownCmdRes.status, 1);

      const nonGitRes = runCli(["extract", "--cwd", artifactsDir]);
      assert.equal(nonGitRes.status, 1);
      assert.ok(nonGitRes.stderr.includes("Not a Git repository"));

      const missingDirRes = runCli([
        "extract",
        "--cwd",
        join(workRoot, "does-not-exist"),
      ]);
      assert.equal(missingDirRes.status, 1);
      assert.ok(missingDirRes.stderr.includes("does not exist"));

      const badBaseRes = runCli([
        "extract",
        "--cwd",
        repoDir,
        "--base",
        "nonexistent-branch",
      ]);
      assert.equal(badBaseRes.status, 1);
      assert.ok(badBaseRes.stderr.includes("could not be resolved"));
    } finally {
      rmSync(workRoot, { recursive: true, force: true });
    }
  });
});
