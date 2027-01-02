// SQL and the Edge Function cannot run in jest. These tests read the files and check the rules the design fixes
// (docs/design/REQ-149.md). Recipient logic is still reviewed by a human against REQ-81.
declare const __dirname: string;
const fs = require('fs') as {
  readdirSync(dir: string): string[];
  readFileSync(file: string, encoding: string): string;
  existsSync(file: string): boolean;
};

const ROOT = `${__dirname}/../../../../`;

function migrationWith(marker: RegExp): string {
  const dir = `${ROOT}supabase/migrations`;
  return fs
    .readdirSync(dir)
    .sort()
    .map((f) => fs.readFileSync(`${dir}/${f}`, 'utf8'))
    .filter((sql) => marker.test(sql))
    .join('\n');
}

const sql = () => migrationWith(/offer_push_targets/i);
const functionPath = `${ROOT}supabase/functions/notify-offer/index.ts`;
const fn = () => (fs.existsSync(functionPath) ? fs.readFileSync(functionPath, 'utf8') : '');

describe('REQ-149: server side of the notification (files)', () => {
  it('AC-1: a migration adds offer_push_targets(p_offer, p_caller) returning token, language and the offer data', () => {
    const text = sql();
    expect(text).toMatch(/create\s+(or\s+replace\s+)?function\s+public\.offer_push_targets\s*\(/i);
    for (const column of ['token', 'language', 'play_date', 'start_time', 'place', 'court']) {
      expect(text).toMatch(new RegExp(`\\b${column}\\b`, 'i'));
    }
    expect(text).toMatch(/push_tokens/i);
  });

  it('AC-2: with no recipients listed the targets are every confirmed member outside the team', () => {
    const text = sql();
    expect(text).toMatch(/replacement_offer_recipients/i);
    expect(text).toMatch(/email_confirmed_at\s+is\s+not\s+null/i);
    expect(text).toMatch(/team_members/i);
  });

  it('AC-5: the creator and the team owner are excluded', () => {
    const text = sql();
    expect(text).toMatch(/p\.id\s*<>\s*o\.created_by/i);
    expect(text).toMatch(/owner_id\s*<>\s*p\.id/i);
  });

  it('AC-5: only the creator of the offer can trigger it, once per offer', () => {
    const text = sql();
    expect(text).toMatch(/push_sent_at/i);
    expect(text).toMatch(/created_by\s*=\s*p_caller/i);
  });

  it('AC-8: a service-only function delete_push_tokens removes tokens', () => {
    const text = migrationWith(/delete_push_tokens/i);
    expect(text).toMatch(/create\s+(or\s+replace\s+)?function\s+public\.delete_push_tokens\s*\(/i);
    expect(text).toMatch(/delete\s+from\s+public\.push_tokens/i);
  });

  it('Privacy: both new functions are security definer, with search_path set, and only service_role may run them', () => {
    const text = sql();
    expect(text.match(/security\s+definer/gi)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(text).toMatch(/set\s+search_path\s*=\s*''/i);
    expect(text).toMatch(/revoke\s+all\s+on\s+function\s+public\.offer_push_targets[^;]*from\s+public[^;]*anon[^;]*authenticated/i);
    expect(text).toMatch(/grant\s+execute\s+on\s+function\s+public\.offer_push_targets[^;]*to\s+service_role/i);
    expect(text).toMatch(/revoke\s+all\s+on\s+function\s+public\.delete_push_tokens[^;]*from\s+public[^;]*anon[^;]*authenticated/i);
    expect(text).toMatch(/grant\s+execute\s+on\s+function\s+public\.delete_push_tokens[^;]*to\s+service_role/i);
    expect(text).not.toMatch(/grant\s+execute[^;]*\bto\s+(anon|authenticated|public)\b/i);
  });

  it('AC-5: the migration is additive (no drop of tables or columns)', () => {
    const text = sql();
    expect(text).toMatch(/add\s+column\s+push_sent_at/i);
    expect(text).not.toMatch(/drop\s+(table|column)/i);
  });

  it('AC-6: the Edge Function sends no data or screen with the push, so a tap just opens the app', () => {
    const text = fn();
    expect(text).toMatch(/exp\.host\/--\/api\/v2\/push\/send/);
    expect(text).not.toMatch(/\bdata\s*:/);
    expect(text).not.toMatch(/\burl\s*:|\bscreen\s*:|\broute\s*:/);
  });

  it('AC-8: the Edge Function deletes tokens the push service reports as DeviceNotRegistered', () => {
    const text = fn();
    expect(text).toMatch(/DeviceNotRegistered/);
    expect(text).toMatch(/delete_push_tokens/);
  });

  it('AC-1: the Edge Function checks the caller and uses the text builder', () => {
    const text = fn();
    expect(text).toMatch(/getUser/);
    expect(text).toMatch(/offer_push_targets/);
    expect(text).toMatch(/buildOfferPushText/);
  });

  it('Security: no key or token value is written in the function file; the key comes from the environment', () => {
    const text = fn();
    expect(text).toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/);
    expect(text).not.toMatch(/ExponentPushToken\[/);
  });
});
