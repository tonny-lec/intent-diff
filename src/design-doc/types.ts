import { z } from "zod";

export const DesignDocModeSchema = z.enum(["light", "standard"]);
export type DesignDocMode = z.infer<typeof DesignDocModeSchema>;

export const DesignDocStatusSchema = z.enum([
  "draft",
  "in-review",
  "approved",
  "superseded",
  "abandoned",
]);
export type DesignDocStatus = z.infer<typeof DesignDocStatusSchema>;

export const ReviewVerdictSchema = z.enum(["approve", "revise", "block"]);
export type ReviewVerdict = z.infer<typeof ReviewVerdictSchema>;

export const RubricStatusSchema = z.enum(["pass", "concern", "n/a"]);
export type RubricStatus = z.infer<typeof RubricStatusSchema>;

export const DESIGN_DOC_RUBRIC_ASPECTS = [
  "problem-and-scope",
  "alternatives-depth",
  "concerns-honesty",
  "undecided-hygiene",
  "agent-shared-ground",
  "codebase-grounding",
] as const;

export type DesignDocRubricAspect = (typeof DESIGN_DOC_RUBRIC_ASPECTS)[number];

export type ValidationSeverity = "error" | "warning";

export interface DesignDocIssue {
  severity: ValidationSeverity;
  code: string;
  section?: string;
  line?: number;
  message: string;
  hint?: string;
}

export interface DesignDocValidationResult {
  valid: boolean;
  mode?: DesignDocMode;
  status?: DesignDocStatus;
  lineCount: number;
  lineBudgetWarn: number;
  lineBudgetError: number;
  errors: DesignDocIssue[];
  warnings: DesignDocIssue[];
  checkedPaths: string[];
  baseCommit?: string;
  driftedFiles: string[];
}

export interface ReviewValidationResult {
  valid: boolean;
  verdict?: ReviewVerdict;
  docPath?: string;
  docSha256?: string;
  errors: DesignDocIssue[];
  warnings: DesignDocIssue[];
}

export interface DetectPathResult {
  recommendedDir: string;
  existingDir?: string;
  docSiteDetected: boolean;
  docSiteSignals: string[];
  suggestedPath: string;
  baseCommit?: string;
  warning?: string;
}
