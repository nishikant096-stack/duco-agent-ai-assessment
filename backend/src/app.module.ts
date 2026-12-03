import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DomainEventsModule } from './events/domain-events.module';
import { InsuranceModule } from './insurance/insurance.module';
import { MonitoringModule } from './monitoring/monitoring.module';
import { PaymentModule } from './payment/payment.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    MonitoringModule,
    DomainEventsModule,
    PaymentModule,
    InsuranceModule,
  ],
})
export class AppModule {}
