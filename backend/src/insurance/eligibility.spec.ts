import { evaluateEligibility, MedicalDeclarationFacts } from './eligibility';

const healthy: MedicalDeclarationFacts = {
  isSmoker: false,
  hasHeartCondition: false,
  hasCancerHistory: false,
  hospitalisedInLast12Months: false,
};

describe('evaluateEligibility', () => {
  it('accepts a clean declaration', () => {
    expect(evaluateEligibility(healthy)).toEqual({ eligible: true, reasons: [] });
  });

  it('accepts a smoker who has not been hospitalised', () => {
    expect(evaluateEligibility({ ...healthy, isSmoker: true }).eligible).toBe(true);
  });

  it('declines a heart condition', () => {
    const result = evaluateEligibility({ ...healthy, hasHeartCondition: true });
    expect(result.eligible).toBe(false);
    expect(result.reasons).toHaveLength(1);
  });

  it('declines a cancer history', () => {
    expect(evaluateEligibility({ ...healthy, hasCancerHistory: true }).eligible).toBe(false);
  });

  it('declines smoker + recent hospitalisation, but not either one alone', () => {
    expect(evaluateEligibility({ ...healthy, hospitalisedInLast12Months: true }).eligible).toBe(true);
    expect(
      evaluateEligibility({ ...healthy, isSmoker: true, hospitalisedInLast12Months: true }).eligible,
    ).toBe(false);
  });

  it('reports every reason that applies', () => {
    const result = evaluateEligibility({
      isSmoker: true,
      hasHeartCondition: true,
      hasCancerHistory: true,
      hospitalisedInLast12Months: true,
    });
    expect(result.reasons).toHaveLength(3);
  });
});
