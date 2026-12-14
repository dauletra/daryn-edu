import Anthropic from "@anthropic-ai/sdk";
import { HttpsError } from "firebase-functions/v2/https";
import { db, claudeApiKey } from "../firebaseAdmin";
import { readTopicMaxLength } from "./topicLimit";

/** Model used until an admin picks one in AI settings. */
export const DEFAULT_MODEL = "claude-sonnet-5-5";

/**
 * appConfig/ai — { apiKey?, model?, topicMaxLength?, updatedAt, updatedBy }.
 * No Firestore rule matches appConfig, so clients can neither read nor write it;
 * only Cloud Functions (admin SDK) access it.
 */
export const aiConfigRef = () => db.collection("appConfig").doc("ai");

export interface AiConfig {
  apiKey: string;
  model: string;
  /** Where the key came from: admin settings or the deploy-time CLAUDE_API_KEY secret. */
  keySource: "firestore" | "secret";
  /** Max topic length for question generation (topicLimit.ts). */
  topicMaxLength: number;
}

const CONFIG_CACHE_TTL_MS = 60_000;
let cachedConfig: { config: AiConfig; at: number } | null = null;

/** Reads AI settings, cached per instance to avoid a Firestore read on every call. */
export async function getAiConfig(): Promise<AiConfig> {
  if (cachedConfig && Date.now() - cachedConfig.at < CONFIG_CACHE_TTL_MS) {
    return cachedConfig.config;
  }
  const data = (await aiConfigRef().get()).data();
  const storedKey = typeof data?.apiKey === "string" ? data.apiKey : "";
  const config: AiConfig = {
    apiKey: storedKey || claudeApiKey.value(),
    model: typeof data?.model === "string" && data.model ? data.model : DEFAULT_MODEL,
    keySource: storedKey ? "firestore" : "secret",
    topicMaxLength: readTopicMaxLength(data?.topicMaxLength),
  };
  cachedConfig = { config, at: Date.now() };
  return config;
}

export function clearAiConfigCache(): void {
  cachedConfig = null;
}

export function maskApiKey(key: string): string {
  return key.length > 12 ? `${key.slice(0, 7)}…${key.slice(-4)}` : "…";
}

/**
 * Models that accept server-side refusal fallbacks (`fallbacks: "default"`).
 * Other models (older or admin-entered IDs) get a plain request.
 */
const FALLBACK_MODELS = new Set([
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);

/**
 * Room for adaptive thinking plus the answer. Streaming keeps a request this
 * large clear of HTTP timeouts.
 */
const MAX_OUTPUT_TOKENS = 32_000;

/**
 * Maps Anthropic SDK errors to HttpsError with a message for the UI.
 * Most specific first: APIConnectionError is a subclass of APIError.
 */
export function toHttpsError(err: unknown): HttpsError {
  if (err instanceof HttpsError) return err;
  if (err instanceof Anthropic.AuthenticationError) {
    return new HttpsError("failed-precondition", "Claude API кілті жарамсыз. Әкімшіге хабарласыңыз");
  }
  if (err instanceof Anthropic.NotFoundError) {
    return new HttpsError("failed-precondition", "Claude моделі табылмады. Әкімші AI баптауларын тексерсін");
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return new HttpsError("failed-precondition", "Бұл API кілтінің таңдалған модельге рұқсаты жоқ");
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new HttpsError("resource-exhausted", "Claude API лимиті асып кетті. Біраз уақыттан соң қайталаңыз");
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new HttpsError("unavailable", "Claude API-ға қосылу мүмкін болмады. Қайталап көріңіз");
  }
  if (err instanceof Anthropic.APIError) {
    console.error("Claude API error:", err.status, err.type, err.message);
    if (err.status === 402) {
      return new HttpsError("failed-precondition", "Claude API шотында қаражат жеткіліксіз");
    }
    return new HttpsError("internal", "Claude API қатесі. Қайталап көріңіз");
  }
  console.error("Unexpected Claude error:", err);
  return new HttpsError("internal", "Claude API қатесі. Қайталап көріңіз");
}

/**
 * One-shot request to Claude with the admin-selected model; returns the answer text.
 * Sends no thinking/sampling parameters, so any current model ID works unchanged.
 */
export async function callClaude(params: { system: string; user: string }): Promise<string> {
  const { apiKey, model } = await getAiConfig();
  if (!apiKey) {
    throw new HttpsError("failed-precondition", "Claude API кілті орнатылмаған. Әкімші AI баптауларын толтырсын");
  }

  const client = new Anthropic({ apiKey });
  const withFallback = FALLBACK_MODELS.has(model);

  let message: Anthropic.Beta.BetaMessage;
  try {
    message = await client.beta.messages
      .stream({
        model,
        max_tokens: MAX_OUTPUT_TOKENS,
        system: params.system,
        messages: [{ role: "user", content: params.user }],
        ...(withFallback && {
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default" as const,
        }),
      })
      .finalMessage();
  } catch (err) {
    throw toHttpsError(err);
  }

  if (message.stop_reason === "refusal") {
    console.warn("Claude refusal:", message.stop_details);
    throw new HttpsError("failed-precondition", "Claude бұл сұрауды орындаудан бас тартты. Мәтінді өзгертіп көріңіз");
  }
  if (message.stop_reason === "max_tokens") {
    throw new HttpsError("internal", "Жауап тым ұзын болып шықты. Көлемді азайтып қайталаңыз");
  }

  // Thinking blocks may come first — take only text blocks
  const text = message.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (!text) {
    throw new HttpsError("internal", "Claude бос жауап қайтарды");
  }
  return text;
}
