import { Module } from '@nestjs/common';
import { PaymentModule } from '../payment/payment.module';
import { CheckoutService } from './checkout.service';
import { IdempotencyService } from './idempotency.service';
import { InsuranceController } from './insurance.controller';
import { QuoteService } from './quote.service';

@Module({
  imports: [PaymentModule],
  controllers: [InsuranceController],
  providers: [QuoteService, CheckoutService, IdempotencyService],
})
export class InsuranceModule {}
