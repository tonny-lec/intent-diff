export type FileCategory = "code" | "doc" | "mechanical";

export type FileChangeStatus = "added" | "modified" | "deleted" | "renamed";

export type DiffSide = "old" | "new";

export type DiffLine =
  | {
      readonly kind: "context";
      readonly oldLine: number;
      readonly newLine: number;
      readonly content: string;
    }
  | {
      readonly kind: "add";
      readonly oldLine: null;
      readonly newLine: number;
      readonly content: string;
    }
  | {
      readonly kind: "delete";
      readonly oldLine: number;
      readonly newLine: null;
      readonly content: string;
    };

export interface DiffHunk {
  readonly hunkId: string;
  readonly header: string;
  readonly oldStart: number;
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
  readonly lines: readonly DiffLine[];
}

export interface FileDiff {
  readonly fileId: string;
  readonly path: string;
  readonly oldPath: string | null;
  readonly status: FileChangeStatus;
  readonly category: FileCategory;
  readonly categoryReason: string;
  readonly isBinary: boolean;
  readonly additions: number;
  readonly deletions: number;
  readonly contentOmitted: boolean;
  readonly hunks: readonly DiffHunk[];
}

export interface DiffPacketStats {
  readonly totalFiles: number;
  readonly codeFiles: number;
  readonly docFiles: number;
  readonly mechanicalFiles: number;
  readonly additions: number;
  readonly deletions: number;
}

export interface DiffPacket {
  readonly schemaVersion: "1.0";
  readonly packetHash: string;
  readonly generatedAt: string;
  readonly repoName: string;
  readonly baseRef: string;
  readonly baseCommit: string;
  readonly mergeBaseCommit: string;
  readonly headRef: string;
  readonly headCommit: string;
  readonly includeWorkingTree: boolean;
  readonly stats: DiffPacketStats;
  readonly files: readonly FileDiff[];
}
