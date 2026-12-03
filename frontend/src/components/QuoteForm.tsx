'use client';

import { useActionState } from 'react';
import { createQuoteAction } from '@/app/actions';
import type { ActionState } from '@/lib/types';
import { Alert } from './Alert';
import { Spinner } from './Spinner';

const initialState: ActionState = {};

export function QuoteForm() {
  const [state, formAction, isPending] = useActionState(createQuoteAction, initialState);
  const ageError = state.fieldErrors?.age;

  return (
    <form action={formAction} noValidate className="space-y-6" aria-busy={isPending}>
      {state.error && <Alert>{state.error}</Alert>}

      <div>
        <label htmlFor="age" className="block text-sm font-medium">
          Your age
        </label>
        <input
          id="age"
          name="age"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          required
          defaultValue={state.values?.age ?? ''}
          aria-invalid={ageError ? true : undefined}
          aria-describedby={ageError ? 'age-error' : 'age-hint'}
          className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 shadow-sm"
        />
        <p id="age-hint" className="mt-1 text-xs text-slate-500">
          Applicants must be between 18 and 99.
        </p>
        {ageError && (
          <p id="age-error" className="mt-1 text-sm text-red-700">
            {ageError}
          </p>
        )}
      </div>

      <fieldset>
        <legend className="block text-sm font-medium">Do you have any pre-existing medical conditions?</legend>
        <div className="mt-2 flex gap-6">
          {(['no', 'yes'] as const).map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="hasPreExistingConditions"
                value={option}
                defaultChecked={(state.values?.hasPreExistingConditions ?? 'no') === option}
                className="h-4 w-4 accent-indigo-600"
              />
              {option === 'yes' ? 'Yes' : 'No'}
            </label>
          ))}
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending && <Spinner />}
        {isPending ? 'Calculating…' : 'Calculate my premium'}
      </button>
    </form>
  );
}
