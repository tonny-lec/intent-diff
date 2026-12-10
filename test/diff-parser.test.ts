import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDiffPacket,
  parseUnifiedDiff,
} from "../src/domain/diff-parser.js";

function expectDefined<T>(value: T | undefined, label: string): T {
  if (value === undefined) {
    assert.fail(`Expected ${label} to be defined`);
  }
  return value;
}

describe("parseUnifiedDiff", () => {
  it("returns empty array for empty diff", () => {
    assert.deepEqual(parseUnifiedDiff(""), []);
    assert.deepEqual(parseUnifiedDiff("   \n\n"), []);
  });

  it("parses added, modified, deleted, renamed, binary, and mode-only files", () => {
    const rawDiff = [
      "diff --git a/src/added.ts b/src/added.ts",
      "new file mode 100644",
      "index 0000000..1111111",
      "--- /dev/null",
      "+++ b/src/added.ts",
      "@@ -0,0 +1,2 @@",
      "+export const x = 1;",
      "+export const y = 2;",
      "diff --git a/src/old.ts b/src/renamed.ts",
      "similarity index 90%",
      "rename from src/old.ts",
      "rename to src/renamed.ts",
      "--- a/src/old.ts",
      "+++ b/src/renamed.ts",
      "@@ -1,3 +1,3 @@",
      " const a = 1;",
      "-const b = 2;",
      "+const b = 3;",
      " export { a, b };",
      "diff --git a/src/gone.ts b/src/gone.ts",
      "deleted file mode 100644",
      "--- a/src/gone.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-export const gone = true;",
      "diff --git a/assets/icon.png b/assets/icon.png",
      "new file mode 100644",
      "Binary files /dev/null and b/assets/icon.png differ",
      "diff --git a/scripts/run.sh b/scripts/run.sh",
      "old mode 100644",
      "new mode 100755",
    ].join("\n");

    const parsed = parseUnifiedDiff(rawDiff);
    assert.equal(parsed.length, 5);

    const added = expectDefined(parsed[0], "added");
    assert.equal(added.path, "src/added.ts");
    assert.equal(added.status, "added");
    assert.equal(added.additions, 2);
    assert.equal(added.deletions, 0);
    assert.deepEqual(added.hunks[0]?.lines, [
      {
        kind: "add",
        oldLine: null,
        newLine: 1,
        content: "export const x = 1;",
      },
      {
        kind: "add",
        oldLine: null,
        newLine: 2,
        content: "export const y = 2;",
      },
    ]);

    const renamed = expectDefined(parsed[1], "renamed");
    assert.equal(renamed.path, "src/renamed.ts");
    assert.equal(renamed.oldPath, "src/old.ts");
    assert.equal(renamed.status, "renamed");
    assert.equal(renamed.additions, 1);
    assert.equal(renamed.deletions, 1);

    const deleted = expectDefined(parsed[2], "deleted");
    assert.equal(deleted.path, "src/gone.ts");
    assert.equal(deleted.status, "deleted");
    assert.deepEqual(deleted.hunks[0]?.lines, [
      {
        kind: "delete",
        oldLine: 1,
        newLine: null,
        content: "export const gone = true;",
      },
    ]);

    const binary = expectDefined(parsed[3], "binary");
    assert.equal(binary.path, "assets/icon.png");
    assert.equal(binary.isBinary, true);
    assert.equal(binary.hunks.length, 0);

    const modeOnly = expectDefined(parsed[4], "modeOnly");
    assert.equal(modeOnly.path, "scripts/run.sh");
    assert.equal(modeOnly.status, "modified");
    assert.equal(modeOnly.hunks.length, 0);
  });

  it("treats --- and +++ lines inside hunk bodies as diff lines and ignores no-newline markers", () => {
    const rawDiff = [
      "diff --git a/README.md b/README.md",
      "--- a/README.md",
      "+++ b/README.md",
      "@@ -1,3 +1,3 @@",
      " # Title",
      "---",
      "+++",
      "\\ No newline at end of file",
    ].join("\n");

    const parsed = parseUnifiedDiff(rawDiff);
    assert.equal(parsed.length, 1);
    const readme = expectDefined(parsed[0], "readme");
    assert.equal(readme.path, "README.md");
    assert.equal(readme.additions, 1);
    assert.equal(readme.deletions, 1);
    assert.deepEqual(readme.hunks[0]?.lines, [
      { kind: "context", oldLine: 1, newLine: 1, content: "# Title" },
      { kind: "delete", oldLine: 2, newLine: null, content: "--" },
      { kind: "add", oldLine: null, newLine: 2, content: "++" },
    ]);
  });

  it("parses quoted git paths with spaces", () => {
    const rawDiff = [
      'diff --git "a/docs/my guide.md" "b/docs/my guide.md"',
      '--- "a/docs/my guide.md"',
      '+++ "b/docs/my guide.md"',
      "@@ -1 +1 @@",
      "-old",
      "+new",
    ].join("\n");

    const parsed = parseUnifiedDiff(rawDiff);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0]?.path, "docs/my guide.md");
  });
});

describe("buildDiffPacket", () => {
  it("sorts files deterministically, omits mechanical hunks, and hashes without generatedAt", () => {
    const rawDiff = [
      "diff --git a/package-lock.json b/package-lock.json",
      "--- a/package-lock.json",
      "+++ b/package-lock.json",
      "@@ -1 +1,2 @@",
      "-{}",
      '+{"lockfileVersion":3}',
      "+// extra",
      "diff --git a/README.md b/README.md",
      "--- a/README.md",
      "+++ b/README.md",
      "@@ -1 +1 @@",
      "-old",
      "+new",
    ].join("\n");

    const packetA = buildDiffPacket({
      rawDiff,
      repoName: "intent-diff",
      baseRef: "main",
      baseCommit: "aaa",
      mergeBaseCommit: "bbb",
      headRef: "feat/test",
      headCommit: "ccc",
      includeWorkingTree: false,
      generatedAt: "2026-01-01T00:00:00.000Z",
    });

    const packetB = buildDiffPacket({
      rawDiff,
      repoName: "intent-diff",
      baseRef: "main",
      baseCommit: "aaa",
      mergeBaseCommit: "bbb",
      headRef: "feat/test",
      headCommit: "ccc",
      includeWorkingTree: false,
      generatedAt: "2026-12-10T00:00:00.000Z",
    });

    assert.equal(packetA.packetHash, packetB.packetHash);
    assert.match(packetA.packetHash, /^[0-9a-f]{64}$/);
    assert.equal(packetA.stats.totalFiles, 2);
    assert.equal(packetA.stats.docFiles, 1);
    assert.equal(packetA.stats.mechanicalFiles, 1);
    assert.equal(packetA.stats.additions, 3);
    assert.equal(packetA.stats.deletions, 2);

    assert.equal(packetA.files[0]?.path, "README.md");
    assert.equal(packetA.files[0]?.fileId, "F1");
    assert.equal(packetA.files[0]?.contentOmitted, false);
    assert.equal(packetA.files[0]?.hunks[0]?.hunkId, "H1");

    assert.equal(packetA.files[1]?.path, "package-lock.json");
    assert.equal(packetA.files[1]?.fileId, "F2");
    assert.equal(packetA.files[1]?.contentOmitted, true);
    assert.equal(packetA.files[1]?.hunks.length, 0);
    assert.equal(packetA.files[1]?.additions, 2);
  });
});
