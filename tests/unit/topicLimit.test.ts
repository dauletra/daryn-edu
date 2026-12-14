// Topic length limit of the AI question generator (functions/src/ai/topicLimit.ts).
import { describe, expect, test } from 'vitest'
import {
  DEFAULT_TOPIC_MAX_LENGTH,
  readTopicMaxLength,
  TOPIC_MAX_LENGTH_MAX,
  TOPIC_MAX_LENGTH_MIN,
} from '../../functions/src/ai/topicLimit'

describe('readTopicMaxLength', () => {
  test('keeps a stored limit within bounds', () => {
    expect(readTopicMaxLength(2000)).toBe(2000)
    expect(readTopicMaxLength(TOPIC_MAX_LENGTH_MIN)).toBe(TOPIC_MAX_LENGTH_MIN)
    expect(readTopicMaxLength(TOPIC_MAX_LENGTH_MAX)).toBe(TOPIC_MAX_LENGTH_MAX)
  })

  test('falls back to the default when missing or invalid', () => {
    for (const v of [undefined, null, '2000', 1500.5, NaN, TOPIC_MAX_LENGTH_MIN - 1, TOPIC_MAX_LENGTH_MAX + 1, 0, -5]) {
      expect(readTopicMaxLength(v)).toBe(DEFAULT_TOPIC_MAX_LENGTH)
    }
  })

  test('the default is the limit used before it became configurable', () => {
    expect(DEFAULT_TOPIC_MAX_LENGTH).toBe(500)
  })
})
