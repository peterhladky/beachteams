import { teamTextsByLanguage } from '../../../src/constants/teamTexts';
import { validateExternalPlayer } from '../../../src/lib/externalPlayerValidation';
import { formatPlayDate, formatWeekday } from '../../../src/lib/teamFormat';
import {
  validateSchedule,
  validateTeam,
  validateTeamEdit,
  type TeamFormValues,
} from '../../../src/lib/teamValidation';

// Pure logic of REQ-110: the Slovak/English texts of the Teams screens, the validation messages and the day names.

const EMPTY: TeamFormValues = {
  season: null,
  year: '',
  place: '',
  court: '',
  weekday: null,
  startTime: null,
  endTime: null,
  seasonStart: null,
  seasonEnd: null,
  totalCharge: '',
  chargePerPerson: '',
};

const VALID: TeamFormValues = {
  season: 'summer',
  year: '2026',
  place: 'Slávia',
  court: '3',
  weekday: 1,
  startTime: '18:00',
  endTime: '19:30',
  seasonStart: '2026-05-01',
  seasonEnd: '2026-09-30',
  totalCharge: '',
  chargePerPerson: '',
};

const CHARGE_SK = 'Zadaj sumu 0 alebo viac s najviac 2 desatinnými miestami.';

/** Every string of a texts object, by path. Functions are called with "X". */
function flatten(value: unknown, path = ''): Record<string, string> {
  if (typeof value === 'string') return { [path]: value };
  if (typeof value === 'function') return { [path]: String((value as (x: string) => unknown)('X')) };
  if (value && typeof value === 'object') {
    return Object.entries(value).reduce<Record<string, string>>(
      (all, [key, child]) => ({ ...all, ...flatten(child, path ? `${path}.${key}` : key) }),
      {},
    );
  }
  return {};
}

// Read inside the tests, so that a missing export fails the tests and not the whole suite.
const skTexts = new Proxy({} as Record<string, string>, {
  get: (_t, key) => flatten(teamTextsByLanguage.sk)[String(key)],
  ownKeys: () => Object.keys(flatten(teamTextsByLanguage.sk)),
  getOwnPropertyDescriptor: (_t, key) => ({
    enumerable: true,
    configurable: true,
    value: flatten(teamTextsByLanguage.sk)[String(key)],
  }),
});
const enTexts = new Proxy({} as Record<string, string>, {
  get: (_t, key) => flatten(teamTextsByLanguage.en)[String(key)],
  ownKeys: () => Object.keys(flatten(teamTextsByLanguage.en)),
  getOwnPropertyDescriptor: (_t, key) => ({
    enumerable: true,
    configurable: true,
    value: flatten(teamTextsByLanguage.en)[String(key)],
  }),
});

describe('REQ-110: Show Teams screens in English or Slovak per saved language (logic)', () => {
  describe('texts', () => {
    it('AC-8: the English texts are exactly the texts of before this change', () => {
      expect(enTexts['addTeam']).toBe('Add Team');
      expect(enTexts['manageTeams']).toBe('Manage Teams');
      expect(enTexts['editTitle']).toBe('Edit team');
      expect(enTexts['empty']).toBe('The list is empty.');
      expect(enTexts['loadError']).toBe('We could not load your teams. Check your connection and try again.');
      expect(enTexts['loading']).toBe('Loading your teams');
      expect(enTexts['inactive']).toBe('Inactive');
      expect(enTexts['activeLabel']).toBe('Active');
      expect(enTexts['showInactive']).toBe('Show inactive teams');
      expect(enTexts['roster.confirmTitle']).toBe('Remove X from this team?');
      expect(enTexts['notSet']).toBe('not set');
      expect(enTexts['labels.totalCharge']).toBe('Total court charge (EUR, optional)');
      expect(enTexts['errors.endBeforeStart']).toBe('The end time must be after the start time.');
    });

    it('AC-1..5: the Slovak texts have the same texts as English, none of them empty', () => {
      expect(Object.keys(skTexts).sort()).toEqual(Object.keys(enTexts).sort());
      for (const [path, text] of Object.entries(skTexts)) {
        expect([path, text.trim().length > 0]).toEqual([path, true]);
      }
    });

    it.each([
      ['addTeam', 'Pridať tím'],
      ['formTitle', 'Pridať tím'],
      ['manageTeams', 'Spravovať tímy'],
      ['editTitle', 'Upraviť tím'],
      ['editEntry', 'Upraviť tím'],
      ['empty', 'Zoznam je prázdny.'],
      ['loadError', 'Tvoje tímy sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.'],
      ['manageLoadError', 'Tvoje tímy sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.'],
      ['loading', 'Načítavajú sa tvoje tímy'],
      ['saveError', 'Tím sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.'],
      ['inactive', 'Neaktívny'],
      ['activeLabel', 'Aktívny'],
      ['showInactive', 'Zobraziť neaktívne tímy'],
      ['manageEmpty', 'Zatiaľ nevlastníš žiadny tím.'],
      ['manageSaveError', 'Zmenu sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.'],
      ['editLoadError', 'Tento tím sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.'],
      ['editLoading', 'Načítava sa tím'],
      ['editSaveError', 'Zmeny sa nepodarilo uložiť. Skontroluj pripojenie a skús to znova.'],
      ['roster.heading', 'Súčasní členovia'],
      ['roster.loading', 'Načítavajú sa členovia'],
      ['roster.loadError', 'Členov sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.'],
      ['roster.confirmTitle', 'Odstrániť X z tohto tímu?'],
      ['roster.remove', 'Odstrániť'],
      ['roster.marked', 'Odstráni sa po stlačení Uložiť'],
      ['deactivateTitle', 'Deaktivovať tento tím?'],
      ['deactivate', 'Deaktivovať'],
      ['done', 'Hotovo'],
      ['notSet', 'nezadané'],
      ['members.label', 'Členovia'],
      ['members.placeholder', 'Hľadať podľa používateľského mena'],
      ['members.none', 'Nenašli sa žiadni členovia'],
      ['members.searching', 'Hľadá sa...'],
      ['members.searchError', 'Teraz sa nedá hľadať. Tím môžeš aj tak uložiť.'],
      ['members.chosen', 'Vybraní členovia'],
      ['members.remove', 'Odstrániť'],
      ['external.title', 'Externí hráči'],
      ['external.note', 'Pridávaj len ľudí, ktorí s tým súhlasia.'],
      ['external.nameLabel', 'Meno hráča'],
      ['external.contactLabel', 'Kontakt'],
      ['external.whatsapp', 'WhatsApp'],
      ['external.add', 'Pridať'],
      ['external.remove', 'Odstrániť'],
      ['external.marker', 'externý'],
      ['external.errors.nameLength', 'Zadaj 3 až 20 znakov.'],
      ['external.errors.nameTaken', 'Toto meno už v zozname je.'],
      ['external.errors.email', 'Toto nevyzerá ako e-mailová adresa.'],
      ['external.errors.whatsapp', 'Použi medzinárodné číslo, napr. +421 900 000 000.'],
      ['external.errors.contactTaken', 'Tento kontakt už v zozname je.'],
      ['players.loadError', 'Hráčov sa nepodarilo načítať. Skús to znova.'],
      ['players.owner', 'vlastník'],
      ['players.loading', 'Načítavajú sa hráči'],
      ['labels.season', 'Sezóna'],
      ['labels.year', 'Rok'],
      ['labels.place', 'Miesto'],
      ['labels.court', 'Kurt'],
      ['labels.weekday', 'Deň v týždni'],
      ['labels.startTime', 'Začiatok'],
      ['labels.endTime', 'Koniec'],
      ['labels.seasonStart', 'Začiatok sezóny'],
      ['labels.seasonEnd', 'Koniec sezóny'],
      ['labels.totalCharge', 'Celková cena kurtu (EUR, nepovinné)'],
      ['labels.chargePerPerson', 'Cena na osobu (EUR, nepovinné)'],
      ['errors.season', 'Vyber zimu alebo leto.'],
      ['errors.yearRequired', 'Zadaj rok.'],
      ['errors.yearInvalid', 'Rok musí mať 4 číslice.'],
      ['errors.placeRequired', 'Zadaj miesto.'],
      ['errors.placeInvalid', 'Miesto môže mať najviac 2 slová a 30 znakov.'],
      ['errors.courtRequired', 'Zadaj kurt.'],
      ['errors.courtInvalid', 'Kurt môže mať najviac 2 znaky.'],
      ['errors.weekday', 'Vyber deň v týždni.'],
      ['errors.startTime', 'Vyber čas začiatku.'],
      ['errors.endTime', 'Vyber čas konca.'],
      ['errors.endBeforeStart', 'Koniec musí byť po začiatku.'],
      ['errors.seasonStart', 'Vyber začiatok sezóny.'],
      ['errors.seasonEnd', 'Vyber koniec sezóny.'],
      ['errors.seasonEndBeforeStart', 'Koniec sezóny nemôže byť pred jej začiatkom.'],
      ['errors.chargeInvalid', CHARGE_SK],
    ])('AC-1..5: the Slovak text "%s" is the approved wording', (path, expected) => {
      expect(skTexts[path]).toBe(expected);
    });
  });

  describe('AC-3: validation messages in Slovak, English by default', () => {
    it('AC-3: an empty form gives every message in Slovak', () => {
      expect(validateTeam(EMPTY, 'sk')).toEqual({
        season: 'Vyber zimu alebo leto.',
        year: 'Zadaj rok.',
        place: 'Zadaj miesto.',
        court: 'Zadaj kurt.',
        weekday: 'Vyber deň v týždni.',
        startTime: 'Vyber čas začiatku.',
        endTime: 'Vyber čas konca.',
        seasonStart: 'Vyber začiatok sezóny.',
        seasonEnd: 'Vyber koniec sezóny.',
      });
    });

    it.each([
      ['year with 2 digits', { year: '12' }, 'year', 'Rok musí mať 4 číslice.'],
      ['place with 3 words', { place: 'Aaa Bbb Ccc' }, 'place', 'Miesto môže mať najviac 2 slová a 30 znakov.'],
      ['place with 31 characters', { place: 'A'.repeat(31) }, 'place', 'Miesto môže mať najviac 2 slová a 30 znakov.'],
      ['court with 3 characters', { court: 'ABC' }, 'court', 'Kurt môže mať najviac 2 znaky.'],
      ['total charge that is not a number', { totalCharge: 'abc' }, 'totalCharge', CHARGE_SK],
      ['charge per person with 3 decimals', { chargePerPerson: '1.234' }, 'chargePerPerson', CHARGE_SK],
      ['end time not after start', { startTime: '19:00', endTime: '18:00' }, 'endTime', 'Koniec musí byť po začiatku.'],
      [
        'season end before start',
        { seasonStart: '2026-09-30', seasonEnd: '2026-05-01' },
        'seasonEnd',
        'Koniec sezóny nemôže byť pred jej začiatkom.',
      ],
    ] as const)('AC-3: %s gives the Slovak message', (_label, change, field, expected) => {
      expect(validateTeam({ ...VALID, ...change }, 'sk')).toEqual({ [field]: expected });
    });

    it('AC-3: Add Team and Edit team schedule checks use the same Slovak texts', () => {
      const bad = { weekday: null, startTime: null, endTime: null, seasonStart: null, seasonEnd: null };
      expect(validateSchedule(bad, 'sk')).toEqual({
        weekday: 'Vyber deň v týždni.',
        startTime: 'Vyber čas začiatku.',
        endTime: 'Vyber čas konca.',
        seasonStart: 'Vyber začiatok sezóny.',
        seasonEnd: 'Vyber koniec sezóny.',
      });
      expect(validateTeamEdit({ ...VALID, totalCharge: 'x', chargePerPerson: '-1' }, 'sk')).toEqual({
        totalCharge: CHARGE_SK,
        chargePerPerson: CHARGE_SK,
      });
    });

    it('AC-8: without a language, or with "en", the messages are the English ones as before', () => {
      for (const result of [validateTeam(EMPTY), validateTeam(EMPTY, 'en')]) {
        expect(result.season).toBe('Please choose Winter or Summer.');
        expect(result.year).toBe('Please enter the year.');
        expect(result.place).toBe('Please enter the place.');
        expect(result.court).toBe('Please enter the court.');
        expect(result.weekday).toBe('Please choose a day of the week.');
        expect(result.endTime).toBe('Please choose the end time.');
      }
      expect(validateTeamEdit({ ...VALID, totalCharge: 'x' }).totalCharge).toBe(
        'Enter an amount of 0 or more with at most 2 decimals.',
      );
      expect(validateSchedule({ ...VALID, startTime: '19:00', endTime: '18:00' }).endTime).toBe(
        'The end time must be after the start time.',
      );
    });

    it('AC-8: a valid form has no message in any language', () => {
      expect(validateTeam(VALID, 'sk')).toEqual({});
      expect(validateTeam(VALID, 'en')).toEqual({});
    });
  });

  describe('AC-3: external player messages', () => {
    const none: { id: string; username: string }[] = [];
    const error = (result: ReturnType<typeof validateExternalPlayer>) => (result.ok ? null : result.error);

    it.each([
      ['a name that is too short', { name: 'ab', kind: 'email', contact: 'a@b.sk' }, 'Zadaj 3 až 20 znakov.'],
      ['a name that is too long', { name: 'x'.repeat(21), kind: 'email', contact: 'a@b.sk' }, 'Zadaj 3 až 20 znakov.'],
      ['a bad e-mail', { name: 'Ivana', kind: 'email', contact: 'not-an-email' }, 'Toto nevyzerá ako e-mailová adresa.'],
      [
        'a bad WhatsApp number',
        { name: 'Ivana', kind: 'whatsapp', contact: '0900 123 456' },
        'Použi medzinárodné číslo, napr. +421 900 000 000.',
      ],
    ] as const)('AC-3: %s gives the Slovak message', (_label, input, expected) => {
      expect(error(validateExternalPlayer({ ...input }, [], none, 'sk'))).toBe(expected);
    });

    it('AC-3: a name already in the list, and a contact already in the list, give the Slovak messages', () => {
      const existing = [{ name: 'Ivana', kind: 'email' as const, contact: 'ivana@example.com' }];
      expect(error(validateExternalPlayer({ name: 'ivana', kind: 'whatsapp', contact: '+421900123456' }, existing, none, 'sk'))).toBe(
        'Toto meno už v zozname je.',
      );
      expect(error(validateExternalPlayer({ name: 'Marta', kind: 'email', contact: 'IVANA@example.com' }, existing, none, 'sk'))).toBe(
        'Tento kontakt už v zozname je.',
      );
      expect(error(validateExternalPlayer({ name: 'Peter', kind: 'email', contact: 'p@example.com' }, [], [{ id: 'u1', username: 'Peter' }], 'sk'))).toBe(
        'Toto meno už v zozname je.',
      );
    });

    it('AC-3: the message never repeats the contact', () => {
      const result = validateExternalPlayer({ name: 'Ivana', kind: 'email', contact: 'secret-value' }, [], none, 'sk');
      expect(error(result)).not.toContain('secret-value');
    });

    it('AC-8: without a language the messages are English as before; a valid player is accepted in both', () => {
      expect(error(validateExternalPlayer({ name: 'ab', kind: 'email', contact: 'a@b.sk' }, [], none))).toBe(
        'Please enter 3 to 20 characters.',
      );
      const ok = { name: 'Ivana', kind: 'whatsapp' as const, contact: '+421 900 123 456' };
      for (const language of ['sk', 'en'] as const) {
        const result = validateExternalPlayer(ok, [], none, language);
        expect(result).toEqual({ ok: true, player: { name: 'Ivana', kind: 'whatsapp', contact: '+421900123456' } });
      }
    });
  });

  describe('AC-6: day names', () => {
    it('AC-6: the short day names in Slovak are Po Ut St Št Pi So Ne', () => {
      expect([1, 2, 3, 4, 5, 6, 7].map((n) => formatWeekday(n, 'sk'))).toEqual(['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne']);
    });

    it('AC-8: the short day names are English without a language and with "en"', () => {
      const english = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      expect([1, 2, 3, 4, 5, 6, 7].map((n) => formatWeekday(n))).toEqual(english);
      expect([1, 2, 3, 4, 5, 6, 7].map((n) => formatWeekday(n, 'en'))).toEqual(english);
    });

    it('AC-6: an unknown day number gives an empty text in Slovak too', () => {
      expect(formatWeekday(9, 'sk')).toBe('');
    });

    it('AC-8: a play date keeps its English form by default (Play calendar and replacements, #111)', () => {
      expect(formatPlayDate('2026-06-22')).toBe('Mon 22.06.2026');
      expect(formatPlayDate('2026-06-25')).toBe('Thu 25.06.2026');
    });

    it('AC-6: a play date can be shown with the Slovak short day; the date format does not change', () => {
      expect(formatPlayDate('2026-06-22', 'sk')).toBe('Po 22.06.2026');
      expect(formatPlayDate('2026-06-25', 'sk')).toBe('Št 25.06.2026');
    });
  });
});
