import { promises as fs } from "node:fs";
import path from "node:path";

import matter from "gray-matter";
import { ensureContentDirectory } from "@/lib/content-directory";

const MARKDOWN_EXTENSION = ".md";
const DATE_PATTERN = /\b(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])\b/;
const PUBLISHED_DATE_LABEL_PATTERN =
  /(?:^|\n)\s*(?:date|日期|發布日期|發表日期|published)\s*[:：]?\s*(20\d{2}[-/](?:0[1-9]|1[0-2])[-/](?:0[1-9]|[12]\d|3[01]))\b/i;
const CONTENT_DATE_SCAN_LINE_LIMIT = 12;
const WIKILINK_PATTERN = /\[\[([^\]]+)\]\]/g;

type Frontmatter = {
  title?: unknown;
  date?: unknown;
  updated?: unknown;
  created?: unknown;
  published?: unknown;
  tags?: unknown;
};

export type Note = {
  title: string;
  content: string;
  slug: string;
  date: string;
  ingestedAt: string;
  tags: string[];
};

export type NotesStats = {
  total: number;
  tagsCount: Record<string, number>;
  recent: Note[];
};

export type NotesData = {
  notes: Note[];
  stats: NotesStats;
};

type ParsedNote = {
  note: Note;
  timestamp: number;
};

export async function getNotesData(): Promise<NotesData> {
  const contentDirectory = await ensureContentDirectory();
  const [filePaths, ingestDates] = await Promise.all([
    getMarkdownFilePaths(contentDirectory),
    getIngestDateMap(contentDirectory),
  ]);
  const parsedNotes = await Promise.all(
    filePaths.map((filePath) => parseNoteFile(filePath, contentDirectory, ingestDates)),
  );

  const sortedNotes = parsedNotes
    .sort((a, b) => b.timestamp - a.timestamp || a.note.slug.localeCompare(b.note.slug))
    .map(({ note }) => note);

  return {
    notes: sortedNotes,
    stats: {
      total: sortedNotes.length,
      tagsCount: buildTagsCount(sortedNotes),
      recent: sortedNotes.slice(0, 5),
    },
  };
}

async function getMarkdownFilePaths(directory: string): Promise<string[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const filePaths = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        return getMarkdownFilePaths(entryPath);
      }

      return entry.isFile() && entry.name.endsWith(MARKDOWN_EXTENSION)
        ? [entryPath]
        : [];
    }),
  );

  return filePaths.flat().sort();
}

async function parseNoteFile(
  filePath: string,
  contentDirectory: string,
  ingestDates: Map<string, string>,
): Promise<ParsedNote> {
  const rawFile = await fs.readFile(filePath, "utf8");

  const { data, content } = matter(rawFile);
  const frontmatter = data as Frontmatter;
  const slug = toSlug(filePath, contentDirectory);
  const tags = normalizeTags(frontmatter.tags);
  const publishedDate = resolvePublishedDate(frontmatter, content, slug);
  const ingestedAt = ingestDates.get(slug) ?? "";
  const effectiveDate = publishedDate || ingestedAt;

  return {
    note: {
      title: resolveTitle(frontmatter.title, content, slug),
      content: content.trim(),
      slug,
      date: publishedDate,
      ingestedAt,
      tags,
    },
    timestamp: effectiveDate ? new Date(effectiveDate).getTime() : 0,
  };
}

function toSlug(filePath: string, contentDirectory: string): string {
  const relativePath = path.relative(contentDirectory, filePath);
  const normalizedPath = relativePath.split(path.sep).join("/");

  return normalizedPath.slice(0, -MARKDOWN_EXTENSION.length);
}

function resolveTitle(title: unknown, content: string, slug: string): string {
  if (typeof title === "string" && title.trim()) {
    return title.trim();
  }

  const headingMatch = content.match(/^#\s+(.+)$/m);
  if (headingMatch?.[1]) {
    return headingMatch[1].trim();
  }

  const slugParts = slug.split("/");
  return slugParts[slugParts.length - 1] ?? slug;
}

function resolvePublishedDate(frontmatter: Frontmatter, content: string, slug: string): string {
  const frontmatterDate = extractDateString(frontmatter.date);
  if (frontmatterDate) {
    return frontmatterDate;
  }

  const publishedFrontmatterDate = extractDateString(frontmatter.published);
  if (publishedFrontmatterDate) {
    return publishedFrontmatterDate;
  }

  const contentDate = extractDateFromContent(content);
  if (contentDate) {
    return contentDate;
  }

  const slugDate = extractDateFromText(slug);
  if (slugDate) {
    return slugDate;
  }

  return "";
}

function extractDateString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) {
    const normalizedFromText = extractDateFromText(value);
    if (normalizedFromText) {
      return normalizedFromText;
    }

    const parsedDate = new Date(value);
    if (!Number.isNaN(parsedDate.getTime())) {
      return formatDate(parsedDate);
    }
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatDate(value);
  }

  return null;
}

function extractDateFromText(value: string): string | null {
  const match = value.match(DATE_PATTERN);
  if (!match) {
    return null;
  }

  return `${match[1]}-${match[2]}-${match[3]}`;
}

function extractDateFromContent(content: string): string | null {
  const labeledMatch = content.match(PUBLISHED_DATE_LABEL_PATTERN);
  if (labeledMatch?.[1]) {
    return extractDateFromText(labeledMatch[1]);
  }

  const leadingLines = content.split("\n").slice(0, CONTENT_DATE_SCAN_LINE_LIMIT);

  for (const line of leadingLines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) {
      continue;
    }

    const bareDate = trimmedLine.match(/^(20\d{2}[-/](?:0[1-9]|1[0-2])[-/](?:0[1-9]|[12]\d|3[01]))$/);
    if (bareDate?.[1]) {
      return extractDateFromText(bareDate[1]);
    }
  }

  return null;
}

async function getIngestDateMap(contentDirectory: string): Promise<Map<string, string>> {
  const logPath = path.join(contentDirectory, "log.md");
  const logContent = await fs.readFile(logPath, "utf8").catch(() => "");
  const ingestDates = new Map<string, string>();

  let currentIngestDate = "";

  for (const line of logContent.split("\n")) {
    const headingMatch = line.match(/^## \[(20\d{2}-\d{2}-\d{2})\]\s+(.+)$/);
    if (headingMatch) {
      currentIngestDate = headingMatch[2].startsWith("ingest |") ? headingMatch[1] : "";
      continue;
    }

    if (!currentIngestDate) {
      continue;
    }

    for (const match of line.matchAll(WIKILINK_PATTERN)) {
      const slug = normalizeWikiTarget(match[1]);
      if (!slug || ingestDates.has(slug)) {
        continue;
      }

      ingestDates.set(slug, currentIngestDate);
    }
  }

  return ingestDates;
}

function normalizeWikiTarget(target: string): string {
  return target.trim().replace(/\.md$/i, "");
}

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function normalizeTags(tags: unknown): string[] {
  const rawTags = Array.isArray(tags)
    ? tags
    : typeof tags === "string"
      ? tags.split(",")
      : [];

  return [...new Set(rawTags.map(stringifyTag).filter(Boolean))];
}

function stringifyTag(tag: unknown): string {
  return typeof tag === "string" ? tag.trim() : "";
}

function buildTagsCount(notes: Note[]): Record<string, number> {
  return notes.reduce<Record<string, number>>((counts, note) => {
    for (const tag of note.tags) {
      counts[tag] = (counts[tag] ?? 0) + 1;
    }

    return counts;
  }, {});
}
