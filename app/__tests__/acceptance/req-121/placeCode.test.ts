import { buildPlaceCodes, PLACE_PALETTE, placeColor, placeKey } from '../../../src/lib/placeCode';

const codeOf = (codes: Map<string, string>, name: string) => codes.get(placeKey(name));

describe('REQ-121: place codes and colours (pure logic)', () => {
  it('AC-2: names that differ only in capitals or spaces have the same key', () => {
    expect(placeKey('Drazdiak')).toBe(placeKey('drazdiak '));
    expect(placeKey('Dra zdiak')).toBe(placeKey(' DRAZDIAK'));
    expect(placeKey('Drazdiak')).not.toBe(placeKey('Patronka'));
  });

  it('AC-1: the code is the first two letters of the name in capitals, spaces ignored', () => {
    const codes = buildPlaceCodes(['Drazdiak', 'Patronka', ' s ea']);
    expect(codeOf(codes, 'Drazdiak')).toBe('DR');
    expect(codeOf(codes, 'Patronka')).toBe('PA');
    expect(codeOf(codes, 's ea')).toBe('SE');
  });

  it('AC-1: lower case and surrounding spaces do not change the letters', () => {
    expect(codeOf(buildPlaceCodes(['  drazdiak ']), 'Drazdiak')).toBe('DR');
  });

  it('AC-2: the same place written differently gets one code (not a clash)', () => {
    const codes = buildPlaceCodes(['Drazdiak', 'drazdiak ', 'DRAZDIAK']);
    expect(codeOf(codes, 'Drazdiak')).toBe('DR');
    expect(codeOf(codes, 'drazdiak ')).toBe('DR');
    expect(codes.size).toBe(1);
  });

  it('AC-2: the colour comes from a built-in palette of 8 different colours', () => {
    expect(PLACE_PALETTE).toHaveLength(8);
    expect(new Set(PLACE_PALETTE).size).toBe(8);
    for (const name of ['Alpha', 'Bravo', 'Drazdiak', 'Patronka', 'x', 'Winter Hall', 'Ľadová']) {
      expect(PLACE_PALETTE).toContain(placeColor(name));
    }
  });

  it('AC-2: equal names (ignoring capitals and spaces) have the same colour, and it never changes', () => {
    expect(placeColor('Drazdiak')).toBe(placeColor('drazdiak '));
    expect(placeColor('Dra zdiak')).toBe(placeColor('DRAZDIAK'));
    expect(placeColor('Patronka')).toBe(placeColor('Patronka'));
  });

  it('AC-2: the places are spread over more than one palette colour', () => {
    const names = Array.from({ length: 40 }, (_v, i) => `Place number ${i}`);
    const used = new Set(names.map((n) => placeColor(n)));
    expect(used.size).toBeGreaterThanOrEqual(3);
  });

  it('AC-3: the later place alphabetically takes the next letter of its name that makes the codes different', () => {
    const codes = buildPlaceCodes(['Dresden', 'Drazdiak']);
    expect(codeOf(codes, 'Drazdiak')).toBe('DR');
    expect(codeOf(codes, 'Dresden')).toBe('DE');
  });

  it('AC-3: the result does not depend on the order the places are given in', () => {
    const a = buildPlaceCodes(['Dac', 'Dab']);
    const b = buildPlaceCodes(['Dab', 'Dac']);
    expect(codeOf(a, 'Dab')).toBe('DA');
    expect(codeOf(a, 'Dac')).toBe('DC');
    expect(codeOf(b, 'Dab')).toBe('DA');
    expect(codeOf(b, 'Dac')).toBe('DC');
  });

  it('AC-3: when a next letter would clash again, the following letter is tried', () => {
    // dxa -> DX, dxb -> DX (clash) -> next letter of "dxb" is "b" -> DB; "dxc" -> DX (clash) -> "c" -> DC
    const codes = buildPlaceCodes(['Dxa', 'Dxb', 'Dxc']);
    expect(codeOf(codes, 'Dxa')).toBe('DX');
    expect(codeOf(codes, 'Dxb')).toBe('DB');
    expect(codeOf(codes, 'Dxc')).toBe('DC');
  });

  it('AC-3: when no letter helps, the second character is a number (2, 3, ...)', () => {
    const codes = buildPlaceCodes(['Dd', 'Ddd', 'Dddd']);
    expect(codeOf(codes, 'Dd')).toBe('DD');
    expect(codeOf(codes, 'Ddd')).toBe('D2');
    expect(codeOf(codes, 'Dddd')).toBe('D3');
  });

  it('AC-3: all codes of the month are different', () => {
    const names = ['Dresden', 'Drazdiak', 'Dd', 'Ddd', 'Dddd', 'Dab', 'Dac', 'Dxa', 'Dxb', 'Alpha', 'Alps'];
    const codes = buildPlaceCodes(names);
    expect(codes.size).toBe(names.length);
    expect(new Set(codes.values()).size).toBe(names.length);
  });

  it('a place that is not clashing keeps its letters when other places are added', () => {
    const before = buildPlaceCodes(['Alpha', 'Bravo']);
    const after = buildPlaceCodes(['Alpha', 'Bravo', 'Charlie', 'Alps']);
    expect(codeOf(before, 'Alpha')).toBe('AL');
    expect(codeOf(after, 'Alpha')).toBe('AL'); // "Alpha" sorts before "Alps"
    expect(codeOf(after, 'Bravo')).toBe('BR');
  });

  it('very short, empty and odd names do not crash and still give a code', () => {
    const codes = buildPlaceCodes(['A', '', '   ', 'ľ']);
    for (const name of ['A', '', '   ', 'ľ']) {
      expect(typeof codeOf(codes, name)).toBe('string');
      expect((codeOf(codes, name) ?? '').length).toBeGreaterThan(0);
    }
    expect(codeOf(codes, 'A')).toBe('A');
    expect(PLACE_PALETTE).toContain(placeColor(''));
  });
});
