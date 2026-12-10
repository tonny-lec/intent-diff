import { z } from "zod";

export const NonEmptyString = z
  .string()
  .min(1)
  .refine((s) => s.trim().length > 0, {
    message: "Must not be blank",
  });

export const EvidenceAnchorSchema = z
  .object({
    path: NonEmptyString,
    side: z.enum(["new", "old"]).optional(),
    line: z.number().int().positive().optional(),
  })
  .refine((a) => (a.line === undefined) === (a.side === undefined), {
    message: "side and line must be provided together",
  });

export const RiskSeveritySchema = z.enum(["high", "medium", "low"]);

export type EvidenceAnchor = z.infer<typeof EvidenceAnchorSchema>;
export type RiskSeverity = z.infer<typeof RiskSeveritySchema>;
