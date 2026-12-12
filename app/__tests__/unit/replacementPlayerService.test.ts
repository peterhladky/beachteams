// Developer unit tests for the REQ-83 amendment (AC-9 to AC-12 in issue #83): replacement players who are not in the team.
// Not Test Designer acceptance tests (HARD-RULES 4): they live in unit/ and may be replaced by acceptance tests later.
// No Node type definitions are installed, so the two Node features used are declared here.
declare const __dirname: string;
const fs = require('fs') as {
  readdirSync(dir: string): string[];
  readFileSync(file: string, encoding: string): string;
};

const mockRpc = jest.fn();
jest.mock('../../src/lib/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));

import { listPlayNames, listPlays } from '../../src/services/plays';

beforeEach(() => {
  mockRpc.mockReset();
});

/** The one migration that defines the function, from `create ... function` to the closing `$$;`. */
function functionSql(name: string): string {
  const dir = `${__dirname}/../../../supabase/migrations`;
  const start = new RegExp(`create\\s+(or\\s+replace\\s+)?function\\s+public\\.${name}\\s*\\(`, 'i');
  const latest = fs
    .readdirSync(dir)
    .sort()
    .map((f) => fs.readFileSync(`${dir}/${f}`, 'utf8'))
    .filter((sql) => start.test(sql))
    .pop();
  if (!latest) return '';
  const body = latest.slice(latest.search(start));
  return body.slice(0, body.search(/end \$\$;|\n\$\$;/));
}

describe('REQ-83: replacement player access (service and database functions)', () => {
  it('AC-9: listPlays marks a play that is mine only as a replacement', async () => {
    const row = { play_date: '2026-06-22', team_id: 't1', place: 'Alpha', court: '3', start_time: '18:00:00', end_time: '19:00:00' };
    mockRpc.mockResolvedValue({ data: [{ ...row, as_replacement: true }, { ...row, as_replacement: false }], error: null });
    const result = await listPlays(2026, 6);
    expect(result.ok && result.plays.map((p) => p.asReplacement ?? false)).toEqual([true, false]);
  });

  it('AC-10: listPlayNames sends the play date only for a replacement player', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    await listPlayNames('t1', '2026-06-22');
    expect(mockRpc).toHaveBeenLastCalledWith('play_player_names', { p_team: 't1', p_play_date: '2026-06-22' });
    await listPlayNames('t1');
    expect(mockRpc).toHaveBeenLastCalledWith('play_player_names', { p_team: 't1' });
  });

  it.each(['play_player_names', 'play_replacements'])(
    'AC-6, AC-10: %s answers only members or the holder of a place for that team and date',
    (name) => {
      expect(functionSql(name)).toMatch(
        /if not \(public\.is_team_member\(p_team\) or public\.holds_replacement_place\(p_team, p_play_date\)\) then return;/i,
      );
    },
  );

  it('AC-6, AC-12: holding a place means my own application for exactly that team and date', () => {
    const sql = functionSql('holds_replacement_place');
    expect(sql).toMatch(/o\.team_id\s*=\s*p_team/i);
    expect(sql).toMatch(/o\.play_date\s*=\s*p_play_date/i);
    expect(sql).toMatch(/a\.user_id\s*=\s*\(select auth\.uid\(\)\)/i);
  });
});
