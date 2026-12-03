import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ErrorCode } from '../common/error-codes';
import { isUniqueViolation } from '../common/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';

/** An IN_PROGRESS key older than this is assumed to belong to a crashed request and may be taken over. */
export const IDEMPOTENCY_LOCK_TIMEOUT_MS = 60_000;

export type BeginResult =
  | { replay: false }
  | { replay: true; status: number; body: unknown };

/**
 * Idempotency-Key strategy (the same idea as Stripe's):
 *
 *   1. begin()    INSERT the key. The PRIMARY KEY makes exactly one concurrent request the "owner".
 *   2. owner runs the business logic; the result is written to the key row inside the SAME DB
 *      transaction as the policy (complete()), so "policy exists" and "response stored" are atomic.
 *   3. a retry with the same key and same payload gets the stored response replayed - no second charge.
 *   4. same key + different payload  -> 422 (client bug, never silently accept).
 *   5. same key while the first is still running -> 409 (client may retry shortly).
 *   6. definitive 4xx outcomes are stored (replayed verbatim); transient/5xx failures release the key
 *      so the client can safely retry.
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  constructor(private readonly prisma: PrismaService) {}

  async begin(key: string, requestHash: string): Promise<BeginResult> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.prisma.idempotencyKey.create({ data: { key, requestHash } });
        return { replay: false };
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }

      const existing = await this.prisma.idempotencyKey.findUnique({ where: { key } });
      if (!existing) continue; // released between our INSERT and SELECT - try to claim it again

      if (existing.requestHash !== requestHash) {
        throw new UnprocessableEntityException({
          code: ErrorCode.IdempotencyKeyReused,
          message: 'This Idempotency-Key was already used with a different request.',
        });
      }

      if (existing.status === 'COMPLETED') {
        return { replay: true, status: existing.responseStatus ?? 200, body: existing.responseBody };
      }

      // IN_PROGRESS: either another request is genuinely running, or its process died.
      const staleBefore = new Date(Date.now() - IDEMPOTENCY_LOCK_TIMEOUT_MS);
      const takenOver = await this.prisma.idempotencyKey.updateMany({
        where: { key, status: 'IN_PROGRESS', lockedAt: { lt: staleBefore } },
        data: { lockedAt: new Date() },
      });
      if (takenOver.count === 1) return { replay: false };

      throw new ConflictException({
        code: ErrorCode.CheckoutInProgress,
        message: 'A request with this Idempotency-Key is already being processed. Please retry shortly.',
      });
    }

    throw new ConflictException({
      code: ErrorCode.CheckoutInProgress,
      message: 'Could not acquire the idempotency lock. Please retry.',
    });
  }

  /** Called with the *transaction* client so it commits or rolls back together with the policy. */
  async complete(
    tx: Prisma.TransactionClient,
    key: string,
    status: number,
    body: Prisma.InputJsonValue,
  ): Promise<void> {
    await tx.idempotencyKey.update({
      where: { key },
      data: { status: 'COMPLETED', responseStatus: status, responseBody: body },
    });
  }

  /** Never throws - it runs inside error handling and must not mask the original error. */
  async fail(key: string, error: unknown): Promise<void> {
    try {
      const stored = this.toStorableFailure(error);
      if (stored) {
        await this.prisma.idempotencyKey.update({
          where: { key },
          data: { status: 'COMPLETED', responseStatus: stored.status, responseBody: stored.body },
        });
      } else {
        await this.prisma.idempotencyKey.deleteMany({ where: { key } });
      }
    } catch (cleanupError) {
      this.logger.error(`Could not finalise idempotency key ${key}`, cleanupError as Error);
    }
  }

  private toStorableFailure(error: unknown): { status: number; body: Prisma.InputJsonObject } | null {
    if (!(error instanceof HttpException) || error.getStatus() >= 500) return null;

    const response = error.getResponse();
    const body = (typeof response === 'string' ? { message: response } : response) as Prisma.InputJsonObject;

    // Race-condition conflicts are transient: let the client retry rather than replaying them forever.
    if (body.code === ErrorCode.ConcurrentModification) return null;

    return { status: error.getStatus(), body };
  }
}
