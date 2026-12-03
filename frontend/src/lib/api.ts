import 'server-only';
import type { QuoteView } from './types';

/**
 * Server-only API client. It is only ever imported from Server Components / Server Actions
 * (`server-only` makes the build fail if a Client Component imports it), so the API URL is never
 * exposed to the browser and there is no CORS surface.
 */
const API_BASE_URL = process.env.API_BASE_URL ?? 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorPayload {
  code?: string;
  message?: string | string[];
}

function extractMessage(payload: ErrorPayload | null): string | undefined {
  if (!payload?.message) return undefined;
  // class-validator errors arrive as string[]
  return Array.isArray(payload.message) ? payload.message.join(' ') : payload.message;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      cache: 'no-store', // quotes expire: never serve a cached one
      headers: { 'Content-Type': 'application/json', ...init.headers },
    });
  } catch {
    throw new ApiError(503, 'API_UNREACHABLE', 'We could not reach the server. Please try again.');
  }

  const payload = (await response.json().catch(() => null)) as (T & ErrorPayload) | null;

  if (!response.ok) {
    throw new ApiError(response.status, payload?.code, extractMessage(payload) ?? 'Something went wrong.');
  }
  return payload as T;
}

export interface MedicalDeclarationInput {
  isSmoker: boolean;
  hasHeartCondition: boolean;
  hasCancerHistory: boolean;
  hospitalisedInLast12Months: boolean;
  confirmsAccuracy: boolean;
  additionalDetails?: string;
}

export interface CheckoutResponse {
  policyId: string;
  policyNumber: string;
  quoteId: string;
  status: 'POLICY_ISSUED';
  premiumPaid: string;
  paymentReference: string;
  issuedAt: string;
}

export const api = {
  createQuote: (input: { age: number; hasPreExistingConditions: boolean }) =>
    request<QuoteView>('/insurance/quote', { method: 'POST', body: JSON.stringify(input) }),

  getQuote: (id: string) => request<QuoteView>(`/insurance/quote/${id}`),

  declareMedical: (id: string, input: MedicalDeclarationInput) =>
    request<QuoteView>(`/insurance/quote/${id}/medical-declaration`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  checkout: (input: { quoteId: string; paymentToken: string }, idempotencyKey: string) =>
    request<CheckoutResponse>('/insurance/checkout', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(input),
    }),
};
