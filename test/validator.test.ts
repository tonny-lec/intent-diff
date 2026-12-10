import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDiffPacket } from "../src/domain/diff-parser.js";
import type { DiffPacket } from "../src/domain/diff-types.js";
import {
  getReviewJsonSchema,
  type ReviewDocument,
} from "../src/domain/review-schema.js";
import { validateReview } from "../src/domain/validator.js";

function createSamplePacket(): DiffPacket {
  const rawDiff = [
    "diff --git a/src/auth.ts b/src/auth.ts",
    "--- a/src/auth.ts",
    "+++ b/src/auth.ts",
    "@@ -1,3 +1,4 @@",
    " export function login(user: string) {",
    "-  return false;",
    "+  if (!user) return false;",
    "+  return true;",
    " }",
    "@@ -10,2 +11,3 @@",
    " export function logout() {",
    "+  // clear session",
    "   return true;",
    " }",
    "diff --git a/README.md b/README.md",
    "--- a/README.md",
    "+++ b/README.md",
    "@@ -1 +1 @@",
    "-Old doc",
    "+New doc",
    "diff --git a/package-lock.json b/package-lock.json",
    "--- a/package-lock.json",
    "+++ b/package-lock.json",
    "@@ -1 +1 @@",
    "-{}",
    '+{"lockfileVersion":3}',
  ].join("\n");

  return buildDiffPacket({
    rawDiff,
    repoName: "sample-repo",
    baseRef: "main",
    baseCommit: "1111111",
    mergeBaseCommit: "1111111",
    headRef: "feat/auth",
    headCommit: "2222222",
    includeWorkingTree: false,
    generatedAt: "2026-12-10T00:00:00.000Z",
  });
}

function createValidReview(packet: DiffPacket): ReviewDocument {
  return {
    schemaVersion: "1.0",
    packetHash: packet.packetHash,
    summary: {
      headline: "Auth guard and doc update",
      overview: "Adds empty-user check in login and updates README.",
      verdict: "ready",
    },
    intents: [
      {
        id: "I1",
        statement: "Reject empty username on login",
        status: "aligned",
        rationale: "login returns false when user is falsy.",
        evidence: [{ path: "src/auth.ts", side: "new", line: 2 }],
      },
    ],
    risks: [
      {
        id: "R1",
        severity: "low",
        title: "No rate limiting",
        detail: "login does not enforce throttling.",
        evidence: [{ path: "src/auth.ts", side: "old", line: 2 }],
      },
    ],
    groups: [
      {
        id: "G1",
        order: 1,
        title: "Authentication logic",
        summary: "Core login/logout changes",
        risk: "medium",
        files: [{ path: "src/auth.ts", hunkIds: ["H1", "H2"] }],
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
        path: "src/auth.ts",
        side: "new",
        line: 2,
        endLine: 3,
        kind: "intent-check",
        body: "Matches intent I1.",
      },
    ],
  };
}

describe("review-schema", () => {
  it("exports a JSON Schema containing required top-level properties", () => {
    const schema = getReviewJsonSchema();
    assert.equal(schema.type, "object");
    const props = schema.properties as Record<string, unknown> | undefined;
    assert.ok(
      props && "packetHash" in props && "intents" in props && "groups" in props,
    );
  });
});

describe("validateReview", () => {
  it("accepts a valid review matching packetHash, anchors, and full coverage", () => {
    const packet = createSamplePacket();
    const review = createValidReview(packet);
    const result = validateReview(packet, review);
    assert.equal(result.ok, true);
  });

  it("rejects schema errors", () => {
    const packet = createSamplePacket();
    const result = validateReview(packet, { schemaVersion: "1.0" });
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "SCHEMA_ERROR"));
  });

  it("rejects packetHash mismatch", () => {
    const packet = createSamplePacket();
    const review = {
      ...createValidReview(packet),
      packetHash: "0".repeat(64),
    };
    const result = validateReview(packet, review);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "PACKET_HASH_MISMATCH"));
  });

  it("rejects duplicate IDs and duplicate group order", () => {
    const packet = createSamplePacket();
    const base = createValidReview(packet);
    const review: ReviewDocument = {
      ...base,
      intents: [
        ...base.intents,
        {
          id: "I1",
          statement: "Dup",
          status: "aligned",
          rationale: "Dup",
          evidence: [],
        },
      ],
      groups: base.groups.map((g) => ({ ...g, order: 1 })),
    };
    const result = validateReview(packet, review);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "DUPLICATE_ID"));
    assert.ok(result.issues.some((i) => i.code === "DUPLICATE_GROUP_ORDER"));
  });

  it("rejects unknown files and unknown hunkIds", () => {
    const packet = createSamplePacket();
    const base = createValidReview(packet);
    const review: ReviewDocument = {
      ...base,
      groups: [
        {
          id: "G1",
          order: 1,
          title: "Auth",
          summary: "Auth",
          risk: "low",
          files: [
            { path: "src/auth.ts", hunkIds: ["H1", "H99"] },
            { path: "src/missing.ts" },
          ],
        },
        {
          id: "G2",
          order: 2,
          title: "Docs",
          summary: "Docs",
          risk: "low",
          files: [{ path: "README.md" }],
        },
      ],
    };
    const result = validateReview(packet, review);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "UNKNOWN_FILE"));
    assert.ok(result.issues.some((i) => i.code === "UNKNOWN_HUNK_ID"));
    assert.ok(result.issues.some((i) => i.code === "UNCOVERED_HUNK"));
  });

  it("rejects comments on omitted mechanical files and out-of-range line anchors with hints", () => {
    const packet = createSamplePacket();
    const base = createValidReview(packet);
    const review: ReviewDocument = {
      ...base,
      comments: [
        {
          id: "C1",
          path: "package-lock.json",
          side: "new",
          line: 1,
          kind: "note",
          body: "Should fail because omitted",
        },
        {
          id: "C2",
          path: "src/auth.ts",
          side: "new",
          line: 999,
          kind: "risk",
          body: "Invalid line",
        },
      ],
    };
    const result = validateReview(packet, review);
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "OMITTED_FILE_COMMENT"));
    const lineIssue = result.issues.find(
      (i) => i.code === "INVALID_LINE_ANCHOR",
    );
    assert.ok(lineIssue);
    assert.ok(lineIssue.hint?.includes("Valid new lines:"));
  });

  it("rejects uncovered non-mechanical files", () => {
    const packet = createSamplePacket();
    const base = createValidReview(packet);
    const review: ReviewDocument = {
      ...base,
      groups: base.groups.filter((g) => g.id !== "G2"),
    };
    const result = validateReview(packet, review);
    assert.equal(result.ok, false);
    assert.ok(
      result.issues.some(
        (i) => i.code === "UNCOVERED_FILE" && i.message.includes("README.md"),
      ),
    );
  });

  it("rejects partial EvidenceAnchor, omitted-file EvidenceAnchor line, endLine < line, and out-of-range endLine", () => {
    const packet = createSamplePacket();
    const base = createValidReview(packet);

    const badSchemaResult = validateReview(packet, {
      ...base,
      intents: [
        {
          id: "I1",
          statement: "Missing line",
          status: "aligned",
          rationale: "Test",
          evidence: [{ path: "src/auth.ts", side: "new" }],
        },
      ],
      comments: [
        {
          id: "C1",
          path: "src/auth.ts",
          side: "new",
          line: 3,
          endLine: 2,
          kind: "note",
          body: "Invalid range",
        },
      ],
    });
    assert.equal(badSchemaResult.ok, false);
    assert.ok(badSchemaResult.issues.some((i) => i.code === "SCHEMA_ERROR"));

    const badAnchorResult = validateReview(packet, {
      ...base,
      risks: [
        {
          id: "R1",
          severity: "medium",
          title: "Omitted evidence line",
          detail: "Targets lockfile line",
          evidence: [{ path: "package-lock.json", side: "new", line: 1 }],
        },
      ],
      comments: [
        {
          id: "C1",
          path: "src/auth.ts",
          side: "new",
          line: 2,
          endLine: 500,
          kind: "note",
          body: "Out of range endLine",
        },
      ],
    });
    assert.equal(badAnchorResult.ok, false);
    assert.equal(
      badAnchorResult.issues.filter((i) => i.code === "INVALID_LINE_ANCHOR")
        .length,
      2,
    );
  });

  it("requires 0-hunk non-mechanical files (e.g. mode-only) to be assigned to a group", () => {
    const packet = buildDiffPacket({
      rawDiff: [
        "diff --git a/scripts/run.sh b/scripts/run.sh",
        "old mode 100644",
        "new mode 100755",
      ].join("\n"),
      repoName: "sample-repo",
      baseRef: "main",
      baseCommit: "111",
      mergeBaseCommit: "111",
      headRef: "feat/chmod",
      headCommit: "222",
      includeWorkingTree: false,
    });

    const missingResult = validateReview(packet, {
      schemaVersion: "1.0",
      packetHash: packet.packetHash,
      summary: {
        headline: "Chmod",
        overview: "Make executable",
        verdict: "ready",
      },
      intents: [
        {
          id: "I1",
          statement: "Mark script executable",
          status: "aligned",
          rationale: "Mode updated",
          evidence: [{ path: "scripts/run.sh" }],
        },
      ],
      risks: [],
      groups: [],
      comments: [],
    });
    assert.equal(missingResult.ok, false);
    assert.ok(missingResult.issues.some((i) => i.code === "UNCOVERED_FILE"));

    const coveredResult = validateReview(packet, {
      schemaVersion: "1.0",
      packetHash: packet.packetHash,
      summary: {
        headline: "Chmod",
        overview: "Make executable",
        verdict: "ready",
      },
      intents: [
        {
          id: "I1",
          statement: "Mark script executable",
          status: "aligned",
          rationale: "Mode updated",
          evidence: [{ path: "scripts/run.sh" }],
        },
      ],
      risks: [],
      groups: [
        {
          id: "G1",
          order: 1,
          title: "Executable bit",
          summary: "Mode update",
          risk: "low",
          files: [{ path: "scripts/run.sh" }],
        },
      ],
      comments: [],
    });
    assert.equal(coveredResult.ok, true);
  });
});
