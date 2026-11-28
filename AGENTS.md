# AGENTS.md — Antigravity 常時適用ルール (Always-On Rules)

## 1. セキュリティ・APIキーおよび認証情報の取り扱い（最重要・絶対厳守）
- **APIキーやトークン等の機密情報をURLのGETクエリパラメータ（`?apiKey=...`、`?key=...`、`?token=...` 等）に含めて送信することは絶対禁止。**
  - URLクエリパラメータに含めると、ブラウザ履歴、Next.jsサーバーのアクセスログ、プロキシログ、エラーレポート等に平文で記録・漏洩するため、いかなる場合も使用してはならない。
- **フロントエンド ⇔ バックエンド（Route Handler / API）間**:
  - 必ず **HTTPリクエストヘッダー**（例: `x-gemini-api-key`、`Authorization: Bearer ...`）または `POST` リクエストボディ経由で送信すること。
  - `GET` リクエストで認証情報・APIキーが必要な場合も、URLクエリには絶対に入れず、必ずカスタムリクエストヘッダーを使用すること。
- **バックエンド ⇔ 外部API（Google Gemini API 等）間**:
  - Google Generative Language API (`generativelanguage.googleapis.com`) 等を呼び出す際も、URL末尾の `?key=...` は使用せず、必ず公式推奨の **`x-goog-api-key` HTTPヘッダー**（または `Authorization` ヘッダー）で送信すること。
  - Google公式SDK（`@google/genai` 等）またはサーバーサイド環境変数（`process.env.GEMINI_API_KEY`）を優先して使用すること。

## 2. プロジェクト固有の設計・UIルール（totoEdge AI）
- **ナビゲーションの一貫性**:
  - 全ページ（`/`、`/settle`、`/analytics`）の右上ナビゲーションバー（`components/Navbar.tsx`）は、常に同一のボタン構成・並び順・デザインを維持すること。
- **開催回と「くじ種別」の整合性**:
  - `totoGOAL3` 単独開催回（第1666回・第1671回など、13試合 `toto` が存在しない回）を選択した際、別開催回（末尾の回など）へ勝手にフォールバックさせないこと。必ず選択中の回号の `GOAL3` データを表示すること。
  - 未開催・結果未発表の開催回に対して、ダミーの試合結果やスコア（`0-0` や `1-0` など）を自動生成・初期表示しないこと。
- **試合別テーブル (`MatchAnalysisTable.tsx`)**:
  - 横スクロールが発生しないよう `table-fixed w-full` のコンパクトなレイアウトを維持すること。

