"use client";

import dynamic from "next/dynamic";

import type { KnowledgeCard } from "@/lib/knowledge-cards";

const KnowledgeHome = dynamic(
  () => import("@/components/knowledge-home").then((module) => module.KnowledgeHome),
  {
    ssr: false,
    loading: () => (
      <main className="min-h-screen px-5 py-5 md:px-8 xl:px-10">
        <div className="mx-auto flex w-full max-w-[1720px] flex-col gap-8">
          <div className="rounded-[32px] border border-white/10 bg-slate-950/84 px-5 py-6 shadow-[0_18px_60px_rgba(15,23,42,0.28)] backdrop-blur-2xl sm:px-6 md:px-8 md:py-8">
            <div className="space-y-4">
              <div className="h-8 w-40 rounded-full bg-slate-800/90" />
              <div className="h-12 w-72 rounded-2xl bg-slate-800/80" />
              <div className="h-6 w-full max-w-3xl rounded-xl bg-slate-900/80" />
            </div>
          </div>

          <div className="rounded-[28px] border border-white/10 bg-slate-950/80 p-3 backdrop-blur-2xl">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              <div className="min-h-[104px] rounded-[22px] border border-white/8 bg-slate-900/82" />
              <div className="min-h-[104px] rounded-[22px] border border-cyan-400/20 bg-cyan-400/10" />
              <div className="min-h-[104px] rounded-[22px] border border-white/8 bg-slate-900/82" />
            </div>
          </div>

          <div className="space-y-5">
            <div className="rounded-[24px] border border-white/10 bg-slate-950/80 p-3 backdrop-blur-2xl">
              <div className="flex gap-3 overflow-hidden">
                <div className="h-10 w-24 rounded-full bg-cyan-400/12" />
                <div className="h-10 w-24 rounded-full bg-slate-900/82" />
                <div className="h-10 w-24 rounded-full bg-slate-900/82" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div
                  key={index}
                  className="overflow-hidden rounded-[28px] border border-white/10 bg-slate-950/88 p-5"
                >
                  <div className="space-y-4">
                    <div className="h-6 w-20 rounded-full bg-cyan-400/12" />
                    <div className="h-8 w-3/4 rounded-xl bg-slate-800/90" />
                    <div className="h-20 rounded-2xl bg-slate-900/84" />
                    <div className="h-5 w-24 rounded-lg bg-slate-900/70" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    ),
  },
);

export function KnowledgeHomeClient({
  cards,
  homeContext,
  sourceCategoryOrder,
}: {
  cards: KnowledgeCard[];
  homeContext: string;
  sourceCategoryOrder: string[];
}) {
  return (
    <KnowledgeHome
      cards={cards}
      homeContext={homeContext}
      sourceCategoryOrder={sourceCategoryOrder}
    />
  );
}
