import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const doc = (id: string, then = "One thousand rows") => `---
schema_version: "1.0"
id: ${id}
title: Export users
---

## I1 Download
### AC-01 Export across pages
- Source: user-stated
- Given: 1000 matches
- When: Export
- Then: ${then}
- And: Active only
`;

it("extracts complete versioned conditions with explicit > design links > changed documents precedence", (t) => {
  const root = mkdtempSync(join(tmpdir(), "intent-acceptance-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, stdio: "pipe" });
  git("init", "-b", "base");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  const put = (name: string, data: string) =>
    writeFileSync(join(root, name), data);
  const get = (name: string) =>
    JSON.parse(readFileSync(join(root, name), "utf8"));
  put("a.acceptance.md", doc("a", "before"));
  git("add", "a.acceptance.md");
  git("commit", "-m", "base");
  git("checkout", "-b", "work");
  put("a.acceptance.md", doc("a"));
  put("b.acceptance.md", doc("b"));
  git("add", "a.acceptance.md", "b.acceptance.md");
  git("commit", "-m", "change");
  put("a.acceptance.md", doc("a", "Working tree"));
  put("outside.acceptance.md", doc("outside"));
  put("design.md", "## 完了条件と検証\n[AC](outside.acceptance.md)\n");
  const cli = fileURLToPath(new URL("../src/cli/main.js", import.meta.url));
  function extract(args: string[], expected = 0) {
    const res = spawnSync(
      process.execPath,
      [
        cli,
        "extract",
        "--base",
        "base",
        "--plan",
        "plan.json",
        "--worksheet",
        "work.json",
        "--out",
        "packet.json",
        ...args,
      ],
      { cwd: root, encoding: "utf8", timeout: 15000 },
    );
    assert.equal(res.status, expected, res.stderr);
    return get("plan.json");
  }
  const original = extract([]);
  assert.equal(original.acceptance.criteria[0].expected, "One thousand rows");
  assert.deepEqual(
    original.bindings.map((b: { criterion: string }) => b.criterion),
    ["a/AC-01", "b/AC-01"],
  );
  assert.deepEqual(get("work.json").acceptance, original.acceptance);
  assert.deepEqual(extract([]), original);
  put("old.json", JSON.stringify(original));
  const working = extract(["--working-tree", "--baseline", "old.json"]);
  assert.equal(working.acceptance.criteria[0].expected, "Working tree");
  assert.deepEqual(working.acceptance.baseline, original.acceptance);
  const design = extract(["--design-doc", "design.md"]);
  assert.equal(design.acceptance.criteria.length, 1);
  assert.equal(design.acceptance.criteria[0].id, "outside/AC-01");
  const direct = extract([
    "--acceptance",
    "a.acceptance.md",
    "--design-doc",
    "missing.md",
  ]);
  assert.equal(direct.acceptance.criteria[0].expected, "Working tree");
  extract(["--acceptance", "missing.md"], 1);
  put("dup.md", doc("a"));
  extract(["--acceptance", "dup.md", "--acceptance", "a.acceptance.md"], 1);
  for (const bad of [
    doc("a", ""),
    doc("a").replace("id: a", "id: b\nid: a"),
    doc("a").replace("- Given:", "- Unknown:"),
    doc("a").replace("## I1 Download", ""),
    doc("a") + doc("a").slice(doc("a").indexOf("### AC")),
  ]) {
    put("bad.md", bad);
    extract(["--acceptance", "bad.md"], 1);
  }
  assert.deepEqual(get("plan.json"), direct);
});
