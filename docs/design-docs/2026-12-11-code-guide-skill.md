---
title: "Single-File Code Comprehension Skill (code-guide)"
mode: standard
status: draft
updated: 2026-12-11
base_commit: 6e005d3f7989
grounded_paths:
  - package.json
  - plugin.json
  - src/cli/main.ts
  - src/cli/design-doc.ts
  - src/infra/fs.ts
  - src/render/html-escape.ts
  - test/skill-contract.test.ts
---

## 背景と目的
- **解決したい課題**: AI生成コードを高速に量産するほど、実装意図・構造・未知技術の理解が追いつかず「理解負債（Comprehension Debt）」「認知負債」「意図負債」が蓄積する。特に現場で使われる中位・軽量モデルでは、自由記述のプロンプト解説が冗長化・偽の意図の捏造（Post-hoc Rationalization）・AI slop の盲目正当化・コード転記ズレ・Mermaid 崩れを起こしやすい。
- **目的**: 「手を動かして書かなくても、言葉でプログラムの構造を組み立て、AIに的確な指示を出せる」水準の理解と、未知の言語・FW・イディオムを普遍概念へ翻訳する視座を、モデル性能に依存しにくい構造化ワークフロー＋単一HTML UIで提供する。
- **想定寿命・規模**: `intent-diff` プラグインの第3の柱（実装前 `design-doc`／差分 `intent-diff`／コード読解 `code-guide`）として2年以上の継続利用を想定。対象は1ファイル（数十行〜1,000行超の大型ファイルまで対応、JS/TS中心つつ多言語普遍設計、日英両言語UI対応）。

## 非ゴール
- リポジトリ全体や複数ファイル横断のアーキテクチャ可視化（解説の主語は常に指定1ファイル。周辺ファイル参照は裏取り専用）。
- ライブ対話型チューター／チャット上のソクラテス式対話（現場モデルの対話品質に依存しない静的HTML完結型とする）。
- コードレビュー・修正パッチ自動生成（差分レビューは `intent-diff-review` の責務。本スキルは軽量な違和感メモ最大3〜5点に留める）。
- 外部CDN通信、ローカルHTTPサーバ起動、新規ランタイム npm 依存（`zod` 以外）や言語別外部ASTパーサ（Tree-sitter等）の導入。
- `intent-diff` / `design-doc` CLI へのコマンド統合（完全独立CLI・疎結合を維持）。

## 現状と背景
- 本リポジトリは [package.json](package.json) と [plugin.json](plugin.json) を中心に、TypeScript（`strict` / `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes`）+ Biome（`noExplicitAny: error`）+ `esbuild` で構成されている。
- ランタイム依存は `zod` のみで、[src/cli/main.ts](src/cli/main.ts)（`intent-diff`）と [src/cli/design-doc.ts](src/cli/design-doc.ts)（`design-doc`）を `npm run bundle:skill` で単一ESMバンドルへ出力する構成が確立している。
- 共有可能な純粋ユーティリティとして [src/infra/fs.ts](src/infra/fs.ts)（アトミック書き出し等）と [src/render/html-escape.ts](src/render/html-escape.ts)（XSS無害化）が存在する。
- [plugin.json](plugin.json) の `suggestedPrompts` は現在5件で、[test/skill-contract.test.ts](test/skill-contract.test.ts) が `.min(3).max(6)` を検証している。

## 設計方針
- **アーキテクチャと境界**:
  - 独立CLI `src/cli/code-guide.ts`（新規）を入口とし、単一バンドル `skills/code-guide/scripts/code-guide.mjs`（新規）、`skills/code-guide/SKILL.md`（新規）、必要に応じた `skills/code-guide/references/`（新規）を同梱する。
  - ドメイン・抽出・検証・HTML描画ロジックは `src/code-guide/`（新規）配下に隔離し、`src/domain/*`・`src/design-doc/*`・`src/render/html-renderer.ts` には依存しない。再利用するのは [src/infra/fs.ts](src/infra/fs.ts) と [src/render/html-escape.ts](src/render/html-escape.ts) のみとする。
- **CLIパイプライン（4サブコマンド）**:
  1. `code-guide extract --file <path> [--focus <symbol|start-end>] --out <packet.json> [--worksheet <worksheet.json>]`: 対象ファイルを直接読み取り、`fileSha256`・`gitCommit`（取得可能な場合）・総行数・1始まりの行配列・言語推定・簡易静的ヒント（`import`行・export/関数シグネチャ候補・アーキタイプ候補）を `CodeGuidePacket` に決定論的抽出する。
  2. `code-guide schema`: モデルが埋める `CodeGuide` JSON Schema を出力する。
  3. `code-guide validate --packet <packet.json> --guide <guide.json>`: Zodスキーマ検証に加え、全 `startLine..endLine` がファイル行数範囲内か、引用シンボルが対象行範囲またはファイル内に実在するか、`core` ブロック数（1〜5）、`watchouts` 件数（0〜5）、`keywords` 件数（3〜5）、`evidence` タグ有無、`declarative` 以外の種別におけるトレース整合を検査する。
  4. `code-guide build --packet <packet.json> --guide <guide.json> --out /tmp/<slug>-guide.html`: 検証済みデータと `packet` の実ソースコードから完全自己完結・オフライン単一HTMLをアトミック書き出しする（出力先既定は `/tmp/` としリポ誤コミットを防ぐ）。
- **解説ルール（全7セクション・スキーマ契約）**:
  - `lang: "ja" | "en"` に応じてHTML見出し・UIラベルを自動切替する。
  - `archetype`: `"transform" | "workflow" | "ui" | "declarative"` の4分類とし、種別に応じてセクション2・3のトレース軸を切り替える（`transform`=データ変形 / `workflow`=時系列シーケンス / `ui`=Props・State・イベントライフサイクル / `declarative`=構造・契約の軽量表示）。
  1. **全体像と入出力 (`overview`)**: 1文要約、種別バッジ、入力/出力/副作用の契約、裏取りで判明した呼び出し元 (`callers`)、JSON配列 (`flowSteps`) からCLIが安全描画するステップ/境界フロー図。
  2. **日本語アルゴリズム (`algorithm`)**: 構文を排した箇条書き手順と各ステップの実コード行範囲リンク（`declarative` 時は「定義するルール・契約一覧」へ切替）。
  3. **構文・仕組みの解説 (`sections`)**: 濃淡3層を構造強制する — `tier: "core"`（詳細解説・最大3〜5箇所、サンプル値トレース・別案比較付き）/ `"supporting"`（1〜2行要約）/ `"boilerplate"`（定型まとめ・初期折りたたみ）。各設計意図に根拠タグ `evidence: "fact" | "idiom" | "inference"` を必須化する（裏取りは呼び出し元・参照型・テスト・git履歴の読み取りに限定）。
  4. **外部依存の境界 (`boundaries`)**: 明示 `import` 依存と、フレームワーク暗黙規約（暗黙の外部契約）を分離表示する。
  5. **普遍概念 ↔ 言語/FWイディオム (`idioms`)**: 5軸（型・契約 / 非同期・時間 / 宣言的データ操作 / 副作用・状態 / 言語・FW固有イディオム）から当該ファイルに実在し重要な要素のみ抽出し、「普遍概念 ↔ この言語での書き方」対比カードで提示する。
  6. **暗黙の前提・壊れ方・違和感 (`watchouts`)**: 最大3〜5件（0件可）。境界条件・エラー挙動・守るべき不変条件と、AI生成コード特有の冗長さ/危うさの客観メモを記載する。
  7. **言葉で組むための語彙と応用 (`vocabulary` & `thoughtExperiment`)**: 技術キーワード3〜5件（用語＋普遍概念での意味＋AIへの指示フレーズ1行・コピーボタン付き）＋思考実験1問（HTML上で解答を初期折りたたみとし、展開で変更箇所行リンク・直し方・AI指示文例・壊しやすい注意点を表示）。
- **2ペイン連動HTML UI**:
  - 左ペイン（構造化解説＋ステップ図＋折りたたみUI）と右ペイン（CLIが直接埋め込んだ行番号付き実ソースコード）で構成し、モデルはコード本文を転記しない。
  - 左ペインの行リンクまたはカードクリックで右ペイン該当行へスムーズスクロール＆ハイライトする。`boilerplate` と思考実験解答は初期折りたたみとし、ヘッダに `targetFile` / `gitCommit` / `fileSha256` / `generatedAt` を表示して鮮度切れを可視化する。全文字列は `escapeHtml` / `serializeJsonForScript` でXSS無害化する。
- **影響範囲（Affected Surface）**:
  - 既存変更: [package.json](package.json)（`bin["code-guide"]`, `build`, `bundle:skill` 追加）、[plugin.json](plugin.json)（`description`, `suggestedPrompts` 追加）、README.md（第3の柱ドキュメント追記）、[test/skill-contract.test.ts](test/skill-contract.test.ts)（`suggestedPrompts` 上限整合確認）。
  - 新規作成: `src/cli/code-guide.ts`（新規）、`src/code-guide/packet-schema.ts`（新規）、`src/code-guide/guide-schema.ts`（新規）、`src/code-guide/extractor.ts`（新規）、`src/code-guide/validator.ts`（新規）、`src/code-guide/html-renderer.ts`（新規）、`skills/code-guide/SKILL.md`（新規）、`skills/code-guide/scripts/code-guide.mjs`（新規）、`test/code-guide-validator.test.ts`（新規）、`test/code-guide-renderer.test.ts`（新規）、`test/code-guide-cli-contract.test.ts`（新規）。

## 検討した代替案
### 代替案 A: Markdown (`.md`) 直接出力＋軽量バリデータ（`design-doc` 方式）
- **検討理由**: IDE横並び表示が容易で、HTMLビルダー実装・保守コストを抑えられる。
- **不採用理由 / トレードオフ**: 2ペイン行連動ハイライトや段階的折りたたみUIによる認知負荷削減効果が弱く、現場モデルがMarkdown構文・コード抜粋・図解を崩しやすい。
- **再検討条件**: ブラウザを開けないCLI/TUI専用環境やGitHub PR内への直接埋め込みが主用途になった場合。

### 代替案 B: 既存 `intent-diff` CLI へのサブコマンド統合
- **検討理由**: バンドル本数と [package.json](package.json) のビルド管理箇所を増やさずに済む。
- **不採用理由 / トレードオフ**: 差分レビューと単一ファイル読解は入力（git diff vs 単一ファイル）もスキーマも独立しており、抱き合わせるとバンドル肥大化と責務混濁を招く（`design-doc` 分離方針とも反する）。
- **再検討条件**: 将来 `intent-diff` の差分ファイルから `code-guide` ビューへシームレス遷移する統合HTMLが主目的になった場合。

### 代替案 C: Tree-sitter / TypeScript Compiler API による厳密AST抽出
- **検討理由**: 関数境界・import・シンボル・型情報を言語仕様レベルで正確に抽出できる。
- **不採用理由 / トレードオフ**: 本リポの「`zod` のみ・単一ESMバンドル・多言語汎用」方針と衝突し、WASM/ネイティブ依存や言語別パーサ保守コストが急増する。行番号と簡易正規表現ヒント＋バリデータの実在照合で十分な精度を確保できる。
- **再検討条件**: 多言語の構文ハイライトやコールグラフ自動抽出が必須要件となり、依存増を許容できるフェーズに入った場合。

## 懸念点とリスク
### 残存リスク
- **軽量モデルのJSON修復コスト**: 厳格スキーマゆえに現場モデルが初回 `validate` で失敗する可能性がある（対策: 具体的エラーメッセージ＋`worksheet`雛形出力＋最大2回リトライ手順を `skills/code-guide/SKILL.md`（新規）に明記する）。
- **正規表現ベース静的ヒントの精度限界**: 多言語対応で軽量抽出を採るため、複数行importや動的exportを拾い漏らす場合がある（対策: ヒントは補助扱いとし、モデルの実読解と行範囲検証を正とする）。
- **大型ファイル（1,000行超）でのトークン圧迫**: 1ファイル全文をコンテキストに入れると現場モデルの注意力が落ちる（対策: `--focus` オプションと `core` 上限3〜5件で集中領域を絞る）。
- **シンタックスハイライトの表現力**: 外部ハイライトライブラリ（Prism/Shiki等）を入れないため、右ペインのコード着色は最小限に留まる。

### 助けてほしい点
- **右ペインのコード表示**: 依存ゼロ維持のため「プレーン単色＋行番号＋選択範囲ハイライト」で十分か、それともJS/TS中心の軽量キーワード着色を自前で少量入れるべきか意見がほしい。
- **`core` ブロック数上限（3〜5箇所）と `watchouts` 上限（3〜5件）**: 実務の300〜600行ファイルに当てた際に窮屈すぎないか／逆に多すぎないか、初回パイロット適用で調整要否を確認したい。

## 未決定事項
| 項目 | 今決めない理由 | いつ決めるか | 誰が決めるか |
| :--- | :--- | :--- | :--- |
| 右ペイン軽量シンタックスハイライトの有無 | プレーン＋行ハイライトで認知負荷が十分下がるか実HTMLを見てから判断する方が無駄がないため | 初期HTMLレンダラ試作・目視確認時 | 実装オーナー・ユーザー |
| 独立レビュー用ペアスキル（`code-guide-review`）の要否 | `validate`＋根拠ラベル分離だけで現場モデルの偽の意図を十分抑えられるか実運用で検証したいため | 現場モデルで実ファイル5件以上生成した振り返り時 | プラグインメンテナ |
| 多言語別イディオム辞書の参照ファイル分割 | 初期はJS/TS主体＋普遍5軸で開始し、他言語（Go/Python/Rust等）の具体需要を見て拡張する方が過剰設計を防げるため | JS/TS以外の言語ファイルでの利用要望が出た時点 | プラグインメンテナ |

## スケール・移行・運用
- **スケーリング特性**: 単一ファイル読み込み・検証・HTML生成は $O(\text{ファイル行数})$ で数ミリ秒。極端に巨大なファイル（例: 5,000行超・バイナリ・ミニファイ済み1行ファイル）は `extract` で警告または安全拒否する。
- **ロールアウト・後方互換**: 既存 `intent-diff` / `design-doc` のCLI・スキーマ・テストに非破壊。[plugin.json](plugin.json) の `suggestedPrompts` は5→6件（[test/skill-contract.test.ts](test/skill-contract.test.ts) の `.max(6)` 内）。
- **ロールバック**: `src/cli/code-guide.ts`（新規）、`src/code-guide/`（新規）、`skills/code-guide/`（新規）、`test/code-guide-*`（新規）を削除し、[package.json](package.json) / [plugin.json](plugin.json) / README.md を戻すだけで安全に切り戻し可能。
- **運用・セキュリティ**: 出力先既定は `/tmp/`（リポ誤コミット防止）、外部通信ゼロ（オフライン社内環境対応）、`fileSha256` と `gitCommit` 刻印でコード更新後の鮮度切れを判定可能。

## エージェント作業境界
- **不変条件**:
  - `src/code-guide/*`（新規）から `src/domain/*`・`src/design-doc/*`・`src/render/html-renderer.ts` へ依存しない（[src/infra/fs.ts](src/infra/fs.ts) と [src/render/html-escape.ts](src/render/html-escape.ts) のみ共有可）。
  - モデル出力JSONに生コード全文や生HTML/Mermaidを含めさせない。すべてのテキスト出力は `escapeHtml` / `serializeJsonForScript` を通す。
  - `startLine <= endLine` かつ `1..totalLines` の範囲チェック、`evidence` タグ必須、`core` 3〜5上限、`watchouts` 0〜5上限を `validate` で機械強制する。
  - `tsconfig.json` 厳格設定および Biome（`noExplicitAny: error`）に違反しない。
- **禁止事項**: 新規ランタイム npm 依存の追加、`skills/code-guide/SKILL.md`（新規）への巨大スキーマ直書き（`code-guide schema` に委譲して Progressive Disclosure を維持）、外部CDN読み込み。
- **正本（Source of Truth）**: スキーマ契約は `src/code-guide/guide-schema.ts`（新規）および `src/code-guide/packet-schema.ts`（新規）、エージェント手順は `skills/code-guide/SKILL.md`（新規）。

## 完了条件と検証
- `npm run bundle:skill` で `skills/code-guide/scripts/code-guide.mjs`（新規）を含む全5バンドルが正常生成されること。
- `npm run check`（`biome check .` / `tsc --noEmit` / `npm test` / `npm run build`）がエラー・スキップ0で通過すること。
- 単体・契約テストで以下を網羅検証すること: 4アーキタイプ検証、範囲外行番号・存在しないシンボル・根拠ラベル欠落・`core`上限超過の異常系リジェクト、`--focus` 指定、日英ラベル切替、HTMLエスケープ（XSSペイロード無害化）、外部URL非含有、`node_modules` なしでのスタンドアロン実行、バンドル同期チェック。
- 本リポジトリの実コード1ファイルに対して `code-guide` パイプラインをE2E実行し、生成HTMLをブラウザ確認できる状態にすること。
- 本ドキュメント自身に対し `node skills/design-doc/scripts/design-doc.mjs validate --doc docs/design-docs/2026-12-11-code-guide-skill.md --cwd .` がエラー0で `VALID` を返すこと。
