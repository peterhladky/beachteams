/** Style readers for REQ-126 (new-look button colours). Pure functions on rendered host elements. */
import { StyleSheet } from 'react-native';

type Node = { props: { style?: unknown }; children?: unknown };

export const OLD_BLUE = '#0033A0';
/** The two solid fills of variant C "Soft navy + coral" (docs/design of REQ-120). */
export const SOLID_VARIANT_C = ['#3A4F8F', '#F26B5B'];
/** Every colour a plain or outlined variant C button may use as its background. */
export const VARIANT_C = [...SOLID_VARIANT_C, '#FFFFFF', '#E6E9F2', '#98A2C0', '#8C93A8', 'transparent'];

const flat = (node: Node): Record<string, unknown> =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;

const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);

const isNode = (c: unknown): c is Node => typeof c === 'object' && c !== null && 'props' in c;

/** backgroundColor of the element itself (undefined = none), lower-cased. */
export function fillOf(node: Node): string | undefined {
  const c = flat(node).backgroundColor;
  return typeof c === 'string' ? c.toLowerCase() : undefined;
}

/** Background colours of the element and of everything below it (a tick box is a child of its button). */
export function fillsBelow(node: Node): string[] {
  const own = fillOf(node);
  const kids = ((node.children as unknown[]) ?? []).filter(isNode).flatMap(fillsBelow);
  return own ? [own, ...kids] : kids;
}

/** True when neither the element nor anything below it has the old strong blue as background. */
export const hasNoOldBlue = (node: Node): boolean => !fillsBelow(node).includes(OLD_BLUE.toLowerCase());

/** The element's own fill is one of the variant C colours (no fill at all counts as transparent). */
export const usesVariantC = (node: Node): boolean => {
  const own = fillOf(node);
  return own === undefined || VARIANT_C.map((c) => c.toLowerCase()).includes(own);
};

/** The element's own fill is a solid variant C colour (navy or coral). */
export const hasSolidVariantC = (node: Node): boolean => {
  const own = fillOf(node);
  return own !== undefined && SOLID_VARIANT_C.map((c) => c.toLowerCase()).includes(own);
};

/** A "#RRGGBB" / "#RGB" colour that is not the old blue. */
export const isHexNotOldBlue = (color: string | undefined): boolean =>
  color !== undefined && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) && color.toLowerCase() !== OLD_BLUE.toLowerCase();

/** The height guaranteed by style: the larger of minHeight and height (0 when neither is set). */
export const guaranteedHeight = (node: Node): number => {
  const s = flat(node);
  return Math.max(num(s.minHeight) ?? 0, num(s.height) ?? 0);
};

/** Text and style of an element and everything below it, to compare two states by more than colour. */
function lookOf(node: Node): string[] {
  const s = flat(node);
  const own = [s.fontWeight, s.fontStyle, s.textDecorationLine, s.borderWidth, s.borderTopWidth, s.borderBottomWidth]
    .map((v) => (v === undefined ? '-' : String(v)))
    .join('|');
  const kids = ((node.children as unknown[]) ?? []).flatMap((c) =>
    typeof c === 'string' ? [`text:${c}`] : isNode(c) ? lookOf(c) : [],
  );
  return [own, ...kids];
}

/**
 * A string of everything that is not a colour: font weight, italic, underline, border width and the texts below
 * (a tick). Read it BEFORE the state changes (rendered nodes may be live) and compare the two strings:
 * selected and not selected must differ by more than colour.
 */
export const lookSignature = (node: Node): string => lookOf(node).join('/');
