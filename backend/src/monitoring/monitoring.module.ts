import { Global, Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { HealthController } from './health.controller';
import { MetricsInterceptor } from './metrics.interceptor';
import { MetricsService } from './metrics.service';
import { RateLimitGuard } from './rate-limit.guard';

@Global()
@Module({
  controllers: [HealthController],
  providers: [
    MetricsService,
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
    { provide: APP_GUARD, useClass: RateLimitGuard },
  ],
  exports: [MetricsService],
})
export class MonitoringModule {}
