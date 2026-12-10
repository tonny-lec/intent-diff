import type { DiffPacket, DiffSide, FileDiff } from "./diff-types.js";
import { type ReviewDocument, ReviewSchema } from "./review-schema.js";

export type ValidationIssueCode =
  | "SCHEMA_ERROR"
  | "PACKET_HASH_MISMATCH"
  | "DUPLICATE_ID"
  | "DUPLICATE_GROUP_ORDER"
  | "UNKNOWN_FILE"
  | "UNKNOWN_HUNK_ID"
  | "OMITTED_FILE_COMMENT"
  | "INVALID_LINE_ANCHOR"
  | "UNCOVERED_FILE"
  | "UNCOVERED_HUNK";

export interface ValidationIssue {
  readonly code: ValidationIssueCode;
  readonly path: string;
  readonly message: string;
  readonly hint?: string;
}

export type ValidationResult =
  | { readonly ok: true; readonly review: ReviewDocument }
  | { readonly ok: false; readonly issues: readonly ValidationIssue[] };

interface IndexedFile {
  readonly file: FileDiff;
  readonly hunkIds: ReadonlySet<string>;
  readonly oldLines: ReadonlySet<number>;
  readonly newLines: ReadonlySet<number>;
}

function indexFile(file: FileDiff): IndexedFile {
  const hunkIds = new Set<string>();
  const oldLines = new Set<number>();
  const newLines = new Set<number>();

  for (const hunk of file.hunks) {
    hunkIds.add(hunk.hunkId);
    for (const line of hunk.lines) {
      if (line.oldLine !== null) {
        oldLines.add(line.oldLine);
      }
      if (line.newLine !== null) {
        newLines.add(line.newLine);
      }
    }
  }

  return { file, hunkIds, oldLines, newLines };
}

function formatLineRanges(lines: ReadonlySet<number>): string {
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
  anchor: {
    readonly path: string;
    readonly side?: DiffSide | undefined;
    readonly line?: number | undefined;
  },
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

/** Validates a review document against the Zod schema, packetHash, file/line anchors, and coverage rules. */
export function validateReview(
  packet: DiffPacket,
  rawReview: unknown,
): ValidationResult {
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

  checkUniqueIds(review.intents, "intents", issues);
  checkUniqueIds(review.risks, "risks", issues);
  checkUniqueIds(review.groups, "groups", issues);
  checkUniqueIds(review.comments, "comments", issues);

  const seenOrders = new Set<number>();
  for (let i = 0; i < review.groups.length; i += 1) {
    const group = review.groups[i];
    if (group === undefined) {
      continue;
    }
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

  const fileMap = new Map<string, IndexedFile>();
  for (const file of packet.files) {
    fileMap.set(file.path, indexFile(file));
  }

  for (let i = 0; i < review.intents.length; i += 1) {
    const intent = review.intents[i];
    if (intent === undefined) {
      continue;
    }
    for (let j = 0; j < intent.evidence.length; j += 1) {
      const anchor = intent.evidence[j];
      if (anchor !== undefined) {
        validateEvidenceAnchor(
          anchor,
          `intents[${i}].evidence[${j}]`,
          fileMap,
          issues,
        );
      }
    }
  }

  for (let i = 0; i < review.risks.length; i += 1) {
    const risk = review.risks[i];
    if (risk === undefined) {
      continue;
    }
    for (let j = 0; j < risk.evidence.length; j += 1) {
      const anchor = risk.evidence[j];
      if (anchor !== undefined) {
        validateEvidenceAnchor(
          anchor,
          `risks[${i}].evidence[${j}]`,
          fileMap,
          issues,
        );
      }
    }
  }

  const coveredAllHunks = new Set<string>();
  const coveredHunkIdsByFile = new Map<string, Set<string>>();

  for (let i = 0; i < review.groups.length; i += 1) {
    const group = review.groups[i];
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

  for (let i = 0; i < review.comments.length; i += 1) {
    const comment = review.comments[i];
    if (comment === undefined) {
      continue;
    }
    const indexed = fileMap.get(comment.path);
    if (indexed === undefined) {
      issues.push({
        code: "UNKNOWN_FILE",
        path: `comments[${i}].path`,
        message: `Comment "${comment.id}" references unknown file "${comment.path}".`,
      });
      continue;
    }

    if (indexed.file.contentOmitted) {
      issues.push({
        code: "OMITTED_FILE_COMMENT",
        path: `comments[${i}]`,
        message: `Comment "${comment.id}" targets omitted file "${comment.path}" (${indexed.file.categoryReason}).`,
      });
      continue;
    }

    const validLines = getLineSet(indexed, comment.side);
    const rangeHint = `Valid ${comment.side} lines: ${formatLineRanges(validLines)}`;

    if (!validLines.has(comment.line)) {
      issues.push({
        code: "INVALID_LINE_ANCHOR",
        path: `comments[${i}].line`,
        message: `Comment "${comment.id}" targets ${comment.side}:${comment.line}, which is not in "${comment.path}" diff hunks.`,
        hint: rangeHint,
      });
    }

    if (comment.endLine !== undefined && !validLines.has(comment.endLine)) {
      issues.push({
        code: "INVALID_LINE_ANCHOR",
        path: `comments[${i}].endLine`,
        message: `Comment "${comment.id}" endLine ${comment.side}:${comment.endLine} is not in "${comment.path}" diff hunks.`,
        hint: rangeHint,
      });
    }
  }

  for (const file of packet.files) {
    if (file.category === "mechanical" || file.isBinary) {
      continue;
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

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return { ok: true, review };
}
