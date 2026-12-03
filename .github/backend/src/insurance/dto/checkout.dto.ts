import { IsUUID, Matches } from 'class-validator';

export class CheckoutDto {
  @IsUUID('4')
  quoteId!: string;

  /**
   * Tokenised payment method from the (mock) payment SDK. Raw card data never reaches this API.
   * Test tokens: tok_visa (succeeds), tok_declined (declined), tok_gateway_error (provider outage).
   */
  @Matches(/^tok_[A-Za-z0-9_]{3,64}$/, { message: 'paymentToken must look like tok_xxx' })
  paymentToken!: string;
}
