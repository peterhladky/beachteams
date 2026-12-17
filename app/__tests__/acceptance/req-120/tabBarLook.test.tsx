import { Dimensions, StyleSheet } from 'react-native';
import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import type { TestInstance } from 'test-renderer';

// REQ-26: the tabs are shown only to a logged-in member, so these tests start with a saved session.
jest.mock('../../../src/lib/supabase', () => {
  const session = { access_token: 'test-access-token', user: { id: 'user-1', email: 'member@example.com' } };
  return {
    getSupabase: () => ({
      auth: {
        getSession: async () => ({ data: { session }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
        signOut: async () => ({ error: null }),
      },
    }),
  };
});

const APP_DIR = './src/app';
const TABS = ['My Teams', 'Play calendar', 'My replacements', 'My profile'] as const;
const OLD_BLUE = '#0033a0';

const METRICS = {
  frame: { x: 0, y: 0, width: 360, height: 640 },
  insets: { top: 0, bottom: 0, left: 0, right: 0 },
};
jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  const React = jest.requireActual('react');
  return {
    ...actual,
    SafeAreaProvider: (props: object) =>
      React.createElement(actual.SafeAreaProvider, {
        ...props,
        initialMetrics: {
          frame: { x: 0, y: 0, width: 360, height: 640 },
          insets: { top: 0, bottom: 0, left: 0, right: 0 },
        },
      }),
  };
});

const getTab = (name: string) => screen.getByRole('tab', { name, hidden: true });
// Only the bottom navigation tabs: REQ-122 adds in-screen Month/Day tabs (role tab) on Play calendar.
const getAllTabs = () =>
  screen
    .getAllByRole('tab', { hidden: true })
    .filter((t) => (TABS as readonly string[]).includes(t.props.accessibilityLabel));

function styleValue(node: TestInstance, prop: 'color' | 'backgroundColor') {
  const value = StyleSheet.flatten(node.props.style)?.[prop];
  return typeof value === 'string' ? value.toLowerCase() : undefined;
}

function labelColor(name: string) {
  return styleValue(within(getTab(name)).getByText(name, { hidden: true }), 'color');
}

/** First ancestor of the tab with a real background colour = the tab bar. */
function tabBarBackground(tabName: string): string {
  let node: TestInstance | null = getTab(tabName).parent;
  while (node) {
    const bg = styleValue(node, 'backgroundColor');
    if (bg && bg !== 'transparent') return bg;
    node = node.parent;
  }
  throw new Error('No tab bar background found above the tab item');
}

/** Relative luminance 0..1 of "#RRGGBB", "#RGB" or "white"; null for anything else. */
function luminance(color: string): number | null {
  if (color === 'white') return 1;
  let hex = color;
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(hex)) return null;
  if (hex.length === 4) hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function openApp() {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ ...METRICS.frame, scale: 2, fontScale: 1 });
  await renderRouter(APP_DIR);
  await screen.findByRole('tab', { name: 'Play calendar', hidden: true });
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('REQ-120: New look: light tab bar and centred My Teams screen (tab bar)', () => {
  it('AC-1: the tab bar has a light background (white or near white), not the old strong blue', async () => {
    await openApp();
    for (const name of TABS) {
      await fireEvent.press(getTab(name));
      const bg = tabBarBackground(name);
      expect(bg).not.toBe(OLD_BLUE);
      const l = luminance(bg);
      expect(l).not.toBeNull();
      expect(l as number).toBeGreaterThanOrEqual(0.9);
    }
  });

  it('AC-1: the four tabs are still there in the order My Teams, Play calendar, My replacements, My profile, each with its text label and role tab', async () => {
    await openApp();
    const tabs = getAllTabs();
    expect(tabs).toHaveLength(4);
    expect(tabs.map((t) => t.props.accessibilityLabel)).toEqual([...TABS]);
    for (const tab of tabs) expect(tab.props.role ?? tab.props.accessibilityRole).toBe('tab');
    for (const name of TABS) expect(within(getTab(name)).getByText(name, { hidden: true })).toBeTruthy();
  });

  it('AC-1: the app still opens on Play calendar', async () => {
    await openApp();
    expect(getTab('Play calendar').props.accessibilityState?.selected).toBe(true);
    expect(getTab('My Teams').props.accessibilityState?.selected).toBeFalsy();
  });

  it('AC-2: the selected tab label has a different colour than the unselected labels', async () => {
    await openApp();
    for (const selected of TABS) {
      await fireEvent.press(getTab(selected));
      const selectedColor = labelColor(selected);
      expect(selectedColor).toBeTruthy();
      for (const other of TABS.filter((n) => n !== selected)) {
        const c = labelColor(other);
        expect(c).toBeTruthy();
        expect(c).not.toBe(selectedColor);
      }
    }
  });

  it('AC-2: only the selected tab has the selected accessibility state', async () => {
    await openApp();
    for (const selected of TABS) {
      await fireEvent.press(getTab(selected));
      for (const name of TABS) {
        expect(getTab(name).props.accessibilityState?.selected === true).toBe(name === selected);
      }
    }
  });
});
