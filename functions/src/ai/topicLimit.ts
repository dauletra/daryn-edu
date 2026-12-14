/**
 * Max length of the topic a moderator gives the AI question generator.
 * Stored in appConfig/ai.topicMaxLength, changed by an admin in AI settings.
 * Bounds keep the prompt (and its cost) reasonable.
 */
export const DEFAULT_TOPIC_MAX_LENGTH = 500;
export const TOPIC_MAX_LENGTH_MIN = 100;
export const TOPIC_MAX_LENGTH_MAX = 10_000;

/** The stored limit, or the default when it is missing or out of bounds. */
export function readTopicMaxLength(stored: unknown): number {
  return typeof stored === "number" &&
    Number.isInteger(stored) &&
    stored >= TOPIC_MAX_LENGTH_MIN &&
    stored <= TOPIC_MAX_LENGTH_MAX
    ? stored
    : DEFAULT_TOPIC_MAX_LENGTH;
}
