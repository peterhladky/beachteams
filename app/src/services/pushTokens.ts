/** Minimal shape of the parts of expo-notifications used here (the package is installed by a human). */
type PermissionState = { status: string; granted?: boolean };
type NotificationsModule = {
  getPermissionsAsync: () => Promise<PermissionState>;
  requestPermissionsAsync: () => Promise<PermissionState>;
  getExpoPushTokenAsync: (options: { projectId: string }) => Promise<{ data: string }>;
  setNotificationChannelAsync?: (id: string, channel: { name: string; importance: number }) => Promise<unknown>;
  AndroidImportance?: { DEFAULT: number };
};

/** Development only: logs the error code and message. Never the token. */
function logDevError(err: unknown): void {
  if (!__DEV__) return;
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  console.warn('[push] failed', { code: code ?? null, message: message ?? String(err) });
}

function getProjectId(): string | null {
  const Constants = (require('expo-constants') as typeof import('expo-constants')).default;
  const fromExpo = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  return fromExpo ?? Constants.easConfig?.projectId ?? null;
}

/** This phone's Expo push token, or null when it cannot be provided (simulator, no project id, ...). */
async function getToken(Notifications: NotificationsModule): Promise<string | null> {
  const projectId = getProjectId();
  if (!projectId) return null;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data || null;
}

/** Asks for notification permission once and saves this phone's token for the logged-in member. Never throws. */
export async function registerThisPhone(): Promise<void> {
  try {
    const Notifications = require('expo-notifications') as NotificationsModule;
    let permission = await Notifications.getPermissionsAsync();
    if (permission.status === 'undetermined') {
      if (Notifications.setNotificationChannelAsync && Notifications.AndroidImportance) {
        const { Platform } = require('react-native') as typeof import('react-native');
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('default', {
            name: 'default',
            importance: Notifications.AndroidImportance.DEFAULT,
          });
        }
      }
      permission = await Notifications.requestPermissionsAsync();
    }
    if (permission.status !== 'granted' && !permission.granted) return;

    const token = await getToken(Notifications);
    if (!token) return;

    const { getSupabase } = require('../lib/supabase') as typeof import('../lib/supabase');
    const { error } = await getSupabase().rpc('register_push_token', { p_token: token });
    if (error) logDevError(error);
  } catch (e) {
    logDevError(e);
  }
}

/** Removes this phone's token for the logged-in member. Never throws. */
export async function removeThisPhone(): Promise<void> {
  try {
    const Notifications = require('expo-notifications') as NotificationsModule;
    const token = await getToken(Notifications);
    if (!token) return;
    const { getSupabase } = require('../lib/supabase') as typeof import('../lib/supabase');
    const { error } = await getSupabase().from('push_tokens').delete().eq('token', token);
    if (error) logDevError(error);
  } catch (e) {
    logDevError(e);
  }
}
