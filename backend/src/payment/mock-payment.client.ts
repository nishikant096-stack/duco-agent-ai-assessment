import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { ChargeRequest, ChargeResult, PaymentClient } from './payment.client';
import { PaymentDeclinedError, PaymentGatewayError } from './payment.errors';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * In-memory stand-in for a real payment gateway.
 *
 *   tok_declined       -> PaymentDeclinedError
 *   tok_gateway_error  -> PaymentGatewayError
 *   tok_slow           -> success after +4s (simulate a slow provider / double-click window)
 *   tok_flaky          -> gateway error on the 1st attempt per key, success on retry
 *   tok_db_failure     -> success; checkout then simulates a DB failure (needs SIMULATION_ENABLED=true)
 *   anything else      -> success
 *
 * Behaves like a real provider in the ways that matter for this assessment:
 *   - it is slow (PAYMENT_LATENCY_MS), so loading states and double-clicks are observable;
 *   - it honours the idempotency key, including for *concurrent* calls (the in-flight promise is shared).
 */
@Injectable()
export class MockPaymentClient implements PaymentClient {
  private readonly logger = new Logger(MockPaymentClient.name);
  private readonly charges = new Map<string, Promise<string>>();
  private readonly refunds = new Set<string>();
  private readonly flakySeen = new Set<string>();
  private readonly latencyMs: number;

  constructor(config: ConfigService) {
    this.latencyMs = Number(config.get('PAYMENT_LATENCY_MS') ?? 1200);
  }

  async charge(request: ChargeRequest): Promise<ChargeResult> {
    const inFlightOrDone = this.charges.get(request.idempotencyKey);
    if (inFlightOrDone) {
      return { chargeId: await inFlightOrDone, replayed: true };
    }

    const attempt = this.process(request);
    this.charges.set(request.idempotencyKey, attempt);

    try {
      return { chargeId: await attempt, replayed: false };
    } catch (error) {
      // Failed charges are not cached: the customer may legitimately retry.
      this.charges.delete(request.idempotencyKey);
      throw error;
    }
  }

  async refund(chargeId: string): Promise<void> {
    await sleep(this.latencyMs / 4);
    this.refunds.add(chargeId);
    this.logger.log(`Refunded ${chargeId}`);
  }

  private async process(request: ChargeRequest): Promise<string> {
    await sleep(this.latencyMs + (request.paymentToken === 'tok_slow' ? 4000 : 0));

    if (request.paymentToken === 'tok_declined') {
      throw new PaymentDeclinedError('Your card was declined by the issuing bank.');
    }
    if (request.paymentToken === 'tok_gateway_error') {
      throw new PaymentGatewayError('Mock gateway timeout');
    }

    if (request.paymentToken === 'tok_flaky' && !this.flakySeen.has(request.idempotencyKey)) {
      this.flakySeen.add(request.idempotencyKey);
      throw new PaymentGatewayError('Mock gateway transient failure (retry will succeed)');
    }

    const chargeId = `ch_${randomUUID().replace(/-/g, '')}`;
    this.logger.log(`Charged INR ${request.amount} -> ${chargeId}`);
    return chargeId;
  }
}
