"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowLeft, ExternalLink, X } from "lucide-react";

import { getDisplayDateLabel, type KnowledgeCard } from "@/lib/knowledge-cards";

const WIKILINK_PATTERN = /\[\[([^[\]]+)\]\]/g;

export function NoteDrawer({
  isOpen,
  note,
  canGoBack,
  onClose,
  onBack,
  onNavigate,
}: {
  isOpen: boolean;
  note: KnowledgeCard | null;
  canGoBack: boolean;
  onClose: () => void;
  onBack: () => void;
  onNavigate: (target: string) => void;
}) {
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen || !note) {
      return;
    }

    requestAnimationFrame(() => {
      if (contentRef.current) {
        contentRef.current.scrollTop = 0;
      }
    });
  }, [isOpen, note]);

  const markdown = useMemo(() => {
    if (!note) {
      return "";
    }

    const content =
      note.category === "重要概念"
        ? stripSummarySection(note.content)
        : note.content;

    return transformWikiLinks(content);
  }, [note]);

  const components = useMemo<Components>(() => {
    return {
      h1: ({ children }) => <h1 className="text-2xl font-semibold text-white sm:text-3xl">{children}</h1>,
      h2: ({ children }) => (
        <h2 className="mt-8 text-xl font-semibold text-white first:mt-0 sm:mt-10 sm:text-2xl">
          {children}
        </h2>
      ),
      h3: ({ children }) => <h3 className="mt-7 text-lg font-semibold text-slate-100 sm:mt-8 sm:text-xl">{children}</h3>,
      p: ({ children }) => <p className="text-sm leading-7 text-slate-200 sm:text-[15px] sm:leading-8">{children}</p>,
      ul: ({ children }) => <ul className="list-disc space-y-3 pl-5 text-sm text-slate-200 sm:pl-6 sm:text-[15px]">{children}</ul>,
      ol: ({ children }) => <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-200 sm:pl-6 sm:text-[15px]">{children}</ol>,
      li: ({ children }) => <li className="leading-7 sm:leading-8">{children}</li>,
      blockquote: ({ children }) => (
        <blockquote className="border-l-2 border-cyan-400/40 pl-4 text-slate-200">
          {children}
        </blockquote>
      ),
      table: ({ children }) => (
        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/88">
          <table className="min-w-full border-collapse text-left text-sm text-slate-200">
            {children}
          </table>
        </div>
      ),
      thead: ({ children }) => <thead className="bg-slate-900/88 text-slate-100">{children}</thead>,
      th: ({ children }) => (
        <th className="border-b border-white/10 px-4 py-3 font-medium">{children}</th>
      ),
      td: ({ children }) => <td className="border-b border-white/6 px-4 py-3 align-top">{children}</td>,
      hr: () => <hr className="border-white/10" />,
      code: ({ children, className }) =>
        !className && !String(children).includes("\n") ? (
          <code className="rounded-md bg-cyan-400/10 px-1.5 py-0.5 text-[13px] text-cyan-100 sm:text-sm">
            {children}
          </code>
        ) : (
          <code className="block whitespace-pre-wrap text-[13px] leading-6 text-slate-100 sm:text-sm sm:leading-7">
            {children}
          </code>
        ),
      pre: ({ children }) => (
        <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-black/30 p-4">
          {children}
        </pre>
      ),
      a: ({ href, children }) => {
        if (href?.startsWith("#wikilink:")) {
          const target = decodeURIComponent(href.slice("#wikilink:".length));

          return (
            <button
              type="button"
              onClick={() => onNavigate(target)}
              className="inline-flex items-center rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-sm text-cyan-100 underline decoration-cyan-300/60 underline-offset-4 transition hover:bg-cyan-400/16"
            >
              {children}
            </button>
          );
        }

        return (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-cyan-200 underline decoration-cyan-300/40 underline-offset-4"
          >
            {children}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        );
      },
    };
  }, [onNavigate]);

  return (
    <div
      className={`fixed inset-0 z-40 ${isOpen ? "" : "pointer-events-none"}`}
    >
      <div
        className={`absolute inset-0 transition-colors duration-300 ${
          isOpen
            ? "bg-black/60 pointer-events-auto lg:pointer-events-none"
            : "bg-black/0 pointer-events-none"
        }`}
        onClick={onClose}
      />

      <aside
        className={`absolute inset-y-0 right-0 w-full border-l border-gray-700/50 bg-gray-900/80 shadow-[-30px_0_80px_rgba(2,6,23,0.5)] backdrop-blur-xl transition-[transform,opacity,scale] duration-300 md:w-1/2 lg:inset-y-auto lg:left-1/2 lg:right-auto lg:top-1/2 lg:h-[min(88vh,860px)] lg:w-[min(920px,calc(100vw-5rem))] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-[30px] lg:border lg:border-white/10 lg:shadow-[0_34px_120px_rgba(2,6,23,0.58)] ${
          isOpen
            ? "translate-x-0 opacity-100 lg:scale-100"
            : "translate-x-full opacity-0 lg:translate-x-[-50%] lg:scale-95"
        } ${isOpen ? "pointer-events-auto" : "pointer-events-none"}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex h-full flex-col">
          <div className="flex flex-col gap-4 border-b border-white/8 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5 sm:py-5 md:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={onBack}
                disabled={!canGoBack}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-sm transition ${
                  canGoBack
                    ? "border-white/10 bg-slate-900/84 text-slate-100 hover:bg-slate-900"
                    : "cursor-not-allowed border-white/6 bg-slate-900/60 text-slate-500"
                }`}
              >
                <ArrowLeft className="h-4 w-4" />
                <span className="hidden sm:inline">返回上一篇</span>
              </button>

              <div className="min-w-0">
                <p className="text-xs uppercase tracking-[0.24em] text-slate-400">
                  Seamless Reading
                </p>
                <h2 className="line-clamp-2 text-base font-semibold text-white sm:text-lg">
                  {note?.title ?? ""}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="self-end rounded-2xl border border-white/10 bg-slate-900/84 p-2 text-slate-100 transition hover:bg-slate-900 sm:self-auto"
              aria-label="Close note drawer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {note ? (
            <div
              ref={contentRef}
              className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-5 sm:py-6 md:px-6"
            >
              <div className="mb-6 flex flex-wrap gap-2">
                <span className="inline-flex rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-xs text-cyan-100">
                  {note.category}
                </span>
                {(note.labels ?? []).map((label) => (
                  <span
                    key={`${note.id}-drawer-${label}`}
                    className="inline-flex rounded-full border border-white/10 bg-slate-900/84 px-3 py-1 text-xs text-slate-200"
                  >
                    {label}
                  </span>
                ))}
                {getDisplayDateLabel(note) ? (
                  <span className="inline-flex rounded-full border border-white/10 bg-slate-900/88 px-3 py-1 text-xs text-slate-300">
                    {getDisplayDateLabel(note)}
                  </span>
                ) : null}
              </div>

              <div className="mb-6 rounded-[24px] border border-white/8 bg-slate-900/70 px-4 py-4 text-sm leading-7 text-slate-200 sm:px-5">
                {note.summary}
              </div>

              <div className="space-y-6">
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
                  {markdown}
                </ReactMarkdown>
              </div>
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function transformWikiLinks(markdown: string): string {
  return markdown.replace(WIKILINK_PATTERN, (_, rawTarget: string) => {
    const target = normalizeWikiTarget(rawTarget);
    const label = target.split("/").pop() ?? target;

    return `[${label}](#wikilink:${encodeURIComponent(target)})`;
  });
}

function stripSummarySection(markdown: string): string {
  return markdown
    .replace(/(?:^|\n)##\s+摘要\s*\n[\s\S]*?(?=\n##\s+|\s*$)/g, "\n")
    .trim();
}

function normalizeWikiTarget(target: string): string {
  return target.trim().replace(/\.md$/i, "");
}
