import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { extractBundleFromHtml } from "../src/domain/bundle-schema.js";
import { buildDiffPacket } from "../src/domain/diff-parser.js";
import { generateBriefWorksheet } from "../src/domain/worksheet.js";

const cli = fileURLToPath(new URL("../src/cli/main.js", import.meta.url));

it("preserves actual CSV evidence through review and rejects stale reviews before writing", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "intent-diff-evidence-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function run(args: string[], expected = 0) {
    const p = spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      encoding: "utf8",
      timeout: 15000,
    });
    assert.equal(p.status, expected, p.stderr || p.stdout);
    return p.stdout;
  }
  const save = (name: string, value: unknown) =>
    writeFileSync(join(dir, name), JSON.stringify(value));
  const read = (name: string) => readFileSync(join(dir, name), "utf8");
  const packet = buildDiffPacket({
    rawDiff:
      "diff --git a/export.ts b/export.ts\n--- a/export.ts\n+++ b/export.ts\n@@ -1 +1 @@\n-old\n+new",
    repoName: "example",
    baseRef: "main",
    baseCommit: "abcd",
    headRef: "work",
    headCommit: "ef01",
    mergeBaseCommit: "abcd",
    includeWorkingTree: false,
  });
  const brief = generateBriefWorksheet(packet).skeleton;
  save("packet.json", packet);
  save("brief.json", brief);
  const standard = ["--packet", "packet.json", "--brief", "brief.json"];
  run(["build", ...standard, "--out", "legacy.html"]);
  assert.equal(extractBundleFromHtml(read("legacy.html")).schemaVersion, "2.0");
  const criterion = "export/AC-01";
  const plan = {
    schemaVersion: "1.0",
    packetHash: packet.packetHash,
    acceptance: {
      criteria: [],
      hash: createHash("sha256").update("[]").digest("hex"),
    },
    postHoc: [
      {
        id: criterion,
        intent: "I1",
        intentTitle: "Export",
        title: "All results",
        source: "user-stated",
        given: "1000 matches",
        when: "export",
        expected: "1000 rows",
        and: ["Only active IDs"],
      },
    ],
    bindings: [
      {
        criterion,
        intentId: "I1",
        anchors: [{ path: "export.ts", side: "new", line: 1 }],
      },
    ],
    scenarios: [
      {
        id: "pc",
        title: "Download",
        environment: "PC",
        criteria: [criterion],
        steps: ["Export all"],
        required: [
          { id: "users", label: "Download", kind: "csv", header: true },
        ],
        checks: [
          {
            criterion,
            artifact: "users",
            kind: "count",
            expected: 1000,
            basis: "Given",
            source: "user-stated",
          },
        ],
      },
    ],
  };
  save("plan.json", plan);
  const verification = ["--plan", "plan.json", "--verification", "runs.json"];
  const ingest = [
    "import",
    ...verification,
    "--scenario",
    "pc",
    "--root",
    ".",
    "--file",
    "users=users.csv",
    "--source",
    "Local export",
  ];
  const build = ["build", ...standard, ...verification, "--out", "report.html"];
  const csv = (n: number) =>
    writeFileSync(
      join(dir, "users.csv"),
      `id\n${Array.from({ length: n }, (_, i) => i + 1).join("\n")}`,
    );
  csv(50);
  run(ingest);
  run(["validate-brief", ...standard, ...verification]);
  run(build);
  const unpack = () => JSON.parse(run(["unpack", "--html", "report.html"]));
  const firstHtml = read("report.html");
  assert.match(
    firstHtml,
    /id="tab-btn-brief"[\s\S]*id="tab-btn-evidence"[\s\S]*id="tab-btn-diff"/,
  );
  assert.match(firstHtml, /1,000件 → 50件/);
  assert.match(firstHtml, /data-ev-open="export\/AC-01"/);
  assert.equal(firstHtml.includes('id="sec-verification"'), false);
  const ctx = unpack();
  assert.equal(ctx.schemaVersion, "2.1");
  assert.equal(ctx.worksheet.executionScope[0].criteria[0].outcome, "mismatch");
  assert.equal(ctx.verification.runs[0].artifacts[0].analysis.rows, 50);
  assert.match(ctx.verificationHash, /^[0-9a-f]{64}$/);
  assert.equal(ctx.worksheet.skeleton.verificationHash, ctx.verificationHash);
  const light = JSON.parse(
    run(["unpack", "--html", "report.html", "--assets", "review-files"]),
  );
  assert.equal(light.verificationHash, ctx.verificationHash);
  const copy = light.verification.runs[0].artifacts[0];
  assert.equal(copy.data, undefined);
  assert.equal(read(`review-files/${copy.path}`), read("users.csv"));
  const review = ctx.worksheet.skeleton;
  save("review.json", review);
  const args = ["--html", "report.html", "--review", "review.json"];
  run(["validate-review", ...args]);
  run(["merge-review", ...args]);
  const reviewed = read("report.html");
  assert.equal(extractBundleFromHtml(reviewed).review?.verdict, "ready");
  assert.deepEqual(unpack(), ctx);
  csv(1000);
  run(ingest);
  run(build);
  const updated = read("report.html");
  assert.notEqual(updated, reviewed);
  const after = unpack();
  assert.equal(after.verification.runs.length, 2);
  assert.equal(after.worksheet.executionScope[0].latestForScenario, false);
  assert.equal(
    after.worksheet.executionScope[1].criteria[0].outcome,
    "partial",
  );
  assert.equal(after.verification.runs[1].artifacts[0].analysis.rows, 1000);
  assert.notEqual(after.verificationHash, ctx.verificationHash);
  assert.equal("review" in after, false);
  assert.equal("previousReviews" in after, false);
  assert.equal(extractBundleFromHtml(updated).review, undefined);
  run(["merge-review", ...args], 1);
  assert.equal(read("report.html"), updated);
  run(["build", ...standard, "--out", "report.html"], 1);
  assert.equal(read("report.html"), updated);

  const originalRuns = read("runs.json");
  const malformed = JSON.parse(originalRuns);
  malformed.runs[0].artifacts[0].analysis.rows = 999;
  save("runs.json", malformed);
  run(build, 1);
  assert.equal(read("report.html"), updated);
  writeFileSync(join(dir, "runs.json"), originalRuns);
  save("packet.json", { ...packet, headCommit: "other" });
  run(build, 1);
  save("packet.json", packet);
  assert.equal(read("report.html"), updated);

  const input = join(dir, "users.csv");
  symlinkSync(input, join(dir, "linked.csv"));
  for (const path of ["linked.csv", "../users.csv", input]) {
    run(
      ingest.map((x) => (x === "users=users.csv" ? `users=${path}` : x)),
      1,
    );
  }
  writeFileSync(input, `id\nBearer ${"x".repeat(40)}`);
  run(ingest, 1);
  assert.equal(read("runs.json"), originalRuns);

  const large = `id\n${"12345678\n".repeat(61000)}`;
  writeFileSync(input, large);
  run(ingest);
  run(build);
  const withAssets = unpack();
  const last = withAssets.verification.runs.at(-1);
  assert.equal(last.artifacts[0].data, undefined);
  assert.equal(last.artifacts[0].analysis.rows, 61000);
  save("review.json", withAssets.worksheet.skeleton);
  const rel = `intent-diff-assets/${last.id}/${last.artifacts[0].sha256}.csv`;
  run(["merge-review", ...args, "--out", "copy/new.html"]);
  assert.equal(read(`copy/${rel}`), large);
  const html = read("report.html");
  renameSync(join(dir, rel), join(dir, "saved.csv"));
  const missing = unpack();
  assert.equal(missing.verification.attachmentIssues[0].status, "missing");
  assert.notEqual(missing.verificationHash, withAssets.verificationHash);
  writeFileSync(join(dir, rel), "id\n0");
  assert.equal(unpack().verification.attachmentIssues[0].status, "mismatch");
  run(["merge-review", ...args], 1);
  assert.equal(read("report.html"), html);
  assert.equal(read(rel), "id\n0");
  assert.equal(read(`copy/${rel}`), large);
  writeFileSync(join(dir, rel), large);
  run(["merge-review", ...args]);
  assert.equal(read(rel), large);

  const unknown = read("report.html").replace(
    /(<script id="intent-diff-bundle")[^>]*>[\s\S]*?<\/script>/,
    '$1>{"schemaVersion":"99"}</script>',
  );
  writeFileSync(join(dir, "report.html"), unknown);
  run(build, 1);
  assert.equal(read("report.html"), unknown);
});
