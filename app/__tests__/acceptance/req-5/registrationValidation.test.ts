import { validateRegistration } from '../../../src/lib/registrationValidation';

type Input = Parameters<typeof validateRegistration>[0];

const VALID: Input = {
  username: 'anna_b',
  email: 'anna@example.com',
  phone: '+421 900-123-456',
  password: 'Sandy#Beach1',
  repeatPassword: 'Sandy#Beach1',
  consent: true,
};

const v = (patch: Partial<Input>) => validateRegistration({ ...VALID, ...patch });

describe('REQ-5: registration validation (pure logic)', () => {
  it('AC-1: valid input produces no messages', () => {
    expect(v({})).toEqual({});
  });

  it('AC-2: a password shorter than 8 characters names the length rule', () => {
    const r = v({ password: 'Ab1#xyz', repeatPassword: 'Ab1#xyz' });
    expect(r.password).toMatch(/8/);
  });

  it('AC-2: a password without a capital letter names the capital rule', () => {
    const r = v({ password: 'sandy#beach1', repeatPassword: 'sandy#beach1' });
    expect(r.password).toMatch(/capital/i);
  });

  it('AC-2: a password without a small letter names the small letter rule', () => {
    const r = v({ password: 'SANDY#BEACH1', repeatPassword: 'SANDY#BEACH1' });
    expect(r.password).toMatch(/small/i);
  });

  it('AC-2: a password without a number names the number rule', () => {
    const r = v({ password: 'Sandy#Beach', repeatPassword: 'Sandy#Beach' });
    expect(r.password).toMatch(/number/i);
  });

  it('AC-2: a password without a special character names the special character rule', () => {
    const r = v({ password: 'SandyBeach1', repeatPassword: 'SandyBeach1' });
    expect(r.password).toMatch(/special/i);
  });

  it('AC-2: a password of exactly 8 characters meeting all rules is accepted', () => {
    expect(v({ password: 'Abcdef1#', repeatPassword: 'Abcdef1#' }).password).toBeUndefined();
  });

  it('AC-3: different passwords give a "passwords do not match" message on the repeat field', () => {
    const r = v({ repeatPassword: 'Sandy#Beach2' });
    expect(r.repeatPassword).toMatch(/passwords do not match/i);
  });

  it('AC-4: no consent gives a message that the data-protection text must be accepted', () => {
    const r = v({ consent: false });
    expect(r.consent).toMatch(/data-protection/i);
    expect(r.consent).toMatch(/accept/i);
  });

  it('AC-7: empty fields each get a message next to that field', () => {
    const r = validateRegistration({
      username: '',
      email: '',
      phone: '',
      password: '',
      repeatPassword: '',
      consent: true,
    });
    expect(r.username).toBeTruthy();
    expect(r.email).toBeTruthy();
    expect(r.phone).toBeTruthy();
    expect(r.password).toBeTruthy();
  });

  it.each([
    ['2 characters', 'ab', false],
    ['3 characters', 'abc', true],
    ['20 characters', 'a'.repeat(20), true],
    ['21 characters', 'a'.repeat(21), false],
  ])('AC-7: a username of %s', (_name, username, ok) => {
    const r = v({ username });
    if (ok) expect(r.username).toBeUndefined();
    else expect(r.username).toBeTruthy();
  });

  it.each([
    ['plainaddress', false],
    ['no-at.example.com', false],
    ['a@b', false],
    ['@example.com', false],
    ['anna@example.com', true],
  ])('AC-7: e-mail "%s"', (email, ok) => {
    const r = v({ email });
    if (ok) expect(r.email).toBeUndefined();
    else expect(r.email).toBeTruthy();
  });

  it.each([
    ['1234567', true],
    ['+1234567', true],
    ['123456789012345', true],
    ['+123456789012345', true],
    ['+421 900 123 456', true],
    ['0900-123-456', true],
    ['123456', false],
    ['1234567890123456', false],
    ['+1234567890123456', false],
    ['abc4567890', false],
    ['12+3456789', false],
  ])('AC-7: phone "%s"', (phone, ok) => {
    const r = v({ phone });
    if (ok) expect(r.phone).toBeUndefined();
    else expect(r.phone).toBeTruthy();
  });
});
