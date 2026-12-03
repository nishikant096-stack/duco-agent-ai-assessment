import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Prisma, Quote } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { ErrorCode } from '../common/error-codes';
import { DomainEvents } from '../events/domain-events.service';
import { MetricsService } from '../monitoring/metrics.service';
import { PrismaService } from '../prisma/prisma.service';
import { PAYMENT_CLIENT } from '../payment/payment.client';
import type { ChargeResult, PaymentClient } from '../payment/payment.client';
import { PaymentDeclinedError, PaymentGatewayError } from '../payment/payment.errors';
import { CheckoutDto } from './dto/checkout.dto';
import { IdempotencyService } from './idempotency.service';
import { assertTransition } from './quote-state-machine';

export interface CheckoutOutcome {
  status: number;
  body: unknown;
  replayed: boolean;
}

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    @Inject(PAYMENT_CLIENT) private readonly payments: PaymentClient,
    @Optional() private readonly metrics?: MetricsService,
    @Optional() private readonly events?: DomainEvents,
  ) {
    this.metrics?.describe('checkout_total', 'Checkout attempts by outcome');
    this.metrics?.describe('payment_refunds_total', 'Compensating refunds issued after a DB failure');
    this.metrics?.describe('reconciliation_required_total', 'Charges taken without a policy and a failed refund');
  }

  /** Local-only failure injection (see README "Simulation"). Never enable in production. */
  private get simulationEnabled(): boolean {
    return process.env.SIMULATION_ENABLED === 'true';
  }

  /** Step 3 - Instant Bind & Issue. Safe to call repeatedly with the same Idempotency-Key. */
  async checkout(dto: CheckoutDto, idempotencyKey: string | undefined): Promise<CheckoutOutcome> {
    if (!idempotencyKey || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
      throw new BadRequestException({
        code: ErrorCode.MissingIdempotencyKey,
        message: 'An Idempotency-Key header (16-128 chars: letters, digits, "-" or "_") is required.',
      });
    }

    const requestHash = createHash('sha256').update(`${dto.quoteId}:${dto.paymentToken}`).digest('hex');

    const started = await this.idempotency.begin(idempotencyKey, requestHash);
    if (started.replay) {
      this.metrics?.inc('checkout_total', { outcome: 'replayed' });
      return { status: started.status, body: started.body, replayed: true };
    }

    try {
      const body = await this.process(dto, idempotencyKey);
      this.metrics?.inc('checkout_total', { outcome: 'success' });
      // Async + after commit: consumers can never delay or fail the customer's response.
      this.events?.emit('policy.issued', {
        policyId: String(body.policyId),
        policyNumber: String(body.policyNumber),
        quoteId: String(body.quoteId),
        premiumPaid: String(body.premiumPaid),
      });
      return { status: HttpStatus.CREATED, body, replayed: false };
    } catch (error) {
      this.metrics?.inc('checkout_total', { outcome: error instanceof HttpException ? `http_${error.getStatus()}` : 'error' });
      await this.idempotency.fail(idempotencyKey, error);
      throw error;
    }
  }

  private async process(dto: CheckoutDto, idempotencyKey: string): Promise<Prisma.InputJsonObject> {
    const quote = await this.loadPayableQuote(dto.quoteId);

    // The external call is deliberately OUTSIDE the database transaction: holding a DB transaction
    // (and its locks / pooled connection) open across a slow network call is an anti-pattern.
    const charge = await this.charge(quote, dto.paymentToken);

    try {
      // Task 4.1 - everything below is one atomic unit: either the quote becomes POLICY_ISSUED, the
      // policy row exists and the idempotent response is stored, or NONE of it is persisted.
      return await this.prisma.$transaction(
        async (tx) => {
          assertTransition('MEDICAL_DECLARED', 'PREMIUM_PAID');
          const claimed = await tx.quote.updateMany({
            where: { id: quote.id, status: 'MEDICAL_DECLARED' }, // compare-and-set on the state
            data: { status: 'PREMIUM_PAID' },
          });
          if (claimed.count !== 1) {
            throw new ConflictException({
              code: ErrorCode.ConcurrentModification,
              message: 'The quote was modified by another request. Please reload and try again.',
            });
          }

          const policy = await tx.policy.create({
            data: {
              policyNumber: this.generatePolicyNumber(),
              quoteId: quote.id,
              premiumPaid: quote.totalPremium,
              paymentReference: charge.chargeId,
              issuedAt: new Date(),
            },
          });

          if (this.simulationEnabled && dto.paymentToken === 'tok_db_failure') {
            throw new Error('Simulated database failure after charge (rollback + refund demo)');
          }

          assertTransition('PREMIUM_PAID', 'POLICY_ISSUED');
          await tx.quote.update({ where: { id: quote.id }, data: { status: 'POLICY_ISSUED' } });

          const body: Prisma.InputJsonObject = {
            policyId: policy.id,
            policyNumber: policy.policyNumber,
            quoteId: quote.id,
            status: 'POLICY_ISSUED',
            premiumPaid: quote.totalPremium.toFixed(2),
            paymentReference: policy.paymentReference,
            issuedAt: policy.issuedAt.toISOString(),
          };
          await this.idempotency.complete(tx, idempotencyKey, HttpStatus.CREATED, body);
          return body;
        },
        { maxWait: 5_000, timeout: 10_000 },
      );
    } catch (error) {
      // The transaction has rolled back, but the customer's money may already have moved.
      await this.compensate(charge, quote.id, error);
      throw error;
    }
  }

  private async loadPayableQuote(quoteId: string): Promise<Quote> {
    const quote = await this.prisma.quote.findUnique({ where: { id: quoteId } });
    if (!quote) {
      throw new NotFoundException({ code: ErrorCode.QuoteNotFound, message: 'Quote not found.' });
    }
    if (quote.status === 'POLICY_ISSUED') {
      throw new ConflictException({
        code: ErrorCode.AlreadyIssued,
        message: 'A policy has already been issued for this quote.',
      });
    }
    if (quote.status !== 'MEDICAL_DECLARED') {
      throw new ConflictException({
        code: ErrorCode.InvalidStateTransition,
        message: 'Please complete the medical declaration before paying.',
      });
    }
    // Expiry gate: checked BEFORE any money moves.
    if (quote.expiresAt <= new Date()) {
      throw new GoneException({
        code: ErrorCode.QuoteExpired,
        message: 'This quote has expired. Please recalculate your premium.',
      });
    }
    return quote;
  }

  private async charge(quote: Quote, paymentToken: string): Promise<ChargeResult> {
    try {
      return await this.payments.charge({
        amount: quote.totalPremium.toFixed(2),
        currency: 'INR',
        paymentToken,
        // Keyed by QUOTE, not by the client's header: even two *different* Idempotency-Keys for the
        // same quote can never produce two charges at the provider.
        idempotencyKey: `quote:${quote.id}`,
      });
    } catch (error) {
      if (error instanceof PaymentDeclinedError) {
        throw new HttpException(
          { code: ErrorCode.PaymentDeclined, message: error.message },
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
      if (error instanceof PaymentGatewayError) {
        throw new BadGatewayException({
          code: ErrorCode.PaymentGatewayError,
          message: 'The payment provider is unavailable. You have not been charged - please try again.',
        });
      }
      throw error;
    }
  }

  /**
   * Compensating action (saga-style): the DB rolled back after a successful charge, so refund it.
   *
   * We do NOT refund when
   *   - the charge was a provider-side replay (another request owns that payment), or
   *   - the failure was an HttpException such as a lost compare-and-set race (the winner owns the payment).
   * If the refund itself fails, we log loudly for manual reconciliation.
   */
  private async compensate(charge: ChargeResult, quoteId: string, cause: unknown): Promise<void> {
    if (charge.replayed || cause instanceof HttpException) {
      this.logger.warn(`Checkout for quote ${quoteId} failed; charge ${charge.chargeId} left untouched.`);
      return;
    }

    try {
      await this.payments.refund(charge.chargeId);
      this.metrics?.inc('payment_refunds_total');
      this.logger.warn(`Checkout for quote ${quoteId} rolled back; refunded ${charge.chargeId}.`);
    } catch (refundError) {
      this.metrics?.inc('reconciliation_required_total');
      this.logger.error(
        `RECONCILIATION REQUIRED: charge ${charge.chargeId} for quote ${quoteId} was taken but no policy was issued and the refund failed.`,
        refundError as Error,
      );
    }
  }

  private generatePolicyNumber(): string {
    return `CSM-${new Date().getUTCFullYear()}-${randomBytes(5).toString('hex').toUpperCase()}`;
  }
}
