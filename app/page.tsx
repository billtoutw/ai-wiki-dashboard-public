import { KnowledgeHomeClient } from "@/components/knowledge-home-client";
import { type KnowledgeCard } from "@/lib/knowledge-cards";
import { getNotesData, type Note } from "@/lib/markdown";
import { getWikiIndexData } from "@/lib/wiki-index";
import { connection } from "next/server";

export default async function Home() {
  await connection();

  const [wiki, { notes }] = await Promise.all([getWikiIndexData(), getNotesData()]);
  const notesBySlug = new Map(notes.map((note) => [note.slug, note]));
  const sourceCategoryOrder = wiki.sourceSections.map((section) => getSourceCategory(section.title));

  const conceptCards: KnowledgeCard[] = wiki.importantConcepts.map((concept) => {
    const note = notesBySlug.get(concept.slug);

    return {
      id: `concept-${concept.slug}`,
      slug: concept.slug,
      articleSlug: concept.slug,
      isVisible: true,
      title: concept.title,
      category: "重要概念",
      summary: concept.summary || extractPlainExcerpt(note?.content ?? "", 120),
      content:
        normalizeArticleContent(note?.content) ??
        buildConceptFallback(concept.title, concept.connections),
      date: note?.date ?? "",
      ingestedAt: note?.ingestedAt ?? "",
      sortDate: getConceptSortDate(note, notesBySlug),
      kind: "concept",
      labels: concept.connections.slice(0, 3),
      aliases: [concept.slug, concept.title],
    };
  });

  const sourceCards: KnowledgeCard[] = wiki.sourceSections.flatMap((section) => {
    const category = getSourceCategory(section.title);

    return section.items.map((item) => {
      const sourceNote = notesBySlug.get(item.path);
      const rawNote = resolveRawNote(sourceNote?.content ?? "", notesBySlug);
      const summary = item.description || extractPlainExcerpt(sourceNote?.content ?? "", 120);
      const content = buildSourceContent(sourceNote, rawNote, item.label, category, item.description);

      return {
        id: `source-${item.path}`,
        slug: item.path,
        articleSlug: rawNote?.slug ?? item.path,
        isVisible: true,
        title: sourceNote?.title ?? item.label,
        category,
        summary,
        content,
        date: rawNote?.date ?? sourceNote?.date ?? "",
        ingestedAt: rawNote?.ingestedAt ?? sourceNote?.ingestedAt ?? "",
        sortDate: getLatestDate([
          getNoteEffectiveDate(rawNote),
          getNoteEffectiveDate(sourceNote),
        ]),
        kind: "source",
        labels: buildLabels(rawNote ?? sourceNote, "來源原文"),
        aliases: [
          item.path,
          item.label,
          sourceNote?.title ?? item.label,
          rawNote?.slug ?? "",
          rawNote?.title ?? "",
        ].filter(Boolean),
      };
    });
  });

  const insightCards = buildInsightCards(notes, notesBySlug);
  const visibleCards = [...conceptCards, ...sourceCards, ...insightCards].sort(compareCardsByDate);
  const hiddenCategoryLookup = buildHiddenCategoryLookup(visibleCards);
  const hiddenCards = buildHiddenCards(notes, visibleCards, hiddenCategoryLookup);
  const cards = [...visibleCards, ...hiddenCards];
  const homeContext = buildHomeContext(visibleCards, wiki.ingestLogs, sourceCategoryOrder);

  return (
    <div className="min-h-screen">
      <KnowledgeHomeClient
        cards={cards}
        homeContext={homeContext}
        sourceCategoryOrder={sourceCategoryOrder}
      />
    </div>
  );
}

function getSourceCategory(sectionTitle: string): string {
  return sectionTitle.replace("來源摘要：", "").trim();
}

function buildLabels(note: Note | undefined, fallbackLabel: string): string[] {
  const noteTags = note?.tags.filter(Boolean) ?? [];
  const labels = noteTags.length > 0 ? noteTags.slice(0, 3) : [fallbackLabel];

  return [...new Set(labels)];
}

function resolveRawNote(content: string, notesBySlug: Map<string, Note>): Note | undefined {
  const rawSlug = extractRawSlug(content);
  if (!rawSlug) {
    return undefined;
  }

  return notesBySlug.get(rawSlug);
}

function extractRawSlug(content: string): string | null {
  const match = content.match(/\[\[(raw\/[^\]]+)\]\]/);
  if (!match?.[1]) {
    return null;
  }

  return normalizeWikiTarget(match[1]);
}

function normalizeWikiTarget(target: string): string {
  return target.endsWith(".md") ? target.slice(0, -3) : target;
}

function extractPlainExcerpt(content: string, maxLength: number): string {
  const plainText = content
    .replace(/^#+\s+/gm, "")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`>*_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!plainText) {
    return "這張卡片目前還沒有整理出摘要，可以點開全文直接閱讀。";
  }

  return truncateText(plainText, maxLength);
}

function normalizeArticleContent(content: string | undefined): string | null {
  if (!content?.trim()) {
    return null;
  }

  return content.replace(/^#\s+.+\n+/, "").trim();
}

function buildSourceFallback(title: string, category: string, description: string): string {
  return [
    `標題：${title}`,
    `分類：${category}`,
    "",
    description || "這篇來源目前只有索引資訊，尚未找到可供展開的完整內文。",
  ].join("\n");
}

function buildSourceContent(
  sourceNote: Note | undefined,
  rawNote: Note | undefined,
  title: string,
  category: string,
  description: string,
): string {
  const sourceContent = stripSummarySection(normalizeArticleContent(sourceNote?.content) ?? "");
  const rawContent = normalizeArticleContent(rawNote?.content) ?? "";

  if (sourceContent && rawContent && rawNote?.slug !== sourceNote?.slug) {
    return [sourceContent, "## 原文", rawContent].join("\n\n");
  }

  return sourceContent || rawContent || buildSourceFallback(title, category, description);
}

function stripSummarySection(markdown: string): string {
  return markdown
    .replace(/(?:^|\n)##\s+摘要\s*\n[\s\S]*?(?=\n##\s+|\s*$)/g, "\n")
    .trim();
}

function buildInsightCards(notes: Note[], notesBySlug: Map<string, Note>): KnowledgeCard[] {
  const indexNote = notesBySlug.get("洞見/_索引");
  const indexedSlugs = parseInsightIndex(indexNote?.content ?? "");
  const indexedNotes = indexedSlugs
    .map((slug) => notesBySlug.get(slug))
    .filter((note): note is Note => Boolean(note));
  const fallbackNotes = notes.filter(
    (note) => note.slug.startsWith("洞見/") && !isInsightUtilitySlug(note.slug),
  );
  const insightNotes = indexedNotes.length > 0 ? indexedNotes : fallbackNotes;

  return insightNotes.map((note) => {
    const content = normalizeArticleContent(note.content) ?? note.content;
    const coreJudgment = extractMarkdownSection(content, "核心判斷");
    const summary = extractPlainExcerpt(coreJudgment || content, 150);

    return {
      id: `insight-${note.slug}`,
      slug: note.slug,
      articleSlug: note.slug,
      isVisible: true,
      title: note.title,
      category: "洞見",
      summary,
      content,
      date: note.date,
      ingestedAt: note.ingestedAt,
      sortDate: getInsightSortDate(note, notesBySlug),
      kind: "insight",
      labels: buildInsightLabels(content),
      aliases: [note.slug, note.title],
    };
  });
}

function parseInsightIndex(markdown: string): string[] {
  const slugs = [...markdown.matchAll(/\[\[(洞見\/[^\]]+)\]\]/g)]
    .map((match) => normalizeWikiTarget(match[1]))
    .filter((slug) => !isInsightUtilitySlug(slug));

  return [...new Set(slugs)];
}

function isInsightUtilitySlug(slug: string): boolean {
  return slug.startsWith("洞見/_");
}

function extractMarkdownSection(markdown: string, title: string): string {
  const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = markdown.match(
    new RegExp(`(?:^|\\n)##\\s+${escapedTitle}\\s*\\n([\\s\\S]*?)(?=\\n##\\s+|\\s*$)`),
  );

  return match?.[1]?.trim() ?? "";
}

function buildInsightLabels(content: string): string[] {
  const links = [...content.matchAll(/\[\[([^\]]+)\]\]/g)].map((match) =>
    normalizeWikiTarget(match[1]),
  );
  const sourceCount = new Set(links.filter((link) => link.startsWith("來源/"))).size;
  const conceptCount = new Set(links.filter((link) => link.startsWith("概念/"))).size;
  const insightCount = new Set(links.filter((link) => link.startsWith("洞見/"))).size;

  return [
    sourceCount > 0 ? `來源 ${sourceCount}` : "",
    conceptCount > 0 ? `概念 ${conceptCount}` : "",
    insightCount > 0 ? `洞見 ${insightCount}` : "",
  ].filter(Boolean);
}

function getInsightSortDate(insightNote: Note, notesBySlug: Map<string, Note>): string {
  return getLatestDate([
    getNoteEffectiveDate(insightNote),
    ...getLinkedNoteDates(insightNote.content, notesBySlug),
  ]);
}

function buildConceptFallback(title: string, connections: string[]): string {
  return [
    `概念：${title}`,
    "",
    connections.length > 0
      ? `這個概念目前在索引中連到：${connections.join("、")}`
      : "這個概念目前只有索引資訊，尚未找到可供展開的完整內文。",
  ].join("\n");
}

function buildHomeContext(
  cards: KnowledgeCard[],
  ingestLogs: string[],
  sourceCategoryOrder: string[],
): string {
  const categorySummary = sourceCategoryOrder.map((category) => {
    const count = cards.filter((card) => card.category === category).length;
    return `${category}：${count} 張`;
  }).filter((entry) => !entry.endsWith("：0 張"));
  const conceptTitles = cards
    .filter((card) => card.category === "重要概念")
    .slice(0, 6)
    .map((card) => card.title);
  const importantConceptCount = cards.filter((card) => card.category === "重要概念").length;
  const insightCount = cards.filter((card) => card.category === "洞見").length;
  const distribution = [
    ...categorySummary,
    `重要概念：${importantConceptCount} 張`,
    insightCount > 0 ? `洞見：${insightCount} 張` : "",
  ].filter(Boolean);

  return [
    "目前頁面是公開示範知識庫首頁，採用知識圖譜、卡片筆記與洞見工作台三種視角。",
    `總卡片數：${cards.length}`,
    `分類分布：${distribution.join("；")}`,
    `代表性概念：${conceptTitles.join("、")}`,
    `最近 ingest：${ingestLogs.slice(0, 3).join("；")}`,
    "如果使用者沒有指定某篇卡片，請先從重要概念與近期新增主題出發回答。",
  ].join("\n");
}

function buildHiddenCards(
  notes: Note[],
  visibleCards: KnowledgeCard[],
  categoryLookup: Map<string, string>,
): KnowledgeCard[] {
  const knownTargets = new Set<string>();

  for (const card of visibleCards) {
    for (const alias of [card.slug, card.articleSlug, card.title, ...(card.aliases ?? [])]) {
      knownTargets.add(normalizeLookupValue(alias));
    }
  }

  return notes
    .filter((note) => !knownTargets.has(normalizeLookupValue(note.slug)))
    .map((note) => ({
      id: `hidden-${note.slug}`,
      slug: note.slug,
      articleSlug: note.slug,
      isVisible: false,
      title: note.title,
      category: inferHiddenCategory(note.slug, categoryLookup),
      summary: extractPlainExcerpt(note.content, 120),
      content: normalizeArticleContent(note.content) ?? note.content,
      date: note.date,
      ingestedAt: note.ingestedAt,
      sortDate: getNoteEffectiveDate(note),
      kind: inferHiddenKind(note.slug),
      labels: buildLabels(note, note.slug.split("/")[0] ?? "筆記"),
      aliases: [note.slug, note.title],
    }))
    .sort(compareCardsByDate);
}

function buildHiddenCategoryLookup(visibleCards: KnowledgeCard[]): Map<string, string> {
  const lookup = new Map<string, string>();

  for (const card of visibleCards) {
    for (const key of [card.slug, card.articleSlug, card.title, ...(card.aliases ?? [])]) {
      const normalized = normalizeLookupValue(key);
      if (normalized && !lookup.has(normalized)) {
        lookup.set(normalized, card.category);
      }
    }
  }

  return lookup;
}

function inferHiddenCategory(
  slug: string,
  categoryLookup: Map<string, string>,
): KnowledgeCard["category"] {
  const mappedCategory = categoryLookup.get(normalizeLookupValue(slug));
  if (mappedCategory) {
    return mappedCategory;
  }

  if (slug.startsWith("概念/")) {
    return "重要概念";
  }

  return "未分類";
}

function inferHiddenKind(slug: string): KnowledgeCard["kind"] {
  if (slug.startsWith("概念/")) {
    return "concept";
  }

  if (slug.startsWith("洞見/") && !isInsightUtilitySlug(slug)) {
    return "insight";
  }

  return "source";
}

function normalizeLookupValue(value: string): string {
  return value.replace(/\.md$/i, "").trim().toLocaleLowerCase();
}

function getConceptSortDate(
  conceptNote: Note | undefined,
  notesBySlug: Map<string, Note>,
): string {
  const linkedDates = conceptNote ? getLinkedNoteDates(conceptNote.content, notesBySlug) : [];

  return getLatestDate([getNoteEffectiveDate(conceptNote), ...linkedDates]);
}

function getLinkedNoteDates(content: string, notesBySlug: Map<string, Note>): string[] {
  const dates: string[] = [];

  for (const match of content.matchAll(/\[\[([^\]]+)\]\]/g)) {
    const linkedNote = notesBySlug.get(normalizeWikiTarget(match[1]));
    if (!linkedNote) {
      continue;
    }

    const linkedDate = getNoteEffectiveDate(linkedNote);
    if (linkedDate) {
      dates.push(linkedDate);
    }

    const rawNote = resolveRawNote(linkedNote.content, notesBySlug);
    const rawDate = getNoteEffectiveDate(rawNote);
    if (rawDate) {
      dates.push(rawDate);
    }
  }

  return dates;
}

function getNoteEffectiveDate(note: Note | undefined): string {
  return note?.date || note?.ingestedAt || "";
}

function getLatestDate(dates: string[]): string {
  return dates.filter(Boolean).sort((a, b) => b.localeCompare(a))[0] ?? "";
}

function truncateText(text: string, maxLength: number): string {
  const characters = Array.from(text);
  if (characters.length <= maxLength) {
    return text;
  }

  return `${characters.slice(0, maxLength).join("")}…`;
}

function compareCardsByDate(a: KnowledgeCard, b: KnowledgeCard): number {
  const effectiveDateA = a.sortDate || a.date || a.ingestedAt;
  const effectiveDateB = b.sortDate || b.date || b.ingestedAt;
  const hasDateA = Boolean(effectiveDateA);
  const hasDateB = Boolean(effectiveDateB);

  if (hasDateA && hasDateB) {
    return effectiveDateB.localeCompare(effectiveDateA) || a.title.localeCompare(b.title);
  }

  if (hasDateA) {
    return -1;
  }

  if (hasDateB) {
    return 1;
  }

  return a.title.localeCompare(b.title);
}
