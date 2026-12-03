'use client';

import { useActionState, useEffect, useState } from 'react';
import { checkoutAction } from '@/app/actions';
import { formatINR } from '@/lib/format';
import type { ActionState } from '@/lib/types';
import { Alert } from './Alert';
import { Spinner } from './Spinner';

const initialState: ActionState = {};

const TEST_PAYMENT_METHODS = [
  { token: 'tok_visa', label: 'Visa ending 4242 (succeeds)' },
  { token: 'tok_declined', label: 'Card that is declined' },
  { token: 'tok_gateway_error', label: 'Payment provider outage' },
  { token: 'tok_slow', label: 'Simulation: slow provider (+4s)' },
  { token: 'tok_flaky', label: 'Simulation: fails once, then succeeds' },
  { token: 'tok_db_failure', label: 'Simulation: DB failure after charge (needs SIMULATION_ENABLED=true)' },
] as const;

interface Props {
  quoteId: string;
  totalPremium: string;
  /** True once the quote lock has expired - the payment action is then disabled. */
  disabled: boolean;
}

export function PaymentForm({ quoteId, totalPremium, disabled }: Props) {
  // `isPending` is true for the whole duration of the Server Action (Task 3.3).
  const [state, formAction, isPending] = useActionState(checkoutAction, initialState);
  const [paymentToken, setPaymentToken] = useState<string>(TEST_PAYMENT_METHODS[0].token);

  // One Idempotency-Key per payment *attempt*. It is generated after mount (not during render) so the
  // server-rendered HTML and the first client render match.
  const [idempotencyKey, setIdempotencyKey] = useState('');
  useEffect(() => setIdempotencyKey(crypto.randomUUID()), []);

  // A declined payment is a final answer that the API replays for the same key, so a *new* attempt
  // (e.g. with another card) needs a *new* key. Network/provider errors keep the key: retrying is safe.
  useEffect(() => {
    if (state.code === 'PAYMENT_DECLINED') setIdempotencyKey(crypto.randomUUID());
  }, [state]);

  const payDisabled = disabled || isPending || idempotencyKey === '';

  return (
    <form action={formAction} aria-busy={isPending} className="space-y-6">
      <input type="hidden" name="quoteId" value={quoteId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

      {state.error && <Alert>{state.error}</Alert>}

      <fieldset disabled={isPending || disabled}>
        <label htmlFor="paymentToken" className="block text-sm font-medium">
          Payment method
        </label>
        <select
          id="paymentToken"
          name="paymentToken"
          value={paymentToken}
          onChange={(event) => setPaymentToken(event.target.value)}
          className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 shadow-sm"
        >
          {TEST_PAYMENT_METHODS.map((method) => (
            <option key={method.token} value={method.token}>
              {method.label}
            </option>
          ))}
        </select>
        <p className="mt-1 text-xs text-slate-500">Test mode: no real money is charged.</p>
      </fieldset>

      <button
        type="submit"
        disabled={payDisabled}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending && <Spinner />}
        {isPending ? 'Processing payment…' : `Pay ${formatINR(totalPremium)}`}
      </button>

      {isPending && (
        <p role="status" className="text-center text-sm text-slate-600">
          Please do not close or refresh this page.
        </p>
      )}
    </form>
  );
}
