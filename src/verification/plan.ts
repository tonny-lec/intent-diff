import { createHash, randomUUID } from "node:crypto";
import {
  type AuthorBriefDocument,
  hashDocument,
} from "../domain/brief-schema.js";
import type { DiffPacket } from "../domain/diff-types.js";
import { collectFileIndex } from "../domain/file-helpers.js";
import {
  type Criterion,
  MAX_TOTAL,
  type Plan,
  PlanSchema,
  type Run,
  RunSchema,
  type Scenario,
  type Verification,
} from "./schema.js";

export function unique(ids: string[], label: string) {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) throw new Error(`Duplicate ${label} ${id}`);
    seen.add(id);
  }
}

export function criteriaOf(plan: Plan): Criterion[] {
  return [...plan.acceptance.criteria, ...plan.postHoc];
}

function validateScenario(s: Scenario, keys: Set<string>) {
  unique(s.criteria, "scenario reference");
  unique(
    s.required.map((r) => r.id),
    "artifact",
  );
  for (const id of s.criteria)
    if (!keys.has(id)) throw new Error(`Unknown criterion ${id}`);
  for (const r of s.required) {
    if (r.criteria) {
      unique(r.criteria, "artifact criterion");
      if (r.criteria.some((id) => !s.criteria.includes(id)))
        throw new Error("Unknown artifact criterion");
    }
    if ((r.kind === "csv") !== (r.header !== undefined))
      throw new Error(`Specify header true or false for CSV only: ${r.id}`);
    if (
      (r.phase === "before-change" || r.phase === "after-change") &&
      !r.revision
    )
      throw new Error(`Missing revision for ${r.id}`);
  }
  for (const check of s.checks) {
    const req = s.required.find((r) => r.id === check.artifact);
    if (
      !s.criteria.includes(check.criterion) ||
      !req ||
      (req.criteria && !req.criteria.includes(check.criterion)) ||
      !["csv", "json"].includes(req.kind)
    )
      throw new Error(`Invalid comparison target in ${s.id}`);
    if (
      req.kind === "csv" &&
      (check.arrayKey !== undefined || (!req.header && check.kind === "ids"))
    )
      throw new Error("CSV ID checks require headers and no arrayKey");
    if (check.kind === "ids") unique(check.expected, "expected ID");
  }
}

export function parsePlan(raw: unknown): Plan {
  const plan = PlanSchema.parse(raw);
  for (const snapshot of [plan.acceptance, plan.acceptance.baseline]) {
    if (!snapshot) continue;
    if (hashDocument(snapshot.criteria) !== snapshot.hash)
      throw new Error("Acceptance hash mismatch. Re-extract the conditions.");
    unique(
      snapshot.criteria.map((c) => c.id),
      "criterion",
    );
  }
  const criteria = criteriaOf(plan);
  const ids = criteria.map((c) => c.id);
  unique(ids, "criterion");
  unique(
    plan.bindings.map((b) => b.criterion),
    "binding",
  );
  const keys = new Set(ids);
  if (
    plan.bindings.length !== ids.length ||
    plan.bindings.some((b) => !keys.has(b.criterion))
  )
    throw new Error("Bind each criterion to exactly one intent");
  unique(
    plan.scenarios.map((s) => s.id),
    "scenario",
  );
  const byId = new Map(criteria.map((c) => [c.id, c]));
  const covered = new Set<string>();
  for (const scenario of plan.scenarios) {
    validateScenario(scenario, keys);
    for (const check of scenario.checks) {
      const condition = byId.get(check.criterion);
      if (!condition || (check.expectation ?? 0) > condition.and.length)
        throw new Error("Invalid expectation index");
    }
    for (const id of scenario.criteria) covered.add(id);
  }
  for (const id of ids)
    if (!covered.has(id)) throw new Error(`Missing scenario for ${id}`);
  return plan;
}

export function scopeOf(plan: Plan, scenario: Scenario) {
  const keys = new Set(scenario.criteria);
  return {
    packetHash: plan.packetHash,
    scenario,
    criteria: criteriaOf(plan).filter((c) => keys.has(c.id)),
    bindings: plan.bindings.filter((b) => keys.has(b.criterion)),
  };
}

export function isCurrent(plan: Plan, run: Run): boolean {
  const scenario = plan.scenarios.find((s) => s.id === run.scenario.id);
  if (!scenario) return false;
  const { packetHash, criteria, bindings } = run;
  return (
    hashDocument(scopeOf(plan, scenario)) ===
    hashDocument({ packetHash, scenario: run.scenario, criteria, bindings })
  );
}
export function sealRun(record: Omit<Run, "runHash">): Run {
  const { runHash: _, ...normalized } = RunSchema.parse({
    ...record,
    runHash: "0".repeat(64),
  });
  return { ...normalized, runHash: hashDocument(normalized) };
}
export function createRun(
  plan: Plan,
  scenario: Scenario,
  execution: Run["execution"],
): Run {
  return sealRun({
    id: randomUUID(),
    recordedAt: new Date().toISOString(),
    planHash: hashDocument(plan),
    ...scopeOf(plan, scenario),
    execution,
    artifacts: [],
    omissions: [],
  });
}
export function validateRuns(runs: Run[]) {
  if (runs.length > 2000) throw new Error("Too many verification runs");
  unique(
    runs.map((r) => r.id),
    "run",
  );
  let total = 0;
  for (const run of runs) {
    const { runHash, ...record } = run;
    if (hashDocument(record) !== runHash)
      throw new Error(`Run hash mismatch for ${run.id}`);
    unique(
      run.criteria.map((c) => c.id),
      "recorded criterion",
    );
    unique(
      run.bindings.map((b) => b.criterion),
      "recorded binding",
    );
    const keys = new Set(run.criteria.map((c) => c.id));
    validateScenario(run.scenario, keys);
    if (
      keys.size !== run.scenario.criteria.length ||
      run.bindings.length !== keys.size ||
      run.bindings.some((b) => !keys.has(b.criterion))
    )
      throw new Error(`Invalid run scope ${run.id}`);
    const evidence = [...run.artifacts, ...run.omissions];
    unique(
      evidence.map((a) => a.id),
      "artifact record",
    );
    if (evidence.some((a) => !run.scenario.required.some((r) => r.id === a.id)))
      throw new Error(`Unknown artifact in ${run.id}`);
    if (run.artifacts.length && "reason" in run.execution)
      throw new Error("Unexecuted scenario cannot have results");
    for (const artifact of run.artifacts) total += artifact.size;
    if (total > MAX_TOTAL)
      throw new Error("Combined attachments exceed 64 MiB");
  }
}

// DiffPacket's digest is over the ordered schema payload, excluding the extraction time.
export function verifyPacketDigest(packet: DiffPacket) {
  const { generatedAt: _, packetHash, ...payload } = packet;
  if (
    createHash("sha256").update(JSON.stringify(payload)).digest("hex") !==
    packetHash
  )
    throw new Error(
      "DiffPacket contents do not match packetHash. Re-extract the diff.",
    );
}

export function validateVerification(
  packet: DiffPacket,
  brief: AuthorBriefDocument,
  v: Verification,
) {
  verifyPacketDigest(packet);
  const plan = parsePlan(v.plan);
  if (plan.packetHash !== packet.packetHash)
    throw new Error("Plan packetHash mismatch");
  validateRuns(v.runs);
  const intents = new Set(brief.intents.map((i) => i.id));
  const files = new Map(packet.files.map((f) => [f.path, f]));
  for (const b of plan.bindings) {
    if (!intents.has(b.intentId))
      throw new Error(`Unknown intent ${b.intentId}`);
    for (const a of b.anchors ?? []) {
      const file = files.get(a.path);
      if (!file || file.category === "mechanical")
        throw new Error(`Unknown or omitted anchor ${a.path}`);
      if (a.side && a.line) {
        const lines = collectFileIndex(file);
        if (!(a.side === "new" ? lines.newLines : lines.oldLines).has(a.line))
          throw new Error(`Invalid line anchor ${a.path}`);
      }
    }
  }
  const seen = new Set(
    v.runs.filter((r) => isCurrent(plan, r)).map((r) => r.scenario.id),
  );
  for (const s of plan.scenarios)
    if (!seen.has(s.id))
      throw new Error(`Missing current run or not-run reason for ${s.id}`);
}
