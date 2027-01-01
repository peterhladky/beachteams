import { teamTextsByLanguage } from '../constants/teamTexts';
import type { Language } from '../i18n/types';

const pad = (n: number) => String(n).padStart(2, '0');

/** "S/26" or "W/25" (English); "L/26" or "Z/25" (Slovak). */
export function formatSeason(season: string, year: number, language: Language = 'en'): string {
  const winter = season === 'winter';
  const letter = language === 'sk' ? (winter ? 'Z' : 'L') : winter ? 'W' : 'S';
  return `${letter}/${pad(year % 100)}`;
}

/** "Summer 2026" or "Winter 2025" (English); "Leto 2026" or "Zima 2025" (Slovak). */
export function formatSeasonLong(season: string, year: number, language: Language = 'en'): string {
  const names = teamTextsByLanguage[language].seasons;
  return `${season === 'winter' ? names.winter : names.summer} ${year}`;
}

export function formatPlaceCourt(place: string, court: string): string {
  return `${place}/${court}`;
}

/** 1 = Monday ... 7 = Sunday -> "Mon" ... "Sun". */
export function formatWeekday(weekday: number, language: Language = 'en'): string {
  return teamTextsByLanguage[language].weekdays[weekday - 1]?.short ?? '';
}

/** 1 = Monday ... 7 = Sunday -> "Monday" ... "Sunday". */
export function formatWeekdayLong(weekday: number, language: Language = 'en'): string {
  return teamTextsByLanguage[language].weekdays[weekday - 1]?.label ?? '';
}

/** "18:00:00" -> "18:00". */
export function formatTime(time: string): string {
  return time.slice(0, 5);
}

export function formatTimeRange(start: string, end: string): string {
  return `${formatTime(start)} - ${formatTime(end)}`;
}

export function formatPlayers(count: number): string {
  return `${count} ${count === 1 ? 'player' : 'players'}`;
}

/** "2026-06-22" -> "Mon 22.06.2026" (no time-zone conversion). */
export function formatPlayDate(iso: string, language: Language = 'en'): string {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = ((new Date(y, m - 1, d, 12).getDay() + 6) % 7) + 1;
  return `${formatWeekday(weekday, language)} ${pad(d)}.${pad(m)}.${y}`;
}

/** 12.5 -> "12.50 EUR". */
export function formatCharge(amount: number): string {
  return `${amount.toFixed(2)} EUR`;
}

/** Local time of a Date as "HH:MM". */
export function timeFromDate(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Local date of a Date as "YYYY-MM-DD" (no UTC conversion). */
export function dateFromDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "HH:MM" -> Date today at that local time (picker start value). */
export function dateFromTime(time: string | null): Date {
  const date = new Date();
  if (time) {
    const [h, m] = time.split(':').map(Number);
    date.setHours(h, m, 0, 0);
  }
  return date;
}

/** "YYYY-MM-DD" -> local Date at noon (picker start value). */
export function dateFromIso(iso: string | null): Date {
  if (!iso) return new Date();
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}
