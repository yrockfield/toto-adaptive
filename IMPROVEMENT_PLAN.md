# totoEdge AI 機能改善計画 (Improvement Plan)

本ドキュメントは、`totoEdge AI` (`toto-adaptive`) の今後の改善計画を以下の3つの柱で整理したマスタープランです。

1. **クラウド（Google Cloud）へのデプロイ**
2. **機能改善**
3. **UT実施による品質担保**

---

## 現状サマリー

| 項目 | 現状 | 課題・改善ポイント |
| :--- | :--- | :--- |
| **技術スタック** | Next.js 14 (App Router, `output: "standalone"`), TypeScript, Tailwind CSS, Dexie.js (IndexedDB), Cheerio, Recharts | コンテナ化前提の `standalone` 設定済み |
| **利用形態 / 永続化** | 個人利用前提。現在はブラウザの IndexedDB (Dexie.js) のみ | 複数端末同期・世代バックアップのため Cloud Storage (GCS) 永続化へ拡張 |
| **コンテナ / インフラ** | `Dockerfile`（マルチステージ・非root）・`docker-compose.yml` あり | Cloud Run + GCS 向け最適化（`/api/health`、`/api/storage`、Secret Manager・個人向けアクセス制御・CI/CD）が未整備 |
| **テスト / 品質担保** | `tests/verify-engines.ts` の1ファイルのみ（`tsc` + `node:assert`） | テストランナー・カバレッジ計測・スクレイパー/API/DB/UIのUTが未整備 |
| **機能 / コードベース** | `BACKLOG.md` に保留タスクあり。一部ファイルが1,000行超に肥大化 | マーク手動変更機能、AI/スクレイパー堅牢化、責務分離が必要 |

---

## 1. UT実施による品質担保

機能改善やクラウドデプロイの前にテスト基盤を整備し、計算ロジック・スクレイピング・セキュリティ要件のリグレッションを継続的に防止します。

### 1.1 テスト基盤の導入
- [x] **Vitest 導入**: `vitest`, `@vitest/coverage-v8` および `vitest.config.mts` の `@/*` エイリアス設定を導入
- [x] **補助テストライブラリ導入**:
  - `fake-indexeddb`（`lib/db.ts` の IndexedDB 単体テスト用）
  - `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`（主要UIコンポーネントテスト用）
- [x] **npm scripts 整備** (`package.json`):
  - `test`: Vitest 実行
  - `test:watch`: ウォッチモード
  - `test:coverage`: カバレッジレポート出力
  - `typecheck`: `tsc --noEmit`
- [x] **既存テストの移行**: `tests/verify-engines.ts` を Vitest テストスイート（`tests/engines/*.test.ts`）へ移行・分割

### 1.2 レイヤー別 UT 整備計画

| 優先度 | 対象レイヤー | 対象ファイル | 主なテスト観点 | 目標カバレッジ |
| :--- | :--- | :--- | :--- | :--- |
| **P0** | **コア計算エンジン** | `lib/engines/poisson.ts`<br>`lib/engines/baseline.ts`<br>`lib/engines/adaptive.ts`<br>`lib/engines/goal3Dividend.ts` | ・ポアソン確率の境界値（極小/極大 $\lambda$）と合計100%保証<br>・予算内マルチ最適化（端数・低予算・戦略スタイル別 `balance`/`upset`/`safe`）<br>・確定ラウンド0件/少数/多数時のベイズ学習・チーム残差補正<br>・**Adaptive 学習対象判定**: 購入済み予想優先 → 未購入でもAI予想ありなら学習 → **予想未実施の回は学習対象外**<br>・GOAL3配当（1等30%/2等20%・キャリーオーバー反映） | 90%以上 |
| **P0** | **スクレイパー & パーサー** | `lib/totoOfficialScraper.ts`<br>`app/api/scrape/route.ts` | ・公式HTMLフィクスチャを用いた対戦カード・**開催日/キックオフ時間**・投票率・結果の抽出テスト<br>・公開中の未来開催回一括取得 ＆ 未確定回の公式結果一括取得<br>・`totoGOAL3` 単独開催回（第1666/1671回等）の判定<br>・未開催/結果未発表回にダミースコアが混入しないこと<br>・CSV/TSVパースおよび `normalizeTeamName` 正規化 | 80%以上 |
| **P0** | **AI API & セキュリティ** | `app/api/ai-commentary/route.ts` | ・**外部 Gemini API 呼び出し時にURLクエリ（`?key=...`）ではなく `x-goog-api-key` ヘッダーが使用されることの検証**（`AGENTS.md` 最重要ルール）<br>・Gemini API 正常応答 / JSON破損 / HTTPエラー時のフォールバック動作<br>・モデル一覧取得のフィルタリング（レガシー系除外） | 80%以上 |
| **P1** | **DB / ストレージ永続化** | `lib/db.ts`<br>`app/api/storage/route.ts` | ・`ensureSeedData` の非破壊マージ・冪等性（ユーザー編集済み回・過去確定回・AI解説が消えないこと）<br>・`registerNewRoundInDb` の通常回・GOAL3単独回の整合性<br>・投票済み（購入済み）予想スナップショットの保存・更新・答え合わせ反映<br>・GCS ストレージAPI の読み書き・楽観ロック（`ifGenerationMatch` 競合時409）・ローカル IndexedDB フォールバック<br>・JSONエクスポート／インポートの往復整合性・不正JSON時のエラー処理 | 80%以上 |
| **P0** | **状態遷移・不変性シナリオテスト** | `app/page.tsx`<br>`components/MatchAnalysisTable.tsx`<br>`components/Navbar.tsx` 等 | ・**過去予想の不変性**: 確定済み（`isSettled`）・投票済みロック済みの回に対し、予算変更・戦略変更・再学習・AI再生成を行っても予想データが上書きされないこと<br>・**画面遷移・回切替の整合性**: 回選択 → 他ページ遷移（`/settle`, `/analytics`）→ 戻る で表示回がリセットされないこと、回切替時にその回固有の `budget`/`strategy` が正しく復元されること<br>・全ページ共通のナビゲーションボタン構成・並び順<br>・Baseline デフォルト非表示および表示切替トグル、xG/被xGA等の参考データ表示<br>・GOAL3単独回選択時に別回へフォールバックしないこと<br>・未確定回にダミースコアが初期表示されないこと<br>・マーク手動変更時のリアルタイム再計算 | 重要シナリオ全網羅 |

### 1.3 品質ゲート（GitHub Actions CI 必須チェック）
- [x] `.github/workflows/ci.yml` を作成し、PR / `main` push 時に `npm run lint` + `npm run typecheck` + `npm run test:coverage` を自動実行

---

## 2. 機能改善

既存の状態不整合バグの修正を最優先としつつ、プロダクトバックログ（`BACKLOG.md`）の消化、AI・スクレイパーの信頼性向上、肥大化コードの保守性改善を実施します。

### 2.0 既存不具合の修正（状態不整合・過去予想の上書き防止）【最優先】
- [x] **確定済み・投票済み回の編集ロック（過去予想の不変性ガード）**
  - `app/page.tsx` の `recomputeCurrentRound` 等に `isSettled` および投票済みロックのガードを追加し、過去の確定済み／投票済み予想が予算・戦略・再学習・AI再生成操作で意図せず上書きされるバグを修正（確定済み回は閲覧専用、または非保存のシミュレーション専用にする）
- [x] **画面遷移・リロード時の表示回リセット修正 ＆ 回切替時の設定復元**
  - `selectedRoundNo`・`lotteryType` の初期値 `1670` 固定を廃止し、URL クエリ（例: `/?round=1672&type=toto`）または `sessionStorage` に同期して `/settle`・`/analytics` との画面遷移後も表示回を維持する
  - `handleRoundSelect` で開催回を切り替えた際、その回に保存されている `budget` / `strategyStyle` を UI 状態へ正しく復元し、別回の設定が引き継がれて上書きされる不具合を防止する
- [x] **シード同期（`ensureSeedData`）の非破壊化**
  - `lib/db.ts` の `ensureSeedData` における `db.rounds.clear()` による第1670回以前の一括上書きを見直し、ユーザーが編集・確定・投票保存したレコードを破壊しない非破壊マージ方式へ変更する

### 2.1 UX・機能追加（プロダクトバックログ消化・主要UI/学習改善）
- [x] **Baseline 表示のデフォルト非表示化 ＆ 参考スタッツ・試合日時表示の強化**
  - メイン画面・テーブルにおける Baseline モデル表示をデフォルト非表示とし、必要な場合のみトグルで A/B 比較表示へ切り替えられるようにする（UI の情報密度を最適化し、Adaptive 予想に集中できる構成へ）
  - Baseline 表示の代わりに、各試合の **xG（ゴール期待値）・被xGA（被ゴール期待値）・攻守バランス差・市場投票率とのギャップ・チーム別学習残差** など、ユーザーが予想を判断するための参考データを見やすく表示する（`MatchAnalysisTable.tsx` の `table-fixed w-full` 横スクロール禁止ルールを維持）
  - **試合ごとの開催日・キックオフ時間を表示する**（`MatchAnalysisTable.tsx` / `Goal3PredictionCard.tsx` に `matchDateTime` を視認性高く表示し、スクレイパー側でも公式サイトから正確な開催日時を抽出・格納する）
- [x] **詳細テーブル上でのインタラクティブなマーク手動変更（toto / mini toto）** [`BACKLOG.md` 保留分]
  - `components/MatchAnalysisTable.tsx` の各試合 `[1] [0] [2]` ボックスをクリックし、AI推奨マークに対して手動でシングル⇄ダブル⇄トリプルを微調整可能にする
  - 変更のたびに購入口数・必要予算・想定1等配当レンジ（min / median / max）・下部ワンクリックコピー欄をリアルタイム再計算して IndexedDB へ保存
  - （拡張検討）`Goal3PredictionCard.tsx` でも同様のスコア手動調整に対応
- [x] **投票済み（購入済み）予想の保存 ＆ 実購入／AI予想ベースでの答え合わせ・Adaptive 自己学習**
  - 手動調整を含めた最終的な買い目を「投票済み（購入済み）予想」としてスナップショット保存できる機能を追加（購入日時・購入口数・購入金額・選択マーク/スコアを `RoundRecord` / `Goal3RoundRecord` に永続化、後から自動再計算で上書きされないようロック保護）
  - 結果確定・答え合わせ（`/settle` および `ResultModal.tsx`）や成績分析（`/analytics`）では、保存済みの「投票済み予想」を基準に的中数・当せん等級・実収支（ROI）を判定・集計する
  - **Adaptive 自己学習（`learnFromSettledRounds`）の学習対象ルールを厳密化**:
    1. **投票済み（購入済み）予想がある回**: 購入済み予想と確定結果を用いて学習
    2. **未購入だが AI 予想が存在する回**: 生成済みの AI 予想と確定結果を用いて学習
    3. **予想自体が存在しない回**: Adaptive 学習の対象外とする（予想未実施の回で学習しない）
- [x] **開催回・試合結果の一括自動取得 ＆ データ入力の堅牢化**
  - **未来の開催回を一括取得**: 開催回を1つずつ手動選択するのではなく、公式サイト上で現在判明している未来（販売予定・販売中）の開催回をすべて一括取得・登録するフローへ改善
  - **公式結果も一括取得**: 開催回ごとに個別実行するのではなく、未確定の開催回のうち公式結果が発表済みのものをまとめて一括取得・反映するフローへ改善
  - 公式サイトスクレイピングにタイムアウト・リトライ制御と構造変更検知を導入
  - JSONバックアップのインポート時に Zod 等によるスキーマバリデーションを導入し、破損データによるDB汚染を防止
  - xG / 被xGA 特徴量の手動編集・外部データ取り込みUXの改善

### 2.2 AI解説・推論機能の高度化
- [x] **Google公式SDK (`@google/genai`) 移行**
  - `lib/ai/geminiClient.ts` を新設し、`app/api/ai-commentary/route.ts` の生 `fetch` 実装を公式 `@google/genai` SDK（Interactions API 優先 + `models.generateContent` フォールバック）へ移行
- [x] **フォールバック・エラー状態の可視化**
  - ライブ Gemini API 実行時とローカル合成推論フォールバック時の区別、およびAPIエラー原因（`fallbackReason`）をレスポンス・UI上で明確に把握可能にする

### 2.3 リファクタリング（保守性・テスタビリティ向上）
- [x] **`app/page.tsx` の分割**: 上部コントロールバー・投票済みロックUIを `components/RoundControlBar.tsx` へ分離
- [x] **`app/api/ai-commentary/route.ts` の分割**: モデル定数・ローカル合成推論ロジックを `lib/ai/synthesizer.ts`、SDK呼び出しを `lib/ai/geminiClient.ts` へ抽出
- [x] **`lib/totoOfficialScraper.ts` の分割**: HTMLパース純粋関数（`lib/scraper/parsers.ts`）と外部HTTP取得処理（I/O層）を分離し、フィクスチャ単体テストを追加

---

## 3. クラウド（Google Cloud）へのデプロイ（個人利用・GCS ベース構成）

既存の `Dockerfile`（`output: "standalone"`）を活かし、**個人利用専用**の最小コスト構成として **Cloud Run + Cloud Storage (GCS) + Secret Manager** で構築します。

### 3.1 Phase 1: Cloud Run + GCS による本番稼働（MVP）

#### データ永続化（Cloud Storage: GCS）
- [x] **GCS バケット作成**（リージョン: `asia-northeast1` 東京）:
  - パブリックアクセス防止（完全非公開）・均一なバケットレベルアクセスを有効化
  - **オブジェクトバージョニングを ON**（誤操作時の世代ロールバック用）＋ ライフサイクルルール設定（例: 過去30世代または90日超の非現行バージョンを自動削除してコスト抑制）
- [x] **ストレージ抽象化 ＆ サーバー側 API 実装**（`app/api/storage/route.ts` + `@google-cloud/storage`）:
  - ブラウザから直接 GCS へアクセスせず、Cloud Run のサービスアカウント認証を用いて Route Handler 経由で安全に読み書きする
  - データ構造は既存の `exportDatabaseToJson()` 互換の JSON（`state.json`、必要に応じて将来的に開催回単位 `rounds/{id}.json` へ分割可能）として保存
  - **楽観的ロック（`ifGenerationMatch`）** を導入し、PC・スマホ間での同時保存によるサイレント上書きを防止
  - ローカル開発時（GCS 環境変数未設定時）は既存の IndexedDB へ自動フォールバックし、開発体験を維持
- [x] **IAM 最小権限設定**:
  - Cloud Run 専用サービスアカウントへ対象バケット限定の `roles/storage.objectAdmin` を付与

#### アプリ・コンテナ準備
- [x] **ヘルスチェックエンドポイント追加**: `app/api/health/route.ts`（`GET /api/health` → `200 OK`）を作成し、Cloud Run の startup / liveness probe に対応
- [x] **Dockerfile の Cloud Run 互換性確認**:
  - Cloud Run が注入する `PORT` 環境変数（デフォルト `8080`）で `node server.js` がリッスンすることを確認（固定 `ENV PORT=3000` が上書きされる挙動を検証）
- [x] **セキュリティヘッダー設定**: `next.config.mjs` に `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` 等を設定

#### GCP リソース構成・個人向けアクセス制御
- [x] **Artifact Registry**: コンテナイメージ保管用リポジトリ作成（`asia-northeast1`）
- [x] **Secret Manager**: `GEMINI_API_KEY`・`APP_ACCESS_PASSPHRASE` をシークレット登録し、Cloud Run サービスアカウントへ `roles/secretmanager.secretAccessor` を付与して環境変数マウント
- [x] **Cloud Run サービス構築**:
  - 最小インスタンス数: `0`（アイドル時課金ゼロ）
  - 最大インスタンス数: `2`〜`3`（個人利用の上限設定で課金スパイク防止）
  - リクエストタイムアウト: `60s`〜`120s`（スクレイピング・Gemini推論の応答時間を考慮）
  - 環境変数: `GCS_BUCKET_NAME`, `GCS_STATE_OBJECT`（例: `toto-edge/state.json`）を設定
- [x] **個人専用アクセス制御の適用**:
  - スマホ/PC両対応・追加コスト0円のアプリ側パスフレーズ認証ミドルウェア（`middleware.ts` + `/login` + `/api/auth`）で保護

#### CI/CD & 運用監視（GitHub Actions）
- [x] **GitHub Actions CI/CD パイプライン構築**:
  - **認証方式**: GCP Workload Identity Federation (WIF) によるキーレス認証（長期サービスアカウント鍵を発行しない）
  - **CI (`.github/workflows/ci.yml`)**: PR / push 時に `npm run lint` → `npm run typecheck` → `npm run test:coverage` を実行
  - **CD (`.github/workflows/deploy.yml`)**: `main` マージ時（CI 通過後）に `Docker build & push (Artifact Registry)` → `Cloud Run deploy` を自動実行（手順書: `docs/gcp-deploy.md`）
- [x] **監視・コスト管理**:
  - Cloud Logging 互換の構造化エラーログヘルパー（`lib/logger.ts`）を追加し、`/api/storage` へ適用
  - GCS バケットへライフサイクルルール（最新30世代超または90日超の非現行バージョン自動削除）を設定
  - GCP Billing Budget（`toto-adaptive` 対象・月額 1,000円 / 50%・90%・100% 閾値アラート）を設定

### 3.2 Phase 2: 自動化拡張（`BACKLOG.md` へ移管・後回し）
- [ ] **定期自動スクレイピング ＆ GCS 自動更新** → `BACKLOG.md` 管理
- [ ] **ファイル粒度の分割（必要時）** → `BACKLOG.md` 管理

---

## 4. 推奨ロードマップ

```mermaid
flowchart LR
    S1["Step 1: UT基盤 & コアテスト整備"] --> S2["Step 2: Cloud Run + GCS デプロイ & CI/CD"]
    S2 --> S3["Step 3: リファクタリング & 機能改善"]
    S3 --> S4["Step 4: 自動化拡張 (任意)"]
```

| ステップ | 主なマイルストーン | 完了条件（Definition of Done） |
| :--- | :--- | :--- |
| **Step 1: UT基盤整備** | Vitest 導入、エンジン・スクレイパー・AI API（セキュリティ含む）・状態遷移/不変性テストの作成 | `npm test` / `npm run typecheck` / `npm run lint` がすべてグリーンで実行可能 |
| **Step 2: GCP 初版デプロイ** | `/api/health`・`/api/storage` (GCS) 追加、Artifact Registry・GCS・Secret Manager・Cloud Run・個人アクセス制御・CI/CD 構築 | `main` へのマージでテスト通過後に Cloud Run へ自動デプロイされ、PC/スマホから認証付きで GCS 永続化が動作 |
| **Step 3: 不具合修正 & 機能改善** | 過去予想上書き防止・表示回保持のバグ修正、肥大化ファイル分割、Baselineデフォルト非表示＋xG/被xGA参考データ表示、マーク手動変更、投票済み予想の保存・答え合わせ・Adaptive反映、AI/スクレイパー強化 | 再現テスト・各機能UTが追加され、CI通過後に Cloud Run へ反映済み |
| **Step 4: 自動化拡張（任意）** | Cloud Scheduler による定期スクレイピング＆GCS自動更新 | 要件確定後に別途詳細設計 |
