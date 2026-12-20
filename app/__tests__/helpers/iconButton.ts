/**
 * Readers for REQ-125 (icon-only "+" and bin buttons, no old blue on Add team / Edit team).
 * Pure functions on rendered host elements (`children`, `props.style`) and on `screen.toJSON()`.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet } from 'react-native';

type Node = { props: { style?: unknown }; children?: unknown };
type Json = { props?: Record<string, unknown>; children?: unknown };

const isNode = (c: unknown): c is Node => typeof c === 'object' && c !== null && 'props' in c;

const flat = (style: unknown): Record<string, unknown> =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;

/** Every Text element below the node (the icon font renders a glyph as a Text with fontFamily "ionicons"). */
type TextPart = { text: string; fontFamily: unknown; color: unknown };

function textParts(node: Node): TextPart[] {
  const kids = (node.children as unknown[]) ?? [];
  const strings = kids.filter((c): c is string => typeof c === 'string');
  const own: TextPart[] = strings.length
    ? [{ text: strings.join(''), fontFamily: flat(node.props.style).fontFamily, color: flat(node.props.style).color }]
    : [];
  return [...own, ...kids.filter(isNode).flatMap(textParts)];
}

const isIconFont = (p: TextPart) => typeof p.fontFamily === 'string' && /ionicons/i.test(p.fontFamily);

/** Words a person reads on the control: text that is not an icon glyph and contains a letter or digit. */
export function visibleWords(node: Node): string[] {
  return textParts(node)
    .filter((p) => !isIconFont(p) && /[\p{L}\p{N}]/u.test(p.text))
    .map((p) => p.text);
}

/** Glyph characters of the icons below the node. */
export function glyphsOf(node: Node): string[] {
  return textParts(node)
    .filter((p) => isIconFont(p) && p.text.length > 0)
    .map((p) => p.text);
}

/** Colours (as set on the glyph text) of the icons below the node. */
export function iconColors(node: Node): string[] {
  return textParts(node)
    .filter((p) => isIconFont(p) && typeof p.color === 'string')
    .map((p) => String(p.color));
}

const glyphOfName = (name: string): string | undefined => {
  const code = (Ionicons.glyphMap as Record<string, number>)[name];
  return code === undefined ? undefined : String.fromCodePoint(code);
};

/** Ionicons names that all read as a "+" (plus) or as a bin (trash can). */
export const PLUS_ICONS = ['add', 'add-outline', 'add-sharp', 'add-circle', 'add-circle-outline', 'add-circle-sharp'];
export const BIN_ICONS = [
  'trash',
  'trash-outline',
  'trash-sharp',
  'trash-bin',
  'trash-bin-outline',
  'trash-bin-sharp',
];

const glyphsFor = (names: string[]) => names.map(glyphOfName).filter((g): g is string => g !== undefined);

/** The control shows an icon of one of the given names. */
export const hasIconNamed = (node: Node, names: string[]): boolean => {
  const wanted = glyphsFor(names);
  return glyphsOf(node).some((g) => wanted.includes(g));
};

/** The last thing shown inside the node is an icon of one of the given names (a row that "ends with" a "+"). */
export const endsWithIcon = (node: Node, names: string[]): boolean => {
  const parts = textParts(node);
  const last = parts[parts.length - 1];
  return last !== undefined && isIconFont(last) && glyphsFor(names).includes(last.text);
};

/** Shows one or more icons and no readable word at all. */
export const isIconOnly = (node: Node): boolean => glyphsOf(node).length > 0 && visibleWords(node).length === 0;

/** The touch area guaranteed by style: [width, height] from minWidth/width and minHeight/height (0 when unset). */
export function guaranteedSize(node: Node): { width: number; height: number } {
  const s = flat(node.props.style);
  const n = (v: unknown) => (typeof v === 'number' ? v : 0);
  return { width: Math.max(n(s.minWidth), n(s.width)), height: Math.max(n(s.minHeight), n(s.height)) };
}

const OLD_BLUE = '#0033a0';

/**
 * Every place in a rendered tree (`screen.toJSON()`) where the old strong blue is used: in a style value
 * (colour, background, border...) or in a `color`-like prop (a spinner's `color`). Empty when there is none.
 */
export function oldBlueIn(json: unknown): string[] {
  const out: string[] = [];
  const walk = (value: unknown, path: string) => {
    if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${path}[${i}]`));
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const node = value as Json;
    const props = node.props ?? {};
    const style = flat(props.style);
    for (const [key, v] of Object.entries(style)) {
      if (typeof v === 'string' && v.toLowerCase() === OLD_BLUE) out.push(`${path} style.${key}`);
    }
    for (const [key, v] of Object.entries(props)) {
      if (key !== 'style' && typeof v === 'string' && v.toLowerCase() === OLD_BLUE) out.push(`${path} prop ${key}`);
    }
    walk(node.children, `${path}>`);
  };
  walk(json, 'root');
  return out;
}
