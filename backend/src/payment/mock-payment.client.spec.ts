import { ConfigService } from '@nestjs/config';
import { MockPaymentClient } from './mock-payment.client';
import { PaymentDeclinedError, PaymentGatewayError } from './payment.errors';

const client = () => new MockPaymentClient({ get: () => '0' } as unknown as ConfigService);
const request = (over: Partial<{ paymentToken: string; idempotencyKey: string }> = {}) => ({
  amount: '15000.00',
  currency: 'INR' as const,
  paymentToken: 'tok_visa',
  idempotencyKey: 'quote:abc',
  ...over,
});

describe('MockPaymentClient', () => {
  it('succeeds for a normal token', async () => {
    const result = await client().charge(request());
    expect(result.chargeId).toMatch(/^ch_/);
    expect(result.replayed).toBe(false);
  });

  it('returns the same charge for the same idempotency key (sequential)', async () => {
    const payments = client();
    const first = await payments.charge(request());
    const second = await payments.charge(request());
    expect(second.chargeId).toBe(first.chargeId);
    expect(second.replayed).toBe(true);
  });

  it('shares one charge between concurrent calls with the same key', async () => {
    const payments = client();
    const [a, b] = await Promise.all([payments.charge(request()), payments.charge(request())]);
    expect(a.chargeId).toBe(b.chargeId);
    expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
  });

  it('throws typed errors for the failure tokens and allows a retry afterwards', async () => {
    const payments = client();
    await expect(payments.charge(request({ paymentToken: 'tok_declined' }))).rejects.toBeInstanceOf(
      PaymentDeclinedError,
    );
    await expect(payments.charge(request({ paymentToken: 'tok_gateway_error' }))).rejects.toBeInstanceOf(
      PaymentGatewayError,
    );
    await expect(payments.charge(request())).resolves.toMatchObject({ replayed: false });
  });
});
