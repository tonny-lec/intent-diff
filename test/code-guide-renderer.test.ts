import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CodeGuideDocument } from "../src/code-guide/guide-schema.js";
import { renderCodeGuideHtml } from "../src/code-guide/html-renderer.js";
import type { CodeGuidePacket } from "../src/code-guide/packet-schema.js";

function buildFixture(): { packet: CodeGuidePacket; guide: CodeGuideDocument } {
  const packet: CodeGuidePacket = {
    schemaVersion: "1.0",
    targetFile: "/repo/src/handler.ts",
    displayPath: "src/handler.ts",
    language: "typescript",
    fileSha256: "a".repeat(64),
    gitCommit: "abcdef123456",
    extractedAt: "2026-12-11T00:00:00.000Z",
    totalLines: 5,
    lines: [
      'import { db } from "./db.js";',
      "export async function loadUser(id: string) {",
      '  const xss = "<script>alert(1)</script>";',
      "  return db.find(id, xss);",
      "}",
    ],
    focus: {
      query: "loadUser",
      startLine: 2,
      endLine: 5,
      matchedSymbol: "loadUser",
    },
    hints: {
      suggestedArchetype: "workflow",
      imports: [
        { line: 1, raw: 'import { db } from "./db.js";', source: "./db.js" },
      ],
      symbols: [{ line: 2, kind: "function", name: "loadUser" }],
      warnings: [],
    },
  };

  const guide: CodeGuideDocument = {
    schemaVersion: "1.0",
    fileSha256: packet.fileSha256,
    lang: "ja",
    archetype: "workflow",
    overview: {
      oneLineSummary: 'Loads user <script>alert("xss")</script> safely.',
      businessContext: "Called on HTTP profile request.",
      inputs: [{ name: "id", description: "User ID", typeHint: "string" }],
      outputs: [{ name: "User", description: "Loaded record" }],
      sideEffects: ["Reads from database"],
      callers: [
        {
          location: "src/routes.ts",
          role: "GET /users/:id",
          evidence: "fact",
        },
      ],
      flowSteps: [
        {
          id: "F1",
          label: "Receive ID",
          detail: "Accept id string",
          kind: "input",
          lineRange: { startLine: 2, endLine: 2 },
        },
        {
          id: "F2",
          label: "Query DB",
          detail: "Fetch matching user",
          kind: "io",
          lineRange: { startLine: 4, endLine: 4 },
        },
      ],
    },
    algorithm: [
      {
        step: 1,
        summary: "Query db.find with the provided id.",
        lineRange: { startLine: 2, endLine: 5 },
      },
    ],
    sections: [
      {
        id: "S1",
        title: "Database lookup",
        tier: "core",
        lineRange: { startLine: 2, endLine: 5 },
        symbols: ["loadUser"],
        what: "Calls db.find asynchronously.",
        why: "Separates I/O behind db module.",
        evidence: "fact",
        alternative: "Direct SQL query inline.",
        traceExample: {
          scenario: "Valid user id",
          steps: [
            { label: "Input", value: '"u_1"' },
            { label: "DB", value: '{ id: "u_1" }' },
          ],
        },
      },
      {
        id: "S2",
        title: "Imports",
        tier: "boilerplate",
        lineRange: { startLine: 1, endLine: 1 },
        what: "Imports db singleton.",
        why: "Standard ES module import.",
        evidence: "idiom",
      },
    ],
    boundaries: [
      {
        kind: "explicit-import",
        name: "./db.js",
        assumption: "Provides async find().",
        lineRange: { startLine: 1, endLine: 1 },
        evidence: "fact",
      },
    ],
    idioms: [
      {
        axis: "async-time",
        universalConcept: "Non-blocking I/O",
        languageForm: "async function",
        explanation: "Returns a Promise for asynchronous DB lookup.",
        lineRange: { startLine: 2, endLine: 4 },
      },
    ],
    watchouts: [
      {
        kind: "failure-mode",
        title: "No timeout",
        detail: 'Missing timeout "onmouseover="alert(1)"',
        impact: "Can hang indefinitely.",
        evidence: "inference",
        lineRange: { startLine: 4, endLine: 4 },
      },
    ],
    vocabulary: [
      {
        term: "Async boundary",
        universalMeaning: "Suspend until I/O resolves.",
        aiPromptPhrase: "Make the DB call async with an explicit timeout.",
      },
      {
        term: "Dependency injection",
        universalMeaning: "Pass collaborators from outside.",
        aiPromptPhrase: "Accept db as a parameter for testability.",
      },
      {
        term: "Null handling",
        universalMeaning: "Handle missing records explicitly.",
        aiPromptPhrase: "Return null or throw NotFoundError when missing.",
      },
    ],
    thoughtExperiment: {
      question: "Where would you add an AbortSignal timeout?",
      answer: {
        targetLines: [{ startLine: 2, endLine: 4 }],
        approach: "Accept signal and pass it to db.find.",
        aiPromptExample:
          "Add an optional AbortSignal parameter and forward it to db.find.",
        pitfall: "Do not silently swallow AbortError.",
      },
    },
  };

  return { packet, guide };
}

describe("code-guide html-renderer", () => {
  it("renders editorial offline HTML for ja and en, escapes XSS, and avoids external URLs", () => {
    const { packet, guide } = buildFixture();
    const jaHtml = renderCodeGuideHtml(packet, guide);

    assert.ok(jaHtml.includes("<title>code-guide: src/handler.ts</title>"));
    assert.ok(jaHtml.includes("I/O・制御フロー"));
    assert.ok(jaHtml.includes("git:abcdef123456"));
    assert.ok(jaHtml.includes(`sha:${"a".repeat(12)}`));
    assert.ok(jaHtml.includes('class="cg-layout"'));
    assert.ok(jaHtml.includes('class="cg-toc-rail"'));
    assert.ok(jaHtml.includes('class="cg-editorial-doc"'));
    assert.ok(jaHtml.includes('class="cg-code-pane"'));
    assert.ok(jaHtml.includes('class="cg-code-scroll"'));
    assert.ok(jaHtml.includes("data-sync-start="));
    assert.ok(jaHtml.includes("data-sync-priority="));
    assert.ok(jaHtml.includes('id="cg-toggle-code"'));
    assert.ok(jaHtml.includes('id="cg-clear-highlight"'));
    assert.ok(jaHtml.includes('id="cg-back-to-guide"'));
    assert.equal(jaHtml.includes("syncObserver"), false);
    assert.equal(jaHtml.includes("cg-sync-toggle"), false);
    assert.ok(jaHtml.includes('class="cg-boilerplate"'));
    assert.ok(jaHtml.includes('class="cg-reveal"'));
    assert.ok(jaHtml.includes('data-line="3"'));
    assert.ok(jaHtml.includes("is-core-line"));
    assert.ok(jaHtml.includes("is-outside-focus"));

    // XSS escaping
    assert.equal(jaHtml.includes("<script>alert(1)</script>"), false);
    assert.equal(jaHtml.includes('<script>alert("xss")</script>'), false);
    assert.ok(jaHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(jaHtml.includes("&quot;onmouseover=&quot;"));

    // Zero external URLs
    assert.equal(jaHtml.includes("http://"), false);
    assert.equal(jaHtml.includes("https://"), false);

    // English labels
    const enHtml = renderCodeGuideHtml(packet, { ...guide, lang: "en" });
    assert.ok(enHtml.includes("2. Plain-Language Algorithm"));
    assert.ok(enHtml.includes("Workflow &amp; I/O"));
    assert.ok(enHtml.includes("Thought Experiment"));
  });
});
