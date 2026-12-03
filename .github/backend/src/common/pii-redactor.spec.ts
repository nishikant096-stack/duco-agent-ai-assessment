import { redactPii } from './pii-redactor';

describe('redactPii', () => {
  it('redacts e-mail addresses', () => {
    const r = redactPii('mail me at john.doe+x@example.co.in please');
    expect(r.text).toBe('mail me at [REDACTED_EMAIL] please');
    expect(r.categories.EMAIL).toBe(1);
  });

  it('redacts Indian mobile numbers in several formats', () => {
    for (const p of ['9876543210', '+91 98765 43210', '+91-9876543210', '098765 43210']) {
      const r = redactPii(`call ${p} now`);
      expect(r.text).toContain('[REDACTED_PHONE]');
      expect(r.text).not.toMatch(/\d{5}/);
    }
  });

  it('redacts Aadhaar and PAN', () => {
    expect(redactPii('aadhaar 2345 6789 0123').text).toContain('[REDACTED_AADHAAR]');
    expect(redactPii('PAN ABCDE1234F').text).toBe('PAN [REDACTED_PAN]');
  });

  it('redacts only Luhn-valid card numbers', () => {
    expect(redactPii('card 4111 1111 1111 1111').text).toBe('card [REDACTED_CARD]');
    // 16 digits but fails Luhn -> not a card (may still be caught as something else, never as CARD)
    expect(redactPii('ref 1234567812345678').categories.CARD).toBeUndefined();
  });

  it('redacts SSN, IPv4, URLs, dates and payment tokens', () => {
    const r = redactPii('ssn 123-45-6789 ip 192.168.1.10 see https://x.io/a?b=1 dob 01/02/1990 tok_visa_abcdef');
    expect(r.text).toContain('[REDACTED_SSN]');
    expect(r.text).toContain('[REDACTED_IPV4]');
    expect(r.text).toContain('[REDACTED_URL]');
    expect(r.text).toContain('[REDACTED_DATE]');
    expect(r.text).toContain('[REDACTED_SECRET]');
  });

  it('leaves harmless text untouched and handles empty input', () => {
    const t = 'I had a mild fever last year and recovered fully.';
    expect(redactPii(t)).toEqual({ text: t, count: 0, categories: {} });
    expect(redactPii('').count).toBe(0);
    expect(redactPii(undefined).text).toBe('');
  });

  it('counts every redaction and never leaks the raw value in categories', () => {
    const r = redactPii('a@b.com c@d.org 9876543210');
    expect(r.count).toBe(3);
    expect(JSON.stringify(r.categories)).not.toContain('@');
  });
});
