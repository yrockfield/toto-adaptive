コーディングエージェント（Cursor, Claude Code, Devin等）にそのまま渡せる、**「totoGOAL3（得点予想）追加機能要件仕様書」**としてまとめました。

既存のtoto/mini totoの設計にシームレスに組み込める構成になっています。

---

# 【追加要件仕様書】totoGOAL3 予想・期待値最適化モジュール

## 1. モジュール概要
* **対象くじ**: **totoGOAL3**（指定3試合・計6チームの各得点「0」「1」「2」「3点以上」を予想）
* **コア機能**:
  1. チーム別xG（ゴール期待値）から**ポアソン分布**を用いて各得点確率を推計。
  2. 公式投票率（4択）との乖離から**「過大評価スコア・過小評価スコア」**を特定。
  3. **totoGOAL3固有の配当ルール（1等原資30%・2等原資20%）**に準拠した高精度な予想配当シミュレーション。
  4. 予算内マルチ展開（例：800円・8口、1,600円・16口）の自動生成。

---

## 2. データモデル拡張（TypeScript型定義）

既存の型定義に以下を追加・拡張します。

```typescript
// くじ種別に goal3 を追加
export type LotteryType = "toto" | "mini_a" | "mini_b" | "goal3";

// totoGOAL3用の得点選択肢
export type GoalScorePick = 0 | 1 | 2 | 3; // 3は「3点以上」

// チーム単体のスタッツ・投票データ
export interface Goal3TeamData {
  teamName: string;
  isHome: boolean;
  lambdaXg: number;                          // チームの推定ゴール期待値 (λ)
  marketVoteRates: [number, number, number, number]; // [0点率, 1点率, 2点率, 3点以上率] (%)
  modelProbabilities: [number, number, number, number]; // ポアソン分布から算出した確率 (%)
  recommendedPicks: GoalScorePick[];         // 推奨マーク (例: [1, 0])
  actualScore?: number;                      // 確定後実績 (0, 1, 2, 3)
}

// 1試合（2チーム）のデータ
export interface Goal3MatchData {
  matchIndex: number;                        // 1〜3
  homeTeam: Goal3TeamData;
  awayTeam: Goal3TeamData;
  matchDateTime: string;
}

// totoGOAL3 のレコード定義
export interface Goal3RoundRecord {
  id: string;                                // 例: "round-1670-goal3"
  roundNo: number;
  lotteryType: "goal3";
  salesAmount: number;                       // 売上金額 (円)
  carryOver: number;                         // キャリーオーバー額 (円)
  deadline: string;
  matches: [Goal3MatchData, Goal3MatchData, Goal3MatchData]; // 3試合固定
  
  // 生成された買い目
  budget: number;
  combinations: GoalScorePick[][];           // 各買い目 [清水, 東京V, 福岡, 長崎, 柏, 川崎] (長さ6の配列)
  
  // 理論配当シミュレーション結果
  estDividends: {
    firstPrize: { min: number; median: number; max: number }; // 1等 (6チーム全的中)
    secondPrize: { min: number; median: number; max: number }; // 2等 (1チーム外れ)
  };

  isSettled: boolean;
  actualFirstPayout?: number;                // 確定1等配当
  actualSecondPayout?: number;               // 確定2等配当
}
```

---

## 3. 計算アルゴリズム仕様（totoGOAL3固有ロジック）

### ① ポアソン分布による得点確率モデル
サッカーの得点は平均得点率 $\lambda$（ゴール期待値 xG）のポアソン分布に従うと仮定して算出します。

$$P(X = k) = \frac{\lambda^k e^{-\lambda}}{k!}$$

* **0点**: $P(0) = e^{-\lambda}$
* **1点**: $P(1) = \lambda e^{-\lambda}$
* **2点**: $P(2) = \frac{\lambda^2 e^{-\lambda}}{2}$
* **3点以上**: $P(3+) = 1 - (P(0) + P(1) + P(2))$

> **対戦相手の守備力による $\lambda$ の補正**:
> $$\lambda_{\text{home}} = \text{homeXg} \times \left( \frac{\text{awayXga}}{\text{リーグ平均被xG}} \right)$$

### ② 市場の歪み（Gap）判定
4つの得点枠（0, 1, 2, 3+）それぞれについて：
* **過剰人気（外し候補）**: 市場投票率 $\ge 35\%$ かつ $\frac{\text{モデル確率}}{\text{市場投票率}} \le 0.80$
* **高妙味（狙い目）**: $\frac{\text{モデル確率}}{\text{市場投票率}} \ge 1.20$（市場が軽視しているスコア）

### ③ 予算内マルチ最適化（4口、8口、16口）
ユーザー予算 $B$ に対し、最大口数 $N = \lfloor B / 100 \rfloor$ を設定。
* **800円プラン（8口）**: 2点買い × 3チーム、1点固定 × 3チーム ($2^3 = 8$)
* **1,600円プラン（16口）**: 2点買い × 4チーム、1点固定 × 2チーム ($2^4 = 16$)
* **選定ルール**:
  * 乱打戦が予想される試合（xG合計が2.8以上）の両チームをダブル優先。
  * xGが低く守備が堅いチーム（被xGが低い側）は「0」または「1」のシングル固定で予算を節約。

### ④ 正確な配当シミュレーション数式（重要）
通常のtoto（35%）やmini toto（50%）と異なり、**totoGOAL3は「1等：30%」「2等：20%」**です。

```typescript
export function calcGoal3Payout(
  picks: GoalScorePick[], // 6要素の配列 [1, 1, 1, 0, 2, 1]
  rates: [number, number, number, number][], // 6チーム × 4択の投票率
  salesAmount: number,
  carryOver: number = 0
) {
  // 6チーム分の投票率の積（当該買い目の投票シェア）
  const combinedProb = picks.reduce((acc, score, idx) => {
    return acc * (rates[idx][score] / 100);
  }, 1);

  // 1等原資: 売上の30% (売上50% × 配分割合60%)
  const firstPrizePool = (salesAmount * 0.30) + carryOver;
  const estFirstHits = (salesAmount / 100) * combinedProb;
  const estFirstDividend = estFirstHits < 1 ? firstPrizePool : Math.round(firstPrizePool / estFirstHits);

  // 2等原資: 売上の20% (売上50% × 配分割合40%)
  // ※2等は「いずれか1チームだけ外れた5チーム的中」のパターン
  const secondPrizePool = salesAmount * 0.20;
  // 2等の簡易推計 (1等の約1/5〜1/10程度)
  const estSecondDividend = Math.round(estFirstDividend * 0.12);

  return { estFirstDividend, estSecondDividend, estFirstHits };
}
```

---

## 4. 自己学習エンジン（totoGOAL3専用フィードバック）

過去の `Goal3RoundRecord` を蓄積し、以下の学習を適用します。

1. **チーム別決定力残差の学習**:
   * 「チームAはxGが1.6あるのに過去3回すべて0点または1点」 $\rightarrow$ 決定力不足ペナルティとして $\lambda$ を下方補正。
2. **「3点以上」過剰投票の補正フィルター**:
   * 世間は人気チーム（鹿島・川崎・神戸等）の「3点以上」を過大に買いがちな傾向を学習し、期待値フィルターで弾く。

---

## 5. UI / UX 要件（totoGOAL3専用画面）

### ① 6チーム得点マトリックス入力・表示カード
各チームの「0」「1」「2」「3+」の4つのボタンをグリッド状に配置。
* **ボタン内部の表示**:
  * 選択肢（`0`, `1`, `2`, `3+`）
  * 最新投票率（例: `39.0%`）
  * 推定モデル確率（例: `42.5%`）
  * 妙味バッジ（Edgeが高いスコアに「★妙味」アイコンを表示）

### ② 試合スコアプレビュー表示
チーム単体だけでなく、**「清水 1 - 1 東京V」「柏 2 - 1 川崎F」**のように、対戦カードごとのスコア形式で直感的にプレビューできるトグルスイッチを設置。

### ③ ワンクリックコピーフォーマット
公式サイトの投票画面に入力しやすいフォーマットで出力：
```text
【第1670回 totoGOAL3 買い目 (8口 / 800円)】
[1] 清水:   [  1    ]
[2] 東京V:  [  1    ]
[3] 福岡:   [  1    ]
[4] 長崎:   [ 0 1   ]
[5] 柏:     [    2 3]
[6] 川崎F:  [  1 2  ]
----------------------------
想定配当レンジ: 6.5万円 〜 25万円
```

---

## 6. 実装タスク指示（コーディングエージェント向け）

1. `types/toto.ts` に上記 `Goal3MatchData`, `Goal3RoundRecord` を追加。
2. `lib/engines/poisson.ts` を作成し、ポアソン分布計算と $\lambda$ 補正ロジックを実装。
3. `lib/engines/goal3Dividend.ts` を作成し、**1等30% / 2等20%** ルールに基づく配当計算を実装。
4. `components/Goal3PredictionCard.tsx` を作成し、6チーム分の得点マトリックスおよび試合スコア形式のUIを構築。