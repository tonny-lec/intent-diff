import type { FileDiff } from "./diff-types.js";

/** Returns true when a changed file should appear in reading groups rather than the collapsed mechanical section. */
export function isNonMechanicalFile(file: FileDiff): boolean {
  return file.category !== "mechanical" && !file.isBinary;
}

/** Returns true when a changed code file has diff hunks requiring at least one author explanation. */
export function requiresFileExplanation(file: FileDiff): boolean {
  return (
    file.category === "code" && !file.contentOmitted && file.hunks.length > 0
  );
}

/** Collects all valid hunk IDs and old/new diff line numbers present in a FileDiff. */
export function collectFileIndex(file: FileDiff): {
  readonly hunkIds: Set<string>;
  readonly oldLines: Set<number>;
  readonly newLines: Set<number>;
} {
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

  return { hunkIds, oldLines, newLines };
}
