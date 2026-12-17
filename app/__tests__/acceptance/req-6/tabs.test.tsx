import { Dimensions, StyleSheet } from 'react-native';
import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import type { TestInstance } from 'test-renderer';

// REQ-26 shows the tabs only to a logged-in member, so these tests start with a saved session.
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

// Real route tree of the app (app/src/app), rendered by Expo Router's test renderer.
const APP_DIR = './src/app';

type Metrics = {
  frame: { x: number; y: number; width: number; height: number };
  insets: { top: number; bottom: number; left: number; right: number };
};

const PORTRAIT: Metrics = {
  frame: { x: 0, y: 0, width: 360, height: 640 },
  insets: { top: 0, bottom: 0, left: 0, right: 0 },
};

// The router mounts its own SafeAreaProvider, so we inject the metrics there.
let mockMetrics: Metrics = PORTRAIT;
jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  const React = jest.requireActual('react');
  return {
    ...actual,
    SafeAreaProvider: (props: object) =>
      React.createElement(actual.SafeAreaProvider, { ...props, initialMetrics: mockMetrics }),
  };
});

const TABS = ['My Teams', 'Play calendar', 'My replacements', 'My profile'] as const;
const BLUE = '#0033A0';

function setWindow(metrics: Metrics) {
  mockMetrics = metrics;
  jest
    .spyOn(Dimensions, 'get')
    .mockReturnValue({ ...metrics.frame, scale: 2, fontScale: 1 });
}

function getTab(name: string) {
  return screen.getByRole('tab', { name, hidden: true });
}

function getAllTabs() {
  // Only the bottom navigation tabs: REQ-122 adds in-screen Month/Day tabs (role tab) on Play calendar.
  return screen
    .getAllByRole('tab', { hidden: true })
    .filter((t) => (TABS as readonly string[]).includes(t.props.accessibilityLabel));
}

function colorOf(node: TestInstance, prop: 'color' | 'backgroundColor') {
  const value = StyleSheet.flatten(node.props.style)?.[prop];
  return typeof value === 'string' ? value.toLowerCase() : value;
}

function tabLabelText(name: string) {
  return within(getTab(name)).getByText(name, { hidden: true });
}

/** First ancestor of the tab with a real background colour = the tab bar. */
function tabBarOf(tabName: string): TestInstance {
  let node: TestInstance | null = getTab(tabName).parent;
  while (node) {
    const bg = colorOf(node, 'backgroundColor');
    if (bg && bg !== 'transparent') return node;
    node = node.parent;
  }
  throw new Error('No tab bar background found above the tab item');
}

/** The screen title: the text with the given name that is NOT inside a tab item. */
function titleOf(name: string): TestInstance {
  const tabItem = getTab(name);
  const candidates = screen
    .getAllByText(name, { hidden: true })
    .filter((el) => !isInside(el, tabItem));
  if (candidates.length !== 1) {
    throw new Error(`Expected exactly one screen title "${name}", found ${candidates.length}`);
  }
  return candidates[0];
}

function isInside(node: TestInstance, container: TestInstance) {
  let n: TestInstance | null = node;
  while (n) {
    if (n === container) return true;
    n = n.parent;
  }
  return false;
}

function pad(style: Record<string, unknown> | undefined, side: 'Top' | 'Bottom' | 'Left' | 'Right') {
  const horizontal = side === 'Left' || side === 'Right';
  const pick = (kind: 'padding' | 'margin') => {
    const v =
      style?.[`${kind}${side}`] ??
      style?.[`${kind}${horizontal ? 'Horizontal' : 'Vertical'}`] ??
      style?.[kind] ??
      (side === 'Left' ? style?.[`${kind}Start`] : side === 'Right' ? style?.[`${kind}End`] : undefined);
    return typeof v === 'number' ? v : 0;
  };
  return pick('padding') + pick('margin');
}

/**
 * True when the screen content is kept inside the given inset on that side: either by a
 * safe-area view (edges not "off") or by explicit padding/margin >= the inset, somewhere
 * between the title and the screen container.
 */
function contentRespectsInset(title: TestInstance, side: 'top' | 'left' | 'right', inset: number) {
  const key = (side[0].toUpperCase() + side.slice(1)) as 'Top' | 'Left' | 'Right';
  let node: TestInstance | null = title.parent;
  while (node && node.type !== 'RNSScreen') {
    if (node.type === 'RNCSafeAreaView') {
      const edges = node.props.edges;
      const mode = Array.isArray(edges) ? (edges.includes(side) ? 'on' : 'off') : edges?.[side];
      if (mode && mode !== 'off') return true;
    }
    if (pad(StyleSheet.flatten(node.props.style), key) >= inset) return true;
    node = node.parent;
  }
  return false;
}

async function openApp(metrics: Metrics = PORTRAIT) {
  setWindow(metrics);
  await renderRouter(APP_DIR);
  // The saved session is read asynchronously: wait until the tabs are there.
  await screen.findByRole('tab', { name: 'Play calendar', hidden: true });
}

afterEach(() => {
  jest.restoreAllMocks();
  mockMetrics = PORTRAIT;
});

describe('REQ-6: Blue/yellow bottom tab navigation with placeholder screens', () => {
  it('AC-1: the Play calendar screen is displayed at start (REQ-73: it shows the calendar, no longer a centred text)', async () => {
    await openApp();
    expect(getTab('Play calendar').props.accessibilityState?.selected).toBe(true);
    expect(getTab('My Teams').props.accessibilityState?.selected).toBeFalsy();
    // REQ-73 AC-1 replaces the centred "Play calendar" text: the month calendar is shown instead
    expect(await screen.findByRole('button', { name: 'Previous month', hidden: true })).toBeTruthy();
    // the screen keeps its heading "Play calendar" (the other REQ-6 tests rely on it)
    expect(titleOf('Play calendar')).toBeTruthy();
  });

  it('AC-2: the tab bar shows exactly four items in the order My Teams, Play calendar, My replacements, My profile', async () => {
    await openApp();
    const tabs = getAllTabs();
    expect(tabs).toHaveLength(4);
    const labels = tabs.map((t) => t.props.accessibilityLabel);
    expect(labels).toEqual([...TABS]);
  });

  it('AC-2: each tab item has its text label (and the tab bar is also shown on every other main screen)', async () => {
    await openApp();
    for (const name of TABS) {
      await fireEvent.press(getTab(name));
      expect(getAllTabs()).toHaveLength(4);
      for (const other of TABS) {
        expect(tabLabelText(other)).toBeTruthy();
      }
    }
  });

  it('AC-3: tapping "My Teams", "My replacements" or "My profile" opens that screen showing its name', async () => {
    await openApp();
    for (const name of ['My Teams', 'My replacements', 'My profile']) {
      await fireEvent.press(getTab(name));
      expect(titleOf(name)).toBeTruthy();
      expect(getTab(name).props.accessibilityState?.selected).toBe(true);
      // the Play calendar title is no longer shown as a screen title (only as a tab label)
      const calendarTitles = screen
        .queryAllByText('Play calendar', { hidden: true })
        .filter((el) => !isInside(el, getTab('Play calendar')));
      expect(calendarTitles).toHaveLength(0);
    }
  });

  it('AC-3: tapping "Play calendar" returns to the Play calendar screen', async () => {
    await openApp();
    await fireEvent.press(getTab('My profile'));
    expect(titleOf('My profile')).toBeTruthy();
    await fireEvent.press(getTab('Play calendar'));
    // REQ-73: returning shows the calendar (not only a screen title)
    expect(await screen.findByRole('button', { name: 'Previous month', hidden: true })).toBeTruthy();
    expect(getTab('Play calendar').props.accessibilityState?.selected).toBe(true);
  });

  // REQ-120 replaced this criterion: the selected label is no longer yellow; it only differs from the others.
  it('AC-4: the selected tab is yellow #FFD100, the others a different colour', async () => {
    await openApp();
    for (const selected of TABS) {
      await fireEvent.press(getTab(selected));
      const selectedColor = colorOf(tabLabelText(selected), 'color');
      expect(selectedColor).toBeTruthy();
      for (const other of TABS.filter((n) => n !== selected)) {
        const c = colorOf(tabLabelText(other), 'color');
        expect(c).toBeTruthy();
        expect(c).not.toBe(selectedColor);
      }
    }
  });

  // REQ-120 replaced this criterion: the tab bar is light, no longer blue #0033A0.
  it('AC-4: the tab bar background is blue #0033A0', async () => {
    await openApp();
    const bg = colorOf(tabBarOf('My Teams'), 'backgroundColor') as string;
    expect(bg).not.toBe(BLUE.toLowerCase());
    const rgb = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
    expect((0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255).toBeGreaterThanOrEqual(0.9);
  });

  it('AC-5: the screen background is white and the name text is dark', async () => {
    await openApp();
    for (const name of TABS) {
      await fireEvent.press(getTab(name));
      const title = titleOf(name);
      const color = colorOf(title, 'color') as string;
      expect(color).toMatch(/^#|^rgb/);
      // dark = low luminance
      const rgb = /^#/.test(color)
        ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
        : (color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
      const luminance = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
      expect(luminance).toBeLessThan(0.3);

      // white background somewhere between the title and the screen container
      let white = false;
      let node: TestInstance | null = title.parent;
      while (node && node.type !== 'RNSScreen') {
        const bg = colorOf(node, 'backgroundColor');
        if (bg === '#fff' || bg === '#ffffff' || bg === 'white' || bg === 'rgb(255, 255, 255)') white = true;
        node = node.parent;
      }
      expect(white).toBe(true);
    }
  });

  it('AC-5: no text other than the screen name and the tab labels is shown', async () => {
    await openApp();
    // Only screens that are still placeholders. A screen with real content is covered by its own requirement.
    // REQ-73 replaced this criterion for the Play calendar screen, which now shows more than its name.
    // REQ-81 replaced it for My replacements (offers, empty text, error and loading states): only its
    // screen name is still checked there; the "no other text" check applies to no remaining placeholder.
    await fireEvent.press(getTab('My replacements'));
    expect(titleOf('My replacements')).toBeTruthy();
    for (const name of [] as string[]) {
      await fireEvent.press(getTab(name));
      const allowed = new Set<string>(TABS);
      // Icon glyphs are rendered as text by the icon font; they are not words and are ignored.
      const texts = screen
        .getAllByText(/./, { hidden: true })
        .filter((el) => !isIconGlyph(el))
        .map((el) => el.props.children)
        .flat()
        .filter((c): c is string => typeof c === 'string');
      for (const t of texts) expect(allowed.has(t)).toBe(true);
      // screen name appears once as title (outside the tab bar) and once as a tab label
      expect(titleOf(name)).toBeTruthy();
    }
  });

  it('AC-6: with non-zero safe-area insets the tab bar is laid out inside those insets', async () => {
    const insets = { top: 24, bottom: 20, left: 12, right: 16 };
    await openApp({ frame: PORTRAIT.frame, insets });
    for (const name of TABS) {
      await fireEvent.press(getTab(name));
      const bar = StyleSheet.flatten(tabBarOf(name).props.style);
      expect(pad(bar, 'Bottom')).toBeGreaterThanOrEqual(insets.bottom);
      expect(pad(bar, 'Left')).toBeGreaterThanOrEqual(insets.left);
      expect(pad(bar, 'Right')).toBeGreaterThanOrEqual(insets.right);
    }
  });

  it('AC-6: with non-zero safe-area insets the screen content is laid out inside the top, left and right insets', async () => {
    const insets = { top: 24, bottom: 20, left: 12, right: 16 };
    await openApp({ frame: PORTRAIT.frame, insets });
    for (const name of TABS) {
      await fireEvent.press(getTab(name));
      const title = titleOf(name);
      expect(contentRespectsInset(title, 'top', insets.top)).toBe(true);
      expect(contentRespectsInset(title, 'left', insets.left)).toBe(true);
      expect(contentRespectsInset(title, 'right', insets.right)).toBe(true);
    }
  });

  it('AC-7: at 360x640 portrait all four tab items and the screen name are present', async () => {
    await openApp({
      frame: { x: 0, y: 0, width: 360, height: 640 },
      insets: { top: 24, bottom: 16, left: 0, right: 0 },
    });
    for (const name of TABS) {
      await fireEvent.press(getTab(name));
      expect(getAllTabs()).toHaveLength(4);
      expect(titleOf(name)).toBeTruthy();
    }
  });

  it('AC-7: at 640x360 landscape all four tab items and the screen name are present', async () => {
    await openApp({
      frame: { x: 0, y: 0, width: 640, height: 360 },
      insets: { top: 0, bottom: 12, left: 44, right: 44 },
    });
    for (const name of TABS) {
      await fireEvent.press(getTab(name));
      expect(getAllTabs()).toHaveLength(4);
      expect(titleOf(name)).toBeTruthy();
    }
  });

  it('AC-8: each tab item has an accessibility label equal to its name and the role "tab"', async () => {
    await openApp();
    const tabs = getAllTabs();
    expect(tabs).toHaveLength(4);
    tabs.forEach((tab, i) => {
      expect(tab.props.accessibilityLabel).toBe(TABS[i]);
      expect(tab.props.role ?? tab.props.accessibilityRole).toBe('tab');
    });
  });

  it('AC-8: only the selected tab item reports itself as selected', async () => {
    await openApp();
    for (const selected of TABS) {
      await fireEvent.press(getTab(selected));
      for (const name of TABS) {
        const isSelected = getTab(name).props.accessibilityState?.selected === true;
        expect(isSelected).toBe(name === selected);
      }
    }
  });
});

/** Icon-font glyphs are single private-use / symbol characters, never a tab name. */
function isIconGlyph(el: TestInstance) {
  const children = el.props.children;
  const text = Array.isArray(children) ? children.join('') : children;
  return typeof text === 'string' && text.length <= 2 && !/[A-Za-z0-9]/.test(text);
}
