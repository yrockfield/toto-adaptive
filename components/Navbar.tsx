"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CheckCircle2,
  CloudDownload,
  LayoutDashboard,
  PiggyBank,
  Sparkles,
} from "lucide-react";
import { registerNewRoundInDb } from "@/lib/db";
import { DataFetchModal } from "./DataFetchModal";

interface NavbarProps {
  settledCount: number;
  onOpenSettleModal?: () => void;
  onOpenDataFetchModal?: () => void;
  onDataUpdated?: () => Promise<void> | void;
}

export function Navbar({
  settledCount,
  onOpenDataFetchModal,
  onDataUpdated,
}: NavbarProps) {
  const pathname = usePathname();
  const [internalFetchOpen, setInternalFetchOpen] = useState(false);

  const handleClickDataFetch = () => {
    if (onOpenDataFetchModal) {
      onOpenDataFetchModal();
    } else {
      setInternalFetchOpen(true);
    }
  };

  const navLinkClass = (active: boolean) =>
    `px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold border transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
      active
        ? "bg-indigo-600 text-white border-indigo-500 shadow-sm"
        : "bg-slate-800/90 text-slate-200 border-slate-700 hover:bg-slate-700"
    }`;

  return (
    <>
      <header className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 sm:p-4 mb-4 shadow-md backdrop-blur">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm sm:text-base shadow-sm hover:bg-indigo-500 transition shrink-0"
              >
                xG
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Link
                    href="/"
                    className="text-base sm:text-lg font-bold tracking-tight text-slate-100 hover:text-indigo-300 transition"
                  >
                    totoEdge AI
                  </Link>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    学習 {settledCount}回
                  </span>
                </div>
                <p className="hidden md:block text-xs text-slate-400 mt-0.5 truncate">
                  xG × 投票率Gap × 過去実績フィードバックによる期待値予想
                </p>
              </div>
            </div>
          </div>

          <nav className="grid grid-cols-5 lg:flex lg:items-center gap-1.5 sm:gap-2">
            <Link href="/" className={navLinkClass(pathname === "/")}>
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">予想</span>
              <span className="hidden sm:inline">予想ダッシュボード</span>
            </Link>

            <Link
              href="/goal3-ops"
              className={navLinkClass(pathname === "/goal3-ops")}
            >
              <PiggyBank className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">G3運用</span>
              <span className="hidden sm:inline">GOAL3資金運用</span>
            </Link>

            <Link
              href="/settle"
              className={navLinkClass(pathname === "/settle")}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">答え合わせ</span>
              <span className="hidden sm:inline">結果入力・答え合わせ</span>
            </Link>

            <Link
              href="/analytics"
              className={navLinkClass(pathname === "/analytics")}
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">成長</span>
              <span className="hidden sm:inline">成長トラッカー</span>
            </Link>

            <button
              type="button"
              onClick={handleClickDataFetch}
              className="px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold bg-slate-800/90 text-sky-300 border border-sky-500/30 hover:bg-slate-700 transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <CloudDownload className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">取得</span>
              <span className="hidden sm:inline">データ取得</span>
            </button>
          </nav>
        </div>
      </header>

      {!onOpenDataFetchModal && (
        <DataFetchModal
          isOpen={internalFetchOpen}
          onClose={() => setInternalFetchOpen(false)}
          defaultNextRoundNo={1672}
          onRegisterNewRound={async (payload) => {
            await registerNewRoundInDb(payload);
            if (onDataUpdated) {
              await onDataUpdated();
            }
          }}
        />
      )}
    </>
  );
}
