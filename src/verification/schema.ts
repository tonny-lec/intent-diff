import { z } from "zod";
import { EvidenceAnchorSchema } from "../domain/anchor-schema.js";

export const MiB = 1024 * 1024;
export const MAX_FILE = 32 * MiB;
export const MAX_TOTAL = 64 * MiB;
export const INLINE_LIMIT = 512 * 1024;
export const MAX_METADATA = 16 * MiB;
export const Hash = z.string().regex(/^[0-9a-f]{64}$/);
const Id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/);
const Text = z.string().trim().min(1).max(8192);
const Key = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}\/AC-[0-9]+$/);
const Source = z.enum([
  "user-stated",
  "spec",
  "existing-test",
  "agent-inferred",
]);
export const CriterionSchema = z.strictObject({
  id: Key,
  intent: Id,
  intentTitle: Text,
  title: Text,
  source: Source,
  reference: Text.optional(),
  given: Text,
  when: Text,
  expected: Text,
  and: z.array(Text).max(64),
  document: Text.optional(),
});
export type Criterion = z.infer<typeof CriterionSchema>;
const Snapshot = z.strictObject({
  criteria: z.array(CriterionSchema).max(1000),
  hash: Hash,
});
export const AcceptanceSchema = Snapshot.extend({
  baseline: Snapshot.optional(),
});
export type AcceptancePacket = z.infer<typeof AcceptanceSchema>;
const Binding = z.strictObject({
  criterion: Key,
  intentId: Text,
  anchors: z.array(EvidenceAnchorSchema).max(128).optional(),
});
const Required = z.strictObject({
  id: Id,
  label: Text,
  kind: z.enum(["csv", "json", "image", "video", "log", "script", "tap"]),
  criteria: z.array(Key).min(1).optional(),
  header: z.boolean().optional(),
  phase: z
    .enum([
      "before-action",
      "after-action",
      "before-change",
      "after-change",
      "during",
    ])
    .optional(),
  revision: Text.optional(),
});
export type Requirement = z.infer<typeof Required>;
const comparison = {
  criterion: Key,
  expectation: z.int().nonnegative().optional(),
  artifact: Id,
  basis: Text,
  source: Source,
  arrayKey: Text.optional(),
};
const Check = z.discriminatedUnion("kind", [
  z.strictObject({
    ...comparison,
    kind: z.literal("count"),
    expected: z.int().nonnegative(),
  }),
  z.strictObject({
    ...comparison,
    kind: z.literal("ids"),
    field: Text,
    expected: z.array(Text).max(10000),
  }),
]);
export type Comparison = z.infer<typeof Check>;
export const ScenarioSchema = z.strictObject({
  id: Id,
  title: Text,
  criteria: z.array(Key).min(1).max(100),
  environment: Text,
  steps: z.array(Text).min(1).max(100),
  required: z.array(Required).max(50),
  checks: z.array(Check).max(100),
});
export type Scenario = z.infer<typeof ScenarioSchema>;
export const PlanSchema = z.strictObject({
  schemaVersion: z.literal("1.0"),
  packetHash: Hash,
  acceptance: AcceptanceSchema,
  postHoc: z.array(CriterionSchema).max(1000),
  bindings: z.array(Binding).max(1000),
  scenarios: z.array(ScenarioSchema).min(1).max(1000),
});
export type Plan = z.infer<typeof PlanSchema>;

const Totals = z.strictObject({
  tests: z.int().nonnegative(),
  pass: z.int().nonnegative(),
  fail: z.int().nonnegative(),
  cancelled: z.int().nonnegative(),
  skipped: z.int().nonnegative(),
  todo: z.int().nonnegative(),
});
export type TestTotals = z.infer<typeof Totals>;
const Result = z.strictObject({
  index: z.int().nonnegative(),
  actual: z.union([z.int().nonnegative(), z.string()]).optional(),
  matches: z.boolean().optional(),
  error: Text.optional(),
});
export type CheckResult = z.infer<typeof Result>;
const Analysis = z.strictObject({
  error: Text.optional(),
  rows: z.int().nonnegative().optional(),
  columns: z.array(z.string()).optional(),
  cells: z.array(z.array(z.string())).optional(),
  text: z.string().optional(),
  truncated: z.boolean().optional(),
  tests: Totals.optional(),
  results: z.array(Result).optional(),
});
export type AnalysisResult = z.infer<typeof Analysis>;
export const ArtifactSchema = z.strictObject({
  id: Id,
  source: Text,
  recordedAt: z.iso.datetime(),
  sha256: Hash,
  size: z.int().nonnegative().max(MAX_FILE),
  extension: z.enum([
    "csv",
    "json",
    "png",
    "jpg",
    "webp",
    "webm",
    "mp4",
    "txt",
  ]),
  data: z
    .string()
    .max(Math.ceil(INLINE_LIMIT / 3) * 4)
    .optional(),
  analysis: Analysis,
});
export type Artifact = z.infer<typeof ArtifactSchema>;

const Execution = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("imported") }),
  z.strictObject({ kind: z.enum(["not-run", "unavailable"]), reason: Text }),
  z.strictObject({
    kind: z.literal("command"),
    argv: z.array(z.string().min(1).max(8192)).min(1),
    cwd: Text,
    startedAt: z.iso.datetime(),
    durationMs: z.int().nonnegative(),
    exitCode: z.int().nullable(),
    signal: z.string().nullable(),
    status: z.enum([
      "completed",
      "failed",
      "timeout",
      "unavailable",
      "output-limit",
      "interrupted",
    ]),
    before: Hash.nullable(),
    after: Hash.nullable(),
    planAfter: Hash.nullable(),
    stdout: z.string(),
    stderr: z.string(),
    omitted: Text.optional(),
    tests: Totals.optional(),
  }),
]);
export type CommandRecord = Extract<
  z.infer<typeof Execution>,
  { kind: "command" }
>;
export const RunSchema = z.strictObject({
  id: z.uuid(),
  recordedAt: z.iso.datetime(),
  packetHash: Hash,
  planHash: Hash,
  scenario: ScenarioSchema,
  criteria: z.array(CriterionSchema).min(1),
  bindings: z.array(Binding),
  execution: Execution,
  artifacts: z.array(ArtifactSchema).max(50),
  omissions: z.array(z.strictObject({ id: Id, reason: Text })).max(50),
  runHash: Hash,
});
export type Run = z.infer<typeof RunSchema>;
export const RecordsSchema = z.strictObject({
  schemaVersion: z.literal("1.0"),
  runs: z.array(RunSchema).max(2000),
});
export const VerificationSchema = z.strictObject({
  plan: PlanSchema,
  runs: RecordsSchema.shape.runs,
  attachmentIssues: z.array(
    z.strictObject({
      runId: z.uuid(),
      artifact: Id,
      status: z.enum(["missing", "mismatch"]),
    }),
  ),
});
export type Verification = z.infer<typeof VerificationSchema>;
