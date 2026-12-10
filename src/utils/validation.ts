export interface ValidationRule {
  validate: (value: string) => boolean
  message: string
}

export const required: ValidationRule = {
  validate: (v) => v.trim().length > 0,
  message: 'Міндетті өріс',
}

export const emailRule: ValidationRule = {
  validate: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  message: 'Қате email форматы',
}

export const minLength = (min: number): ValidationRule => ({
  validate: (v) => v.length >= min,
  message: `Кемінде ${min} таңба`,
})

/** Whole number ≥ 1 from a number input, or null (empty, 0, negative, fractional). */
export function parsePositiveInt(value: string): number | null {
  const n = Number(value.trim())
  return value.trim() !== '' && Number.isInteger(n) && n >= 1 ? n : null
}

export function validateField(value: string, rules: ValidationRule[]): string | null {
  for (const rule of rules) {
    if (!rule.validate(value)) return rule.message
  }
  return null
}
