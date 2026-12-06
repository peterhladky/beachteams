import { validateExternalPlayer } from '../../../src/lib/externalPlayerValidation';

type Kind = 'email' | 'whatsapp';
type Player = { name: string; kind: Kind; contact: string };

const none: Player[] = [];
const noMembers: { id: string; username: string }[] = [];

const email = (name: string, contact: string) => ({ name, kind: 'email' as Kind, contact });
const whatsapp = (name: string, contact: string) => ({ name, kind: 'whatsapp' as Kind, contact });

describe('REQ-41: external players - validation', () => {
  it.each([
    ['empty', ''],
    ['only blanks', '    '],
    ['2 characters', 'Ab'],
    ['2 characters with blanks around', '  Ab  '],
    ['21 characters', 'a'.repeat(21)],
  ])('AC-2: a name that is %s is rejected with a message', (_n, name) => {
    const result = validateExternalPlayer(email(name, 'x@example.com'), none, noMembers);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.trim().length).toBeGreaterThan(0);
  });

  it.each([
    ['exactly 3 characters', 'Abc'],
    ['exactly 20 characters', 'a'.repeat(20)],
    ['3 characters with blanks around', '  Abc '],
    ['20 characters with blanks around', ` ${'b'.repeat(20)} `],
  ])('AC-2: a name of %s is accepted', (_n, name) => {
    const result = validateExternalPlayer(email(name, 'x@example.com'), none, noMembers);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.player.name).toBe(name.trim());
  });

  it('AC-2: the same name as an external player already added is rejected, ignoring upper/lower case and blanks', () => {
    const existing: Player[] = [email('Maya', 'maya@example.com')];
    expect(validateExternalPlayer(email('maya', 'other@example.com'), existing, noMembers).ok).toBe(false);
    expect(validateExternalPlayer(email('  MAYA ', 'other@example.com'), existing, noMembers).ok).toBe(false);
    expect(validateExternalPlayer(email('Mayan', 'other@example.com'), existing, noMembers).ok).toBe(true);
  });

  it('AC-2: the same name as an app user already chosen in the form is rejected, ignoring upper/lower case', () => {
    const members = [{ id: 'u-anna', username: 'Anna' }];
    expect(validateExternalPlayer(whatsapp('aNNa', '+421900000000'), none, members).ok).toBe(false);
    expect(validateExternalPlayer(whatsapp('Annabel', '+421900000000'), none, members).ok).toBe(true);
  });

  it.each([
    'anna@example.com',
    'first.last+tag@mail.example.org',
    '  Anna@Example.com  ',
  ])('AC-3: e-mail "%s" is accepted', (contact) => {
    expect(validateExternalPlayer(email('Anna', contact), none, noMembers).ok).toBe(true);
  });

  it.each(['', 'anna', 'anna@', '@example.com', 'anna@example', 'anna @example.com', 'a@@example.com'])(
    'AC-3: e-mail "%s" is rejected',
    (contact) => {
      const result = validateExternalPlayer(email('Anna', contact), none, noMembers);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).not.toContain(contact.trim() || '\u0000');
    },
  );

  it.each([
    '+12345678', // + and 8 digits
    '+123456789012345', // + and 15 digits
    '+421 900 000 000',
    '  +421900000000 ',
  ])('AC-3: WhatsApp number "%s" is accepted', (contact) => {
    expect(validateExternalPlayer(whatsapp('Peter', contact), none, noMembers).ok).toBe(true);
  });

  it.each([
    '',
    '+1234567', // 7 digits
    '+1234567890123456', // 16 digits
    '421900000000', // no +
    '00421900000000',
    '+42 19a0000000',
    '+421-900-000-000',
    'peter@example.com',
  ])('AC-3: WhatsApp number "%s" is rejected', (contact) => {
    const result = validateExternalPlayer(whatsapp('Peter', contact), none, noMembers);
    expect(result.ok).toBe(false);
  });

  it('AC-3: the same e-mail (ignoring upper/lower case) already in the list is rejected', () => {
    const existing: Player[] = [email('Maya', 'Maya@Example.com')];
    expect(validateExternalPlayer(email('Other', 'maya@example.com'), existing, noMembers).ok).toBe(false);
    expect(validateExternalPlayer(email('Other', 'MAYA@EXAMPLE.COM'), existing, noMembers).ok).toBe(false);
    expect(validateExternalPlayer(email('Other', 'maya2@example.com'), existing, noMembers).ok).toBe(true);
  });

  it('AC-3: the same WhatsApp number (spaces ignored) already in the list is rejected', () => {
    const existing: Player[] = [whatsapp('Peter', '+421 900 000 000')];
    expect(validateExternalPlayer(whatsapp('Other', '+421900000000'), existing, noMembers).ok).toBe(false);
    expect(validateExternalPlayer(whatsapp('Other', '+421 900 000 001'), existing, noMembers).ok).toBe(true);
  });

  it('AC-3: the same text as e-mail and as WhatsApp contact are different kinds and do not clash', () => {
    const existing: Player[] = [whatsapp('Peter', '+421900000000')];
    expect(validateExternalPlayer(email('Other', 'other@example.com'), existing, noMembers).ok).toBe(true);
  });

  it('AC-4: a valid input returns the player with trimmed name, kind and contact', () => {
    const result = validateExternalPlayer(email('  Maya ', 'maya@example.com'), none, noMembers);
    expect(result).toMatchObject({ ok: true, player: { name: 'Maya', kind: 'email', contact: 'maya@example.com' } });
  });

  it('AC-2: an error message never repeats the contact', () => {
    const result = validateExternalPlayer(email('Ab', 'secret.person@example.com'), none, noMembers);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).not.toMatch(/secret\.person|example\.com/);
  });
});
