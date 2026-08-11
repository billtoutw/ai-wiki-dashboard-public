"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import {
  BrainCircuit,
  LayoutGrid,
  MessageSquareMore,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

import { AICopilotWorkspace } from "@/components/ai-copilot";
import { InsightCollisionView } from "@/components/insight-collision-view";
import { KnowledgeCardGrid } from "@/components/knowledge-card-grid";
import { KnowledgeGraphView } from "@/components/knowledge-graph-view";
import {
  buildLookupKeys,
  normalizeLookupValue,
  type KnowledgeCategory,
  type KnowledgeCard,
  WIKILINK_PATTERN,
} from "@/lib/knowledge-cards";

type TabKey = "graph" | "cards" | "insights" | "copilot";

type GraphNode = {
  id: string;
  label: string;
  category: KnowledgeCard["category"];
  kind: KnowledgeCard["kind"];
};

type GraphLink = {
  source: string;
  target: string;
  key: string;
};

const TAB_COPY: Record<TabKey, { title: string; description: string; icon: LucideIcon }> = {
  graph: {
    title: "知識圖譜",
    description: "從關聯圖直接查看概念、來源與雙向連結如何彼此牽動。",
    icon: BrainCircuit,
  },
  cards: {
    title: "卡片筆記",
    description: "用卡片瀑布流閱讀知識庫，保留熟悉的筆記卡片節奏。",
    icon: LayoutGrid,
  },
  insights: {
    title: "洞見工作台",
    description: "讓洞見在來源、概念與其他洞見之間漂流，捕捉意外撞出的問題。",
    icon: Sparkles,
  },
  copilot: {
    title: "AI Copilot",
    description: "用整頁空間詢問目前頁面、概念關聯與整座知識庫。",
    icon: MessageSquareMore,
  },
};

const NoteDrawer = dynamic(
  () => import("@/components/note-drawer").then((module) => module.NoteDrawer),
  { ssr: false },
);

export function KnowledgeHome({
  cards,
  homeContext,
  sourceCategoryOrder,
}: {
  cards: KnowledgeCard[];
  homeContext: string;
  sourceCategoryOrder: string[];
}) {
  const [activeTab, setActiveTab] = useState<TabKey>(() =>
    typeof window !== "undefined" && window.innerWidth < 768 ? "cards" : "graph",
  );
  const [selectedNote, setSelectedNote] = useState<KnowledgeCard | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [historyIds, setHistoryIds] = useState<string[]>([]);
  const [activeCardCategory, setActiveCardCategory] = useState<KnowledgeCategory>("重要概念");

  const visibleCards = useMemo(
    () => cards.filter((card) => card.isVisible !== false),
    [cards],
  );

  const availableCardCategories = useMemo(
    () => {
      const visibleCategorySet = new Set(visibleCards.map((card) => card.category));
      const orderedCategories = [
        "重要概念",
        ...sourceCategoryOrder,
        ...visibleCards.map((card) => card.category),
      ];

      return [...new Set(orderedCategories)].filter((category) => visibleCategorySet.has(category));
    },
    [sourceCategoryOrder, visibleCards],
  );
  const resolvedCardCategory = availableCardCategories.includes(activeCardCategory)
    ? activeCardCategory
    : (availableCardCategories[0] ?? "重要概念");

  const filteredCards = useMemo(
    () => visibleCards.filter((card) => card.category === resolvedCardCategory),
    [resolvedCardCategory, visibleCards],
  );

  const cardLookup = useMemo(() => {
    const lookup = new Map<string, KnowledgeCard>();

    for (const card of cards) {
      for (const key of buildLookupKeys(card)) {
        if (!lookup.has(key)) {
          lookup.set(key, card);
        }
      }
    }

    return lookup;
  }, [cards]);

  const graphData = useMemo(() => {
    const nodes: GraphNode[] = cards.map((card) => ({
      id: card.id,
      label: card.title,
      category: card.category,
      kind: card.kind,
    }));
    const links = new Map<string, GraphLink>();

    for (const card of cards) {
      for (const match of card.content.matchAll(WIKILINK_PATTERN)) {
        const target = cardLookup.get(normalizeLookupValue(match[1]));
        if (!target || target.id === card.id) {
          continue;
        }

        const sourceId = card.id;
        const targetId = target.id;
        const [first, second] = [sourceId, targetId].sort();
        const key = `${first}::${second}`;

        if (!links.has(key)) {
          links.set(key, { source: sourceId, target: targetId, key });
        }
      }
    }

    return {
      nodes,
      links: [...links.values()],
    };
  }, [cardLookup, cards]);

  const currentNote = useMemo(() => {
    if (!isDrawerOpen) {
      return null;
    }

    return selectedNote;
  }, [isDrawerOpen, selectedNote]);

  const canGoBack = historyIds.length > 1;
  const activeTabCopy = TAB_COPY[activeTab];
  const ActiveTabIcon = activeTabCopy.icon;

  const pageContext = useMemo(() => {
    if (currentNote) {
      return {
        title: currentNote.title,
        path: `/${currentNote.slug}`,
        content: [
          `標題：${currentNote.title}`,
          `分類：${currentNote.category}`,
          `摘要：${currentNote.summary}`,
          "全文：",
          currentNote.content,
        ].join("\n"),
      };
    }

    return {
      title: "首頁：知識庫視角",
      path: "/",
      content: [
        homeContext,
        "目前頁面提供四種知識視角：知識圖譜、卡片筆記、洞見工作台與 AI Copilot。",
        "在手機上以卡片筆記、洞見工作台與 AI Copilot 為主；在桌機上可自由切換圖譜、卡片、洞見與問答視角。",
      ].join("\n"),
    };
  }, [currentNote, homeContext]);

  const openNote = (note: KnowledgeCard) => {
    setSelectedNote(note);
    setIsDrawerOpen(true);
    setHistoryIds([note.id]);
  };

  const navigateToTarget = (target: string) => {
    const nextNote = cardLookup.get(normalizeLookupValue(target));
    if (!nextNote) {
      return;
    }

    setSelectedNote(nextNote);
    setIsDrawerOpen(true);
    setHistoryIds((current) => {
      if (current[current.length - 1] === nextNote.id) {
        return current;
      }

      return [...current, nextNote.id];
    });
  };

  const goBack = () => {
    if (!canGoBack) {
      return;
    }

    setHistoryIds((current) => {
      const nextHistory = current.slice(0, -1);
      const previousId = nextHistory[nextHistory.length - 1];
      setSelectedNote(cards.find((card) => card.id === previousId) ?? null);
      return nextHistory;
    });
  };

  const closeDrawer = () => {
    setIsDrawerOpen(false);
  };

  return (
    <>
      <main className="min-h-screen px-5 py-5 md:px-8 xl:px-10">
        <div className="mx-auto flex w-full max-w-[1720px] flex-col gap-8">
          <header className="rounded-[32px] border border-white/10 bg-slate-950/84 px-5 py-6 shadow-[0_18px_60px_rgba(15,23,42,0.28)] backdrop-blur-2xl sm:px-6 md:px-8 md:py-8">
            <div className="space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-4 py-2 text-sm font-medium text-cyan-100">
                <ActiveTabIcon className="h-4 w-4" />
                Knowledge Views
              </div>

              <div className="max-w-5xl space-y-4">
                <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl md:text-5xl">
                  AI Wiki Dashboard
                </h1>
                <p className="max-w-3xl text-sm leading-7 text-slate-200 sm:text-base md:text-lg md:leading-8">
                  以 Markdown 筆記建立知識圖譜、卡片瀏覽、洞見工作台與 AI Copilot，探索你的內容與思考脈絡。
                </p>
              </div>
            </div>
          </header>

          <section className="rounded-[28px] border border-white/10 bg-slate-950/80 p-3 backdrop-blur-2xl">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
              {(
                [
                  ["graph", "知識圖譜"],
                  ["cards", "卡片筆記"],
                  ["insights", "洞見工作台"],
                  ["copilot", "AI Copilot"],
                ] as const
              ).map(([tab, label]) => {
                const active = tab === activeTab;

                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`${tab === "graph" ? "hidden md:block" : ""} min-h-[104px] rounded-[22px] border px-4 py-4 text-left transition sm:px-5 ${
                      active
                        ? "border-cyan-400/30 bg-cyan-400/14 shadow-[0_12px_36px_rgba(8,145,178,0.15)]"
                        : "border-white/8 bg-slate-900/82 hover:border-cyan-400/20 hover:bg-slate-900/92"
                    }`}
                  >
                    <p className="text-sm font-medium text-white sm:text-base">{label}</p>
                    <p className="mt-2 text-xs leading-6 text-slate-300 sm:text-sm sm:leading-7">
                      {TAB_COPY[tab].description}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {activeTab === "graph" ? (
            <>
              <div className="hidden md:block">
                <KnowledgeGraphView
                  data={graphData}
                  onSelect={(noteId) => {
                    const note = cards.find((card) => card.id === noteId);
                    if (note) {
                      openNote(note);
                    }
                  }}
                />
              </div>

              <div className="space-y-5 md:hidden">
                <section className="rounded-[24px] border border-white/10 bg-slate-950/80 p-3 backdrop-blur-2xl">
                  <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                    {availableCardCategories.map((category) => {
                      const active = category === resolvedCardCategory;

                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => setActiveCardCategory(category)}
                          className={`shrink-0 rounded-full border px-4 py-2.5 text-sm transition ${
                            active
                              ? "border-cyan-400/30 bg-cyan-400/14 text-cyan-100 shadow-[0_10px_28px_rgba(8,145,178,0.14)]"
                              : "border-white/10 bg-slate-900/82 text-slate-200 hover:border-cyan-400/20 hover:bg-slate-900/92 hover:text-white"
                          }`}
                        >
                          {category}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <KnowledgeCardGrid cards={filteredCards} onSelect={openNote} />
              </div>
            </>
          ) : activeTab === "insights" ? (
            <InsightCollisionView cards={cards} onSelect={openNote} />
          ) : activeTab === "copilot" ? (
            <AICopilotWorkspace pageContext={pageContext} />
          ) : (
            <div className="space-y-5">
              <section className="rounded-[24px] border border-white/10 bg-slate-950/80 p-3 backdrop-blur-2xl">
                <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible md:pb-0">
                  {availableCardCategories.map((category) => {
                    const active = category === resolvedCardCategory;

                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setActiveCardCategory(category)}
                        className={`shrink-0 rounded-full border px-4 py-2.5 text-sm transition ${
                          active
                            ? "border-cyan-400/30 bg-cyan-400/14 text-cyan-100 shadow-[0_10px_28px_rgba(8,145,178,0.14)]"
                            : "border-white/10 bg-slate-900/82 text-slate-200 hover:border-cyan-400/20 hover:bg-slate-900/92 hover:text-white"
                        }`}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>
              </section>

              <KnowledgeCardGrid cards={filteredCards} onSelect={openNote} />
            </div>
          )}
        </div>
      </main>

      <NoteDrawer
        isOpen={isDrawerOpen}
        note={currentNote}
        canGoBack={canGoBack}
        onClose={closeDrawer}
        onBack={goBack}
        onNavigate={navigateToTarget}
      />
    </>
  );
}
