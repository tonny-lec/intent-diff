import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  type AuthorBriefDocument,
  computeBriefHash,
} from "../src/domain/brief-schema.js";
import { extractBundleFromHtml } from "../src/domain/bundle-schema.js";
import { parseDiffPacket } from "../src/domain/packet-schema.js";
import {
  type ReviewDocument,
  RUBRIC_ASPECTS,
} from "../src/domain/review-schema.js";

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

describe("e2e 2-session CLI pipeline", () => {
  it("runs extract -> validate-brief -> build -> unpack -> validate-review -> merge-review in-place cleanly", () => {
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
      git(repoDir, ["commit", "-m", "feat: add multiply and rename helper"]);

      // 1. Extract packet + worksheet
      const packetPath = join(artifactsDir, "packet.json");
      const worksheetPath = join(artifactsDir, "worksheet.json");
      const extractRes = runCli([
        "extract",
        "--cwd",
        repoDir,
        "--base",
        "main",
        "--out",
        packetPath,
        "--worksheet",
        worksheetPath,
      ]);
      assert.equal(extractRes.status, 0, extractRes.stderr);

      const packet = parseDiffPacket(
        JSON.parse(readFileSync(packetPath, "utf8")) as unknown,
      );
      assert.equal(packet.stats.totalFiles, 4);
      const worksheet = JSON.parse(readFileSync(worksheetPath, "utf8")) as {
        packetHash: string;
        omittedMechanicalFiles: string[];
        files: Array<{ path: string; requiresExplanation: boolean }>;
      };
      assert.equal(worksheet.packetHash, packet.packetHash);
      assert.deepEqual(worksheet.omittedMechanicalFiles, ["package-lock.json"]);

      // 2. Reject broken brief
      const brokenBriefPath = join(artifactsDir, "broken-brief.json");
      writeFileSync(
        brokenBriefPath,
        JSON.stringify({
          schemaVersion: "2.0",
          packetHash: packet.packetHash,
          summary: {
            headline: "Broken",
            overview: "Missing file & explanation",
          },
          intents: [
            {
              id: "I1",
              statement: "Add multiply",
              authorSummary: "Added multiply",
              evidence: [{ path: "src-math.ts", side: "new", line: 5 }],
            },
          ],
          groups: [
            {
              id: "G1",
              order: 1,
              title: "Math",
              summary: "Math only",
              files: [{ path: "src-math.ts" }],
            },
          ],
          relations: [],
          decisions: [],
          verification: { verified: ["none"], unverified: [] },
          annotations: [],
        }),
        "utf8",
      );
      const badBriefRes = runCli([
        "validate-brief",
        "--packet",
        packetPath,
        "--brief",
        brokenBriefPath,
        "--json",
      ]);
      assert.equal(badBriefRes.status, 1);
      const briefDiag = JSON.parse(badBriefRes.stdout) as {
        ok: boolean;
        issues: Array<{ code: string }>;
      };
      assert.equal(briefDiag.ok, false);
      assert.ok(
        briefDiag.issues.some((i) => i.code === "MISSING_FILE_EXPLANATION"),
      );
      assert.ok(
        briefDiag.issues.some((i) => i.code === "MISSING_DECISIONS_OR_REASON"),
      );
      assert.ok(briefDiag.issues.some((i) => i.code === "UNCOVERED_FILE"));

      // 3. Valid brief -> build Author Brief HTML
      const validBrief: AuthorBriefDocument = {
        schemaVersion: "2.0",
        packetHash: packet.packetHash,
        summary: {
          headline: "Add multiply and update helper",
          overview: "Adds multiply in src-math.ts and bumps helper version.",
        },
        intents: [
          {
            id: "I1",
            statement: "Add multiply function",
            authorSummary: "Exported multiply(a, b) in src-math.ts.",
            evidence: [{ path: "src-math.ts", side: "new", line: 5 }],
          },
        ],
        groups: [
          {
            id: "G1",
            order: 1,
            title: "Core arithmetic and helper",
            summary: "Arithmetic + helper bump",
            files: [
              { path: "src-math.ts" },
              { path: "helper.ts", note: "Bumped version constant to 2." },
            ],
          },
          {
            id: "G2",
            order: 2,
            title: "Documentation",
            summary: "README update",
            files: [{ path: "README.md" }],
          },
        ],
        relations: [{ from: "G1", to: "G2", label: "documented in" }],
        decisions: [],
        noDecisionsReason:
          "Pure function addition and constant version bump require no trade-offs.",
        verification: {
          verified: ["tsc --noEmit passed"],
          unverified: ["Runtime overflow for BigInt-range numbers"],
        },
        annotations: [
          {
            id: "A1",
            path: "src-math.ts",
            side: "new",
            line: 5,
            kind: "why",
            body: "Implements I1.",
          },
        ],
      };
      const briefPath = join(artifactsDir, "brief.json");
      writeFileSync(briefPath, JSON.stringify(validBrief), "utf8");

      const reportPath = join(artifactsDir, "report.html");
      const buildRes = runCli([
        "build",
        "--packet",
        packetPath,
        "--brief",
        briefPath,
        "--out",
        reportPath,
      ]);
      assert.equal(buildRes.status, 0, buildRes.stderr);

      const preHtml = readFileSync(reportPath, "utf8");
      assert.ok(preHtml.includes("review pending"));
      assert.equal(preHtml.includes('id="sec-actions"'), false);

      // 4. Separate session: unpack HTML -> validate-review -> merge-review in-place
      const ctxPath = join(artifactsDir, "review-ctx.json");
      const unpackRes = runCli([
        "unpack",
        "--html",
        reportPath,
        "--out",
        ctxPath,
      ]);
      assert.equal(unpackRes.status, 0, unpackRes.stderr);
      const ctx = JSON.parse(readFileSync(ctxPath, "utf8")) as {
        briefHash: string;
        review?: unknown;
        worksheet: { rubricPrompt: unknown[] };
      };
      assert.equal(ctx.briefHash, computeBriefHash(validBrief));
      assert.equal("review" in ctx, false);
      assert.equal(ctx.worksheet.rubricPrompt.length, 6);

      // Reject invalid review first
      const brokenReviewPath = join(artifactsDir, "broken-review.json");
      writeFileSync(
        brokenReviewPath,
        JSON.stringify({
          schemaVersion: "2.0",
          packetHash: packet.packetHash,
          briefHash: ctx.briefHash,
          verdict: "ready",
          overview: "Incomplete rubric",
          intentJudgments: [
            {
              intentId: "I1",
              status: "aligned",
              rationale: "OK",
              evidence: [],
            },
          ],
          rubric: [
            {
              aspect: "intent-alignment",
              status: "concern",
              rationale: "Unlinked concern",
            },
          ],
          groupRisks: [{ groupId: "G1", risk: "low" }],
          risks: [],
          comments: [],
        }),
        "utf8",
      );
      const badReviewRes = runCli([
        "validate-review",
        "--html",
        reportPath,
        "--review",
        brokenReviewPath,
        "--json",
      ]);
      assert.equal(badReviewRes.status, 1);
      const revDiag = JSON.parse(badReviewRes.stdout) as {
        ok: boolean;
        issues: Array<{ code: string }>;
      };
      assert.ok(
        revDiag.issues.some((i) => i.code === "UNLINKED_RUBRIC_CONCERN"),
      );
      assert.ok(revDiag.issues.some((i) => i.code === "MISSING_RUBRIC_ASPECT"));

      // Merge valid review in-place
      const validReview: ReviewDocument = {
        schemaVersion: "2.0",
        packetHash: packet.packetHash,
        briefHash: ctx.briefHash,
        verdict: "needs-attention",
        overview: "Multiply implementation works; add unit test coverage.",
        intentJudgments: [
          {
            intentId: "I1",
            status: "aligned",
            rationale: "multiply() is exported with expected signature.",
            evidence: [{ path: "src-math.ts", side: "new", line: 5 }],
          },
        ],
        rubric: RUBRIC_ASPECTS.map((aspect) =>
          aspect === "verification-adequacy"
            ? {
                aspect,
                status: "concern",
                rationale: "No unit test exercises multiply().",
                linkedFindingIds: ["R1", "RC1"],
              }
            : { aspect, status: "pass", rationale: "Checked." },
        ),
        groupRisks: [
          { groupId: "G1", risk: "medium" },
          { groupId: "G2", risk: "low" },
        ],
        risks: [
          {
            id: "R1",
            severity: "medium",
            title: "No test for multiply()",
            detail: "Only typecheck ran.",
            evidence: [{ path: "src-math.ts", side: "new", line: 5 }],
          },
        ],
        comments: [
          {
            id: "RC1",
            path: "src-math.ts",
            side: "new",
            line: 5,
            kind: "risk",
            body: "Add unit test for multiply().",
          },
        ],
      };
      const validReviewPath = join(artifactsDir, "valid-review.json");
      writeFileSync(validReviewPath, JSON.stringify(validReview), "utf8");

      const mergeRes = runCli([
        "merge-review",
        "--html",
        reportPath,
        "--review",
        validReviewPath,
      ]);
      assert.equal(mergeRes.status, 0, mergeRes.stderr);

      const postHtml = readFileSync(reportPath, "utf8");
      assert.ok(postHtml.includes('id="sec-actions"'));
      assert.ok(postHtml.includes("Add unit test for multiply()."));
      const bundle = extractBundleFromHtml(postHtml);
      assert.equal(bundle.review?.verdict, "needs-attention");

      // Re-unpacking the already-reviewed HTML still omits prior review (anti-anchoring)
      const reUnpackRes = runCli(["unpack", "--html", reportPath]);
      assert.equal(reUnpackRes.status, 0, reUnpackRes.stderr);
      const reUnpacked = JSON.parse(reUnpackRes.stdout) as Record<
        string,
        unknown
      >;
      assert.equal("review" in reUnpacked, false);

      // Schema commands
      const briefSchemaRes = runCli(["schema", "--kind", "brief"]);
      assert.equal(briefSchemaRes.status, 0);
      const reviewSchemaRes = runCli(["schema", "--kind", "review"]);
      assert.equal(reviewSchemaRes.status, 0);

      // Error handling sanity checks
      const badKindRes = runCli(["schema", "--kind", "nope"]);
      assert.equal(badKindRes.status, 1);
      const unknownCmdRes = runCli(["unknown-cmd"]);
      assert.equal(unknownCmdRes.status, 1);
      const nonGitRes = runCli(["extract", "--cwd", artifactsDir]);
      assert.equal(nonGitRes.status, 1);
    } finally {
      rmSync(workRoot, { recursive: true, force: true });
    }
  });
});
