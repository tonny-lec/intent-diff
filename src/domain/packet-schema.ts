import { z } from "zod";
import type { DiffPacket } from "./diff-types.js";

const DiffLineSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("context"),
    oldLine: z.number().int().positive(),
    newLine: z.number().int().positive(),
    content: z.string(),
  }),
  z.object({
    kind: z.literal("add"),
    oldLine: z.null(),
    newLine: z.number().int().positive(),
    content: z.string(),
  }),
  z.object({
    kind: z.literal("delete"),
    oldLine: z.number().int().positive(),
    newLine: z.null(),
    content: z.string(),
  }),
]);

const DiffHunkSchema = z.object({
  hunkId: z.string().min(1),
  header: z.string(),
  oldStart: z.number().int().nonnegative(),
  oldCount: z.number().int().nonnegative(),
  newStart: z.number().int().nonnegative(),
  newCount: z.number().int().nonnegative(),
  lines: z.array(DiffLineSchema),
});

const FileDiffSchema = z.object({
  fileId: z.string().min(1),
  path: z.string().min(1),
  oldPath: z.string().nullable(),
  status: z.enum(["added", "modified", "deleted", "renamed"]),
  category: z.enum(["code", "doc", "mechanical"]),
  categoryReason: z.string().min(1),
  isBinary: z.boolean(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  contentOmitted: z.boolean(),
  hunks: z.array(DiffHunkSchema),
});

export const DiffPacketSchema: z.ZodType<DiffPacket> = z.object({
  schemaVersion: z.literal("1.0"),
  packetHash: z.string().regex(/^[0-9a-f]{64}$/),
  generatedAt: z.string().min(1),
  repoName: z.string().min(1),
  baseRef: z.string().min(1),
  baseCommit: z.string().min(1),
  mergeBaseCommit: z.string().min(1),
  headRef: z.string().min(1),
  headCommit: z.string().min(1),
  includeWorkingTree: z.boolean(),
  stats: z.object({
    totalFiles: z.number().int().nonnegative(),
    codeFiles: z.number().int().nonnegative(),
    docFiles: z.number().int().nonnegative(),
    mechanicalFiles: z.number().int().nonnegative(),
    additions: z.number().int().nonnegative(),
    deletions: z.number().int().nonnegative(),
  }),
  files: z.array(FileDiffSchema),
});

/** Parses untrusted JSON input into a validated DiffPacket. */
export function parseDiffPacket(input: unknown): DiffPacket {
  return DiffPacketSchema.parse(input);
}
