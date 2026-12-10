import assert from "node:assert/strict";
import { describe, it } from "node:test";
import vm from "node:vm";
import { buildDiffPacket } from "../src/domain/diff-parser.js";
import type { ReviewDocument } from "../src/domain/review-schema.js";
import { renderHtmlReport } from "../src/render/html-renderer.js";

describe("renderHtmlReport", () => {
  it("renders self-contained HTML with escaped XSS payloads, valid JS, ordered groups, inline comments, and collapsed mechanical section", () => {
    const xssPayload = '</script><img src=x onerror="alert(1)">';
    const rawDiff = [
      "diff --git a/src/app.ts b/src/app.ts",
      "--- a/src/app.ts",
      "+++ b/src/app.ts",
      "@@ -1,2 +1,3 @@",
      " const safe = 1;",
      `-const oldVal = "old";`,
      `+const newVal = "${xssPayload}";`,
      "+const after = true;",
      "diff --git a/docs/guide.md b/docs/guide.md",
      "--- a/docs/guide.md",
      "+++ b/docs/guide.md",
      "@@ -1 +1 @@",
      "-old doc",
      "+new doc",
      "diff --git a/package-lock.json b/package-lock.json",
      "--- a/package-lock.json",
      "+++ b/package-lock.json",
      "@@ -1 +1 @@",
      "-{}",
      '+{"lockfileVersion":3}',
    ].join("\n");

    const packet = buildDiffPacket({
      rawDiff,
      repoName: "intent-diff",
      baseRef: "main",
      baseCommit: "aaaa1111",
      mergeBaseCommit: "aaaa1111",
      headRef: "feat/ui",
      headCommit: "bbbb2222",
      includeWorkingTree: false,
      generatedAt: "2026-12-10T00:00:00.000Z",
    });

    const review: ReviewDocument = {
      schemaVersion: "1.0",
      packetHash: packet.packetHash,
      summary: {
        headline: "UI and docs update",
        overview: "Updates app value and documentation.",
        verdict: "needs-attention",
      },
      intents: [
        {
          id: "I1",
          statement: `Escape ${xssPayload} safely`,
          status: "aligned",
          rationale: "Verified escaping in output.",
          evidence: [{ path: "src/app.ts", side: "new", line: 2 }],
        },
      ],
      risks: [
        {
          id: "R1",
          severity: "high",
          title: "Untrusted input check",
          detail: "Ensure HTML escaping covers script tags.",
          evidence: [{ path: "src/app.ts", side: "new", line: 2 }],
        },
      ],
      groups: [
        {
          id: "G2",
          order: 2,
          title: "Second Reading Group",
          summary: "Docs follow code",
          risk: "low",
          files: [{ path: "docs/guide.md" }],
        },
        {
          id: "G1",
          order: 1,
          title: "First Reading Group",
          summary: "Core application change",
          risk: "high",
          files: [{ path: "src/app.ts" }],
        },
      ],
      comments: [
        {
          id: "C1",
          path: "src/app.ts",
          side: "new",
          line: 2,
          kind: "risk",
          body: `Check payload ${xssPayload}`,
        },
      ],
    };

    const html = renderHtmlReport(packet, review);

    // 1. Self-contained HTML & zero external URLs
    assert.ok(html.startsWith("<!DOCTYPE html>"));
    assert.equal(/<script[^>]+src=/i.test(html), false);
    assert.equal(/<link[^>]+href=/i.test(html), false);
    assert.equal(/@import\s+/i.test(html), false);
    assert.equal(/url\(\s*['"]?https?:/i.test(html), false);

    // 2. XSS escaping in HTML and embedded JSON
    assert.equal(html.includes('<img src=x onerror="alert(1)">'), false);
    assert.ok(html.includes("&lt;/script&gt;&lt;img src=x"));

    const dataMatch =
      /<script id="intent-diff-data" type="application\/json">([\s\S]*?)<\/script>/.exec(
        html,
      );
    assert.ok(dataMatch?.[1]);
    assert.equal(dataMatch[1].includes("</script>"), false);
    const decodedData = JSON.parse(dataMatch[1]) as {
      packetHash: string;
      intents: Array<{ statement: string }>;
    };
    assert.equal(decodedData.packetHash, packet.packetHash);
    assert.ok(decodedData.intents[0]?.statement.includes(xssPayload));

    // 3. Inline scripts parse cleanly with vm.Script
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 2);
    for (const match of scripts) {
      const code = match[1];
      assert.ok(code !== undefined);
      assert.doesNotThrow(() => new vm.Script(code));
    }

    // 4. Groups ordered by group.order ascending
    const g1Pos = html.indexOf("First Reading Group");
    const g2Pos = html.indexOf("Second Reading Group");
    assert.ok(g1Pos !== -1 && g2Pos !== -1 && g1Pos < g2Pos);

    // 5. Inline AI comment placed directly after its anchored line row
    const targetLinePos = html.indexOf('id="line-F3-new-2"');
    const commentPos = html.indexOf("Check payload &lt;/script&gt;");
    const nextLinePos = html.indexOf('id="line-F3-new-3"');
    assert.ok(
      targetLinePos !== -1 &&
        commentPos !== -1 &&
        nextLinePos !== -1 &&
        targetLinePos < commentPos &&
        commentPos < nextLinePos,
    );

    // 6. Mechanical files section is closed <details>
    assert.ok(html.includes('<details class="mechanical-details">'));
    assert.equal(
      html.includes('<details class="mechanical-details" open'),
      false,
    );
    assert.ok(html.includes("package-lock.json"));
  });
});
