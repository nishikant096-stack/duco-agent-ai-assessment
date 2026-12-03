/** The issuer refused the payment. Business outcome - the customer may retry with another method. */
export class PaymentDeclinedError extends Error {
  constructor(message = 'The payment was declined.') {
    super(message);
    this.name = 'PaymentDeclinedError';
  }
}

/** The payment provider is unreachable / errored. Transient - safe to retry. */
export class PaymentGatewayError extends Error {
  constructor(message = 'The payment provider is unavailable.') {
    super(message);
    this.name = 'PaymentGatewayError';
  }
}
