import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeCanonicalSha256,
  extractBacktickPaths,
  extractRelativeMarkdownLinks,
  getFencedCodeBlockSizes,
  hasNewFileMarker,
  parseFrontmatter,
  parseH2Sections,
  parseMarkdownTables,
} from "../src/design-doc/markdown-parser.js";

describe("design-doc markdown-parser", () => {
  it("parses scalar fields, inline lists, indented lists, and inline YAML comments", () => {
    const md = [
      "---",
      'title: "Idempotent Webhook Worker"',
      "mode: standard # comment ignored",
      "status: draft",
      "updated: 2026-12-10",
      "tags: [webhooks, reliability]",
      "grounded_paths:",
      "  - src/cli/main.ts",
      '  - "src/infra/fs.ts"',
      "---",
      "",
      "## Goal & Context",
      "Body text.",
    ].join("\n");

    const fm = parseFrontmatter(md);
    assert.equal(fm.found, true);
    assert.equal(fm.fields.title, "Idempotent Webhook Worker");
    assert.equal(fm.fields.mode, "standard");
    assert.equal(fm.fields.status, "draft");
    assert.equal(fm.fields.updated, "2026-12-10");
    assert.deepEqual(fm.lists.tags, ["webhooks", "reliability"]);
    assert.deepEqual(fm.lists.grounded_paths, [
      "src/cli/main.ts",
      "src/infra/fs.ts",
    ]);
    assert.equal(fm.bodyStartLine, 11);
  });

  it("ignores ## headings and pipes inside fenced code blocks", () => {
    const md = [
      "## 1. Goal & Context",
      "Real intro.",
      "",
      "```markdown",
      "## Fake Heading Inside Code Block",
      "| Fake | Table |",
      "| --- | --- |",
      "| a | b |",
      "```",
      "",
      "~~~ts",
      "## Another Fake Heading",
      "~~~",
      "",
      "## 2. Undecided / TBD",
      "| Item | Why Not Now | When | Owner |",
      "| :--- | :--- | :--- | :--- |",
      "| Retry cap | Needs staging data | Before GA | @alice |",
    ].join("\n");

    const sections = parseH2Sections(md);
    assert.equal(sections.length, 2);
    assert.equal(sections[0]?.heading, "1. Goal & Context");
    assert.equal(sections[0]?.normalized, "goal & context");
    assert.equal(sections[1]?.heading, "2. Undecided / TBD");
    assert.equal(sections[1]?.normalized, "undecided / tbd");

    const fakeTables = parseMarkdownTables(sections[0]?.body ?? "", 2);
    assert.equal(fakeTables.length, 0);

    const realTables = parseMarkdownTables(
      sections[1]?.body ?? "",
      (sections[1]?.startLine ?? 1) + 1,
    );
    assert.equal(realTables.length, 1);
    assert.deepEqual(realTables[0]?.headers, [
      "Item",
      "Why Not Now",
      "When",
      "Owner",
    ]);
    assert.equal(realTables[0]?.rows.length, 1);
    assert.equal(realTables[0]?.rows[0]?.cells[0], "Retry cap");

    const blockSizes = getFencedCodeBlockSizes(md);
    assert.deepEqual(blockSizes, [4, 1]);
  });

  it("extracts relative links and backtick paths while detecting new-file markers and ignoring MIME types", () => {
    const md = [
      "See [FS helper](src/infra/fs.ts#L10-L20) and [external](https://example.com) and [anchor](#goal).",
      "Also `src/cli/design-doc.ts` handles CLI parsing, sending `application/json` payloads.",
      "Planned module: [new worker](src/worker/new.ts) (new) and `src/worker/other.ts`（新規）.",
    ].join("\n");

    const links = extractRelativeMarkdownLinks(md);
    assert.deepEqual(
      links.map((l) => l.path),
      ["src/infra/fs.ts", "src/worker/new.ts"],
    );
    assert.equal(hasNewFileMarker(links[0]?.lineText ?? ""), false);
    assert.equal(hasNewFileMarker(links[1]?.lineText ?? ""), true);

    const backticks = extractBacktickPaths(md, 1);
    assert.deepEqual(
      backticks.map((b) => b.path),
      ["src/cli/design-doc.ts", "src/worker/other.ts"],
    );
    assert.equal(hasNewFileMarker(backticks[1]?.lineText ?? ""), true);
  });

  it("computes canonical SHA-256 identically across LF and CRLF line endings", () => {
    const lf = "---\ntitle: Test\n---\n\n## Goal\nHello\n";
    const crlf = lf.replace(/\n/g, "\r\n");
    assert.equal(computeCanonicalSha256(lf), computeCanonicalSha256(crlf));
    assert.match(computeCanonicalSha256(lf), /^[0-9a-f]{64}$/);
  });
});
