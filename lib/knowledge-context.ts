import { getNotesData, type Note } from "@/lib/markdown";
import { getWikiIndexData, type ConceptOverview } from "@/lib/wiki-index";

const MAX_RELEVANT_NOTES = 3;
const MAX_RELEVANT_CONCEPTS = 3;
const NOTE_EXCERPT_LENGTH = 500;

export type KnowledgeContext = {
  titlesPrompt: string;
  conceptsPrompt: string;
  relevantNotesPrompt: string;
  relevantNotes: Note[];
};

export async function buildKnowledgeContext(query: string): Promise<KnowledgeContext> {
  const { notes, stats } = await getNotesData();
  const wiki = await getWikiIndexData();
  const topTags = Object.entries(stats.tagsCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12);
  const relevantNotes = selectRelevantNotes(notes, query);
  const relevantConcepts = selectRelevantConcepts(wiki.importantConcepts, query);

  const titlesPrompt = [
    `知識庫總篇數：${stats.total}`,
    topTags.length > 0
      ? `高頻標籤：${topTags.map(([tag, count]) => `${tag}(${count})`).join("、")}`
      : "高頻標籤：目前沒有可用標籤",
    "以下是使用者知識庫中的筆記標題索引：",
    ...notes.map((note, index) => {
      const dateLabel = note.date || (note.ingestedAt ? `收錄 ${note.ingestedAt}` : "");
      return `${index + 1}. ${note.title} | ${note.slug}${dateLabel ? ` | ${dateLabel}` : ""}`;
    }),
  ].join("\n");

  const conceptsPrompt =
    relevantConcepts.length > 0
      ? [
          "以下是和當前問題最相關的概念頁摘要：",
          ...relevantConcepts.map((concept, index) =>
            [
              `[概念 ${index + 1}]`,
              `名稱：${concept.title}`,
              `摘要：${concept.summary}`,
              `連到來源：${concept.sourceCount} 篇`,
            ].join("\n"),
          ),
        ].join("\n\n")
      : "這一輪沒有找到高相關的概念頁摘要。";

  const relevantNotesPrompt =
    relevantNotes.length > 0
      ? [
          "以下是依照使用者當前問題，從知識庫中挑出的相關筆記摘錄：",
          ...relevantNotes.map(formatRelevantNote),
        ].join("\n\n")
      : "這一輪沒有找到高相關筆記摘錄，請僅根據標題索引與對話上下文回答，並誠實說明不確定之處。";

  return {
    titlesPrompt,
    conceptsPrompt,
    relevantNotesPrompt,
    relevantNotes,
  };
}

function selectRelevantNotes(notes: Note[], query: string): Note[] {
  const rankedNotes = notes
    .map((note) => ({
      note,
      score: scoreNote(note, query),
    }))
    .sort((a, b) => b.score - a.score || compareNoteDatesDesc(a.note, b.note));

  const positiveMatches = rankedNotes
    .filter((entry) => entry.score > 0)
    .slice(0, MAX_RELEVANT_NOTES)
    .map((entry) => entry.note);

  if (positiveMatches.length > 0) {
    return positiveMatches;
  }

  return notes.slice(0, Math.min(MAX_RELEVANT_NOTES, notes.length));
}

function scoreNote(note: Note, query: string): number {
  const tokens = extractQueryTokens(query);
  if (tokens.length === 0) {
    return 0;
  }

  const title = normalizeText(note.title);
  const content = normalizeText(note.content);
  const slug = normalizeText(note.slug);
  const tags = note.tags.map(normalizeText);

  return tokens.reduce((score, token) => {
    if (title.includes(token)) {
      score += 12;
    }

    if (slug.includes(token)) {
      score += 8;
    }

    if (tags.some((tag) => tag.includes(token))) {
      score += 10;
    }

    if (content.includes(token)) {
      score += token.length >= 3 ? 4 : 2;
    }

    return score;
  }, 0);
}

function selectRelevantConcepts(concepts: ConceptOverview[], query: string): ConceptOverview[] {
  return concepts
    .map((concept) => ({
      concept,
      score: scoreConcept(concept, query),
    }))
    .sort((a, b) => b.score - a.score || b.concept.sourceCount - a.concept.sourceCount)
    .filter((entry) => entry.score > 0)
    .slice(0, MAX_RELEVANT_CONCEPTS)
    .map((entry) => entry.concept);
}

function scoreConcept(concept: ConceptOverview, query: string): number {
  const tokens = extractQueryTokens(query);
  if (tokens.length === 0) {
    return 0;
  }

  const title = normalizeText(concept.title);
  const summary = normalizeText(concept.summary);
  const connections = concept.connections.map(normalizeText);

  return tokens.reduce((score, token) => {
    if (title.includes(token)) {
      score += 14;
    }

    if (summary.includes(token)) {
      score += token.length >= 3 ? 5 : 2;
    }

    if (connections.some((connection) => connection.includes(token))) {
      score += 4;
    }

    return score;
  }, 0);
}

function extractQueryTokens(query: string): string[] {
  const normalized = normalizeText(query);
  if (!normalized) {
    return [];
  }

  const asciiTokens = normalized
    .split(/[^a-z0-9]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);

  const hanSegments = normalized.match(/[\u4e00-\u9fff]+/g) ?? [];
  const hanTokens = hanSegments.flatMap((segment) => {
    if (segment.length <= 3) {
      return [segment];
    }

    const windowed = new Set<string>([segment]);
    for (let index = 0; index < segment.length - 1; index += 1) {
      windowed.add(segment.slice(index, index + 2));
    }
    for (let index = 0; index < segment.length - 2; index += 1) {
      windowed.add(segment.slice(index, index + 3));
    }
    return [...windowed];
  });

  return [...new Set([...asciiTokens, ...hanTokens])];
}

function formatRelevantNote(note: Note, index: number): string {
  const tags = note.tags.length > 0 ? note.tags.join(", ") : "無";

  const dateLine = note.date
    ? `發布：${note.date}`
    : note.ingestedAt
      ? `收錄：${note.ingestedAt}`
      : null;

  return [
    `[相關筆記 ${index + 1}]`,
    `標題：${note.title}`,
    dateLine,
    `Slug：${note.slug}`,
    `標籤：${tags}`,
    `摘錄：${createExcerpt(note.content, NOTE_EXCERPT_LENGTH)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function createExcerpt(content: string, maxLength: number): string {
  const plainText = stripMarkdown(content);
  const characters = Array.from(plainText);

  if (characters.length <= maxLength) {
    return plainText;
  }

  return `${characters.slice(0, maxLength).join("")}…`;
}

function stripMarkdown(content: string): string {
  return content
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[[^\]]*]\([^)]*\)/g, "")
    .replace(/`{1,3}[^`]*`{1,3}/g, "")
    .replace(/^#+\s+/gm, "")
    .replace(/[*_~>-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeText(value: string): string {
  return value.toLowerCase().normalize("NFKC");
}

function compareNoteDatesDesc(a: Note, b: Note): number {
  const effectiveDateA = a.date || a.ingestedAt;
  const effectiveDateB = b.date || b.ingestedAt;

  if (effectiveDateA && effectiveDateB) {
    return effectiveDateB.localeCompare(effectiveDateA);
  }

  if (effectiveDateA) {
    return -1;
  }

  if (effectiveDateB) {
    return 1;
  }

  return a.slug.localeCompare(b.slug);
}
