import { Injectable, Logger } from '@nestjs/common';
import { MetricsService } from '../monitoring/metrics.service';

export interface PolicyIssuedEvent {
  policyId: string;
  policyNumber: string;
  quoteId: string;
  premiumPaid: string;
}

type Handler<T> = (event: T) => Promise<void> | void;

/**
 * Asynchronous, fire-and-forget domain events.
 *
 * Emitted only AFTER the checkout transaction has committed, and executed on a later tick
 * (`setImmediate`) so slow/failing consumers (e-mail, SMS, CRM, analytics) can never delay or
 * fail the customer's response. Handler errors are isolated + counted.
 *
 * Production upgrade path: write the event to an `outbox_events` table inside the checkout
 * transaction and let a worker publish it (guarantees at-least-once delivery across crashes).
 */
@Injectable()
export class DomainEvents {
  private readonly logger = new Logger(DomainEvents.name);
  private readonly handlers = new Map<string, Handler<never>[]>();

  constructor(private readonly metrics: MetricsService) {
    metrics.describe('domain_events_total', 'Async domain events by name and result');
    this.on<PolicyIssuedEvent>('policy.issued', (e) => this.simulateWelcomeNotification(e));
  }

  on<T>(name: string, handler: Handler<T>): void {
    this.handlers.set(name, [...(this.handlers.get(name) ?? []), handler as Handler<never>]);
  }

  emit<T>(name: string, event: T): void {
    for (const handler of this.handlers.get(name) ?? []) {
      setImmediate(() => {
        Promise.resolve()
          .then(() => (handler as Handler<T>)(event))
          .then(() => this.metrics.inc('domain_events_total', { event: name, result: 'ok' }))
          .catch((error: unknown) => {
            this.metrics.inc('domain_events_total', { event: name, result: 'error' });
            this.logger.error(`Handler for "${name}" failed: ${(error as Error).message}`);
          });
      });
    }
  }

  /** Simulated side effect. Logs ids only - never customer data. */
  private async simulateWelcomeNotification(e: PolicyIssuedEvent): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 50));
    this.logger.log(`[simulated] welcome pack queued for policy ${e.policyNumber}`);
  }
}
