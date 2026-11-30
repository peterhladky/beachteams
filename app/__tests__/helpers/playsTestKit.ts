// Shared helpers for REQ-1 (plays list) tests. No network: Supabase is replaced by a fake
// chainable query builder that resolves to queued { data, error } results.

export type PlayRow = {
  id: string;
  starts_at: string;
  length_minutes: number;
  venue: string;
  court: string | null;
};

export const DAY_MS = 24 * 60 * 60 * 1000;

export function playRow(id: string, startsAt: Date, overrides: Partial<PlayRow> = {}): PlayRow {
  return {
    id,
    starts_at: startsAt.toISOString(),
    length_minutes: 90,
    venue: `Venue ${id}`,
    court: '3',
    ...overrides,
  };
}

type Result = { data: PlayRow[] | null; error: { message: string } | null };
type Step = () => Promise<Result>;

/** Fake Supabase client: `from(...)` returns a builder where every method chains and awaiting resolves. */
export function createPlaysClient() {
  const steps: Step[] = [];
  let last: Step = () => Promise.resolve({ data: [], error: null });
  const calls: { method: string; args: unknown[] }[] = [];

  const next = (): Promise<Result> => {
    const step = steps.shift() ?? last;
    last = step;
    return step();
  };

  const makeBuilder = (): object => {
    const builder: object = new Proxy(
      {},
      {
        get(_target, prop: string) {
          if (prop === 'then') {
            const p = next();
            return p.then.bind(p);
          }
          return (...args: unknown[]) => {
            calls.push({ method: prop, args });
            return builder;
          };
        },
      },
    );
    return builder;
  };

  const from = jest.fn((table: string) => {
    calls.push({ method: 'from', args: [table] });
    return makeBuilder();
  });

  return {
    client: { from },
    from,
    calls,
    /** Next load resolves with these rows. */
    respondWithRows(rows: PlayRow[]) {
      steps.push(() => Promise.resolve({ data: rows, error: null }));
    },
    /** Next load resolves with a Supabase-style error object. */
    respondWithError() {
      steps.push(() => Promise.resolve({ data: null, error: { message: 'boom' } }));
    },
    /** Next load rejects (e.g. no network / fetch failed). */
    respondWithNetworkFailure() {
      steps.push(() => Promise.reject(new TypeError('Network request failed')));
    },
    /** Next load never finishes (still loading). */
    respondWithPending() {
      steps.push(() => new Promise<Result>(() => {}));
    },
  };
}

/** Accepted renderings of a Date's local time, so tests do not hard-code one format. */
export function localTimeCandidates(date: Date): string[] {
  return [
    date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: false }),
    date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }),
    date.toLocaleTimeString(),
  ];
}

/** Accepted renderings of a Date's local calendar date. */
export function localDateCandidates(date: Date): string[] {
  return [
    date.toLocaleDateString(),
    date.toLocaleDateString([], { day: 'numeric', month: 'short' }),
    date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }),
    date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }),
    date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
    date.toLocaleDateString([], { dateStyle: 'medium' }),
    date.toLocaleDateString([], { dateStyle: 'full' }),
    date.toLocaleDateString([], { dateStyle: 'long' }),
  ];
}
