import { Module } from '@nestjs/common';
import { MockPaymentClient } from './mock-payment.client';
import { PAYMENT_CLIENT } from './payment.client';

@Module({
  providers: [{ provide: PAYMENT_CLIENT, useClass: MockPaymentClient }],
  exports: [PAYMENT_CLIENT],
})
export class PaymentModule {}
