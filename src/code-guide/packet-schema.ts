import { z } from "zod";

export const CodeGuideArchetypeSchema = z.enum([
  "transform",
  "workflow",
  "ui",
  "declarative",
]);

export const FocusRangeSchema = z
  .object({
    query: z.string().min(1),
    startLine: z.number().int().min(1),
    endLine: z.number().int().min(1),
    matchedSymbol: z.string().min(1).optional(),
  })
  .strict();

export const StaticImportHintSchema = z
  .object({
    line: z.number().int().min(1),
    raw: z.string().min(1),
    source: z.string().min(1),
  })
  .strict();

export const StaticSymbolKindSchema = z.enum([
  "function",
  "class",
  "interface",
  "type",
  "const",
  "component",
  "export",
]);

export const StaticSymbolHintSchema = z
  .object({
    line: z.number().int().min(1),
    kind: StaticSymbolKindSchema,
    name: z.string().min(1),
  })
  .strict();

export const CodeGuideHintsSchema = z
  .object({
    suggestedArchetype: CodeGuideArchetypeSchema,
    imports: z.array(StaticImportHintSchema),
    symbols: z.array(StaticSymbolHintSchema),
    warnings: z.array(z.string()),
  })
  .strict();

export const CodeGuidePacketSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    targetFile: z.string().min(1),
    displayPath: z.string().min(1),
    language: z.string().min(1),
    fileSha256: z.string().regex(/^[0-9a-f]{64}$/),
    gitCommit: z.string().min(7).max(40).optional(),
    extractedAt: z.string().min(1),
    totalLines: z.number().int().min(1),
    lines: z.array(z.string()).min(1),
    focus: FocusRangeSchema.optional(),
    hints: CodeGuideHintsSchema,
  })
  .strict();

export type CodeGuideArchetype = z.infer<typeof CodeGuideArchetypeSchema>;
export type FocusRange = z.infer<typeof FocusRangeSchema>;
export type StaticImportHint = z.infer<typeof StaticImportHintSchema>;
export type StaticSymbolKind = z.infer<typeof StaticSymbolKindSchema>;
export type StaticSymbolHint = z.infer<typeof StaticSymbolHintSchema>;
export type CodeGuideHints = z.infer<typeof CodeGuideHintsSchema>;
export type CodeGuidePacket = z.infer<typeof CodeGuidePacketSchema>;

/** Parses and validates an untrusted CodeGuidePacket JSON payload. */
export function parseCodeGuidePacket(input: unknown): CodeGuidePacket {
  return CodeGuidePacketSchema.parse(input);
}
