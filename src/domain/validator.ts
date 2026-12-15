import type { EvidenceAnchor } from "./anchor-schema.js";
import { type AuthorBriefDocument, AuthorBriefSchema } from "./brief-schema.js";
import type { DiffPacket, DiffSide, FileDiff } from "./diff-types.js";
import {
  collectFileIndex,
  isNonMechanicalFile,
  requiresFileExplanation,
} from "./file-helpers.js";
import {
  type ReviewDocument,
  ReviewSchema,
  RUBRIC_ASPECTS,
} from "./review-schema.js";
import { formatLineRanges } from "./worksheet.js";

export type ValidationIssueCode =
  | "SCHEMA_ERROR"
  | "PACKET_HASH_MISMATCH"
  | "BRIEF_HASH_MISMATCH"
  | "VERIFICATION_HASH_MISMATCH"
  | "INVALID_VERIFICATION"
  | "DUPLICATE_ID"
  | "DUPLICATE_GROUP_ORDER"
  | "UNKNOWN_FILE"
  | "UNKNOWN_HUNK_ID"
  | "OMITTED_FILE_COMMENT"
  | "INVALID_LINE_ANCHOR"
  | "UNCOVERED_FILE"
  | "UNCOVERED_HUNK"
  | "UNKNOWN_GROUP_ID"
  | "SELF_RELATION"
  | "MISSING_FILE_EXPLANATION"
  | "MISSING_DECISIONS_OR_REASON"
  | "MISSING_INTENT_JUDGMENT"
  | "UNKNOWN_INTENT_ID"
  | "DUPLICATE_INTENT_JUDGMENT"
  | "MISSING_GROUP_RISK"
  | "DUPLICATE_GROUP_RISK"
  | "MISSING_RUBRIC_ASPECT"
  | "DUPLICATE_RUBRIC_ASPECT"
  | "UNLINKED_RUBRIC_CONCERN"
  | "UNKNOWN_FINDING_ID"
  | "CONCERN_WITHOUT_ANCHOR";

export interface ValidationIssue {
  readonly code: ValidationIssueCode;
  readonly path: string;
  readonly message: string;
  readonly hint?: string;
}

export type BriefValidationResult =
  | { readonly ok: true; readonly brief: AuthorBriefDocument }
  | { readonly ok: false; readonly issues: readonly ValidationIssue[] };

export type ReviewValidationResult =
  | { readonly ok: true; readonly review: ReviewDocument }
  | { readonly ok: false; readonly issues: readonly ValidationIssue[] };

interface IndexedFile {
  readonly file: FileDiff;
  readonly hunkIds: ReadonlySet<string>;
  readonly oldLines: ReadonlySet<number>;
  readonly newLines: ReadonlySet<number>;
}

function indexFile(file: FileDiff): IndexedFile {
  const { hunkIds, oldLines, newLines } = collectFileIndex(file);
  return { file, hunkIds, oldLines, newLines };
}

function buildFileMap(packet: DiffPacket): Map<string, IndexedFile> {
  const fileMap = new Map<string, IndexedFile>();
  for (const file of packet.files) {
    fileMap.set(file.path, indexFile(file));
  }
  return fileMap;
}

function getLineSet(indexed: IndexedFile, side: DiffSide): ReadonlySet<number> {
  return side === "old" ? indexed.oldLines : indexed.newLines;
}

function checkUniqueIds(
  items: readonly { readonly id: string }[],
  collectionName: string,
  issues: ValidationIssue[],
): void {
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item === undefined) {
      continue;
    }
    if (seen.has(item.id)) {
      issues.push({
        code: "DUPLICATE_ID",
        path: `${collectionName}[${i}].id`,
        message: `Duplicate id "${item.id}" in ${collectionName}.`,
      });
    } else {
      seen.add(item.id);
    }
  }
}

function validateEvidenceAnchor(
  anchor: EvidenceAnchor,
  jsonPath: string,
  fileMap: ReadonlyMap<string, IndexedFile>,
  issues: ValidationIssue[],
): void {
  const indexed = fileMap.get(anchor.path);
  if (indexed === undefined) {
    issues.push({
      code: "UNKNOWN_FILE",
      path: `${jsonPath}.path`,
      message: `Referenced file "${anchor.path}" does not exist in the diff packet.`,
    });
    return;
  }

  if (anchor.side !== undefined && anchor.line !== undefined) {
    if (indexed.file.contentOmitted) {
      issues.push({
        code: "INVALID_LINE_ANCHOR",
        path: jsonPath,
        message: `File "${anchor.path}" has omitted diff content (${indexed.file.categoryReason}) and cannot use line anchors.`,
      });
      return;
    }
    const validLines = getLineSet(indexed, anchor.side);
    if (!validLines.has(anchor.line)) {
      issues.push({
        code: "INVALID_LINE_ANCHOR",
        path: `${jsonPath}.line`,
        message: `Line ${anchor.side}:${anchor.line} does not exist in "${anchor.path}" diff hunks.`,
        hint: `Valid ${anchor.side} lines: ${formatLineRanges(validLines)}`,
      });
    }
  }
}

function validateEvidenceList(
  items: ReadonlyArray<{ readonly evidence: readonly EvidenceAnchor[] }>,
  collectionName: string,
  fileMap: ReadonlyMap<string, IndexedFile>,
  issues: ValidationIssue[],
): void {
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item === undefined) {
      continue;
    }
    for (let j = 0; j < item.evidence.length; j += 1) {
      const anchor = item.evidence[j];
      if (anchor !== undefined) {
        validateEvidenceAnchor(
          anchor,
          `${collectionName}[${i}].evidence[${j}]`,
          fileMap,
          issues,
        );
      }
    }
  }
}

function validateLineAnchoredItems(
  items: ReadonlyArray<{
    readonly id: string;
    readonly path: string;
    readonly side: DiffSide;
    readonly line: number;
    readonly endLine?: number | undefined;
  }>,
  collectionName: string,
  fileMap: ReadonlyMap<string, IndexedFile>,
  issues: ValidationIssue[],
): void {
  for (let i = 0; i < items.length; i += 1) {
    const entry = items[i];
    if (entry === undefined) {
      continue;
    }
    const indexed = fileMap.get(entry.path);
    if (indexed === undefined) {
      issues.push({
        code: "UNKNOWN_FILE",
        path: `${collectionName}[${i}].path`,
        message: `Entry "${entry.id}" references unknown file "${entry.path}".`,
      });
      continue;
    }

    if (indexed.file.contentOmitted) {
      issues.push({
        code: "OMITTED_FILE_COMMENT",
        path: `${collectionName}[${i}]`,
        message: `Entry "${entry.id}" targets omitted file "${entry.path}" (${indexed.file.categoryReason}).`,
      });
      continue;
    }

    const validLines = getLineSet(indexed, entry.side);
    const rangeHint = `Valid ${entry.side} lines: ${formatLineRanges(validLines)}`;

    if (!validLines.has(entry.line)) {
      issues.push({
        code: "INVALID_LINE_ANCHOR",
        path: `${collectionName}[${i}].line`,
        message: `Entry "${entry.id}" targets ${entry.side}:${entry.line}, which is not in "${entry.path}" diff hunks.`,
        hint: rangeHint,
      });
    }

    if (entry.endLine !== undefined && !validLines.has(entry.endLine)) {
      issues.push({
        code: "INVALID_LINE_ANCHOR",
        path: `${collectionName}[${i}].endLine`,
        message: `Entry "${entry.id}" endLine ${entry.side}:${entry.endLine} is not in "${entry.path}" diff hunks.`,
        hint: rangeHint,
      });
    }
  }
}

/** Validates an AuthorBriefDocument against schema, packetHash, coverage, relations, anchors, and quality gates. */
export function validateAuthorBrief(
  packet: DiffPacket,
  rawBrief: unknown,
): BriefValidationResult {
  const parsed = AuthorBriefSchema.safeParse(rawBrief);
  if (!parsed.success) {
    const issues: ValidationIssue[] = parsed.error.issues.map((issue) => ({
      code: "SCHEMA_ERROR",
      path: issue.path.length > 0 ? issue.path.join(".") : "$",
      message: issue.message,
    }));
    return { ok: false, issues };
  }

  const brief = parsed.data;
  const issues: ValidationIssue[] = [];

  if (brief.packetHash !== packet.packetHash) {
    issues.push({
      code: "PACKET_HASH_MISMATCH",
      path: "packetHash",
      message: `Brief packetHash "${brief.packetHash}" does not match packet "${packet.packetHash}".`,
      hint: `Expected packetHash: ${packet.packetHash}`,
    });
  }

  checkUniqueIds(brief.intents, "intents", issues);
  checkUniqueIds(brief.groups, "groups", issues);
  checkUniqueIds(brief.decisions, "decisions", issues);
  checkUniqueIds(brief.annotations, "annotations", issues);

  const groupIds = new Set<string>();
  const seenOrders = new Set<number>();
  for (let i = 0; i < brief.groups.length; i += 1) {
    const group = brief.groups[i];
    if (group === undefined) {
      continue;
    }
    groupIds.add(group.id);
    if (seenOrders.has(group.order)) {
      issues.push({
        code: "DUPLICATE_GROUP_ORDER",
        path: `groups[${i}].order`,
        message: `Duplicate group order ${group.order}.`,
      });
    } else {
      seenOrders.add(group.order);
    }
  }

  for (let i = 0; i < brief.relations.length; i += 1) {
    const rel = brief.relations[i];
    if (rel === undefined) {
      continue;
    }
    if (!groupIds.has(rel.from)) {
      issues.push({
        code: "UNKNOWN_GROUP_ID",
        path: `relations[${i}].from`,
        message: `Relation source "${rel.from}" does not match any group id.`,
      });
    }
    if (!groupIds.has(rel.to)) {
      issues.push({
        code: "UNKNOWN_GROUP_ID",
        path: `relations[${i}].to`,
        message: `Relation target "${rel.to}" does not match any group id.`,
      });
    }
    if (rel.from === rel.to) {
      issues.push({
        code: "SELF_RELATION",
        path: `relations[${i}]`,
        message: `Relation "${rel.from}" -> "${rel.to}" cannot target the same group.`,
      });
    }
  }

  const fileMap = buildFileMap(packet);

  validateEvidenceList(brief.intents, "intents", fileMap, issues);
  validateEvidenceList(brief.decisions, "decisions", fileMap, issues);
  validateLineAnchoredItems(brief.annotations, "annotations", fileMap, issues);

  const coveredAllHunks = new Set<string>();
  const coveredHunkIdsByFile = new Map<string, Set<string>>();
  const filesWithGroupNote = new Set<string>();

  for (let i = 0; i < brief.groups.length; i += 1) {
    const group = brief.groups[i];
    if (group === undefined) {
      continue;
    }
    for (let j = 0; j < group.files.length; j += 1) {
      const ref = group.files[j];
      if (ref === undefined) {
        continue;
      }
      const indexed = fileMap.get(ref.path);
      if (indexed === undefined) {
        issues.push({
          code: "UNKNOWN_FILE",
          path: `groups[${i}].files[${j}].path`,
          message: `Group "${group.id}" references unknown file "${ref.path}".`,
        });
        continue;
      }

      if (ref.note !== undefined && ref.note.trim().length > 0) {
        filesWithGroupNote.add(ref.path);
      }

      if (ref.hunkIds === undefined) {
        coveredAllHunks.add(ref.path);
        continue;
      }

      let coveredSet = coveredHunkIdsByFile.get(ref.path);
      if (coveredSet === undefined) {
        coveredSet = new Set<string>();
        coveredHunkIdsByFile.set(ref.path, coveredSet);
      }

      for (let k = 0; k < ref.hunkIds.length; k += 1) {
        const hunkId = ref.hunkIds[k];
        if (hunkId === undefined) {
          continue;
        }
        if (!indexed.hunkIds.has(hunkId)) {
          issues.push({
            code: "UNKNOWN_HUNK_ID",
            path: `groups[${i}].files[${j}].hunkIds[${k}]`,
            message: `Unknown hunkId "${hunkId}" for file "${ref.path}".`,
            hint: `Available hunkIds: ${indexed.hunkIds.size > 0 ? [...indexed.hunkIds].join(", ") : "none"}`,
          });
        } else {
          coveredSet.add(hunkId);
        }
      }
    }
  }

  const annotatedFiles = new Set(brief.annotations.map((a) => a.path));

  for (const file of packet.files) {
    if (!isNonMechanicalFile(file)) {
      continue;
    }

    if (
      requiresFileExplanation(file) &&
      !annotatedFiles.has(file.path) &&
      !filesWithGroupNote.has(file.path)
    ) {
      issues.push({
        code: "MISSING_FILE_EXPLANATION",
        path: "annotations",
        message: `Substantive code file "${file.path}" has neither an inline annotation nor a group file note.`,
        hint: `Add at least 1 annotation targeting "${file.path}" (or a non-empty note on its group file ref).`,
      });
    }

    if (coveredAllHunks.has(file.path)) {
      continue;
    }
    const coveredHunks = coveredHunkIdsByFile.get(file.path);
    if (coveredHunks === undefined) {
      issues.push({
        code: "UNCOVERED_FILE",
        path: "groups",
        message: `Non-mechanical file "${file.path}" is not assigned to any topic group.`,
      });
      continue;
    }

    for (const hunk of file.hunks) {
      if (!coveredHunks.has(hunk.hunkId)) {
        issues.push({
          code: "UNCOVERED_HUNK",
          path: "groups",
          message: `Hunk "${hunk.hunkId}" of "${file.path}" is not covered by any topic group.`,
        });
      }
    }
  }

  if (
    brief.decisions.length === 0 &&
    (brief.noDecisionsReason === undefined ||
      brief.noDecisionsReason.trim().length < 10)
  ) {
    issues.push({
      code: "MISSING_DECISIONS_OR_REASON",
      path: "noDecisionsReason",
      message:
        "When decisions is empty, noDecisionsReason must explain why (>= 10 characters).",
    });
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return { ok: true, brief };
}

/** Validates an independent ReviewDocument against DiffPacket, AuthorBrief, briefHash, and 6-aspect rubric gates. */
export function validateIndependentReview(
  packet: DiffPacket,
  brief: AuthorBriefDocument,
  briefHash: string,
  rawReview: unknown,
  verificationHash?: string,
): ReviewValidationResult {
  const parsed = ReviewSchema.safeParse(rawReview);
  if (!parsed.success) {
    const issues: ValidationIssue[] = parsed.error.issues.map((issue) => ({
      code: "SCHEMA_ERROR",
      path: issue.path.length > 0 ? issue.path.join(".") : "$",
      message: issue.message,
    }));
    return { ok: false, issues };
  }

  const review = parsed.data;
  const issues: ValidationIssue[] = [];

  if (review.packetHash !== packet.packetHash) {
    issues.push({
      code: "PACKET_HASH_MISMATCH",
      path: "packetHash",
      message: `Review packetHash "${review.packetHash}" does not match packet "${packet.packetHash}".`,
      hint: `Expected packetHash: ${packet.packetHash}`,
    });
  }

  if (review.verificationHash !== verificationHash) {
    issues.push({
      code: "VERIFICATION_HASH_MISMATCH",
      path: "verificationHash",
      message:
        "Review does not target the current conditions, runs and attachments.",
      hint: "Unpack the current report and review the new evidence.",
    });
  }

  if (review.briefHash !== briefHash) {
    issues.push({
      code: "BRIEF_HASH_MISMATCH",
      path: "briefHash",
      message: `Review briefHash "${review.briefHash}" does not match brief "${briefHash}".`,
      hint: `Expected briefHash: ${briefHash}`,
    });
  }

  checkUniqueIds(review.risks, "risks", issues);
  checkUniqueIds(review.comments, "comments", issues);

  // 1. Intent judgments 1:1 with brief.intents
  const briefIntentIds = new Set(brief.intents.map((i) => i.id));
  const seenIntentIds = new Set<string>();
  for (let i = 0; i < review.intentJudgments.length; i += 1) {
    const judgment = review.intentJudgments[i];
    if (judgment === undefined) {
      continue;
    }
    if (!briefIntentIds.has(judgment.intentId)) {
      issues.push({
        code: "UNKNOWN_INTENT_ID",
        path: `intentJudgments[${i}].intentId`,
        message: `Intent judgment references unknown intentId "${judgment.intentId}".`,
        hint: `Expected intentIds: ${[...briefIntentIds].join(", ")}`,
      });
    } else if (seenIntentIds.has(judgment.intentId)) {
      issues.push({
        code: "DUPLICATE_INTENT_JUDGMENT",
        path: `intentJudgments[${i}].intentId`,
        message: `Duplicate intentJudgment for "${judgment.intentId}".`,
      });
    } else {
      seenIntentIds.add(judgment.intentId);
    }
  }
  for (const expectedId of briefIntentIds) {
    if (!seenIntentIds.has(expectedId)) {
      issues.push({
        code: "MISSING_INTENT_JUDGMENT",
        path: "intentJudgments",
        message: `Missing intentJudgment for brief intent "${expectedId}".`,
      });
    }
  }

  // 2. Group risks 1:1 with brief.groups
  const briefGroupIds = new Set(brief.groups.map((g) => g.id));
  const seenGroupIds = new Set<string>();
  for (let i = 0; i < review.groupRisks.length; i += 1) {
    const gr = review.groupRisks[i];
    if (gr === undefined) {
      continue;
    }
    if (!briefGroupIds.has(gr.groupId)) {
      issues.push({
        code: "UNKNOWN_GROUP_ID",
        path: `groupRisks[${i}].groupId`,
        message: `groupRisks references unknown groupId "${gr.groupId}".`,
        hint: `Expected groupIds: ${briefGroupIds.size > 0 ? [...briefGroupIds].join(", ") : "none"}`,
      });
    } else if (seenGroupIds.has(gr.groupId)) {
      issues.push({
        code: "DUPLICATE_GROUP_RISK",
        path: `groupRisks[${i}].groupId`,
        message: `Duplicate groupRisk for "${gr.groupId}".`,
      });
    } else {
      seenGroupIds.add(gr.groupId);
    }
  }
  for (const expectedGroupId of briefGroupIds) {
    if (!seenGroupIds.has(expectedGroupId)) {
      issues.push({
        code: "MISSING_GROUP_RISK",
        path: "groupRisks",
        message: `Missing groupRisk for brief group "${expectedGroupId}".`,
      });
    }
  }

  // 3. Anchors & line comments validation
  const fileMap = buildFileMap(packet);
  validateEvidenceList(
    review.intentJudgments,
    "intentJudgments",
    fileMap,
    issues,
  );
  validateEvidenceList(review.risks, "risks", fileMap, issues);
  validateLineAnchoredItems(review.comments, "comments", fileMap, issues);

  // 4. Fixed 6-aspect rubric & concern -> anchored finding linking
  const riskById = new Map(review.risks.map((r) => [r.id, r]));
  const commentById = new Map(review.comments.map((c) => [c.id, c]));
  const seenAspects = new Set<string>();

  for (let i = 0; i < review.rubric.length; i += 1) {
    const entry = review.rubric[i];
    if (entry === undefined) {
      continue;
    }
    if (seenAspects.has(entry.aspect)) {
      issues.push({
        code: "DUPLICATE_RUBRIC_ASPECT",
        path: `rubric[${i}].aspect`,
        message: `Duplicate rubric entry for "${entry.aspect}".`,
      });
    } else {
      seenAspects.add(entry.aspect);
    }

    if (entry.linkedFindingIds !== undefined) {
      for (let j = 0; j < entry.linkedFindingIds.length; j += 1) {
        const fid = entry.linkedFindingIds[j];
        if (fid !== undefined && !riskById.has(fid) && !commentById.has(fid)) {
          issues.push({
            code: "UNKNOWN_FINDING_ID",
            path: `rubric[${i}].linkedFindingIds[${j}]`,
            message: `Rubric "${entry.aspect}" links unknown finding id "${fid}".`,
          });
        }
      }
    }

    if (entry.status === "concern") {
      const linked = entry.linkedFindingIds ?? [];
      if (linked.length === 0) {
        issues.push({
          code: "UNLINKED_RUBRIC_CONCERN",
          path: `rubric[${i}]`,
          message: `Rubric aspect "${entry.aspect}" has status "concern" without linkedFindingIds.`,
          hint: "Link at least one risk or comment ID with a line anchor.",
        });
      } else {
        const hasAnchoredFinding = linked.some((fid) => {
          if (commentById.has(fid)) {
            return true;
          }
          const risk = riskById.get(fid);
          return (
            risk?.evidence.some(
              (a) => a.side !== undefined && a.line !== undefined,
            ) ?? false
          );
        });
        if (!hasAnchoredFinding) {
          issues.push({
            code: "CONCERN_WITHOUT_ANCHOR",
            path: `rubric[${i}].linkedFindingIds`,
            message: `Rubric aspect "${entry.aspect}" has status "concern" but none of its linked findings are anchored to a diff line.`,
            hint: "Add a line-anchored comment or a risk with side+line evidence.",
          });
        }
      }
    }
  }

  for (const aspect of RUBRIC_ASPECTS) {
    if (!seenAspects.has(aspect)) {
      issues.push({
        code: "MISSING_RUBRIC_ASPECT",
        path: "rubric",
        message: `Missing required rubric aspect "${aspect}".`,
      });
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return { ok: true, review };
}
