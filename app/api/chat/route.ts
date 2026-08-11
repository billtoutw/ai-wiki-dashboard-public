import { google, type GoogleLanguageModelOptions } from "@ai-sdk/google";
import { convertToModelMessages, streamText, type UIMessage } from "ai";

import { buildKnowledgeContext } from "@/lib/knowledge-context";

export const runtime = "nodejs";
export const maxDuration = 30;

type ChatRequestBody = {
  messages?: UIMessage[];
  pageContext?: {
    title?: string;
    content?: string;
    path?: string;
  };
};

export async function POST(request: Request) {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return new Response(
      "Missing GOOGLE_GENERATIVE_AI_API_KEY. Add it to your environment before using chat.",
      { status: 500 },
    );
  }

  const { messages = [], pageContext } = (await request.json()) as ChatRequestBody;

  if (!Array.isArray(messages) || messages.length === 0) {
    return new Response("Chat messages are required.", { status: 400 });
  }

  const latestUserMessage = getLatestUserMessageText(messages);
  const knowledgeContext = await buildKnowledgeContext(latestUserMessage);
  const modelMessages = await convertToModelMessages(messages);
  const broadQuestion = isBroadQuestion(latestUserMessage);

  const result = streamText({
    model: google("gemini-2.5-flash"),
    abortSignal: request.signal,
    temperature: 0.3,
    maxOutputTokens: broadQuestion ? 3200 : 1800,
    providerOptions: {
      google: {
        thinkingConfig: {
          thinkingBudget: 128,
        },
      } satisfies GoogleLanguageModelOptions,
    },
    system: [
      "你是使用者的『第二大腦助理』，負責根據他的私人知識庫回答問題、整理觀點與找出脈絡。",
      "請優先使用提供的知識庫內容作答；如果知識庫不足以支持具體結論，請明確說明哪些部分是推測或尚未在筆記中出現。",
      "回覆語言預設使用繁體中文，除非使用者明確要求其他語言。",
      pageContext?.content
        ? [
            "以下是使用者目前正在閱讀的頁面內容，這是最高優先級上下文。",
            `當前頁面標題：${pageContext.title ?? "未命名頁面"}`,
            pageContext.path ? `當前頁面路徑：${pageContext.path}` : "",
            "若使用者提到「這篇文章／這一頁／文中」等指涉，請優先解讀為當前頁面。",
            "只有在當前頁面不足以回答時，才往全局知識庫延伸。",
            `當前頁面內容：\n${truncateContext(pageContext.content)}`,
          ]
            .filter(Boolean)
            .join("\n")
        : "目前沒有提供當前頁面內容，請直接使用全局知識庫上下文。",
      "在這座知識庫裡，概念頁通常比 tags 更重要，因為概念頁負責把多篇來源串成同一條脈絡。",
      "當問題涉及知識庫內容時，盡量指出你依據的是哪些筆記標題或主題脈絡。",
      broadQuestion
        ? [
            "這一題屬於範圍較大的問題，請給『中篇、好懂、可直接閱讀』的回答。",
            "你必須寫到約 800 到 1000 個繁體中文字；若明顯少於 700 字，視為回答未完成。",
            "請用一般讀者也能看懂的語氣，少用術語；如果用了術語，要順手用白話解釋。",
            "禁止只寫一小段摘要，禁止只給三行重點，禁止過度省略。",
            "回答格式必須固定為：",
            "【整體總結】用 2 到 3 句話交代現在 AI 發展的主軸。",
            "【重點一】用一整段解釋第一個重要變化。",
            "【重點二】用一整段解釋第二個重要變化。",
            "【重點三】用一整段解釋第三個重要變化。",
            "【你可以怎麼理解】再用一小段幫一般讀者整理這些變化代表什麼。",
            "【我的知識庫依據】列出 2 到 4 篇最相關筆記標題。",
            "每個『重點』段落都要是完整短文，不要只是條列詞。",
            "如果使用者之後想看更深入版本，再提示他可以要求你展開其中某一點。",
          ].join("\n")
        : "若問題範圍明確，可以正常詳答，但仍應先結論後展開。",
      knowledgeContext.titlesPrompt,
      knowledgeContext.conceptsPrompt,
      knowledgeContext.relevantNotesPrompt,
    ].join("\n\n"),
    messages: modelMessages,
  });

  return result.toUIMessageStreamResponse();
}

function getLatestUserMessageText(messages: UIMessage[]): string {
  const latestUserMessage = [...messages].reverse().find((message) => message.role === "user");

  if (!latestUserMessage) {
    return "";
  }

  return latestUserMessage.parts
    .filter((part): part is Extract<UIMessage["parts"][number], { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("\n")
    .trim();
}

function isBroadQuestion(message: string): boolean {
  const normalized = message.trim().toLowerCase();

  if (!normalized) {
    return false;
  }

  const broadPatterns = [
    "最新發展",
    "趨勢",
    "怎麼看",
    "如何看",
    "有哪些",
    "整理一下",
    "總結",
    "概況",
    "現況",
    "又是如何",
    "what's new",
    "overview",
    "summary",
    "trend",
  ];

  if (broadPatterns.some((pattern) => normalized.includes(pattern))) {
    return true;
  }

  return Array.from(normalized).length <= 18;
}

function truncateContext(content: string, maxLength = 6000): string {
  const characters = Array.from(content);
  if (characters.length <= maxLength) {
    return content;
  }

  return `${characters.slice(0, maxLength).join("")}…`;
}
