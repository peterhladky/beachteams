import { validateProfileEdit } from '../../../src/lib/profileValidation';
import { passwordProblem, validateUsername } from '../../../src/lib/registrationValidation';

const GOOD = 'Sandy#Beach1';

describe('REQ-106: Edit display name, language and password on My profile (validation)', () => {
  it('AC-4: validateUsername uses the registration text for names that are too short or too long (after trimming)', () => {
    const text = 'The username needs 3 to 20 characters.';
    expect(validateUsername('ab')).toBe(text);
    expect(validateUsername('  ab  ')).toBe(text);
    expect(validateUsername('a'.repeat(21))).toBe(text);
    expect(validateUsername('abc')).toBeUndefined();
    expect(validateUsername('a'.repeat(20))).toBeUndefined();
    expect(validateUsername(` ${'a'.repeat(20)} `)).toBeUndefined();
  });

  it('AC-7: passwordProblem is exported and keeps the registration texts', () => {
    expect(passwordProblem('Ab1!cde')).toBe('The password needs at least 8 characters.');
    expect(passwordProblem('sandy#beach1')).toBe('The password needs a capital letter.');
    expect(passwordProblem('SANDY#BEACH1')).toBe('The password needs a small letter.');
    expect(passwordProblem('Sandy#Beach')).toBe('The password needs a number.');
    expect(passwordProblem('SandyBeach1')).toBe('The password needs a special character.');
    expect(passwordProblem(GOOD)).toBeUndefined();
  });

  it('AC-7: validateProfileEdit accepts a valid name without any password input', () => {
    expect(validateProfileEdit({ name: 'Anna_B', password: '', repeat: '' })).toEqual({});
  });

  it('AC-7: validateProfileEdit accepts a valid name with a valid, matching password', () => {
    expect(validateProfileEdit({ name: 'Anna_B', password: GOOD, repeat: GOOD })).toEqual({});
  });

  it('AC-4: validateProfileEdit reports a name that is too short or too long on "name" only', () => {
    const text = 'The username needs 3 to 20 characters.';
    expect(validateProfileEdit({ name: 'ab', password: '', repeat: '' })).toEqual({ name: text });
    expect(validateProfileEdit({ name: 'a'.repeat(21), password: '', repeat: '' })).toEqual({ name: text });
  });

  it('AC-7: validateProfileEdit reports password problems on "password" only, with the registration texts', () => {
    const cases: [string, string, string][] = [
      ['Ab1!cde', 'Ab1!cde', 'The password needs at least 8 characters.'],
      ['sandy#beach1', 'sandy#beach1', 'The password needs a capital letter.'],
      [GOOD, 'Other#Beach1', 'The passwords do not match.'],
      [GOOD, '', 'Please repeat the password.'],
      ['', GOOD, 'Please enter a password.'],
    ];
    for (const [password, repeat, text] of cases) {
      expect(validateProfileEdit({ name: 'Anna_B', password, repeat })).toEqual({ password: text });
    }
  });

  it('AC-7: validateProfileEdit reports a name problem and a password problem together', () => {
    expect(validateProfileEdit({ name: 'ab', password: GOOD, repeat: '' })).toEqual({
      name: 'The username needs 3 to 20 characters.',
      password: 'Please repeat the password.',
    });
  });
});
