import { z } from "zod";

const NonEmptyString = z.string().min(1);

export const EvidenceAnchorSchema = z
  .object({
    path: NonEmptyString,
    side: z.enum(["new", "old"]).optional(),
    line: z.number().int().positive().optional(),
  })
  .refine((a) => (a.line === undefined) === (a.side === undefined), {
    message: "side and line must be provided together",
  });

export const IntentStatusSchema = z.enum([
  "aligned",
  "partial",
  "drift",
  "unverified",
]);

export const RiskSeveritySchema = z.enum(["high", "medium", "low"]);

export const VerdictSchema = z.enum(["ready", "needs-attention", "block"]);

export const CommentKindSchema = z.enum([
  "intent-check",
  "risk",
  "question",
  "note",
]);

export const IntentItemSchema = z.object({
  id: NonEmptyString,
  statement: NonEmptyString,
  status: IntentStatusSchema,
  rationale: NonEmptyString,
  evidence: z.array(EvidenceAnchorSchema),
});

export const RiskItemSchema = z.object({
  id: NonEmptyString,
  severity: RiskSeveritySchema,
  title: NonEmptyString,
  detail: NonEmptyString,
  evidence: z.array(EvidenceAnchorSchema),
});

export const GroupFileRefSchema = z.object({
  path: NonEmptyString,
  hunkIds: z.array(NonEmptyString).min(1).optional(),
  note: z.string().optional(),
});

export const TopicGroupSchema = z.object({
  id: NonEmptyString,
  order: z.number().int().positive(),
  title: NonEmptyString,
  summary: NonEmptyString,
  risk: RiskSeveritySchema,
  files: z.array(GroupFileRefSchema).min(1),
});

export const LineCommentSchema = z
  .object({
    id: NonEmptyString,
    path: NonEmptyString,
    side: z.enum(["new", "old"]),
    line: z.number().int().positive(),
    endLine: z.number().int().positive().optional(),
    kind: CommentKindSchema,
    body: NonEmptyString,
  })
  .refine((c) => c.endLine === undefined || c.endLine >= c.line, {
    message: "endLine must be greater than or equal to line",
    path: ["endLine"],
  });

export const ReviewSchema = z.object({
  schemaVersion: z.literal("1.0"),
  packetHash: z.string().regex(/^[0-9a-f]{64}$/),
  summary: z.object({
    headline: NonEmptyString,
    overview: NonEmptyString,
    verdict: VerdictSchema,
  }),
  intents: z.array(IntentItemSchema).min(1),
  risks: z.array(RiskItemSchema),
  groups: z.array(TopicGroupSchema),
  comments: z.array(LineCommentSchema),
});

export type EvidenceAnchor = z.infer<typeof EvidenceAnchorSchema>;
export type IntentItem = z.infer<typeof IntentItemSchema>;
export type RiskItem = z.infer<typeof RiskItemSchema>;
export type GroupFileRef = z.infer<typeof GroupFileRefSchema>;
export type TopicGroup = z.infer<typeof TopicGroupSchema>;
export type LineComment = z.infer<typeof LineCommentSchema>;
export type ReviewDocument = z.infer<typeof ReviewSchema>;

/** Generates the canonical JSON Schema for ReviewDocument. */
export function getReviewJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(ReviewSchema);
}
