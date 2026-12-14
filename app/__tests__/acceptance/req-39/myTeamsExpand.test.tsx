import { StyleSheet } from 'react-native';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import type { TestInstance } from 'test-renderer';

import { backend, ME, SOMEONE_ELSE, team } from '../../helpers/teamsMock';

const APP_DIR = './src/app';

jest.mock('../../../src/lib/supabase', () => ({
  getSupabase: () => require('../../helpers/teamsMock').backend.client,
}));
jest.mock('@react-native-community/datetimepicker', () => require('../../helpers/teamsMock').pickerModule());

const USERNAMES: Record<string, string> = {
  [ME]: 'me_user',
  [SOMEONE_ELSE]: 'olivia',
  'user-3': 'Zoe',
  'user-4': 'adam',
  'user-5': 'Bruno',
};

beforeEach(() => {
  backend.reset();
  backend.state.usernames = { ...USERNAMES };
});

async function openMyTeams() {
  await renderRouter(APP_DIR, { initialUrl: '/my-teams' });
}

/** The "place/court" texts of the listed teams, top to bottom. Test data uses one-word places and 1-digit courts. */
function listedPlaces(): string[] {
  return screen
    .queryAllByText(/^\S+\/\S{1,2}$/, { hidden: true })
    .map((node) => String(node.props.children))
    .filter((text) => !/^[SW]\/\d{2}$/.test(text));
}

function press(placeCourt: string) {
  return fireEvent.press(screen.getByText(placeCourt, { hidden: true }));
}

function isBold(node: TestInstance): boolean {
  const weight = StyleSheet.flatten(node.props.style)?.fontWeight;
  return weight === 'bold' || (weight !== undefined && Number(weight) >= 700);
}

const NAMES = /^(me_user|olivia|Zoe|adam|Bruno)\b/;

/** Player usernames currently shown, top to bottom (each text starts with the username). */
function shownNames(): string[] {
  return screen
    .queryAllByText(NAMES, { hidden: true })
    .map((node) => String(node.props.children).match(NAMES)?.[1] ?? '');
}

function playerNode(username: string): TestInstance {
  return screen.getByText(new RegExp(`^${username}\\b`), { hidden: true });
}

const mine = (id: string, place: string, over: Partial<ReturnType<typeof team>> = {}) =>
  team({ id, place, court: '1', ...over });

describe('REQ-39: Sort My Teams and expand a team to show its players', () => {
  describe('ordering', () => {
    it('AC-1: teams are ordered by year, latest first', async () => {
      backend.seed(
        mine('t1', 'Alpha', { year: 2024 }),
        mine('t2', 'Bravo', { year: 2026 }),
        mine('t3', 'Charlie', { year: 2025 }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(listedPlaces()).toEqual(['Bravo/1', 'Charlie/1', 'Alpha/1']);
    });

    it('AC-1: within the same year, summer comes before winter', async () => {
      backend.seed(
        mine('t1', 'Alpha', { season: 'winter', year: 2026 }),
        mine('t2', 'Bravo', { season: 'summer', year: 2026 }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(listedPlaces()).toEqual(['Bravo/1', 'Alpha/1']);
    });

    it('AC-1: within the same year and season, Monday comes first', async () => {
      backend.seed(
        mine('t1', 'Alpha', { weekday: 5 }),
        mine('t2', 'Bravo', { weekday: 1 }),
        mine('t3', 'Charlie', { weekday: 3 }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(listedPlaces()).toEqual(['Bravo/1', 'Charlie/1', 'Alpha/1']);
    });

    it('AC-1: within the same year, season and weekday, the earlier start time comes first', async () => {
      backend.seed(
        mine('t1', 'Alpha', { start_time: '20:00:00', end_time: '21:00:00' }),
        mine('t2', 'Bravo', { start_time: '08:30:00', end_time: '09:30:00' }),
        mine('t3', 'Charlie', { start_time: '18:00:00', end_time: '19:00:00' }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(listedPlaces()).toEqual(['Bravo/1', 'Charlie/1', 'Alpha/1']);
    });

    it('AC-1: each level decides before the next one (year beats season, season beats weekday, weekday beats time)', async () => {
      backend.seed(
        // created newest first on purpose: creation date must not matter here
        mine('t1', 'Alpha', { year: 2025, season: 'summer', weekday: 1, start_time: '07:00:00', created_at: '2026-06-01T00:00:00.000Z' }),
        mine('t2', 'Bravo', { year: 2026, season: 'winter', weekday: 7, start_time: '22:00:00', created_at: '2026-05-01T00:00:00.000Z' }),
        mine('t3', 'Charlie', { year: 2026, season: 'summer', weekday: 7, start_time: '22:00:00', created_at: '2026-04-01T00:00:00.000Z' }),
        mine('t4', 'Delta', { year: 2026, season: 'summer', weekday: 2, start_time: '22:00:00', created_at: '2026-03-01T00:00:00.000Z' }),
        mine('t5', 'Echo', { year: 2026, season: 'summer', weekday: 2, start_time: '06:00:00', created_at: '2026-02-01T00:00:00.000Z' }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(listedPlaces()).toEqual(['Echo/1', 'Delta/1', 'Charlie/1', 'Bravo/1', 'Alpha/1']);
    });

    it('AC-2: teams equal in year, season, weekday and start time: the most recently created comes first', async () => {
      backend.seed(
        mine('t1', 'Alpha', { created_at: '2026-03-01T10:00:00.000Z' }),
        mine('t2', 'Bravo', { created_at: '2026-05-01T10:00:00.000Z' }),
        mine('t3', 'Charlie', { created_at: '2026-04-01T10:00:00.000Z' }),
        // not part of the tie: a later year, created long ago, still comes first
        mine('t4', 'Delta', { year: 2027, created_at: '2025-01-01T10:00:00.000Z' }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(listedPlaces()).toEqual(['Delta/1', 'Bravo/1', 'Charlie/1', 'Alpha/1']);
    });

    it('AC-2: creation date only breaks ties, it does not override the start time', async () => {
      backend.seed(
        mine('t1', 'Alpha', { start_time: '19:00:00', end_time: '20:00:00', created_at: '2026-09-01T10:00:00.000Z' }),
        mine('t2', 'Bravo', { start_time: '18:00:00', end_time: '19:00:00', created_at: '2026-01-01T10:00:00.000Z' }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(listedPlaces()).toEqual(['Bravo/1', 'Alpha/1']);
    });
  });

  describe('owned teams in bold', () => {
    it('AC-3: the text of a team I own is bold, the text of a team I only play in is not, in one list', async () => {
      backend.seed(
        mine('t1', 'Alpha', { weekday: 1 }), // I own it
        mine('t2', 'Bravo', { weekday: 2, owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, ME] }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(listedPlaces()).toEqual(['Alpha/1', 'Bravo/1']);
      expect(isBold(screen.getByText('Alpha/1', { hidden: true }))).toBe(true);
      expect(isBold(screen.getByText('Bravo/1', { hidden: true }))).toBe(false);
      // the other texts of the row follow the row (day of the week is a text of the row)
      expect(isBold(screen.getByText('Mon', { hidden: true }))).toBe(true);
      expect(isBold(screen.getByText('Tue', { hidden: true }))).toBe(false);
    });

    it('AC-3: no section headings such as "Owner" or "Player" separate the list', async () => {
      backend.seed(
        mine('t1', 'Alpha'),
        mine('t2', 'Bravo', { weekday: 2, owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, ME] }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(screen.queryByRole('header', { name: /^(owner|owners|player|players)$/i, hidden: true })).toBeNull();
      expect(screen.queryByText(/^(owner|owners|player|players|teams I own|other teams)$/i, { hidden: true })).toBeNull();
    });
  });

  describe('expand and collapse', () => {
    beforeEach(() => {
      backend.seed(
        mine('t1', 'Alpha', { weekday: 1, member_ids: [ME, 'user-3', 'user-4'] }), // I own it
        mine('t2', 'Bravo', {
          weekday: 2,
          owner_id: SOMEONE_ELSE,
          member_ids: [SOMEONE_ELSE, ME, 'user-5'],
        }),
      );
    });

    it('AC-4: when "My Teams" has just opened every team is collapsed and shows no player names', async () => {
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(shownNames()).toEqual([]);
      for (const name of ['me_user', 'olivia', 'Zoe', 'adam', 'Bruno']) {
        expect(screen.queryByText(new RegExp(name), { hidden: true })).toBeNull();
      }
    });

    it('AC-4: every team row is a button that reports it is collapsed', async () => {
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(screen.getAllByRole('button', { expanded: false, hidden: true })).toHaveLength(2);
      expect(screen.queryAllByRole('button', { expanded: true, hidden: true })).toHaveLength(0);
    });

    it('AC-5: tapping a collapsed team shows all its usernames, the owner first and in bold, the others in normal weight', async () => {
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      // owner first, then the other players (by username, case-insensitive)
      expect(await screen.findByText(/^me_user\b/, { hidden: true })).toBeTruthy();
      expect(shownNames()).toEqual(['me_user', 'adam', 'Zoe']);
      expect(isBold(playerNode('me_user'))).toBe(true);
      expect(isBold(playerNode('adam'))).toBe(false);
      expect(isBold(playerNode('Zoe'))).toBe(false);
    });

    it('AC-5: when someone else owns the team, that owner is listed first and in bold', async () => {
      await openMyTeams();
      await screen.findByText('Bravo/1', { hidden: true });
      await press('Bravo/1');
      expect(await screen.findByText(/^olivia\b/, { hidden: true })).toBeTruthy();
      expect(shownNames()).toEqual(['olivia', 'Bruno', 'me_user']);
      expect(isBold(playerNode('olivia'))).toBe(true);
      expect(isBold(playerNode('Bruno'))).toBe(false);
      expect(isBold(playerNode('me_user'))).toBe(false);
    });

    it('AC-5: only the tapped team expands; the other teams keep their state; the players of that team are requested', async () => {
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByText(/^adam\b/, { hidden: true });
      // Bravo's players are not shown
      expect(screen.queryByText(/^olivia\b/, { hidden: true })).toBeNull();
      expect(screen.queryByText(/^Bruno\b/, { hidden: true })).toBeNull();
      expect(screen.getAllByRole('button', { expanded: true, hidden: true })).toHaveLength(1);
      expect(screen.getAllByRole('button', { expanded: false, hidden: true })).toHaveLength(1);
      const calls = backend.rpc.mock.calls.filter(([name]) => name === 'team_players');
      expect(calls).toEqual([['team_players', { p_team: 't1' }]]);
    });

    it('AC-5: the player list tells who the owner is in words, not only by bold (accessibility)', async () => {
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByText(/^adam\b/, { hidden: true });
      expect(screen.queryAllByText(/owner/i, { hidden: true }).length).toBeGreaterThanOrEqual(1);
      // and "owner" is attached to the owner, not to a normal player
      expect(String(playerNode('me_user').props.children)).toMatch(/owner/i);
      expect(String(playerNode('adam').props.children)).not.toMatch(/owner/i);
    });

    it('AC-6: tapping an expanded team again hides its player list', async () => {
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByText(/^adam\b/, { hidden: true });
      await press('Alpha/1');
      expect(shownNames()).toEqual([]);
      expect(screen.queryAllByRole('button', { expanded: true, hidden: true })).toHaveLength(0);
      expect(screen.getAllByRole('button', { expanded: false, hidden: true })).toHaveLength(2);
    });

    it('AC-6: a team can be expanded again after it was collapsed', async () => {
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByText(/^adam\b/, { hidden: true });
      await press('Alpha/1');
      await press('Alpha/1');
      expect(await screen.findByText(/^adam\b/, { hidden: true })).toBeTruthy();
      expect(shownNames()).toEqual(['me_user', 'adam', 'Zoe']);
    });

    it('AC-6: when two teams are expanded both stay expanded', async () => {
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByText(/^adam\b/, { hidden: true });
      await press('Bravo/1');
      await screen.findByText(/^Bruno\b/, { hidden: true });
      expect(shownNames().sort()).toEqual(['Bruno', 'Zoe', 'adam', 'me_user', 'me_user', 'olivia'].sort());
      expect(screen.getAllByRole('button', { expanded: true, hidden: true })).toHaveLength(2);
      // collapsing one leaves the other open
      await press('Alpha/1');
      expect(screen.queryByText(/^adam\b/, { hidden: true })).toBeNull();
      expect(screen.getByText(/^Bruno\b/, { hidden: true })).toBeTruthy();
    });
  });

  describe('what is shown about players', () => {
    it('AC-7: only usernames are shown, no e-mail address and no user id', async () => {
      backend.seed(mine('t1', 'Alpha', { member_ids: [ME, SOMEONE_ELSE], weekday: 1 }));
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByText(/^olivia\b/, { hidden: true });
      expect(screen.queryByText(/@/, { hidden: true })).toBeNull();
      expect(screen.queryByText(new RegExp(SOMEONE_ELSE), { hidden: true })).toBeNull();
      expect(screen.queryByText(new RegExp(ME), { hidden: true })).toBeNull();
      expect(screen.queryByText(/t1/, { hidden: true })).toBeNull();
    });

    it('AC-7: the app asks the server for players with the team id only and never reads members/profiles tables directly', async () => {
      backend.seed(mine('t1', 'Alpha', { member_ids: [ME, SOMEONE_ELSE] }));
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByText(/^olivia\b/, { hidden: true });
      expect(backend.rpc).toHaveBeenCalledWith('team_players', { p_team: 't1' });
      // REQ-41 (replaces REQ-39 AC-7): the external players' names are read from their own table next to `teams`.
      // REQ-45: the one read of the member's own language (profile_private) is allowed.
      const tables = backend.from.mock.calls.map(([table]) => table).filter((t) => t !== 'profile_private');
      expect(tables.every((t) => t === 'teams' || t === 'team_external_players')).toBe(true);
      expect(tables).not.toContain('team_members');
      expect(tables).not.toContain('profiles');
    });

    it('AC-7: teams I do not belong to are never listed, so they cannot be expanded', async () => {
      backend.seed(
        mine('t1', 'Alpha'),
        mine('t2', 'Hidden', { owner_id: SOMEONE_ELSE, member_ids: [SOMEONE_ELSE, 'user-3'] }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      expect(listedPlaces()).toEqual(['Alpha/1']);
      expect(screen.queryByText('Hidden/1', { hidden: true })).toBeNull();
      expect(screen.getAllByRole('button', { expanded: false, hidden: true })).toHaveLength(1);
    });
  });

  describe('failure to load players', () => {
    beforeEach(() => {
      backend.seed(
        mine('t1', 'Alpha', { weekday: 1, member_ids: [ME, 'user-3'] }),
        mine('t2', 'Bravo', { weekday: 2, member_ids: [ME, 'user-4'] }),
      );
    });

    it('AC-8: a failed load shows a short friendly message and "Try again" in that row, without technical details', async () => {
      backend.state.playersFailFor = ['t1'];
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      const retry = await screen.findByRole('button', { name: 'Try again', hidden: true });
      expect(retry).toBeTruthy();
      expect(screen.queryByText(/Network request failed|internal|secret|XX000|TypeError/i, { hidden: true })).toBeNull();
      expect(shownNames()).toEqual([]);
      // a friendly message is shown next to the button (any text other than the team's own texts)
      expect(screen.getAllByText(/could not|couldn't|try again|problem|sorry/i, { hidden: true }).length).toBeGreaterThan(0);
    });

    it('AC-8: a server error (not only a network failure) also shows the friendly message without internal details', async () => {
      backend.state.playersFails = 'error';
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByRole('button', { name: 'Try again', hidden: true });
      expect(screen.queryByText(/internal|secret|XX000|players-secret-detail/i, { hidden: true })).toBeNull();
    });

    it('AC-8: the rest of the list keeps working when one team fails to load its players', async () => {
      backend.state.playersFailFor = ['t1'];
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByRole('button', { name: 'Try again', hidden: true });
      await press('Bravo/1');
      expect(await screen.findByText(/^adam\b/, { hidden: true })).toBeTruthy();
      expect(shownNames()).toEqual(['me_user', 'adam']);
      // the list itself shows no list-level error and the "Add Team" button still works
      expect(screen.queryByTestId('teams-error', { hidden: true })).toBeNull();
      expect(screen.getByRole('button', { name: 'Add Team', hidden: true })).toBeTruthy();
      expect(listedPlaces()).toEqual(['Alpha/1', 'Bravo/1']);
    });

    it('AC-8: "Try again" reloads the players of that team and then shows them', async () => {
      backend.state.playersFailFor = ['t1'];
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      const retry = await screen.findByRole('button', { name: 'Try again', hidden: true });
      const callsBefore = backend.rpc.mock.calls.filter(([n]) => n === 'team_players').length;

      backend.state.playersFailFor = [];
      await fireEvent.press(retry);
      expect(await screen.findByText(/^Zoe\b/, { hidden: true })).toBeTruthy();
      expect(shownNames()).toEqual(['me_user', 'Zoe']);
      expect(screen.queryByRole('button', { name: 'Try again', hidden: true })).toBeNull();
      const teamPlayersCalls = backend.rpc.mock.calls.filter(([n]) => n === 'team_players');
      expect(teamPlayersCalls.length).toBe(callsBefore + 1);
      expect(teamPlayersCalls[teamPlayersCalls.length - 1]).toEqual(['team_players', { p_team: 't1' }]);
    });

    it('AC-8: "Try again" that fails again keeps showing the friendly message', async () => {
      backend.state.playersFailFor = ['t1'];
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await fireEvent.press(await screen.findByRole('button', { name: 'Try again', hidden: true }));
      expect(await screen.findByRole('button', { name: 'Try again', hidden: true })).toBeTruthy();
      expect(shownNames()).toEqual([]);
    });
  });

  describe('leaving and returning', () => {
    it('AC-9: after leaving "My Teams" and returning, all teams are collapsed again and players load again on expand', async () => {
      backend.seed(
        mine('t1', 'Alpha', { weekday: 1, member_ids: [ME, 'user-3'] }),
        mine('t2', 'Bravo', { weekday: 2, member_ids: [ME, 'user-4'] }),
      );
      await openMyTeams();
      await screen.findByText('Alpha/1', { hidden: true });
      await press('Alpha/1');
      await screen.findByText(/^Zoe\b/, { hidden: true });
      await press('Bravo/1');
      await screen.findByText(/^adam\b/, { hidden: true });

      await fireEvent.press(screen.getByRole('tab', { name: 'My profile', hidden: true }));
      await fireEvent.press(screen.getByRole('tab', { name: 'My Teams', hidden: true }));

      await screen.findByText('Alpha/1', { hidden: true });
      expect(shownNames()).toEqual([]);
      expect(screen.queryAllByRole('button', { expanded: true, hidden: true })).toHaveLength(0);
      expect(screen.getAllByRole('button', { expanded: false, hidden: true })).toHaveLength(2);

      // and a team can be expanded again, showing its players
      await press('Alpha/1');
      expect(await screen.findByText(/^Zoe\b/, { hidden: true })).toBeTruthy();
    });
  });
});
