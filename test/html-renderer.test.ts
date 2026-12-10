import assert from "node:assert/strict";
import { describe, it } from "node:test";
import vm from "node:vm";
import {
  type AuthorBriefDocument,
  computeBriefHash,
} from "../src/domain/brief-schema.js";
import { extractBundleFromHtml } from "../src/domain/bundle-schema.js";
import { buildDiffPacket } from "../src/domain/diff-parser.js";
import {
  type ReviewDocument,
  RUBRIC_ASPECTS,
} from "../src/domain/review-schema.js";
import { CLIENT_SCRIPT } from "../src/render/client-script.js";
import { renderHtmlReport } from "../src/render/html-renderer.js";

function buildTestFixtures() {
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

  const brief: AuthorBriefDocument = {
    schemaVersion: "2.0",
    packetHash: packet.packetHash,
    summary: {
      headline: "UI and docs update",
      overview: "Updates app value and documentation.",
    },
    intents: [
      {
        id: "I1",
        statement: `Escape ${xssPayload} safely`,
        authorSummary: "Added escaped assignment in app.ts.",
        evidence: [{ path: "src/app.ts", side: "new", line: 2 }],
      },
    ],
    groups: [
      {
        id: "G2",
        order: 2,
        title: "Second Reading Group",
        summary: "Docs follow code",
        files: [{ path: "docs/guide.md" }],
      },
      {
        id: "G1",
        order: 1,
        title: "First Reading Group",
        summary: "Core application change",
        files: [{ path: "src/app.ts" }],
      },
    ],
    relations: [{ from: "G1", to: "G2", label: "documented in" }],
    decisions: [
      {
        id: "D1",
        title: "Inline escaping",
        choice: "Escape untrusted strings on render",
        reason: "Prevents XSS inside standalone HTML.",
        alternatives: "DOMPurify requires bundling external code.",
        evidence: [{ path: "src/app.ts", side: "new", line: 2 }],
      },
    ],
    verification: {
      verified: ["npm test: 20 passed"],
      unverified: ["Safari manual file:// check"],
    },
    annotations: [
      {
        id: "A1",
        path: "src/app.ts",
        side: "new",
        line: 2,
        kind: "why",
        body: `Author explains ${xssPayload}`,
      },
    ],
  };

  const briefHash = computeBriefHash(brief);
  const review: ReviewDocument = {
    schemaVersion: "2.0",
    packetHash: packet.packetHash,
    briefHash,
    verdict: "needs-attention",
    overview: "Escaping check flagged one concern.",
    intentJudgments: [
      {
        intentId: "I1",
        status: "partial",
        rationale: "Needs explicit script boundary check.",
        evidence: [{ path: "src/app.ts", side: "new", line: 2 }],
      },
    ],
    rubric: RUBRIC_ASPECTS.map((aspect) =>
      aspect === "security-reliability"
        ? {
            aspect,
            status: "concern",
            rationale: "Verify raw script closing sequence.",
            linkedFindingIds: ["R1", "RC1"],
          }
        : { aspect, status: "pass", rationale: "OK" },
    ),
    groupRisks: [
      { groupId: "G1", risk: "high" },
      { groupId: "G2", risk: "low" },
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
    comments: [
      {
        id: "RC1",
        path: "src/app.ts",
        side: "new",
        line: 2,
        kind: "contradiction",
        body: `Reviewer flags ${xssPayload}`,
      },
    ],
  };

  return { xssPayload, packet, brief, briefHash, review };
}

describe("renderHtmlReport", () => {
  it("renders pre-review Brief HTML cleanly without prototype chrome, external requests, or XSS", () => {
    const { xssPayload, packet, brief, briefHash } = buildTestFixtures();
    const html = renderHtmlReport(packet, brief, briefHash);

    assert.ok(html.startsWith("<!DOCTYPE html>"));
    assert.equal(/<script[^>]+src=/i.test(html), false);
    assert.equal(/<link[^>]+href=/i.test(html), false);
    assert.equal(/@import\s+/i.test(html), false);
    assert.equal(/url\(\s*['"]?https?:/i.test(html), false);
    assert.equal(html.includes("toggle-preview-mode-btn"), false);
    assert.equal(html.includes('<img src=x onerror="alert(1)">'), false);
    assert.ok(html.includes("&lt;/script&gt;&lt;img src=x"));
    assert.ok(html.includes("review pending"));
    assert.equal(html.includes('id="sec-actions"'), false);

    // Unified flat Verification layout (both Unverified and Verified use verify-list)
    assert.ok(html.includes("Unverified / Assumptions"));
    assert.ok(html.includes("Verified"));
    assert.equal(html.match(/<ul class="verify-list">/g)?.length, 2);

    // SVG Change Map rendered with clickable nodes
    assert.ok(html.includes('class="change-map-svg"'));
    assert.ok(html.includes('data-jump-group="G1"'));
    assert.ok(html.includes('data-jump-group="G2"'));
    assert.ok(html.includes("documented in"));

    const bundle = extractBundleFromHtml(html);
    assert.equal(bundle.briefHash, briefHash);
    assert.equal(bundle.review, undefined);
    assert.ok(bundle.brief.intents[0]?.statement.includes(xssPayload));

    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 2);
    for (const match of scripts) {
      assert.doesNotThrow(() => new vm.Script(match[1] ?? ""));
    }
    assert.equal(
      /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/.test(
        CLIENT_SCRIPT,
      ),
      false,
    );
  });

  it("renders post-review merged HTML with Author+Reviewer inline thread, rubric, Fix/Dismiss, and valid bundle roundtrip", () => {
    const { packet, brief, briefHash, review } = buildTestFixtures();
    const html = renderHtmlReport(packet, brief, briefHash, review);

    assert.ok(html.includes('id="sec-actions"'));
    assert.ok(html.includes("6-Aspect Rubric: 1 concern · 5 pass"));
    assert.ok(html.includes('data-triage-type="risk" data-triage-id="R1"'));
    assert.ok(html.includes('data-triage-type="comment" data-triage-id="RC1"'));

    const g1Pos = html.indexOf("First Reading Group");
    const g2Pos = html.indexOf("Second Reading Group");
    assert.ok(g1Pos !== -1 && g2Pos !== -1 && g1Pos < g2Pos);

    const targetLinePos = html.indexOf('id="line-F3-new-2"');
    const authorPos = html.indexOf("Author explains &lt;/script&gt;");
    const reviewerPos = html.indexOf("Reviewer flags &lt;/script&gt;");
    const nextLinePos = html.indexOf('id="line-F3-new-3"');
    assert.ok(
      targetLinePos !== -1 &&
        authorPos !== -1 &&
        reviewerPos !== -1 &&
        nextLinePos !== -1 &&
        targetLinePos < authorPos &&
        authorPos < reviewerPos &&
        reviewerPos < nextLinePos,
    );

    assert.ok(html.includes('<details class="mechanical-details">'));
    assert.ok(html.includes("package-lock.json"));

    const bundle = extractBundleFromHtml(html);
    assert.equal(bundle.review?.verdict, "needs-attention");
    assert.equal(bundle.review?.risks[0]?.id, "R1");
  });

  it("handles 0 groups, multi-row 4+ group Change Map, and noDecisionsReason cleanly", () => {
    const packet = buildDiffPacket({
      rawDiff: [
        "diff --git a/a.ts b/a.ts",
        "--- a/a.ts",
        "+++ b/a.ts",
        "@@ -1 +1 @@",
        "-1",
        "+2",
      ].join("\n"),
      repoName: "intent-diff",
      baseRef: "main",
      baseCommit: "111",
      mergeBaseCommit: "111",
      headRef: "feat/empty",
      headCommit: "222",
      includeWorkingTree: true,
    });

    const brief: AuthorBriefDocument = {
      schemaVersion: "2.0",
      packetHash: packet.packetHash,
      summary: { headline: "Empty", overview: "No groups" },
      intents: [
        {
          id: "I1",
          statement: "Update value",
          authorSummary: "Updated a.ts",
          evidence: [],
        },
      ],
      groups: [],
      relations: [],
      decisions: [],
      noDecisionsReason: "Simple constant update requiring no design choices.",
      verification: { verified: [], unverified: ["Manual check pending"] },
      annotations: [],
    };
    const emptyHtml = renderHtmlReport(packet, brief, computeBriefHash(brief));
    assert.ok(emptyHtml.includes("No non-mechanical changes to review."));
    assert.ok(emptyHtml.includes("Simple constant update"));
    assert.ok(emptyHtml.includes("+working-tree"));
    assert.equal(emptyHtml.includes('id="sec-map"'), false);

    const fourGroups = [1, 2, 3, 4].map((order) => ({
      id: `G${order}`,
      order,
      title: `Group ${order}`,
      summary: `Summary ${order}`,
      files: [{ path: "a.ts" }],
    }));
    const multiRowHtml = renderHtmlReport(
      packet,
      {
        ...brief,
        groups: fourGroups,
        relations: [
          { from: "G1", to: "G3", label: "non-adjacent" },
          { from: "G1", to: "G4", label: "cross-row" },
        ],
      },
      computeBriefHash(brief),
    );
    assert.ok(multiRowHtml.includes("non-adjacent"));
    assert.ok(multiRowHtml.includes("cross-row"));
  });

  it("renders GitHub-style Changed Files overview, status badges, diffstat bars, and file tree sidebar safely", () => {
    const xssPayload = '</script><img src=x onerror="alert(1)">';
    const rawDiff = [
      "diff --git a/src/feature/new-mod.ts b/src/feature/new-mod.ts",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/src/feature/new-mod.ts",
      "@@ -0,0 +1,2 @@",
      "+export const a = 1;",
      "+export const b = 2;",
      "diff --git a/src/core/split.ts b/src/core/split.ts",
      "--- a/src/core/split.ts",
      "+++ b/src/core/split.ts",
      "@@ -1,2 +1,2 @@",
      "-const x = 1;",
      "+const x = 2;",
      " const mid = true;",
      "@@ -10,2 +10,2 @@",
      "-const y = 1;",
      "+const y = 2;",
      " const end = true;",
      "diff --git a/src/legacy/removed.ts b/src/legacy/removed.ts",
      "deleted file mode 100644",
      "--- a/src/legacy/removed.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-export const dead = true;",
      "diff --git a/src/old-name.ts b/src/new-name.ts",
      "similarity index 80%",
      "rename from src/old-name.ts",
      "rename to src/new-name.ts",
      "--- a/src/old-name.ts",
      "+++ b/src/new-name.ts",
      "@@ -1 +1 @@",
      "-export const n = 1;",
      "+export const n = 2;",
      "diff --git a/assets/logo.png b/assets/logo.png",
      "new file mode 100644",
      "Binary files /dev/null and b/assets/logo.png differ",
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
      baseCommit: "111",
      mergeBaseCommit: "111",
      headRef: "feat/files-overview",
      headCommit: "222",
      includeWorkingTree: false,
      generatedAt: "2026-12-10T00:00:00.000Z",
    });

    const brief: AuthorBriefDocument = {
      schemaVersion: "2.0",
      packetHash: packet.packetHash,
      summary: {
        headline: "All file status overview",
        overview: "Covers added, modified, deleted, renamed, and binary.",
      },
      intents: [
        {
          id: "I1",
          statement: "Reorganize modules",
          authorSummary:
            "Added new-mod, split core, removed dead file, renamed.",
          evidence: [{ path: "src/feature/new-mod.ts", side: "new", line: 1 }],
        },
      ],
      groups: [
        {
          id: "G1",
          order: 1,
          title: "Primary Changes",
          summary: "First hunk and added/renamed files",
          files: [
            { path: "src/feature/new-mod.ts", note: `Note ${xssPayload}` },
            { path: "src/core/split.ts", hunkIds: ["H1"] },
            { path: "src/new-name.ts" },
          ],
        },
        {
          id: "G2",
          order: 2,
          title: "Cleanup & Second Hunk",
          summary: "Second hunk and deletion",
          files: [
            { path: "src/core/split.ts", hunkIds: ["H2"] },
            { path: "src/legacy/removed.ts" },
          ],
        },
      ],
      relations: [{ from: "G1", to: "G2", label: "cleans up" }],
      decisions: [],
      noDecisionsReason: "Straightforward module reorganization.",
      verification: { verified: ["npm test"], unverified: [] },
      annotations: [
        {
          id: "A1",
          path: "src/feature/new-mod.ts",
          side: "new",
          line: 1,
          kind: "why",
          body: "New module entry.",
        },
        {
          id: "A2",
          path: "src/core/split.ts",
          side: "new",
          line: 1,
          kind: "why",
          body: "Updated x.",
        },
        {
          id: "A3",
          path: "src/legacy/removed.ts",
          side: "old",
          line: 1,
          kind: "why",
          body: "Removed dead code.",
        },
        {
          id: "A4",
          path: "src/new-name.ts",
          side: "new",
          line: 1,
          kind: "why",
          body: "Renamed and bumped.",
        },
      ],
    };

    const html = renderHtmlReport(packet, brief, computeBriefHash(brief));

    // Overview status breakdown and TOC link
    assert.ok(html.includes('href="#sec-files"'));
    assert.ok(html.includes("2 added"));
    assert.ok(html.includes("2 modified"));
    assert.ok(html.includes("1 deleted"));
    assert.ok(html.includes("1 renamed"));

    // Brief Changed Files section, filter chips, view switcher, diffstat, and mechanical box
    assert.ok(html.includes('id="sec-files"'));
    assert.ok(html.includes('data-files-view="path"'));
    assert.ok(html.includes('data-files-view="groups"'));
    assert.ok(html.includes('data-status-filter="added"'));
    assert.ok(html.includes('data-status-filter="modified"'));
    assert.ok(html.includes('data-status-filter="deleted"'));
    assert.ok(html.includes('data-status-filter="renamed"'));
    assert.ok(html.includes("src/old-name.ts &rarr;"));
    assert.ok(html.includes('class="diffstat-bar"'));
    assert.ok(html.includes('data-brief-mechanical="true"'));
    assert.ok(html.includes('data-jump-mechanical="assets/logo.png"'));
    assert.ok(html.includes('data-jump-mechanical="package-lock.json"'));

    // XSS payload in note is escaped
    assert.equal(html.includes('<img src=x onerror="alert(1)">'), false);
    assert.ok(html.includes("Note &lt;/script&gt;&lt;img src=x"));

    // Code Diff sidebar, compressed folders, search, Tree/Groups, toggle button
    assert.ok(html.includes('id="diff-file-sidebar"'));
    assert.ok(html.includes('id="toggle-sidebar-btn"'));
    assert.ok(html.includes('id="sidebar-file-search"'));
    assert.ok(html.includes('data-sidebar-view="tree"'));
    assert.ok(html.includes('data-sidebar-view="groups"'));
    assert.ok(html.includes('class="tree-dir-name">src</span>'));
    assert.ok(html.includes('class="status-badge status-added"'));
    assert.ok(html.includes('class="status-badge status-deleted"'));
    assert.ok(html.includes('class="status-badge status-renamed"'));
    assert.ok(html.includes('<details class="mechanical-details">'));

    // Script validity & no forbidden DOM APIs
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 2);
    for (const match of scripts) {
      assert.doesNotThrow(() => new vm.Script(match[1] ?? ""));
    }
    assert.equal(
      /\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/.test(
        CLIENT_SCRIPT,
      ),
      false,
    );
  });
});
