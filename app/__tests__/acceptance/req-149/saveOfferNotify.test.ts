import { saveOffer, type SaveOfferInput } from '../../../src/services/replacementOffers';

const mockRpc = jest.fn();
const mockInvoke = jest.fn();
jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => ({ rpc: mockRpc, functions: { invoke: mockInvoke } }),
}));

const INPUT: SaveOfferInput = {
  teamId: 't1',
  date: '2026-06-22',
  userIds: ['u1'],
  externalIds: [],
  charge: null,
  recipientIds: ['u-cand-1'],
};

beforeEach(() => {
  mockRpc.mockReset();
  mockInvoke.mockReset();
  mockRpc.mockResolvedValue({ data: 'offer-42', error: null });
  mockInvoke.mockResolvedValue({ data: null, error: null });
});

describe('REQ-149: saving an offer asks the server to notify the contacted players', () => {
  it('AC-1: after a successful save the function notify-offer is called once with the new offer id', async () => {
    const result = await saveOffer(INPUT);
    expect(result).toEqual({ ok: true });
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(mockInvoke).toHaveBeenCalledWith('notify-offer', { body: { offerId: 'offer-42' } });
  });

  it('AC-2: an offer without chosen recipients also asks for the notification (the server picks the players)', async () => {
    const result = await saveOffer({ ...INPUT, recipientIds: [] });
    expect(result).toEqual({ ok: true });
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(mockInvoke).toHaveBeenCalledWith('notify-offer', { body: { offerId: 'offer-42' } });
  });

  it('AC-5: the app sends only the offer id: no tokens, recipients, names or texts', async () => {
    await saveOffer(INPUT);
    const [, options] = mockInvoke.mock.calls[0] as [string, { body: Record<string, unknown> }];
    expect(Object.keys(options.body)).toEqual(['offerId']);
  });

  it('AC-6: the app sends no screen or data for the tap (only the offer id goes to the server)', async () => {
    await saveOffer(INPUT);
    expect(JSON.stringify(mockInvoke.mock.calls[0])).not.toMatch(/screen|route|url|data/i);
  });

  it('AC-7: when the call rejects, the offer is still saved with the same result', async () => {
    mockInvoke.mockRejectedValue(new TypeError('Network request failed'));
    await expect(saveOffer(INPUT)).resolves.toEqual({ ok: true });
    await Promise.resolve();
  });

  it('AC-7: when the call throws at once, the offer is still saved with the same result', async () => {
    mockInvoke.mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(saveOffer(INPUT)).resolves.toEqual({ ok: true });
  });

  it('AC-7: when the function answers with an error, the result is still ok', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: { message: 'push service not reachable' } });
    await expect(saveOffer(INPUT)).resolves.toEqual({ ok: true });
  });

  it('AC-7: the result does not wait for the notification (a call that never finishes does not block saving)', async () => {
    mockInvoke.mockReturnValue(new Promise(() => {}));
    await expect(saveOffer(INPUT)).resolves.toEqual({ ok: true });
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });

  it('AC-7: when saving fails, nothing is sent', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'internal', code: 'XX000' } });
    await expect(saveOffer(INPUT)).resolves.toEqual({ ok: false, reason: 'failed' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('AC-7: when saving is a duplicate, nothing is sent', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'dup', code: '23505' } });
    await expect(saveOffer(INPUT)).resolves.toEqual({ ok: false, reason: 'duplicate' });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('AC-7: when the server returns no offer id, nothing is sent but the save is still ok', async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await expect(saveOffer(INPUT)).resolves.toEqual({ ok: true });
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});
