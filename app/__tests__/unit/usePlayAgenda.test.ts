import { act, renderHook, waitFor } from '@testing-library/react-native';

import { usePlayAgenda } from '../../src/hooks/usePlayAgenda';
import { listPlays } from '../../src/services/plays';

jest.mock('../../src/services/plays', () => ({ listPlays: jest.fn() }));

const mockList = listPlays as jest.Mock;
const play = (date: string, startTime: string) => ({
  teamId: 't',
  date,
  place: 'Alpha',
  court: '1',
  startTime,
  endTime: '23:00',
  asReplacement: false,
});

beforeEach(() => {
  mockList.mockReset();
  mockList.mockResolvedValue({ ok: true, plays: [] });
});

describe('usePlayAgenda', () => {
  it('loads the start month first, then adds months at either end, sorted by start time', async () => {
    mockList.mockResolvedValueOnce({ ok: true, plays: [play('2026-06-15', '20:00'), play('2026-06-15', '09:00')] });
    const { result } = await renderHook(() => usePlayAgenda('2026-06-15'));
    await waitFor(() => expect(result.current.days).toHaveLength(30));
    expect(mockList).toHaveBeenCalledWith(2026, 6);
    expect(result.current.days[14].plays.map((p) => p.startTime)).toEqual(['09:00', '20:00']);

    await act(async () => result.current.loadLater());
    await act(async () => result.current.loadEarlier());
    expect(mockList.mock.calls.map(([y, m]) => [y, m])).toEqual([
      [2026, 6],
      [2026, 7],
      [2026, 5],
    ]);
    expect(result.current.days).toHaveLength(31 + 30 + 31);
    expect(result.current.days[0].date).toBe('2026-05-01');
  });

  it('keeps the days after a failed month and repeats exactly that month on retry', async () => {
    const { result } = await renderHook(() => usePlayAgenda('2026-12-10'));
    await waitFor(() => expect(result.current.days).toHaveLength(31));
    mockList.mockResolvedValueOnce({ ok: false });
    await act(async () => result.current.loadLater());
    expect(result.current.error).toBe('later');
    expect(result.current.days).toHaveLength(31);

    await act(async () => result.current.loadLater()); // blocked until "Try again"
    expect(mockList).toHaveBeenCalledTimes(2);

    await act(async () => result.current.retry());
    expect(mockList).toHaveBeenLastCalledWith(2027, 1);
    expect(result.current.error).toBeNull();
    expect(result.current.days).toHaveLength(62);
  });

  it('does not request anything for a seeded start month', async () => {
    const { result } = await renderHook(() => usePlayAgenda('2026-06-15', [play('2026-06-02', '10:00')]));
    expect(result.current.days).toHaveLength(30);
    expect(result.current.days[1].plays).toHaveLength(1);
    expect(mockList).not.toHaveBeenCalled();
  });
});
