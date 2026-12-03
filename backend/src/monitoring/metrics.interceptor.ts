import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { MetricsService } from './metrics.service';

const SLOW_REQUEST_MS = 1500;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Observability for every request:
 *  - X-Request-Id (accepted from the caller if sane, otherwise generated) for log correlation
 *  - Server-Timing header + latency histogram (performance monitoring)
 *  - request counter by method / route-template / status
 *  - one structured JSON access-log line; NEVER logs bodies, headers or query strings (PII safety)
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly metrics: MetricsService) {
    metrics.describe('http_requests_total', 'HTTP requests by method, route and status');
    metrics.describe('http_request_duration_seconds', 'HTTP request latency in seconds');
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const incoming = req.header('x-request-id');
    const requestId = incoming && /^[A-Za-z0-9_-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    res.setHeader('X-Request-Id', requestId);

    const start = process.hrtime.bigint();
    const finish = (status: number) => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      const route = (req.route?.path as string | undefined) ?? req.path.replace(UUID, ':id');
      const labels = { method: req.method, route, status: String(status) };
      this.metrics.inc('http_requests_total', labels);
      this.metrics.observe('http_request_duration_seconds', seconds, { method: req.method, route });
      if (!res.headersSent) res.setHeader('Server-Timing', `app;dur=${(seconds * 1000).toFixed(1)}`);

      const line = JSON.stringify({
        requestId,
        method: req.method,
        route,
        status,
        durationMs: Math.round(seconds * 1000),
        slow: seconds * 1000 > SLOW_REQUEST_MS || undefined,
      });
      if (status >= 500 || seconds * 1000 > SLOW_REQUEST_MS) this.logger.warn(line);
      else this.logger.log(line);
    };

    return next.handle().pipe(
      tap({
        next: () => finish(res.statusCode),
        error: (err: { getStatus?: () => number }) => finish(err?.getStatus?.() ?? 500),
      }),
    );
  }
}
