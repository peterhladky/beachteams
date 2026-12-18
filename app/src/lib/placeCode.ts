/** Place names are free text: names equal ignoring capitals and spaces are the same place. */
export function placeKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '');
}

/** Built-in palette of 8 colours; all are dark enough for white capital letters. */
export const PLACE_PALETTE: readonly string[] = [
  '#0033A0',
  '#B3261E',
  '#1B7F3B',
  '#7B3FA0',
  '#9A4A00',
  '#0E7490',
  '#9D174D',
  '#4B5563',
];

/** Stable colour of a place: depends on its key only, never on the other places shown. */
export function placeColor(name: string): string {
  let hash = 5381;
  for (const char of placeKey(name)) hash = (hash * 33 + (char.codePointAt(0) ?? 0)) % 1000003;
  return PLACE_PALETTE[hash % PLACE_PALETTE.length];
}

/**
 * Two-character codes for the places of one month, all different. Keys are handled
 * alphabetically: first two letters; on a clash first letter + a later letter of the name;
 * then first letter + 2, 3, ... Returns a map from `placeKey` to code.
 */
export function buildPlaceCodes(places: string[]): Map<string, string> {
  const keys = [...new Set(places.map(placeKey))].sort();
  const used = new Set<string>();
  const codes = new Map<string, string>();

  for (const key of keys) {
    const chars = Array.from(key.toUpperCase());
    const first = chars[0] ?? '?';
    const candidates = [chars.length > 1 ? first + chars[1] : first];
    for (let i = 2; i < chars.length; i += 1) candidates.push(first + chars[i]);

    let code = candidates.find((candidate) => !used.has(candidate));
    for (let n = 2; code === undefined; n += 1) {
      if (!used.has(first + n)) code = first + n;
    }
    used.add(code);
    codes.set(key, code);
  }
  return codes;
}
