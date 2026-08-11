"use client";

import { FormEvent, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bot,
  LoaderCircle,
  SendHorizonal,
  Sparkles,
} from "lucide-react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useChat } from "@ai-sdk/react";

type PageContext = {
  title?: string;
  content?: string;
  path?: string;
};

const QUICK_PROMPTS = [
  "總結這篇文章",
  "解釋文中的專有名詞",
  "這篇文章與其他筆記有什麼關聯？",
];

export function AICopilotWorkspace({ pageContext }: { pageContext: PageContext | undefined }) {
  const pathname = usePathname();
  const contextKey = useMemo(
    () => `${pathname}:${pageContext?.path ?? pageContext?.title ?? "home"}`,
    [pageContext?.path, pageContext?.title, pathname],
  );

  return (
    <CopilotPanel key={contextKey} pathname={pathname} pageContext={pageContext} />
  );
}

function CopilotPanel({
  pathname,
  pageContext,
}: {
  pathname: string;
  pageContext: PageContext | undefined;
}) {
  const [input, setInput] = useState("");

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ body, id, messages, trigger, messageId }) => ({
          body: {
            id,
            messages,
            trigger,
            messageId,
            ...body,
            pageContext,
          },
        }),
      }),
    [pageContext],
  );

  const { messages, sendMessage, status, stop, error } = useChat({
    transport,
    id: `copilot:${pathname}:${pageContext?.path ?? pageContext?.title ?? "home"}`,
  });
  const isStreaming = status === "submitted" || status === "streaming";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const question = input.trim();
    if (!question || isStreaming) {
      return;
    }

    sendMessage({ text: question });
    setInput("");
  }

  function handleQuickPrompt(prompt: string) {
    if (isStreaming) {
      return;
    }

    sendMessage({ text: prompt });
  }

  return (
    <section className="flex min-h-[680px] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-slate-950/80 shadow-[0_18px_60px_rgba(15,23,42,0.26)] backdrop-blur-2xl md:h-[calc(100vh-19rem)] md:min-h-[620px]">
      <div className="shrink-0 border-b border-white/8 px-4 py-4 sm:px-5 lg:px-6">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,360px)] lg:items-start">
          <div className="space-y-3">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-xs text-cyan-100">
                <Sparkles className="h-3.5 w-3.5" />
                AI Copilot
              </div>
              <div>
                <h2 className="text-xl font-semibold text-white sm:text-2xl">
                  把目前頁面攤開來問
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">
                  會先讀當前頁面，再回到全局知識庫檢索。
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-[20px] border border-white/8 bg-slate-900/88 px-4 py-3">
            <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Current Context</p>
            <p className="mt-2 text-sm leading-6 text-slate-200">
              {pageContext?.title ?? "目前頁面"}
            </p>
          </div>
        </div>
      </div>

      <div className="shrink-0 border-b border-white/8 px-4 py-4 sm:px-5 lg:px-6">
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible sm:pb-0">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => handleQuickPrompt(prompt)}
              disabled={isStreaming}
              className="shrink-0 rounded-full border border-white/10 bg-slate-900/84 px-3 py-2 text-xs text-slate-100 transition hover:border-cyan-400/25 hover:bg-cyan-400/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5 lg:px-6">
        {messages.length === 0 ? (
          <div className="max-w-3xl rounded-[20px] border border-dashed border-white/10 bg-slate-900/68 p-5 text-sm leading-7 text-slate-300">
            你可以直接問 AI 關於目前這一頁，也可以請它幫你連到其他概念與筆記。
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="shrink-0 border-t border-white/8 px-4 py-4 sm:px-5 lg:px-6">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="問問這一頁的重點、概念關聯，或延伸到整座知識庫..."
          className="min-h-[104px] w-full rounded-[22px] border border-white/10 bg-slate-900/88 px-4 py-4 text-base leading-7 text-white outline-none placeholder:text-slate-400 focus:border-cyan-400/30 focus:bg-slate-900 sm:min-h-[112px] sm:text-sm sm:leading-6"
        />

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-xs leading-5 text-slate-400">
            {error ? (
              <span className="text-rose-300">{error.message}</span>
            ) : isStreaming ? (
              "AI 正在根據目前頁面與全局知識庫生成回答..."
            ) : (
              "優先閱讀當前頁面內容，再檢索全局知識庫。"
            )}
          </div>

          <div className="flex w-full shrink-0 items-center gap-2 self-end sm:w-auto sm:self-auto">
            <button
              type="button"
              onClick={() => stop()}
              disabled={!isStreaming}
              className="flex-1 rounded-full border border-white/10 bg-slate-900/84 px-4 py-2.5 text-sm text-slate-100 transition hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
            >
              停止
            </button>
            <button
              type="submit"
              disabled={!input.trim() || isStreaming}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-2.5 text-sm font-medium text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              {isStreaming ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <SendHorizonal className="h-4 w-4" />
              )}
              送出
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

function MessageBubble({ message }: { message: UIMessage }) {
  const isAssistant = message.role === "assistant";
  const text = message.parts
    .filter((part): part is Extract<UIMessage["parts"][number], { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("");

  if (!text && message.role !== "user") {
    return null;
  }

  return (
    <article className={`flex gap-3 ${isAssistant ? "justify-start" : "justify-end"}`}>
      {isAssistant ? (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-200">
          <Bot className="h-4 w-4" />
        </div>
      ) : null}

      <div
        className={`max-w-[88%] rounded-[22px] border px-4 py-3 text-[15px] leading-7 md:max-w-[820px] ${
          isAssistant
            ? "border-white/8 bg-slate-900/84 text-slate-100"
            : "border-cyan-400/20 bg-cyan-400/10 text-cyan-50"
        }`}
      >
        <div className="whitespace-pre-wrap">{text || "正在處理中..."}</div>
      </div>
    </article>
  );
}
