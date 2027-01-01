// No Node type definitions are installed, so the two Node features used are declared here.
declare const __dirname: string;
const fs = require('fs') as {
  readdirSync(dir: string): string[];
  readFileSync(file: string, encoding: string): string;
};

const mockRpc = jest.fn();
jest.mock('../../../src/lib/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));

import { listPlayReplacements } from '../../../src/services/plays';

beforeEach(() => {
  mockRpc.mockReset();
});

describe('REQ-83: Show accepted replacement players in the play pop-up (service and database function)', () => {
  it('AC-1: listPlayReplacements calls play_replacements with team and date and returns the names', async () => {
    mockRpc.mockResolvedValue({ data: [{ name: 'Rita Replace' }, { name: 'Ralf Relief' }], error: null });
    const result = await listPlayReplacements('t1', '2026-06-22');
    expect(mockRpc).toHaveBeenCalledWith('play_replacements', { p_team: 't1', p_play_date: '2026-06-22' });
    expect(result).toEqual({ ok: true, names: ['Rita Replace', 'Ralf Relief'] });
  });

  it('AC-2: an empty result is ok with no names', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    expect(await listPlayReplacements('t1', '2026-06-22')).toEqual({ ok: true, names: [] });
    mockRpc.mockResolvedValue({ data: null, error: null });
    expect(await listPlayReplacements('t1', '2026-06-22')).toEqual({ ok: true, names: [] });
  });

  it('AC-3: only the name of each row is returned, nothing else', async () => {
    mockRpc.mockResolvedValue({
      data: [{ name: 'Rita Replace', user_id: 'u1', email: 'r@example.com', charge: 5 }],
      error: null,
    });
    expect(await listPlayReplacements('t1', '2026-06-22')).toEqual({ ok: true, names: ['Rita Replace'] });
  });

  it('AC-7: an error result or a thrown error is { ok: false }', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'boom', code: 'XX000' } });
    expect(await listPlayReplacements('t1', '2026-06-22')).toEqual({ ok: false });
    mockRpc.mockRejectedValue(new TypeError('Network request failed'));
    expect(await listPlayReplacements('t1', '2026-06-22')).toEqual({ ok: false });
  });

  describe('migration text (AC-3, AC-4, AC-6: enforced by the database)', () => {
    const dir = `${__dirname}/../../../../supabase/migrations`;
    const find = (): string[] =>
      // newest definition first: later requirements (REQ-87) replace the function
      fs
        .readdirSync(dir)
        .sort()
        .reverse()
        .map((f) => fs.readFileSync(`${dir}/${f}`, 'utf8'))
        .filter((sql) => /function\s+public\.play_replacements\s*\(/i.test(sql));

    it('AC-6: a migration defines public.play_replacements as security definer checking team membership', () => {
      const files = find();
      expect(files.length).toBeGreaterThanOrEqual(1);
      const sql = files[0];
      expect(sql).toMatch(/security\s+definer/i);
      expect(sql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(sql).toMatch(/is_team_member\s*\(\s*p_team\s*\)/i);
    });

    it('AC-3: the function returns display names only (no ids, e-mail, charge)', () => {
      const sql = find()[0] ?? '';
      expect(sql).toMatch(/returns\s+table\s*\(\s*name\s+text\s*\)/i);
    });

    it('AC-6: execute is revoked from public and anon and granted to authenticated only', () => {
      const sql = find()[0] ?? '';
      expect(sql).toMatch(
        /revoke\s+all\s+on\s+function\s+public\.play_replacements\s*\(\s*uuid\s*,\s*date\s*\)\s+from\s+public\s*,\s*anon/i,
      );
      expect(sql).toMatch(
        /grant\s+execute\s+on\s+function\s+public\.play_replacements\s*\(\s*uuid\s*,\s*date\s*\)\s+to\s+authenticated/i,
      );
      expect(sql).not.toMatch(/to\s+anon/i);
    });

    it('AC-4: it reads the applications (taken-back ones are deleted rows) and adds no table policy', () => {
      const all = find()[0] ?? '';
      // only this function's own definition counts (a later migration may also alter tables elsewhere)
      const start = all.search(/function\s+public\.play_replacements\s*\(/i);
      const rest = all.slice(start);
      const next = rest.slice(1).search(/create\s+(or\s+replace\s+)?function/i);
      const sql = next === -1 ? rest : rest.slice(0, next + 1);
      expect(sql).toMatch(/replacement_offer_applications/);
      expect(sql).not.toMatch(/create\s+policy/i);
      expect(sql).not.toMatch(/alter\s+table/i);
    });
  });
});
