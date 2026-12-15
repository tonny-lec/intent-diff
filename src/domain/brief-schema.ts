import { createHash } from "node:crypto";
import { z } from "zod";
import { EvidenceAnchorSchema, NonEmptyString } from "./anchor-schema.js";

export const AnnotationKindSchema = z.enum([
  "why",
  "walkthrough",
  "tradeoff",
  "assumption",
]);

export const BriefIntentSchema = z.object({
  id: NonEmptyString,
  statement: NonEmptyString,
  authorSummary: NonEmptyString,
  evidence: z.array(EvidenceAnchorSchema),
});

export const BriefGroupFileRefSchema = z.object({
  path: NonEmptyString,
  hunkIds: z.array(NonEmptyString).min(1).optional(),
  note: z.string().optional(),
});

export const BriefGroupSchema = z.object({
  id: NonEmptyString,
  order: z.number().int().positive(),
  title: NonEmptyString,
  summary: NonEmptyString,
  files: z.array(BriefGroupFileRefSchema).min(1),
});

export const GroupRelationSchema = z.object({
  from: NonEmptyString,
  to: NonEmptyString,
  label: z.string().min(1).max(48),
});

export const DesignDecisionSchema = z.object({
  id: NonEmptyString,
  title: NonEmptyString,
  choice: NonEmptyString,
  reason: NonEmptyString,
  alternatives: NonEmptyString,
  evidence: z.array(EvidenceAnchorSchema),
});

export const VerificationFactsSchema = z
  .object({
    verified: z.array(NonEmptyString),
    unverified: z.array(NonEmptyString),
  })
  .refine((v) => v.verified.length + v.unverified.length >= 1, {
    message: "At least one verified or unverified item is required",
  });

export const AuthorAnnotationSchema = z
  .object({
    id: NonEmptyString,
    path: NonEmptyString,
    side: z.enum(["new", "old"]),
    line: z.number().int().positive(),
    endLine: z.number().int().positive().optional(),
    kind: AnnotationKindSchema,
    body: NonEmptyString,
  })
  .refine((c) => c.endLine === undefined || c.endLine >= c.line, {
    message: "endLine must be greater than or equal to line",
    path: ["endLine"],
  });

export const AuthorBriefSchema = z.object({
  schemaVersion: z.literal("2.0"),
  packetHash: z.string().regex(/^[0-9a-f]{64}$/),
  summary: z.object({
    headline: NonEmptyString,
    overview: NonEmptyString,
  }),
  intents: z.array(BriefIntentSchema).min(1),
  groups: z.array(BriefGroupSchema),
  relations: z.array(GroupRelationSchema),
  decisions: z.array(DesignDecisionSchema),
  noDecisionsReason: NonEmptyString.optional(),
  verification: VerificationFactsSchema,
  annotations: z.array(AuthorAnnotationSchema),
});

export type AnnotationKind = z.infer<typeof AnnotationKindSchema>;
export type BriefIntent = z.infer<typeof BriefIntentSchema>;
export type BriefGroupFileRef = z.infer<typeof BriefGroupFileRefSchema>;
export type BriefGroup = z.infer<typeof BriefGroupSchema>;
export type GroupRelation = z.infer<typeof GroupRelationSchema>;
export type DesignDecision = z.infer<typeof DesignDecisionSchema>;
export type VerificationFacts = z.infer<typeof VerificationFactsSchema>;
export type AuthorAnnotation = z.infer<typeof AuthorAnnotationSchema>;
export type AuthorBriefDocument = z.infer<typeof AuthorBriefSchema>;

/** Generates the canonical JSON Schema for AuthorBriefDocument. */
export function getBriefJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(AuthorBriefSchema);
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeValue(entry);
      }
    }
    return sorted;
  }
  return value;
}

/** Computes a deterministic SHA-256 hash over canonicalized AuthorBriefDocument JSON. */
export function computeBriefHash(brief: AuthorBriefDocument): string {
  return hashDocument(brief);
}

export function hashDocument(value: unknown): string {
  const canonical = JSON.stringify(canonicalizeValue(value));
  return createHash("sha256").update(canonical).digest("hex");
}
