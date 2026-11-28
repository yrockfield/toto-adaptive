# プロダクトバックログ (Product Backlog)

## 1. 詳細テーブル上でのインタラクティブなマーク手動変更（toto / mini toto） [優先度: 中 / Step 1 保留分]
* **概要**:
  * `components/MatchAnalysisTable.tsx` の各試合の予想欄にある3枠ボックス（`[1] [0] [2]`）を直接クリックし、AI推奨マークに対してユーザー自身が手動でマークをON/OFF（シングル⇄ダブル⇄トリプル）微調整できる機能。
* **期待される動作**:
  * クリックするたびに `baselineCombinations` / `adaptiveCombinations` を再展開し、購入口数・必要予算・想定1等配当レンジ（min / median / max）・下部ワンクリックコピー欄のテキストをリアルタイムに再計算して IndexedDB に保存する。

