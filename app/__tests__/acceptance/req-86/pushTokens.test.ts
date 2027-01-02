/**
 * REQ-86 service side: ask for notification permission once, save / remove this phone's push token.
 * expo-notifications is not installed yet (a human adds it), so it is mocked as a virtual module.
 */
import { registerThisPhone, removeThisPhone } from '../../../src/services/pushTokens';

const TOKEN = 'ExponentPushToken[abcdefghijklmnop]';
const PROJECT_ID = 'test-project-id';

const mockGetPermissionsAsync = jest.fn();
const mockRequestPermissionsAsync = jest.fn();
const mockGetExpoPushTokenAsync = jest.fn();
const mockSetNotificationChannelAsync = jest.fn();
const mockRpc = jest.fn();
const mockFrom = jest.fn();
const mockInsert = jest.fn();
const mockUpsert = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockEq = jest.fn();

jest.mock(
  'expo-notifications',
  () => ({
    __esModule: true,
    AndroidImportance: { DEFAULT: 3, MAX: 5 },
    getPermissionsAsync: (...a: unknown[]) => mockGetPermissionsAsync(...a),
    requestPermissionsAsync: (...a: unknown[]) => mockRequestPermissionsAsync(...a),
    getExpoPushTokenAsync: (...a: unknown[]) => mockGetExpoPushTokenAsync(...a),
    setNotificationChannelAsync: (...a: unknown[]) => mockSetNotificationChannelAsync(...a),
  }),
  { virtual: true },
);

jest.mock('expo-constants', () => {
  const constants = { expoConfig: { extra: { eas: { projectId: 'test-project-id' } } }, easConfig: undefined };
  return { __esModule: true, default: constants, ...constants };
});

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (...a: unknown[]) => mockRpc(...a),
    from: (...a: unknown[]) => mockFrom(...a),
  }),
}));

type Result = { error: { code: string; message: string } | null };
let deleteResult: Result | 'throw';

function permission(status: 'undetermined' | 'granted' | 'denied') {
  return { status, granted: status === 'granted', canAskAgain: status === 'undetermined' };
}

beforeEach(() => {
  jest.resetAllMocks();
  deleteResult = { error: null };
  mockGetPermissionsAsync.mockResolvedValue(permission('granted'));
  mockRequestPermissionsAsync.mockResolvedValue(permission('granted'));
  mockGetExpoPushTokenAsync.mockResolvedValue({ type: 'expo', data: TOKEN });
  mockSetNotificationChannelAsync.mockResolvedValue(null);
  mockRpc.mockResolvedValue({ data: null, error: null });
  // from('push_tokens').delete().eq(...) (eq may be chained more than once); awaiting the chain gives the result.
  const chain: { eq: jest.Mock; then: (res: (v: Result) => void, rej: (e: unknown) => void) => void } = {
    eq: mockEq,
    then: (res, rej) => (deleteResult === 'throw' ? rej(new Error('offline')) : res(deleteResult)),
  };
  mockEq.mockReturnValue(chain);
  mockDelete.mockReturnValue(chain);
  mockFrom.mockReturnValue({ delete: mockDelete, insert: mockInsert, upsert: mockUpsert, update: mockUpdate });
});

describe('REQ-86: Register a phone for push notifications (service)', () => {
  it('AC-1: when the phone has not been asked yet, the system is asked for notification permission once', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('undetermined'));
    await registerThisPhone();
    expect(mockRequestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('AC-1: the system is not asked again when permission is already granted', async () => {
    await registerThisPhone();
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('AC-2: after the member allows notifications, this phone\'s token is saved for the member', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('undetermined'));
    await registerThisPhone();
    expect(mockGetExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: PROJECT_ID });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('register_push_token', { p_token: TOKEN });
  });

  it('AC-2: a phone that already has permission saves its token too', async () => {
    await registerThisPhone();
    expect(mockRpc).toHaveBeenCalledWith('register_push_token', { p_token: TOKEN });
  });

  it('AC-3: opening the app again saves no second copy (same token, idempotent call, no insert)', async () => {
    await registerThisPhone();
    await registerThisPhone();
    expect(mockRpc.mock.calls.map((c) => c[1])).toEqual([{ p_token: TOKEN }, { p_token: TOKEN }]);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('AC-4: when the member refuses, no token is saved and nothing fails', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('undetermined'));
    mockRequestPermissionsAsync.mockResolvedValue(permission('denied'));
    await expect(registerThisPhone()).resolves.toBeUndefined();
    expect(mockGetExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('AC-4: a failing permission request does not throw and saves nothing', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('undetermined'));
    mockRequestPermissionsAsync.mockRejectedValue(new Error('boom'));
    await expect(registerThisPhone()).resolves.toBeUndefined();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('AC-5: after a refusal the permission request is not shown again', async () => {
    mockGetPermissionsAsync.mockResolvedValue(permission('denied'));
    await expect(registerThisPhone()).resolves.toBeUndefined();
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    expect(mockGetExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('AC-8: the token is saved only through the function that uses the logged-in member (no member id is sent)', async () => {
    await registerThisPhone();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    const [name, args] = mockRpc.mock.calls[0];
    expect(name).toBe('register_push_token');
    expect(Object.keys(args)).toEqual(['p_token']);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('AC-9: when the phone cannot provide a push token, nothing is saved and nothing fails', async () => {
    mockGetExpoPushTokenAsync.mockRejectedValue(new Error('simulator'));
    await expect(registerThisPhone()).resolves.toBeUndefined();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('AC-9: a failed save does not throw (it is tried again at the next app start)', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: '08006', message: 'offline' } });
    await expect(registerThisPhone()).resolves.toBeUndefined();
    mockRpc.mockRejectedValue(new Error('network down'));
    await expect(registerThisPhone()).resolves.toBeUndefined();
  });

  it('AC-6: removing this phone deletes this phone\'s token row', async () => {
    await removeThisPhone();
    expect(mockFrom).toHaveBeenCalledWith('push_tokens');
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockEq).toHaveBeenCalledWith('token', TOKEN);
  });

  it('AC-7: a failing removal (error result, exception, or no token) never throws', async () => {
    deleteResult = { error: { code: '08006', message: 'offline' } };
    await expect(removeThisPhone()).resolves.toBeUndefined();
    deleteResult = 'throw';
    await expect(removeThisPhone()).resolves.toBeUndefined();
    deleteResult = { error: null };
    mockGetExpoPushTokenAsync.mockRejectedValue(new Error('simulator'));
    await expect(removeThisPhone()).resolves.toBeUndefined();
  });
});
