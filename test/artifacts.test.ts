import assert from "node:assert/strict";
import { it } from "node:test";
import { analyze, parseTap } from "../src/verification/analyze.js";
import type { Comparison, Requirement } from "../src/verification/schema.js";

const csv: Requirement = {
  id: "users",
  kind: "csv",
  header: true,
  label: "Downloaded users",
};
const common = {
  criterion: "export/AC-01",
  artifact: "users",
  basis: "test data",
  source: "existing-test" as const,
};
const checks: Comparison[] = [
  { ...common, kind: "count", expected: 3 },
  { ...common, kind: "ids", expected: ["1", "2", "3"], field: "id" },
];
it("counts full CSV records independently of previews, headers, quoted newlines and ID checks", () => {
  const correct = analyze(
    csv,
    Buffer.from('\uFEFFid,name\r\n1,"Alice, A"\r\n2,"a\n""b"""\r\n3,\r\n'),
    checks,
  );
  assert.deepEqual(correct.cells, [
    ["1", "Alice, A"],
    ["2", 'a\n"b"'],
    ["3", ""],
  ]);
  assert.deepEqual(
    correct.results?.map((r) => r.matches),
    [true, true],
  );
  const wrong = analyze(csv, Buffer.from("id\n1\n2\n4"), checks);
  assert.deepEqual(
    wrong.results?.map((r) => r.matches),
    [true, false],
  );
  assert.equal(analyze(csv, Buffer.from("id\n"), []).rows, 0);
  const many = analyze(csv, Buffer.from(`id\n${"row\n".repeat(1000)}`), []);
  assert.equal(many.rows, 1000);
  assert.ok(many.truncated && many.cells && many.cells.length < 1000);
  for (const bad of [
    "",
    "  \n",
    ",\n",
    'id\n"open',
    'id\n"1"x',
    "a,b\n1",
    'id\na"b',
  ]) {
    const failed = analyze(csv, Buffer.from(bad), checks);
    assert.ok(failed.error);
    assert.equal(failed.rows, undefined);
  }
});
it("distinguishes malformed JSON, missing arrays, counts and exact ID equality", () => {
  const req: Requirement = { id: "users", label: "API", kind: "json" };
  const result = analyze(
    req,
    Buffer.from('[{"id":1},{"id":2},{"id":2}]'),
    checks,
  );
  assert.deepEqual(
    result.results?.map((c) => c.matches),
    [true, false],
  );
  assert.match(result.text ?? "", /\n {2}/);
  assert.ok(analyze(req, Buffer.from("{}"), checks).results?.[0]?.error);
  assert.ok(analyze(req, Buffer.from("{"), checks).error);
  const precise = analyze(
    req,
    Buffer.from('[{"id":9223372036854775807}]'),
    checks,
  );
  assert.ok(precise.text?.includes("9223372036854775807"));
  assert.ok(precise.results?.[1]?.error);
  const nested = analyze(
    req,
    Buffer.from('{"items":[{"id":"1"},{"id":"2"},{"id":"3"}]}'),
    checks.map((c) => ({ ...c, arrayKey: "items" })),
  );
  assert.ok(nested.results?.every((r) => r.matches));
  assert.ok(
    analyze(req, Buffer.from("[".repeat(1000) + "]".repeat(1000)), checks)
      .error,
  );
});
it("only parses a complete consistent Node TAP summary", () => {
  const data =
    "TAP version 13\nok 1 - first\nok 2 - optional # SKIP\n1..2\n# tests 2\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 1\n# todo 0\n# duration_ms 7.25\n";
  assert.equal(parseTap(data)?.skipped, 1);
  for (const bad of [
    "all tests passed",
    data.replace("tests 2", "tests 3"),
    data.replace("tests 2", "tests 12").replace("pass 1", "pass 11"),
    data.replace("pass 1", "pass 2").replace("skipped 1", "skipped 0"),
    data.replace("ok 1 - first", "not ok 1 - first # TODO"),
    data.replace("ok 1", "not ok 1"),
    data.slice(0, -15),
    `${data}Bail out!`,
  ])
    assert.equal(parseTap(bad), undefined);
});

it("checks nested Node TAP outcomes separately from suite markers", () => {
  const tap = [
    "TAP version 13",
    "# Subtest: group",
    "    ok 1 - first",
    "    not ok 2 - broken",
    "    not ok 3 - later # TODO",
    "    1..3",
    "not ok 1 - group",
    "  ---",
    "  type: 'suite'",
    "  ...",
    "ok 2 - optional # SKIP",
    "  ---",
    "  type: 'suite'",
    "  ...",
    "1..2",
    "# tests 3",
    "# suites 2",
    "# pass 1",
    "# fail 1",
    "# cancelled 0",
    "# skipped 0",
    "# todo 1",
    "# duration_ms 2",
  ].join("\n");
  assert.equal(parseTap(tap)?.fail, 1);
  assert.equal(parseTap(tap)?.todo, 1);
  assert.equal(parseTap(tap.replace("not ok 2", "ok 2")), undefined);
  assert.equal(parseTap(tap.replace("suites 2", "suites 0")), undefined);
  const failedSuite = tap
    .replace("not ok 2", "ok 2")
    .replace("pass 1", "pass 2")
    .replace("fail 1", "fail 0");
  assert.equal(parseTap(failedSuite), undefined);
  assert.equal(parseTap(failedSuite.replace("not ok 1", "ok 1"))?.pass, 2);
});
