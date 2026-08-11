import path from "node:path";

import {
  ensureContentDirectory,
  readRequiredContentFile,
} from "@/lib/content-directory";

export type WikiLinkItem = {
  label: string;
  path: string;
  description: string;
};

export type WikiSection = {
  title: string;
  items: WikiLinkItem[];
};

export type ConceptOverview = {
  title: string;
  slug: string;
  summary: string;
  sourceCount: number;
  conceptCount: number;
  connections: string[];
};

export type WikiIndexData = {
  ingestLogs: string[];
  sourceSections: WikiSection[];
  importantConcepts: ConceptOverview[];
  statusLine: string;
  suggestedQuestions: string[];
};

export async function getWikiIndexData(): Promise<WikiIndexData> {
  const contentDirectory = await ensureContentDirectory();
  const rawIndex = await readRequiredContentFile(
    path.join(contentDirectory, "index.md"),
    "index.md",
  );
  const sections = parseSections(rawIndex);

  const ingestLogs = parsePlainBullets(sections.get("最新 Ingest 記錄") ?? "");
  const sourceSections = [...sections.entries()]
    .filter(([title]) => title.startsWith("來源摘要："))
    .map(([title, content]) => ({
      title,
      items: parseLinkBullets(content),
    }));

  const conceptIndex = parseLinkBullets(sections.get("重要概念索引") ?? "")
    .filter((item) => item.path.startsWith("概念/"));
  const importantConcepts = (
    await Promise.all(conceptIndex.map((item) => getConceptOverview(item.path, contentDirectory)))
  ).sort(
    (a, b) =>
      b.sourceCount + b.conceptCount - (a.sourceCount + a.conceptCount) ||
      a.title.localeCompare(b.title),
  );

  return {
    ingestLogs,
    sourceSections,
    importantConcepts,
    statusLine: parseStatusLine(rawIndex),
    suggestedQuestions: buildSuggestedQuestions(importantConcepts, sourceSections),
  };
}

async function getConceptOverview(
  slug: string,
  contentDirectory: string,
): Promise<ConceptOverview> {
  const filePath = path.join(contentDirectory, `${slug}.md`);
  const rawContent = await readRequiredContentFile(filePath, `${slug}.md`);
  const title = rawContent.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? getLabelFromPath(slug);
  const summary = extractSummary(rawContent);
  const links = [...rawContent.matchAll(/\[\[([^\]]+)\]\]/g)].map((match) => match[1]);
  const sourceLinks = links.filter((link) => link.startsWith("來源/"));
  const conceptLinks = links.filter((link) => link.startsWith("概念/") && link !== slug);

  return {
    title,
    slug,
    summary,
    sourceCount: new Set(sourceLinks).size,
    conceptCount: new Set(conceptLinks).size,
    connections: [...new Set(sourceLinks)].slice(0, 3).map(getLabelFromPath),
  };
}

function parseSections(markdown: string): Map<string, string> {
  const sections = new Map<string, string>();
  const lines = markdown.split("\n");
  let currentTitle: string | null = null;
  let buffer: string[] = [];

  for (const line of lines) {
    const headingMatch = line.match(/^##\s+(.+)$/);

    if (headingMatch) {
      if (currentTitle) {
        sections.set(currentTitle, buffer.join("\n").trim());
      }

      currentTitle = headingMatch[1].trim();
      buffer = [];
      continue;
    }

    if (currentTitle) {
      buffer.push(line);
    }
  }

  if (currentTitle) {
    sections.set(currentTitle, buffer.join("\n").trim());
  }

  return sections;
}

function parseLinkBullets(content: string): WikiLinkItem[] {
  return content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- [["))
    .map((line) => {
      const match = line.match(/^- \[\[([^\]]+)\]\](?: \| (.+))?$/);
      const target = match?.[1] ?? "";

      return {
        label: getLabelFromPath(target),
        path: target,
        description: match?.[2]?.trim() ?? "",
      };
    })
    .filter((item) => item.path);
}

function parsePlainBullets(content: string): string[] {
  return content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim());
}

function extractSummary(rawContent: string): string {
  const summaryMatch = rawContent.match(/## 摘要\n([\s\S]*?)(?:\n## |\n$)/);
  const summary = summaryMatch?.[1]?.trim() ?? "";
  const plainText = summary.replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/\s+/g, " ").trim();

  return truncateText(plainText, 120);
}

function parseStatusLine(markdown: string): string {
  return markdown.match(/\*\*目前狀態\*\*：(.+)$/m)?.[1]?.trim() ?? "";
}

function buildSuggestedQuestions(
  concepts: ConceptOverview[],
  sourceSections: WikiSection[],
): string[] {
  const conceptQuestions = concepts.slice(0, 3).map((concept) => {
    return `「${concept.title}」這個概念，如何串起我知識庫中的不同筆記？`;
  });
  const sectionQuestions = sourceSections.slice(0, 3).map((section) => {
    const shortTitle = section.title.replace("來源摘要：", "");
    return `如果只看「${shortTitle}」這個主題，我目前最值得先掌握的三個觀點是什麼？`;
  });

  return [...new Set([...conceptQuestions, ...sectionQuestions])].slice(0, 6);
}

function getLabelFromPath(value: string): string {
  const segments = value.split("/");
  return segments[segments.length - 1] ?? value;
}

function truncateText(text: string, maxLength: number): string {
  const characters = Array.from(text);
  if (characters.length <= maxLength) {
    return text;
  }

  return `${characters.slice(0, maxLength).join("")}…`;
}
