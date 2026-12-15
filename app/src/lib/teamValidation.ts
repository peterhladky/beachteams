import { teamTextsByLanguage } from '../constants/teamTexts';
import type { Language } from '../i18n/types';

export type Season = 'winter' | 'summer';

export type TeamField =
  | 'season'
  | 'year'
  | 'place'
  | 'court'
  | 'weekday'
  | 'startTime'
  | 'endTime'
  | 'seasonStart'
  | 'seasonEnd'
  | 'totalCharge'
  | 'chargePerPerson';

/** Form values. Times are "HH:MM", dates "YYYY-MM-DD" (local, no time zone), charges are the typed text. */
export type TeamFormValues = {
  season: Season | null;
  year: string;
  place: string;
  court: string;
  weekday: number | null;
  startTime: string | null;
  endTime: string | null;
  seasonStart: string | null;
  seasonEnd: string | null;
  totalCharge: string;
  chargePerPerson: string;
};

export type TeamErrors = Partial<Record<TeamField, string>>;

const CHARGE = /^\d+([.,]\d{1,2})?$/;

/** Parses a typed charge. Returns null for an empty text and NaN for an invalid one. */
export function parseCharge(text: string): number | null {
  const value = text.trim();
  if (value === '') return null;
  if (!CHARGE.test(value)) return Number.NaN;
  return Number(value.replace(',', '.'));
}

export type ScheduleValues = Pick<
  TeamFormValues,
  'weekday' | 'startTime' | 'endTime' | 'seasonStart' | 'seasonEnd'
>;

/** Checks the five schedule values; shared by Add Team and Edit schedule so both show the same messages. */
export function validateSchedule(values: ScheduleValues, language: Language = 'en'): TeamErrors {
  const e = teamTextsByLanguage[language].errors;
  const errors: TeamErrors = {};

  if (values.weekday === null) errors.weekday = e.weekday;

  if (!values.startTime) errors.startTime = e.startTime;
  if (!values.endTime) errors.endTime = e.endTime;
  else if (values.startTime && values.endTime <= values.startTime) errors.endTime = e.endBeforeStart;

  if (!values.seasonStart) errors.seasonStart = e.seasonStart;
  if (!values.seasonEnd) errors.seasonEnd = e.seasonEnd;
  else if (values.seasonStart && values.seasonEnd < values.seasonStart) {
    errors.seasonEnd = e.seasonEndBeforeStart;
  }

  return errors;
}

/** The values of an existing team that the owner may change. */
export type TeamEditValues = ScheduleValues & Pick<TeamFormValues, 'totalCharge' | 'chargePerPerson'>;

function validateCharges(
  values: Pick<TeamFormValues, 'totalCharge' | 'chargePerPerson'>,
  language: Language,
): TeamErrors {
  const message = teamTextsByLanguage[language].errors.chargeInvalid;
  const errors: TeamErrors = {};
  if (Number.isNaN(parseCharge(values.totalCharge))) errors.totalCharge = message;
  if (Number.isNaN(parseCharge(values.chargePerPerson))) errors.chargePerPerson = message;
  return errors;
}

/** Checks the values on the Edit team screen: the schedule and the two charges (same texts as Add Team). */
export function validateTeamEdit(values: TeamEditValues, language: Language = 'en'): TeamErrors {
  return { ...validateSchedule(values, language), ...validateCharges(values, language) };
}

export function validateTeam(values: TeamFormValues, language: Language = 'en'): TeamErrors {
  const e = teamTextsByLanguage[language].errors;
  const errors: TeamErrors = {};

  if (!values.season) errors.season = e.season;

  const year = values.year.trim();
  if (year === '') errors.year = e.yearRequired;
  else if (!/^\d{4}$/.test(year)) errors.year = e.yearInvalid;

  const place = values.place.trim();
  if (place === '') errors.place = e.placeRequired;
  else if (place.length > 30 || place.split(/\s+/).length > 2) errors.place = e.placeInvalid;

  const court = values.court.trim();
  if (court === '') errors.court = e.courtRequired;
  else if (court.length > 2) errors.court = e.courtInvalid;

  Object.assign(errors, validateSchedule(values, language), validateCharges(values, language));

  return errors;
}
