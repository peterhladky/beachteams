// Text of the "new replacement request" push. Pure code, no imports (it also runs in the Edge Function).
// The weekday short names are copied from app/src/constants/teamTexts.ts; a unit test keeps them equal.

const TITLES: Record<string, string> = {
  en: 'New replacement request',
  sk: 'Nová žiadosť o náhradu',
};

const WEEKDAYS: Record<string, string[]> = {
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  sk: ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'],
};

/** "New replacement request: Mon 22.06.2026, 18:00, Place/Court" (English or Slovak; anything else gives English). */
export function buildOfferPushText(
  language: string,
  playDate: string, // YYYY-MM-DD
  startTime: string, // HH:MM or HH:MM:SS
  place: string,
  court: string,
): string {
  const lang = language === 'sk' ? 'sk' : 'en';
  const [year, month, day] = playDate.split('-').map(Number);
  const weekdayIndex = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7; // Monday = 0
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return `${TITLES[lang]}: ${WEEKDAYS[lang][weekdayIndex]} ${dd}.${mm}.${year}, ${startTime.slice(0, 5)}, ${place}/${court}`;
}
