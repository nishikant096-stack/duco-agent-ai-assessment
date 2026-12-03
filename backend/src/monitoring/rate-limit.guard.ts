import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { MetricsService } from './metrics.service';

interface Window {
  resetAt: number;
  hits: number;
}

/**
 * Dependency-free fixed-window rate limiter (per client IP + route class).
 * Protects the quote engine from scraping and checkout from card-testing / rapid retries.
 * Health + metrics endpoints are exempt. For multi-instance deployments use a shared store (Redis).
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly windows = new Map<string, Window>();
  private readonly windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000);
  private readonly limit = Number(process.env.RATE_LIMIT_MAX ?? 600);
  private readonly checkoutLimit = Number(process.env.RATE_LIMIT_CHECKOUT_MAX ?? 60);

  constructor(private readonly metrics: MetricsService) {
    metrics.describe('rate_limited_total', 'Requests rejected by the rate limiter');
    setInterval(() => this.sweep(), this.windowMs).unref();
  }

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();

    if (req.path.includes('/health') || req.path.endsWith('/metrics')) return true;

    const isCheckout = req.path.endsWith('/checkout');
    const max = isCheckout ? this.checkoutLimit : this.limit;
    const bucket = `${req.ip}|${isCheckout ? 'checkout' : 'api'}`;
    const now = Date.now();

    let w = this.windows.get(bucket);
    if (!w || w.resetAt <= now) {
      w = { resetAt: now + this.windowMs, hits: 0 };
      this.windows.set(bucket, w);
    }
    w.hits += 1;

    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - w.hits)));
    if (w.hits > max) {
      const retryAfter = Math.ceil((w.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      this.metrics.inc('rate_limited_total', { class: isCheckout ? 'checkout' : 'api' });
      throw new HttpException(
        { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down and retry shortly.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }

  private sweep(): void {
    const now = Date.now();
    for (const [k, w] of this.windows) if (w.resetAt <= now) this.windows.delete(k);
  }
}
