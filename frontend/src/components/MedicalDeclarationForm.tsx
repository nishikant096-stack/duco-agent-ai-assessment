'use client';

import { useActionState } from 'react';
import { declareMedicalAction } from '@/app/actions';
import type { ActionState } from '@/lib/types';
import { Alert } from './Alert';
import { Spinner } from './Spinner';

const initialState: ActionState = {};

const QUESTIONS = [
  { name: 'isSmoker', label: 'I smoke or use tobacco products' },
  { name: 'hasHeartCondition', label: 'I have been diagnosed with a heart condition' },
  { name: 'hasCancerHistory', label: 'I have a history of cancer' },
  { name: 'hospitalisedInLast12Months', label: 'I have been hospitalised in the last 12 months' },
] as const;

export function MedicalDeclarationForm({ quoteId, disabled }: { quoteId: string; disabled: boolean }) {
  const [state, formAction, isPending] = useActionState(declareMedicalAction, initialState);
  const confirmError = state.fieldErrors?.confirmsAccuracy;
  const locked = disabled || isPending;

  return (
    <form action={formAction} noValidate aria-busy={isPending} className="space-y-6">
      <input type="hidden" name="quoteId" value={quoteId} />
      {state.error && <Alert>{state.error}</Alert>}

      <fieldset disabled={locked} className="space-y-3">
        <legend className="text-sm font-medium">Medical declaration - tick everything that applies to you</legend>
        {QUESTIONS.map((question) => (
          <label key={question.name} className="flex items-start gap-3 text-sm">
            <input type="checkbox" name={question.name} className="mt-0.5 h-4 w-4 accent-indigo-600" />
            {question.label}
          </label>
        ))}
      </fieldset>

      <div>
        <label htmlFor="additionalDetails" className="block text-sm font-medium">
          Anything else we should know? <span className="font-normal text-slate-500">(optional)</span>
        </label>
        <textarea
          id="additionalDetails"
          name="additionalDetails"
          rows={3}
          maxLength={500}
          disabled={locked}
          className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
        />
      </div>

      <div>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="confirmsAccuracy"
            disabled={locked}
            aria-invalid={confirmError ? true : undefined}
            aria-describedby={confirmError ? 'confirm-error' : undefined}
            className="mt-0.5 h-4 w-4 accent-indigo-600"
          />
          I confirm that the information above is accurate and complete.
        </label>
        {confirmError && (
          <p id="confirm-error" className="mt-1 text-sm text-red-700">
            {confirmError}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={locked}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending && <Spinner />}
        {isPending ? 'Checking eligibility…' : 'Submit declaration'}
      </button>
    </form>
  );
}
