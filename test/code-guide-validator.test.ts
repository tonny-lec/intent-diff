import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  CodeGuideExtractError,
  extractCodeGuidePacket,
} from "../src/code-guide/extractor.js";
import {
  type CodeGuideDocument,
  generateCodeGuideWorksheet,
  getCodeGuideJsonSchema,
} from "../src/code-guide/guide-schema.js";
import type {
  CodeGuideArchetype,
  CodeGuidePacket,
} from "../src/code-guide/packet-schema.js";
import { validateCodeGuide } from "../src/code-guide/validator.js";

function makeSampleGuide(
  packet: CodeGuidePacket,
  archetype: CodeGuideArchetype = "transform",
): CodeGuideDocument {
  const isDeclarative = archetype === "declarative";
  return {
    schemaVersion: "1.0",
    fileSha256: packet.fileSha256,
    lang: "ja",
    archetype,
    overview: {
      oneLineSummary: "Converts raw order amounts into normalized totals.",
      businessContext: "Used by invoice checkout before tax calculation.",
      inputs: [
        { name: "items", description: "Line items", typeHint: "Item[]" },
      ],
      outputs: [
        { name: "total", description: "Total cents", typeHint: "number" },
      ],
      sideEffects: [],
      callers: [
        {
          location: "src/checkout.ts",
          role: "Computes subtotal before tax",
          evidence: "fact",
        },
      ],
      flowSteps: [
        {
          id: "F1",
          label: "Receive items",
          detail: "Accept array of line items",
          kind: "input",
          lineRange: { startLine: 1, endLine: 2 },
        },
        {
          id: "F2",
          label: "Return total",
          detail: "Sum item prices",
          kind: "output",
          lineRange: {
            startLine: packet.totalLines,
            endLine: packet.totalLines,
          },
        },
      ],
    },
    algorithm: [
      {
        step: 1,
        summary: "Accumulate price * quantity across valid items.",
        lineRange: { startLine: 1, endLine: packet.totalLines },
      },
    ],
    sections: isDeclarative
      ? [
          {
            id: "S1",
            title: "Exported contract",
            tier: "supporting",
            lineRange: { startLine: 1, endLine: packet.totalLines },
            what: "Declares public shape.",
            why: "Provides compile-time contract.",
            evidence: "idiom",
          },
        ]
      : [
          {
            id: "S1",
            title: "Price summation",
            tier: "core",
            lineRange: { startLine: 1, endLine: packet.totalLines },
            symbols: packet.hints.symbols[0]
              ? [packet.hints.symbols[0].name]
              : [],
            what: "Reduces items into a single integer total.",
            why: "Uses reduce for single-pass accumulation without mutation.",
            evidence: "fact",
            alternative:
              "A for-of loop works too and avoids callback overhead.",
            traceExample: {
              scenario: "Two items",
              steps: [
                { label: "Input", value: "[{ price: 100, qty: 2 }]" },
                { label: "Output", value: "200" },
              ],
            },
          },
        ],
    boundaries: [],
    idioms: [
      {
        axis: "types-contracts",
        universalConcept: "Explicit input/output contract",
        languageForm: "TypeScript interface + typed function",
        explanation: "Prevents passing string amounts accidentally.",
        lineRange: { startLine: 1, endLine: Math.min(3, packet.totalLines) },
      },
    ],
    watchouts: [
      {
        kind: "invariant",
        title: "Integer cents assumption",
        detail: "Assumes callers pass integer cents rather than floats.",
        impact: "Floating point values can introduce rounding drift.",
        evidence: "inference",
        lineRange: { startLine: 1, endLine: packet.totalLines },
      },
    ],
    vocabulary: [
      {
        term: "Pure reducer",
        universalMeaning:
          "Fold a collection into one value without side effects.",
        aiPromptPhrase:
          "Aggregate the array into a single total using a pure reduction.",
      },
      {
        term: "Boundary validation",
        universalMeaning: "Check invalid inputs at entry.",
        aiPromptPhrase:
          "Guard against negative quantities at the function boundary.",
      },
      {
        term: "Integer currency",
        universalMeaning: "Store money in minor units.",
        aiPromptPhrase:
          "Represent prices in integer cents to avoid float rounding bugs.",
      },
    ],
    thoughtExperiment: {
      question: "How would you support per-item discounts?",
      answer: {
        targetLines: [{ startLine: 1, endLine: packet.totalLines }],
        approach: "Subtract discount per item before summing.",
        aiPromptExample:
          "Apply optional discountCents clamped at 0 per line item.",
        pitfall: "Never let a discount make an item subtotal negative.",
      },
    },
  };
}

describe("code-guide extractor, schemas, and validator", () => {
  it("extracts TS packet hints, supports line/symbol focus, and rejects invalid inputs", () => {
    const dir = mkdtempSync(join(tmpdir(), "cg-extract-"));
    try {
      const tsPath = join(dir, "calc.ts");
      writeFileSync(
        tsPath,
        [
          'import { clamp } from "./math.js";',
          "",
          "export interface LineItem { price: number; qty: number; }",
          "",
          "export function calcTotal(items: LineItem[]): number {",
          "  return items.reduce((acc, item) => acc + clamp(item.price) * item.qty, 0);",
          "}",
        ].join("\n"),
        "utf8",
      );

      const packet = extractCodeGuidePacket({ filePath: tsPath, cwd: dir });
      assert.equal(packet.displayPath, "calc.ts");
      assert.equal(packet.language, "typescript");
      assert.equal(packet.totalLines, 7);
      assert.equal(packet.hints.imports.length, 1);
      assert.equal(packet.hints.imports[0]?.source, "./math.js");
      assert.ok(packet.hints.symbols.some((s) => s.name === "calcTotal"));
      assert.equal(packet.hints.suggestedArchetype, "transform");

      const rangeFocused = extractCodeGuidePacket({
        filePath: tsPath,
        cwd: dir,
        focus: "5-7",
      });
      assert.deepEqual(rangeFocused.focus, {
        query: "5-7",
        startLine: 5,
        endLine: 7,
      });

      const symbolFocused = extractCodeGuidePacket({
        filePath: tsPath,
        cwd: dir,
        focus: "calcTotal",
      });
      assert.equal(symbolFocused.focus?.startLine, 5);
      assert.equal(symbolFocused.focus?.endLine, 7);
      assert.equal(symbolFocused.focus?.matchedSymbol, "calcTotal");

      const emptyPath = join(dir, "empty.ts");
      writeFileSync(emptyPath, "   \n", "utf8");
      assert.throws(
        () => extractCodeGuidePacket({ filePath: emptyPath }),
        CodeGuideExtractError,
      );

      const binPath = join(dir, "bin.dat");
      writeFileSync(binPath, Buffer.from([0x61, 0x00, 0x62]));
      assert.throws(
        () => extractCodeGuidePacket({ filePath: binPath }),
        CodeGuideExtractError,
      );

      const minifiedPath = join(dir, "min.js");
      writeFileSync(minifiedPath, "a".repeat(10_050), "utf8");
      assert.throws(
        () => extractCodeGuidePacket({ filePath: minifiedPath }),
        CodeGuideExtractError,
      );

      const hugePath = join(dir, "huge.ts");
      writeFileSync(
        hugePath,
        Array.from({ length: 5005 }, (_, i) => `const v${i} = ${i};`).join(
          "\n",
        ),
        "utf8",
      );
      assert.throws(
        () => extractCodeGuidePacket({ filePath: hugePath }),
        CodeGuideExtractError,
      );
      const hugeFocused = extractCodeGuidePacket({
        filePath: hugePath,
        focus: "1-20",
      });
      assert.equal(hugeFocused.focus?.startLine, 1);
      assert.equal(hugeFocused.focus?.endLine, 20);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("distinguishes signature braces, generics, strings/comments, and multiline arrows when focusing a symbol", () => {
    const dir = mkdtempSync(join(tmpdir(), "cg-focus-sig-"));
    try {
      const filePath = join(dir, "signatures.ts");
      writeFileSync(
        filePath,
        [
          "export function calculate(",
          "  options: { amount: number },",
          "): number {",
          "  return options.amount * 2;",
          "}",
          "",
          "export function build(",
          "  options: { amount: number },",
          "): {",
          "  total: number;",
          "} {",
          "  return { total: options.amount };",
          "}",
          "",
          "export function pick<T extends { id: string }>(",
          "  item: T,",
          "): string {",
          '  const marker = "}"; // }',
          "  return item.id + marker;",
          "}",
          "",
          "export const format = (",
          "  opts: { prefix: string },",
          "): string => {",
          "  return opts.prefix;",
          "};",
        ].join("\n"),
        "utf8",
      );

      const calc = extractCodeGuidePacket({
        filePath,
        cwd: dir,
        focus: "calculate",
      });
      assert.equal(calc.focus?.startLine, 1);
      assert.equal(calc.focus?.endLine, 5);

      const build = extractCodeGuidePacket({
        filePath,
        cwd: dir,
        focus: "build",
      });
      assert.equal(build.focus?.startLine, 7);
      assert.equal(build.focus?.endLine, 13);

      const pick = extractCodeGuidePacket({
        filePath,
        cwd: dir,
        focus: "pick",
      });
      assert.equal(pick.focus?.startLine, 15);
      assert.equal(pick.focus?.endLine, 20);

      const format = extractCodeGuidePacket({
        filePath,
        cwd: dir,
        focus: "format",
      });
      assert.equal(format.focus?.startLine, 22);
      assert.equal(format.focus?.endLine, 26);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exports valid JSON Schema and starter worksheet", () => {
    const dir = mkdtempSync(join(tmpdir(), "cg-ws-"));
    try {
      const filePath = join(dir, "mod.ts");
      writeFileSync(
        filePath,
        "export const x = (n: number) => n + 1;\n",
        "utf8",
      );
      const packet = extractCodeGuidePacket({ filePath, cwd: dir });
      const schema = getCodeGuideJsonSchema();
      assert.equal(schema.type, "object");
      assert.ok(
        typeof schema.properties === "object" && schema.properties !== null,
      );

      const worksheet = generateCodeGuideWorksheet(packet, "en");
      assert.ok("skeleton" in worksheet);
      const skeleton = worksheet.skeleton as Record<string, unknown>;
      assert.equal(skeleton.fileSha256, packet.fileSha256);
      assert.equal(skeleton.lang, "en");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("accepts all 4 archetypes when valid", () => {
    const dir = mkdtempSync(join(tmpdir(), "cg-arch-"));
    try {
      const filePath = join(dir, "sample.ts");
      writeFileSync(
        filePath,
        [
          "export function run(input: number): number {",
          "  return input * 2;",
          "}",
        ].join("\n"),
        "utf8",
      );
      const packet = extractCodeGuidePacket({ filePath, cwd: dir });

      for (const archetype of [
        "transform",
        "workflow",
        "ui",
        "declarative",
      ] as const) {
        const res = validateCodeGuide(
          packet,
          makeSampleGuide(packet, archetype),
        );
        assert.equal(
          res.ok,
          true,
          `Expected ${archetype} to pass: ${JSON.stringify(res.issues)}`,
        );
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects hash mismatch, invalid line ranges, symbol hallucinations, and gate violations", () => {
    const dir = mkdtempSync(join(tmpdir(), "cg-invalid-"));
    try {
      const filePath = join(dir, "sample.ts");
      writeFileSync(
        filePath,
        [
          "export function run(input: number): number {",
          "  return input * 2;",
          "}",
        ].join("\n"),
        "utf8",
      );
      const packet = extractCodeGuidePacket({ filePath, cwd: dir });

      const hashBad = makeSampleGuide(packet);
      hashBad.fileSha256 = "0".repeat(64);
      assert.ok(
        validateCodeGuide(packet, hashBad).issues.some(
          (i) => i.code === "FILE_HASH_MISMATCH",
        ),
      );

      const rangeBad = makeSampleGuide(packet);
      const firstAlgo = rangeBad.algorithm[0];
      assert.ok(firstAlgo);
      firstAlgo.lineRange = { startLine: 1, endLine: 99 };
      assert.ok(
        validateCodeGuide(packet, rangeBad).issues.some(
          (i) => i.code === "INVALID_LINE_RANGE",
        ),
      );

      const stepBad = makeSampleGuide(packet);
      firstAlgo.lineRange = { startLine: 1, endLine: 3 };
      stepBad.algorithm[0] = {
        step: 2,
        summary: "Wrong step index",
        lineRange: { startLine: 1, endLine: 3 },
      };
      assert.ok(
        validateCodeGuide(packet, stepBad).issues.some(
          (i) => i.code === "INVALID_ALGORITHM_STEPS",
        ),
      );

      const symBad = makeSampleGuide(packet);
      const firstSec = symBad.sections[0];
      assert.ok(firstSec);
      firstSec.symbols = ["nonExistentSymbol"];
      assert.ok(
        validateCodeGuide(packet, symBad).issues.some(
          (i) => i.code === "SYMBOL_NOT_FOUND",
        ),
      );

      const zeroCore = makeSampleGuide(packet);
      assert.ok(zeroCore.sections[0]);
      zeroCore.sections[0].tier = "supporting";
      assert.ok(
        validateCodeGuide(packet, zeroCore).issues.some(
          (i) => i.code === "CORE_COUNT_OUT_OF_RANGE",
        ),
      );

      const sixCore = makeSampleGuide(packet);
      sixCore.sections = Array.from({ length: 6 }, (_, idx) => ({
        id: `C${idx}`,
        title: `Core ${idx}`,
        tier: "core" as const,
        lineRange: { startLine: 1, endLine: 3 },
        what: "Does work",
        why: "Because",
        evidence: "fact" as const,
        alternative: "Other way",
        traceExample: {
          scenario: "S",
          steps: [
            { label: "in", value: "1" },
            { label: "out", value: "2" },
          ],
        },
      }));
      assert.ok(
        validateCodeGuide(packet, sixCore).issues.some(
          (i) => i.code === "CORE_COUNT_OUT_OF_RANGE",
        ),
      );

      const dupId = makeSampleGuide(packet);
      dupId.sections.push({
        id: "S1",
        title: "Dup",
        tier: "supporting",
        lineRange: { startLine: 1, endLine: 2 },
        what: "x",
        why: "y",
        evidence: "fact",
      });
      assert.ok(
        validateCodeGuide(packet, dupId).issues.some(
          (i) => i.code === "DUPLICATE_SECTION_ID",
        ),
      );

      const missingAlt = makeSampleGuide(packet);
      assert.ok(missingAlt.sections[0]);
      delete missingAlt.sections[0].alternative;
      assert.ok(
        validateCodeGuide(packet, missingAlt).issues.some(
          (i) => i.code === "CORE_MISSING_ALTERNATIVE",
        ),
      );

      const missingTrace = makeSampleGuide(packet);
      assert.ok(missingTrace.sections[0]);
      delete missingTrace.sections[0].traceExample;
      assert.ok(
        validateCodeGuide(packet, missingTrace).issues.some(
          (i) => i.code === "MISSING_TRACE_EXAMPLE",
        ),
      );

      const codeDump = makeSampleGuide(packet);
      assert.ok(codeDump.sections[0]);
      codeDump.sections[0].what = "```ts\nconst a = 1;\n```";
      assert.ok(
        validateCodeGuide(packet, codeDump).issues.some(
          (i) => i.code === "PROSE_CODE_DUMP",
        ),
      );

      const tooManyWatchouts = makeSampleGuide(packet);
      tooManyWatchouts.watchouts = Array.from({ length: 6 }, (_, i) => ({
        kind: "ai-watchout" as const,
        title: `W${i}`,
        detail: "d",
        impact: "imp",
        evidence: "fact" as const,
      }));
      assert.equal(validateCodeGuide(packet, tooManyWatchouts).ok, false);

      const tooFewVocab = makeSampleGuide(packet);
      tooFewVocab.vocabulary = tooFewVocab.vocabulary.slice(0, 2);
      assert.equal(validateCodeGuide(packet, tooFewVocab).ok, false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
