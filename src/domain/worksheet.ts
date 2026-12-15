import { reviewScope } from "../verification/observations.js";
import type { Plan, Verification } from "../verification/schema.js";
import type { AuthorBriefDocument } from "./brief-schema.js";
import type { DiffPacket, FileDiff } from "./diff-types.js";
import {
  collectFileIndex,
  isNonMechanicalFile,
  requiresFileExplanation,
} from "./file-helpers.js";
import { RUBRIC_ASPECTS, type RubricAspect } from "./review-schema.js";

export interface BriefWorksheetFileEntry {
  readonly path: string;
  readonly status: FileDiff["status"];
  readonly category: FileDiff["category"];
  readonly additions: number;
  readonly deletions: number;
  readonly hunkIds: readonly string[];
  readonly validOldLines: string;
  readonly validNewLines: string;
  readonly requiresExplanation: boolean;
}

export interface BriefWorksheet {
  readonly schemaVersion: "2.0";
  readonly packetHash: string;
  readonly checklist: readonly string[];
  readonly files: readonly BriefWorksheetFileEntry[];
  readonly acceptance?: Plan["acceptance"];
  readonly omittedMechanicalFiles: readonly string[];
  readonly skeleton: Record<string, unknown>;
}

export interface ReviewWorksheet {
  readonly executionScope?: ReturnType<typeof reviewScope>;
  readonly schemaVersion: "2.0";
  readonly packetHash: string;
  readonly briefHash: string;
  readonly checklist: readonly string[];
  readonly intentsToJudge: ReadonlyArray<{
    readonly intentId: string;
    readonly statement: string;
    readonly authorSummary: string;
  }>;
  readonly groupsToRate: ReadonlyArray<{
    readonly groupId: string;
    readonly order: number;
    readonly title: string;
    readonly files: readonly string[];
  }>;
  readonly authorClaimsToCrossCheck: {
    readonly decisions: AuthorBriefDocument["decisions"];
    readonly annotations: AuthorBriefDocument["annotations"];
    readonly verification: AuthorBriefDocument["verification"];
  };
  readonly rubricPrompt: ReadonlyArray<{
    readonly aspect: RubricAspect;
    readonly focus: string;
  }>;
  readonly fileLineRanges: ReadonlyArray<{
    readonly path: string;
    readonly hunkIds: readonly string[];
    readonly validOldLines: string;
    readonly validNewLines: string;
  }>;
  readonly skeleton: Record<string, unknown>;
}

const RUBRIC_FOCUS: Readonly<Record<RubricAspect, string>> = {
  "intent-alignment":
    "Do the code changes actually satisfy every stated user intent without gaps or drift?",
  "correctness-edge-cases":
    "Are boundary conditions, null/NaN/empty inputs, error paths, and state transitions handled accurately?",
  "blast-radius-compatibility":
    "Could changes break callers, public contracts, schemas, or downstream modules outside the modified lines?",
  "security-reliability":
    "Are trust boundaries validated, secrets/PII protected, and timeouts/retries/idempotency safe?",
  "author-claim-consistency":
    "Do the author's inline annotations, design decisions, and summaries match what the diff actually executes?",
  "verification-adequacy":
    "Do the executed tests/checks cover the risky branches, or are critical scenarios left unverified?",
};

/** Formats a set of line numbers into compact inclusive ranges (e.g., "1-4, 10"). */
export function formatLineRanges(lines: ReadonlySet<number>): string {
  if (lines.size === 0) {
    return "none";
  }
  const sorted = [...lines].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  if (start === undefined || prev === undefined) {
    return "none";
  }

  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i];
    if (current === undefined) {
      continue;
    }
    if (current === prev + 1) {
      prev = current;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = current;
      prev = current;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return ranges.join(", ");
}

/** Generates a deterministic Author Brief worksheet and JSON skeleton from a DiffPacket. */
export function generateBriefWorksheet(
  packet: DiffPacket,
  acceptance?: Plan["acceptance"],
): BriefWorksheet {
  const nonMechanicalFiles = packet.files.filter(isNonMechanicalFile);
  const omittedMechanicalFiles = packet.files
    .filter((f) => !isNonMechanicalFile(f))
    .map((f) => f.path);

  const files: BriefWorksheetFileEntry[] = nonMechanicalFiles.map((file) => {
    const { oldLines, newLines } = collectFileIndex(file);
    return {
      path: file.path,
      status: file.status,
      category: file.category,
      additions: file.additions,
      deletions: file.deletions,
      hunkIds: file.hunks.map((h) => h.hunkId),
      validOldLines: formatLineRanges(oldLines),
      validNewLines: formatLineRanges(newLines),
      requiresExplanation: requiresFileExplanation(file),
    };
  });

  const skeletonGroups =
    nonMechanicalFiles.length > 0
      ? [
          {
            id: "G1",
            order: 1,
            title: "<Group title in reading order>",
            summary: "<Why the reviewer should read these files together>",
            files: nonMechanicalFiles.map((f) => ({
              path: f.path,
              ...(requiresFileExplanation(f)
                ? {
                    note: "<Optional file-level context or add inline annotation>",
                  }
                : {}),
            })),
          },
        ]
      : [];

  return {
    schemaVersion: "2.0",
    packetHash: packet.packetHash,
    checklist: [
      "Do NOT include self-judgments (no verdict, no alignment status, no self-review risks).",
      "Assign every non-mechanical file (including 0-hunk mode/empty changes) to a topic group numbered 1..N.",
      "Provide at least 1 inline annotation (or group file note) for every code file with hunks (requiresExplanation: true).",
      "Record concrete design decisions (choice, reason, alternatives), or explain why none were needed in noDecisionsReason (>= 10 chars).",
      "Separate actually executed checks in verification.verified from unverified assumptions/gaps in verification.unverified.",
      "Use exact line numbers from validOldLines / validNewLines when anchoring annotations or evidence.",
    ],
    files,
    ...(acceptance ? { acceptance } : {}),
    omittedMechanicalFiles,
    skeleton: {
      schemaVersion: "2.0",
      packetHash: packet.packetHash,
      summary: {
        headline: "<Short summary of what changed>",
        overview: "<1-3 sentences explaining the change and review focus>",
      },
      intents: [
        {
          id: "I1",
          statement: "<User's stated requirement or commit-derived goal>",
          authorSummary: "<How this implementation addresses I1>",
          evidence: [],
        },
      ],
      groups: skeletonGroups,
      relations: [],
      decisions: [],
      noDecisionsReason:
        "<Explain why no architectural decisions were needed, or remove this field if decisions is non-empty>",
      verification: {
        verified: [],
        unverified: [
          "<State what was not executed or relies on runtime assumptions>",
        ],
      },
      annotations: [],
    },
  };
}

/** Generates a deterministic Independent Review worksheet from packet + brief (explicitly excluding any prior review). */
export function generateReviewWorksheet(
  packet: DiffPacket,
  brief: AuthorBriefDocument,
  briefHash: string,
  verificationHash?: string,
  verification?: Verification,
): ReviewWorksheet {
  const nonMechanicalFiles = packet.files.filter(isNonMechanicalFile);

  const fileLineRanges = nonMechanicalFiles.map((file) => {
    const { oldLines, newLines } = collectFileIndex(file);
    return {
      path: file.path,
      hunkIds: file.hunks.map((h) => h.hunkId),
      validOldLines: formatLineRanges(oldLines),
      validNewLines: formatLineRanges(newLines),
    };
  });

  const sortedGroups = [...brief.groups].sort((a, b) => a.order - b.order);

  return {
    schemaVersion: "2.0",
    packetHash: packet.packetHash,
    briefHash,
    ...(verification ? { executionScope: reviewScope(verification) } : {}),
    checklist: [
      ...(verificationHash
        ? [
            "Check each AC source, expected vs observed facts, prior failures, unavailable evidence and limitations. Never run attachments.",
          ]
        : []),
      "Evaluate all 6 fixed rubric aspects independently against the actual diff (and read-only nearby files if repo is present).",
      "Cross-check every author annotation, decision, and verification claim against the actual code (author-claim-consistency).",
      "Judge every stated intent in intentJudgments (aligned | partial | drift | unverified) and assign risk severity to every group in groupRisks.",
      "Every rubric entry with status 'concern' MUST set linkedFindingIds pointing to concrete risk/comment IDs, with at least one line-anchored finding.",
      "Copy validOldLines / validNewLines integers verbatim for all risk evidence and inline review comments.",
    ],
    intentsToJudge: brief.intents.map((i) => ({
      intentId: i.id,
      statement: i.statement,
      authorSummary: i.authorSummary,
    })),
    groupsToRate: sortedGroups.map((g) => ({
      groupId: g.id,
      order: g.order,
      title: g.title,
      files: g.files.map((f) => f.path),
    })),
    authorClaimsToCrossCheck: {
      decisions: brief.decisions,
      annotations: brief.annotations,
      verification: brief.verification,
    },
    rubricPrompt: RUBRIC_ASPECTS.map((aspect) => ({
      aspect,
      focus: RUBRIC_FOCUS[aspect],
    })),
    fileLineRanges,
    skeleton: {
      schemaVersion: "2.0",
      packetHash: packet.packetHash,
      briefHash,
      ...(verificationHash ? { verificationHash } : {}),
      verdict: "ready",
      overview: "<1-3 sentences summarizing independent review findings>",
      intentJudgments: brief.intents.map((i) => ({
        intentId: i.id,
        status: "aligned",
        rationale: "<Independent verification rationale for this intent>",
        evidence: [],
      })),
      rubric: RUBRIC_ASPECTS.map((aspect) => ({
        aspect,
        status: "pass",
        rationale: `<Concrete evidence for ${aspect}>`,
      })),
      groupRisks: sortedGroups.map((g) => ({
        groupId: g.id,
        risk: "low",
      })),
      risks: [],
      comments: [],
    },
  };
}
