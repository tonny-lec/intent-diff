import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import type { Run } from "../src/verification/schema.js";

it("records command facts, changes of code, failure, redaction and bounded time/output without a shell", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "intent-command-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, stdio: "pipe" });
  const put = (path: string, s: string) => writeFileSync(join(cwd, path), s);
  git("init", "-b", "base");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  put("code.js", "1");
  git("add", "code.js");
  git("commit", "-m", "base");
  git("checkout", "-b", "example");
  put("code.js", "2");
  put(
    "test.acceptance.md",
    "---\nschema_version: 1.0\nid: run\ntitle: Capture\n---\n## I1 Command\n### AC-01 Output\n- Source: spec\n- Given: test\n- When: run\n- Then: records output",
  );
  const cli = fileURLToPath(new URL("../src/cli/main.js", import.meta.url));
  function run(args: string[], status = 0) {
    const p = spawnSync(process.execPath, [cli, ...args], {
      cwd,
      // Run the CLI like a standalone process so Node executes the nested fixture.
      env: { ...process.env, NODE_TEST_CONTEXT: undefined },
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(p.status, status, p.stderr);
    return p.stdout.trim();
  }
  run([
    "extract",
    "--base",
    "base",
    "--working-tree",
    "--out",
    "packet.json",
    "--plan",
    "plan.json",
    "--acceptance",
    "test.acceptance.md",
  ]);
  const read = (p: string) => JSON.parse(readFileSync(join(cwd, p), "utf8"));
  const plan = read("plan.json");
  plan.scenarios = [
    {
      id: "cmd",
      title: "Execute",
      environment: "Node",
      steps: ["Run"],
      criteria: ["run/AC-01"],
      required: [{ id: "log", kind: "log", label: "Result" }],
      checks: [],
    },
  ];
  put("plan.json", JSON.stringify(plan));
  const capture = [
    "capture",
    "command",
    "--packet",
    "packet.json",
    "--plan",
    "plan.json",
    "--verification",
    "runs.json",
    "--scenario",
    "cmd",
    "--save-output",
  ];
  function execute(code: string, expected = 0, flags: string[] = []) {
    const id = run(
      [...capture, ...flags, "--", process.execPath, "-e", code],
      expected,
    );
    const runs: Run[] = read("runs.json").runs;
    const entry = runs.at(-1);
    assert.ok(entry && entry.id === id);
    const e = entry.execution;
    assert.ok(e.kind === "command");
    return e;
  }
  const ok = execute('console.log("hi; $(echo literal)")');
  assert.equal(ok.stdout.trim(), "hi; $(echo literal)");
  assert.equal(ok.status, "completed");
  assert.equal(ok.before, plan.packetHash);
  assert.equal(ok.after, plan.packetHash);
  const first = read("runs.json").runs[0];
  put("safe.txt", "Output of a controlled local test");
  const attach = [
    "import",
    "--plan",
    "plan.json",
    "--verification",
    "runs.json",
    "--scenario",
    "cmd",
    "--run",
    first.id,
    "--root",
    ".",
    "--source",
    "fixture",
    "--file",
    "log=safe.txt",
  ];
  put(
    "plan.json",
    JSON.stringify({
      ...plan,
      scenarios: [{ ...plan.scenarios[0], steps: ["changed"] }],
    }),
  );
  run(attach, 1);
  assert.deepEqual(read("runs.json").runs[0], first);
  put("plan.json", JSON.stringify(plan));
  assert.equal(run(attach), first.id);
  const complete = read("runs.json").runs[0];
  assert.equal(
    complete.artifacts[0].analysis.text,
    "Output of a controlled local test",
  );
  assert.deepEqual(complete.execution, first.execution);
  assert.notEqual(complete.runHash, first.runHash);
  run(attach, 1);
  assert.deepEqual(read("runs.json").runs[0], complete);
  assert.equal(execute("process.exit(7)", 1).exitCode, 7);
  assert.equal(
    execute("setInterval(()=>{},1000)", 1, ["--timeout-ms", "150"]).status,
    "timeout",
  );
  assert.equal(
    execute('process.stdout.write("a".repeat(2*1024*1024))', 1).status,
    "output-limit",
  );
  const secret = execute('console.log("Bearer"+" "+"x".repeat(30))');
  assert.equal(secret.stdout, "");
  assert.ok(secret.omitted);
  const beforeCount = read("runs.json").runs.length;
  run([...capture, "--", process.execPath, `--token=${"s".repeat(20)}`], 1);
  assert.equal(read("runs.json").runs.length, beforeCount);
  const missingId = run(
    [...capture, "--", "intent-diff-nonexistent-executable"],
    1,
  );
  const last = read("runs.json").runs.at(-1);
  assert.equal(missingId, last.id);
  assert.equal(last.execution.status, "unavailable");
  put(
    "sample.test.mjs",
    `import {test} from "node:test";
     test("ready", () => {});
     test.skip("skipped", () => {});
     test("broken", () => { throw new Error("failed control"); });`,
  );
  const testId = run(
    [
      ...capture,
      "--tap",
      "--",
      process.execPath,
      "--test",
      "--test-reporter=tap",
      "sample.test.mjs",
    ],
    1,
  );
  const testRun = read("runs.json").runs.at(-1);
  assert.equal(testRun.id, testId);
  assert.equal(testRun.execution.status, "failed");
  assert.deepEqual(testRun.execution.tests, {
    tests: 3,
    pass: 1,
    fail: 1,
    skipped: 1,
    cancelled: 0,
    todo: 0,
  });
  const changed = execute('require("fs").writeFileSync("code.js","3")');
  assert.notEqual(changed.before, changed.after);
  assert.equal(read("runs.json").runs.length, 8);
});
