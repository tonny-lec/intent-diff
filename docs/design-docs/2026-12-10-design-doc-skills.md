---
title: "Standalone Design Doc Authoring & Independent Review Skills"
mode: standard
status: in-review
updated: 2026-12-10
base_commit: 848bcb90f46b
grounded_paths:
  - package.json
  - plugin.json
  - src/cli/main.ts
  - test/skill-contract.test.ts
  - skills/intent-diff/SKILL.md
---

## 背景と目的
- **解決したい課題**: コーディングエージェントへ曖昧な依頼をそのまま渡すと、手戻りの大きい誤実装やセッション跨ぎの文脈ドリフト（Context Drift）が起きやすい。一方で重厚な網羅テンプレートを強制すると、作成負荷から形骸化・離脱を招く。
- **設計の柱**:
  1. 実装前に「代替案（トレードオフ）」「懸念点（残存リスクと助けてほしい点）」「未決定事項（理由・時期・決定者）」を言語化し、不確実性を露出させる。
  2. 人間とエージェント双方の「共有グラウンド」として、Non-Goals・不変条件・実行可能な検証基準を構造化し、検証 CLI で機械的に担保する。
- **想定寿命・規模**: `intent-diff` リポジトリ上の汎用プラグイン／スキルとして今後 2 年以上の継続利用を想定（1 プロジェクトあたり数件〜数十件規模の設計書、日英両言語対応）。

## 非ゴール
- 既存の `intent-diff` / `intent-diff-review` との CLI 統合やスキーマ結合（両者は完全に疎結合を保つ）。
- Design Doc 向けの単一 HTML ビューア生成（Markdown 正本そのものを人とエージェントの共有グラウンドとする）。
- 実装後のコード変更から Design Doc を自動書き戻す機能（`base_commit` による Spec Drift 検知に留める）。
- 外部 Markdown AST パーサ等の新規 npm ランタイム依存の追加。

## 現状と背景
- 本リポジトリは [package.json](package.json) と [plugin.json](plugin.json) を中心に、TypeScript（`strict` / `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes`）+ Biome + `esbuild` で構成されている。
- 既存スキル `skills/intent-diff/SKILL.md` は `src/cli/main.ts` を単一バンドル（`skills/intent-diff/scripts/intent-diff.mjs`）として同梱し、`test/skill-contract.test.ts` でバンドル同期・オフライン単体実行・フラグ整合を検証している。
- 実装前の設計合意と独立レビューを担う専用スキルおよび構造検証基盤はこれまで存在しなかった。

## 設計方針
- **2 スキル分離（作成と独立レビューの非汚染設計）**:
  - `design-doc`: リポジトリ先行調査 → 規模ゲート（`Skip` / `light` / `standard`） → 不明点のみ 2〜5 問の適応型インタビュー → 公開流出チェック付きパス提案 → Markdown 執筆 → 機械検証。
  - `design-doc-review`: 別セッションで 6 観点固定ルーブリック（`problem-and-scope`, `alternatives-depth`, `concerns-honesty`, `undecided-hygiene`, `agent-shared-ground`, `codebase-grounding`）を評価し、`doc_sha256` で紐づけた兄弟ファイル `<name>.review.md` を出力。
- **専用検証 CLI（`src/cli/design-doc.ts` → `scripts/design-doc.mjs`）**:
  - `detect-path`: 既存設計ディレクトリ探索に加え、VitePress / Docusaurus / MkDocs / Sphinx 等を検知した場合は公開サイト流出を防ぐため `.design-docs/` を代替提案。
  - `validate`: 日英両見出しの必須セクション、代替案数・トレードオフ・再検討条件、未決定事項 4 列テーブル、行数バジェット（`light`: 警告 180 / 上限 300、`standard`: 警告 400 / 上限 650）、実在パス・リンク整合（`(new)` / `（新規）` 除外）、`base_commit` からの Spec Drift を検査。
  - `hash` / `validate-review`: LF 正規化 SHA-256 照合、6 観点網羅、`concern` と `F\d+` 指摘の連結、`verdict` 矛盾を検査。

## 検討した代替案
### 代替案 A: `intent-diff` 型 JSON 正本 ＋ 単一 HTML ビューア出力
- **検討理由**: 既存 [src/cli/main.ts](src/cli/main.ts) と同じ仕組みでスキーマ厳格性とブラウザ上のトリアージ UX を統一できる。
- **不採用理由 / トレードオフ**: 設計合意段階では人間が GitHub PR やエディタで直接差分レビュー・追記できる Markdown の機動力が最重要であり、JSON 中間表現は記述・再編集の摩擦と実装保守コストを不必要に高める。
- **再検討条件**: 複数レビューセッションからの大量コメント統合やブラウザ上の採否トリアージが不可欠になった場合。

### 代替案 B: 既存 `intent-diff` CLI へのサブコマンド統合
- **検討理由**: 単一バイナリ・単一バンドルを維持でき、`package.json` の `bin` や `bundle:skill` の管理箇所を増やさずに済む。
- **不採用理由 / トレードオフ**: 設計書作成スキルは `intent-diff` とは独立して利用される前提であり、差分抽出ロジックや HTML レンダラと同じバンドルへ抱き合わせると責務境界が曖昧になり、将来別リポへ切り出す際の分離コストが上がる。
- **再検討条件**: 将来「Design Doc の受入基準」と「実装 Diff」を単一ワークフローで自動突合する統合機能が主目的になった場合。

### 代替案 C: 外部 Markdown パーサ（`remark` / `unified`）の導入
- **検討理由**: AST ベースでテーブルや見出し・リンクを厳密に解析でき、エッジケースを自前実装せずに済む。
- **不採用理由 / トレードオフ**: 本リポの `dependencies` は `zod` のみで軽量バンドルを維持している。AST エコシステム一式の導入はバンドル肥大化とサプライチェーン依存を増やす割に、必要な解析対象（frontmatter・H2・GFM テーブル・コードフェンス除外）は限定的。
- **再検討条件**: ネストした引用ブロック内の複雑テーブルや MDX 独自構文まで検証対象に広げる必要が生じた場合。

## 懸念点とリスク
### 残存リスク
- **ヒューリスティック検出の限界**: 「当て馬代替案」や「一般論リスク」の機械検出は語彙チェックに留まるため、文章の質的妥当性は独立セッションの `design-doc-review` に依存する。
- **バンドル重複容量**: `skills/design-doc/scripts/design-doc.mjs` と `skills/design-doc-review/scripts/design-doc.mjs` に同一バンドル（各約 793 KB）を同梱するため、変更時は `npm run bundle:skill` の再実行が必須（契約テストで陳腐化を検知）。

### 助けてほしい点
- **行数バジェット閾値の妥当性**: `light`（警告 180 / 上限 300 行）・`standard`（警告 400 / 上限 650 行）の設定が実際のチーム運用に対して厳しすぎないか・緩すぎないか、実プロジェクト適用時の所感を聞きたい。
- **レビューファイル運用**: 兄弟ファイル `<name>.review.md` をリポジトリにコミットして履歴に残す運用と、PR マージ前に削除（または `.gitignore`）する運用のどちらを推奨デフォルトとすべきか意見がほしい。

## 未決定事項
| 項目 | 今決めない理由 | いつ決めるか | 誰が決めるか |
| :--- | :--- | :--- | :--- |
| `.review.md` の Git 追跡方針 | チームの PR レビュー文化（設計履歴を残すか PR 上で完結させるか）に依存するため | 初回チーム導入レビューの振り返り時 | リポジトリメンテナ |
| リポジトリ固有カスタム見出し拡張 | 標準の日英エイリアスで不足する固有テンプレートの需要が未確定のため | 外部プロジェクトからの拡張要望が 2 件以上出た時点 | プラグインメンテナ |

## スケール・移行・運用
- **スケーリング特性**: CLI 検証は単一ドキュメントと参照ファイル存在確認のみで $O(\text{行数})$・数ミリ秒で完了するため、リポジトリ規模拡大でもボトルネックになりにくい。
- **既存環境への影響（後方互換）**: 既存の `intent-diff` / `intent-diff-review` の CLI フラグ・スキーマ・出力 HTML には非破壊。`plugin.json` の `suggestedPrompts` のみ追加し、契約テストも互換範囲（`.min(3).max(6)`）へ調整。
- **ロールバック**: 新規ディレクトリ（`src/design-doc/`, `skills/design-doc*`, `test/design-doc-*`）を削除し `package.json` / `plugin.json` を戻すだけで安全に切り戻し可能。

## エージェント作業境界
- **不変条件**:
  - `design-doc` 側モジュールから `src/domain/*` や `src/render/*` へ依存しない（完全疎結合）。
  - コードフェンス（`` ``` `` / `~~~`）内の `##` や `|` をセクション・テーブルとして誤解析しない。
  - `(new)` / `（新規）` が同一行にある計画ファイルは存在チェックエラーにしない。
  - 既存の `tsconfig.json` 厳格設定および Biome（`noExplicitAny: error` 等）に違反しない。
- **禁止事項**: 新規ランタイム npm 依存の追加、`SKILL.md` への長大なテンプレート直書き（Progressive Disclosure 原則違反）。

## 完了条件と検証
- `npm run bundle:skill` で 4 本のスキルバンドルが正常生成されること。
- `npm run check`（`biome check .` / `tsc --noEmit` / `npm test` / `npm run build`）がエラー・スキップ 0 で通過すること（単体テスト・契約テストで日英両ドキュメント、誤公開検知、Spec Drift、レビュー SHA-256 照合、スタンドアロン実行を検証）。
- 本ドキュメント自身に対し `node skills/design-doc/scripts/design-doc.mjs validate --doc docs/design-docs/2026-12-10-design-doc-skills.md --cwd .` がエラー 0 で `VALID` を返すこと。
