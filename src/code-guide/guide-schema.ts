import { z } from "zod";
import {
  CodeGuideArchetypeSchema,
  type CodeGuidePacket,
} from "./packet-schema.js";

export const LineRangeSchema = z
  .object({
    startLine: z.number().int().min(1),
    endLine: z.number().int().min(1),
  })
  .strict();

export const EvidenceKindSchema = z.enum(["fact", "idiom", "inference"]);
export const SectionTierSchema = z.enum(["core", "supporting", "boilerplate"]);
export const IdiomAxisSchema = z.enum([
  "types-contracts",
  "async-time",
  "declarative-data",
  "side-effects-state",
  "language-framework-idiom",
]);
export const WatchoutKindSchema = z.enum([
  "invariant",
  "failure-mode",
  "ai-watchout",
]);

export const FlowStepSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    detail: z.string().min(1),
    kind: z.enum(["input", "step", "decision", "io", "state", "output"]),
    lineRange: LineRangeSchema.optional(),
  })
  .strict();

export const ContractParamSchema = z
  .object({
    name: z.string().min(1),
    description: z.string().min(1),
    typeHint: z.string().min(1).optional(),
  })
  .strict();

export const CallerRefSchema = z
  .object({
    location: z.string().min(1),
    role: z.string().min(1),
    evidence: EvidenceKindSchema,
  })
  .strict();

export const OverviewSchema = z
  .object({
    oneLineSummary: z.string().min(1),
    businessContext: z.string().min(1),
    inputs: z.array(ContractParamSchema),
    outputs: z.array(ContractParamSchema),
    sideEffects: z.array(z.string().min(1)),
    callers: z.array(CallerRefSchema),
    flowSteps: z.array(FlowStepSchema).min(2).max(10),
  })
  .strict();

export const AlgorithmStepSchema = z
  .object({
    step: z.number().int().min(1),
    summary: z.string().min(1),
    lineRange: LineRangeSchema,
  })
  .strict();

export const TraceStepSchema = z
  .object({
    label: z.string().min(1),
    value: z.string().min(1),
    note: z.string().min(1).optional(),
  })
  .strict();

export const TraceExampleSchema = z
  .object({
    scenario: z.string().min(1),
    steps: z.array(TraceStepSchema).min(2).max(8),
  })
  .strict();

export const CodeSectionSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    tier: SectionTierSchema,
    lineRange: LineRangeSchema,
    symbols: z.array(z.string().min(1)).optional(),
    what: z.string().min(1),
    why: z.string().min(1),
    evidence: EvidenceKindSchema,
    evidenceNote: z.string().min(1).optional(),
    alternative: z.string().min(1).optional(),
    traceExample: TraceExampleSchema.optional(),
  })
  .strict();

export const BoundaryItemSchema = z
  .object({
    kind: z.enum(["explicit-import", "implicit-framework"]),
    name: z.string().min(1),
    assumption: z.string().min(1),
    lineRange: LineRangeSchema.optional(),
    evidence: EvidenceKindSchema,
  })
  .strict();

export const IdiomCardSchema = z
  .object({
    axis: IdiomAxisSchema,
    universalConcept: z.string().min(1),
    languageForm: z.string().min(1),
    explanation: z.string().min(1),
    lineRange: LineRangeSchema,
  })
  .strict();

export const WatchoutItemSchema = z
  .object({
    kind: WatchoutKindSchema,
    title: z.string().min(1),
    detail: z.string().min(1),
    impact: z.string().min(1),
    evidence: EvidenceKindSchema,
    lineRange: LineRangeSchema.optional(),
  })
  .strict();

export const VocabularyItemSchema = z
  .object({
    term: z.string().min(1),
    universalMeaning: z.string().min(1),
    aiPromptPhrase: z.string().min(1),
  })
  .strict();

export const ThoughtExperimentAnswerSchema = z
  .object({
    targetLines: z.array(LineRangeSchema).min(1),
    approach: z.string().min(1),
    aiPromptExample: z.string().min(1),
    pitfall: z.string().min(1),
  })
  .strict();

export const ThoughtExperimentSchema = z
  .object({
    question: z.string().min(1),
    answer: ThoughtExperimentAnswerSchema,
  })
  .strict();

export const CodeGuideSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    fileSha256: z.string().regex(/^[0-9a-f]{64}$/),
    lang: z.enum(["ja", "en"]),
    archetype: CodeGuideArchetypeSchema,
    overview: OverviewSchema,
    algorithm: z.array(AlgorithmStepSchema).min(1).max(12),
    sections: z.array(CodeSectionSchema).min(1),
    boundaries: z.array(BoundaryItemSchema),
    idioms: z.array(IdiomCardSchema),
    watchouts: z.array(WatchoutItemSchema).max(5),
    vocabulary: z.array(VocabularyItemSchema).min(3).max(5),
    thoughtExperiment: ThoughtExperimentSchema,
  })
  .strict();

export type LineRange = z.infer<typeof LineRangeSchema>;
export type EvidenceKind = z.infer<typeof EvidenceKindSchema>;
export type SectionTier = z.infer<typeof SectionTierSchema>;
export type IdiomAxis = z.infer<typeof IdiomAxisSchema>;
export type WatchoutKind = z.infer<typeof WatchoutKindSchema>;
export type FlowStep = z.infer<typeof FlowStepSchema>;
export type CodeSection = z.infer<typeof CodeSectionSchema>;
export type BoundaryItem = z.infer<typeof BoundaryItemSchema>;
export type IdiomCard = z.infer<typeof IdiomCardSchema>;
export type WatchoutItem = z.infer<typeof WatchoutItemSchema>;
export type VocabularyItem = z.infer<typeof VocabularyItemSchema>;
export type ThoughtExperiment = z.infer<typeof ThoughtExperimentSchema>;
export type CodeGuideDocument = z.infer<typeof CodeGuideSchema>;

/** Generates the canonical JSON Schema for CodeGuideDocument. */
export function getCodeGuideJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(CodeGuideSchema);
}

/** Builds a deterministic starter worksheet and JSON skeleton from an extracted packet. */
export function generateCodeGuideWorksheet(
  packet: CodeGuidePacket,
  lang: "ja" | "en" = "ja",
): Record<string, unknown> {
  const endLine = packet.focus?.endLine ?? packet.totalLines;
  const startLine = packet.focus?.startLine ?? 1;
  const isDeclarative = packet.hints.suggestedArchetype === "declarative";
  const firstImport = packet.hints.imports[0];

  const boundariesSkeleton =
    firstImport !== undefined
      ? [
          {
            kind: "explicit-import" as const,
            name: firstImport.source,
            assumption: "<What this dependency provides and assumes>",
            lineRange: {
              startLine: firstImport.line,
              endLine: firstImport.line,
            },
            evidence: "fact" as const,
          },
        ]
      : [];

  return {
    instructions: {
      rule: "Fill skeleton using exact 1-based line numbers from packet.lines. Never copy full source code or raw HTML/Mermaid.",
      limits: {
        coreSections: isDeclarative ? "0..5" : "1..5",
        watchouts: "0..5",
        vocabulary: "3..5",
        algorithmSteps: "1..12",
        flowSteps: "2..10",
      },
      evidenceTags: {
        fact: "Directly verified in this file or read-only grounding (callers, imported types, tests, git log).",
        idiom: "Standard language or framework convention.",
        inference:
          "Reasonable hypothesis not explicitly proven in code; explain uncertainty in evidenceNote.",
      },
    },
    fileMeta: {
      displayPath: packet.displayPath,
      language: packet.language,
      totalLines: packet.totalLines,
      fileSha256: packet.fileSha256,
      ...(packet.gitCommit !== undefined
        ? { gitCommit: packet.gitCommit }
        : {}),
      ...(packet.focus !== undefined ? { focus: packet.focus } : {}),
    },
    hints: packet.hints,
    skeleton: {
      schemaVersion: "1.0",
      fileSha256: packet.fileSha256,
      lang,
      archetype: packet.hints.suggestedArchetype,
      overview: {
        oneLineSummary: "<1-sentence role of this file>",
        businessContext: "<Concrete business/domain context example>",
        inputs: [
          {
            name: "<input name>",
            description: "<what it carries>",
          },
        ],
        outputs: [
          {
            name: "<output name>",
            description: "<what is returned or emitted>",
          },
        ],
        sideEffects: [],
        callers: [],
        flowSteps: [
          {
            id: "F1",
            label: "<Input / Trigger>",
            detail: "<What enters the file>",
            kind: "input",
            lineRange: { startLine, endLine: startLine },
          },
          {
            id: "F2",
            label: "<Output / Result>",
            detail: "<What leaves the file>",
            kind: "output",
            lineRange: { startLine: endLine, endLine },
          },
        ],
      },
      algorithm: [
        {
          step: 1,
          summary: "<Step 1 in plain language without syntax>",
          lineRange: { startLine, endLine },
        },
      ],
      sections: [
        {
          id: "S1",
          title: "<Core mechanism title>",
          tier: "core",
          lineRange: { startLine, endLine },
          what: "<What this block does>",
          why: "<Why written this way instead of alternatives>",
          evidence: "fact",
          alternative: "<Alternative approach and trade-off>",
          ...(isDeclarative
            ? {}
            : {
                traceExample: {
                  scenario: "<Realistic sample input>",
                  steps: [
                    { label: "Input", value: "<sample input>" },
                    { label: "Output", value: "<sample output>" },
                  ],
                },
              }),
        },
      ],
      boundaries: boundariesSkeleton,
      idioms: [],
      watchouts: [],
      vocabulary: [
        {
          term: "<Keyword 1>",
          universalMeaning: "<Language-agnostic concept>",
          aiPromptPhrase: "<1-line instruction phrase to give an AI>",
        },
        {
          term: "<Keyword 2>",
          universalMeaning: "<Language-agnostic concept>",
          aiPromptPhrase: "<1-line instruction phrase to give an AI>",
        },
        {
          term: "<Keyword 3>",
          universalMeaning: "<Language-agnostic concept>",
          aiPromptPhrase: "<1-line instruction phrase to give an AI>",
        },
      ],
      thoughtExperiment: {
        question:
          "<If requirement X changes, where and how should this file change?>",
        answer: {
          targetLines: [{ startLine, endLine }],
          approach: "<Structural modification steps>",
          aiPromptExample:
            "<Concrete prompt to instruct an AI to make this change>",
          pitfall: "<Common invariant or edge case easy to break>",
        },
      },
    },
  };
}
