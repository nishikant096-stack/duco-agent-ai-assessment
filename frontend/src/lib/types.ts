export type QuoteStatus = 'QUOTE_GENERATED' | 'MEDICAL_DECLARED' | 'PREMIUM_PAID' | 'POLICY_ISSUED';

export interface PolicyView {
  id: string;
  policyNumber: string;
  premiumPaid: string;
  paymentReference: string;
  issuedAt: string;
}

/** Mirrors the NestJS `QuoteView`. Money is always a decimal *string* - never parsed into a float for maths. */
export interface QuoteView {
  id: string;
  age: number;
  hasPreExistingConditions: boolean;
  currency: 'INR';
  premium: {
    base: string;
    ageLoading: string;
    conditionLoading: string;
    total: string;
  };
  status: QuoteStatus;
  createdAt: string;
  expiresAt: string;
  serverTime: string;
  remainingMs: number;
  isExpired: boolean;
  policy: PolicyView | null;
}

/** Shape returned by every Server Action to `useActionState`. */
export interface ActionState {
  error?: string;
  code?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
}
