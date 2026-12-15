import { offerTextsByLanguage } from '../../../src/constants/offerTexts';
import { playTextsByLanguage } from '../../../src/constants/playTexts';
import { formatPlayDate } from '../../../src/lib/teamFormat';

// Pure logic of REQ-111: the English/Slovak texts of the Play calendar, the replacement offer form and
// My replacements. The Slovak wording is the approved table of the requirement.

/** Every string of a texts object, by path. Functions are called with fixed arguments. */
function flatten(value: unknown, path = ''): Record<string, string> {
  if (typeof value === 'string') return { [path]: value };
  if (typeof value === 'function') {
    return { [path]: String((value as (...a: unknown[]) => unknown)('X', 'Y', 'Z', 'W')) };
  }
  if (Array.isArray(value)) {
    return value.reduce<Record<string, string>>((all, item, i) => ({ ...all, ...flatten(item, `${path}[${i}]`) }), {});
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).reduce<Record<string, string>>(
      (all, [key, child]) => ({ ...all, ...flatten(child, path ? `${path}.${key}` : key) }),
      {},
    );
  }
  return {};
}

const play = () => playTextsByLanguage;
const offer = () => offerTextsByLanguage;

describe('REQ-111: Show Play calendar and replacements in English or Slovak (logic)', () => {
  describe('AC-8: English texts are exactly the texts of before this change', () => {
    it.each([
      ['title', 'Play calendar'],
      ['previousMonth', 'Previous month'],
      ['nextMonth', 'Next month'],
      ['today', 'today'],
      ['empty', 'No plays this month.'],
      ['loading', 'Loading plays'],
      ['loadError', 'Could not load the plays. Please check your connection and try again.'],
      ['tryAgain', 'Try again'],
      ['playersTitle', 'Players'],
      ['playersLoading', 'Loading players'],
      ['playersError', 'Could not load the players. Please try again.'],
      ['noPlayers', 'No players to show.'],
      ['replacementMarker', '(R)'],
      ['replacementLabel', 'replacement'],
      ['replacementsError', 'Could not load the replacements. Please try again.'],
      ['owner', 'owner'],
      ['external', 'external'],
      ['close', 'Close'],
    ])('AC-8: English play text "%s" is "%s"', (key, value) => {
      expect((play().en as unknown as Record<string, unknown>)[key]).toBe(value);
    });

    it('AC-8: English month and day names are unchanged', () => {
      expect([...play().en.months]).toEqual([
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December',
      ]);
      expect([...play().en.weekdays]).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    });

    it.each([
      ['callButton', 'Call for replacement'],
      ['formTitle', 'Replacement offer'],
      ['playersHeading', 'Who needs a replacement?'],
      ['chargeHeading', 'Charge per player (EUR, optional)'],
      ['chargeLabel', 'Charge per player in euro, optional'],
      ['recipientsHeading', 'Who should be contacted? (optional)'],
      ['recipientsHint', 'If nobody is selected, every player gets the offer.'],
      ['noCandidates', 'No other registered users yet.'],
      ['you', 'you'],
      ['selected', 'Selected'],
      ['alreadyInOffer', 'Already in an offer'],
      ['save', 'Save offer'],
      ['saving', 'Saving'],
      ['cancel', 'Cancel'],
      ['loading', 'Loading the offer form'],
      ['loadError', 'Could not load the form. Please check your connection and try again.'],
      ['tryAgain', 'Try again'],
      ['selectPlayer', 'Select at least one player.'],
      ['badCharge', 'Enter a charge from 0 to 100 euro with up to 2 decimals.'],
      ['saveError', 'Could not save the offer. Please try again.'],
      [
        'duplicate',
        'One of the players is already in an offer for this play. Please close the form and open it again.',
      ],
      ['saved', 'Offer saved.'],
      ['myReplacements', 'My replacements'],
      ['offersLoading', 'Loading replacement offers'],
      ['offersEmpty', 'No replacement offers for you right now.'],
      ['offersLoadError', 'Could not load the replacement offers. Please check your connection and try again.'],
      ['noCharge', 'No charge'],
      ['needsReplacement', 'Needs replacement'],
      ['owner', 'Owner'],
      ['youHavePlace', 'You have a place'],
      ['apply', 'Apply'],
      ['takeBack', 'Take back my application'],
      ['confirmTitle', 'Apply for this offer?'],
      ['applyFailed', 'Could not apply. Please try again.'],
      ['withdrawFailed', 'Could not take back your application. Please try again.'],
      ['offerFull', 'This offer is already full.'],
    ])('AC-8: English offer text "%s" is "%s"', (key, value) => {
      expect((offer().en as unknown as Record<string, unknown>)[key]).toBe(value);
    });

    it('AC-8: English texts with numbers and names are filled in as before', () => {
      expect(offer().en.placesTaken(1, 3)).toBe('1 of 3 places taken');
      expect(offer().en.confirmCharge('12.50 EUR')).toBe('Charge: 12.50 EUR');
      expect(play().en.entryLabel('Alpha', '3', '18:00', '19:30')).toBe('Play at Alpha court 3, 18:00 to 19:30');
    });

    it('AC-8: the English play date keeps its form when no language is given', () => {
      expect(formatPlayDate('2026-06-22')).toBe('Mon 22.06.2026');
      expect(formatPlayDate('2026-06-22', 'en')).toBe('Mon 22.06.2026');
    });
  });

  describe('AC-1..7: the Slovak texts are the approved wording', () => {
    it.each([
      ['previousMonth', 'Predošlý mesiac'],
      ['nextMonth', 'Nasledujúci mesiac'],
      ['today', 'dnes'],
      ['empty', 'Tento mesiac nie sú žiadne hry.'],
      ['loading', 'Načítavajú sa hry'],
      ['loadError', 'Hry sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.'],
      ['playersTitle', 'Hráči'],
      ['playersError', 'Hráčov sa nepodarilo načítať. Skús to znova.'],
      ['noPlayers', 'Nie sú žiadni hráči.'],
      ['replacementMarker', '(N)'],
      ['replacementLabel', 'náhrada'],
      ['replacementsError', 'Náhrady sa nepodarilo načítať. Skús to znova.'],
      ['close', 'Zavrieť'],
      ['tryAgain', 'Skúsiť znova'],
    ])('AC-1..3: the Slovak play text "%s" is "%s"', (key, value) => {
      expect((play().sk as unknown as Record<string, unknown>)[key]).toBe(value);
    });

    it('AC-1: Slovak month and weekday names', () => {
      expect([...play().sk.months]).toEqual([
        'január',
        'február',
        'marec',
        'apríl',
        'máj',
        'jún',
        'júl',
        'august',
        'september',
        'október',
        'november',
        'december',
      ]);
      expect([...play().sk.weekdays]).toEqual(['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne']);
    });

    it.each([
      ['callButton', 'Hľadať náhradu'],
      ['formTitle', 'Ponuka náhrady'],
      ['playersHeading', 'Kto potrebuje náhradu?'],
      ['chargeHeading', 'Cena na hráča (EUR, nepovinné)'],
      ['chargeLabel', 'Cena na hráča v eurách, nepovinné'],
      ['recipientsHeading', 'Koho osloviť? (nepovinné)'],
      ['recipientsHint', 'Ak nikoho nevyberieš, ponuku dostane každý hráč.'],
      ['noCandidates', 'Zatiaľ nie sú iní registrovaní používatelia.'],
      ['you', 'ty'],
      ['selected', 'Vybraný'],
      ['alreadyInOffer', 'Už v ponuke'],
      ['save', 'Uložiť ponuku'],
      ['saving', 'Ukladá sa'],
      ['cancel', 'Zrušiť'],
      ['loading', 'Načítava sa formulár ponuky'],
      ['loadError', 'Formulár sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.'],
      ['tryAgain', 'Skúsiť znova'],
      ['selectPlayer', 'Vyber aspoň jedného hráča.'],
      ['badCharge', 'Zadaj cenu od 0 do 100 eur s najviac 2 desatinnými miestami.'],
      ['saveError', 'Ponuku sa nepodarilo uložiť. Skús to znova.'],
      [
        'duplicate',
        'Jeden z hráčov je už v ponuke na túto hru. Zavri formulár a otvor ho znova.',
      ],
      ['saved', 'Ponuka je uložená.'],
      ['offersLoading', 'Načítavajú sa ponuky náhrad'],
      ['offersEmpty', 'Momentálne pre teba nie sú žiadne ponuky náhrad.'],
      ['offersLoadError', 'Ponuky náhrad sa nepodarilo načítať. Skontroluj pripojenie a skús to znova.'],
      ['noCharge', 'Bez poplatku'],
      ['needsReplacement', 'Potrebuje náhradu'],
      ['youHavePlace', 'Máš miesto'],
      ['apply', 'Prihlásiť sa'],
      ['takeBack', 'Vziať prihlášku späť'],
      ['confirmTitle', 'Prihlásiť sa na túto ponuku?'],
      ['applyFailed', 'Prihlásenie sa nepodarilo. Skús to znova.'],
      ['withdrawFailed', 'Prihlášku sa nepodarilo vziať späť. Skús to znova.'],
      ['offerFull', 'Táto ponuka je už plná.'],
    ])('AC-4..7: the Slovak offer text "%s" is "%s"', (key, value) => {
      expect((offer().sk as unknown as Record<string, unknown>)[key]).toBe(value);
    });

    it('AC-6: Slovak texts with numbers and names are filled in', () => {
      expect(offer().sk.placesTaken(1, 3)).toBe('Obsadené miesta: 1 z 3');
      expect(offer().sk.placesTaken(0, 2)).toBe('Obsadené miesta: 0 z 2');
      expect(offer().sk.confirmCharge('12.50 EUR')).toBe('Cena: 12.50 EUR');
      expect(offer().sk.confirmCharge('Bez poplatku')).toBe('Cena: Bez poplatku');
    });

    it('AC-1: the Slovak calendar entry label follows the suggested wording and keeps the typed values', () => {
      expect(play().sk.entryLabel('Alpha', '3', '18:00', '19:30')).toBe('Hra: Alpha, kurt 3, 18:00 až 19:30');
    });

    it('AC-3: the Slovak player tags follow the suggested wording', () => {
      expect(play().sk.owner).toBe('majiteľ');
      expect(play().sk.external).toBe('externý');
      expect(offer().sk.owner).toBe('Majiteľ');
    });

    it('AC-6: the Slovak play date shows the Slovak short day name and keeps the shape and the numbers', () => {
      expect(formatPlayDate('2026-06-22', 'sk')).toBe('Po 22.06.2026');
      expect(formatPlayDate('2026-06-28', 'sk')).toBe('Ne 28.06.2026');
    });
  });

  describe('AC-1..8: both languages have the same texts', () => {
    it('AC-1..7: the play texts have the same keys in English and Slovak, and no Slovak text is empty', () => {
      const en = flatten(play().en);
      const sk = flatten(play().sk);
      expect(Object.keys(sk).sort()).toEqual(Object.keys(en).sort());
      for (const [key, value] of Object.entries(sk)) expect([key, value.trim() === '']).toEqual([key, false]);
      expect(play().sk.months).toHaveLength(12);
      expect(play().sk.weekdays).toHaveLength(7);
    });

    it('AC-4..7: the offer texts have the same keys in English and Slovak, and no Slovak text is empty', () => {
      const en = flatten(offer().en);
      const sk = flatten(offer().sk);
      expect(Object.keys(sk).sort()).toEqual(Object.keys(en).sort());
      for (const [key, value] of Object.entries(sk)) expect([key, value.trim() === '']).toEqual([key, false]);
    });

    it('AC-8: typed values are only inserted into the labels, never changed', () => {
      expect(play().sk.entryLabel('Winter Hall', 'A-1', '08:00', '09:30')).toContain('Winter Hall');
      expect(play().sk.entryLabel('Winter Hall', 'A-1', '08:00', '09:30')).toContain('A-1');
      expect(play().en.entryLabel('Zima', 'B', '08:00', '09:30')).toContain('Zima');
    });
  });
});
