import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyFile } from "../src/domain/file-classifier.js";

describe("classifyFile", () => {
  it("classifies binary files as mechanical", () => {
    assert.deepEqual(classifyFile({ path: "src/logo.png", isBinary: true }), {
      category: "mechanical",
      reason: "binary",
    });
  });

  it("classifies lockfiles as mechanical regardless of directory", () => {
    for (const file of [
      "package-lock.json",
      "packages/app/pnpm-lock.yaml",
      "yarn.lock",
      "bun.lock",
      "bun.lockb",
      "Cargo.lock",
      "poetry.lock",
      "uv.lock",
      "go.sum",
    ]) {
      assert.deepEqual(classifyFile({ path: file, isBinary: false }), {
        category: "mechanical",
        reason: "lockfile",
      });
    }
  });

  it("classifies snapshots, build outputs, and generated artifacts as mechanical", () => {
    for (const file of [
      "test/__snapshots__/button.test.tsx.snap",
      "assets/bundle.min.js",
      "assets/styles.min.css",
      "assets/app.js.map",
      "proto/service.pb.go",
      "src/schema.generated.ts",
      "src/types.gen.ts",
      "dist/cli/main.js",
      "apps/web/build/index.js",
      "coverage/lcov.info",
    ]) {
      assert.deepEqual(classifyFile({ path: file, isBinary: false }), {
        category: "mechanical",
        reason: "generated-or-snapshot",
      });
    }
  });

  it("classifies markdown and standard docs as doc", () => {
    for (const file of [
      "README.md",
      "docs/architecture.mdx",
      "notes/spec.rst",
      "guide.adoc",
      "notes.txt",
      "LICENSE",
      "CHANGELOG",
      "CONTRIBUTING.md",
    ]) {
      assert.deepEqual(classifyFile({ path: file, isBinary: false }), {
        category: "doc",
        reason: "documentation",
      });
    }
  });

  it("classifies source files as code by default", () => {
    for (const file of [
      "src/domain/diff-parser.ts",
      "scripts/deploy.sh",
      "package.json",
      ".github/workflows/ci.yml",
    ]) {
      assert.deepEqual(classifyFile({ path: file, isBinary: false }), {
        category: "code",
        reason: "source-code",
      });
    }
  });
});
