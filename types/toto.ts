export type LotteryType = "toto" | "mini_a" | "mini_b" | "goal3";
export type Mark = "1" | "0" | "2";
export type StrategyStyle = "solid" | "balance" | "value";
export type FormResult = "W" | "D" | "L";
export type PlayStyleTag =
  | "possession"
  | "high_press"
  | "counter"
  | "wing_cross"
  | "set_piece"
  | "low_block"
  | "direct";

export interface TeamTacticalProfile {
  recentForm: FormResult[]; // 直近最大5試合（古い→新しい順、例: ["W","D","L","W","W"]）
  recentGoalsFor?: number;
  recentGoalsAgainst?: number;
  daysSinceLastMatch?: number; // 前戦からの休養日数（中何日）
  expectedFormation: string; // 例: "3-4-2-1", "4-2-3-1"
  playStyleTags: PlayStyleTag[]; // 主要プレイスタイル（最大3つ）
  keyAbsences?: string[]; // 主力欠場・出場停止
  summaryNote?: string;
}

export interface MatchTacticalIntel {
  home: TeamTacticalProfile;
  away: TeamTacticalProfile;
  matchupAdvantage: "home" | "away" | "even";
  matchupScore: number; // -1.0 (アウェイ有利) 〜 +1.0 (ホーム有利)
  drawTendencyDelta?: number; // ミラーゲーム・撤退戦によるドロー傾向補正 (-0.1〜+0.1)
  weatherCondition?: "clear" | "rain" | "heavy_rain" | "windy"; // 天候（雨・強風は総得点λ減）
  competitionContext?: "league" | "cup_1st" | "cup_2nd" | "knockout"; // 大会性質（ルヴァン杯等）
  totalGoalsTempoDelta?: number; // 試合全体の総得点テンポ補正 (-0.15〜+0.15)
  matchupSummary: string;
  source: "gemini-search-grounding" | "local-heuristic" | "api-football";
  fetchedAt: string;
}

// --- 試合単体のデータ ---
export interface MatchData {
  matchIndex: number; // 1〜13 (miniは1〜5)
  homeTeam: string;
  awayTeam: string;
  matchDateTime: string;

  // スタッツ特徴量
  features: {
    marketVoteRate: [number, number, number]; // 公式投票率 [1(勝), 0(分), 2(負)] (合計100)
    homeXg: number; // ホームの直近ゴール期待値
    awayXg: number; // アウェイの直近ゴール期待値
    homeXga: number; // ホームの被ゴール期待値
    awayXga: number; // アウェイの被ゴール期待値
  };

  // 戦術・直近戦績インテル（Phase 1: Gemini Search Grounding / 将来: 外部API併用）
  tacticalIntel?: MatchTacticalIntel;

  // 試合結果（確定後に格納）
  actual?: {
    score: string; // 例: "2-1"
    homeGoals?: number;
    awayGoals?: number;
    result: Mark; // 確定結果 "1" | "0" | "2"
  };
}

// --- 予測結果モデル ---
export interface ModelPrediction {
  modelType: "baseline" | "adaptive";
  probabilities: [number, number, number]; // 算出勝率 [prob_1, prob_0, prob_2] (%)
  recommendedMarks: Mark[]; // 推奨マーク（シングル: 1つ、マルチ: 2〜3つ）
  edgeRatio: number; // 最大期待値倍率 (Model Prob / Market Rate)
  maxGap: number; // 最大乖離度 (Model Prob - Market Rate) (% pt)
  tag?: "overpopular" | "value" | "normal";
  analysisReason: string; // 判定理由（「長崎過剰人気」「ドロー妙味」等）
  appliedCorrections?: string[]; // Adaptiveのみ適用されたバイアス補正内容
}

export interface PurchasedPredictionSnapshot {
  purchasedAt: string;
  budget: number;
  mouths: number;
  marksByMatch: Record<number, Mark[]>;
  combinations: Mark[][];
}

export interface PurchasedGoal3Snapshot {
  purchasedAt: string;
  budget: number;
  mouths: number;
  picksBySlot: [
    GoalScorePick[],
    GoalScorePick[],
    GoalScorePick[],
    GoalScorePick[],
    GoalScorePick[],
    GoalScorePick[]
  ];
  combinations: GoalScorePick[][];
}

// --- 開催回ごとの全体レコード（ストレージ保存単位） ---
export interface RoundRecord {
  id: string; // 例: "round-1670-toto"
  roundNo: number; // 開催回号 (例: 1670)
  lotteryType: "toto" | "mini_a" | "mini_b";
  createdAt: string;
  salesAmount: number; // 当該回の販売金額（円）
  carryOver: number; // キャリーオーバー額（円）
  deadline: string;

  matches: (MatchData & {
    baseline: ModelPrediction;
    adaptive: ModelPrediction;
  })[];

  // 買い目生成結果
  budget: number;
  strategyStyle?: StrategyStyle;
  baselineCombinations: Mark[][]; // 生成された全組み合わせ (16通り等)
  adaptiveCombinations: Mark[][];

  // 理論配当レンジ
  baselineEstDividend: { min: number; median: number; max: number };
  adaptiveEstDividend: { min: number; median: number; max: number };

  // 投票済み（購入済み）スナップショット
  isPurchased?: boolean;
  purchasedPrediction?: PurchasedPredictionSnapshot;
  purchasedHitCount?: number;

  // 確定後実績サマリー
  isSettled: boolean; // 試合結果確定済みフラグ
  baselineHitCount?: number; // 的中試合数 (0〜13)
  adaptiveHitCount?: number;
  baselinePayout?: number; // Baselineの仮想払戻金（円）
  actualPayout?: number; // Adaptiveの実際の払戻金（円）

  // AI戦術展望レポート保存用 (toto / mini toto 共通)
  aiCommentary?: string;
  aiCommentaryProvider?: string;
  aiCommentaryUpdatedAt?: string;
}

// ==========================================
// totoGOAL3 追加データモデル定義
// ==========================================

export type GoalScorePick = 0 | 1 | 2 | 3; // 3は「3点以上」

export interface Goal3TeamData {
  teamName: string;
  isHome: boolean;
  rawXg: number; // 直近平均xG
  opponentXga: number; // 対戦相手の被xGA
  lambdaXg: number; // 相手守備力＆残差補正後の推定ゴール期待値 (λ)
  marketVoteRates: [number, number, number, number]; // [0点率, 1点率, 2点率, 3点以上率] (%)
  baselineProbabilities: [number, number, number, number]; // ポアソン分布確率 (%)
  modelProbabilities: [number, number, number, number]; // Adaptive補正後確率 (%)
  baselinePicks: GoalScorePick[];
  recommendedPicks: GoalScorePick[]; // Adaptive推奨マーク (例: [1, 0])
  analysisNote?: string;
  actualScore?: GoalScorePick; // 確定後実績 (0, 1, 2, 3)
}

export interface Goal3MatchData {
  matchIndex: number; // 1〜3
  homeTeam: Goal3TeamData;
  awayTeam: Goal3TeamData;
  matchDateTime: string;
  tacticalIntel?: MatchTacticalIntel;
}

export interface Goal3EvSummary {
  expectedRoi: number; // 期待回収率 (%) (1等 + 2等重複当選含む)
  expectedPayout: number; // 期待払戻金額 (円)
  firstPrizeProb: number; // 1等的中確率 (%)
  secondOrBetterProb: number; // 1等または2等的中確率 (%)
}

export interface Goal3RoundRecord {
  id: string; // 例: "round-1670-goal3"
  roundNo: number;
  lotteryType: "goal3";
  createdAt: string;
  salesAmount: number; // 売上金額 (円)
  carryOver: number; // キャリーオーバー額 (円)
  deadline: string;
  matches: [Goal3MatchData, Goal3MatchData, Goal3MatchData]; // 3試合固定

  // 生成された買い目
  budget: number;
  baselineCombinations: GoalScorePick[][];
  combinations: GoalScorePick[][]; // Adaptive買い目 (長さ6の配列群)

  // 理論配当シミュレーション結果
  baselineEstDividends: {
    firstPrize: { min: number; median: number; max: number };
    secondPrize: { min: number; median: number; max: number };
  };
  estDividends: {
    firstPrize: { min: number; median: number; max: number }; // 1等 (6チーム全的中: 原資30%)
    secondPrize: { min: number; median: number; max: number }; // 2等 (1チーム外れ: 原資20%)
  };
  evSummary?: Goal3EvSummary;

  // 投票済み（購入済み）スナップショット
  isPurchased?: boolean;
  purchasedPrediction?: PurchasedGoal3Snapshot;
  purchasedHitCount?: number;

  isSettled: boolean;
  baselineHitCount?: number; // 0〜6
  adaptiveHitCount?: number; // 0〜6
  actualFirstPayout?: number; // 確定1等配当
  actualSecondPayout?: number; // 確定2等配当

  // AI戦術展望レポート保存用 (totoGOAL3 専用)
  aiCommentary?: string;
  aiCommentaryProvider?: string;
  aiCommentaryUpdatedAt?: string;
}

// --- 自己学習エンジンの集計・学習状態 ---
export interface TeamResidualStat {
  teamName: string;
  matchesCount: number;
  avgGoalResidual: number; // 実績得点 - 予測xG の平均残差
  avgConcededResidual: number; // 実績失点 - 予測被xGA の平均残差 (マイナスなら堅守)
  overpopularTrapCount: number; // 過剰人気で飛んだ回数
}

export interface AdaptiveLearningSummary {
  settledRoundsCount: number;
  totalMatchesAnalyzed: number;
  xgWeight: number; // ベイズアンサンブル重み (xG理論重視度: 0.45〜0.80)
  marketContrarianThreshold: number; // 逆張りEdge発動閾値 (1.10〜1.30)
  contrarianSuccessRate: number; // 過去の逆張り的中率 (%)
  teamResiduals: Record<string, TeamResidualStat>;
}

