import assert from "node:assert/strict";
import { it } from "node:test";
import { hashDocument } from "../src/domain/brief-schema.js";
import {
  createRun,
  isCurrent,
  parsePlan,
  validateRuns,
} from "../src/verification/plan.js";
import type { Criterion, Plan, Scenario } from "../src/verification/schema.js";

const condition: Criterion = {
  id: "feature/AC-01",
  intent: "I1",
  intentTitle: "Display",
  title: "status",
  source: "agent-inferred",
  given: "busy",
  when: "clicked",
  expected: "disabled",
  and: [],
};
const scenario: Scenario = {
  id: "pc",
  title: "Click",
  criteria: [condition.id],
  environment: "PC",
  steps: ["Click"],
  required: [],
  checks: [],
};
function input(): Plan {
  return {
    schemaVersion: "1.0",
    packetHash: "b".repeat(64),
    acceptance: { criteria: [], hash: hashDocument([]) },
    postHoc: [condition],
    bindings: [{ criterion: condition.id, intentId: "I1" }],
    scenarios: [scenario],
  };
}
it("pins a run to the relevant conditions, plan and code without invalidating the PC run for a new mobile case", () => {
  const plan = parsePlan(input());
  const pc = createRun(plan, scenario, {
    kind: "unavailable",
    reason: "No browser",
  });
  const mobile = { ...scenario, id: "mobile", environment: "390px" };
  const added = parsePlan({ ...plan, scenarios: [scenario, mobile] });
  assert.ok(isCurrent(added, pc));
  assert.ok(
    !isCurrent(
      { ...plan, postHoc: [{ ...condition, expected: "hidden" }] },
      pc,
    ),
  );
  assert.ok(!isCurrent({ ...plan, packetHash: "d".repeat(64) }, pc));
  assert.ok(
    !isCurrent(
      { ...plan, scenarios: [{ ...scenario, steps: ["double-click"] }] },
      pc,
    ),
  );
  assert.doesNotThrow(() =>
    validateRuns([
      pc,
      createRun(added, mobile, { kind: "not-run", reason: "pending" }),
    ]),
  );
  assert.throws(() => validateRuns([pc, pc]), /Duplicate/);
  assert.throws(
    () => validateRuns([{ ...pc, execution: { kind: "imported" } }]),
    /hash/,
  );
});
it("rejects dangling references, overwritten expectations, empty coverage and asserted outcomes", () => {
  const plan = parsePlan(input());
  for (const change of [
    { bindings: [] },
    { postHoc: [condition, condition] },
    { acceptance: { criteria: [condition], hash: plan.acceptance.hash } },
    { scenarios: [] },
    { scenarios: [{ ...scenario, criteria: ["other/AC-02"] }] },
    { scenarios: [{ ...scenario, approved: true }] },
    {
      scenarios: [
        { ...scenario, required: [{ kind: "csv", id: "a", label: "Rows" }] },
      ],
    },
  ]) {
    assert.throws(() => parsePlan({ ...plan, ...change }));
  }
});
