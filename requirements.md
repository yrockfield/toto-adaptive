コーディングエージェント（Cursor, Claude Code, Devin等）にそのまま渡して最初から実装を開始できる、**統合版の製品要件定義書（PRD / 仕様書）**を作成しました。

初版の「期待値最適化・配当シミュレーション」と追加要件の「データ永続化・自己学習・A/B比較検証」を完全に統合した決定版ドキュメントです。

---

# 【製品要件定義書】toto / mini toto 期待値最適化＆自己学習型 予想WEBアプリケーション

## 1. プロジェクト概要・目的
* **システム名**: toto Value Predictor & Adaptive Engine（仮称）
* **目的**: 
  toto公式サイトの「リアルタイム投票率・販売額」とサッカー戦術指標「ゴール期待値（xG）」を突合し、**市場の過剰人気（歪み）を突くプラス期待値の買い目を予算内で自動生成**する。
* **最大の特徴（独自エンジン）**:
  過去の予想と結果をローカルストレージ（IndexedDB）に蓄積し、**「学習なし（ベースライン）」と「学習あり（過去実績補正モデル）」を並べてA/B比較表示**する。使うほどチーム固有の決定力バイアスや市場の歪み成功率がキャリブレーションされ、精度が成長する。

---

## 2. 推奨技術スタック
* **Frontend**: Next.js 14+ (App Router), TypeScript, Tailwind CSS, shadcn/ui
* **Charts / 可視化**: Recharts（的中率・回収率推移グラフ用）
* **Storage / DB**: Dexie.js (IndexedDBラッパー / クライアント完結・認証不要)
  * ※バックアップ・移行用に「JSONエクスポート/インポート機能」を必装
* **Scraping / Data Fetching**: 
  * Phase 1: モックJSON + 手動入力
  * Phase 2: Next.js Route Handlers (Playwright / Cheerio) による公式サイト自動スクレイピング

---

## 3. データモデル定義（TypeScript型定義）

アプリの基盤となるデータ構造です。

```typescript
// --- 試合単体のデータ ---
export interface MatchData {
  matchIndex: number;            // 1〜13
  homeTeam: string;
  awayTeam: string;
  matchDateTime: string;
  
  // スタッツ特徴量
  features: {
    marketVoteRate: [number, number, number]; // 公式投票率 [1(勝), 0(分), 2(負)] (合計100)
    homeXg: number;                          // ホームの直近ゴール期待値
    awayXg: number;                          // アウェイの直近ゴール期待値
    homeXga: number;                         // ホームの被ゴール期待値
    awayXga: number;                         // アウェイの被ゴール期待値
  };

  // 試合結果（確定後に格納）
  actual?: {
    score: string;               // 例: "2-1"
    result: "1" | "0" | "2";     // 確定結果
  };
}

// --- 予測結果モデル ---
export interface ModelPrediction {
  modelType: "baseline" | "adaptive";
  probabilities: [number, number, number]; // 算出勝率 [prob_1, prob_0, prob_2]
  recommendedMarks: ("1" | "0" | "2")[];   // 推奨マーク（シングル: 1つ、マルチ: 2〜3つ）
  edgeRatio: number;                       // 期待値倍率 (Model Prob / Market Rate)
  analysisReason: string;                  // 判定理由（「長崎過剰人気」「ドロー妙味」等）
  appliedCorrections?: string[];           // Adaptiveのみ適用されたバイアス補正内容
}

// --- 開催回ごとの全体レコード（ストレージ保存単位） ---
export interface RoundRecord {
  id: string;                              // 例: "round-1670-toto"
  roundNo: number;                         // 開催回号 (例: 1670)
  lotteryType: "toto" | "mini_a" | "mini_b";
  createdAt: string;
  salesAmount: number;                     // 当該回の販売金額（円）
  carryOver: number;                       // キャリーオーバー額（円）
  deadline: string;

  matches: (MatchData & {
    baseline: ModelPrediction;
    adaptive: ModelPrediction;
  })[];

  // 買い目生成結果
  budget: number;
  baselineCombinations: string[][];        // 生成された全組み合わせ (16通り等)
  adaptiveCombinations: string[][];
  
  // 理論配当レンジ
  baselineEstDividend: { min: number; median: number; max: number };
  adaptiveEstDividend: { min: number; median: number; max: number };

  // 確定後実績サマリー
  isSettled: boolean;                      // 試合結果確定済みフラグ
  baselineHitCount?: number;               // 的中試合数 (0〜13)
  adaptiveHitCount?: number;
  actualPayout?: number;                   // 実際の払戻金（円）
}
```

---

## 4. 外部データ収集仕様

### A. totoオフィシャルサイト
* **取得先**: スポーツくじオフィシャルサイト（各回の販売・投票速報ページ）
* **収集項目**: 
  * `roundNo`, `salesAmount`, `carryOver`, `deadline`
  * 13試合の対戦カード、枠番、最新の支持率パーセンテージ（`[1, 0, 2]`）
  * 確定結果（開催終了後の各試合スコア、1・0・2、1等〜3等の当せん金）

### B. 戦術スタッツ（xG・守備指標）
* **取得先**: FootyStats, Football LAB, Sofascore
* **収集項目**:
  * 直近5試合のチーム別 平均得点期待値（xG）、被ゴール期待値（xGA）

---

## 5. 予測＆自己学習アルゴリズム仕様

### Engine 1: Baseline（学習なし・基本エンジン）
1. **推定勝率（$P_{\text{model}}$）の算出**:
   * ホーム・アウェイのxG、xGAからポアソン分布ベース（または簡易回帰モデル）で理論勝率 $[P_1, P_0, P_2]$ を算出。
2. **市場の歪み（Gap）と妙味（Edge）の判定**:
   * $\text{Gap}(m) = P_{\text{model}}(m) - P_{\text{market}}(m)$
   * $\text{Edge}(m) = \frac{P_{\text{model}}(m)}{P_{\text{market}}(m)}$
   * **過剰人気判定**: $P_{\text{market}} \ge 45\%$ かつ $\text{Edge} \le 0.85$ $\rightarrow$ **外し候補**
   * **妙味判定**: $\text{Edge} \ge 1.15$ かつ $\text{Gap} \ge +5\%$ $\rightarrow$ **積極採用**

### Engine 2: Adaptive（自己学習・フィードバック補正エンジン）
過去の `RoundRecord` の蓄積データを元に、以下の3重フィードバックを適用して $P_{\text{adaptive}}$ を生成する：

1. **チーム別決定力バイアス（Residual Bias）補正**:
   * 過去データから各チームの「実績ゴール数 − 予測xG」の平均残差を算出。
   * 例：「シュートは打つが枠外が多いチーム」はxGを下方補正、「個の力で枠外から決めるFWがいるチーム」は上方補正。
2. **市場Gap成功率のキャリブレーション**:
   * 過去に「過剰人気の逆張り」が実際に的中した割合を追跡。
   * 逆張りの勝率が実績値で低い場合、逆張り発動の閾値を厳格化（過度な大穴狙いを抑制）。
3. **ベイズ動的重み付け**:
   * 直近3〜5回で「xG重視」と「投票率重視」のどちらが的中しているかを評価し、アンサンブル重みを自動調整。

### Engine 3: 予算内マルチ最適化ロジック（ナップサック展開）
1. ユーザー設定の予算 $B$ に対し、最大口数 $N = \lfloor B / 100 \rfloor$ を計算。
2. $2^d \times 3^t \le N$ を満たすダブル枠数 $d$、トリプル枠数 $t$ を決定（例: 2,000円 $\rightarrow 2^4 = 16$ 口）。
3. **枠選定優先度**:
   * ① 過剰人気チームがあり、逆張り2択が有効な試合（ダブル優先）
   * ② xGが拮抗し、ドロー確率が30%以上の試合（[1,0] または [0,2] ダブル）
   * ③ 地力・xG差が極めて大きい試合（勝率60%以上）はシングル1点固定で予算を節約。

### Engine 4: 理論配当金シミュレーション
* 当該買い目 $k$ の推定投票シェア: $P(k) = \prod_{i=1}^{M} P_{\text{market}}(i, m_i)$
* toto 1等の理論配当金:
  $$\text{Dividend}_{1\text{st}} = \frac{\text{推定総売上} \times 0.35 + \text{キャリーオーバー}}{\text{推定総売上} \times P(k)}$$
* mini toto 1等の理論配当金:
  $$\text{Dividend}_{\text{mini}} = \frac{\text{推定総売上} \times 0.50}{\text{推定総売上} \times P(k)} = \frac{0.50}{P(k)}$$

---

## 6. UI / UX 画面設計仕様

### 画面1: メイン予想＆A/B比較ダッシュボード (`/`)
* **上部コントロールバー**:
  * くじ種（toto / mini toto A / mini toto B）、開催回号、予算スライダー（1,000円〜10,000円、デフォルト2,000円）、戦略スタイル（本命 / バランス / 大穴）。
  * 「現在の学習蓄積: ◯回分」バッジ ＋ 再学習実行ボタン。
* **中央メイン領域: A/B Side-by-Side 比較カード**:
  * **左カラム（🔵 モデルA: Baseline）**:
    * 過去データ未参照の統計直球予想。
    * 買い目マーク、想定配当レンジ（例: 50万〜200万円）。
  * **右カラム（🟣 モデルB: Adaptive 自己学習）**:
    * 過去の決定力残差・Gap成功率を補正した独自予想。
    * 補正された箇所にバッジ表示（例: 「★長崎の過剰人気を排除」「★福岡の堅守補正」）。
    * 想定配当レンジ（例: 170万〜1,800万円）。
* **下部: 13試合分析詳細テーブル**:
  * 枠番、対戦カード、推定xG、最新投票率、各モデルの推奨マーク、乖離度（Gap）。
* **下部: マークシート用ワンクリックコピー**:
  * 公式サイトの購入画面にそのまま入力できるテキスト出力ボックス。

### 画面2: 結果入力・答え合わせモーダル (`/settle`)
* 試合終了後に結果（各試合のスコア・1/0/2）を入力する画面。
* 「公式結果を自動取得」ボタン（スクレイピング）、または手動クリックによる1・0・2入力。
* 保存ボタンを押すと、モデルA・B双方の「的中数」「配当獲得有無」が計算され、IndexedDBの過去実績データベースを更新。

### 画面3: 成長トラッカー・精度検証ページ (`/analytics`)
* **累計的中率・回収率カード**:
  * Baseline vs Adaptive の比較（例: 的中率 58% vs 67%、回収率 45% vs 142%）。
* **推移グラフ（Recharts）**:
  * 回号ごとの的中試合数推移（折れ線グラフ：Baseline vs Adaptive）。
  * 累計投資額 vs 累計払戻金の推移。
* **データ管理エリア**:
  * 「IndexedDBデータをJSONでバックアップ（Export）」「JSON復元（Import）」「初期化」。

---

## 7. コーディングエージェントへの実装タスク指示

以下のフェーズ順で実装を進めてください。

### Phase 1: データ層・ストレージ基盤の実装
1. `types/toto.ts` に上記データモデルを定義。
2. `lib/db.ts` に Dexie.js を導入し、`RoundRecord` を読み書きするRepository関数を作成。
3. JSONエクスポート・インポートのユーティリティ関数を実装。

### Phase 2: コア計算エンジンの実装
1. `lib/engines/baseline.ts`:
   * xGと投票率から勝率・Gap・Edgeを計算し、予算内での組み合わせ最適化（マルチ展開）を行うロジック。
   * 理論配当金計算関数の実装。
2. `lib/engines/adaptive.ts`:
   * IndexedDB内の過去レコードから「チーム別xG残差」および「Gap成功実績」を集計・学習し、胜率確率を補正して買い目を生成するロジック。

### Phase 3: フロントエンドUI構築
1. `components/PredictionCard.tsx`: BaselineとAdaptiveを左右並列で比較表示するカード。
2. `components/MatchAnalysisTable.tsx`: 13試合のxG・投票率・判定バッジの一覧テーブル。
3. `components/ResultModal.tsx`: 確定結果の入力と答え合わせトリガー。
4. `app/analytics/page.tsx`: Rechartsを用いた成長トラッカーダッシュボード。

### Phase 4: データ連携・モック
1. 第1670回の実データ（先ほど分析した13試合の投票率・xGデータ）を初期シードデータ（Mock）として投入し、初回起動時から即座に動作・検証できるようにする。