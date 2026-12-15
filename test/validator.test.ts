import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type AuthorBriefDocument,
  computeBriefHash,
  getBriefJsonSchema,
} from "../src/domain/brief-schema.js";
import {
  BundleExtractionError,
  encodeBundleScriptTag,
  extractBundleFromHtml,
} from "../src/domain/bundle-schema.js";
import { buildDiffPacket } from "../src/domain/diff-parser.js";
import type { DiffPacket } from "../src/domain/diff-types.js";
import {
  getReviewJsonSchema,
  type ReviewDocument,
  RUBRIC_ASPECTS,
} from "../src/domain/review-schema.js";
import {
  validateAuthorBrief,
  validateIndependentReview,
} from "../src/domain/validator.js";
import {
  generateBriefWorksheet,
  generateReviewWorksheet,
} from "../src/domain/worksheet.js";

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

function createValidBrief(packet: DiffPacket): AuthorBriefDocument {
  return {
    schemaVersion: "2.0",
    packetHash: packet.packetHash,
    summary: {
      headline: "Auth guard and doc update",
      overview: "Adds empty-user check in login and updates README.",
    },
    intents: [
      {
        id: "I1",
        statement: "Reject empty username on login",
        authorSummary: "login returns false when user is falsy.",
        evidence: [{ path: "src/auth.ts", side: "new", line: 2 }],
      },
    ],
    groups: [
      {
        id: "G1",
        order: 1,
        title: "Authentication logic",
        summary: "Core login/logout changes",
        files: [{ path: "src/auth.ts", hunkIds: ["H1", "H2"] }],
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
    decisions: [
      {
        id: "D1",
        title: "Return boolean instead of throwing",
        choice: "Return false when user is empty",
        reason: "Preserves boolean contract for existing callers.",
        alternatives: "Throwing an error would require updating all routes.",
        evidence: [{ path: "src/auth.ts", side: "new", line: 2 }],
      },
    ],
    verification: {
      verified: ["npm test -- auth.test.ts: 3 passed"],
      unverified: ["Whitespace-only username input not yet covered"],
    },
    annotations: [
      {
        id: "A1",
        path: "src/auth.ts",
        side: "new",
        line: 2,
        endLine: 3,
        kind: "why",
        body: "Rejects empty username before session lookup.",
      },
    ],
  };
}

function createValidReview(
  packet: DiffPacket,
  brief: AuthorBriefDocument,
): ReviewDocument {
  const briefHash = computeBriefHash(brief);
  return {
    schemaVersion: "2.0",
    packetHash: packet.packetHash,
    briefHash,
    verdict: "needs-attention",
    overview: "Login check works for empty string but misses whitespace.",
    intentJudgments: [
      {
        intentId: "I1",
        status: "partial",
        rationale: "Empty string rejected, whitespace-only still passes.",
        evidence: [{ path: "src/auth.ts", side: "new", line: 2 }],
      },
    ],
    rubric: RUBRIC_ASPECTS.map((aspect) =>
      aspect === "correctness-edge-cases"
        ? {
            aspect,
            status: "concern",
            rationale: "Whitespace-only username is truthy and passes guard.",
            linkedFindingIds: ["R1", "RC1"],
          }
        : {
            aspect,
            status: "pass",
            rationale: `Checked ${aspect} against diff.`,
          },
    ),
    groupRisks: [
      { groupId: "G1", risk: "medium" },
      { groupId: "G2", risk: "low" },
    ],
    risks: [
      {
        id: "R1",
        severity: "medium",
        title: "Whitespace username bypasses guard",
        detail: "Consider trimming user before falsy check.",
        evidence: [{ path: "src/auth.ts", side: "new", line: 2 }],
      },
    ],
    comments: [
      {
        id: "RC1",
        path: "src/auth.ts",
        side: "new",
        line: 2,
        kind: "risk",
        body: "Trim input before checking emptiness.",
      },
    ],
  };
}

describe("schemas and worksheets", () => {
  it("exports valid JSON Schemas for brief and review", () => {
    const briefSchema = getBriefJsonSchema();
    assert.equal(briefSchema.type, "object");
    const briefProps = briefSchema.properties as
      | Record<string, unknown>
      | undefined;
    assert.ok(
      briefProps &&
        "decisions" in briefProps &&
        "verification" in briefProps &&
        "annotations" in briefProps &&
        !("verdict" in briefProps),
    );

    const reviewSchema = getReviewJsonSchema();
    assert.equal(reviewSchema.type, "object");
    const reviewProps = reviewSchema.properties as
      | Record<string, unknown>
      | undefined;
    assert.ok(
      reviewProps &&
        "briefHash" in reviewProps &&
        "rubric" in reviewProps &&
        "intentJudgments" in reviewProps,
    );
  });

  it("generates deterministic brief and review worksheets without prior review", () => {
    const packet = createSamplePacket();
    const briefWs = generateBriefWorksheet(packet);
    assert.equal(briefWs.packetHash, packet.packetHash);
    assert.deepEqual(briefWs.omittedMechanicalFiles, ["package-lock.json"]);
    assert.equal(briefWs.files.length, 2);
    const codeFile = briefWs.files.find((f) => f.path === "src/auth.ts");
    const docFile = briefWs.files.find((f) => f.path === "README.md");
    assert.equal(codeFile?.requiresExplanation, true);
    assert.equal(docFile?.requiresExplanation, false);

    const brief = createValidBrief(packet);
    const briefHash = computeBriefHash(brief);
    const reviewWs = generateReviewWorksheet(packet, brief, briefHash);
    assert.equal(reviewWs.briefHash, briefHash);
    assert.equal(reviewWs.rubricPrompt.length, 6);
    assert.equal(reviewWs.intentsToJudge.length, 1);
    assert.equal(reviewWs.groupsToRate.length, 2);
  });
});

describe("validateAuthorBrief", () => {
  it("accepts a valid brief matching packetHash, anchors, coverage, and explanation gates", () => {
    const packet = createSamplePacket();
    const brief = createValidBrief(packet);
    const result = validateAuthorBrief(packet, brief);
    assert.equal(result.ok, true);
  });

  it("rejects schema errors and packetHash mismatch", () => {
    const packet = createSamplePacket();
    const badSchema = validateAuthorBrief(packet, { schemaVersion: "2.0" });
    assert.equal(badSchema.ok, false);
    assert.ok(badSchema.issues.some((i) => i.code === "SCHEMA_ERROR"));

    const mismatch = validateAuthorBrief(packet, {
      ...createValidBrief(packet),
      packetHash: "0".repeat(64),
    });
    assert.equal(mismatch.ok, false);
    assert.ok(mismatch.issues.some((i) => i.code === "PACKET_HASH_MISMATCH"));
  });

  it("rejects invalid relations, duplicate IDs, and duplicate group order", () => {
    const packet = createSamplePacket();
    const base = createValidBrief(packet);
    const result = validateAuthorBrief(packet, {
      ...base,
      intents: [
        ...base.intents,
        {
          id: "I1",
          statement: "Dup",
          authorSummary: "Dup",
          evidence: [],
        },
      ],
      groups: base.groups.map((g) => ({ ...g, order: 1 })),
      relations: [
        { from: "G1", to: "G1", label: "self" },
        { from: "G1", to: "G99", label: "missing" },
      ],
    });
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "DUPLICATE_ID"));
    assert.ok(result.issues.some((i) => i.code === "DUPLICATE_GROUP_ORDER"));
    assert.ok(result.issues.some((i) => i.code === "SELF_RELATION"));
    assert.ok(result.issues.some((i) => i.code === "UNKNOWN_GROUP_ID"));
  });

  it("enforces adaptive explanation gate on substantive code files and allows file note fallback", () => {
    const packet = createSamplePacket();
    const base = createValidBrief(packet);

    const missingExplanation = validateAuthorBrief(packet, {
      ...base,
      annotations: [],
    });
    assert.equal(missingExplanation.ok, false);
    assert.ok(
      missingExplanation.issues.some(
        (i) =>
          i.code === "MISSING_FILE_EXPLANATION" &&
          i.message.includes("src/auth.ts"),
      ),
    );

    const secondGroup = base.groups[1];
    assert.ok(secondGroup !== undefined);
    const withFileNote = validateAuthorBrief(packet, {
      ...base,
      annotations: [],
      groups: [
        {
          id: "G1",
          order: 1,
          title: "Authentication logic",
          summary: "Core login/logout changes",
          files: [
            {
              path: "src/auth.ts",
              note: "Guarded empty user in login.",
            },
          ],
        },
        secondGroup,
      ],
    });
    assert.equal(withFileNote.ok, true);
  });

  it("requires noDecisionsReason (>= 10 chars) when decisions is empty", () => {
    const packet = createSamplePacket();
    const base = createValidBrief(packet);

    const missingReason = validateAuthorBrief(packet, {
      ...base,
      decisions: [],
    });
    assert.equal(missingReason.ok, false);
    assert.ok(
      missingReason.issues.some(
        (i) => i.code === "MISSING_DECISIONS_OR_REASON",
      ),
    );

    const shortReason = validateAuthorBrief(packet, {
      ...base,
      decisions: [],
      noDecisionsReason: "trivial",
    });
    assert.equal(shortReason.ok, false);
    assert.ok(
      shortReason.issues.some((i) => i.code === "MISSING_DECISIONS_OR_REASON"),
    );

    const validNoDecisions = validateAuthorBrief(packet, {
      ...base,
      decisions: [],
      noDecisionsReason:
        "Straightforward null guard following existing repository conventions.",
    });
    assert.equal(validNoDecisions.ok, true);
  });

  it("rejects omitted-file annotations, out-of-range lines, uncovered files, and unknown hunkIds", () => {
    const packet = createSamplePacket();
    const base = createValidBrief(packet);
    const result = validateAuthorBrief(packet, {
      ...base,
      groups: [
        {
          id: "G1",
          order: 1,
          title: "Auth",
          summary: "Auth",
          files: [{ path: "src/auth.ts", hunkIds: ["H1", "H99"] }],
        },
      ],
      annotations: [
        {
          id: "A1",
          path: "package-lock.json",
          side: "new",
          line: 1,
          kind: "why",
          body: "Omitted file",
        },
        {
          id: "A2",
          path: "src/auth.ts",
          side: "new",
          line: 999,
          kind: "why",
          body: "Out of range",
        },
      ],
    });
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "UNKNOWN_HUNK_ID"));
    assert.ok(result.issues.some((i) => i.code === "UNCOVERED_HUNK"));
    assert.ok(result.issues.some((i) => i.code === "UNCOVERED_FILE"));
    assert.ok(result.issues.some((i) => i.code === "OMITTED_FILE_COMMENT"));
    assert.ok(result.issues.some((i) => i.code === "INVALID_LINE_ANCHOR"));
  });

  it("requires 0-hunk non-mechanical files (e.g. mode-only) in a group without requiring annotations", () => {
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

    const result = validateAuthorBrief(packet, {
      schemaVersion: "2.0",
      packetHash: packet.packetHash,
      summary: { headline: "Chmod", overview: "Make script executable." },
      intents: [
        {
          id: "I1",
          statement: "Mark script executable",
          authorSummary: "Updated file mode to 100755.",
          evidence: [{ path: "scripts/run.sh" }],
        },
      ],
      groups: [
        {
          id: "G1",
          order: 1,
          title: "Executable permission",
          summary: "Mode change",
          files: [{ path: "scripts/run.sh" }],
        },
      ],
      relations: [],
      decisions: [],
      noDecisionsReason: "Mode-only permission bit update with no code change.",
      verification: {
        verified: ["git diff confirms mode 100755"],
        unverified: [],
      },
      annotations: [],
    });
    assert.equal(result.ok, true);
  });
});

describe("validateIndependentReview", () => {
  it("accepts a valid review with all 6 rubric aspects, anchored concern, and 1:1 coverage", () => {
    const packet = createSamplePacket();
    const brief = createValidBrief(packet);
    const briefHash = computeBriefHash(brief);
    const review = createValidReview(packet, brief);
    const result = validateIndependentReview(packet, brief, briefHash, review);
    assert.equal(result.ok, true);
  });

  it("rejects briefHash mismatch, missing rubric aspects, and missing intent/group coverage", () => {
    const packet = createSamplePacket();
    const brief = createValidBrief(packet);
    const briefHash = computeBriefHash(brief);
    const base = createValidReview(packet, brief);

    const result = validateIndependentReview(packet, brief, briefHash, {
      ...base,
      briefHash: "0".repeat(64),
      intentJudgments: [
        {
          intentId: "I99",
          status: "aligned",
          rationale: "Unknown",
          evidence: [],
        },
      ],
      groupRisks: [{ groupId: "G1", risk: "low" }],
      rubric: base.rubric.slice(0, 2),
    });
    assert.equal(result.ok, false);
    assert.ok(result.issues.some((i) => i.code === "BRIEF_HASH_MISMATCH"));
    assert.ok(result.issues.some((i) => i.code === "UNKNOWN_INTENT_ID"));
    assert.ok(result.issues.some((i) => i.code === "MISSING_INTENT_JUDGMENT"));
    assert.ok(result.issues.some((i) => i.code === "MISSING_GROUP_RISK"));
    assert.ok(result.issues.some((i) => i.code === "MISSING_RUBRIC_ASPECT"));
  });

  it("rejects concern rubric entries without linked findings or without line anchors", () => {
    const packet = createSamplePacket();
    const brief = createValidBrief(packet);
    const briefHash = computeBriefHash(brief);
    const base = createValidReview(packet, brief);

    const unlinked = validateIndependentReview(packet, brief, briefHash, {
      ...base,
      rubric: RUBRIC_ASPECTS.map((aspect) =>
        aspect === "security-reliability"
          ? {
              aspect,
              status: "concern",
              rationale: "Concern with no linked findings",
            }
          : { aspect, status: "pass", rationale: "OK" },
      ),
    });
    assert.equal(unlinked.ok, false);
    assert.ok(
      unlinked.issues.some((i) => i.code === "UNLINKED_RUBRIC_CONCERN"),
    );

    const unanchored = validateIndependentReview(packet, brief, briefHash, {
      ...base,
      risks: [
        {
          id: "R1",
          severity: "medium",
          title: "File-only risk",
          detail: "No line anchor provided",
          evidence: [{ path: "src/auth.ts" }],
        },
      ],
      comments: [],
      rubric: RUBRIC_ASPECTS.map((aspect) =>
        aspect === "correctness-edge-cases"
          ? {
              aspect,
              status: "concern",
              rationale: "Linked risk has no line anchor",
              linkedFindingIds: ["R1"],
            }
          : { aspect, status: "pass", rationale: "OK" },
      ),
    });
    assert.equal(unanchored.ok, false);
    assert.ok(
      unanchored.issues.some((i) => i.code === "CONCERN_WITHOUT_ANCHOR"),
    );
  });

  it("rejects blank strings, duplicate rubric/intent/groupRisk entries, unknown finding IDs, and endLine < line", () => {
    const packet = createSamplePacket();
    const brief = createValidBrief(packet);
    const briefHash = computeBriefHash(brief);
    const base = createValidReview(packet, brief);

    const blankBrief = validateAuthorBrief(packet, {
      ...brief,
      summary: { headline: "   ", overview: "Non-blank" },
    });
    assert.equal(blankBrief.ok, false);
    assert.ok(blankBrief.issues.some((i) => i.code === "SCHEMA_ERROR"));

    const dupReview = validateIndependentReview(packet, brief, briefHash, {
      ...base,
      intentJudgments: [
        ...base.intentJudgments,
        {
          intentId: "I1",
          status: "aligned",
          rationale: "Duplicate",
          evidence: [],
        },
      ],
      groupRisks: [...base.groupRisks, { groupId: "G1", risk: "low" }],
      rubric: [
        ...base.rubric,
        {
          aspect: "intent-alignment",
          status: "concern",
          rationale: "Unknown finding",
          linkedFindingIds: ["R999"],
        },
      ],
    });
    assert.equal(dupReview.ok, false);
    assert.ok(
      dupReview.issues.some((i) => i.code === "DUPLICATE_INTENT_JUDGMENT"),
    );
    assert.ok(dupReview.issues.some((i) => i.code === "DUPLICATE_GROUP_RISK"));
    assert.ok(
      dupReview.issues.some((i) => i.code === "DUPLICATE_RUBRIC_ASPECT"),
    );
    assert.ok(dupReview.issues.some((i) => i.code === "UNKNOWN_FINDING_ID"));

    const badEndLine = validateIndependentReview(packet, brief, briefHash, {
      ...base,
      comments: [
        {
          id: "RC1",
          path: "src/auth.ts",
          side: "new",
          line: 3,
          endLine: 2,
          kind: "risk",
          body: "Inverted range",
        },
      ],
    });
    assert.equal(badEndLine.ok, false);
    assert.ok(badEndLine.issues.some((i) => i.code === "SCHEMA_ERROR"));
  });

  it("rejects missing, malformed, or tampered intent-diff-bundle HTML in extractBundleFromHtml", () => {
    const packet = createSamplePacket();
    const brief = createValidBrief(packet);

    assert.throws(
      () => extractBundleFromHtml("<html><body>no bundle</body></html>"),
      BundleExtractionError,
    );
    assert.throws(
      () =>
        extractBundleFromHtml(
          '<script id="intent-diff-bundle" type="application/json">{bad json</script>',
        ),
      BundleExtractionError,
    );

    const tamperedPayload = JSON.stringify({
      schemaVersion: "2.0",
      packet,
      brief,
      briefHash: "0".repeat(64),
    });
    assert.throws(
      () =>
        extractBundleFromHtml(
          `<script id="intent-diff-bundle" type="application/json">${tamperedPayload}</script>`,
        ),
      /briefHash mismatch/,
    );

    const validTag = encodeBundleScriptTag(
      {
        schemaVersion: "2.0",
        packet,
        brief,
        briefHash: computeBriefHash(brief),
      },
      10,
    );
    assert.ok(validTag.includes('data-encoding="gzip-base64"'));
    const roundtripped = extractBundleFromHtml(validTag);
    assert.equal(roundtripped.packet.packetHash, packet.packetHash);

    assert.throws(
      () =>
        extractBundleFromHtml(
          '<script id="intent-diff-bundle" data-encoding="gzip-base64">not!valid!base64</script>',
        ),
      BundleExtractionError,
    );
    assert.throws(
      () =>
        extractBundleFromHtml(
          `<script id="intent-diff-bundle" data-encoding="gzip-base64">${Buffer.from("not gzip").toString("base64")}</script>`,
        ),
      BundleExtractionError,
    );
    assert.throws(
      () =>
        extractBundleFromHtml(
          '<script id="intent-diff-bundle" data-encoding="brotli">{}</script>',
        ),
      /Unsupported intent-diff-bundle encoding/,
    );
  });
});

it("binds the independent review to a specific evidence revision", () => {
  const packet = createSamplePacket();
  const brief = createValidBrief(packet);
  const review = createValidReview(packet, brief);
  const target = "e".repeat(64);
  const check = (input: unknown) =>
    validateIndependentReview(
      packet,
      brief,
      computeBriefHash(brief),
      input,
      target,
    );
  assert.equal(check({ ...review, verificationHash: target }).ok, true);
  for (const input of [
    review,
    { ...review, verificationHash: "a".repeat(64) },
  ]) {
    const rejected = check(input);
    assert.ok(
      !rejected.ok &&
        rejected.issues.some((i) => i.code === "VERIFICATION_HASH_MISMATCH"),
    );
  }
  assert.equal(
    validateIndependentReview(packet, brief, computeBriefHash(brief), {
      ...review,
      verificationHash: target,
    }).ok,
    false,
  );
});
