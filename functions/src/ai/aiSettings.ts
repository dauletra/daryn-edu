import Anthropic from "@anthropic-ai/sdk";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { db, claudeApiKey } from "../firebaseAdmin";
import {
  DEFAULT_MODEL,
  aiConfigRef,
  clearAiConfigCache,
  getAiConfig,
  maskApiKey,
  toHttpsError,
} from "./claudeClient";
import { readTopicMaxLength, TOPIC_MAX_LENGTH_MAX, TOPIC_MAX_LENGTH_MIN } from "./topicLimit";
import { int, requestData, requireRole } from "../validation";

/** Model IDs: lowercase letters, digits, dots, dashes (e.g. claude-sonnet-5-5). */
const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9.-]{2,99}$/;

interface AiSettingsResponse {
  model: string;
  defaultModel: string;
  keyMask: string;
  keySource: "firestore" | "secret";
  topicMaxLength: number;
}

async function requireAdmin(uid: string | undefined): Promise<string> {
  if (!uid) {
    throw new HttpsError("unauthenticated", "Авторизация қажет");
  }
  const role = (await db.collection("users").doc(uid).get()).data()?.role;
  if (role !== "admin") {
    throw new HttpsError("permission-denied", "AI баптауларын тек әкімші өзгерте алады");
  }
  return uid;
}

/** Current AI settings without the key itself — only a masked form. */
export const getAiSettings = onCall(
  { secrets: [claudeApiKey], timeoutSeconds: 10 },
  async (request): Promise<AiSettingsResponse> => {
    await requireAdmin(request.auth?.uid);
    clearAiConfigCache();
    const { apiKey, model, keySource, topicMaxLength } = await getAiConfig();
    return {
      model,
      defaultModel: DEFAULT_MODEL,
      keyMask: apiKey ? maskApiKey(apiKey) : "",
      keySource,
      topicMaxLength,
    };
  }
);

/**
 * Validates the key + model with GET /v1/models/{id} (free, no tokens),
 * then saves them unless dryRun. Empty apiKey keeps the current key.
 */
export const saveAiSettings = onCall(
  { secrets: [claudeApiKey], timeoutSeconds: 30 },
  async (request): Promise<AiSettingsResponse> => {
    const uid = await requireAdmin(request.auth?.uid);
    const { apiKey: rawKey, model: rawModel, dryRun } = (request.data ?? {}) as {
      apiKey?: unknown;
      model?: unknown;
      dryRun?: unknown;
    };

    const newKey = typeof rawKey === "string" ? rawKey.trim() : "";
    const model = typeof rawModel === "string" ? rawModel.trim() : "";
    if (newKey && !newKey.startsWith("sk-ant-")) {
      throw new HttpsError("invalid-argument", "API кілті «sk-ant-» деп басталуы керек");
    }
    if (!MODEL_ID_PATTERN.test(model)) {
      throw new HttpsError("invalid-argument", "Модель атауы дұрыс емес");
    }

    clearAiConfigCache();
    const current = await getAiConfig();
    const apiKey = newKey || current.apiKey;
    if (!apiKey) {
      throw new HttpsError("invalid-argument", "API кілтін енгізіңіз");
    }

    try {
      await new Anthropic({ apiKey }).models.retrieve(model);
    } catch (err) {
      throw toHttpsError(err);
    }

    if (dryRun !== true) {
      await aiConfigRef().set(
        {
          model,
          ...(newKey && { apiKey: newKey }),
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: uid,
        },
        { merge: true }
      );
      clearAiConfigCache();
    }

    return {
      model,
      defaultModel: DEFAULT_MODEL,
      keyMask: maskApiKey(apiKey),
      keySource: newKey ? "firestore" : current.keySource,
      topicMaxLength: current.topicMaxLength,
    };
  }
);

/**
 * Limits the question generator form shows to moderators (topic length).
 * Reads appConfig/ai directly: no API key involved, so no secret is bound.
 */
export const getAiLimits = onCall(
  { timeoutSeconds: 10 },
  async (request): Promise<{ topicMaxLength: number }> => {
    await requireRole(request, ["moderator", "admin"]);
    const data = (await aiConfigRef().get()).data();
    return { topicMaxLength: readTopicMaxLength(data?.topicMaxLength) };
  }
);

/** Saves the topic length limit; no API key check, unlike saveAiSettings. */
export const saveAiLimits = onCall(
  { timeoutSeconds: 10 },
  async (request): Promise<{ topicMaxLength: number }> => {
    const uid = await requireAdmin(request.auth?.uid);
    const topicMaxLength = int(
      requestData(request).topicMaxLength,
      "Тақырып ұзындығы",
      TOPIC_MAX_LENGTH_MIN,
      TOPIC_MAX_LENGTH_MAX
    );
    await aiConfigRef().set(
      { topicMaxLength, updatedAt: FieldValue.serverTimestamp(), updatedBy: uid },
      { merge: true }
    );
    clearAiConfigCache();
    return { topicMaxLength };
  }
);
