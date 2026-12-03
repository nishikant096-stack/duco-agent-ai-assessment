/**
 * Stable, machine-readable error codes. The frontend branches on these (not on message text).
 */
export const ErrorCode = {
  QuoteNotFound: 'QUOTE_NOT_FOUND',
  QuoteExpired: 'QUOTE_EXPIRED',
  InvalidStateTransition: 'INVALID_STATE_TRANSITION',
  NotEligible: 'NOT_ELIGIBLE',
  AlreadyIssued: 'POLICY_ALREADY_ISSUED',
  PaymentDeclined: 'PAYMENT_DECLINED',
  PaymentGatewayError: 'PAYMENT_GATEWAY_ERROR',
  MissingIdempotencyKey: 'MISSING_IDEMPOTENCY_KEY',
  IdempotencyKeyReused: 'IDEMPOTENCY_KEY_REUSED',
  CheckoutInProgress: 'CHECKOUT_IN_PROGRESS',
  ConcurrentModification: 'CONCURRENT_MODIFICATION',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
