import { BadRequestException, ConflictException, GoneException, HttpException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentDeclinedError } from '../payment/payment.errors';
import { CheckoutService } from './checkout.service';
import { IdempotencyService } from './idempotency.service';

const QUOTE_ID = '11111111-1111-4111-8111-111111111111';
const KEY = 'idem-key-1234567890abcdef';
const dto = { quoteId: QUOTE_ID, paymentToken: 'tok_visa' };

const makeQuote = (over: Record<string, unknown> = {}) => ({
  id: QUOTE_ID,
  status: 'MEDICAL_DECLARED',
  totalPremium: { toFixed: () => '15000.00' },
  expiresAt: new Date(Date.now() + 10 * 60_000),
  ...over,
});

function setup() {
  const tx = {
    quote: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), update: jest.fn().mockResolvedValue({}) },
    policy: {
      create: jest.fn().mockResolvedValue({
        id: 'policy-1',
        policyNumber: 'CSM-2026-TEST',
        paymentReference: 'ch_1',
        issuedAt: new Date('2026-12-02T10:00:00Z'),
      }),
    },
  };
  const prisma = {
    quote: { findUnique: jest.fn().mockResolvedValue(makeQuote()) },
    $transaction: jest.fn(async (callback: (t: typeof tx) => unknown) => callback(tx)),
  };
  const idempotency = {
    begin: jest.fn().mockResolvedValue({ replay: false }),
    complete: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined),
  };
  const payments = {
    charge: jest.fn().mockResolvedValue({ chargeId: 'ch_1', replayed: false }),
    refund: jest.fn().mockResolvedValue(undefined),
  };

  const service = new CheckoutService(
    prisma as unknown as PrismaService,
    idempotency as unknown as IdempotencyService,
    payments,
  );
  return { service, tx, prisma, idempotency, payments };
}

describe('CheckoutService', () => {
  it('issues a policy, charges once and stores the idempotent response in the same transaction', async () => {
    const { service, tx, payments, idempotency } = setup();

    const outcome = await service.checkout(dto, KEY);

    expect(outcome.status).toBe(201);
    expect(outcome.replayed).toBe(false);
    expect(outcome.body).toMatchObject({ policyNumber: 'CSM-2026-TEST', status: 'POLICY_ISSUED', premiumPaid: '15000.00' });
    expect(payments.charge).toHaveBeenCalledTimes(1);
    expect(payments.charge).toHaveBeenCalledWith(
      expect.objectContaining({ amount: '15000.00', idempotencyKey: `quote:${QUOTE_ID}` }),
    );
    expect(tx.policy.create).toHaveBeenCalledTimes(1);
    expect(idempotency.complete).toHaveBeenCalledWith(tx, KEY, 201, expect.any(Object));
  });

  it('replays the stored response without touching the quote or the payment provider', async () => {
    const { service, prisma, payments, idempotency } = setup();
    idempotency.begin.mockResolvedValue({ replay: true, status: 201, body: { policyNumber: 'CSM-OLD' } });

    const outcome = await service.checkout(dto, KEY);

    expect(outcome).toEqual({ status: 201, body: { policyNumber: 'CSM-OLD' }, replayed: true });
    expect(prisma.quote.findUnique).not.toHaveBeenCalled();
    expect(payments.charge).not.toHaveBeenCalled();
  });

  it('rejects a missing or malformed Idempotency-Key before doing anything', async () => {
    const { service, idempotency } = setup();

    await expect(service.checkout(dto, undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.checkout(dto, 'short')).rejects.toBeInstanceOf(BadRequestException);
    expect(idempotency.begin).not.toHaveBeenCalled();
  });

  it('refuses an expired quote and never charges', async () => {
    const { service, prisma, payments, idempotency } = setup();
    prisma.quote.findUnique.mockResolvedValue(makeQuote({ expiresAt: new Date(Date.now() - 1_000) }));

    await expect(service.checkout(dto, KEY)).rejects.toBeInstanceOf(GoneException);

    expect(payments.charge).not.toHaveBeenCalled();
    expect(idempotency.fail).toHaveBeenCalledTimes(1);
  });

  it('refuses to pay before the medical declaration', async () => {
    const { service, prisma, payments } = setup();
    prisma.quote.findUnique.mockResolvedValue(makeQuote({ status: 'QUOTE_GENERATED' }));

    await expect(service.checkout(dto, KEY)).rejects.toBeInstanceOf(ConflictException);
    expect(payments.charge).not.toHaveBeenCalled();
  });

  it('maps a declined card to 402 and writes nothing', async () => {
    const { service, tx, payments } = setup();
    payments.charge.mockRejectedValue(new PaymentDeclinedError('declined'));

    await expect(service.checkout(dto, KEY)).rejects.toMatchObject({ status: 402 });
    expect(tx.policy.create).not.toHaveBeenCalled();
    expect(payments.refund).not.toHaveBeenCalled();
  });

  it('refunds the charge when the database transaction fails after payment (rollback + compensation)', async () => {
    const { service, tx, payments, idempotency } = setup();
    tx.policy.create.mockRejectedValue(new Error('connection lost'));

    await expect(service.checkout(dto, KEY)).rejects.toThrow('connection lost');

    expect(payments.refund).toHaveBeenCalledWith('ch_1');
    expect(idempotency.complete).not.toHaveBeenCalled(); // nothing stored => the client may retry
    expect(idempotency.fail).toHaveBeenCalledTimes(1);
  });

  it('does not refund when it merely lost a race to another request (the winner owns the payment)', async () => {
    const { service, tx, payments } = setup();
    tx.quote.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.checkout(dto, KEY)).rejects.toBeInstanceOf(HttpException);
    expect(payments.refund).not.toHaveBeenCalled();
  });
});
