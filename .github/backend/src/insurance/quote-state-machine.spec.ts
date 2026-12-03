import { ConflictException } from '@nestjs/common';
import type { QuoteStatus } from '@prisma/client';
import { assertTransition, canTransition } from './quote-state-machine';

const ALL: QuoteStatus[] = ['QUOTE_GENERATED', 'MEDICAL_DECLARED', 'PREMIUM_PAID', 'POLICY_ISSUED'];

describe('quote state machine', () => {
  it.each([
    ['QUOTE_GENERATED', 'MEDICAL_DECLARED'],
    ['MEDICAL_DECLARED', 'PREMIUM_PAID'],
    ['PREMIUM_PAID', 'POLICY_ISSUED'],
  ] as const)('allows %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it('rejects every transition that is not the single next step', () => {
    const legal = new Set([
      'QUOTE_GENERATED>MEDICAL_DECLARED',
      'MEDICAL_DECLARED>PREMIUM_PAID',
      'PREMIUM_PAID>POLICY_ISSUED',
    ]);

    for (const from of ALL) {
      for (const to of ALL) {
        if (legal.has(`${from}>${to}`)) continue;
        expect(canTransition(from, to)).toBe(false);
        expect(() => assertTransition(from, to)).toThrow(ConflictException);
      }
    }
  });

  it('treats POLICY_ISSUED as terminal', () => {
    for (const to of ALL) {
      expect(canTransition('POLICY_ISSUED', to)).toBe(false);
    }
  });
});
