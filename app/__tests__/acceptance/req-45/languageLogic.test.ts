import { passwordProblem, validateUsername } from '../../../src/lib/registrationValidation';
import { getMyLanguage } from '../../../src/services/profile';

// Mock the Supabase client at the module boundary: no network.
const mockSingle = jest.fn();
const mockEq = jest.fn(() => ({ single: mockSingle }));
const mockSelect = jest.fn((_columns: string) => ({ eq: mockEq }));
const mockFrom = jest.fn((_table: string) => ({ select: mockSelect }));
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ from: (table: string) => mockFrom(table) }),
}));

beforeEach(() => {
  mockSingle.mockReset();
  mockEq.mockClear();
  mockSelect.mockClear();
  mockFrom.mockClear();
  mockSingle.mockResolvedValue({ data: { language: 'sk' }, error: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('REQ-45: language read (service)', () => {
  it('AC-1: getMyLanguage reads only the language of the given member from profile_private', async () => {
    expect(await getMyLanguage('user-1')).toEqual({ ok: true, language: 'sk' });
    expect(mockFrom).toHaveBeenCalledWith('profile_private');
    expect(mockSelect).toHaveBeenCalledWith('language');
    expect(mockEq).toHaveBeenCalledWith('id', 'user-1');
  });

  it('AC-2: getMyLanguage returns English as saved', async () => {
    mockSingle.mockResolvedValue({ data: { language: 'en' }, error: null });
    expect(await getMyLanguage('user-1')).toEqual({ ok: true, language: 'en' });
  });

  it.each([
    ['an error', { data: null, error: { code: 'PGRST000', message: 'down' } }],
    ['no row', { data: null, error: null }],
  ])('AC-8: getMyLanguage reports a failure for %s, and does not throw', async (_label, response) => {
    mockSingle.mockResolvedValue(response);
    const result = await getMyLanguage('user-1');
    expect(result.ok).toBe(false);
  });

  it('AC-8: getMyLanguage reports a failure when the request is rejected', async () => {
    mockSingle.mockRejectedValue(new TypeError('Network request failed'));
    const result = await getMyLanguage('user-1');
    expect(result.ok).toBe(false);
  });
});

describe('REQ-45: shared validation messages follow the language', () => {
  it('AC-1: validateUsername gives the Slovak message for "sk"', () => {
    expect(validateUsername('ab', 'sk')).toBe('Používateľské meno musí mať 3 až 20 znakov.');
  });

  it.each([
    ['', 'Zadaj heslo.'],
    ['Ab1!cde', 'Heslo musí mať aspoň 8 znakov.'],
    ['sandy#beach1', 'Heslo musí obsahovať veľké písmeno.'],
    ['SANDY#BEACH1', 'Heslo musí obsahovať malé písmeno.'],
    ['Sandy#Beach', 'Heslo musí obsahovať číslicu.'],
    ['SandyBeach1', 'Heslo musí obsahovať špeciálny znak.'],
  ])('AC-1: passwordProblem(%j, "sk") gives the Slovak message', (password, expected) => {
    expect(passwordProblem(password, 'sk')).toBe(expected);
  });

  it('AC-3: without a language the messages stay English (the registration screen stays English)', () => {
    expect(validateUsername('ab')).toBe('The username needs 3 to 20 characters.');
    expect(passwordProblem('Ab1!cde')).toBe('The password needs at least 8 characters.');
    expect(validateUsername('ab', 'en')).toBe('The username needs 3 to 20 characters.');
    expect(passwordProblem('Ab1!cde', 'en')).toBe('The password needs at least 8 characters.');
  });

  it('AC-1: a valid name and password have no message in either language', () => {
    expect(validateUsername('Anna_B', 'sk')).toBeUndefined();
    expect(passwordProblem('Sandy#Beach1', 'sk')).toBeUndefined();
  });
});
