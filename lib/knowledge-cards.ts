export type KnowledgeCategory = string;

export type KnowledgeCard = {
  id: string;
  slug: string;
  articleSlug: string;
  isVisible: boolean;
  title: string;
  category: KnowledgeCategory;
  summary: string;
  content: string;
  date: string;
  ingestedAt: string;
  sortDate?: string;
  kind: "source" | "concept" | "insight";
  labels: string[];
  aliases: string[];
};

export const WIKILINK_PATTERN = /\[\[([^[\]]+)\]\]/g;

export function normalizeLookupValue(value: string): string {
  return value.replace(/\.md$/i, "").trim().toLocaleLowerCase();
}

export function buildLookupKeys(card: KnowledgeCard): string[] {
  const keys = [card.title, card.slug, card.articleSlug, ...(card.aliases ?? [])];

  return [...new Set(keys.flatMap(expandLookupVariants).map(normalizeLookupValue).filter(Boolean))];
}

export function getDisplayDateLabel(entry: {
  date: string;
  ingestedAt: string;
  sortDate?: string;
}): string {
  const currentDisplayDate = entry.date || entry.ingestedAt;

  if (entry.sortDate && (!currentDisplayDate || entry.sortDate > currentDisplayDate)) {
    return `更新 ${entry.sortDate}`;
  }

  if (entry.date) {
    return entry.date;
  }

  if (entry.ingestedAt) {
    return `收錄 ${entry.ingestedAt}`;
  }

  return "";
}

function expandLookupVariants(value: string): string[] {
  const normalized = value.replace(/\.md$/i, "").trim();
  const shortValue = normalized.split("/").pop() ?? normalized;

  return [normalized, shortValue];
}
