export interface MedicalDeclarationFacts {
  isSmoker: boolean;
  hasHeartCondition: boolean;
  hasCancerHistory: boolean;
  hospitalisedInLast12Months: boolean;
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

/**
 * Underwriting rules for CareShield Max. Pure function so rules are easy to audit and test.
 * Any matching rule makes the applicant ineligible for instant (straight-through) issuance.
 */
export function evaluateEligibility(facts: MedicalDeclarationFacts): EligibilityResult {
  const reasons: string[] = [];

  if (facts.hasHeartCondition) {
    reasons.push('A declared heart condition requires manual underwriting.');
  }
  if (facts.hasCancerHistory) {
    reasons.push('A history of cancer requires manual underwriting.');
  }
  if (facts.isSmoker && facts.hospitalisedInLast12Months) {
    reasons.push('Tobacco use combined with a recent hospitalisation requires manual underwriting.');
  }

  return { eligible: reasons.length === 0, reasons };
}
