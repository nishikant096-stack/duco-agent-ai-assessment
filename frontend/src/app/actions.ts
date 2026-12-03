'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import type { ActionState } from '@/lib/types';

/**
 * Server Actions: form data is validated on the server, then forwarded to the NestJS API.
 * NOTE: `redirect()` works by throwing, so it must never be called inside a try/catch.
 */

function toErrorState(error: unknown, values?: Record<string, string>): ActionState {
  if (error instanceof ApiError) {
    return { error: error.message, code: error.code, values };
  }
  return { error: 'Something went wrong. Please try again.', values };
}

export async function createQuoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ageRaw = String(formData.get('age') ?? '').trim();
  const hasPreExistingConditions = formData.get('hasPreExistingConditions') === 'yes';
  const values = { age: ageRaw, hasPreExistingConditions: hasPreExistingConditions ? 'yes' : 'no' };

  const age = Number(ageRaw);
  if (!/^\d{1,3}$/.test(ageRaw) || age < 18 || age > 99) {
    return { fieldErrors: { age: 'Enter a whole number between 18 and 99.' }, values };
  }

  let quoteId: string;
  try {
    quoteId = (await api.createQuote({ age, hasPreExistingConditions })).id;
  } catch (error) {
    return toErrorState(error, values);
  }

  redirect(`/quote/${quoteId}`);
}

export async function declareMedicalAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const quoteId = String(formData.get('quoteId') ?? '');
  const flag = (name: string) => formData.get(name) === 'on';
  const details = String(formData.get('additionalDetails') ?? '').trim();

  if (!flag('confirmsAccuracy')) {
    return { fieldErrors: { confirmsAccuracy: 'Please confirm that your declaration is accurate.' } };
  }

  try {
    await api.declareMedical(quoteId, {
      isSmoker: flag('isSmoker'),
      hasHeartCondition: flag('hasHeartCondition'),
      hasCancerHistory: flag('hasCancerHistory'),
      hospitalisedInLast12Months: flag('hospitalisedInLast12Months'),
      confirmsAccuracy: true,
      ...(details ? { additionalDetails: details.slice(0, 500) } : {}),
    });
  } catch (error) {
    return toErrorState(error);
  }

  revalidatePath(`/quote/${quoteId}`);
  redirect(`/quote/${quoteId}`);
}

export async function checkoutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const quoteId = String(formData.get('quoteId') ?? '');
  const paymentToken = String(formData.get('paymentToken') ?? '');
  const idempotencyKey = String(formData.get('idempotencyKey') ?? '');

  if (!idempotencyKey) {
    return { error: 'Payment is not ready yet. Please try again in a moment.' };
  }

  try {
    await api.checkout({ quoteId, paymentToken }, idempotencyKey);
  } catch (error) {
    return toErrorState(error);
  }

  revalidatePath(`/quote/${quoteId}`);
  redirect(`/quote/${quoteId}`);
}
