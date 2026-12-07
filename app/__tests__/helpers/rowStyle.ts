/** Style readers for REQ-69 (team row look). Pure functions on a rendered host element's `style` prop. */
import { StyleSheet } from 'react-native';

type Styled = { props: { style?: unknown } };

function flat(node: Styled): Record<string, unknown> {
  return (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);

/** Effective top and bottom padding (specific side wins over vertical, which wins over `padding`). */
export function verticalPadding(node: Styled): { top: number; bottom: number } {
  const s = flat(node);
  const base = num(s.padding) ?? 0;
  const vertical = num(s.paddingVertical) ?? base;
  return { top: num(s.paddingTop) ?? vertical, bottom: num(s.paddingBottom) ?? vertical };
}

/** The pressable height guaranteed by style: the larger of minHeight and height (0 when neither is set). */
export function guaranteedHeight(node: Styled): number {
  const s = flat(node);
  return Math.max(num(s.minHeight) ?? 0, num(s.height) ?? 0);
}

/** Relative luminance 0..1 of "#RRGGBB" / "#RGB"; null when the colour is not a hex colour. */
function luminance(color: string): number | null {
  let hex = color.trim().toLowerCase();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(hex)) return null;
  if (hex.length === 4) hex = `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * True when the row has no visible frame, or only a light one: every border width is 0/unset,
 * a transparent border, or a hex colour that is not the strong blue and is clearly light.
 */
export function hasNoStrongFrame(node: Styled, strongBlue: string): boolean {
  const s = flat(node);
  const widths = [s.borderWidth, s.borderTopWidth, s.borderBottomWidth, s.borderLeftWidth, s.borderRightWidth].map(
    (w) => num(w) ?? 0,
  );
  if (widths.every((w) => w === 0)) return true;
  const colors = [s.borderColor, s.borderTopColor, s.borderBottomColor, s.borderLeftColor, s.borderRightColor].filter(
    (c): c is string => typeof c === 'string',
  );
  if (colors.length === 0) return false; // a visible border with the default (black) colour is not light
  return colors.every((c) => {
    if (c.toLowerCase() === 'transparent') return true;
    if (c.toLowerCase() === strongBlue.toLowerCase()) return false;
    const l = luminance(c);
    return l !== null && l >= 0.6;
  });
}
