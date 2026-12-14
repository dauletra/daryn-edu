import { onCall, HttpsError } from "firebase-functions/v2/https";
import { claudeApiKey } from "../firebaseAdmin";
import { callClaude, getAiConfig } from "./claudeClient";
import { fixLatexEscapes, fixControlChars } from "./latexFix";
import { checkRateLimit } from "./rateLimiter";
import { requestData, requireRole, str } from "../validation";

const ALLOWED_COUNTS = [10, 20, 30] as const;
const ALLOWED_LANGUAGES = ["kz", "ru", "en"] as const;

const LANG_PROMPT_LABELS: Record<string, string> = {
  kz: "казахском",
  ru: "русском",
  en: "английском",
};

interface GenerateRequest {
  topic: string;
  level: string;
  subject: string;
  count: number;
  language: string;
}

interface GeneratedQuestion {
  text: string;
  options: string[];
  correctIndex: number;
}

/** System and user prompts for question generation. */
export function buildQuestionsPrompts(input: {
  topic: string;
  level: string;
  subject: string;
  count: number;
  langLabel: string;
}): { system: string; user: string } {
  const { topic, level, subject, count, langLabel } = input;
  const levelStr = level.trim() || "10 класс";

  const userPrompt = `Предмет: ${subject}
Тема: ${topic.trim()}
Уровень: ${levelStr}
Количество вопросов: ${count}`;

  const systemPrompt = `Ты — опытный педагог, составляющий качественные тестовые задания для школьников.

Сгенерируй ровно ${count} вопросов в виде JSON-массива. Только чистый JSON, без markdown-обёрток и пояснений.
Схема каждого элемента: { "text": "...", "options": ["...","...","...","...","..."], "correctIndex": 0 }

ЯЗЫК: все тексты (вопросы и варианты) — исключительно на ${langLabel} языке. Не смешивать языки.

СТРУКТУРА:
- Ровно 5 вариантов ответа (options), один правильный (correctIndex: 0–4)
- Дистракторы правдоподобны: схожи по типу и форме с правильным, но однозначно неверны
- Не использовать абсурдные или явно неправильные варианты вроде "Всё из перечисленного" без веской причины

КАЧЕСТВО ВОПРОСОВ:
- Разнообразие формулировок: не повторять одни и те же шаблоны ("Что такое...", "Какой из...")
- Проверяй понимание и применение знаний, а не механическое запоминание
- Сложность строго соответствует уровню учащихся
- Вопросы охватывают разные аспекты темы, не дублируют смысл друг друга
- Избегай вопросов с двусмысленными или спорными ответами

ФОРМУЛЫ (для точных наук):
- Инлайн: $формула$, блочные: $$формула$$
- Умножение: $\\\\cdot$ — НЕ × или \\\\times
- JSON-экранирование: двойной слэш внутри строк — "$\\\\frac{a}{b}$", а не "$\\frac{a}{b}$"`;

  return { system: systemPrompt, user: userPrompt };
}

/** Extracts and validates the JSON array of questions from the model's answer. */
export function parseGeneratedQuestions(raw: string): GeneratedQuestion[] {
  const jsonMatch = raw.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    console.error("Raw AI response:", raw);
    throw new HttpsError(
      "internal",
      "Не удалось разобрать ответ AI, попробуйте ещё раз"
    );
  }

  const fixedJson = fixLatexEscapes(jsonMatch[0]);

  let questions: GeneratedQuestion[];
  try {
    questions = JSON.parse(fixedJson);
  } catch {
    console.error("Raw AI response:", raw);
    console.error("Fixed JSON attempt:", fixedJson);
    throw new HttpsError(
      "internal",
      "Не удалось разобрать ответ AI, попробуйте ещё раз"
    );
  }

  for (const q of questions) {
    if (
      !q.text ||
      !Array.isArray(q.options) ||
      q.options.length !== 5 ||
      typeof q.correctIndex !== "number" ||
      q.correctIndex < 0 ||
      q.correctIndex > 4
    ) {
      throw new HttpsError("internal", "Некорректный формат вопроса от AI");
    }
  }

  for (const q of questions) {
    q.text = fixControlChars(q.text);
    q.options = q.options.map(fixControlChars);
  }

  return questions;
}

export const generateQuestions = onCall(
  {
    secrets: [claudeApiKey],
    timeoutSeconds: 300,
    memory: "512MiB",
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Необходима авторизация");
    }

    const uid = request.auth.uid;

    // Blocked moderators (disabled) are refused too
    await requireRole(request, ["moderator", "admin"]);

    const data = requestData(request) as Partial<GenerateRequest>;
    const language = typeof data.language === "string" ? data.language : "ru";
    const count = data.count as number;
    // Lengths bound the prompt: the topic is free text from the moderator,
    // its limit is set by an admin in AI settings
    const { topicMaxLength } = await getAiConfig();
    const topic = str(data.topic, "Тақырып", { max: topicMaxLength });
    const subject = str(data.subject, "Пән", { max: 100 });
    const level = str(data.level, "Деңгей", { max: 100, optional: true });
    if (!ALLOWED_COUNTS.includes(count as typeof ALLOWED_COUNTS[number])) {
      throw new HttpsError(
        "invalid-argument",
        `Количество вопросов должно быть: ${ALLOWED_COUNTS.join(", ")}`
      );
    }
    const lang = ALLOWED_LANGUAGES.includes(
      language as typeof ALLOWED_LANGUAGES[number]
    )
      ? language
      : "ru";
    const langLabel = LANG_PROMPT_LABELS[lang] ?? "русском";

    await checkRateLimit(uid);

    const { system, user } = buildQuestionsPrompts({
      topic,
      level,
      subject,
      count,
      langLabel,
    });
    const questions = parseGeneratedQuestions(await callClaude({ system, user }));

    return { questions };
  }
);
