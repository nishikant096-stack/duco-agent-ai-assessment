import { calculatePremium, paiseToDecimal } from './premium.calculator';

describe('calculatePremium', () => {
  it('charges only the base premium for a young applicant with no conditions', () => {
    expect(calculatePremium({ age: 30, hasPreExistingConditions: false })).toEqual({
      base: '10000.00',
      ageLoading: '0.00',
      conditionLoading: '0.00',
      total: '10000.00',
    });
  });

  it('does not apply the age loading at exactly 45 (rule is strictly "> 45")', () => {
    expect(calculatePremium({ age: 45, hasPreExistingConditions: false }).total).toBe('10000.00');
  });

  it('applies a 50% loading from age 46', () => {
    expect(calculatePremium({ age: 46, hasPreExistingConditions: false })).toEqual({
      base: '10000.00',
      ageLoading: '5000.00',
      conditionLoading: '0.00',
      total: '15000.00',
    });
  });

  it('adds a flat INR 5,000 for pre-existing conditions', () => {
    expect(calculatePremium({ age: 30, hasPreExistingConditions: true }).total).toBe('15000.00');
  });

  it('stacks both loadings', () => {
    expect(calculatePremium({ age: 60, hasPreExistingConditions: true })).toEqual({
      base: '10000.00',
      ageLoading: '5000.00',
      conditionLoading: '5000.00',
      total: '20000.00',
    });
  });

  it('is deterministic', () => {
    const input = { age: 52, hasPreExistingConditions: true };
    expect(calculatePremium(input)).toEqual(calculatePremium(input));
  });

  it('rejects non-integer ages', () => {
    expect(() => calculatePremium({ age: 30.5, hasPreExistingConditions: false })).toThrow(RangeError);
  });
});

describe('paiseToDecimal', () => {
  it.each([
    [0, '0.00'],
    [5, '0.05'],
    [100, '1.00'],
    [1_000_000, '10000.00'],
    [1_234_567, '12345.67'],
  ])('formats %d paise as %s', (paise, expected) => {
    expect(paiseToDecimal(paise)).toBe(expected);
  });
});
