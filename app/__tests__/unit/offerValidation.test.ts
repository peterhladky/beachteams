import { isPastDay, parseCharge } from '../../src/lib/offerValidation';

describe('parseCharge', () => {
  it.each([
    ['', null],
    ['  ', null],
    ['0', null],
    ['0.00', null],
    ['7', 7],
    ['12.5', 12.5],
    ['12,50', 12.5],
    ['100', 100],
    ['100.00', 100],
  ])('accepts %p as %p', (text, charge) => {
    expect(parseCharge(text)).toEqual({ ok: true, charge });
  });

  it.each(['-1', '100.01', '101', '250', '1.234', '5,125', 'abc', '12abc', '1e2', '.5', '5.'])(
    'rejects %p',
    (text) => {
      expect(parseCharge(text)).toEqual({ ok: false });
    },
  );
});

describe('isPastDay', () => {
  const now = new Date(2026, 5, 15, 12, 0, 0);
  it('is false for today and later, true for earlier days', () => {
    expect(isPastDay('2026-06-15', now)).toBe(false);
    expect(isPastDay('2026-06-22', now)).toBe(false);
    expect(isPastDay('2026-06-14', now)).toBe(true);
    expect(isPastDay('2025-12-31', now)).toBe(true);
  });
});
