/** Colour reader for REQ-139: is a rendered Switch navy (#3A4F8F) when it is on? */
type Node = { props: Record<string, unknown> };

const NAVY = '#3a4f8f';

const lower = (v: unknown): string | undefined => (typeof v === 'string' ? v.toLowerCase() : undefined);

/**
 * True when the "on" colour of the switch is navy (whatever its current position). The test renderer shows
 * `trackColor.true` as `onTintColor` (iOS) and `thumbColor` as `thumbTintColor`; the Android props are accepted too.
 */
export function switchIsNavy(node: Node): boolean {
  const p = node.props;
  const track = (p.trackColor ?? {}) as { true?: unknown };
  return [p.onTintColor, track.true, p.thumbTintColor, p.thumbColor].map(lower).includes(NAVY);
}
