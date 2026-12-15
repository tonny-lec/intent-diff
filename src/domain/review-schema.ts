import { z } from "zod";
import {
  EvidenceAnchorSchema,
  NonEmptyString,
  RiskSeveritySchema,
} from "./anchor-schema.js";

export const RUBRIC_ASPECTS = [
  "intent-alignment",
  "correctness-edge-cases",
  "blast-radius-compatibility",
  "security-reliability",
  "author-claim-consistency",
  "verification-adequacy",
] as const;

export const RubricAspectSchema = z.enum(RUBRIC_ASPECTS);
export const RubricStatusSchema = z.enum(["pass", "concern", "n/a"]);
export const IntentStatusSchema = z.enum([
  "aligned",
  "partial",
  "drift",
  "unverified",
]);
export const VerdictSchema = z.enum(["ready", "needs-attention", "block"]);
export const ReviewCommentKindSchema = z.enum([
  "contradiction",
  "risk",
  "drift",
  "question",
  "note",
]);

export const IntentJudgmentSchema = z.object({
  intentId: NonEmptyString,
  status: IntentStatusSchema,
  rationale: NonEmptyString,
  evidence: z.array(EvidenceAnchorSchema),
});

export const RubricEntrySchema = z.object({
  aspect: RubricAspectSchema,
  status: RubricStatusSchema,
  rationale: NonEmptyString,
  linkedFindingIds: z.array(NonEmptyString).optional(),
});

export const GroupRiskSchema = z.object({
  groupId: NonEmptyString,
  risk: RiskSeveritySchema,
});

export const RiskItemSchema = z.object({
  id: NonEmptyString,
  severity: RiskSeveritySchema,
  title: NonEmptyString,
  detail: NonEmptyString,
  evidence: z.array(EvidenceAnchorSchema),
});

export const ReviewCommentSchema = z
  .object({
    id: NonEmptyString,
    path: NonEmptyString,
    side: z.enum(["new", "old"]),
    line: z.number().int().positive(),
    endLine: z.number().int().positive().optional(),
    kind: ReviewCommentKindSchema,
    body: NonEmptyString,
  })
  .refine((c) => c.endLine === undefined || c.endLine >= c.line, {
    message: "endLine must be greater than or equal to line",
    path: ["endLine"],
  });

export const ReviewSchema = z.object({
  schemaVersion: z.literal("2.0"),
  packetHash: z.string().regex(/^[0-9a-f]{64}$/),
  briefHash: z.string().regex(/^[0-9a-f]{64}$/),
  verificationHash: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  verdict: VerdictSchema,
  overview: NonEmptyString,
  intentJudgments: z.array(IntentJudgmentSchema).min(1),
  rubric: z.array(RubricEntrySchema).min(1),
  groupRisks: z.array(GroupRiskSchema),
  risks: z.array(RiskItemSchema),
  comments: z.array(ReviewCommentSchema),
});

export type RubricAspect = z.infer<typeof RubricAspectSchema>;
export type RubricStatus = z.infer<typeof RubricStatusSchema>;
export type IntentStatus = z.infer<typeof IntentStatusSchema>;
export type Verdict = z.infer<typeof VerdictSchema>;
export type ReviewCommentKind = z.infer<typeof ReviewCommentKindSchema>;
export type IntentJudgment = z.infer<typeof IntentJudgmentSchema>;
export type RubricEntry = z.infer<typeof RubricEntrySchema>;
export type GroupRisk = z.infer<typeof GroupRiskSchema>;
export type RiskItem = z.infer<typeof RiskItemSchema>;
export type ReviewComment = z.infer<typeof ReviewCommentSchema>;
export type ReviewDocument = z.infer<typeof ReviewSchema>;

/** Generates the canonical JSON Schema for ReviewDocument. */
export function getReviewJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(ReviewSchema);
}
