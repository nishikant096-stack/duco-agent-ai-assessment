/**
 * PII / sensitive-data redaction for free-form text (e.g. the medical declaration's
 * `additionalDetails` and any customer feedback).
 *
 * Runs BEFORE the text is persisted or logged, so raw PII never reaches the database or log sink.
 * Pure + dependency-free -> trivially unit-testable and auditable.
 *
 * Order matters: the most specific patterns run first so they are not half-eaten by generic ones.
 */
export interface RedactionResult {
  text: string;
  /** Total number of redactions applied. */
  count: number;
  /** Count per category, e.g. { EMAIL: 1, PHONE: 2 }. Contains no PII itself. */
  categories: Record<string, number>;
}

interface Rule {
  name: string;
  pattern: RegExp;
  /** Optional extra check (e.g. Luhn) to cut false positives. */
  validate?: (match: string) => boolean;
}

const luhn = (digits: string): boolean => {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
};

const onlyDigits = (s: string) => s.replace(/\D/g, '');

const RULES: Rule[] = [
  { name: 'EMAIL', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { name: 'URL', pattern: /\bhttps?:\/\/[^\s<>"']+/gi },
  // Payment card: 13-19 digits (spaces/dashes allowed) AND passes Luhn.
  {
    name: 'CARD',
    pattern: /\b(?:\d[ -]?){12,18}\d\b/g,
    validate: (m) => {
      const d = onlyDigits(m);
      return d.length >= 13 && d.length <= 19 && luhn(d);
    },
  },
  // Indian PAN: 5 letters, 4 digits, 1 letter.
  { name: 'PAN', pattern: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
  // Aadhaar: 12 digits (first digit 2-9), optionally grouped 4-4-4.
  { name: 'AADHAAR', pattern: /\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b/g },
  // US SSN.
  { name: 'SSN', pattern: /\b\d{3}-\d{2}-\d{4}\b/g },
  // Phone numbers: +91 / 0 prefixed or bare Indian mobiles, plus generic international.
  { name: 'PHONE', pattern: /(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,5}(?!\d)/g,
    validate: (m) => {
      const d = onlyDigits(m);
      return d.length >= 10 && d.length <= 13;
    },
  },
  { name: 'IPV4', pattern: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g },
  // Dates that look like a date of birth (dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd).
  { name: 'DATE', pattern: /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/g },
  // Payment tokens / API-key-looking strings must never be stored in free text.
  { name: 'SECRET', pattern: /\b(?:tok|sk|pk|ch|key)_[A-Za-z0-9_]{6,}\b/g },
];

export function redactPii(input: string | null | undefined): RedactionResult {
  const categories: Record<string, number> = {};
  let count = 0;
  if (!input) return { text: input ?? '', count, categories };

  let text = input;
  for (const rule of RULES) {
    text = text.replace(rule.pattern, (match) => {
      if (rule.validate && !rule.validate(match)) return match;
      categories[rule.name] = (categories[rule.name] ?? 0) + 1;
      count += 1;
      return `[REDACTED_${rule.name}]`;
    });
  }
  return { text, count, categories };
}

/** Convenience for log lines / error messages. */
export const redactForLog = (value: string): string => redactPii(value).text;
