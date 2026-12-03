import { ConflictException } from '@nestjs/common';
import type { QuoteStatus } from '@prisma/client';
import { ErrorCode } from '../common/error-codes';

/**
 * Finite state machine for a quote's life cycle.
 *
 *   QUOTE_GENERATED -> MEDICAL_DECLARED -> PREMIUM_PAID -> POLICY_ISSUED
 *
 * Only forward, single-step transitions are legal. POLICY_ISSUED is terminal.
 * Keeping the table in one place makes illegal jumps (e.g. paying before declaring health) impossible
 * to introduce by accident, and trivial to unit test.
 */
export const QUOTE_TRANSITIONS: Readonly<Record<QuoteStatus, readonly QuoteStatus[]>> = {
  QUOTE_GENERATED: ['MEDICAL_DECLARED'],
  MEDICAL_DECLARED: ['PREMIUM_PAID'],
  PREMIUM_PAID: ['POLICY_ISSUED'],
  POLICY_ISSUED: [],
};

export function canTransition(from: QuoteStatus, to: QuoteStatus): boolean {
  return QUOTE_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: QuoteStatus, to: QuoteStatus): void {
  if (!canTransition(from, to)) {
    throw new ConflictException({
      code: ErrorCode.InvalidStateTransition,
      message: `A quote cannot move from ${from} to ${to}.`,
    });
  }
}
