// No Node type definitions are installed, so the two Node features used are declared here.
declare const __dirname: string;
const fs = require('fs') as {
  readdirSync(dir: string): string[];
  readFileSync(file: string, encoding: string): string;
};

const mockRpc = jest.fn();
jest.mock('../../../src/lib/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));

import { cancelOffer, listCancellableOffers, listMyReplacementOffers } from '../../../src/services/replacementOffers';

beforeEach(() => {
  mockRpc.mockReset();
});

describe('REQ-87: Cancel a replacement offer (service and database functions)', () => {
  it('AC-3: cancelOffer calls cancel_replacement_offer with the offer and the note', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    expect(await cancelOffer('o1', 'Rain, sorry')).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('cancel_replacement_offer', { p_offer: 'o1', p_note: 'Rain, sorry' });
  });

  it('AC-3: no note is sent as null', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    expect(await cancelOffer('o1', null)).toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledWith('cancel_replacement_offer', { p_offer: 'o1', p_note: null });
  });

  it('AC-4: an error result or a thrown error is { ok: false } without any server text', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'not allowed secret-detail', code: 'XX000' } });
    expect(await cancelOffer('o1', null)).toEqual({ ok: false });
    mockRpc.mockRejectedValue(new TypeError('Network request failed'));
    expect(await cancelOffer('o1', null)).toEqual({ ok: false });
  });

  it('AC-1: listCancellableOffers calls play_cancellable_offers with team and date and maps the rows', async () => {
    mockRpc.mockResolvedValue({
      data: [
        { offer_id: 'o1', player_names: 'Mia Member, Zoe Extern' },
        { offer_id: 'o2', player_names: 'Pat Payer' },
      ],
      error: null,
    });
    const result = await listCancellableOffers('t1', '2026-06-22');
    expect(mockRpc).toHaveBeenCalledWith('play_cancellable_offers', { p_team: 't1', p_play_date: '2026-06-22' });
    expect(result).toEqual({
      ok: true,
      offers: [
        { id: 'o1', playerNames: 'Mia Member, Zoe Extern' },
        { id: 'o2', playerNames: 'Pat Payer' },
      ],
    });
  });

  it('AC-1: an empty result is ok with no offers; an error or a thrown error is { ok: false }', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    expect(await listCancellableOffers('t1', '2026-06-22')).toEqual({ ok: true, offers: [] });
    mockRpc.mockResolvedValue({ data: null, error: { message: 'boom', code: 'XX000' } });
    expect(await listCancellableOffers('t1', '2026-06-22')).toEqual({ ok: false });
    mockRpc.mockRejectedValue(new TypeError('Network request failed'));
    expect(await listCancellableOffers('t1', '2026-06-22')).toEqual({ ok: false });
  });

  it('AC-5: listMyReplacementOffers maps cancelled and cancel_note; missing fields mean "not cancelled, no note"', async () => {
    const base = {
      play_date: '2026-06-22',
      charge: null,
      season: 'summer',
      year: 2026,
      place: 'Alpha',
      court: '3',
      start_time: '18:00:00',
      end_time: '20:00:00',
      players: [],
      places_total: 2,
      places_taken: 1,
      i_hold_place: true,
    };
    mockRpc.mockResolvedValue({
      data: [
        { ...base, offer_id: 'c', cancelled: true, cancel_note: 'Sorry' },
        { ...base, offer_id: 'n', cancelled: false, cancel_note: null },
        { ...base, offer_id: 'old' },
      ],
      error: null,
    });
    const result = await listMyReplacementOffers();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byId = Object.fromEntries(result.offers.map((o) => [o.id, o]));
    expect(byId.c).toEqual(expect.objectContaining({ cancelled: true, cancelNote: 'Sorry' }));
    expect(byId.n).toEqual(expect.objectContaining({ cancelled: false, cancelNote: null }));
    expect(byId.old).toEqual(expect.objectContaining({ cancelled: false, cancelNote: null }));
  });

  describe('migration text (AC-1, AC-3, AC-5..AC-8: enforced by the database; the three-account check is manual)', () => {
    const dir = `${__dirname}/../../../../supabase/migrations`;
    const all = (): string[] => fs.readdirSync(dir).map((f) => fs.readFileSync(`${dir}/${f}`, 'utf8'));
    const cancelSql = (): string => {
      const files = all().filter((sql) => /function\s+public\.cancel_replacement_offer\s*\(/i.test(sql));
      expect(files).toHaveLength(1);
      return files[0];
    };

    it('AC-1/AC-3: cancel_replacement_offer is security definer, only for the creator or team owner, locks the row and rejects past plays and a second cancel', () => {
      const sql = cancelSql();
      expect(sql).toMatch(/security\s+definer/i);
      expect(sql).toMatch(/set\s+search_path\s*=\s*''/i);
      expect(sql).toMatch(/created_by\s*=/i);
      expect(sql).toMatch(/is_team_owner/i);
      expect(sql).toMatch(/for\s+update/i);
      expect(sql).toMatch(/cancelled_at\s+is\s+not\s+null/i);
      expect(sql).toMatch(/play_date\s*</i);
      expect(sql).toMatch(/200/);
    });

    it('AC-1/AC-3: cancel_replacement_offer is not executable by anon or public, only by authenticated', () => {
      const sql = cancelSql();
      expect(sql).toMatch(/revoke\s+all\s+on\s+function\s+public\.cancel_replacement_offer[^;]*from\s+public\s*,\s*anon/i);
      expect(sql).toMatch(/grant\s+execute\s+on\s+function\s+public\.cancel_replacement_offer[^;]*to\s+authenticated/i);
      expect(sql).not.toMatch(/grant\s+execute\s+on\s+function\s+public\.cancel_replacement_offer[^;]*to\s+(anon|public)/i);
    });

    it('AC-1: play_cancellable_offers exists, is security definer and is not executable by anon', () => {
      const files = all().filter((sql) => /function\s+public\.play_cancellable_offers\s*\(/i.test(sql));
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(/security\s+definer/i);
      expect(files[0]).toMatch(/revoke\s+all\s+on\s+function\s+public\.play_cancellable_offers[^;]*from\s+public\s*,\s*anon/i);
      expect(files[0]).toMatch(/cancelled_at\s+is\s+null/i);
    });

    it('AC-5: the offer stores the time of cancelling and a note of at most 200 characters', () => {
      const sql = cancelSql();
      expect(sql).toMatch(/cancelled_at\s+timestamptz/i);
      expect(sql).toMatch(/cancel_note\s+text/i);
      expect(sql).toMatch(/char_length\s*\(\s*cancel_note\s*\)[^)]*200/i);
    });

    it('AC-8: the unique indexes that keep a player in one offer only count players of offers that are not cancelled', () => {
      const sql = cancelSql();
      expect(sql).toMatch(/replacement_offer_players[\s\S]*add\s+column\s+cancelled\s+boolean\s+not\s+null\s+default\s+false/i);
      expect(sql).toMatch(/create\s+unique\s+index\s+rop_user_key[\s\S]*?not\s+cancelled/i);
      expect(sql).toMatch(/create\s+unique\s+index\s+rop_ext_key[\s\S]*?not\s+cancelled/i);
      expect(sql).toMatch(/update\s+public\.replacement_offer_players\s+set\s+cancelled\s*=\s*true/i);
    });

    it('AC-5/AC-6: my_replacement_offers returns cancelled and cancel_note and shows a cancelled offer only to members who hold a place', () => {
      const sql = cancelSql();
      expect(sql).toMatch(/function\s+public\.my_replacement_offers\s*\(/i);
      expect(sql).toMatch(/cancelled\s+boolean/i);
      expect(sql).toMatch(/cancel_note\s+text/i);
      expect(sql).toMatch(/i_hold_place/i);
    });

    it('AC-7: the play pop-up and the Play calendar ignore places of a cancelled offer', () => {
      const sql = cancelSql();
      expect(sql).toMatch(/function\s+public\.play_replacements\s*\(/i);
      expect(sql).toMatch(/function\s+public\.my_plays\s*\(/i);
      expect(sql).toMatch(/function\s+public\.holds_replacement_place\s*\(/i);
      expect((sql.match(/cancelled_at\s+is\s+null/gi) ?? []).length).toBeGreaterThanOrEqual(5);
    });

    it('AC-8: replacement_offer_player list counts only players of offers that are not cancelled as "in an offer"', () => {
      const sql = cancelSql();
      expect(sql).toMatch(/function\s+public\.replacement_offer_players\s*\(/i);
      expect(sql).toMatch(/cancelled\s*=\s*false|not\s+\w+\.cancelled/i);
    });
  });
});
