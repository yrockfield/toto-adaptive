import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "totoEdge AI | 期待値最適化＆自己学習型 toto/mini toto/GOAL3 予想システム",
  description:
    "公式投票率の歪み(Gap/Edge) × 戦術指標xG × IndexedDB過去実績自己学習によるtoto期待値最適化エンジン",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className="dark">
      <body className="min-h-screen bg-[#090d16] text-slate-100 antialiased overflow-x-hidden">
        <div className="max-w-7xl mx-auto px-3 py-3 sm:px-4 sm:py-4 md:p-6">
          {children}
        </div>
      </body>
    </html>
  );
}

