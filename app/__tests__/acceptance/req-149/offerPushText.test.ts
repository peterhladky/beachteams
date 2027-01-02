import { teamTextsByLanguage } from '../../../src/constants/teamTexts';
import { buildOfferPushText } from '../../../../supabase/functions/_shared/offerPushText';

// 2026-06-22 is a Monday, so 2026-06-22 + n days runs Monday..Sunday.
const WEEK = ['2026-06-22', '2026-06-23', '2026-06-24', '2026-06-25', '2026-06-26', '2026-06-27', '2026-06-28'];

describe('REQ-149: text of the replacement push notification', () => {
  it('AC-3: English text is "New replacement request: <date>, <time>, <place>" with weekday, dd.mm.yyyy, HH:MM and place/court', () => {
    expect(buildOfferPushText('en', '2026-06-22', '18:00:00', 'Alpha', '3')).toBe(
      'New replacement request: Mon 22.06.2026, 18:00, Alpha/3',
    );
  });

  it('AC-3: the start time is cut to HH:MM, also when it has no seconds', () => {
    expect(buildOfferPushText('en', '2026-06-22', '07:05:00', 'Alpha', '3')).toContain(', 07:05, ');
    expect(buildOfferPushText('en', '2026-06-22', '07:05', 'Alpha', '3')).toContain(', 07:05, ');
  });

  it('AC-3: the date has a leading zero for day and month', () => {
    expect(buildOfferPushText('en', '2026-01-05', '18:00:00', 'Alpha', '3')).toContain('Mon 05.01.2026');
  });

  it('AC-3: the text has only date, time and place (no extra data)', () => {
    const text = buildOfferPushText('en', '2026-06-22', '18:00:00', 'Alpha', '3');
    expect(text.split(', ')).toHaveLength(3);
  });

  it.each(WEEK.map((date, i) => [date, i] as const))('AC-3: weekday of %s uses the short name of My replacements (en)', (date, i) => {
    const text = buildOfferPushText('en', date, '18:00:00', 'Alpha', '3');
    expect(text).toContain(`: ${teamTextsByLanguage.en.weekdays[i].short} `);
  });

  it('AC-4: Slovak text has the same content and order', () => {
    expect(buildOfferPushText('sk', '2026-06-22', '18:00:00', 'Alpha', '3')).toBe(
      'Nová žiadosť o náhradu: Po 22.06.2026, 18:00, Alpha/3',
    );
  });

  it.each(WEEK.map((date, i) => [date, i] as const))('AC-4: weekday of %s uses the short name of My replacements (sk)', (date, i) => {
    const text = buildOfferPushText('sk', date, '18:00:00', 'Alpha', '3');
    expect(text).toContain(`: ${teamTextsByLanguage.sk.weekdays[i].short} `);
  });

  it('AC-4: an unknown or missing language falls back to English', () => {
    const english = buildOfferPushText('en', '2026-06-22', '18:00:00', 'Alpha', '3');
    expect(buildOfferPushText('de', '2026-06-22', '18:00:00', 'Alpha', '3')).toBe(english);
    expect(buildOfferPushText('', '2026-06-22', '18:00:00', 'Alpha', '3')).toBe(english);
    expect(buildOfferPushText(null as unknown as string, '2026-06-22', '18:00:00', 'Alpha', '3')).toBe(english);
  });
});
