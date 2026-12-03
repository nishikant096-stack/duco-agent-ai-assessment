export interface ChargeRequest {
  /** Decimal string with 2 fraction digits, e.g. "15000.00". Never a float. */
  amount: string;
  currency: 'INR';
  paymentToken: string;
  /**
   * Forwarded to the provider (as real gateways such as Stripe/Razorpay support) so that the *provider*
   * also de-duplicates the charge. This is the second layer behind our own idempotency table.
   */
  idempotencyKey: string;
}

export interface ChargeResult {
  chargeId: string;
  /** True when the provider recognised the idempotency key and returned the original charge. */
  replayed: boolean;
}

export interface PaymentClient {
  charge(request: ChargeRequest): Promise<ChargeResult>;
  refund(chargeId: string): Promise<void>;
}

/** DI token - the app depends on this abstraction, not on the mock implementation. */
export const PAYMENT_CLIENT = Symbol('PAYMENT_CLIENT');
