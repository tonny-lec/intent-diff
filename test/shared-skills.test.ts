import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("shared skills detect drift and preflight every checkout before writing", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "skill sync ")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, timeout: 10000 });
  const script = "scripts/sync-shared-skills.sh";
  const folder = "skills/take-the-helm";
  const sync = (...args: string[]) =>
    spawnSync("sh", [script, ...args], { cwd: dir, timeout: 10000 }).status;
  git(dir, "init", "-q");
  cpSync(script, join(dir, script));
  cpSync(folder, join(dir, folder), { recursive: true });
  const first = join(dir, "first");
  const second = join(dir, "second");
  for (const target of [first, second]) {
    mkdirSync(join(target, "skills"), { recursive: true });
    git(target, "init", "-q", "-b", "fixture");
    git(
      dir,
      "config",
      "--add",
      "sharedSkills.directory",
      join(target, "skills"),
    );
  }
  const filename = join(folder, "SKILL.md");
  assert.equal(sync("--check"), 1);
  assert(!existsSync(join(first, folder)));
  assert.equal(sync(), 0);
  assert.equal(sync("--check"), 0);
  assert.equal(sync(), 0);
  const original = readFileSync(join(dir, filename), "utf8");
  const backup = join(dir, "backup");
  renameSync(join(first, folder), backup);
  writeFileSync(join(second, filename), "local work");
  assert.equal(sync("--check"), 1);
  assert.equal(sync(), 2);
  assert.equal(readFileSync(join(second, filename), "utf8"), "local work");
  assert(!existsSync(join(first, folder)));
  renameSync(backup, join(first, folder));
  writeFileSync(join(second, filename), original);
  git(second, "add", "--", folder);
  git(
    second,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=test@example.invalid",
    "commit",
    "-qm",
    "Install skill",
  );
  renameSync(join(second, folder), backup);
  assert.equal(sync("--check"), 1);
  assert.equal(sync(), 2);
  assert(!existsSync(join(second, folder)));
  renameSync(backup, join(second, folder));
  assert.equal(sync("--check"), 0);
  symlinkSync(join(dir, filename), join(second, folder, "extra"));
  assert.equal(sync(), 2);
  assert.equal(readFileSync(join(first, filename), "utf8"), original);
});
