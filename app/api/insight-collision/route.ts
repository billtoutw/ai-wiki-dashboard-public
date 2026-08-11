import { google } from "@ai-sdk/google";
import { generateText } from "ai";

export const runtime = "nodejs";
export const maxDuration = 30;

type CollisionInsightInput = {
  title?: string;
  coreClaim?: string;
  questions?: string[];
  relations?: string[];
  content?: string;
};

type CollisionRequestBody = {
  activeQuestion?: string;
  insights?: CollisionInsightInput[];
};

type CollisionSpark = {
  question: string;
  why: string;
  conceptName: string;
  tensionLine: string;
  followUps: string[];
};

export async function POST(request: Request) {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return Response.json(
      {
        error:
          "Missing GOOGLE_GENERATIVE_AI_API_KEY. Add it to your environment before using insight collision.",
      },
      { status: 500 },
    );
  }

  const { activeQuestion, insights = [] } =
    (await request.json()) as CollisionRequestBody;
  const selectedInsights = insights
    .filter((insight) => insight.title?.trim())
    .slice(0, 4);

  if (selectedInsights.length < 2) {
    return Response.json(
      { error: "At least two insight cards are required." },
      { status: 400 },
    );
  }

  const result = await generateText({
    model: google("gemini-2.5-pro"),
    abortSignal: request.signal,
    temperature: 0.85,
    maxOutputTokens: 900,
    system: [
      "你是使用者的洞見碰撞引擎。你的任務不是摘要，而是把幾張洞見卡碰在一起，提出一個使用者可能沒想過、但能引出新觀念的問題。",
      "請使用繁體中文。語氣要像一位敏銳的思想編輯：具體、有張力、不要空泛。",
      "不要硬套分類框架，不要講方法論，不要說你是 AI。你只需要輸出 JSON。",
      "JSON 必須完全符合這個 shape：",
      '{"question":"一句最有火花的碰撞問題","why":"為什麼這幾張卡值得放在一起撞，80 字內","conceptName":"這次碰撞可能生成的新觀念暫名","tensionLine":"一句話點出真正張力","followUps":["可繼續追問一","可繼續追問二","可繼續追問三"]}',
      "question 要以問號結尾。conceptName 不要超過 14 個中文字。followUps 必須剛好 3 個。",
    ].join("\n"),
    prompt: buildCollisionPrompt(selectedInsights, activeQuestion),
  });

  const spark = parseSparkJson(result.text);

  if (!spark) {
    return Response.json(
      {
        error: "AI response could not be parsed.",
        raw: result.text.slice(0, 1200),
      },
      { status: 502 },
    );
  }

  return Response.json(spark);
}

function buildCollisionPrompt(
  insights: CollisionInsightInput[],
  activeQuestion?: string,
): string {
  return [
    activeQuestion
      ? `目前使用者所在的問題脈絡：${activeQuestion}`
      : "目前沒有固定問題脈絡，請直接從卡片之間找出意外碰撞。",
    "請根據以下洞見卡生成一個新的碰撞問題：",
    insights.map(formatInsightForPrompt).join("\n\n---\n\n"),
  ].join("\n\n");
}

function formatInsightForPrompt(
  insight: CollisionInsightInput,
  index: number,
): string {
  return [
    `卡片 ${index + 1}：${insight.title ?? "未命名洞見"}`,
    insight.coreClaim ? `核心判斷：${truncateText(insight.coreClaim, 600)}` : "",
    insight.questions?.length
      ? `原本的碰撞問題：${insight.questions.slice(0, 3).join(" / ")}`
      : "",
    insight.relations?.length
      ? `已知關聯：${insight.relations.slice(0, 6).join(" / ")}`
      : "",
    insight.content ? `原文片段：${truncateText(insight.content, 1200)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function parseSparkJson(text: string): CollisionSpark | null {
  const jsonText = extractJsonObject(text);

  if (!jsonText) {
    return null;
  }

  try {
    const parsed = JSON.parse(jsonText) as Partial<CollisionSpark>;
    const question = sanitizeText(parsed.question);
    const why = sanitizeText(parsed.why);
    const conceptName = sanitizeText(parsed.conceptName);
    const tensionLine = sanitizeText(parsed.tensionLine);
    const followUps = Array.isArray(parsed.followUps)
      ? parsed.followUps.map(sanitizeText).filter(Boolean).slice(0, 3)
      : [];

    if (!question || !why || !conceptName || !tensionLine || followUps.length === 0) {
      return null;
    }

    return {
      question: question.endsWith("？") || question.endsWith("?") ? question : `${question}？`,
      why,
      conceptName,
      tensionLine,
      followUps,
    };
  } catch {
    return null;
  }
}

function extractJsonObject(text: string): string | null {
  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1] ?? text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    return null;
  }

  return candidate.slice(start, end + 1);
}

function sanitizeText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function truncateText(value: string, maxLength: number): string {
  const characters = Array.from(value.replace(/\s+/g, " ").trim());

  if (characters.length <= maxLength) {
    return characters.join("");
  }

  return `${characters.slice(0, maxLength).join("")}…`;
}
