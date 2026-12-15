import { isCurrent } from "./plan.js";
import type { Comparison, Run, Verification } from "./schema.js";

/** A matching plan and a known execution target are separate facts. */
export function indexRuns(v: Verification) {
  const current = new Set(v.runs.filter((run) => isCurrent(v.plan, run)));
  const latest = new Map([...current].map((run) => [run.scenario.id, run]));
  return { current, latest };
}
interface Observation {
  label: string;
  actual: string | number;
  check?: Comparison;
  matches?: boolean;
}
export function observations(v: Verification, run: Run, id: string) {
  const e = run.execution;
  const status = e.kind === "command" ? e.status : e.kind;
  const unknown =
    e.kind === "command" &&
    (e.before !== run.packetHash ||
      e.after !== run.packetHash ||
      e.planAfter !== run.planHash);
  const gaps: { label: string; reason: string }[] = [];
  const observed: Observation[] = [];
  const compared = new Set<number>();
  const totals = e.kind === "command" && e.tests ? [e.tests] : [];
  for (const req of run.scenario.required) {
    if (req.criteria && !req.criteria.includes(id)) continue;
    const a = run.artifacts.find((a) => a.id === req.id);
    const issue = v.attachmentIssues.find(
      (i) => i.runId === run.id && i.artifact === req.id,
    );
    const { label } = req;
    if (!a || issue || a.analysis.error) {
      gaps.push({
        label,
        reason:
          issue?.status ??
          a?.analysis.error ??
          run.omissions.find((o) => o.id === req.id)?.reason ??
          "not-collected",
      });
      continue;
    }
    if (a.analysis.tests) totals.push(a.analysis.tests);
    const results = a.analysis.results ?? [];
    for (const result of results) {
      const check = run.scenario.checks[result.index];
      if (!check || check.criterion !== id) continue;
      if (
        result.error ||
        result.matches === undefined ||
        result.actual === undefined
      ) {
        gaps.push({ label, reason: result.error ?? "not-compared" });
        continue;
      }
      compared.add(check.expectation ?? 0);
      observed.push({
        label,
        check,
        actual: result.actual,
        matches: result.matches,
      });
    }
    if (a.analysis.rows !== undefined && !results.length)
      observed.push({ label, actual: a.analysis.rows });
  }
  const condition = run.criteria.find((c) => c.id === id);
  const complete = condition && compared.size === 1 + condition.and.length;
  function outcome():
    | Exclude<typeof status, "completed" | "imported">
    | "unknown-target"
    | "mismatch"
    | "tests-failed"
    | "missing"
    | "matched"
    | "partial"
    | "manual" {
    if (unknown) return "unknown-target";
    if (observed.some((o) => o.matches === false)) return "mismatch";
    if (status !== "completed" && status !== "imported") return status;
    if (totals.some((t) => t.fail || t.cancelled)) return "tests-failed";
    if (gaps.length) return "missing";
    if (complete) return "matched";
    return compared.size ? "partial" : "manual";
  }
  return { status, unknown, observed, compared, gaps, outcome: outcome() };
}

export function reviewScope(v: Verification) {
  const { current, latest } = indexRuns(v);
  return v.runs.map((run) => ({
    runId: run.id,
    scenarioId: run.scenario.id,
    currentPlan: current.has(run),
    latestForScenario: latest.get(run.scenario.id) === run,
    criteria: run.criteria.map((c) => {
      const { outcome, gaps, compared } = observations(v, run, c.id);
      return { id: c.id, outcome, gaps, comparedExpectations: [...compared] };
    }),
  }));
}
