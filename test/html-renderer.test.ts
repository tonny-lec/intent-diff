import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import vm from "node:vm";
import {
  type AuthorBriefDocument,
  computeBriefHash,
  hashDocument,
} from "../src/domain/brief-schema.js";
import { extractBundleFromHtml } from "../src/domain/bundle-schema.js";
import { buildDiffPacket } from "../src/domain/diff-parser.js";
import {
  type ReviewDocument,
  RUBRIC_ASPECTS,
} from "../src/domain/review-schema.js";
import { CLIENT_SCRIPT } from "../src/render/client-script.js";
import { renderHtmlReport } from "../src/render/html-renderer.js";
import { analyze } from "../src/verification/analyze.js";
import { createRun, parsePlan, sealRun } from "../src/verification/plan.js";
import type { Verification } from "../src/verification/schema.js";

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
  it("copies the current path from the diff header and file list without navigating", async () => {
    const { packet, brief, briefHash } = buildTestFixtures();
    const file = packet.files.find((f) => f.path === "src/app.ts");
    assert.ok(file);
    Object.assign(file, { oldPath: "src/previous.ts", status: "renamed" });
    const copied: string[] = [];
    const dom = await runClientScriptOnHtml(
      renderHtmlReport(packet, brief, briefHash),
      {
        writeText: async (text) => {
          copied.push(text);
        },
      },
    );
    const details = dom.querySelector(
      'details[data-file-section="src/app.ts"]',
    );
    const row = dom.querySelector(
      '.changed-file-link[data-jump-path="src/app.ts"]',
    )?.parentElement;
    assert.ok(details && row);
    details.open = false;
    for (const parent of [details, row]) {
      const button = parent.querySelector(".copy-file-path");
      assert.ok(button);
      let prevented = false;
      button.dispatchEvent({
        type: "click",
        preventDefault: () => {
          prevented = true;
        },
      });
      assert.ok(prevented);
      assert.equal(details.open, false);
    }
    assert.deepEqual(copied, ["src/app.ts", "src/app.ts"]);
  });

  it("reports a failed path copy when both clipboard methods are unavailable", async () => {
    const { packet, brief, briefHash } = buildTestFixtures();
    const dom = await runClientScriptOnHtml(
      renderHtmlReport(packet, brief, briefHash),
      {
        writeText: async () => {
          throw new Error("Clipboard access denied");
        },
      },
    );
    const button = dom.querySelector(".copy-file-path");
    assert.ok(button);
    const fieldsBefore = dom.querySelectorAll("textarea").length;
    button.click();
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(button.title, "Copy failed");
    assert.equal(dom.querySelectorAll("textarea").length, fieldsBefore);
  });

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
    const { xssPayload, packet, brief, briefHash, review } =
      buildTestFixtures();
    const html = renderHtmlReport(packet, brief, briefHash, review);

    assert.ok(html.includes('id="sec-actions"'));
    assert.ok(html.includes("6-Aspect Rubric: 1 concern · 5 pass"));
    assert.ok(html.includes('data-triage-type="risk" data-triage-id="R1"'));
    assert.ok(html.includes('data-large-diff="false"'));
    assert.ok(
      html.includes('class="file-diff-mount" data-render-state="idle"'),
    );
    assert.ok(html.includes("1 note"));
    assert.ok(html.includes("1 review"));
    assert.equal(html.includes('<tr id="line-'), false);

    const g1Pos = html.indexOf("First Reading Group");
    const g2Pos = html.indexOf("Second Reading Group");
    assert.ok(g1Pos !== -1 && g2Pos !== -1 && g1Pos < g2Pos);

    assert.ok(html.includes('<details class="mechanical-details">'));
    assert.ok(html.includes("package-lock.json"));

    const bundle = extractBundleFromHtml(html);
    assert.equal(bundle.review?.verdict, "needs-attention");
    assert.equal(bundle.review?.risks[0]?.id, "R1");
    assert.equal(
      bundle.brief.annotations[0]?.body,
      `Author explains ${xssPayload}`,
    );
    assert.equal(
      bundle.review?.comments[0]?.body,
      `Reviewer flags ${xssPayload}`,
    );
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

  it("mounts inline Author/Reviewer threads via CLIENT_SCRIPT, supports gzip-base64 decompression, lazy chunking, and code search", async () => {
    const { packet, brief, briefHash, review } = buildTestFixtures();
    const postHtml = renderHtmlReport(packet, brief, briefHash, review);
    const smallDom = await runClientScriptOnHtml(postHtml);

    // Switch to Code Diff tab so small-diff open files mount cleanly
    smallDom.getElementById("tab-btn-diff")?.click();
    const diffMainText =
      smallDom.getElementById("panel-diff")?.serialize() ?? "";
    const line2Pos = diffMainText.indexOf('id="line-F3-new-2"');
    const authorPos = diffMainText.indexOf("Author explains </script>");
    const reviewerPos = diffMainText.indexOf("Reviewer flags </script>");
    const line3Pos = diffMainText.indexOf('id="line-F3-new-3"');
    assert.ok(
      line2Pos !== -1 &&
        authorPos !== -1 &&
        reviewerPos !== -1 &&
        line3Pos !== -1 &&
        line2Pos < authorPos &&
        authorPos < reviewerPos &&
        reviewerPos < line3Pos,
    );

    // Large diff fixture: 120 non-mechanical files + 1,200-line file + forced gzip-base64
    const diffChunks: string[] = [];
    const groupFiles: Array<{ path: string; note?: string }> = [];
    for (let i = 0; i < 119; i += 1) {
      const path = `src/mod-${String(i).padStart(3, "0")}.ts`;
      diffChunks.push(
        `diff --git a/${path} b/${path}`,
        `--- a/${path}`,
        `+++ b/${path}`,
        "@@ -1 +1 @@",
        `-export const v${i} = 1;`,
        `+export const v${i} = 2;`,
      );
      groupFiles.push({ path, note: "Refactored constant" });
    }

    const bigLines: string[] = [
      "diff --git a/src/big.ts b/src/big.ts",
      "--- a/src/big.ts",
      "+++ b/src/big.ts",
      "@@ -1,1200 +1,1200 @@",
    ];
    for (let ln = 1; ln <= 1200; ln += 1) {
      if (ln === 950) {
        bigLines.push("-const targetToken = 'OLD_NEEDLE';");
        bigLines.push("+const targetToken = 'NEW_NEEDLE_950';");
      } else {
        bigLines.push(` const line_${ln} = ${ln};`);
      }
    }
    diffChunks.push(...bigLines);
    groupFiles.push({ path: "src/big.ts", note: "Large file refactor" });

    const bigPacket = buildDiffPacket({
      rawDiff: diffChunks.join("\n"),
      repoName: "intent-diff",
      baseRef: "main",
      baseCommit: "111",
      mergeBaseCommit: "111",
      headRef: "feat/large",
      headCommit: "222",
      includeWorkingTree: false,
    });
    const bigBrief: AuthorBriefDocument = {
      schemaVersion: "2.0",
      packetHash: bigPacket.packetHash,
      summary: { headline: "Large refactor", overview: "120 files updated." },
      intents: [
        {
          id: "I1",
          statement: "Update modules",
          authorSummary: "Updated 120 files.",
          evidence: [{ path: "src/big.ts", side: "new", line: 950 }],
        },
      ],
      groups: [
        {
          id: "G1",
          order: 1,
          title: "Bulk updates",
          summary: "All modules",
          files: groupFiles,
        },
      ],
      relations: [],
      decisions: [],
      noDecisionsReason: "Mechanical rename across 120 modules.",
      verification: { verified: ["npm test"], unverified: [] },
      annotations: [],
    };

    const bigHtml = renderHtmlReport(
      bigPacket,
      bigBrief,
      computeBriefHash(bigBrief),
      undefined,
      { bundleGzipThresholdBytes: 100 },
    );

    assert.ok(bigHtml.includes('data-encoding="gzip-base64"'));
    assert.ok(bigHtml.includes('data-large-diff="true"'));
    assert.ok(bigHtml.includes('data-brief-files-lazy="true"'));
    assert.ok(bigHtml.includes('data-lazy-mount="brief-groups"'));
    assert.ok(bigHtml.includes('data-lazy-mount="sidebar-groups"'));
    assert.ok(bigHtml.includes(">Expand All</button>"));
    assert.equal(bigHtml.includes('<tr id="line-'), false);

    // Roundtrip gzip-base64 extraction on CLI/domain side
    const extracted = extractBundleFromHtml(bigHtml);
    assert.equal(extracted.packet.files.length, 120);

    // Client script async decompression + pagination + lazy mounts + code search + chunk expansion
    const bigDom = await runClientScriptOnHtml(bigHtml);

    // Brief initially renders first 100 files and pagination button
    const briefRows = bigDom.querySelectorAll(
      '[data-files-view-panel="path"] .changed-file-row',
    );
    assert.equal(briefRows.length, 100);
    const loadMoreBtns = bigDom.querySelectorAll(
      '[data-brief-more="path"] button',
    );
    assert.equal(loadMoreBtns.length, 2);
    loadMoreBtns[1]?.click(); // Show all (120)
    assert.equal(
      bigDom.querySelectorAll(
        '[data-files-view-panel="path"] .changed-file-row',
      ).length,
      120,
    );

    // Lazy Groups mount in Brief and Sidebar
    bigDom.querySelector('[data-files-view="groups"]')?.click();
    assert.equal(
      bigDom
        .querySelector('[data-files-view-panel="groups"]')
        ?.hasAttribute("data-lazy-mount"),
      false,
    );
    assert.equal(
      bigDom.querySelectorAll(
        '[data-files-view-panel="groups"] .changed-file-row',
      ).length,
      120,
    );

    bigDom.querySelector('[data-sidebar-view="groups"]')?.click();
    assert.equal(
      bigDom
        .querySelector('[data-sidebar-panel="groups"]')
        ?.hasAttribute("data-lazy-mount"),
      false,
    );
    assert.equal(
      bigDom.querySelectorAll('[data-sidebar-panel="groups"] .tree-file-btn')
        .length,
      120,
    );

    // Code Search finds NEW_NEEDLE_950 even while src/big.ts is collapsed, then jumps and expands chunk
    const searchInput = bigDom.getElementById("code-search-input");
    assert.ok(searchInput);
    searchInput.value = "NEW_NEEDLE_950";
    searchInput.dispatchEvent({ type: "keydown", key: "Enter" });

    assert.equal(
      bigDom.getElementById("code-search-status")?.textContent,
      "1 / 1",
    );
    const bigFileEl = bigDom.querySelector(
      'details.file-block[data-file-section="src/big.ts"]',
    );
    assert.ok(bigFileEl);
    assert.equal(bigFileEl.open, true);
    assert.ok(
      bigFileEl.querySelector('tr.diff-row[data-new-line="950"]') !== null,
    );
    // Progressive chunking leaves a gap row between initial 500 lines and line 950 context
    const gapBtns = bigFileEl.querySelectorAll(".diff-gap-btn");
    assert.equal(gapBtns.length, 2);
    gapBtns[0]?.click();
    assert.ok(
      bigFileEl.querySelector('tr.diff-row[data-new-line="700"]') !== null,
    );
  });

  it("scales cleanly to 546 files and ~190,000 diff lines with compact gzip HTML and roundtrip fidelity", () => {
    const rawParts: string[] = [];
    const groupFiles: Array<{ path: string; note?: string }> = [];
    const totalFiles = 546;
    const linesPerFile = 348; // 546 * 348 = 190,008 diff lines

    for (let f = 0; f < totalFiles; f += 1) {
      const path = `packages/pkg-${String(f % 12).padStart(2, "0")}/src/module-${String(f).padStart(3, "0")}.ts`;
      rawParts.push(
        `diff --git a/${path} b/${path}`,
        `--- a/${path}`,
        `+++ b/${path}`,
        `@@ -1,${linesPerFile} +1,${linesPerFile} @@`,
      );
      for (let l = 1; l <= linesPerFile; l += 1) {
        if (l % 10 === 0) {
          rawParts.push(`-export const item_${f}_${l} = ${l};`);
          rawParts.push(`+export const item_${f}_${l} = ${l + 1};`);
        } else {
          rawParts.push(` const keep_${f}_${l} = ${l};`);
        }
      }
      groupFiles.push({ path });
    }

    const packet = buildDiffPacket({
      rawDiff: rawParts.join("\n"),
      repoName: "scale-repo",
      baseRef: "main",
      baseCommit: "aaa",
      mergeBaseCommit: "aaa",
      headRef: "feat/546-files",
      headCommit: "bbb",
      includeWorkingTree: false,
    });

    const groups = [];
    const chunkSize = 46;
    for (let i = 0; i < groupFiles.length; i += chunkSize) {
      const idx = Math.floor(i / chunkSize) + 1;
      groups.push({
        id: `G${idx}`,
        order: idx,
        title: `Package Group ${idx}`,
        summary: `Batch ${idx}`,
        files: groupFiles.slice(i, i + chunkSize),
      });
    }

    const brief: AuthorBriefDocument = {
      schemaVersion: "2.0",
      packetHash: packet.packetHash,
      summary: {
        headline: "546-file refactor",
        overview: "Large refactor benchmark.",
      },
      intents: [
        {
          id: "I1",
          statement: "Refactor modules across 12 packages",
          authorSummary: "Updated 546 modules.",
          evidence: [{ path: groupFiles[0]?.path ?? "a" }],
        },
      ],
      groups,
      relations: [],
      decisions: [],
      noDecisionsReason: "Automated benchmark across 546 refactored files.",
      verification: { verified: ["npm test"], unverified: [] },
      annotations: [
        {
          id: "A1",
          path: groupFiles[0]?.path ?? "a",
          side: "new",
          line: 10,
          kind: "why",
          body: "Anchor check on large scale.",
        },
      ],
    };

    const html = renderHtmlReport(packet, brief, computeBriefHash(brief));
    const byteSize = Buffer.byteLength(html, "utf8");

    assert.ok(html.includes('data-encoding="gzip-base64"'));
    assert.equal(html.includes('<tr id="line-'), false);
    assert.ok(
      byteSize < 10 * 1024 * 1024,
      `Expected HTML < 10 MiB, got ${byteSize} bytes`,
    );

    const unpacked = extractBundleFromHtml(html);
    assert.equal(unpacked.packet.files.length, 546);
  });
});

interface MockEvent {
  type: string;
  target?: MockElement;
  key?: string;
  shiftKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  clientX?: number;
  clientY?: number;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

class MockClassList {
  private readonly set = new Set<string>();
  constructor(private readonly owner: MockElement) {}

  syncFromAttr(val: string | null): void {
    this.set.clear();
    if (!val) return;
    for (const part of val.trim().split(/\s+/)) {
      if (part) this.set.add(part);
    }
  }

  private pushToAttr(): void {
    this.owner.attrs.set("class", [...this.set].join(" "));
  }

  add(...tokens: string[]): void {
    for (const t of tokens) if (t) this.set.add(t);
    this.pushToAttr();
  }
  remove(...tokens: string[]): void {
    for (const t of tokens) this.set.delete(t);
    this.pushToAttr();
  }
  toggle(token: string, force?: boolean): boolean {
    const next = force !== undefined ? force : !this.set.has(token);
    if (next) this.set.add(token);
    else this.set.delete(token);
    this.pushToAttr();
    return next;
  }
  contains(token: string): boolean {
    return this.set.has(token);
  }
}

class MockTextNode {
  parentElement: MockElement | null = null;
  constructor(public textContent: string) {}
  serialize(): string {
    return this.textContent;
  }
}

class MockElement {
  readonly attrs = new Map<string, string>();
  readonly children: Array<MockElement | MockTextNode> = [];
  readonly classList = new MockClassList(this);
  readonly style: Record<string, string> = {};
  parentElement: MockElement | null = null;
  value = "";
  checked = false;
  disabled = false;
  colSpan = 1;
  rows = 1;
  placeholder = "";
  type = "";
  title = "";
  private _open = false;
  private readonly listeners = new Map<
    string,
    Array<{ fn: (e: MockEvent) => void; capture: boolean }>
  >();

  constructor(readonly tagName: string) {}

  get id(): string {
    return this.attrs.get("id") ?? "";
  }
  set id(v: string) {
    this.attrs.set("id", v);
  }
  get className(): string {
    return this.attrs.get("class") ?? "";
  }
  set className(v: string) {
    this.attrs.set("class", v);
    this.classList.syncFromAttr(v);
  }
  get open(): boolean {
    return this._open;
  }
  set open(v: boolean) {
    const changed = this._open !== Boolean(v);
    this._open = Boolean(v);
    if (this._open) this.attrs.set("open", "");
    else this.attrs.delete("open");
    if (changed && this.tagName === "details") {
      this.dispatchEvent({ type: "toggle" });
    }
  }
  get textContent(): string {
    return this.children.map((c) => c.textContent).join("");
  }
  set textContent(v: string) {
    this.children.length = 0;
    if (v !== "") {
      this.appendChild(new MockTextNode(String(v)));
    }
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, val: string): void {
    this.attrs.set(name, String(val));
    if (name === "class") this.classList.syncFromAttr(String(val));
    if (name === "open") this._open = true;
    if (name === "value") this.value = String(val);
    if (name === "disabled") this.disabled = true;
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
    if (name === "class") this.classList.syncFromAttr(null);
    if (name === "open") this._open = false;
    if (name === "disabled") this.disabled = false;
  }
  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }

  appendChild<T extends MockElement | MockTextNode>(node: T): T {
    if (node instanceof MockElement && node.tagName === "#fragment") {
      for (const child of [...node.children]) {
        this.appendChild(child);
      }
      node.children.length = 0;
      return node;
    }
    node.parentElement = this;
    this.children.push(node);
    return node;
  }
  append(...nodes: Array<MockElement | MockTextNode>): void {
    for (const n of nodes) this.appendChild(n);
  }
  replaceChildren(...nodes: Array<MockElement | MockTextNode>): void {
    this.children.length = 0;
    this.append(...nodes);
  }
  after(...nodes: Array<MockElement | MockTextNode>): void {
    if (!this.parentElement) return;
    const siblings = this.parentElement.children;
    const idx = siblings.indexOf(this);
    if (idx === -1) return;
    const expanded: Array<MockElement | MockTextNode> = [];
    for (const n of nodes) {
      if (n instanceof MockElement && n.tagName === "#fragment") {
        expanded.push(...n.children);
        n.children.length = 0;
      } else {
        expanded.push(n);
      }
    }
    for (const n of expanded) n.parentElement = this.parentElement;
    siblings.splice(idx + 1, 0, ...expanded);
  }
  remove(): void {
    if (!this.parentElement) return;
    const idx = this.parentElement.children.indexOf(this);
    if (idx !== -1) this.parentElement.children.splice(idx, 1);
    this.parentElement = null;
  }

  addEventListener(
    type: string,
    fn: (e: MockEvent) => void,
    capture = false,
  ): void {
    const list = this.listeners.get(type) ?? [];
    list.push({ fn, capture: Boolean(capture) });
    this.listeners.set(type, list);
  }

  dispatchEvent(
    event: MockEvent,
    docListeners?: Map<string, Array<(e: MockEvent) => void>>,
  ): void {
    const fullEvent: MockEvent = {
      ...event,
      target: event.target ?? this,
      preventDefault: event.preventDefault ?? (() => {}),
      stopPropagation: event.stopPropagation ?? (() => {}),
    };
    const path: MockElement[] = [];
    let cur: MockElement | null = this;
    while (cur) {
      path.unshift(cur);
      cur = cur.parentElement;
    }
    for (const node of path) {
      for (const item of node.listeners.get(fullEvent.type) ?? []) {
        if (item.capture) item.fn(fullEvent);
      }
    }
    if (fullEvent.type !== "toggle") {
      for (let i = path.length - 1; i >= 0; i -= 1) {
        for (const item of path[i]?.listeners.get(fullEvent.type) ?? []) {
          if (!item.capture) item.fn(fullEvent);
        }
      }
      for (const fn of docListeners?.get(fullEvent.type) ?? []) {
        fn(fullEvent);
      }
    }
  }

  click(): void {
    if (this.tagName === "input" && this.attrs.get("type") === "checkbox") {
      this.checked = !this.checked;
      this.dispatchEvent({ type: "change" });
      return;
    }
    this.dispatchEvent({ type: "click" });
  }
  focus(): void {}
  select(): void {}
  showModal(): void {}
  close(): void {}
  scrollIntoView(): void {}
  getBoundingClientRect(): {
    top: number;
    bottom: number;
    left: number;
    width: number;
    height: number;
  } {
    return { top: 0, bottom: 100, left: 0, width: 800, height: 100 };
  }

  closest(selector: string): MockElement | null {
    let cur: MockElement | null = this;
    while (cur) {
      if (matchesSimpleSelector(cur, selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelector(selector: string): MockElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): MockElement[] {
    const results: MockElement[] = [];
    const walk = (node: MockElement): void => {
      for (const child of node.children) {
        if (child instanceof MockElement) {
          if (matchesSelector(child, selector, this)) {
            results.push(child);
          }
          walk(child);
        }
      }
    };
    walk(this);
    return results;
  }

  serialize(): string {
    const attrsStr = [...this.attrs.entries()]
      .map(([k, v]) => (v === "" ? k : `${k}="${v}"`))
      .join(" ");
    const open = attrsStr
      ? `<${this.tagName} ${attrsStr}>`
      : `<${this.tagName}>`;
    const inner = this.children.map((c) => c.serialize()).join("");
    return `${open}${inner}</${this.tagName}>`;
  }
}

function matchesSimpleSelector(el: MockElement, simple: string): boolean {
  let rest = simple.trim();
  if (!rest) return false;

  const tagMatch = /^[a-zA-Z0-9-]+/.exec(rest);
  if (tagMatch) {
    if (el.tagName !== tagMatch[0].toLowerCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }

  while (rest.length > 0) {
    if (rest.startsWith("#")) {
      const m = /^#([a-zA-Z0-9_-]+)/.exec(rest);
      if (!m || el.id !== m[1]) return false;
      rest = rest.slice(m[0].length);
    } else if (rest.startsWith(".")) {
      const m = /^\.([a-zA-Z0-9_-]+)/.exec(rest);
      if (!m || !el.classList.contains(m[1] ?? "")) return false;
      rest = rest.slice(m[0].length);
    } else if (rest.startsWith("[")) {
      const m = /^\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/.exec(rest);
      if (!m) return false;
      const attrName = m[1] ?? "";
      const expected = m[2];
      if (!el.hasAttribute(attrName)) return false;
      if (expected !== undefined && el.getAttribute(attrName) !== expected) {
        return false;
      }
      rest = rest.slice(m[0].length);
    } else {
      return false;
    }
  }
  return true;
}

function matchesSelector(
  el: MockElement,
  selector: string,
  rootScope: MockElement,
): boolean {
  const parts = selector
    .trim()
    .replaceAll(/\s*>\s*/g, " > ")
    .split(/\s+/);
  const last = parts.pop();
  if (!last || !matchesSimpleSelector(el, last)) return false;
  let cur: MockElement | null = el;
  while (parts.length > 0) {
    const token = parts.pop();
    if (token === ">") {
      const parentPart = parts.pop();
      cur = cur?.parentElement ?? null;
      if (!cur || !parentPart || !matchesSimpleSelector(cur, parentPart)) {
        return false;
      }
    } else if (token) {
      let ancestor: MockElement | null = cur?.parentElement ?? null;
      let matched = false;
      while (ancestor && ancestor !== rootScope.parentElement) {
        if (matchesSimpleSelector(ancestor, token)) {
          matched = true;
          cur = ancestor;
          break;
        }
        ancestor = ancestor.parentElement;
      }
      if (!matched) return false;
    }
  }
  return true;
}

function decodeHtmlEntities(s: string): string {
  return s
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

function parseHtmlToMockDom(html: string): {
  root: MockElement;
  byId: Map<string, MockElement>;
} {
  const voidTags = new Set(["meta", "input", "br", "hr", "img", "link"]);
  const root = new MockElement("document");
  const stack: MockElement[] = [root];
  const byId = new Map<string, MockElement>();

  let pos = 0;
  while (pos < html.length) {
    const lt = html.indexOf("<", pos);
    if (lt === -1) {
      const text = html.slice(pos);
      if (text)
        stack[stack.length - 1]?.appendChild(
          new MockTextNode(decodeHtmlEntities(text)),
        );
      break;
    }
    if (lt > pos) {
      const text = html.slice(pos, lt);
      if (text)
        stack[stack.length - 1]?.appendChild(
          new MockTextNode(decodeHtmlEntities(text)),
        );
    }
    if (html.startsWith("<!", lt)) {
      const gt = html.indexOf(">", lt);
      pos = gt === -1 ? html.length : gt + 1;
      continue;
    }
    if (html.startsWith("</", lt)) {
      const gt = html.indexOf(">", lt);
      const tag = html
        .slice(lt + 2, gt)
        .trim()
        .toLowerCase();
      while (stack.length > 1) {
        const popped = stack.pop();
        if (popped?.tagName === tag) break;
      }
      pos = gt === -1 ? html.length : gt + 1;
      continue;
    }

    const gt = html.indexOf(">", lt);
    if (gt === -1) break;
    const rawTag = html.slice(lt + 1, gt);
    const selfClosing = rawTag.endsWith("/");
    const tagBody = selfClosing ? rawTag.slice(0, -1).trim() : rawTag.trim();
    const spaceIdx = tagBody.search(/\s/);
    const tagName = (
      spaceIdx === -1 ? tagBody : tagBody.slice(0, spaceIdx)
    ).toLowerCase();
    const attrsRaw = spaceIdx === -1 ? "" : tagBody.slice(spaceIdx + 1);

    const el = new MockElement(tagName);
    for (const m of attrsRaw.matchAll(/([a-zA-Z0-9_:-]+)(?:="([^"]*)")?/g)) {
      const k = m[1];
      if (k)
        el.setAttribute(k, m[2] !== undefined ? decodeHtmlEntities(m[2]) : "");
    }
    if (el.id) byId.set(el.id, el);
    stack[stack.length - 1]?.appendChild(el);

    pos = gt + 1;
    if (tagName === "script" || tagName === "style") {
      const closeTag = `</${tagName}>`;
      const endIdx = html.indexOf(closeTag, pos);
      if (endIdx !== -1) {
        el.textContent = html.slice(pos, endIdx);
        pos = endIdx + closeTag.length;
      }
      continue;
    }
    if (!selfClosing && !voidTags.has(tagName)) {
      stack.push(el);
    }
  }

  return { root, byId };
}

async function runClientScriptOnHtml(
  html: string,
  clipboard?: { writeText(text: string): Promise<void> },
  storage = new Map<string, string>(),
) {
  const { root, byId } = parseHtmlToMockDom(html);
  const docListeners = new Map<string, Array<(e: MockEvent) => void>>();

  const origDispatch = MockElement.prototype.dispatchEvent;
  const wrappedDispatch = function (this: MockElement, event: MockEvent) {
    origDispatch.call(this, event, docListeners);
  };

  const patchDispatch = (node: MockElement): void => {
    node.dispatchEvent = wrappedDispatch;
    for (const ch of node.children) {
      if (ch instanceof MockElement) patchDispatch(ch);
    }
  };
  patchDispatch(root);

  const documentObj = {
    body: root.querySelector("body") ?? root,
    activeElement: null,
    getElementById: (id: string) =>
      byId.get(id) ?? root.querySelector(`#${id}`),
    querySelector: (sel: string) => root.querySelector(sel),
    querySelectorAll: (sel: string) => root.querySelectorAll(sel),
    createElement: (tag: string) => {
      const created = new MockElement(tag.toLowerCase());
      created.dispatchEvent = wrappedDispatch;
      return created;
    },
    createDocumentFragment: () => new MockElement("#fragment"),
    createTextNode: (text: string) => new MockTextNode(text),
    addEventListener: (type: string, fn: (e: MockEvent) => void) => {
      const list = docListeners.get(type) ?? [];
      list.push(fn);
      docListeners.set(type, list);
    },
  };

  const sandbox = {
    document: documentObj,
    window: {
      innerHeight: 900,
      matchMedia: () => ({ matches: false }),
      addEventListener: () => {},
      location: { reload: () => {} },
    },
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, String(v)),
      removeItem: (k: string) => storage.delete(k),
    },
    CSS: { escape: (s: string) => s },
    Element: MockElement,
    HTMLDialogElement: { prototype: {} },
    navigator: { clipboard },
    atob,
    Blob,
    DecompressionStream,
    Response,
    Uint8Array,
    setTimeout,
    clearTimeout,
    Number,
    String,
    Boolean,
    Array,
    Map,
    Set,
    Object,
    Math,
    JSON,
  };

  const resultPromise = vm.runInNewContext(
    CLIENT_SCRIPT,
    sandbox,
  ) as Promise<void>;
  await resultPromise;
  return {
    getElementById: documentObj.getElementById,
    querySelector: documentObj.querySelector,
    querySelectorAll: documentObj.querySelectorAll,
  };
}

it("keeps AC-specific results, CSV pages, requests and decisions across a review without approving a new run", async () => {
  const { packet, brief, briefHash, xssPayload } = buildTestFixtures();
  const id = "app/AC-01",
    second = "app/AC-02";
  const criterion = {
    id,
    intent: "I1",
    title: "Download",
    intentTitle: "Export",
    source: "spec",
    given: "1000",
    when: "click",
    expected: "1000 rows",
    and: ["Only active records"],
  };
  const plan = parsePlan({
    schemaVersion: "1.0",
    packetHash: packet.packetHash,
    acceptance: { criteria: [], hash: hashDocument([]) },
    postHoc: [
      criterion,
      {
        ...criterion,
        id: second,
        title: "Pending",
        expected: "Disabled",
        and: [],
      },
    ],
    bindings: [id, second].map((criterion) => ({ criterion, intentId: "I1" })),
    scenarios: [
      {
        id: "pc",
        title: "Download",
        criteria: [id, second],
        environment: "PC",
        steps: ["click"],
        required: [
          { id: "data", kind: "csv", label: "Saved CSV", header: true },
          { id: "ui", kind: "log", label: "UI" },
        ],
        checks: [
          {
            kind: "count",
            expected: 1000,
            source: "spec",
            basis: "fixture",
            artifact: "data",
            criterion: id,
          },
        ],
      },
    ],
  });
  const scenario = plan.scenarios[0];
  assert.ok(scenario);
  const run = createRun(plan, scenario, { kind: "imported" });
  const stored = sealRun({
    ...run,
    artifacts: scenario.required.map((r) => {
      const bytes = Buffer.from(
        r.kind === "csv" ? "id\n1\n2\n3\n4\n5\n6\n" : xssPayload,
      );
      return {
        id: r.id,
        source: "test",
        size: bytes.length,
        recordedAt: run.recordedAt,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        data: bytes.toString("base64"),
        extension: r.kind === "csv" ? ("csv" as const) : ("txt" as const),
        analysis: analyze(r, bytes, scenario.checks),
      };
    }),
  });
  const verification: Verification = {
    plan,
    runs: [stored],
    attachmentIssues: [],
  };
  const render = (v: Verification) =>
    renderHtmlReport(packet, brief, briefHash, undefined, {
      verification: v,
      bundleGzipThresholdBytes: 10,
    });
  const html = render(verification);
  assert.ok(html.includes('data-encoding="gzip-base64"'));
  assert.deepEqual(extractBundleFromHtml(html).schemaVersion, "2.1");
  assert.ok(!html.includes(xssPayload));
  const storage = new Map<string, string>();
  const dom = await runClientScriptOnHtml(html, undefined, storage);
  assert.equal(dom.querySelectorAll(".tab-btn").length, 3);
  assert.ok(!dom.querySelector("#panel-brief .ac-proof"));
  const cases = dom.querySelectorAll(".ac-case");
  const a = cases[0],
    b = cases[1];
  assert.ok(a && b);
  assert.match(a.textContent, /1,000件 → 6件/);
  assert.doesNotMatch(
    b.querySelector(".ev-run")?.textContent ?? "",
    /Saved CSV · 6件/,
  );
  assert.match(a.textContent, /Only active records.*未照合/);
  dom
    .getElementById("tab-btn-brief")
    ?.dispatchEvent({ type: "keydown", key: "ArrowRight" });
  assert.equal(
    dom.getElementById("tab-btn-evidence")?.getAttribute("aria-selected"),
    "true",
  );
  const buttons = a.querySelectorAll(".ac-proof button");
  buttons.find((btn) => btn.textContent.includes("次へ"))?.click();
  assert.equal(a.querySelector("tbody td")?.textContent, "6");
  a.querySelector("[data-jump-path]")?.click();
  assert.equal(
    dom.getElementById("tab-btn-diff")?.getAttribute("aria-selected"),
    "true",
  );
  dom.querySelector(".ac-back button")?.click();
  assert.equal(a.querySelector("tbody td")?.textContent, "6");
  buttons.find((btn) => btn.textContent === "ログ")?.click();
  assert.equal(a.querySelector(".ac-proof pre")?.textContent, xssPayload);
  assert.ok(!a.querySelector(".ac-proof img"));
  a.querySelector('[data-ev-mark="agreed"]')?.click();
  a.querySelector("[data-ev-request]")?.click();
  const note = a.querySelector("textarea");
  assert.ok(note);
  note.value = "Check phone width";
  a.querySelector("[data-ev-save]")?.click();
  dom.getElementById("open-feedback-btn")?.click();
  const feedback = dom.getElementById("feedback-markdown")?.value ?? "";
  for (const text of [id, run.id, "src/app.ts", "Check phone width"])
    assert.ok(feedback.includes(text), text);
  const unavailable = await runClientScriptOnHtml(
    render({
      ...verification,
      attachmentIssues: [
        { runId: run.id, artifact: "data", status: "missing" },
      ],
    }),
    undefined,
    storage,
  );
  assert.equal(unavailable.querySelector(".ev-human")?.textContent, "未確認");
  assert.equal(
    unavailable.querySelector('[data-ev-mark="agreed"]')?.disabled,
    true,
  );
  assert.match(
    unavailable.querySelector(".ev-progress")?.textContent ?? "",
    /0 \/ 1/,
  );
  const baseline = { criteria: plan.postHoc, hash: hashDocument(plan.postHoc) };
  const changed = [{ ...criterion, expected: "Additional expectation" }];
  const nextScenario = { ...scenario, criteria: [id] };
  const revised = parsePlan({
    ...plan,
    acceptance: { criteria: changed, hash: hashDocument(changed), baseline },
    postHoc: [],
    bindings: plan.bindings.slice(0, 1),
    scenarios: [nextScenario],
  });
  const nextRun = createRun(revised, nextScenario, {
    kind: "unavailable",
    reason: "No runtime",
  });
  const changedHtml = render({
    ...verification,
    plan: revised,
    runs: [stored, nextRun],
  });
  assert.match(changedHtml, /削除・対象外 · app\/AC-02/);
  assert.match(changedHtml, /条件変更/);
  assert.match(changedHtml, /旧条件・旧版/);
  assert.match(changedHtml, /1,000件 → 6件/);
  const changedView = await runClientScriptOnHtml(
    changedHtml,
    undefined,
    storage,
  );
  assert.equal(changedView.querySelectorAll(".ac-case").length, 1);
  assert.equal(changedView.querySelector(".ac-case select")?.value, nextRun.id);
  assert.match(
    changedView.querySelector(".ev-progress")?.textContent ?? "",
    /0 \/ 1/,
  );
  const again = createRun(plan, scenario, {
    kind: "not-run",
    reason: "Browser unavailable",
  });
  const reloaded = await runClientScriptOnHtml(
    render({ ...verification, runs: [stored, again] }),
    undefined,
    storage,
  );
  const entries = reloaded
    .querySelectorAll(".ac-case")[0]
    ?.querySelectorAll(".ev-run");
  assert.equal(
    entries?.[0]?.querySelector(".ev-human")?.textContent,
    "確認済み",
  );
  assert.equal(entries?.[1]?.querySelector(".ev-human")?.textContent, "未確認");
  assert.equal(
    entries?.[1]?.querySelector('[data-ev-mark="agreed"]')?.disabled,
    true,
  );
});
