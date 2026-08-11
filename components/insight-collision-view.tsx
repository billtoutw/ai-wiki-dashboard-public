"use client";

import { Sparkles } from "lucide-react";
import { useMemo, useState } from "react";

import {
  buildLookupKeys,
  normalizeLookupValue,
  type KnowledgeCard,
  WIKILINK_PATTERN,
} from "@/lib/knowledge-cards";

type InsightRelation = {
  id: string;
  label: string;
  target: KnowledgeCard;
};

type InsightItem = {
  card: KnowledgeCard;
  coreClaim: string;
  relations: InsightRelation[];
  questions: string[];
};

type InsightConstellation = {
  id: string;
  label: string;
  question: string;
  insightSlugs: string[];
};

type WalkTrailItem = {
  id: string;
  insightIds: string[];
  modeLabel: string;
  question: string;
  insightTitles: string[];
  reason: string;
  tensionTags: string[];
  spark?: CollisionSpark;
};

type ConceptSeed = {
  id: string;
  title: string;
  prompt: string;
  insightTitles: string[];
  tensionTags: string[];
};

type CollisionSpark = {
  question: string;
  why: string;
  conceptName: string;
  tensionLine: string;
  followUps: string[];
};

const DESK_MAX_INSIGHTS = 4;

export function InsightCollisionView({
  cards,
  onSelect,
}: {
  cards: KnowledgeCard[];
  onSelect: (card: KnowledgeCard) => void;
}) {
  const lookup = useMemo(() => buildCardLookup(cards), [cards]);
  const insightMapCard = useMemo(
    () => cards.find((card) => card.slug === "洞見/洞見地圖"),
    [cards],
  );
  const insightItems = useMemo(() => {
    return cards
      .filter((card) => card.isVisible !== false && isInsightCard(card))
      .map((card) => ({
        card,
        coreClaim: extractSectionText(card.content, "核心判斷"),
        relations: extractRelations(card, lookup),
        questions: extractSectionBullets(card.content, "碰撞問題").slice(0, 3),
      }));
  }, [cards, lookup]);
  const insightItemByCardId = useMemo(
    () => new Map(insightItems.map((insight) => [insight.card.id, insight])),
    [insightItems],
  );
  const constellations = useMemo(
    () => buildConstellationsFromMap(insightMapCard?.content ?? "", insightItems),
    [insightItems, insightMapCard],
  );
  const [activeConstellationId, setActiveConstellationId] = useState("");
  const [deskInsightIds, setDeskInsightIds] = useState<string[]>([]);
  const [aiSpark, setAiSpark] = useState<CollisionSpark | null>(null);
  const [isGeneratingSpark, setIsGeneratingSpark] = useState(false);
  const [sparkError, setSparkError] = useState("");
  const [conceptSeedDraft, setConceptSeedDraft] = useState("");
  const [conceptSeeds, setConceptSeeds] = useState<ConceptSeed[]>([]);
  const [walkTrail, setWalkTrail] = useState<WalkTrailItem[]>([]);
  const [walkTrailOpen, setWalkTrailOpen] = useState(false);
  const activeConstellation =
    constellations.find((constellation) => constellation.id === activeConstellationId) ??
    constellations[0];
  const visibleInsightItems = useMemo(
    () => selectConstellationInsights(insightItems, activeConstellation),
    [activeConstellation, insightItems],
  );
  const activeQuestionText = activeConstellation?.question ?? "";
  const deskInsightItems = useMemo(
    () =>
      deskInsightIds
        .map((insightId) => insightItemByCardId.get(insightId))
        .filter((insight): insight is InsightItem => Boolean(insight)),
    [deskInsightIds, insightItemByCardId],
  );
  const deskTensionTags = useMemo(
    () =>
      uniqueValues(
        deskInsightItems.flatMap((insight) =>
          inferTensionTags(`${insight.card.title} ${insight.coreClaim}`),
        ),
      ).slice(0, 4),
    [deskInsightItems],
  );
  const collisionDeskPrompt = useMemo(
    () =>
      buildCollisionDeskPrompt({
        activeQuestionText,
        insightItems: deskInsightItems,
        tensionTags: deskTensionTags,
      }),
    [activeQuestionText, deskInsightItems, deskTensionTags],
  );
  const suggestedConceptTitle = useMemo(
    () => aiSpark?.conceptName || buildSuggestedConceptTitle(deskInsightItems, deskTensionTags),
    [aiSpark?.conceptName, deskInsightItems, deskTensionTags],
  );
  const suggestedDeskItems = useMemo(
    () =>
      (activeConstellationId ? visibleInsightItems : insightItems)
        .filter((insight) => !deskInsightIds.includes(insight.card.id))
        .slice(0, 3),
    [activeConstellationId, deskInsightIds, insightItems, visibleInsightItems],
  );
  const activePoolItems =
    activeConstellationId && visibleInsightItems.length >= 2
      ? visibleInsightItems
      : insightItems;
  const activePoolLabel = activeConstellationId
    ? activeConstellation.label
    : "全部洞見";

  const chooseConstellation = (constellationId: string) => {
    setActiveConstellationId(constellationId);
    setAiSpark(null);
    setSparkError("");
  };

  const createInsightFromTrail = (item: WalkTrailItem) => {
    setConceptSeeds((currentSeeds) =>
      upsertConceptSeed(
        currentSeeds,
        {
          id: `seed:${Date.now()}`,
          title: item.spark?.conceptName ?? `洞見草稿：${shortenTitle(item.question)}`,
          prompt: [
            item.question,
            item.reason ? `碰撞理由：${item.reason}` : "",
            item.insightTitles.length > 0
              ? `來源卡片：${item.insightTitles.join(" / ")}`
              : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
          insightTitles: item.insightTitles,
          tensionTags: item.tensionTags,
        },
      ),
    );
    setConceptSeedDraft(item.question);
    scrollToCollisionDesk();
  };

  const dropTrailItem = (itemId: string) => {
    setWalkTrail((currentTrail) => currentTrail.filter((item) => item.id !== itemId));
  };

  const addInsightToDesk = (insight: InsightItem) => {
    setDeskInsightIds((currentIds) => {
      if (currentIds.includes(insight.card.id)) {
        return currentIds;
      }

      const nextIds = [...currentIds, insight.card.id];
      return nextIds.length > DESK_MAX_INSIGHTS
        ? nextIds.slice(nextIds.length - DESK_MAX_INSIGHTS)
        : nextIds;
    });
    setAiSpark(null);
    setSparkError("");
    scrollToCollisionDesk();
  };

  const removeInsightFromDesk = (insightId: string) => {
    setDeskInsightIds((currentIds) =>
      currentIds.filter((currentId) => currentId !== insightId),
    );
    setAiSpark(null);
    setSparkError("");
  };

  const clearDesk = () => {
    setDeskInsightIds([]);
    setAiSpark(null);
    setSparkError("");
    setConceptSeedDraft("");
  };

  const loadTrailItemToDesk = (item: WalkTrailItem) => {
    setDeskInsightIds(item.insightIds.slice(0, DESK_MAX_INSIGHTS));
    setAiSpark(item.spark ?? buildSparkFromTrailItem(item));
    setSparkError("");
    setConceptSeedDraft(item.question);
    scrollToCollisionDesk();
  };

  const saveConceptSeed = () => {
    if (deskInsightItems.length < 2) {
      return;
    }

    const draft = conceptSeedDraft.trim();
    const title = aiSpark?.conceptName || draft || suggestedConceptTitle;
    setConceptSeeds((currentSeeds) =>
      upsertConceptSeed(currentSeeds, {
        id: `seed:${Date.now()}`,
        title,
        prompt: draft || aiSpark?.question || collisionDeskPrompt,
        insightTitles: deskInsightItems.map((insight) => insight.card.title),
        tensionTags: deskTensionTags,
      }),
    );
    setConceptSeedDraft("");
  };

  const requestAISpark = async (items = deskInsightItems) => {
    if (items.length < 2 || isGeneratingSpark) {
      return;
    }

    setIsGeneratingSpark(true);
    setSparkError("");

    try {
      const response = await fetch("/api/insight-collision", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          activeQuestion: activeQuestionText,
          insights: items.map(serializeInsightForCollision),
        }),
      });
      const payload = (await response.json()) as Partial<CollisionSpark> & {
        error?: string;
      };

      if (!response.ok || payload.error) {
        throw new Error(payload.error ?? "AI 火花生成失敗。");
      }

      const spark = normalizeCollisionSpark(payload);
      setAiSpark(spark);
      setConceptSeedDraft(spark.question);
      setWalkTrail((currentTrail) =>
        [
          buildAiWalkTrailItem({
            insightItems: items,
            spark,
          }),
          ...currentTrail,
        ].slice(0, 6),
      );
      setWalkTrailOpen(true);
    } catch (error) {
      setSparkError(error instanceof Error ? error.message : "AI 火花生成失敗。");
    } finally {
      setIsGeneratingSpark(false);
    }
  };

  const drawRandomCollision = (lockedIndex?: 0 | 1) => {
    const lockedInsight =
      lockedIndex === undefined ? undefined : deskInsightItems[lockedIndex];
    const randomPair = pickRandomCollisionPair(activePoolItems, lockedInsight);
    const nextItems =
      lockedIndex === 1 && lockedInsight && randomPair[1]
        ? [randomPair[1], lockedInsight]
        : randomPair;

    if (nextItems.length < 2) {
      return;
    }

    setDeskInsightIds(nextItems.map((insight) => insight.card.id));
    setAiSpark(null);
    setSparkError("");
    scrollToCollisionDesk();
  };

  if (insightItems.length === 0 || !activeConstellation) {
    return (
      <section className="rounded-[32px] border border-white/10 bg-slate-950/82 px-5 py-8 text-slate-200 shadow-[0_18px_60px_rgba(15,23,42,0.28)] backdrop-blur-2xl">
        <p className="text-sm leading-7">
          洞見資料夾裡還沒有可碰撞的正式卡片。先讓幾張卡進入索引，這裡就會開始漫步。
        </p>
      </section>
    );
  }

  return (
    <section className="relative min-h-[76vh] overflow-hidden rounded-[32px] border border-white/10 bg-slate-950/84 shadow-[0_18px_60px_rgba(15,23,42,0.28)] backdrop-blur-2xl">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_26%_22%,rgba(34,211,238,0.16),transparent_30%),radial-gradient(circle_at_72%_58%,rgba(244,114,182,0.12),transparent_31%),linear-gradient(135deg,rgba(2,6,23,0.92),rgba(15,23,42,0.78))]" />

      <div className="relative z-30 flex flex-col gap-5 border-b border-white/8 px-4 py-4 sm:px-5 md:flex-row md:items-start md:justify-between md:px-6">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-300/20 bg-fuchsia-300/10 px-3 py-1.5 text-xs font-medium text-fuchsia-100">
            <Sparkles className="h-4 w-4" />
            Insight Workbench
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              洞見工作台
            </h2>
            <p className="max-w-2xl text-sm leading-7 text-slate-200 sm:text-base sm:leading-8">
              先攤開卡片，再把幾張放到同一張桌上，試著把 A 與 B 之間冒出的新觀念命名出來。
            </p>
          </div>
        </div>

        <div className="rounded-[8px] border border-white/10 bg-white/[0.04] px-4 py-3 text-sm leading-7 text-slate-300 md:max-w-[300px]">
          抽卡只負責把卡放上桌；真正消耗 API 的動作，是你按下「生成 AI 火花」那一刻。
        </div>
      </div>

      <div className="relative z-30 border-b border-white/8 px-4 py-3 sm:px-5 md:px-6">
        <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 max-w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] md:flex-wrap md:overflow-visible md:pb-0 [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => chooseConstellation("")}
              className={`shrink-0 rounded-full border px-3 py-2 text-left text-xs transition sm:px-4 sm:text-sm ${
                activeConstellationId === ""
                  ? "border-fuchsia-300/45 bg-fuchsia-300/14 text-fuchsia-50 shadow-[0_10px_28px_rgba(244,114,182,0.12)]"
                  : "border-white/10 bg-slate-900/72 text-slate-300 hover:border-cyan-300/24 hover:text-white"
              }`}
            >
              <span>全部洞見</span>
              <span className="ml-2 text-[11px] text-slate-400">{insightItems.length}</span>
            </button>
            {constellations.map((constellation) => {
              const active = constellation.id === activeConstellationId;
              const count = selectConstellationInsights(insightItems, constellation).length;

              return (
                <button
                  key={constellation.id}
                  type="button"
                  onClick={() => chooseConstellation(constellation.id)}
                  className={`shrink-0 rounded-full border px-3 py-2 text-left text-xs transition sm:px-4 sm:text-sm ${
                    active
                      ? "border-fuchsia-300/45 bg-fuchsia-300/14 text-fuchsia-50 shadow-[0_10px_28px_rgba(244,114,182,0.12)]"
                      : "border-white/10 bg-slate-900/72 text-slate-300 hover:border-cyan-300/24 hover:text-white"
                  }`}
                >
                  <span>{constellation.label}</span>
                  <span className="ml-2 text-[11px] text-slate-400">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2 flex flex-col gap-2 text-xs leading-5 text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <p>
            目前抽卡池：{activePoolLabel}，共 {activePoolItems.length} 張洞見。
          </p>
        </div>
      </div>

      <div className="relative z-20 px-4 py-5 sm:px-5 md:px-6">
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <CollisionDesk
            activePoolLabel={activePoolLabel}
            aiSpark={aiSpark}
            conceptSeedDraft={conceptSeedDraft}
            deskInsightItems={deskInsightItems}
            isGeneratingSpark={isGeneratingSpark}
            sparkError={sparkError}
            suggestedConceptTitle={suggestedConceptTitle}
            suggestedDeskItems={suggestedDeskItems}
            onAddInsight={addInsightToDesk}
            onClear={clearDesk}
            onDrawRandom={() => drawRandomCollision()}
            onDraftChange={setConceptSeedDraft}
            onGenerateSpark={() => requestAISpark()}
            onLockLeft={() => drawRandomCollision(0)}
            onLockRight={() => drawRandomCollision(1)}
            onOpen={onSelect}
            onRemove={removeInsightFromDesk}
            onSave={saveConceptSeed}
          />

          <div className="space-y-5 xl:sticky xl:top-4 xl:self-start">
            <ConceptSeedPanel seeds={conceptSeeds} />
          </div>
        </div>
      </div>

      <WalkTrailPanel
        isOpen={walkTrailOpen}
        onClose={() => setWalkTrailOpen(false)}
        onCreateInsight={createInsightFromTrail}
        onDrop={dropTrailItem}
        onLoadToDesk={loadTrailItemToDesk}
        onOpen={() => setWalkTrailOpen(true)}
        trail={walkTrail}
      />
    </section>
  );
}

function CollisionDesk({
  activePoolLabel,
  aiSpark,
  conceptSeedDraft,
  deskInsightItems,
  isGeneratingSpark,
  sparkError,
  suggestedConceptTitle,
  suggestedDeskItems,
  onAddInsight,
  onClear,
  onDraftChange,
  onDrawRandom,
  onGenerateSpark,
  onLockLeft,
  onLockRight,
  onOpen,
  onRemove,
  onSave,
}: {
  activePoolLabel: string;
  aiSpark: CollisionSpark | null;
  conceptSeedDraft: string;
  deskInsightItems: InsightItem[];
  isGeneratingSpark: boolean;
  sparkError: string;
  suggestedConceptTitle: string;
  suggestedDeskItems: InsightItem[];
  onAddInsight: (insight: InsightItem) => void;
  onClear: () => void;
  onDraftChange: (value: string) => void;
  onDrawRandom: () => void;
  onGenerateSpark: () => void;
  onLockLeft: () => void;
  onLockRight: () => void;
  onOpen: (card: KnowledgeCard) => void;
  onRemove: (insightId: string) => void;
  onSave: () => void;
}) {
  const canSave = deskInsightItems.length >= 2;

  return (
    <section
      id="collision-desk"
      className="min-w-0 rounded-[8px] border border-cyan-300/18 bg-slate-950/76 p-3 shadow-[0_20px_58px_rgba(2,6,23,0.28)] backdrop-blur-xl sm:p-4 md:p-5"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.18em] text-cyan-100">
            COLLISION DESK
          </p>
          <h3 className="mt-2 text-2xl font-semibold text-white">碰撞桌</h3>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-300">
            先從「{activePoolLabel}」抽卡，把卡片放上桌；等你按下生成，AI 才會即時問出那個你可能沒想過的問題。
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={onDrawRandom}
            disabled={isGeneratingSpark}
            className="rounded-[8px] border border-fuchsia-300/28 bg-fuchsia-300/14 px-3 py-2 text-xs font-medium text-fuchsia-50 transition hover:bg-fuchsia-300/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            抽兩張卡
          </button>
          <button
            type="button"
            onClick={onClear}
            className="rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300 transition hover:border-rose-300/28 hover:text-white"
          >
            清空桌面
          </button>
        </div>
      </div>

      <div className="mt-4 grid min-w-0 gap-3 md:grid-cols-2">
        {deskInsightItems.length > 0 ? (
          deskInsightItems.map((insight, index) => (
            <article
              key={insight.card.id}
              className="min-w-0 rounded-[8px] border border-white/10 bg-white/[0.04] p-3 md:p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="rounded-[8px] border border-cyan-300/20 bg-cyan-300/10 px-2 py-1 text-[11px] text-cyan-100">
                  桌上卡片 {index + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onRemove(insight.card.id)}
                  className="rounded-[8px] border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-400 transition hover:border-rose-300/28 hover:text-white"
                >
                  移出
                </button>
              </div>
              <h4 className="mt-3 line-clamp-2 break-words text-sm font-semibold leading-6 text-white">
                {insight.card.title}
              </h4>
              {insight.coreClaim ? (
                <p className="mt-2 line-clamp-2 break-words text-xs leading-6 text-slate-300 md:line-clamp-3">
                  {insight.coreClaim}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => onOpen(insight.card)}
                className="mt-3 text-xs font-medium text-fuchsia-100 transition hover:text-fuchsia-50"
              >
                閱讀完整洞見
              </button>
            </article>
          ))
        ) : (
          <div className="w-full rounded-[8px] border border-dashed border-white/14 bg-white/[0.025] p-4 text-sm leading-7 text-slate-400 md:col-span-2">
            先抽兩張卡放上桌；想省 API，就先多抽幾次，覺得這組有火花再生成。
          </div>
        )}
      </div>

      {deskInsightItems.length < 2 && suggestedDeskItems.length > 0 ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] sm:flex-wrap sm:overflow-visible sm:pb-0 [&::-webkit-scrollbar]:hidden">
          {suggestedDeskItems.map((insight) => (
            <button
              key={insight.card.id}
              type="button"
              onClick={() => onAddInsight(insight)}
              className="rounded-[8px] border border-cyan-300/18 bg-cyan-300/10 px-3 py-2 text-left text-xs leading-5 text-cyan-50 transition hover:bg-cyan-300/16"
            >
              放上：{insight.card.title}
            </button>
          ))}
        </div>
      ) : null}

      {deskInsightItems.length >= 2 ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={onLockLeft}
            disabled={isGeneratingSpark}
            className="rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300 transition hover:border-cyan-300/24 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            固定左卡，重抽右卡
          </button>
          <button
            type="button"
            onClick={onLockRight}
            disabled={isGeneratingSpark}
            className="rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300 transition hover:border-cyan-300/24 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            固定右卡，重抽左卡
          </button>
        </div>
      ) : null}

      <div className="mt-4 rounded-[8px] border border-fuchsia-300/18 bg-fuchsia-300/10 p-3 sm:p-4">
        <p className="text-xs font-medium tracking-[0.14em] text-fuchsia-100">
          AI 火花問題
        </p>
        <p className="mt-1 text-xs leading-5 text-slate-400">
          卡片放上桌後，再決定要不要請 AI 問出新問題。
        </p>
        <button
          type="button"
          onClick={onGenerateSpark}
          disabled={isGeneratingSpark || deskInsightItems.length < 2}
          className="mt-3 w-full rounded-[8px] border border-cyan-200/45 bg-cyan-300/18 px-4 py-3 text-sm font-semibold text-cyan-50 shadow-[0_0_30px_rgba(34,211,238,0.18)] transition hover:border-fuchsia-200/45 hover:bg-fuchsia-300/18 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/[0.04] disabled:text-slate-500 disabled:shadow-none"
        >
          {isGeneratingSpark ? "生成中..." : "生成 AI 火花"}
        </button>
        {sparkError ? (
          <p className="mt-3 rounded-[8px] border border-rose-300/20 bg-rose-300/10 px-3 py-2 text-xs leading-5 text-rose-100">
            {sparkError}
          </p>
        ) : null}
        {aiSpark ? (
          <div className="mt-3 space-y-3 rounded-[8px] border border-white/10 bg-slate-950/50 p-3 sm:p-4">
            <div>
              <p className="text-[11px] font-medium tracking-[0.12em] text-fuchsia-100">
                本次問句
              </p>
              <p className="mt-2 text-lg font-semibold leading-8 text-white sm:text-xl sm:leading-9">
                {aiSpark.question}
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-[8px] border border-white/10 bg-white/[0.04] p-3">
                <p className="text-[11px] font-medium tracking-[0.12em] text-cyan-100">
                  為什麼這樣碰撞
                </p>
                <p className="mt-2 text-sm leading-7 text-slate-200">
                  {aiSpark.why}
                </p>
              </div>
              <div className="rounded-[8px] border border-white/10 bg-white/[0.04] p-3">
                <p className="text-[11px] font-medium tracking-[0.12em] text-fuchsia-100">
                  暫名與張力
                </p>
                <p className="mt-2 text-base font-semibold leading-7 text-white">
                  {aiSpark.conceptName}
                </p>
                <p className="mt-2 text-sm leading-7 text-slate-300">
                  {aiSpark.tensionLine}
                </p>
              </div>
            </div>
            {aiSpark.followUps.length > 0 ? (
              <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] sm:flex-wrap sm:overflow-visible sm:pb-0 [&::-webkit-scrollbar]:hidden">
                {aiSpark.followUps.map((followUp) => (
                  <span
                    key={followUp}
                    className="shrink-0 rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2 text-xs leading-5 text-slate-200 sm:shrink"
                  >
                    {followUp}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px]">
        <label className="block">
          <span className="text-xs font-medium text-slate-300">
            新觀念 X 暫存
          </span>
          <textarea
            value={conceptSeedDraft}
            onChange={(event) => onDraftChange(event.target.value)}
            placeholder={`可以先寫：${suggestedConceptTitle}`}
            className="mt-2 min-h-[86px] w-full resize-y rounded-[8px] border border-white/10 bg-slate-950/70 px-3 py-3 text-sm leading-7 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-300/34 sm:min-h-[108px]"
          />
        </label>
        <div className="rounded-[8px] border border-white/10 bg-white/[0.035] p-3">
          <p className="text-xs font-medium text-slate-300">暫定命名</p>
          <p className="mt-2 text-sm font-semibold leading-6 text-white">
            {suggestedConceptTitle}
          </p>
          <button
            type="button"
            onClick={onSave}
            disabled={!canSave}
            className={`mt-4 w-full rounded-[8px] border px-3 py-2 text-xs font-medium transition ${
              canSave
                ? "border-fuchsia-300/28 bg-fuchsia-300/12 text-fuchsia-50 hover:bg-fuchsia-300/18"
                : "border-white/10 bg-white/[0.03] text-slate-600"
            }`}
          >
            存成觀念種子
          </button>
        </div>
      </div>
    </section>
  );
}

function ConceptSeedPanel({ seeds }: { seeds: ConceptSeed[] }) {
  return (
    <aside className="rounded-[8px] border border-white/10 bg-slate-950/72 p-4 shadow-[0_18px_48px_rgba(2,6,23,0.2)] backdrop-blur-xl">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-white">觀念種子</h3>
        <span className="text-[11px] text-slate-500">{seeds.length} 顆</span>
      </div>
      {seeds.length === 0 ? (
        <p className="mt-3 text-sm leading-7 text-slate-400">
          碰撞後覺得有火花，就先存成一顆種子。它不必成熟，只要能提醒你下次回來繼續想。
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {seeds.map((seed) => (
            <article key={seed.id} className="rounded-[8px] border border-white/8 bg-white/[0.035] p-3">
              <h4 className="text-sm font-semibold leading-6 text-white">
                {seed.title}
              </h4>
              <p className="mt-2 line-clamp-2 text-[11px] leading-5 text-slate-400">
                {seed.prompt}
              </p>
              <p className="mt-2 text-[11px] leading-5 text-slate-500">
                {seed.insightTitles.join(" / ")}
              </p>
              {seed.tensionTags.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {seed.tensionTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-[8px] border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] leading-4 text-slate-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </aside>
  );
}

function WalkTrailPanel({
  isOpen,
  onClose,
  onCreateInsight,
  onDrop,
  onLoadToDesk,
  onOpen,
  trail,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreateInsight: (item: WalkTrailItem) => void;
  onDrop: (itemId: string) => void;
  onLoadToDesk: (item: WalkTrailItem) => void;
  onOpen: () => void;
  trail: WalkTrailItem[];
}) {
  return (
    <>
      <button
        type="button"
        onClick={isOpen ? onClose : onOpen}
        className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-3 rounded-full border border-fuchsia-300/24 bg-slate-950/88 px-4 py-3 text-sm font-medium text-fuchsia-100 shadow-[0_18px_60px_rgba(244,114,182,0.18)] backdrop-blur-xl transition hover:border-fuchsia-200/40 hover:bg-slate-900/92 md:bottom-5 md:right-5"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-300 to-cyan-300 text-slate-950">
          <Sparkles className="h-4 w-4" />
        </span>
        <span className="hidden sm:inline">漫步路徑</span>
        <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-200">
          {trail.length}
        </span>
      </button>

      {isOpen ? (
        <aside className="fixed inset-x-3 bottom-20 top-3 z-50 flex items-end md:inset-x-auto md:bottom-24 md:right-5 md:top-5 md:w-[min(420px,calc(100vw-1.5rem))]">
          <section className="flex max-h-full w-full flex-col overflow-hidden rounded-[28px] border border-white/10 bg-slate-950/92 shadow-[0_30px_120px_rgba(15,23,42,0.62)] backdrop-blur-2xl">
            <div className="shrink-0 border-b border-white/8 px-4 py-4 sm:px-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium tracking-[0.16em] text-fuchsia-100">
                    WALK TRAIL
                  </p>
                  <h3 className="mt-2 text-base font-semibold text-white">
                    本次漫步路徑
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-slate-400">
                    只留下值得繼續處理的碰撞。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300 transition hover:text-white"
                >
                  收合
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 [scrollbar-width:none] [-ms-overflow-style:none] sm:px-5 [&::-webkit-scrollbar]:hidden">
              {trail.length === 0 ? (
                <div className="rounded-[8px] border border-dashed border-white/12 bg-white/[0.03] p-4 text-sm leading-7 text-slate-400">
                  生成 AI 火花後，這裡會保留可重現的思考路徑。
                </div>
              ) : null}

              {trail.map((item) => (
                <article key={item.id} className="rounded-[8px] border border-white/8 bg-white/[0.035] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="rounded-[8px] border border-fuchsia-300/24 bg-fuchsia-300/10 px-2 py-1 text-[11px] text-fuchsia-100">
                      {item.modeLabel}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {item.insightIds.length} 張卡
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-3 text-xs font-medium leading-5 text-slate-100">
                    {item.question}
                  </p>
                  <div className="mt-3 grid gap-2">
                    <button
                      type="button"
                      onClick={() => onCreateInsight(item)}
                      className="rounded-[8px] border border-fuchsia-300/24 bg-fuchsia-300/10 px-3 py-2 text-left text-xs font-medium text-fuchsia-50 transition hover:bg-fuchsia-300/16"
                    >
                      建立洞見
                    </button>
                    <button
                      type="button"
                      onClick={() => onDrop(item.id)}
                      className="rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2 text-left text-xs text-slate-300 transition hover:border-rose-300/28 hover:text-white"
                    >
                      這個沒用
                    </button>
                    <button
                      type="button"
                      onClick={() => onLoadToDesk(item)}
                      className="rounded-[8px] border border-cyan-300/18 bg-cyan-300/10 px-3 py-2 text-left text-xs font-medium text-cyan-50 transition hover:bg-cyan-300/16"
                    >
                      重現思考路徑
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </aside>
      ) : null}
    </>
  );
}

function upsertConceptSeed(
  currentSeeds: ConceptSeed[],
  nextSeed: ConceptSeed,
): ConceptSeed[] {
  const duplicateIndex = currentSeeds.findIndex((seed) =>
    isSameConceptSeed(seed, nextSeed),
  );

  if (duplicateIndex < 0) {
    return [nextSeed, ...currentSeeds].slice(0, 6);
  }

  const existingSeed = currentSeeds[duplicateIndex];
  const mergedSeed: ConceptSeed = {
    ...existingSeed,
    title: nextSeed.title || existingSeed.title,
    prompt: chooseRicherText(existingSeed.prompt, nextSeed.prompt),
    insightTitles: uniqueValues([
      ...existingSeed.insightTitles,
      ...nextSeed.insightTitles,
    ]),
    tensionTags: uniqueValues([
      ...existingSeed.tensionTags,
      ...nextSeed.tensionTags,
    ]),
  };

  return [
    mergedSeed,
    ...currentSeeds.filter((_, index) => index !== duplicateIndex),
  ].slice(0, 6);
}

function isSameConceptSeed(firstSeed: ConceptSeed, secondSeed: ConceptSeed): boolean {
  const firstQuestion = normalizeSeedText(getSeedPrimaryQuestion(firstSeed.prompt));
  const secondQuestion = normalizeSeedText(getSeedPrimaryQuestion(secondSeed.prompt));

  if (firstQuestion && firstQuestion === secondQuestion) {
    return true;
  }

  const firstTitle = normalizeSeedText(firstSeed.title);
  const secondTitle = normalizeSeedText(secondSeed.title);
  const firstSources = normalizeSeedSources(firstSeed.insightTitles);
  const secondSources = normalizeSeedSources(secondSeed.insightTitles);

  return Boolean(
    firstTitle &&
      firstTitle === secondTitle &&
      (!firstSources || !secondSources || firstSources === secondSources),
  );
}

function getSeedPrimaryQuestion(prompt: string): string {
  return prompt
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("碰撞理由：") && !line.startsWith("來源卡片：")) ?? "";
}

function normalizeSeedSources(insightTitles: string[]): string {
  return insightTitles
    .map(normalizeSeedText)
    .filter(Boolean)
    .sort()
    .join("|");
}

function normalizeSeedText(value: string): string {
  return value.replace(/\s+/g, "").trim();
}

function chooseRicherText(firstText: string, secondText: string): string {
  return secondText.length > firstText.length ? secondText : firstText;
}

function buildCardLookup(cards: KnowledgeCard[]): Map<string, KnowledgeCard> {
  const lookup = new Map<string, KnowledgeCard>();

  for (const card of cards) {
    for (const key of buildLookupKeys(card)) {
      if (!lookup.has(key)) {
        lookup.set(key, card);
      }
    }
  }

  return lookup;
}

function isInsightCard(card: KnowledgeCard): boolean {
  return card.kind === "insight" && card.slug.startsWith("洞見/") && !card.slug.startsWith("洞見/_");
}

function extractRelations(
  card: KnowledgeCard,
  lookup: Map<string, KnowledgeCard>,
): InsightRelation[] {
  const relations = new Map<string, InsightRelation>();
  let currentSection = "";

  for (const line of card.content.split("\n")) {
    const headingMatch = line.match(/^##\s+(.+)$/);
    if (headingMatch?.[1]) {
      currentSection = headingMatch[1].trim();
      continue;
    }

    for (const match of line.matchAll(WIKILINK_PATTERN)) {
      const target = lookup.get(normalizeLookupValue(match[1]));
      if (!target || target.id === card.id || relations.has(target.id)) {
        continue;
      }

      relations.set(target.id, {
        id: `${card.id}::${target.id}`,
        label: resolveRelationLabel(line, currentSection, target),
        target,
      });
    }
  }

  return [...relations.values()];
}

function resolveRelationLabel(
  line: string,
  currentSection: string,
  target: KnowledgeCard,
): string {
  const explicitLabel = line.match(/^\s*-\s*([^：:\[]+)[：:]/)?.[1]?.trim();
  if (explicitLabel) {
    return explicitLabel;
  }

  if (currentSection.includes("來源")) {
    return "來源";
  }

  if (currentSection.includes("連結")) {
    return getKindLabel(target.kind);
  }

  return "碰撞";
}

function extractSectionBullets(markdown: string, title: string): string[] {
  const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = markdown.match(
    new RegExp(`(?:^|\\n)##\\s+${escapedTitle}\\s*\\n([\\s\\S]*?)(?=\\n##\\s+|\\s*$)`),
  );
  const section = match?.[1] ?? "";

  return section
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => stripWikiSyntax(line.slice(2).trim()))
    .filter(Boolean);
}

function extractSectionText(markdown: string, title: string): string {
  const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = markdown.match(
    new RegExp(`(?:^|\\n)##\\s+${escapedTitle}\\s*\\n([\\s\\S]*?)(?=\\n##\\s+|\\s*$)`),
  );
  const section = match?.[1] ?? "";

  return stripWikiSyntax(section)
    .replace(/^-\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripWikiSyntax(value: string): string {
  return value
    .replace(/\[\[([^\]]+)\]\]/g, (_, target: string) => target.split("/").pop() ?? target)
    .replace(/\s+/g, " ")
    .trim();
}

function selectConstellationInsights(
  insightItems: InsightItem[],
  constellation: InsightConstellation,
): InsightItem[] {
  const insightBySlug = new Map(insightItems.map((insight) => [insight.card.slug, insight]));

  return constellation.insightSlugs
    .map((slug) => insightBySlug.get(slug))
    .filter((insight): insight is InsightItem => Boolean(insight));
}

function uniqueValues<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function inferTensionTags(text: string): string[] {
  const rules: { tag: string; pattern: RegExp }[] = [
    { tag: "個人選擇如何被制度推著走", pattern: /個人|人生|自我|角色|被需要|制度|組織|政黨|國家/ },
    { tag: "短期壓力如何累積成長期代價", pattern: /短期|長期|時間|等待|耐心|波動|未來|兌現/ },
    { tag: "敘事如何被相信並改寫現實", pattern: /敘事|正當性|聲望|聲量|現實|證據|相信|市場/ },
    { tag: "產出變便宜後誰來承擔後果", pattern: /產出|創作|內容|責任|後果|事故|道歉|修復/ },
    { tag: "聲量互動和真實行動之間的落差", pattern: /聲量|互動|怒氣|喜歡|模仿|行動|選票|參與/ },
    { tag: "效率提升時主體性會不會被交出去", pattern: /入口|平台|AI|硬體|效率|主體性|習慣|接管/ },
    { tag: "追求進步時誰先支付隱性成本", pattern: /進步|落後|風險|成本|代價|災難|誘惑|承擔/ },
  ];
  const tags = rules
    .filter((rule) => rule.pattern.test(text))
    .map((rule) => rule.tag);

  return uniqueValues(tags).slice(0, 3);
}

function buildConstellationsFromMap(
  mapContent: string,
  insightItems: InsightItem[],
): InsightConstellation[] {
  const knownSlugs = new Set(insightItems.map((insight) => insight.card.slug));
  const lines = mapContent.split("\n");
  const clusters: InsightConstellation[] = [];
  let inClusterArea = false;
  let current: InsightConstellation | null = null;
  let subsection = "";

  for (const line of lines) {
    const groupMatch = line.match(/^##\s+(.+)$/);
    const subsectionMatch = line.match(/^###\s+(.+)$/);

    if (groupMatch?.[1]) {
      const title = groupMatch[1].trim();

      if (title === "建議分群") {
        inClusterArea = true;
        continue;
      }

      if (title === "前端資訊架構草案") {
        break;
      }

      if (inClusterArea) {
        if (current && current.insightSlugs.length > 0) {
          clusters.push(current);
        }

        current = {
          id: slugifyClusterId(title),
          label: title,
          question: "",
          insightSlugs: [],
        };
        subsection = "";
      }

      continue;
    }

    if (!inClusterArea || !current) {
      continue;
    }

    if (subsectionMatch?.[1]) {
      subsection = subsectionMatch[1].trim();
      continue;
    }

    const bulletMatch = line.match(/^\s*-\s+(.+)$/);
    if (!bulletMatch?.[1]) {
      continue;
    }

    const bullet = bulletMatch[1].trim();
    if (subsection === "核心洞見") {
      const linkMatch = bullet.match(/\[\[(洞見\/[^\]]+)\]\]/);
      const slug = linkMatch?.[1]?.replace(/\.md$/i, "").trim();

      if (slug && knownSlugs.has(slug) && !current.insightSlugs.includes(slug)) {
        current.insightSlugs.push(slug);
      }
    }

    if (subsection === "主碰撞問題" && !current.question) {
      current.question = stripWikiSyntax(bullet);
    }

  }

  if (current && current.insightSlugs.length > 0) {
    clusters.push(current);
  }

  if (clusters.length > 0) {
    return clusters;
  }

  return [
    {
      id: "fallback",
      label: "洞見地圖",
      question: "先從這幾張洞見開始碰撞。",
      insightSlugs: insightItems.slice(0, 8).map((insight) => insight.card.slug),
    },
  ];
}

function slugifyClusterId(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{Letter}\p{Number}-]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function buildAiWalkTrailItem({
  insightItems,
  spark,
}: {
  insightItems: InsightItem[];
  spark: CollisionSpark;
}): WalkTrailItem {
  return {
    id: `ai:${Date.now()}`,
    insightIds: insightItems.map((insight) => insight.card.id),
    modeLabel: "AI 火花",
    question: spark.question,
    insightTitles: insightItems.map((insight) => insight.card.title),
    reason: `${spark.why} ${spark.tensionLine}`,
    tensionTags: uniqueValues(
      insightItems.flatMap((insight) =>
        inferTensionTags(`${insight.card.title} ${insight.coreClaim}`),
      ),
    ).slice(0, 3),
    spark,
  };
}

function buildSparkFromTrailItem(item: WalkTrailItem): CollisionSpark {
  return {
    question: item.question,
    why: item.reason,
    conceptName: `重現：${shortenTitle(item.question)}`,
    tensionLine: item.tensionTags[0] ?? "這條路徑值得重新放回桌上判斷。",
    followUps: [],
  };
}

function buildCollisionDeskPrompt({
  activeQuestionText,
  insightItems,
  tensionTags,
}: {
  activeQuestionText: string;
  insightItems: InsightItem[];
  tensionTags: string[];
}): string {
  if (insightItems.length < 2) {
    return "先抽兩張卡，讓 AI 問出一個你可能沒想過的碰撞問題。";
  }

  const titles = insightItems
    .slice(0, 3)
    .map((insight) => `「${insight.card.title}」`)
    .join("、");
  const tensionText = tensionTags[0] ? `，尤其是「${tensionTags[0]}」` : "";
  const questionText = activeQuestionText
    ? `放回「${activeQuestionText}」這個問題裡，`
    : "";

  return `${questionText}${titles}放在一起時，會逼出哪個還沒被命名的新觀念${tensionText}？`;
}

function buildSuggestedConceptTitle(
  insightItems: InsightItem[],
  tensionTags: string[],
): string {
  if (tensionTags[0]) {
    return `暫名：${tensionTags[0]}`;
  }

  if (insightItems.length >= 2) {
    return `暫名：${shortenTitle(insightItems[0].card.title)}遇到${shortenTitle(insightItems[1].card.title)}`;
  }

  return "先把兩張卡放上來";
}

function shortenTitle(title: string): string {
  return title.replace(/[，、。！？：:]/g, " ").trim().slice(0, 10);
}

function serializeInsightForCollision(insight: InsightItem) {
  return {
    title: insight.card.title,
    coreClaim: insight.coreClaim,
    questions: insight.questions,
    relations: insight.relations.map(
      (relation) => `${relation.label}：${relation.target.title}`,
    ),
    content: insight.card.content,
  };
}

function normalizeCollisionSpark(payload: Partial<CollisionSpark>): CollisionSpark {
  return {
    question: payload.question?.trim() || "這幾張卡碰在一起時，會逼出哪個還沒被命名的新問題？",
    why: payload.why?.trim() || "AI 回傳的理由不完整，但這組卡片仍值得先放在一起檢查。",
    conceptName: payload.conceptName?.trim() || "未命名火花",
    tensionLine: payload.tensionLine?.trim() || "真正張力還需要你回到卡片內容裡繼續判斷。",
    followUps:
      payload.followUps?.filter(Boolean).slice(0, 3) ?? [
        "這個問題如果成立，哪張卡需要重寫？",
        "這個碰撞最可能被哪個反例推翻？",
        "它可以長成哪一張新洞見卡？",
      ],
  };
}

function pickRandomCollisionPair(
  insightItems: InsightItem[],
  lockedInsight?: InsightItem,
): InsightItem[] {
  if (insightItems.length < 2) {
    return insightItems;
  }

  const firstInsight =
    lockedInsight ?? insightItems[Math.floor(Math.random() * insightItems.length)];
  const candidates = insightItems.filter(
    (insight) => insight.card.id !== firstInsight.card.id,
  );
  const distantCandidates = candidates.filter(
    (insight) => !sharesAnyRelation(firstInsight, insight),
  );
  const pool = distantCandidates.length > 0 ? distantCandidates : candidates;
  const secondInsight = pool[Math.floor(Math.random() * pool.length)] ?? candidates[0];

  return [firstInsight, secondInsight].filter(
    (insight): insight is InsightItem => Boolean(insight),
  );
}

function sharesAnyRelation(firstInsight: InsightItem, secondInsight: InsightItem): boolean {
  const firstTargets = new Set(firstInsight.relations.map((relation) => relation.target.id));
  const secondTargets = new Set(secondInsight.relations.map((relation) => relation.target.id));

  if (firstTargets.has(secondInsight.card.id) || secondTargets.has(firstInsight.card.id)) {
    return true;
  }

  return [...firstTargets].some((targetId) => secondTargets.has(targetId));
}

function scrollToCollisionDesk() {
  if (typeof window === "undefined") {
    return;
  }

  window.setTimeout(() => {
    document
      .getElementById("collision-desk")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 0);
}

function getKindLabel(kind: KnowledgeCard["kind"]): string {
  if (kind === "concept") {
    return "概念";
  }

  if (kind === "insight") {
    return "洞見";
  }

  return "來源";
}
