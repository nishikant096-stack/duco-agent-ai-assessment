import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';

/** Minimal security headers (helmet-equivalent for a JSON API). */
function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  res.setHeader('Cache-Control', 'no-store'); // quotes / policies are personal data - never cache
  next();
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api/v1');
  app.disable('x-powered-by');
  app.set('trust proxy', config.get<string>('TRUST_PROXY', '1') === '1' ? 1 : false);
  app.use(securityHeaders);
  app.useBodyParser('json', { limit: '10kb' }); // payloads are tiny; reject oversized bodies early

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip unknown properties...
      forbidNonWhitelisted: true, // ...and reject the request instead of silently ignoring them
      transform: true, // payloads become DTO instances
    }),
  );

  app.enableCors({
    origin: config.get<string>('FRONTEND_ORIGIN', 'http://localhost:3000'),
    exposedHeaders: ['Idempotent-Replayed', 'X-Request-Id', 'Retry-After', 'RateLimit-Remaining'],
  });

  app.enableShutdownHooks(); // lets Prisma disconnect cleanly on SIGTERM

  const port = Number(config.get('PORT') ?? 4000);
  await app.listen(port);
  Logger.log(`CareShield API listening on http://localhost:${port}/api/v1`, 'Bootstrap');
}

void bootstrap();
