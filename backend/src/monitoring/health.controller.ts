import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MetricsService } from './metrics.service';

@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
  ) {}

  /** Liveness: the process is up. Never touches dependencies. */
  @Get('health')
  live() {
    return { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
  }

  /** Readiness: dependencies reachable (database round-trip is timed). */
  @Get('health/ready')
  async ready() {
    const start = process.hrtime.bigint();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      this.metrics.inc('readiness_failures_total');
      throw new ServiceUnavailableException({ status: 'unavailable', checks: { database: 'down' } });
    }
    const dbMs = Number(process.hrtime.bigint() - start) / 1e6;
    return { status: 'ok', checks: { database: 'up', databaseLatencyMs: Math.round(dbMs * 10) / 10 } };
  }

  /** Prometheus scrape endpoint. Restrict to the internal network / ingress in production. */
  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4')
  scrape(): string {
    return this.metrics.render();
  }
}
