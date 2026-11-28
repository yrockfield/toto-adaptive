import {
  Goal3MatchData,
  Goal3RoundRecord,
  GoalScorePick,
  Mark,
  MatchData,
  RoundRecord,
} from "../types/toto";
import {
  learnFromSettledRounds,
  runAdaptiveEngine,
  runGoal3PredictionEngine,
} from "./engines/adaptive";
import { runBaselineEngine } from "./engines/baseline";

export const SEED_DATA_VERSION = "2026-11-13-official-toto-v5";

export interface OfficialMatchSpec {
  matchIndex: number;
  homeTeam: string;
  awayTeam: string;
  matchDateTime: string;
  marketVoteRate: [number, number, number];
  homeXg: number;
  awayXg: number;
  homeXga: number;
  awayXga: number;
  actualScore?: string;
  actualResult?: Mark;
}

export interface OfficialGoal3MatchSpec {
  matchIndex: number;
  matchDateTime: string;
  homeTeam: {
    teamName: string;
    rawXg: number;
    opponentXga: number;
    lambdaXg: number;
    marketVoteRates: [number, number, number, number];
    actualScore?: GoalScorePick;
    analysisNote?: string;
  };
  awayTeam: {
    teamName: string;
    rawXg: number;
    opponentXga: number;
    lambdaXg: number;
    marketVoteRates: [number, number, number, number];
    actualScore?: GoalScorePick;
    analysisNote?: string;
  };
}

export interface OfficialRoundSpec {
  roundNo: number;
  date: string;
  deadline: string;
  isSettledByDefault: boolean;
  salesAmount: number;
  carryOver: number;
  actualPayout: number;
  miniAActualPayout?: number;
  miniBActualPayout?: number;
  matches: OfficialMatchSpec[];
  goal3?: {
    salesAmount: number;
    carryOver: number;
    actualFirstPayout: number;
    actualSecondPayout: number;
    matches: [
      OfficialGoal3MatchSpec,
      OfficialGoal3MatchSpec,
      OfficialGoal3MatchSpec
    ];
  };
}

/**
 * スポーツくじ公式 (toto-dream.com) の実際の開催回・対戦カード・最終投票率・試合結果・当せん金データ
 * 対象: 第1660回, 第1663回, 第1664回, 第1665回, 第1666回(GOAL3), 第1668回, 第1669回, 第1670回, 第1671回(GOAL3), 第1672回
 */
export const OFFICIAL_ROUNDS_CATALOG: Record<number, OfficialRoundSpec> = {
  1660: {
    roundNo: 1660,
    date: "2026-10-11",
    deadline: "2026-10-11 13:50",
    isSettledByDefault: true,
    salesAmount: 412000000,
    carryOver: 0,
    actualPayout: 4820000,
    matches: [
      { matchIndex: 1, homeTeam: "C大阪", awayTeam: "横浜FM", matchDateTime: "2026-10-11 14:00", marketVoteRate: [38.5, 25.1, 36.4], homeXg: 1.38, awayXg: 1.41, homeXga: 1.18, awayXga: 1.24, actualScore: "0-0", actualResult: "0" },
      { matchIndex: 2, homeTeam: "FC東京", awayTeam: "浦和", matchDateTime: "2026-10-11 14:00", marketVoteRate: [41.2, 26.5, 32.3], homeXg: 1.56, awayXg: 1.18, homeXga: 1.10, awayXga: 1.28, actualScore: "3-0", actualResult: "1" },
      { matchIndex: 3, homeTeam: "福岡", awayTeam: "岡山", matchDateTime: "2026-10-11 14:00", marketVoteRate: [44.8, 28.4, 26.8], homeXg: 1.34, awayXg: 1.09, homeXga: 0.96, awayXga: 1.15, actualScore: "2-1", actualResult: "1" },
      { matchIndex: 4, homeTeam: "千葉", awayTeam: "長崎", matchDateTime: "2026-10-11 14:00", marketVoteRate: [39.2, 27.6, 33.2], homeXg: 1.35, awayXg: 1.32, homeXga: 1.14, awayXga: 1.18, actualScore: "1-1", actualResult: "0" },
      { matchIndex: 5, homeTeam: "水戸", awayTeam: "清水", matchDateTime: "2026-10-11 14:00", marketVoteRate: [21.4, 24.1, 54.5], homeXg: 1.08, awayXg: 1.52, homeXga: 1.36, awayXga: 1.04, actualScore: "1-2", actualResult: "2" },
      { matchIndex: 6, homeTeam: "京都", awayTeam: "町田", matchDateTime: "2026-10-11 15:00", marketVoteRate: [28.6, 25.4, 46.0], homeXg: 1.12, awayXg: 1.48, homeXga: 1.22, awayXga: 0.92, actualScore: "0-1", actualResult: "2" },
      { matchIndex: 7, homeTeam: "東京V", awayTeam: "広島", matchDateTime: "2026-10-11 15:00", marketVoteRate: [22.5, 23.8, 53.7], homeXg: 1.06, awayXg: 1.68, homeXga: 1.30, awayXga: 0.90, actualScore: "0-2", actualResult: "2" },
      { matchIndex: 8, homeTeam: "川崎F", awayTeam: "名古屋", matchDateTime: "2026-10-11 15:00", marketVoteRate: [52.4, 22.8, 24.8], homeXg: 1.44, awayXg: 1.38, homeXga: 1.35, awayXga: 1.16, actualScore: "1-2", actualResult: "2" },
      { matchIndex: 9, homeTeam: "甲府", awayTeam: "栃木C", matchDateTime: "2026-10-11 16:00", marketVoteRate: [56.2, 23.5, 20.3], homeXg: 1.54, awayXg: 1.12, homeXga: 1.18, awayXga: 1.38, actualScore: "2-1", actualResult: "1" },
      { matchIndex: 10, homeTeam: "鳥栖", awayTeam: "藤枝", matchDateTime: "2026-10-11 16:00", marketVoteRate: [58.0, 22.4, 19.6], homeXg: 1.58, awayXg: 1.05, homeXga: 1.08, awayXga: 1.42, actualScore: "1-0", actualResult: "1" },
      { matchIndex: 11, homeTeam: "徳島", awayTeam: "今治", matchDateTime: "2026-10-11 16:00", marketVoteRate: [48.5, 26.2, 25.3], homeXg: 1.26, awayXg: 1.34, homeXga: 1.24, awayXga: 1.18, actualScore: "1-2", actualResult: "2" },
      { matchIndex: 12, homeTeam: "山形", awayTeam: "仙台", matchDateTime: "2026-10-11 16:00", marketVoteRate: [42.1, 28.0, 29.9], homeXg: 1.22, awayXg: 1.31, homeXga: 1.16, awayXga: 1.06, actualScore: "0-1", actualResult: "2" },
      { matchIndex: 13, homeTeam: "いわき", awayTeam: "秋田", matchDateTime: "2026-10-11 16:00", marketVoteRate: [49.8, 27.2, 23.0], homeXg: 1.42, awayXg: 0.98, homeXga: 1.04, awayXga: 1.18, actualScore: "1-0", actualResult: "1" },
    ],
    goal3: {
      salesAmount: 34000000,
      carryOver: 0,
      actualFirstPayout: 262010,
      actualSecondPayout: 8460,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-10-11 14:00",
          homeTeam: { teamName: "C大阪", rawXg: 1.38, opponentXga: 1.24, lambdaXg: 1.22, marketVoteRates: [24.0, 38.0, 25.0, 13.0], actualScore: 0 },
          awayTeam: { teamName: "横浜FM", rawXg: 1.41, opponentXga: 1.18, lambdaXg: 1.20, marketVoteRates: [23.0, 37.0, 26.0, 14.0], actualScore: 0 },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-10-11 14:00",
          homeTeam: { teamName: "FC東京", rawXg: 1.56, opponentXga: 1.28, lambdaXg: 1.48, marketVoteRates: [21.0, 36.0, 27.0, 16.0], actualScore: 3 },
          awayTeam: { teamName: "浦和", rawXg: 1.18, opponentXga: 1.10, lambdaXg: 1.04, marketVoteRates: [28.0, 39.0, 22.0, 11.0], actualScore: 0 },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-10-11 14:00",
          homeTeam: { teamName: "福岡", rawXg: 1.34, opponentXga: 1.15, lambdaXg: 1.26, marketVoteRates: [25.0, 39.0, 24.0, 12.0], actualScore: 2 },
          awayTeam: { teamName: "岡山", rawXg: 1.09, opponentXga: 0.96, lambdaXg: 0.98, marketVoteRates: [31.0, 39.0, 20.0, 10.0], actualScore: 1 },
        },
      ],
    },
  },

  1663: {
    roundNo: 1663,
    date: "2026-10-18",
    deadline: "2026-10-18 13:50",
    isSettledByDefault: true,
    salesAmount: 448000000,
    carryOver: 20968535,
    actualPayout: 10633740,
    matches: [
      { matchIndex: 1, homeTeam: "清水", awayTeam: "G大阪", matchDateTime: "2026-10-18 14:00", marketVoteRate: [45.77, 25.82, 28.41], homeXg: 1.36, awayXg: 1.34, homeXga: 1.18, awayXga: 1.14, actualScore: "2-2", actualResult: "0" },
      { matchIndex: 2, homeTeam: "千葉", awayTeam: "横浜FM", matchDateTime: "2026-10-18 14:00", marketVoteRate: [10.31, 14.04, 75.65], homeXg: 1.14, awayXg: 1.42, homeXga: 1.20, awayXga: 1.28, actualScore: "0-0", actualResult: "0" },
      { matchIndex: 3, homeTeam: "東京V", awayTeam: "FC東京", matchDateTime: "2026-10-18 14:00", marketVoteRate: [9.86, 16.65, 73.49], homeXg: 0.96, awayXg: 1.84, homeXga: 1.45, awayXga: 1.02, actualScore: "0-4", actualResult: "2" },
      { matchIndex: 4, homeTeam: "C大阪", awayTeam: "川崎F", matchDateTime: "2026-10-18 14:00", marketVoteRate: [36.13, 28.30, 35.57], homeXg: 1.34, awayXg: 1.62, homeXga: 1.38, awayXga: 1.26, actualScore: "2-4", actualResult: "2" },
      { matchIndex: 5, homeTeam: "鹿島", awayTeam: "長崎", matchDateTime: "2026-10-18 14:00", marketVoteRate: [84.27, 9.42, 6.31], homeXg: 1.92, awayXg: 0.88, homeXga: 0.90, awayXga: 1.54, actualScore: "2-0", actualResult: "1" },
      { matchIndex: 6, homeTeam: "広島", awayTeam: "京都", matchDateTime: "2026-10-18 15:00", marketVoteRate: [80.04, 11.16, 8.80], homeXg: 2.04, awayXg: 0.82, homeXga: 0.86, awayXga: 1.58, actualScore: "3-0", actualResult: "1" },
      { matchIndex: 7, homeTeam: "水戸", awayTeam: "浦和", matchDateTime: "2026-10-18 15:00", marketVoteRate: [18.67, 21.55, 59.78], homeXg: 0.94, awayXg: 1.48, homeXga: 1.38, awayXga: 1.04, actualScore: "0-1", actualResult: "2" },
      { matchIndex: 8, homeTeam: "岡山", awayTeam: "神戸", matchDateTime: "2026-10-18 15:00", marketVoteRate: [17.62, 18.88, 63.50], homeXg: 0.92, awayXg: 1.72, homeXga: 1.42, awayXga: 0.96, actualScore: "0-3", actualResult: "2" },
      { matchIndex: 9, homeTeam: "町田", awayTeam: "福岡", matchDateTime: "2026-10-18 16:00", marketVoteRate: [72.91, 19.25, 7.84], homeXg: 1.78, awayXg: 0.84, homeXga: 0.84, awayXga: 1.38, actualScore: "3-0", actualResult: "1" },
      { matchIndex: 10, homeTeam: "柏", awayTeam: "名古屋", matchDateTime: "2026-10-18 16:00", marketVoteRate: [75.27, 12.63, 12.10], homeXg: 1.42, awayXg: 1.48, homeXga: 1.34, awayXga: 1.18, actualScore: "1-3", actualResult: "2" },
      { matchIndex: 11, homeTeam: "札幌", awayTeam: "秋田", matchDateTime: "2026-10-18 16:00", marketVoteRate: [32.19, 28.03, 39.78], homeXg: 1.46, awayXg: 1.02, homeXga: 1.08, awayXga: 1.24, actualScore: "1-0", actualResult: "1" },
      { matchIndex: 12, homeTeam: "大分", awayTeam: "新潟", matchDateTime: "2026-10-18 16:00", marketVoteRate: [30.55, 30.31, 39.14], homeXg: 1.58, awayXg: 1.16, homeXga: 1.12, awayXga: 1.44, actualScore: "5-1", actualResult: "1" },
      { matchIndex: 13, homeTeam: "今治", awayTeam: "八戸", matchDateTime: "2026-10-18 16:00", marketVoteRate: [63.83, 20.45, 15.72], homeXg: 1.34, awayXg: 1.28, homeXga: 1.26, awayXga: 1.22, actualScore: "3-3", actualResult: "0" },
    ],
    goal3: {
      salesAmount: 35000000,
      carryOver: 0,
      actualFirstPayout: 317030,
      actualSecondPayout: 7210,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-10-18 14:00",
          homeTeam: { teamName: "清水", rawXg: 1.36, opponentXga: 1.14, lambdaXg: 1.28, marketVoteRates: [24.0, 38.0, 25.0, 13.0], actualScore: 2 },
          awayTeam: { teamName: "G大阪", rawXg: 1.34, opponentXga: 1.18, lambdaXg: 1.26, marketVoteRates: [25.0, 38.0, 24.0, 13.0], actualScore: 2 },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-10-18 14:00",
          homeTeam: { teamName: "千葉", rawXg: 1.14, opponentXga: 1.28, lambdaXg: 1.12, marketVoteRates: [31.5, 38.5, 20.5, 9.5], actualScore: 0 },
          awayTeam: { teamName: "横浜FM", rawXg: 1.42, opponentXga: 1.20, lambdaXg: 1.36, marketVoteRates: [18.5, 34.0, 29.5, 18.0], actualScore: 0 },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-10-18 14:00",
          homeTeam: { teamName: "C大阪", rawXg: 1.34, opponentXga: 1.26, lambdaXg: 1.32, marketVoteRates: [23.0, 37.0, 26.0, 14.0], actualScore: 2 },
          awayTeam: { teamName: "川崎F", rawXg: 1.62, opponentXga: 1.38, lambdaXg: 1.54, marketVoteRates: [19.0, 34.0, 28.0, 19.0], actualScore: 3 },
        },
      ],
    },
  },

  1664: {
    roundNo: 1664,
    date: "2026-10-21",
    deadline: "2026-10-21 18:50",
    isSettledByDefault: true,
    salesAmount: 386000000,
    carryOver: 0,
    actualPayout: 0, // 1等該当なし・キャリーオーバー約3,000万円発生
    matches: [
      { matchIndex: 1, homeTeam: "横浜FM", awayTeam: "東京V", matchDateTime: "2026-10-21 19:00", marketVoteRate: [77.21, 14.87, 7.92], homeXg: 1.48, awayXg: 1.36, homeXga: 1.34, awayXga: 1.18, actualScore: "2-2", actualResult: "0" },
      { matchIndex: 2, homeTeam: "京都", awayTeam: "鹿島", matchDateTime: "2026-10-21 19:00", marketVoteRate: [10.27, 16.22, 73.51], homeXg: 1.34, awayXg: 1.42, homeXga: 1.22, awayXga: 1.16, actualScore: "2-2", actualResult: "0" },
      { matchIndex: 3, homeTeam: "長崎", awayTeam: "広島", matchDateTime: "2026-10-21 19:00", marketVoteRate: [7.06, 9.48, 83.46], homeXg: 1.52, awayXg: 1.34, homeXga: 1.16, awayXga: 1.28, actualScore: "4-0", actualResult: "1" },
      { matchIndex: 4, homeTeam: "FC東京", awayTeam: "柏", matchDateTime: "2026-10-21 19:00", marketVoteRate: [47.56, 22.89, 29.55], homeXg: 1.24, awayXg: 1.22, homeXga: 1.08, awayXga: 1.12, actualScore: "0-0", actualResult: "0" },
      { matchIndex: 5, homeTeam: "名古屋", awayTeam: "C大阪", matchDateTime: "2026-10-21 19:00", marketVoteRate: [57.90, 21.67, 20.43], homeXg: 1.28, awayXg: 1.24, homeXga: 1.14, awayXga: 1.18, actualScore: "1-1", actualResult: "0" },
      { matchIndex: 6, homeTeam: "清水", awayTeam: "町田", matchDateTime: "2026-10-21 19:00", marketVoteRate: [14.04, 20.25, 65.71], homeXg: 0.92, awayXg: 1.88, homeXga: 1.56, awayXga: 0.88, actualScore: "0-5", actualResult: "2" },
      { matchIndex: 7, homeTeam: "岡山", awayTeam: "水戸", matchDateTime: "2026-10-21 19:00", marketVoteRate: [55.19, 27.85, 16.96], homeXg: 1.52, awayXg: 0.88, homeXga: 0.94, awayXga: 1.42, actualScore: "2-0", actualResult: "1" },
      { matchIndex: 8, homeTeam: "福岡", awayTeam: "G大阪", matchDateTime: "2026-10-21 19:00", marketVoteRate: [32.77, 29.80, 37.43], homeXg: 1.12, awayXg: 1.46, homeXga: 1.24, awayXga: 1.06, actualScore: "1-2", actualResult: "2" },
      { matchIndex: 9, homeTeam: "浦和", awayTeam: "千葉", matchDateTime: "2026-10-21 19:00", marketVoteRate: [79.51, 11.87, 8.62], homeXg: 1.82, awayXg: 1.18, homeXga: 1.12, awayXga: 1.48, actualScore: "3-2", actualResult: "1" },
      { matchIndex: 10, homeTeam: "川崎F", awayTeam: "神戸", matchDateTime: "2026-10-21 19:00", marketVoteRate: [29.88, 22.36, 47.76], homeXg: 1.58, awayXg: 1.28, homeXga: 1.18, awayXga: 1.32, actualScore: "2-1", actualResult: "1" },
      { matchIndex: 11, homeTeam: "仙台", awayTeam: "今治", matchDateTime: "2026-10-21 19:00", marketVoteRate: [77.03, 13.70, 9.27], homeXg: 1.78, awayXg: 1.04, homeXga: 1.02, awayXga: 1.48, actualScore: "3-1", actualResult: "1" },
      { matchIndex: 12, homeTeam: "徳島", awayTeam: "八戸", matchDateTime: "2026-10-21 19:00", marketVoteRate: [62.78, 22.75, 14.47], homeXg: 1.16, awayXg: 1.32, homeXga: 1.28, awayXga: 1.08, actualScore: "0-1", actualResult: "2" },
      { matchIndex: 13, homeTeam: "宮崎", awayTeam: "秋田", matchDateTime: "2026-10-21 19:00", marketVoteRate: [50.03, 30.72, 19.25], homeXg: 1.56, awayXg: 1.04, homeXga: 1.06, awayXga: 1.36, actualScore: "2-1", actualResult: "1" },
    ],
    goal3: {
      salesAmount: 36500000,
      carryOver: 0,
      actualFirstPayout: 1004800,
      actualSecondPayout: 22780,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-10-21 19:00",
          homeTeam: { teamName: "横浜FM", rawXg: 1.48, opponentXga: 1.18, lambdaXg: 1.42, marketVoteRates: [16.5, 34.2, 29.8, 19.5], actualScore: 2 },
          awayTeam: { teamName: "東京V", rawXg: 1.36, opponentXga: 1.34, lambdaXg: 1.28, marketVoteRates: [34.0, 39.5, 18.5, 8.0], actualScore: 2 },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-10-21 19:00",
          homeTeam: { teamName: "京都", rawXg: 1.34, opponentXga: 1.16, lambdaXg: 1.26, marketVoteRates: [35.2, 39.8, 17.8, 7.2], actualScore: 2 },
          awayTeam: { teamName: "鹿島", rawXg: 1.42, opponentXga: 1.22, lambdaXg: 1.36, marketVoteRates: [15.8, 33.4, 30.6, 20.2], actualScore: 2 },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-10-21 19:00",
          homeTeam: { teamName: "長崎", rawXg: 1.52, opponentXga: 1.28, lambdaXg: 1.48, marketVoteRates: [38.4, 38.6, 16.2, 6.8], actualScore: 3 },
          awayTeam: { teamName: "広島", rawXg: 1.34, opponentXga: 1.16, lambdaXg: 1.18, marketVoteRates: [13.2, 30.8, 32.5, 23.5], actualScore: 0 },
        },
      ],
    },
  },

  1665: {
    roundNo: 1665,
    date: "2026-10-25",
    deadline: "2026-10-24 13:50",
    isSettledByDefault: true,
    salesAmount: 495000000,
    carryOver: 30120000,
    actualPayout: 73497440,
    matches: [
      { matchIndex: 1, homeTeam: "広島", awayTeam: "清水", matchDateTime: "2026-10-24 14:00", marketVoteRate: [78.82, 13.60, 7.58], homeXg: 2.12, awayXg: 0.78, homeXga: 0.84, awayXga: 1.68, actualScore: "4-0", actualResult: "1" },
      { matchIndex: 2, homeTeam: "鹿島", awayTeam: "柏", matchDateTime: "2026-10-24 14:00", marketVoteRate: [49.68, 24.07, 26.25], homeXg: 1.38, awayXg: 1.64, homeXga: 1.34, awayXga: 1.16, actualScore: "2-3", actualResult: "2" },
      { matchIndex: 3, homeTeam: "神戸", awayTeam: "町田", matchDateTime: "2026-10-24 14:00", marketVoteRate: [31.00, 25.99, 43.01], homeXg: 1.18, awayXg: 1.16, homeXga: 0.96, awayXga: 0.92, actualScore: "0-0", actualResult: "0" },
      { matchIndex: 4, homeTeam: "C大阪", awayTeam: "千葉", matchDateTime: "2026-10-24 14:00", marketVoteRate: [68.78, 19.13, 12.09], homeXg: 1.42, awayXg: 1.34, homeXga: 1.28, awayXga: 1.24, actualScore: "2-2", actualResult: "0" },
      { matchIndex: 5, homeTeam: "FC東京", awayTeam: "水戸", matchDateTime: "2026-10-24 15:00", marketVoteRate: [85.09, 8.67, 6.24], homeXg: 2.24, awayXg: 0.72, homeXga: 0.88, awayXga: 1.76, actualScore: "6-0", actualResult: "1" },
      { matchIndex: 6, homeTeam: "東京V", awayTeam: "福岡", matchDateTime: "2026-10-24 15:00", marketVoteRate: [33.27, 35.17, 31.56], homeXg: 1.54, awayXg: 1.08, homeXga: 1.06, awayXga: 1.32, actualScore: "3-1", actualResult: "1" },
      { matchIndex: 7, homeTeam: "G大阪", awayTeam: "京都", matchDateTime: "2026-10-25 14:00", marketVoteRate: [51.64, 25.01, 23.35], homeXg: 1.32, awayXg: 1.28, homeXga: 1.18, awayXga: 1.22, actualScore: "2-2", actualResult: "0" },
      { matchIndex: 8, homeTeam: "名古屋", awayTeam: "横浜FM", matchDateTime: "2026-10-25 14:00", marketVoteRate: [38.81, 25.56, 35.63], homeXg: 1.28, awayXg: 1.30, homeXga: 1.22, awayXga: 1.26, actualScore: "1-1", actualResult: "0" },
      { matchIndex: 9, homeTeam: "川崎F", awayTeam: "岡山", matchDateTime: "2026-10-25 15:00", marketVoteRate: [71.81, 16.46, 11.73], homeXg: 1.76, awayXg: 1.02, homeXga: 1.08, awayXga: 1.44, actualScore: "2-1", actualResult: "1" },
      { matchIndex: 10, homeTeam: "浦和", awayTeam: "長崎", matchDateTime: "2026-10-25 15:00", marketVoteRate: [67.98, 15.88, 16.14], homeXg: 1.56, awayXg: 0.98, homeXga: 1.02, awayXga: 1.38, actualScore: "1-0", actualResult: "1" },
      { matchIndex: 11, homeTeam: "秋田", awayTeam: "今治", matchDateTime: "2026-10-25 14:00", marketVoteRate: [42.83, 25.59, 31.58], homeXg: 1.38, awayXg: 0.96, homeXga: 0.94, awayXga: 1.26, actualScore: "1-0", actualResult: "1" },
      { matchIndex: 12, homeTeam: "鳥栖", awayTeam: "八戸", matchDateTime: "2026-10-25 14:00", marketVoteRate: [66.32, 18.99, 14.69], homeXg: 1.68, awayXg: 0.86, homeXga: 0.96, awayXga: 1.46, actualScore: "2-0", actualResult: "1" },
      { matchIndex: 13, homeTeam: "富山", awayTeam: "札幌", matchDateTime: "2026-10-25 14:00", marketVoteRate: [57.93, 20.04, 22.03], homeXg: 1.12, awayXg: 1.48, homeXga: 1.36, awayXga: 1.06, actualScore: "0-1", actualResult: "2" },
    ],
    goal3: {
      salesAmount: 38200000,
      carryOver: 0,
      actualFirstPayout: 108380,
      actualSecondPayout: 3830,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-10-24 14:00",
          homeTeam: { teamName: "広島", rawXg: 2.12, opponentXga: 1.68, lambdaXg: 1.96, marketVoteRates: [12.5, 28.5, 32.0, 27.0], actualScore: 3 },
          awayTeam: { teamName: "清水", rawXg: 0.78, opponentXga: 0.84, lambdaXg: 0.76, marketVoteRates: [38.0, 39.0, 16.0, 7.0], actualScore: 0 },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-10-24 14:00",
          homeTeam: { teamName: "鹿島", rawXg: 1.38, opponentXga: 1.16, lambdaXg: 1.34, marketVoteRates: [19.5, 35.5, 28.0, 17.0], actualScore: 2 },
          awayTeam: { teamName: "柏", rawXg: 1.64, opponentXga: 1.34, lambdaXg: 1.58, marketVoteRates: [24.0, 37.0, 25.0, 14.0], actualScore: 3 },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-10-24 14:00",
          homeTeam: { teamName: "神戸", rawXg: 1.18, opponentXga: 0.92, lambdaXg: 1.02, marketVoteRates: [27.5, 38.5, 23.0, 11.0], actualScore: 0 },
          awayTeam: { teamName: "町田", rawXg: 1.16, opponentXga: 0.96, lambdaXg: 1.04, marketVoteRates: [23.0, 37.5, 26.5, 13.0], actualScore: 0 },
        },
      ],
    },
  },

  1666: {
    roundNo: 1666,
    date: "2026-10-28",
    deadline: "2026-10-28 18:50",
    isSettledByDefault: true,
    salesAmount: 0,
    carryOver: 0,
    actualPayout: 0,
    matches: [], // 第1666回はルヴァンカップ対象のtotoGOAL3指定回
    goal3: {
      salesAmount: 36800000,
      carryOver: 0,
      actualFirstPayout: 128670,
      actualSecondPayout: 4400,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-10-28 19:00",
          homeTeam: { teamName: "水戸", rawXg: 1.08, opponentXga: 1.22, lambdaXg: 1.06, marketVoteRates: [35.32, 37.65, 18.47, 8.56], actualScore: 1 },
          awayTeam: { teamName: "C大阪", rawXg: 1.72, opponentXga: 1.44, lambdaXg: 1.64, marketVoteRates: [16.68, 30.98, 32.21, 20.13], actualScore: 3 },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-10-28 19:00",
          homeTeam: { teamName: "横浜FM", rawXg: 1.68, opponentXga: 1.38, lambdaXg: 1.62, marketVoteRates: [25.68, 36.70, 25.28, 12.34], actualScore: 3 },
          awayTeam: { teamName: "広島", rawXg: 1.74, opponentXga: 1.46, lambdaXg: 1.68, marketVoteRates: [16.04, 29.25, 32.11, 22.60], actualScore: 3 },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-10-28 19:00",
          homeTeam: { teamName: "名古屋", rawXg: 1.28, opponentXga: 1.18, lambdaXg: 1.20, marketVoteRates: [20.03, 34.56, 28.59, 16.82], actualScore: 1 },
          awayTeam: { teamName: "浦和", rawXg: 1.26, opponentXga: 1.18, lambdaXg: 1.18, marketVoteRates: [18.46, 35.34, 29.20, 17.00], actualScore: 1 },
        },
      ],
    },
  },

  1668: {
    roundNo: 1668,
    date: "2026-11-01",
    deadline: "2026-10-31 13:50",
    isSettledByDefault: true,
    salesAmount: 468000000,
    carryOver: 0,
    actualPayout: 9392790,
    matches: [
      { matchIndex: 1, homeTeam: "岡山", awayTeam: "FC東京", matchDateTime: "2026-10-31 14:00", marketVoteRate: [11.66, 15.37, 72.97], homeXg: 0.88, awayXg: 1.94, homeXga: 1.54, awayXga: 0.96, actualScore: "0-4", actualResult: "2" },
      { matchIndex: 2, homeTeam: "水戸", awayTeam: "広島", matchDateTime: "2026-10-31 14:00", marketVoteRate: [7.18, 9.86, 82.96], homeXg: 0.78, awayXg: 2.08, homeXga: 1.68, awayXga: 0.86, actualScore: "0-3", actualResult: "2" },
      { matchIndex: 3, homeTeam: "神戸", awayTeam: "名古屋", matchDateTime: "2026-10-31 14:00", marketVoteRate: [69.12, 18.37, 12.51], homeXg: 1.82, awayXg: 1.04, homeXga: 0.98, awayXga: 1.46, actualScore: "3-1", actualResult: "1" },
      { matchIndex: 4, homeTeam: "鹿島", awayTeam: "C大阪", matchDateTime: "2026-10-31 15:00", marketVoteRate: [73.55, 16.42, 10.03], homeXg: 1.88, awayXg: 1.06, homeXga: 1.02, awayXga: 1.52, actualScore: "4-1", actualResult: "1" },
      { matchIndex: 5, homeTeam: "柏", awayTeam: "浦和", matchDateTime: "2026-10-31 15:00", marketVoteRate: [54.09, 20.15, 25.76], homeXg: 1.76, awayXg: 1.02, homeXga: 0.98, awayXga: 1.42, actualScore: "4-0", actualResult: "1" },
      { matchIndex: 6, homeTeam: "京都", awayTeam: "清水", matchDateTime: "2026-10-31 15:00", marketVoteRate: [43.62, 27.57, 28.81], homeXg: 1.54, awayXg: 0.98, homeXga: 1.02, awayXga: 1.44, actualScore: "2-0", actualResult: "1" },
      { matchIndex: 7, homeTeam: "千葉", awayTeam: "福岡", matchDateTime: "2026-11-01 14:00", marketVoteRate: [41.70, 32.32, 25.98], homeXg: 1.62, awayXg: 0.94, homeXga: 0.98, awayXga: 1.38, actualScore: "3-0", actualResult: "1" },
      { matchIndex: 8, homeTeam: "長崎", awayTeam: "東京V", matchDateTime: "2026-11-01 14:00", marketVoteRate: [53.20, 25.53, 21.27], homeXg: 1.24, awayXg: 1.52, homeXga: 1.38, awayXga: 1.12, actualScore: "1-2", actualResult: "2" },
      { matchIndex: 9, homeTeam: "町田", awayTeam: "G大阪", matchDateTime: "2026-11-01 14:00", marketVoteRate: [78.69, 12.64, 8.67], homeXg: 1.26, awayXg: 1.18, homeXga: 0.98, awayXga: 1.04, actualScore: "0-0", actualResult: "0" },
      { matchIndex: 10, homeTeam: "横浜FM", awayTeam: "川崎F", matchDateTime: "2026-11-01 15:00", marketVoteRate: [26.63, 26.43, 46.94], homeXg: 1.78, awayXg: 1.38, homeXga: 1.32, awayXga: 1.56, actualScore: "4-2", actualResult: "1" },
      { matchIndex: 11, homeTeam: "仙台", awayTeam: "大宮", matchDateTime: "2026-11-01 14:00", marketVoteRate: [61.03, 21.06, 17.91], homeXg: 1.18, awayXg: 1.48, homeXga: 1.34, awayXga: 1.06, actualScore: "1-2", actualResult: "2" },
      { matchIndex: 12, homeTeam: "新潟", awayTeam: "富山", matchDateTime: "2026-11-01 14:00", marketVoteRate: [52.00, 20.31, 27.69], homeXg: 1.28, awayXg: 1.54, homeXga: 1.42, awayXga: 1.16, actualScore: "2-3", actualResult: "2" },
      { matchIndex: 13, homeTeam: "宮崎", awayTeam: "大分", matchDateTime: "2026-11-01 14:00", marketVoteRate: [42.75, 31.84, 25.41], homeXg: 1.58, awayXg: 0.96, homeXga: 0.98, awayXga: 1.38, actualScore: "2-0", actualResult: "1" },
    ],
    goal3: {
      salesAmount: 37400000,
      carryOver: 0,
      actualFirstPayout: 46100,
      actualSecondPayout: 3120,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-10-31 14:00",
          homeTeam: { teamName: "岡山", rawXg: 0.88, opponentXga: 0.96, lambdaXg: 0.84, marketVoteRates: [37.78, 38.31, 16.84, 7.07], actualScore: 0 },
          awayTeam: { teamName: "FC東京", rawXg: 1.94, opponentXga: 1.54, lambdaXg: 1.82, marketVoteRates: [12.93, 22.75, 33.21, 31.11], actualScore: 3 },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-10-31 14:00",
          homeTeam: { teamName: "神戸", rawXg: 1.82, opponentXga: 1.46, lambdaXg: 1.72, marketVoteRates: [11.23, 27.13, 35.47, 26.17], actualScore: 3 },
          awayTeam: { teamName: "名古屋", rawXg: 1.04, opponentXga: 0.98, lambdaXg: 0.98, marketVoteRates: [29.59, 38.81, 20.97, 10.63], actualScore: 1 },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-10-31 15:00",
          homeTeam: { teamName: "柏", rawXg: 1.76, opponentXga: 1.42, lambdaXg: 1.68, marketVoteRates: [15.40, 31.20, 31.80, 21.60], actualScore: 3 },
          awayTeam: { teamName: "浦和", rawXg: 1.02, opponentXga: 0.98, lambdaXg: 0.94, marketVoteRates: [31.50, 38.20, 20.10, 10.20], actualScore: 0 },
        },
      ],
    },
  },

  1669: {
    roundNo: 1669,
    date: "2026-11-03",
    deadline: "2026-11-03 12:50",
    isSettledByDefault: true,
    salesAmount: 342000000,
    carryOver: 0,
    actualPayout: 2791560,
    matches: [
      { matchIndex: 1, homeTeam: "富山", awayTeam: "仙台", matchDateTime: "2026-11-03 13:00", marketVoteRate: [32.20, 26.49, 41.31], homeXg: 1.38, awayXg: 1.06, homeXga: 1.04, awayXga: 1.28, actualScore: "1-0", actualResult: "1" },
      { matchIndex: 2, homeTeam: "大宮", awayTeam: "いわき", matchDateTime: "2026-11-03 14:00", marketVoteRate: [60.44, 20.08, 19.48], homeXg: 1.68, awayXg: 1.08, homeXga: 1.02, awayXga: 1.42, actualScore: "2-1", actualResult: "1" },
      { matchIndex: 3, homeTeam: "大分", awayTeam: "八戸", matchDateTime: "2026-11-03 14:00", marketVoteRate: [71.62, 17.92, 10.46], homeXg: 1.62, awayXg: 0.84, homeXga: 0.92, awayXga: 1.38, actualScore: "1-0", actualResult: "1" },
      { matchIndex: 4, homeTeam: "山形", awayTeam: "徳島", matchDateTime: "2026-11-03 14:00", marketVoteRate: [37.13, 29.53, 33.34], homeXg: 1.42, awayXg: 1.04, homeXga: 1.06, awayXga: 1.28, actualScore: "1-0", actualResult: "1" },
      { matchIndex: 5, homeTeam: "湘南", awayTeam: "鳥栖", matchDateTime: "2026-11-03 14:00", marketVoteRate: [61.36, 22.93, 15.71], homeXg: 1.14, awayXg: 1.46, homeXga: 1.38, awayXga: 1.08, actualScore: "0-1", actualResult: "2" },
      { matchIndex: 6, homeTeam: "甲府", awayTeam: "新潟", matchDateTime: "2026-11-03 14:00", marketVoteRate: [12.62, 16.08, 71.30], homeXg: 0.94, awayXg: 1.58, homeXga: 1.44, awayXga: 1.02, actualScore: "0-1", actualResult: "2" },
      { matchIndex: 7, homeTeam: "藤枝", awayTeam: "磐田", matchDateTime: "2026-11-03 14:00", marketVoteRate: [23.68, 29.88, 46.44], homeXg: 1.12, awayXg: 1.56, homeXga: 1.42, awayXga: 1.12, actualScore: "1-2", actualResult: "2" },
      { matchIndex: 8, homeTeam: "宮崎", awayTeam: "栃木C", matchDateTime: "2026-11-03 14:00", marketVoteRate: [77.55, 12.48, 9.97], homeXg: 1.96, awayXg: 0.82, homeXga: 0.88, awayXga: 1.62, actualScore: "3-0", actualResult: "1" },
      { matchIndex: 9, homeTeam: "今治", awayTeam: "札幌", matchDateTime: "2026-11-03 14:00", marketVoteRate: [15.80, 21.27, 62.93], homeXg: 0.92, awayXg: 1.88, homeXga: 1.64, awayXga: 0.96, actualScore: "0-4", actualResult: "2" },
      { matchIndex: 10, homeTeam: "横浜FC", awayTeam: "秋田", matchDateTime: "2026-11-03 14:00", marketVoteRate: [77.83, 13.06, 9.11], homeXg: 1.78, awayXg: 0.94, homeXga: 0.92, awayXga: 1.44, actualScore: "2-1", actualResult: "1" },
      { matchIndex: 11, homeTeam: "奈良", awayTeam: "群馬", matchDateTime: "2026-11-03 14:00", marketVoteRate: [77.01, 12.29, 10.70], homeXg: 1.92, awayXg: 0.78, homeXga: 0.86, awayXga: 1.58, actualScore: "3-0", actualResult: "1" },
      { matchIndex: 12, homeTeam: "山口", awayTeam: "鹿児島", matchDateTime: "2026-11-03 14:00", marketVoteRate: [38.23, 25.51, 36.26], homeXg: 1.24, awayXg: 1.22, homeXga: 1.16, awayXga: 1.18, actualScore: "1-1", actualResult: "0" },
      { matchIndex: 13, homeTeam: "讃岐", awayTeam: "松本", matchDateTime: "2026-11-03 14:00", marketVoteRate: [13.11, 18.97, 67.92], homeXg: 1.32, awayXg: 1.08, homeXga: 1.06, awayXga: 1.28, actualScore: "1-0", actualResult: "1" },
    ],
    goal3: {
      salesAmount: 31500000,
      carryOver: 0,
      actualFirstPayout: 21160,
      actualSecondPayout: 1980,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-11-03 13:00",
          homeTeam: { teamName: "富山", rawXg: 1.38, opponentXga: 1.28, lambdaXg: 1.32, marketVoteRates: [23.96, 34.85, 24.73, 16.46], actualScore: 1 },
          awayTeam: { teamName: "仙台", rawXg: 1.06, opponentXga: 1.04, lambdaXg: 1.02, marketVoteRates: [18.51, 30.56, 32.86, 18.07], actualScore: 0 },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-11-03 14:00",
          homeTeam: { teamName: "大宮", rawXg: 1.68, opponentXga: 1.42, lambdaXg: 1.58, marketVoteRates: [14.09, 28.64, 35.11, 22.16], actualScore: 2 },
          awayTeam: { teamName: "いわき", rawXg: 1.08, opponentXga: 1.02, lambdaXg: 1.04, marketVoteRates: [29.28, 39.01, 21.14, 10.57], actualScore: 1 },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-11-03 14:00",
          homeTeam: { teamName: "大分", rawXg: 1.62, opponentXga: 1.38, lambdaXg: 1.52, marketVoteRates: [14.93, 27.93, 34.14, 23.00], actualScore: 1 },
          awayTeam: { teamName: "八戸", rawXg: 0.84, opponentXga: 0.92, lambdaXg: 0.82, marketVoteRates: [36.58, 35.23, 16.21, 11.98], actualScore: 0 },
        },
      ],
    },
  },

  1670: {
    roundNo: 1670,
    date: "2026-11-08",
    deadline: "2026-11-07 13:50",
    isSettledByDefault: false,
    salesAmount: 482000000,
    carryOver: 0,
    actualPayout: 14850000,
    miniAActualPayout: 14490,
    miniBActualPayout: 28600,
    matches: [
      { matchIndex: 1, homeTeam: "清水", awayTeam: "東京V", matchDateTime: "2026-11-07 14:00", marketVoteRate: [39.10, 25.80, 35.10], homeXg: 1.18, awayXg: 1.38, homeXga: 1.24, awayXga: 1.06, actualScore: "0-1", actualResult: "2" },
      { matchIndex: 2, homeTeam: "横浜FM", awayTeam: "岡山", matchDateTime: "2026-11-07 14:00", marketVoteRate: [75.74, 12.42, 11.84], homeXg: 1.42, awayXg: 1.28, homeXga: 1.32, awayXga: 1.14, actualScore: "1-1", actualResult: "0" },
      { matchIndex: 3, homeTeam: "福岡", awayTeam: "長崎", matchDateTime: "2026-11-07 14:00", marketVoteRate: [27.15, 26.51, 46.34], homeXg: 1.26, awayXg: 1.24, homeXga: 0.96, awayXga: 1.28, actualScore: "1-1", actualResult: "0" },
      { matchIndex: 4, homeTeam: "FC東京", awayTeam: "鹿島", matchDateTime: "2026-11-07 15:00", marketVoteRate: [50.33, 21.24, 28.43], homeXg: 1.68, awayXg: 1.12, homeXga: 1.04, awayXga: 1.34, actualScore: "2-0", actualResult: "1" },
      { matchIndex: 5, homeTeam: "柏", awayTeam: "川崎F", matchDateTime: "2026-11-07 16:00", marketVoteRate: [62.53, 16.18, 21.29], homeXg: 1.72, awayXg: 1.26, homeXga: 1.14, awayXga: 1.44, actualScore: "2-1", actualResult: "1" },
      { matchIndex: 6, homeTeam: "名古屋", awayTeam: "京都", matchDateTime: "2026-11-07 15:00", marketVoteRate: [51.28, 24.06, 24.66], homeXg: 1.14, awayXg: 1.54, homeXga: 1.38, awayXga: 1.08, actualScore: "0-2", actualResult: "2" },
      { matchIndex: 7, homeTeam: "神戸", awayTeam: "浦和", matchDateTime: "2026-11-08 14:00", marketVoteRate: [72.23, 13.82, 13.95], homeXg: 1.34, awayXg: 1.24, homeXga: 1.06, awayXga: 1.12, actualScore: "0-0", actualResult: "0" },
      { matchIndex: 8, homeTeam: "G大阪", awayTeam: "C大阪", matchDateTime: "2026-11-08 15:00", marketVoteRate: [40.99, 30.09, 28.92], homeXg: 1.22, awayXg: 1.48, homeXga: 1.28, awayXga: 1.16, actualScore: "1-2", actualResult: "2" },
      { matchIndex: 9, homeTeam: "千葉", awayTeam: "水戸", matchDateTime: "2026-11-08 14:00", marketVoteRate: [69.60, 18.11, 12.29], homeXg: 1.64, awayXg: 0.92, homeXga: 0.98, awayXga: 1.46, actualScore: "1-0", actualResult: "1" },
      { matchIndex: 10, homeTeam: "町田", awayTeam: "広島", matchDateTime: "2026-11-08 14:00", marketVoteRate: [31.37, 25.03, 43.60], homeXg: 1.18, awayXg: 1.22, homeXga: 0.94, awayXga: 0.96, actualScore: "0-0", actualResult: "0" },
      { matchIndex: 11, homeTeam: "徳島", awayTeam: "宮崎", matchDateTime: "2026-11-07 14:00", marketVoteRate: [14.92, 15.23, 69.85], homeXg: 1.04, awayXg: 1.72, homeXga: 1.48, awayXga: 1.02, actualScore: "1-2", actualResult: "2" },
      { matchIndex: 12, homeTeam: "八戸", awayTeam: "札幌", matchDateTime: "2026-11-08 13:00", marketVoteRate: [9.96, 10.96, 79.08], homeXg: 0.86, awayXg: 1.68, homeXga: 1.46, awayXga: 0.96, actualScore: "0-1", actualResult: "2" },
      { matchIndex: 13, homeTeam: "鳥栖", awayTeam: "富山", matchDateTime: "2026-11-07 14:00", marketVoteRate: [28.49, 17.33, 54.18], homeXg: 1.12, awayXg: 1.56, homeXga: 1.38, awayXga: 1.08, actualScore: "1-2", actualResult: "2" },
    ],
    goal3: {
      salesAmount: 36000000,
      carryOver: 0,
      actualFirstPayout: 13580,
      actualSecondPayout: 860,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-11-07 14:00",
          homeTeam: {
            teamName: "清水",
            rawXg: 1.18,
            opponentXga: 1.06,
            lambdaXg: 1.04,
            marketVoteRates: [25.26, 38.83, 24.76, 11.15],
            actualScore: 0,
            analysisNote: "★清水「0点」に市場歪み妙味 (東京Vの堅守ブロック)",
          },
          awayTeam: {
            teamName: "東京V",
            rawXg: 1.38,
            opponentXga: 1.24,
            lambdaXg: 1.22,
            marketVoteRates: [25.26, 36.13, 26.40, 12.21],
            actualScore: 1,
          },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-11-07 14:00",
          homeTeam: {
            teamName: "福岡",
            rawXg: 1.26,
            opponentXga: 1.28,
            lambdaXg: 1.18,
            marketVoteRates: [30.48, 40.80, 19.41, 9.31],
            actualScore: 1,
          },
          awayTeam: {
            teamName: "長崎",
            rawXg: 1.24,
            opponentXga: 0.96,
            lambdaXg: 1.02,
            marketVoteRates: [23.18, 35.68, 26.82, 14.32],
            actualScore: 1,
            analysisNote: "★長崎0〜1点に妙味 (福岡の被xGA 0.96 堅守補正)",
          },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-11-07 16:00",
          homeTeam: {
            teamName: "柏",
            rawXg: 1.72,
            opponentXga: 1.44,
            lambdaXg: 1.64,
            marketVoteRates: [11.45, 23.53, 31.83, 33.19],
            actualScore: 2,
            analysisNote: "★柏「3点以上」(33.2%)はやや過剰人気、2点軸が妙味",
          },
          awayTeam: {
            teamName: "川崎F",
            rawXg: 1.26,
            opponentXga: 1.14,
            lambdaXg: 1.18,
            marketVoteRates: [17.39, 33.22, 30.76, 18.63],
            actualScore: 1,
          },
        },
      ],
    },
  },

  1671: {
    roundNo: 1671,
    date: "2026-11-11",
    deadline: "2026-11-11 18:50",
    isSettledByDefault: false,
    salesAmount: 0,
    carryOver: 0,
    actualPayout: 0,
    matches: [], // 第1671回はtotoGOAL3指定回 (2026/11/11開催: 横浜FM 2-3 鹿島 / 神戸 0-1 町田 / 浦和 2-0 C大阪)
    goal3: {
      salesAmount: 35000000,
      carryOver: 0,
      actualFirstPayout: 102700,
      actualSecondPayout: 4170,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-11-11 19:00",
          homeTeam: {
            teamName: "横浜FM",
            rawXg: 1.54,
            opponentXga: 1.24,
            lambdaXg: 1.46,
            marketVoteRates: [19.91, 34.53, 27.43, 18.13],
            actualScore: 2,
          },
          awayTeam: {
            teamName: "鹿島",
            rawXg: 1.58,
            opponentXga: 1.32,
            lambdaXg: 1.48,
            marketVoteRates: [18.06, 30.96, 32.23, 18.75],
            actualScore: 3,
          },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-11-11 19:00",
          homeTeam: {
            teamName: "神戸",
            rawXg: 1.44,
            opponentXga: 0.98,
            lambdaXg: 1.24,
            marketVoteRates: [22.47, 36.47, 25.95, 15.11],
            actualScore: 0,
          },
          awayTeam: {
            teamName: "町田",
            rawXg: 1.32,
            opponentXga: 1.04,
            lambdaXg: 1.16,
            marketVoteRates: [25.59, 36.10, 23.56, 14.75],
            actualScore: 1,
          },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-11-11 19:00",
          homeTeam: {
            teamName: "浦和",
            rawXg: 1.48,
            opponentXga: 1.26,
            lambdaXg: 1.38,
            marketVoteRates: [20.83, 33.99, 28.01, 17.17],
            actualScore: 2,
          },
          awayTeam: {
            teamName: "C大阪",
            rawXg: 1.28,
            opponentXga: 1.18,
            lambdaXg: 1.16,
            marketVoteRates: [28.83, 35.85, 21.97, 13.35],
            actualScore: 0,
          },
        },
      ],
    },
  },

  1672: {
    roundNo: 1672,
    date: "2026-11-15",
    deadline: "2026-11-14 13:50",
    isSettledByDefault: false,
    salesAmount: 515000000,
    carryOver: 0,
    actualPayout: 0,
    matches: [
      { matchIndex: 1, homeTeam: "町田", awayTeam: "神戸", matchDateTime: "2026-11-15 14:00", marketVoteRate: [47.82, 30.14, 22.04], homeXg: 1.44, awayXg: 1.26, homeXga: 0.94, awayXga: 1.04 },
      { matchIndex: 2, homeTeam: "C大阪", awayTeam: "浦和", matchDateTime: "2026-11-15 14:00", marketVoteRate: [39.45, 16.06, 44.49], homeXg: 1.36, awayXg: 1.38, homeXga: 1.22, awayXga: 1.14 },
      { matchIndex: 3, homeTeam: "鹿島", awayTeam: "横浜FM", matchDateTime: "2026-11-15 14:00", marketVoteRate: [62.32, 17.20, 20.48], homeXg: 1.68, awayXg: 1.34, homeXga: 1.12, awayXga: 1.36 },
      { matchIndex: 4, homeTeam: "柏", awayTeam: "川崎F", matchDateTime: "2026-11-15 14:00", marketVoteRate: [53.17, 16.27, 30.56], homeXg: 1.64, awayXg: 1.32, homeXga: 1.16, awayXga: 1.42 },
      { matchIndex: 5, homeTeam: "新潟", awayTeam: "宮崎", matchDateTime: "2026-11-14 14:00", marketVoteRate: [53.27, 18.45, 28.28], homeXg: 1.42, awayXg: 1.36, homeXga: 1.28, awayXga: 1.18 },
      { matchIndex: 6, homeTeam: "大分", awayTeam: "栃木C", matchDateTime: "2026-11-14 14:00", marketVoteRate: [70.37, 22.82, 6.81], homeXg: 1.72, awayXg: 0.88, homeXga: 0.94, awayXga: 1.52 },
      { matchIndex: 7, homeTeam: "札幌", awayTeam: "鳥栖", matchDateTime: "2026-11-15 14:00", marketVoteRate: [71.10, 15.33, 13.57], homeXg: 1.76, awayXg: 1.04, homeXga: 1.02, awayXga: 1.44 },
      { matchIndex: 8, homeTeam: "仙台", awayTeam: "秋田", matchDateTime: "2026-11-15 14:00", marketVoteRate: [70.94, 19.91, 9.15], homeXg: 1.58, awayXg: 0.94, homeXga: 0.98, awayXga: 1.34 },
      { matchIndex: 9, homeTeam: "今治", awayTeam: "磐田", matchDateTime: "2026-11-15 14:00", marketVoteRate: [11.07, 17.72, 71.21], homeXg: 1.04, awayXg: 1.68, homeXga: 1.48, awayXga: 1.08 },
      { matchIndex: 10, homeTeam: "富山", awayTeam: "徳島", matchDateTime: "2026-11-15 14:00", marketVoteRate: [68.66, 15.18, 16.16], homeXg: 1.62, awayXg: 1.02, homeXga: 1.04, awayXga: 1.38 },
      { matchIndex: 11, homeTeam: "八戸", awayTeam: "いわき", matchDateTime: "2026-11-15 13:00", marketVoteRate: [14.24, 18.35, 67.41], homeXg: 0.96, awayXg: 1.56, homeXga: 1.42, awayXga: 1.06 },
      { matchIndex: 12, homeTeam: "藤枝", awayTeam: "甲府", matchDateTime: "2026-11-14 14:00", marketVoteRate: [47.40, 30.98, 21.62], homeXg: 1.38, awayXg: 1.18, homeXga: 1.18, awayXga: 1.26 },
      { matchIndex: 13, homeTeam: "大宮", awayTeam: "山形", matchDateTime: "2026-11-14 14:00", marketVoteRate: [75.31, 14.24, 10.45], homeXg: 1.78, awayXg: 1.02, homeXga: 0.96, awayXga: 1.42 },
    ],
    goal3: {
      salesAmount: 38000000,
      carryOver: 0,
      actualFirstPayout: 0,
      actualSecondPayout: 0,
      matches: [
        {
          matchIndex: 1,
          matchDateTime: "2026-11-15 14:00",
          homeTeam: {
            teamName: "C大阪",
            rawXg: 1.36,
            opponentXga: 1.14,
            lambdaXg: 1.24,
            marketVoteRates: [20.35, 35.84, 29.24, 14.57],
          },
          awayTeam: {
            teamName: "浦和",
            rawXg: 1.38,
            opponentXga: 1.22,
            lambdaXg: 1.28,
            marketVoteRates: [20.30, 36.88, 28.67, 14.15],
          },
        },
        {
          matchIndex: 2,
          matchDateTime: "2026-11-15 14:00",
          homeTeam: {
            teamName: "柏",
            rawXg: 1.64,
            opponentXga: 1.42,
            lambdaXg: 1.56,
            marketVoteRates: [12.01, 24.05, 35.90, 28.04],
          },
          awayTeam: {
            teamName: "川崎F",
            rawXg: 1.32,
            opponentXga: 1.16,
            lambdaXg: 1.22,
            marketVoteRates: [21.00, 39.93, 26.62, 12.45],
          },
        },
        {
          matchIndex: 3,
          matchDateTime: "2026-11-14 14:00",
          homeTeam: {
            teamName: "新潟",
            rawXg: 1.42,
            opponentXga: 1.18,
            lambdaXg: 1.30,
            marketVoteRates: [18.76, 36.69, 31.25, 13.30],
          },
          awayTeam: {
            teamName: "宮崎",
            rawXg: 1.36,
            opponentXga: 1.28,
            lambdaXg: 1.26,
            marketVoteRates: [26.86, 34.68, 25.69, 12.77],
          },
        },
      ],
    },
  },
};

function convertSpecToMatchData(
  specs: OfficialMatchSpec[],
  includeActual: boolean
): MatchData[] {
  return specs.map((s) => {
    let actual: MatchData["actual"] | undefined;
    if (includeActual && s.actualScore && s.actualResult) {
      const [hg, ag] = s.actualScore.split("-").map(Number);
      actual = {
        score: s.actualScore,
        homeGoals: isNaN(hg) ? 0 : hg,
        awayGoals: isNaN(ag) ? 0 : ag,
        result: s.actualResult,
      };
    }
    return {
      matchIndex: s.matchIndex,
      homeTeam: s.homeTeam,
      awayTeam: s.awayTeam,
      matchDateTime: s.matchDateTime,
      features: {
        marketVoteRate: [...s.marketVoteRate] as [number, number, number],
        homeXg: s.homeXg,
        awayXg: s.awayXg,
        homeXga: s.homeXga,
        awayXga: s.awayXga,
      },
      actual,
    };
  });
}

export function convertGoal3SpecToMatches(
  specs: [
    OfficialGoal3MatchSpec,
    OfficialGoal3MatchSpec,
    OfficialGoal3MatchSpec
  ],
  includeActual: boolean
): [Goal3MatchData, Goal3MatchData, Goal3MatchData] {
  return specs.map((gm) => ({
    matchIndex: gm.matchIndex,
    matchDateTime: gm.matchDateTime,
    homeTeam: {
      teamName: gm.homeTeam.teamName,
      isHome: true,
      rawXg: gm.homeTeam.rawXg,
      opponentXga: gm.homeTeam.opponentXga,
      lambdaXg: gm.homeTeam.lambdaXg,
      marketVoteRates: [...gm.homeTeam.marketVoteRates] as [
        number,
        number,
        number,
        number
      ],
      baselineProbabilities: [25, 35, 25, 15],
      modelProbabilities: [25, 35, 25, 15],
      baselinePicks: [1],
      recommendedPicks: [1],
      analysisNote: gm.homeTeam.analysisNote,
      actualScore: includeActual ? gm.homeTeam.actualScore : undefined,
    },
    awayTeam: {
      teamName: gm.awayTeam.teamName,
      isHome: false,
      rawXg: gm.awayTeam.rawXg,
      opponentXga: gm.awayTeam.opponentXga,
      lambdaXg: gm.awayTeam.lambdaXg,
      marketVoteRates: [...gm.awayTeam.marketVoteRates] as [
        number,
        number,
        number,
        number
      ],
      baselineProbabilities: [25, 35, 25, 15],
      modelProbabilities: [25, 35, 25, 15],
      baselinePicks: [1],
      recommendedPicks: [1],
      analysisNote: gm.awayTeam.analysisNote,
      actualScore: includeActual ? gm.awayTeam.actualScore : undefined,
    },
  })) as [Goal3MatchData, Goal3MatchData, Goal3MatchData];
}

/**
 * 第1670回 13試合の公式データ (toto / mini_a / mini_b のベース)
 */
export const ROUND_1670_MATCHES: MatchData[] = convertSpecToMatchData(
  OFFICIAL_ROUNDS_CATALOG[1670].matches,
  false
);

/**
 * 第1670回 totoGOAL3 (指定3試合 = 6チーム) の公式データ
 */
export const ROUND_1670_GOAL3_MATCHES: [
  Goal3MatchData,
  Goal3MatchData,
  Goal3MatchData
] = convertGoal3SpecToMatches(
  OFFICIAL_ROUNDS_CATALOG[1670].goal3!.matches,
  false
);

function estimateTeamVoteRatesFromLambda(
  lambdaXg: number,
  winVotePct: number
): [number, number, number, number] {
  const adjLambda = Math.max(
    0.55,
    Math.min(2.3, lambdaXg * 0.75 + (winVotePct / 100) * 1.1)
  );
  const p0 = Math.exp(-adjLambda);
  const p1 = adjLambda * p0;
  const p2 = ((adjLambda * adjLambda) / 2) * p0;
  const p3 = Math.max(0.04, 1 - (p0 + p1 + p2));
  const sum = p0 + p1 + p2 + p3;
  const r0 = Math.round((p0 / sum) * 10000) / 100;
  const r1 = Math.round((p1 / sum) * 10000) / 100;
  const r2 = Math.round((p2 / sum) * 10000) / 100;
  const r3 = Math.max(0, Math.round((100 - (r0 + r1 + r2)) * 100) / 100);
  return [r0, r1, r2, r3];
}

/**
 * 指定回号またはtoto対戦カード＆指定3枠インデックスから totoGOAL3 対象3試合データを構築
 * 1) 公式カタログに goal3 があり、selectedTotoIndices が未指定なら公式指定3試合（第1672回なら枠2・枠4・枠5、第1670回なら枠1・枠3・枠5等）を返却
 * 2) ユーザーが新規回取得モーダル等で totoGOAL3 の指定3試合（枠番号）を選択した場合はその3試合から生成
 */
export function buildGoal3MatchesForRound(
  roundNo: number,
  totoMatches: MatchData[] = [],
  selectedTotoIndices?: [number, number, number]
): [Goal3MatchData, Goal3MatchData, Goal3MatchData] {
  const catalogGoal3 = OFFICIAL_ROUNDS_CATALOG[roundNo]?.goal3;

  // カスタム枠指定がない場合は公式カタログのtotoGOAL3指定3試合を最優先
  if (catalogGoal3 && !selectedTotoIndices) {
    return convertGoal3SpecToMatches(catalogGoal3.matches, false);
  }

  // totoMatches から指定された3枠を抽出してtotoGOAL3データを生成
  if (totoMatches.length >= 3) {
    let targetMatches: MatchData[] = [];
    if (selectedTotoIndices && selectedTotoIndices.length === 3) {
      targetMatches = selectedTotoIndices
        .map((idx) => totoMatches.find((m) => m.matchIndex === idx))
        .filter((m): m is MatchData => Boolean(m));
    }
    if (targetMatches.length < 3 && catalogGoal3) {
      targetMatches = catalogGoal3.matches
        .map((gm) =>
          totoMatches.find(
            (m) =>
              m.homeTeam === gm.homeTeam.teamName &&
              m.awayTeam === gm.awayTeam.teamName
          )
        )
        .filter((m): m is MatchData => Boolean(m));
    }
    if (targetMatches.length < 3) {
      targetMatches = totoMatches.slice(0, 3);
    }

    const specs: [
      OfficialGoal3MatchSpec,
      OfficialGoal3MatchSpec,
      OfficialGoal3MatchSpec
    ] = [0, 1, 2].map((i) => {
      const m = targetMatches[i] || totoMatches[i];
      // カタログ内に同一カードの公式GOAL3投票率があればそれを利用
      const matchedCatalogSpec = catalogGoal3?.matches.find(
        (gm) =>
          gm.homeTeam.teamName === m.homeTeam &&
          gm.awayTeam.teamName === m.awayTeam
      );
      if (matchedCatalogSpec) {
        return {
          ...matchedCatalogSpec,
          matchIndex: i + 1,
        };
      }
      const homeLambda =
        Math.round(
          ((m.features.homeXg * m.features.awayXga) / 1.25) * 100
        ) / 100;
      const awayLambda =
        Math.round(
          ((m.features.awayXg * m.features.homeXga) / 1.25) * 100
        ) / 100;
      return {
        matchIndex: i + 1,
        matchDateTime: m.matchDateTime,
        homeTeam: {
          teamName: m.homeTeam,
          rawXg: m.features.homeXg,
          opponentXga: m.features.awayXga,
          lambdaXg: homeLambda,
          marketVoteRates: estimateTeamVoteRatesFromLambda(
            homeLambda,
            m.features.marketVoteRate[0]
          ),
        },
        awayTeam: {
          teamName: m.awayTeam,
          rawXg: m.features.awayXg,
          opponentXga: m.features.homeXga,
          lambdaXg: awayLambda,
          marketVoteRates: estimateTeamVoteRatesFromLambda(
            awayLambda,
            m.features.marketVoteRate[2]
          ),
        },
      };
    }) as [
      OfficialGoal3MatchSpec,
      OfficialGoal3MatchSpec,
      OfficialGoal3MatchSpec
    ];

    return convertGoal3SpecToMatches(specs, false);
  }

  if (catalogGoal3) {
    return convertGoal3SpecToMatches(catalogGoal3.matches, false);
  }

  return ROUND_1670_GOAL3_MATCHES;
}

/**
 * 指定回号の公式totoカードにおける totoGOAL3 対象3試合の枠番号リストを取得
 */
export function getOfficialGoal3TotoMatchIndices(
  roundNo: number,
  totoMatches: MatchData[]
): [number, number, number] {
  const catalogGoal3 = OFFICIAL_ROUNDS_CATALOG[roundNo]?.goal3;
  if (catalogGoal3 && totoMatches.length >= 3) {
    const indices = catalogGoal3.matches
      .map(
        (gm) =>
          totoMatches.find(
            (m) =>
              m.homeTeam === gm.homeTeam.teamName &&
              m.awayTeam === gm.awayTeam.teamName
          )?.matchIndex
      )
      .filter((idx): idx is number => typeof idx === "number");
    if (indices.length === 3) {
      return [indices[0], indices[1], indices[2]];
    }
  }
  return [1, 2, 3];
}

/**
 * 過去6回分（第1660回, 第1663回, 第1664回, 第1665回, 第1668回, 第1669回）の公式確定済み履歴レコードを生成
 */
function buildHistoricalSettledRounds(): RoundRecord[] {
  const settledRoundNos = [1660, 1663, 1664, 1665, 1668, 1669];
  const records: RoundRecord[] = [];

  for (const rNo of settledRoundNos) {
    const spec = OFFICIAL_ROUNDS_CATALOG[rNo];
    if (!spec || spec.matches.length === 0) continue;

    const rawMatches = convertSpecToMatchData(spec.matches, true);
    const budget = 1600;

    const baseOut = runBaselineEngine(
      rawMatches,
      "toto",
      budget,
      spec.salesAmount,
      spec.carryOver,
      "balance"
    );
    const currentLearning = learnFromSettledRounds(records);
    const adaptOut = runAdaptiveEngine(
      rawMatches,
      "toto",
      budget,
      spec.salesAmount,
      spec.carryOver,
      currentLearning,
      "balance"
    );

    const matchesWithPred = rawMatches.map((m, idx) => ({
      ...m,
      baseline: baseOut.predictions[idx],
      adaptive: adaptOut.predictions[idx],
    }));

    const baseHits = matchesWithPred.reduce(
      (acc, m) =>
        acc +
        (m.actual?.result &&
        m.baseline.recommendedMarks.includes(m.actual.result)
          ? 1
          : 0),
      0
    );
    const adaptHits = matchesWithPred.reduce(
      (acc, m) =>
        acc +
        (m.actual?.result &&
        m.adaptive.recommendedMarks.includes(m.actual.result)
          ? 1
          : 0),
      0
    );

    records.push({
      id: `round-${spec.roundNo}-toto`,
      roundNo: spec.roundNo,
      lotteryType: "toto",
      createdAt: `${spec.date}T10:00:00+09:00`,
      salesAmount: spec.salesAmount,
      carryOver: spec.carryOver,
      deadline: spec.deadline,
      matches: matchesWithPred,
      budget,
      strategyStyle: "balance",
      baselineCombinations: baseOut.combinations,
      adaptiveCombinations: adaptOut.combinations,
      baselineEstDividend: baseOut.estDividend,
      adaptiveEstDividend: adaptOut.estDividend,
      isSettled: true,
      baselineHitCount: baseHits,
      adaptiveHitCount: adaptHits,
      baselinePayout: 0,
      actualPayout: spec.actualPayout,
    });

    // mini toto A組 (枠1〜5) & B組 (枠6〜10) も各開催回に対して生成
    const miniBudget = 800;
    const miniASales = 45000000;
    const rawMiniAMatches = rawMatches.slice(0, 5).map((m, idx) => ({
      ...m,
      matchIndex: idx + 1,
    }));
    const miniABase = runBaselineEngine(
      rawMiniAMatches,
      "mini_a",
      miniBudget,
      miniASales,
      0,
      "balance"
    );
    const miniAAdapt = runAdaptiveEngine(
      rawMiniAMatches,
      "mini_a",
      miniBudget,
      miniASales,
      0,
      currentLearning,
      "balance"
    );
    const miniAWithPred = rawMiniAMatches.map((m, idx) => ({
      ...m,
      baseline: miniABase.predictions[idx],
      adaptive: miniAAdapt.predictions[idx],
    }));
    const miniABaseHits = miniAWithPred.reduce(
      (acc, m) =>
        acc +
        (m.actual?.result &&
        m.baseline.recommendedMarks.includes(m.actual.result)
          ? 1
          : 0),
      0
    );
    const miniAAdaptHits = miniAWithPred.reduce(
      (acc, m) =>
        acc +
        (m.actual?.result &&
        m.adaptive.recommendedMarks.includes(m.actual.result)
          ? 1
          : 0),
      0
    );
    records.push({
      id: `round-${spec.roundNo}-mini_a`,
      roundNo: spec.roundNo,
      lotteryType: "mini_a",
      createdAt: `${spec.date}T10:00:00+09:00`,
      salesAmount: miniASales,
      carryOver: 0,
      deadline: spec.deadline,
      matches: miniAWithPred,
      budget: miniBudget,
      strategyStyle: "balance",
      baselineCombinations: miniABase.combinations,
      adaptiveCombinations: miniAAdapt.combinations,
      baselineEstDividend: miniABase.estDividend,
      adaptiveEstDividend: miniAAdapt.estDividend,
      isSettled: true,
      baselineHitCount: miniABaseHits,
      adaptiveHitCount: miniAAdaptHits,
      baselinePayout: 0,
      actualPayout: spec.miniAActualPayout ?? 12500,
    });

    const miniBSales = 42000000;
    const rawMiniBMatches = rawMatches.slice(5, 10).map((m, idx) => ({
      ...m,
      matchIndex: idx + 1,
    }));
    const miniBBase = runBaselineEngine(
      rawMiniBMatches,
      "mini_b",
      miniBudget,
      miniBSales,
      0,
      "balance"
    );
    const miniBAdapt = runAdaptiveEngine(
      rawMiniBMatches,
      "mini_b",
      miniBudget,
      miniBSales,
      0,
      currentLearning,
      "balance"
    );
    const miniBWithPred = rawMiniBMatches.map((m, idx) => ({
      ...m,
      baseline: miniBBase.predictions[idx],
      adaptive: miniBAdapt.predictions[idx],
    }));
    const miniBBaseHits = miniBWithPred.reduce(
      (acc, m) =>
        acc +
        (m.actual?.result &&
        m.baseline.recommendedMarks.includes(m.actual.result)
          ? 1
          : 0),
      0
    );
    const miniBAdaptHits = miniBWithPred.reduce(
      (acc, m) =>
        acc +
        (m.actual?.result &&
        m.adaptive.recommendedMarks.includes(m.actual.result)
          ? 1
          : 0),
      0
    );
    records.push({
      id: `round-${spec.roundNo}-mini_b`,
      roundNo: spec.roundNo,
      lotteryType: "mini_b",
      createdAt: `${spec.date}T10:00:00+09:00`,
      salesAmount: miniBSales,
      carryOver: 0,
      deadline: spec.deadline,
      matches: miniBWithPred,
      budget: miniBudget,
      strategyStyle: "balance",
      baselineCombinations: miniBBase.combinations,
      adaptiveCombinations: miniBAdapt.combinations,
      baselineEstDividend: miniBBase.estDividend,
      adaptiveEstDividend: miniBAdapt.estDividend,
      isSettled: true,
      baselineHitCount: miniBBaseHits,
      adaptiveHitCount: miniBAdaptHits,
      baselinePayout: 0,
      actualPayout: spec.miniBActualPayout ?? 14200,
    });
  }

  return records;
}

/**
 * 初期投入用の全RoundRecord (過去6回 + 第1670回 toto / mini_a / mini_b) と Goal3RoundRecord を生成
 */
export function buildInitialSeedDatabase(): {
  rounds: RoundRecord[];
  goal3Rounds: Goal3RoundRecord[];
} {
  const historicalRounds = buildHistoricalSettledRounds();
  const learning = learnFromSettledRounds(historicalRounds);

  // 1. 第1670回 toto (13試合)
  const spec1670 = OFFICIAL_ROUNDS_CATALOG[1670];
  const totoBudget = 1600;
  const totoBase = runBaselineEngine(
    ROUND_1670_MATCHES,
    "toto",
    totoBudget,
    spec1670.salesAmount,
    spec1670.carryOver,
    "balance"
  );
  const totoAdapt = runAdaptiveEngine(
    ROUND_1670_MATCHES,
    "toto",
    totoBudget,
    spec1670.salesAmount,
    spec1670.carryOver,
    learning,
    "balance"
  );

  const round1670Toto: RoundRecord = {
    id: "round-1670-toto",
    roundNo: 1670,
    lotteryType: "toto",
    createdAt: "2026-11-07T12:00:00+09:00",
    salesAmount: spec1670.salesAmount,
    carryOver: spec1670.carryOver,
    deadline: spec1670.deadline,
    matches: ROUND_1670_MATCHES.map((m, i) => ({
      ...m,
      baseline: totoBase.predictions[i],
      adaptive: totoAdapt.predictions[i],
    })),
    budget: totoBudget,
    strategyStyle: "balance",
    baselineCombinations: totoBase.combinations,
    adaptiveCombinations: totoAdapt.combinations,
    baselineEstDividend: totoBase.estDividend,
    adaptiveEstDividend: totoAdapt.estDividend,
    isSettled: false,
  };

  // 2. 第1670回 mini toto A組 (枠1〜5)
  const miniAMatches = ROUND_1670_MATCHES.slice(0, 5).map((m, idx) => ({
    ...m,
    matchIndex: idx + 1,
  }));
  const miniBudget = 800;
  const miniASales = 45000000;
  const miniABase = runBaselineEngine(
    miniAMatches,
    "mini_a",
    miniBudget,
    miniASales,
    0,
    "balance"
  );
  const miniAAdapt = runAdaptiveEngine(
    miniAMatches,
    "mini_a",
    miniBudget,
    miniASales,
    0,
    learning,
    "balance"
  );

  const round1670MiniA: RoundRecord = {
    id: "round-1670-mini_a",
    roundNo: 1670,
    lotteryType: "mini_a",
    createdAt: "2026-11-07T12:00:00+09:00",
    salesAmount: miniASales,
    carryOver: 0,
    deadline: spec1670.deadline,
    matches: miniAMatches.map((m, i) => ({
      ...m,
      baseline: miniABase.predictions[i],
      adaptive: miniAAdapt.predictions[i],
    })),
    budget: miniBudget,
    strategyStyle: "balance",
    baselineCombinations: miniABase.combinations,
    adaptiveCombinations: miniAAdapt.combinations,
    baselineEstDividend: miniABase.estDividend,
    adaptiveEstDividend: miniAAdapt.estDividend,
    isSettled: false,
  };

  // 3. 第1670回 mini toto B組 (枠6〜10)
  const miniBMatches = ROUND_1670_MATCHES.slice(5, 10).map((m, idx) => ({
    ...m,
    matchIndex: idx + 1,
  }));
  const miniBSales = 42000000;
  const miniBBase = runBaselineEngine(
    miniBMatches,
    "mini_b",
    miniBudget,
    miniBSales,
    0,
    "balance"
  );
  const miniBAdapt = runAdaptiveEngine(
    miniBMatches,
    "mini_b",
    miniBudget,
    miniBSales,
    0,
    learning,
    "balance"
  );

  const round1670MiniB: RoundRecord = {
    id: "round-1670-mini_b",
    roundNo: 1670,
    lotteryType: "mini_b",
    createdAt: "2026-11-07T12:00:00+09:00",
    salesAmount: miniBSales,
    carryOver: 0,
    deadline: spec1670.deadline,
    matches: miniBMatches.map((m, i) => ({
      ...m,
      baseline: miniBBase.predictions[i],
      adaptive: miniBAdapt.predictions[i],
    })),
    budget: miniBudget,
    strategyStyle: "balance",
    baselineCombinations: miniBBase.combinations,
    adaptiveCombinations: miniBAdapt.combinations,
    baselineEstDividend: miniBBase.estDividend,
    adaptiveEstDividend: miniBAdapt.estDividend,
    isSettled: false,
  };

  // 4. 過去6回分（1660, 1663, 1664, 1665, 1666, 1668, 1669）の公式確定済み totoGOAL3 履歴レコード + 第1670回 totoGOAL3
  const settledGoal3Nos = [1660, 1663, 1664, 1665, 1666, 1668, 1669];
  const goal3Budget = 800;

  const historicalGoal3Rounds: Goal3RoundRecord[] = [];
  for (const rNo of settledGoal3Nos) {
    const sp = OFFICIAL_ROUNDS_CATALOG[rNo];
    if (!sp?.goal3) continue;
    const g3Matches = convertGoal3SpecToMatches(sp.goal3.matches, true);
    const g3Out = runGoal3PredictionEngine(
      g3Matches,
      goal3Budget,
      sp.goal3.salesAmount,
      sp.goal3.carryOver,
      learning
    );
    // actualScore を維持
    g3Out.updatedMatches.forEach((m, idx) => {
      m.homeTeam.actualScore = sp.goal3!.matches[idx].homeTeam.actualScore;
      m.awayTeam.actualScore = sp.goal3!.matches[idx].awayTeam.actualScore;
    });

    const flatTeams = g3Out.updatedMatches.flatMap((m) => [
      m.homeTeam,
      m.awayTeam,
    ]);
    const baseHits = flatTeams.reduce(
      (acc, t) =>
        acc +
        (t.actualScore !== undefined && t.baselinePicks.includes(t.actualScore)
          ? 1
          : 0),
      0
    );
    const adaptHits = flatTeams.reduce(
      (acc, t) =>
        acc +
        (t.actualScore !== undefined &&
        t.recommendedPicks.includes(t.actualScore)
          ? 1
          : 0),
      0
    );

    historicalGoal3Rounds.push({
      id: `round-${rNo}-goal3`,
      roundNo: rNo,
      lotteryType: "goal3",
      createdAt: `${sp.date}T10:00:00+09:00`,
      salesAmount: sp.goal3.salesAmount,
      carryOver: sp.goal3.carryOver,
      deadline: sp.deadline,
      matches: g3Out.updatedMatches,
      budget: goal3Budget,
      baselineCombinations: g3Out.baselineCombinations,
      combinations: g3Out.combinations,
      baselineEstDividends: g3Out.baselineEstDividends,
      estDividends: g3Out.estDividends,
      isSettled: true,
      baselineHitCount: baseHits,
      adaptiveHitCount: adaptHits,
      actualFirstPayout: sp.goal3.actualFirstPayout,
      actualSecondPayout: sp.goal3.actualSecondPayout,
    });
  }

  const g3Spec1670 = spec1670.goal3!;
  const goal3EngineOut1670 = runGoal3PredictionEngine(
    ROUND_1670_GOAL3_MATCHES,
    goal3Budget,
    g3Spec1670.salesAmount,
    g3Spec1670.carryOver,
    learning
  );

  const round1670Goal3: Goal3RoundRecord = {
    id: "round-1670-goal3",
    roundNo: 1670,
    lotteryType: "goal3",
    createdAt: "2026-11-07T12:00:00+09:00",
    salesAmount: g3Spec1670.salesAmount,
    carryOver: g3Spec1670.carryOver,
    deadline: spec1670.deadline,
    matches: goal3EngineOut1670.updatedMatches,
    budget: goal3Budget,
    baselineCombinations: goal3EngineOut1670.baselineCombinations,
    combinations: goal3EngineOut1670.combinations,
    baselineEstDividends: goal3EngineOut1670.baselineEstDividends,
    estDividends: goal3EngineOut1670.estDividends,
    isSettled: false,
  };

  return {
    rounds: [
      ...historicalRounds,
      round1670Toto,
      round1670MiniA,
      round1670MiniB,
    ],
    goal3Rounds: [...historicalGoal3Rounds, round1670Goal3],
  };
}
