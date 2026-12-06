import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { backend, ME, pickerControl } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

beforeEach(() => {
  backend.reset();
});

type FieldKey =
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

type Values = {
  season: string | null; // 'Winter' | 'Summer'
  year: string | null;
  place: string | null;
  court: string | null;
  day: string | null; // 'Monday' ... 'Sunday'
  start: string | null; // 'HH:MM'
  end: string | null;
  seasonStart: string | null; // 'YYYY-MM-DD'
  seasonEnd: string | null;
  total: string;
  perPerson: string;
};

const VALID: Values = {
  season: 'Summer',
  year: '2026',
  place: 'Slávia',
  court: '3',
  day: 'Monday',
  start: '18:00',
  end: '19:30',
  seasonStart: '2026-05-01',
  seasonEnd: '2026-09-30',
  total: '',
  perPerson: '',
};

const ALL_FIELDS: FieldKey[] = [
  'season',
  'year',
  'place',
  'court',
  'weekday',
  'startTime',
  'endTime',
  'seasonStart',
  'seasonEnd',
  'totalCharge',
  'chargePerPerson',
];

async function openForm() {
  await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
  await fireEvent.press(await screen.findByRole('button', { name: 'Add Team', hidden: true }));
  await screen.findByLabelText('Place', { hidden: true });
}

/**
 * Chooses a value in a date/time field: opens its picker (the field is a button) and confirms the fake picker.
 * Only one picker may be shown at a time (otherwise "Confirm picker" is ambiguous and the test fails).
 */
async function pick(field: RegExp, date: Date) {
  pickerControl.next = date;
  await fireEvent.press(screen.getByRole('button', { name: field, hidden: true }));
  const confirm = screen.queryByRole('button', { name: 'Confirm picker', hidden: true });
  if (confirm) await fireEvent.press(confirm);
}

const timeOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 0, 15, h, m);
};
const dateOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0);
};

/** Fills the open form. `null` leaves the field empty (the year is cleared). */
async function fillForm(overrides: Partial<Values> = {}) {
  const v = { ...VALID, ...overrides };
  if (v.season) await fireEvent.press(screen.getByRole('radio', { name: v.season, hidden: true }));
  await fireEvent.changeText(screen.getByLabelText('Year', { hidden: true }), v.year ?? '');
  if (v.place !== null) await fireEvent.changeText(screen.getByLabelText('Place', { hidden: true }), v.place);
  if (v.court !== null) await fireEvent.changeText(screen.getByLabelText('Court', { hidden: true }), v.court);
  if (v.day) await fireEvent.press(screen.getByRole('radio', { name: v.day, hidden: true }));
  if (v.start) await pick(/^Start time/, timeOf(v.start));
  if (v.end) await pick(/^End time/, timeOf(v.end));
  if (v.seasonStart) await pick(/^Season start date/, dateOf(v.seasonStart));
  if (v.seasonEnd) await pick(/^Season end date/, dateOf(v.seasonEnd));
  if (v.total) await fireEvent.changeText(screen.getByLabelText(/^Total court charge/, { hidden: true }), v.total);
  if (v.perPerson) {
    await fireEvent.changeText(screen.getByLabelText(/^Charge per person/, { hidden: true }), v.perPerson);
  }
}

async function tapSave() {
  await fireEvent.press(screen.getByRole('button', { name: 'Save', hidden: true }));
}

function shownErrors(): FieldKey[] {
  return ALL_FIELDS.filter((key) => screen.queryByTestId(`error-${key}`, { hidden: true }) !== null);
}

function expectErrorsOnly(expected: FieldKey[]) {
  expect(shownErrors().sort()).toEqual([...expected].sort());
  for (const key of expected) {
    expect(screen.getByTestId(`error-${key}`, { hidden: true })).toHaveTextContent(/\S/);
  }
}

function createTeamCalls() {
  return backend.rpc.mock.calls.filter(([name]) => name === 'create_team');
}

describe('REQ-33: Create a team and show it in the My Teams list (form side)', () => {
  it('AC-2: tapping "Add Team" opens a form with season, year, place, court, day, times, season dates and both charges', async () => {
    await openForm();
    expect(screen.getByRole('radio', { name: 'Winter', hidden: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Summer', hidden: true })).toBeTruthy();
    expect(screen.getByLabelText('Year', { hidden: true })).toBeTruthy();
    expect(screen.getByLabelText('Place', { hidden: true })).toBeTruthy();
    expect(screen.getByLabelText('Court', { hidden: true })).toBeTruthy();
    for (const name of ['Start time', 'End time', 'Season start date', 'Season end date']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${name}`), hidden: true })).toBeTruthy();
    }
    expect(screen.getByLabelText(/^Total court charge/, { hidden: true })).toBeTruthy();
    expect(screen.getByLabelText(/^Charge per person/, { hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save', hidden: true })).toBeTruthy();
  });

  it('AC-2: the day of the week can be chosen from Monday to Sunday', async () => {
    await openForm();
    for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
      expect(screen.getByRole('radio', { name: day, hidden: true })).toBeTruthy();
    }
  });

  it('AC-2: the year is preset to the current year and no error is shown before saving', async () => {
    await openForm();
    expect(screen.getByLabelText('Year', { hidden: true })).toHaveDisplayValue(String(new Date().getFullYear()));
    expect(shownErrors()).toEqual([]);
  });

  it('AC-3: saving an untouched form saves nothing and shows an error next to each empty required field', async () => {
    await openForm();
    await tapSave();
    // The year is preset, the charges are optional.
    expectErrorsOnly(['season', 'place', 'court', 'weekday', 'startTime', 'endTime', 'seasonStart', 'seasonEnd']);
    expect(createTeamCalls()).toHaveLength(0);
  });

  it('AC-3: with every required field empty (also the year) an error is shown next to all nine, none next to the charges', async () => {
    await openForm();
    await fillForm({
      season: null,
      year: null,
      place: null,
      court: null,
      day: null,
      start: null,
      end: null,
      seasonStart: null,
      seasonEnd: null,
    });
    await tapSave();
    expectErrorsOnly(['season', 'year', 'place', 'court', 'weekday', 'startTime', 'endTime', 'seasonStart', 'seasonEnd']);
    expect(createTeamCalls()).toHaveLength(0);
  });

  const MISSING: [FieldKey, Partial<Values>][] = [
    ['season', { season: null }],
    ['year', { year: null }],
    ['place', { place: null }],
    ['court', { court: null }],
    ['weekday', { day: null }],
    ['startTime', { start: null }],
    ['endTime', { end: null }],
    ['seasonStart', { seasonStart: null }],
    ['seasonEnd', { seasonEnd: null }],
  ];
  it.each(MISSING)('AC-3: only the missing required field "%s" is flagged and nothing is saved', async (field, override) => {
    await openForm();
    await fillForm(override);
    await tapSave();
    expectErrorsOnly([field]);
    expect(createTeamCalls()).toHaveLength(0);
  });

  it('AC-3: a place made of blanks only counts as empty', async () => {
    await openForm();
    await fillForm({ place: '   ' });
    await tapSave();
    expectErrorsOnly(['place']);
    expect(createTeamCalls()).toHaveLength(0);
  });

  const INVALID: [string, Partial<Values>, FieldKey][] = [
    ['place with 3 words', { place: 'Beach Club Nord' }, 'place'],
    ['place with 31 characters', { place: 'Abcdefghijklmnopqrstuvwxyzabcde' }, 'place'],
    ['court with 3 characters', { court: 'ABC' }, 'court'],
    ['year with 3 digits', { year: '202' }, 'year'],
    ['year with 5 digits', { year: '20266' }, 'year'],
    ['year that is not a number', { year: '20x6' }, 'year'],
    ['end time equal to start time', { start: '18:00', end: '18:00' }, 'endTime'],
    ['end time before start time', { start: '19:30', end: '18:00' }, 'endTime'],
    ['season end date before start date', { seasonStart: '2026-05-01', seasonEnd: '2026-04-30' }, 'seasonEnd'],
    ['negative total charge', { total: '-1' }, 'totalCharge'],
    ['total charge with 3 decimals', { total: '1.234' }, 'totalCharge'],
    ['negative charge per person', { perPerson: '-0.5' }, 'chargePerPerson'],
    ['charge per person with 3 decimals', { perPerson: '1.999' }, 'chargePerPerson'],
  ];
  it.each(INVALID)('AC-4: %s shows an error for that field only and saves nothing', async (_name, override, field) => {
    await openForm();
    await fillForm(override);
    await tapSave();
    expectErrorsOnly([field]);
    expect(createTeamCalls()).toHaveLength(0);
  });

  it('AC-4: several invalid fields at once each get their own, different message', async () => {
    await openForm();
    await fillForm({
      place: 'one two three',
      court: 'ABC',
      year: '12',
      start: '18:00',
      end: '18:00',
      seasonStart: '2026-05-01',
      seasonEnd: '2026-04-01',
      total: '-1',
      perPerson: '1.234',
    });
    await tapSave();
    expectErrorsOnly(['place', 'court', 'year', 'endTime', 'seasonEnd', 'totalCharge', 'chargePerPerson']);
    const texts = (['place', 'court', 'year', 'endTime', 'seasonEnd', 'totalCharge'] as FieldKey[]).map((key) =>
      String(screen.getByTestId(`error-${key}`, { hidden: true }).props.children),
    );
    expect(new Set(texts).size).toBe(texts.length);
    expect(createTeamCalls()).toHaveLength(0);
  });

  it('AC-4: values exactly on the limits are accepted (2 words, 2-character court, same start/end date, charges 1.50 and 0)', async () => {
    await openForm();
    await fillForm({
      place: 'Beach Club',
      court: '12',
      seasonStart: '2026-05-01',
      seasonEnd: '2026-05-01',
      total: '1.50',
      perPerson: '0',
    });
    await tapSave();
    expect(shownErrors()).toEqual([]);
    expect(createTeamCalls()).toHaveLength(1);
    const args = createTeamCalls()[0][1] as Record<string, unknown>;
    expect(args.p_place).toBe('Beach Club');
    expect(args.p_court).toBe('12');
    expect(Number(args.p_total_charge)).toBe(1.5);
    expect(Number(args.p_charge_per_person)).toBe(0);
  });

  it('AC-4: a place of exactly 30 characters (one word) is accepted', async () => {
    await openForm();
    await fillForm({ place: 'Abcdefghijklmnopqrstuvwxyzabcd' });
    await tapSave();
    expect(shownErrors()).toEqual([]);
    expect(createTeamCalls()).toHaveLength(1);
  });

  it('AC-5: a valid form with empty charges is saved once via create_team, charges empty, no owner sent by the client', async () => {
    await openForm();
    await fillForm();
    await tapSave();

    expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy(); // back on the list
    expect(createTeamCalls()).toHaveLength(1);
    const args = createTeamCalls()[0][1] as Record<string, unknown>;
    expect(args.p_season).toBe('summer');
    expect(Number(args.p_year)).toBe(2026);
    expect(args.p_place).toBe('Slávia');
    expect(args.p_court).toBe('3');
    expect(Number(args.p_weekday)).toBe(1); // Monday
    expect(String(args.p_start_time)).toMatch(/^18:00(:00)?$/);
    expect(String(args.p_end_time)).toMatch(/^19:30(:00)?$/);
    expect(args.p_season_start).toBe('2026-05-01');
    expect(args.p_season_end).toBe('2026-09-30');
    expect(args.p_total_charge).toBeNull();
    expect(args.p_charge_per_person).toBeNull();
    // The owner is decided by the server (auth.uid()); the client sends no owner, user or role value.
    // REQ-40 AC-5 (replaces REQ-33 AC-5): the call now also carries the chosen member ids (none chosen here).
    expect(Object.keys(args).filter((key) => /owner|user|role|active/i.test(key))).toEqual([]);
    expect(args.p_member_ids).toEqual([]);
    expect(JSON.stringify(args)).not.toContain(ME);
    // The fake server stored an active team with me as owner and first player.
    expect(backend.state.teams).toHaveLength(1);
    expect(backend.state.teams[0]).toMatchObject({ owner_id: ME, member_ids: [ME], active: true });
  });

  it('AC-5: Winter and another day are sent as chosen (winter, Sunday = 7)', async () => {
    await openForm();
    await fillForm({ season: 'Winter', day: 'Sunday' });
    await tapSave();
    await screen.findByText('Slávia/3', { hidden: true });
    const args = createTeamCalls()[0][1] as Record<string, unknown>;
    expect(args.p_season).toBe('winter');
    expect(Number(args.p_weekday)).toBe(7);
  });

  it('AC-5: entered charges are sent as amounts', async () => {
    await openForm();
    await fillForm({ total: '60', perPerson: '7.5' });
    await tapSave();
    await screen.findByText('Slávia/3', { hidden: true });
    const args = createTeamCalls()[0][1] as Record<string, unknown>;
    expect(Number(args.p_total_charge)).toBe(60);
    expect(Number(args.p_charge_per_person)).toBe(7.5);
  });

  it('AC-6: after a successful save the list shows the new team without a manual reload', async () => {
    await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
    expect(await screen.findByTestId('teams-empty', { hidden: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add Team', hidden: true }));
    await screen.findByLabelText('Place', { hidden: true });
    await fillForm();
    await tapSave();

    expect(await screen.findByText('S/26', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(screen.getByText('Mon', { hidden: true })).toBeTruthy();
    expect(screen.getByText('18:00 - 19:30', { hidden: true })).toBeTruthy();
    expect(screen.getByText(/\b1 player/i, { hidden: true })).toBeTruthy();
    expect(screen.queryByTestId('teams-empty', { hidden: true })).toBeNull();
    expect(screen.queryByLabelText('Place', { hidden: true })).toBeNull(); // the form is closed
  });

  it.each<['no network' | 'server error', 'reject' | 'error']>([
    ['no network', 'reject'],
    ['server error', 'error'],
  ])('AC-8: when saving fails (%s) I stay on the form, entries are kept, a friendly message shows and no team appears', async (_name, failure) => {
    await openForm();
    await fillForm({ place: 'Beach Club', court: '12', total: '60', perPerson: '7.5' });
    backend.state.saveFails = failure;
    await tapSave();

    const message = await screen.findByTestId('save-error', { hidden: true });
    expect(message).toHaveTextContent(/\S/);
    expect(String(message.props.children)).not.toMatch(/internal|secret|boom|XX000|Network request failed/i);

    // Still on the form with everything kept.
    expect(screen.getByLabelText('Place', { hidden: true })).toHaveDisplayValue('Beach Club');
    expect(screen.getByLabelText('Court', { hidden: true })).toHaveDisplayValue('12');
    expect(screen.getByLabelText('Year', { hidden: true })).toHaveDisplayValue('2026');
    expect(screen.getByLabelText(/^Total court charge/, { hidden: true })).toHaveDisplayValue('60');
    expect(screen.getByLabelText(/^Charge per person/, { hidden: true })).toHaveDisplayValue('7.5');
    expect(screen.getByRole('button', { name: 'Save', hidden: true })).toBeTruthy();
    // No team was stored or listed.
    expect(backend.state.teams).toHaveLength(0);
    expect(screen.queryByText('Beach Club/12', { hidden: true })).toBeNull();
  });

  it('AC-8: after a failed save the member can try again and the team is then saved', async () => {
    await openForm();
    await fillForm();
    backend.state.saveFails = 'reject';
    await tapSave();
    await screen.findByTestId('save-error', { hidden: true });

    backend.state.saveFails = false;
    await tapSave();
    expect(await screen.findByText('Slávia/3', { hidden: true })).toBeTruthy();
    expect(backend.state.teams).toHaveLength(1);
  });
});
