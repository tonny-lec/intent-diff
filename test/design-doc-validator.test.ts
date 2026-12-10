import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { computeCanonicalSha256 } from "../src/design-doc/markdown-parser.js";
import {
  validateDesignDoc,
  validateDesignDocReview,
} from "../src/design-doc/validator.js";

function makeValidLightDocEn(extraBody = ""): string {
  return [
    "---",
    'title: "Add Webhook Idempotency Guard"',
    "mode: light",
    "status: draft",
    "updated: 2026-12-10",
    "grounded_paths:",
    "  - src/webhook.ts",
    "---",
    "",
    "## Goal & Context",
    "Prevent duplicate billing charges when webhook deliveries retry within 24 hours (~50 req/s peak).",
    "",
    "## Non-Goals",
    "- Multi-region active-active deduplication is out of scope for this milestone.",
    "",
    "## Proposed Design",
    "- Store an idempotency key in Postgres inside the same transaction as billing state updates.",
    "- Existing handler [webhook.ts](src/webhook.ts) delegates to `src/idempotency.ts` (new).",
    "",
    "## Alternatives Considered",
    "### Alternative A: Redis TTL Deduplication",
    "- **Why considered**: Very low read/write latency and auto-expiry.",
    "- **Trade-off / Why rejected**: Redis eviction or failover loses keys independently of Postgres commit state.",
    "- **Revisit trigger**: Revisit if Postgres write lock contention exceeds 500 TPS.",
    "",
    "## Concerns & Risks",
    "### Residual Risks",
    "- Table growth over 90 days; mitigated by a weekly retention purge job.",
    "",
    "### Help Wanted",
    "- Unsure whether upstream sender reuses key IDs across distinct event types — asking @billing-team.",
    "",
    "## Undecided / TBD",
    "| Item | Why Not Now | When | Owner |",
    "| :--- | :--- | :--- | :--- |",
    "| Purge batch size | Depends on staging row distribution | Before Stage 2 rollout | @billing-eng |",
    "",
    "## Verification & Acceptance",
    "- Replay identical webhook payload twice and assert a single billing record is persisted.",
    extraBody,
  ].join("\n");
}

function makeValidStandardDocJa(): string {
  return [
    "---",
    'title: "注文イベント監査ログ分離"',
    "mode: standard",
    "status: in-review",
    "updated: 2026-12-10",
    "grounded_paths:",
    "  - src/orders.ts",
    "---",
    "",
    "## 背景と目的",
    "今後3年間でテナント数10倍（1億レコード規模）を見据え、注文状態遷移の監査履歴を安全に保持する。",
    "",
    "## 非ゴール",
    "- 過去注文データの全件リアルタイム検索基盤の構築はスコープ外とする。",
    "",
    "## 現状と背景",
    "- 現行は `src/orders.ts` が単一テーブルへ上書き更新している。新規ワーカー `src/audit-writer.ts`（新規）を追加予定。",
    "",
    "## 設計方針",
    "- 注文更新トランザクション内で append-only のイベント行を書き込む。境界と冪等性キーを明確化する。",
    "",
    "## 検討した代替案",
    "### 代替案A: 既存テーブルの履歴JSONカラム追記",
    "- **検討理由**: スキーマ変更が小さく初期実装が速い。",
    "- **不採用理由 / トレードオフ**: 行サイズ肥大化によりインデックス性能が劣化する。",
    "- **再検討条件**: 1注文あたりの更新回数が平均3回未満に固定される場合。",
    "",
    "### 代替案B: CDC（Debezium）による非同期イベント抽出",
    "- **検討理由**: アプリケーションコードへの侵襲が小さい。",
    "- **不採用理由 / トレードオフ**: インフラ運用負荷が高く、DBスキーマ変更時の壊れやすさが増す。",
    "- **再検討条件**: マイクロサービスが5つ以上に分割された段階。",
    "",
    "## 懸念点とリスク",
    "### 残存リスク",
    "- トランザクション長がわずかに伸びるため接続プール枯渇を監視する。",
    "",
    "### 助けてほしい点",
    "- 監査イベントの保持期間を法務要件上3年にすべきか5年にすべきか確認したい。",
    "",
    "## 未決定事項",
    "| 項目 | 今決めない理由 | いつ決めるか | 誰が決めるか |",
    "| :--- | :--- | :--- | :--- |",
    "| アーカイブ先バケット | 保持期間確定後にS3ライフサイクルを決めるため | 本番リリース2週間前 | @infra-lead |",
    "",
    "## スケール・移行・運用",
    "- 月次パーティショニングを適用し、Expand & Contract で無停止ロールバック可能にする。",
    "",
    "## エージェント作業境界",
    "- `orders` の状態更新と監査イベント書き込みを別トランザクションに分離してはならない。",
    "",
    "## 完了条件と検証",
    "- 重複イベント投入時に冪等性制約で二重記録されないことを統合テストで検証する。",
  ].join("\n");
}

describe("design-doc validator", () => {
  it("validates bilingual light and standard Design Docs against a real repo directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "dd-val-ok-"));
    try {
      mkdirSync(join(dir, "src"), { recursive: true });
      writeFileSync(
        join(dir, "src/webhook.ts"),
        "export const ok = 1;\n",
        "utf8",
      );
      writeFileSync(
        join(dir, "src/orders.ts"),
        "export const ok = 1;\n",
        "utf8",
      );

      const enRes = validateDesignDoc(makeValidLightDocEn(), { cwd: dir });
      assert.equal(enRes.valid, true, JSON.stringify(enRes.errors));
      assert.equal(enRes.mode, "light");
      assert.equal(enRes.errors.length, 0);
      assert.equal(enRes.warnings.length, 0);
      assert.deepEqual(enRes.checkedPaths, ["src/webhook.ts"]);

      const jaRes = validateDesignDoc(makeValidStandardDocJa(), { cwd: dir });
      assert.equal(jaRes.valid, true, JSON.stringify(jaRes.errors));
      assert.equal(jaRes.mode, "standard");
      assert.equal(jaRes.errors.length, 0);
      assert.equal(jaRes.warnings.length, 0);
      assert.deepEqual(jaRes.checkedPaths, ["src/orders.ts"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects missing frontmatter, insufficient alternatives, missing tradeoffs, and incomplete TBD rows", () => {
    const broken = [
      "---",
      'title: "Broken Doc"',
      "mode: standard",
      "status: draft",
      "updated: 2026-12-10",
      "---",
      "",
      "## Goal & Context",
      "Short goal.",
      "",
      "## Non-Goals",
      "None.",
      "",
      "## Current State",
      "Uses existing code.",
      "",
      "## Proposed Design",
      "New design.",
      "",
      "## Alternatives Considered",
      "### Only One Alternative",
      "Looks ok.",
      "",
      "## Concerns & Risks",
      "Some risk.",
      "",
      "## Undecided / TBD",
      "| Item | Why Not Now | When | Owner |",
      "| :--- | :--- | :--- | :--- |",
      "| Cache TTL | TBD | | @dev |",
      "",
      "## Scale, Migration & Operations",
      "Run migration.",
      "",
      "## Agent Working Boundaries",
      "Keep invariants.",
      "",
      "## Verification & Acceptance",
      "Run tests.",
    ].join("\n");

    const res = validateDesignDoc(broken);
    assert.equal(res.valid, false);
    const codes = new Set(res.errors.map((e) => e.code));
    assert.ok(codes.has("INSUFFICIENT_ALTERNATIVES"));
    assert.ok(codes.has("MISSING_ALTERNATIVE_TRADEOFFS"));
    assert.ok(codes.has("INCOMPLETE_TBD_ROW"));

    const warnCodes = new Set(res.warnings.map((w) => w.code));
    assert.ok(warnCodes.has("MISSING_REVISIT_TRIGGER"));
    assert.ok(warnCodes.has("CONCERNS_MISSING_HELP_WANTED"));
  });

  it("enforces line budgets and detects large code dumps / recipe steps", () => {
    const bigBlock = [
      "```ts",
      ...Array.from({ length: 40 }, (_, i) => `const line${i} = ${i};`),
      "```",
      "",
      ...Array.from({ length: 280 }, (_, i) => `Detail line ${i}`),
    ].join("\n");

    const res = validateDesignDoc(makeValidLightDocEn(bigBlock));
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.code === "DESIGN_DOC_BLOATED"));
    assert.ok(res.warnings.some((w) => w.code === "IMPLEMENTATION_STEPS_LEAK"));
  });

  it("detects broken repo links while ignoring planned (new) files, and flags git Spec Drift", () => {
    const dir = mkdtempSync(join(tmpdir(), "dd-val-drift-"));
    try {
      const runGit = (args: readonly string[]): void => {
        execFileSync("git", args, { cwd: dir, stdio: "pipe" });
      };
      runGit(["init", "-b", "main"]);
      runGit(["config", "user.name", "Test"]);
      runGit(["config", "user.email", "test@example.com"]);
      mkdirSync(join(dir, "src"), { recursive: true });
      writeFileSync(
        join(dir, "src/webhook.ts"),
        "export const v = 1;\n",
        "utf8",
      );
      runGit(["add", "."]);
      runGit(["commit", "-m", "base"]);
      const baseSha = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
        cwd: dir,
        encoding: "utf8",
      }).trim();

      // Advance HEAD touching src/webhook.ts to simulate drift
      writeFileSync(
        join(dir, "src/webhook.ts"),
        "export const v = 2;\n",
        "utf8",
      );
      runGit(["add", "."]);
      runGit(["commit", "-m", "drift"]);

      const docWithBase = makeValidLightDocEn().replace(
        "status: draft",
        `status: draft\nbase_commit: ${baseSha}`,
      );
      const driftRes = validateDesignDoc(docWithBase, { cwd: dir });
      assert.equal(driftRes.valid, true, JSON.stringify(driftRes.errors));
      assert.deepEqual(driftRes.driftedFiles, ["src/webhook.ts"]);
      assert.ok(
        driftRes.warnings.some((w) => w.code === "SPEC_DRIFT_DETECTED"),
      );

      const docBrokenLink = makeValidLightDocEn(
        "\nSee also [missing](src/does-not-exist.ts).",
      );
      const linkRes = validateDesignDoc(docBrokenLink, { cwd: dir });
      assert.equal(linkRes.valid, false);
      assert.ok(linkRes.errors.some((e) => e.code === "BROKEN_REPO_LINK"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("validates independent review files, hash binding, concern linkage, and verdict consistency", () => {
    const doc = makeValidLightDocEn();
    const docHash = computeCanonicalSha256(doc);

    const validReview = [
      "---",
      'doc: "docs/design-docs/2026-12-10-webhook.md"',
      `doc_sha256: "${docHash}"`,
      "verdict: revise",
      "reviewed: 2026-12-10",
      "---",
      "",
      "## Summary",
      "Solid core design with one missing boundary around key collisions.",
      "",
      "## 6-Aspect Rubric",
      "| Aspect | Status | Rationale | Findings |",
      "| :--- | :--- | :--- | :--- |",
      "| `problem-and-scope` | pass | Clear scope and non-goals. | - |",
      "| `alternatives-depth` | pass | Redis alternative is realistic with revisit trigger. | - |",
      "| `concerns-honesty` | pass | Honest question raised for billing team. | - |",
      "| `undecided-hygiene` | pass | Purge batch size has clear trigger and owner. | - |",
      "| `agent-shared-ground` | concern | Key namespace across event types is ambiguous. | F1 |",
      "| `codebase-grounding` | pass | Verified src/webhook.ts exists. | - |",
      "",
      "## Findings",
      "### F1: Scope idempotency key by event_type + key",
      "- Severity: medium",
      "- Aspect: `agent-shared-ground`",
      "- Recommendation: Composite key `(event_type, idempotency_key)` prevents cross-event collisions.",
    ].join("\n");

    const okRes = validateDesignDocReview(validReview, { docMarkdown: doc });
    assert.equal(okRes.valid, true, JSON.stringify(okRes.errors));
    assert.equal(okRes.verdict, "revise");

    // Tamper hash & unlinked concern & conflicting approve verdict
    const badReview = validReview
      .replace(docHash, "0".repeat(64))
      .replace("verdict: revise", "verdict: approve")
      .replace("- Severity: medium", "- Severity: high")
      .replace("| F1 |", "| - |")
      .replace("F1: Scope", "F9: Scope")
      .replace("- Aspect: `agent-shared-ground`", "- Aspect: other");

    const badRes = validateDesignDocReview(badReview, { docMarkdown: doc });
    assert.equal(badRes.valid, false);
    const codes = new Set(badRes.errors.map((e) => e.code));
    assert.ok(codes.has("DOC_HASH_MISMATCH"));
    assert.ok(codes.has("UNLINKED_RUBRIC_CONCERN"));
    assert.ok(codes.has("VERDICT_CONFLICTS_WITH_FINDINGS"));
  });
});
