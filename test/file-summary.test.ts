import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FileDiff } from "../src/domain/diff-types.js";
import {
  buildCompressedFileTree,
  computeDiffstatBlocks,
  countFileStatuses,
} from "../src/render/file-summary.js";

function makeFile(
  path: string,
  status: FileDiff["status"] = "modified",
): FileDiff {
  return {
    fileId: `F-${path}`,
    path,
    oldPath: status === "renamed" ? `old/${path}` : null,
    status,
    category: "code",
    categoryReason: "source file",
    isBinary: false,
    additions: 1,
    deletions: 0,
    contentOmitted: false,
    hunks: [],
  };
}

describe("file-summary helpers", () => {
  it("computes 5-block diffstat distributions across edge cases", () => {
    assert.deepEqual(computeDiffstatBlocks(0, 0), {
      addBlocks: 0,
      delBlocks: 0,
      neutralBlocks: 5,
    });
    assert.deepEqual(computeDiffstatBlocks(2, 1), {
      addBlocks: 2,
      delBlocks: 1,
      neutralBlocks: 2,
    });
    assert.deepEqual(computeDiffstatBlocks(100, 0), {
      addBlocks: 5,
      delBlocks: 0,
      neutralBlocks: 0,
    });
    assert.deepEqual(computeDiffstatBlocks(0, 50), {
      addBlocks: 0,
      delBlocks: 5,
      neutralBlocks: 0,
    });
    assert.deepEqual(computeDiffstatBlocks(1, 999), {
      addBlocks: 1,
      delBlocks: 4,
      neutralBlocks: 0,
    });
    assert.deepEqual(computeDiffstatBlocks(999, 1), {
      addBlocks: 4,
      delBlocks: 1,
      neutralBlocks: 0,
    });
  });

  it("builds a compressed file tree collapsing single-child folders and sorting dirs before files", () => {
    const files = [
      makeFile("README.md"),
      makeFile("src/domain/sub/zeta.ts"),
      makeFile("src/domain/sub/alpha.ts"),
      makeFile("lib/entry.ts"),
      makeFile("lib/nested/deep/item.ts"),
    ];

    const tree = buildCompressedFileTree(files);

    assert.deepEqual(
      tree.files.map((f) => f.path),
      ["README.md"],
    );
    assert.deepEqual(
      tree.dirs.map((d) => d.name),
      ["lib", "src/domain/sub"],
    );

    const libDir = tree.dirs[0];
    assert.ok(libDir);
    assert.deepEqual(
      libDir.dirs.map((d) => d.name),
      ["nested/deep"],
    );
    assert.deepEqual(
      libDir.files.map((f) => f.path),
      ["lib/entry.ts"],
    );

    const subDir = tree.dirs[1];
    assert.ok(subDir);
    assert.equal(subDir.fullPath, "src/domain/sub");
    assert.deepEqual(
      subDir.files.map((f) => f.path),
      ["src/domain/sub/alpha.ts", "src/domain/sub/zeta.ts"],
    );
  });

  it("counts file statuses accurately across added, modified, deleted, and renamed", () => {
    const counts = countFileStatuses([
      makeFile("a.ts", "added"),
      makeFile("b.ts", "added"),
      makeFile("c.ts", "modified"),
      makeFile("d.ts", "deleted"),
      makeFile("e.ts", "renamed"),
    ]);

    assert.deepEqual(counts, {
      added: 2,
      modified: 1,
      deleted: 1,
      renamed: 1,
    });
  });
});
