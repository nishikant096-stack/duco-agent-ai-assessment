/**
 * Premium engine - a pure, deterministic function (no clock, no I/O, no floats).
 *
 * All arithmetic is done in integer paise (1 INR = 100 paise) so there is no binary floating-point
 * rounding error, then formatted to a fixed 2-decimal string that maps 1:1 onto NUMERIC(10,2).
 *
 * Rules (CareShield Max):
 *   - Base premium                         INR 10,000
 *   - Age loading   : age > 45           -> +50% of base premium
 *   - Condition load: pre-existing cond. -> flat +INR 5,000
 */
export const PRICING = {
  currency: 'INR',
  basePremiumPaise: 1_000_000, // INR 10,000.00
  ageLoadingThreshold: 45, // strictly greater than
  ageLoadingPercent: 50,
  preExistingLoadingPaise: 500_000, // INR 5,000.00
} as const;

export interface PremiumInput {
  age: number;
  hasPreExistingConditions: boolean;
}

/** Decimal strings with exactly 2 fraction digits, e.g. "15000.00". */
export interface PremiumBreakdown {
  base: string;
  ageLoading: string;
  conditionLoading: string;
  total: string;
}

export function calculatePremium({ age, hasPreExistingConditions }: PremiumInput): PremiumBreakdown {
  if (!Number.isInteger(age) || age < 0) {
    throw new RangeError('age must be a non-negative integer');
  }

  const base = PRICING.basePremiumPaise;
  const ageLoading =
    age > PRICING.ageLoadingThreshold ? Math.round((base * PRICING.ageLoadingPercent) / 100) : 0;
  const conditionLoading = hasPreExistingConditions ? PRICING.preExistingLoadingPaise : 0;
  const total = base + ageLoading + conditionLoading;

  return {
    base: paiseToDecimal(base),
    ageLoading: paiseToDecimal(ageLoading),
    conditionLoading: paiseToDecimal(conditionLoading),
    total: paiseToDecimal(total),
  };
}

export function paiseToDecimal(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const remainder = paise % 100;
  return `${rupees}.${String(remainder).padStart(2, '0')}`;
}
