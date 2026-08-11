"use client";

import { ArrowUpRight, BookOpenText } from "lucide-react";

import { getDisplayDateLabel, type KnowledgeCard } from "@/lib/knowledge-cards";

export function KnowledgeCardGrid({
  cards,
  onSelect,
}: {
  cards: KnowledgeCard[];
  onSelect: (card: KnowledgeCard) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-3 lg:grid-cols-4">
      {cards.map((card) => (
        <article
          key={card.id}
          className="group relative overflow-hidden rounded-[28px] border border-transparent bg-gradient-to-br from-cyan-400/20 via-white/8 to-indigo-400/15 p-[1px] transition duration-300 hover:-translate-y-1 hover:scale-[1.015] hover:shadow-[0_22px_80px_rgba(15,23,42,0.42)]"
          role="button"
          tabIndex={0}
          onClick={() => onSelect(card)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onSelect(card);
            }
          }}
        >
          <div className="flex h-full flex-col rounded-[27px] bg-slate-950/88 p-5 backdrop-blur-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <span className="inline-flex rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-xs text-cyan-100">
                    {card.category}
                  </span>
                </div>

                <h2 className="text-xl font-semibold leading-8 text-white">{card.title}</h2>
              </div>

              <div className="rounded-2xl border border-white/10 bg-slate-900/84 p-2 text-slate-300">
                <BookOpenText className="h-4 w-4" />
              </div>
            </div>

            <p className="mt-4 flex-1 text-sm leading-7 text-slate-300">{truncateText(card.summary, 50)}</p>

            <div className="mt-6 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              {getDisplayDateLabel(card) ? (
                <span className="text-xs uppercase tracking-[0.24em] text-slate-400">
                  {getDisplayDateLabel(card)}
                </span>
              ) : null}
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(card);
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-4 py-2 text-sm text-cyan-100 transition hover:bg-cyan-400/16 sm:ml-auto sm:w-auto"
              >
                閱覽全文
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function truncateText(text: string, maxLength: number): string {
  const characters = Array.from(text);
  if (characters.length <= maxLength) {
    return text;
  }

  return `${characters.slice(0, maxLength).join("")}…`;
}
