#!/usr/bin/env node
// Create, list and delete dummy users in the Supabase project the app points to.
// Needs Node 18+, no npm install. Run from the repository root:
//   node tools/test-users/seed-test-users.mjs create | list | delete
//
// The project URL and publishable key are read from app/.env (the same values the app uses).
// The SECRET key is needed to create users. It is never read from a file and never saved:
// type it at the hidden prompt, or set SUPABASE_SECRET_KEY for this one command only.
// This is a developer tool. Nothing in the app or in CI uses it.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const OUTPUT = join(HERE, 'test-users.local.json');

const USERS = [
  { key: 'anna', name: 'Anna (organizer)' },
  { key: 'boris', name: 'Boris (player)' },
  { key: 'cyril', name: 'Cyril (player)' },
  { key: 'dana', name: 'Dana (player)' },
  { key: 'emil', name: 'Emil (replacement)' },
  { key: 'filip', name: 'Filip (replacement)' },
].map((u, i) => ({
  ...u,
  username: `bt_${u.key}`, // profiles.username: 3-20 characters
  phone: `+1202555010${i + 1}`, // profile_private.phone: fictional 555-01xx number, matches ^\+?[0-9]{7,15}$
}));

function readEnvFile(path) {
  const out = {};
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const quoted = m[2].match(/^(["'])(.*)\1/);
    out[m[1]] = quoted ? quoted[2] : m[2].replace(/\s+#.*$/, '');
  }
  return out;
}

// Later sources win; real environment variables win over files.
// Only the two PUBLIC values are read from files. The secret key is never read from a file.
const env = {
  ...readEnvFile(join(ROOT, 'app/.env')),
  ...readEnvFile(join(ROOT, 'app/.env.local')),
  ...process.env,
};

const URL_ = (env.SUPABASE_URL || env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
let SECRET = process.env.SUPABASE_SECRET_KEY || '';
const PUBLISHABLE = env.SUPABASE_PUBLISHABLE_KEY || env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
const DOMAIN = env.TEST_USER_DOMAIN || 'example.com';
const emailFor = (u) => `bt.${u.key}@${DOMAIN}`;

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

// New sb_ keys go in "apikey" only; legacy JWT keys also need the Authorization header.
function headers(key) {
  const h = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return h;
}

async function call(method, path, key, body) {
  const res = await fetch(`${URL_}/auth/v1${path}`, {
    method,
    headers: headers(key),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text.slice(0, 200) }; }
  if (!res.ok) {
    const detail = data.msg || data.message || data.error_description || data.error || res.statusText;
    throw new Error(`${method} ${path.split('?')[0]} -> ${res.status}: ${detail}`);
  }
  return data;
}

async function allUsers() {
  const found = [];
  for (let page = 1; ; page++) {
    const { users = [] } = await call('GET', `/admin/users?page=${page}&per_page=200`, SECRET);
    if (users.length === 0) return found;
    found.push(...users);
  }
}

// Only accounts this script marked. app_metadata cannot be edited by the user.
const isTestUser = (u) => u.app_metadata?.is_test_user === true;

function password() {
  if (env.TEST_USER_PASSWORD) return env.TEST_USER_PASSWORD;
  if (existsSync(OUTPUT)) {
    const saved = JSON.parse(readFileSync(OUTPUT, 'utf8')).password;
    if (saved) return saved;
  }
  return `${randomBytes(9).toString('base64url')}aA1!`;
}

async function create() {
  const pass = password();
  // Saved first, so a half-finished run keeps the password it used.
  writeFileSync(
    OUTPUT,
    JSON.stringify({ project: URL_, password: pass, users: USERS.map((u) => ({ name: u.name, email: emailFor(u) })) }, null, 2) + '\n',
    { mode: 0o600 },
  );
  const existing = new Map((await allUsers()).map((u) => [u.email?.toLowerCase(), u]));
  let problems = 0;

  for (const user of USERS) {
    const email = emailFor(user);
    const current = existing.get(email.toLowerCase());
    try {
      if (current && !isTestUser(current)) {
        console.log(`skipped  ${email}  (exists and is not marked as a test user)`);
        problems++;
        continue;
      }
      const body = {
        password: pass,
        email_confirm: true,
        // Same metadata the app's registration sends (app/src/services/registration.ts). The
        // on_auth_user_created trigger rejects users without consent and copies username and phone
        // into public.profiles and public.profile_private.
        user_metadata: { display_name: user.name, consent: true, username: user.username, phone: user.phone },
        app_metadata: { is_test_user: true },
      };
      if (current) await call('PUT', `/admin/users/${current.id}`, SECRET, body);
      else await call('POST', '/admin/users', SECRET, { email, ...body });

      // Prove the account really works, the same way the app signs in.
      let check = 'login not checked (no publishable key in app/.env)';
      if (PUBLISHABLE) {
        await call('POST', '/token?grant_type=password', PUBLISHABLE, { email, password: pass });
        check = 'login OK';
      }
      console.log(`${current ? 'updated' : 'created'}  ${email}  ${check}`);
    } catch (e) {
      console.log(`FAILED   ${email}  ${e.message}`);
      problems++;
    }
  }
  console.log(`\nE-mails and the shared password are in ${OUTPUT}`);
  if (problems) process.exitCode = 1;
}

async function list() {
  const users = (await allUsers()).filter(isTestUser);
  for (const u of users) console.log(`${u.email}  ${u.user_metadata?.display_name ?? ''}  ${u.id}`);
  console.log(`${users.length} test user(s).`);
}

async function remove() {
  const users = (await allUsers()).filter(isTestUser);
  for (const u of users) {
    try {
      await call('DELETE', `/admin/users/${u.id}`, SECRET);
      console.log(`deleted  ${u.email}`);
    } catch (e) {
      // Usually a table references auth.users without ON DELETE CASCADE.
      console.log(`FAILED   ${u.email}  ${e.message}`);
      process.exitCode = 1;
    }
  }
  console.log(`${users.length} test user(s) processed.`);
}

function askHidden(question) {
  return new Promise((done) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    const write = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (text) => { if (!muted) write(text); }; // show the question, hide what is typed
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      done(answer.trim());
    });
    muted = true;
  });
}

const commands = { create, list, delete: remove };
const command = commands[process.argv[2]];
if (!command) fail('usage: seed-test-users.mjs create | list | delete');
if (!URL_) fail('Supabase URL not found. Fill in app/.env (EXPO_PUBLIC_SUPABASE_URL) first.');

console.log(`Supabase project: ${URL_}\n`);
if (!SECRET) {
  if (!process.stdin.isTTY) fail('No terminal for the secret key prompt. Set SUPABASE_SECRET_KEY for this one command.');
  SECRET = await askHidden('Supabase secret key (sb_secret_..., typing is hidden, nothing is saved): ');
}
if (!SECRET) fail('No secret key given.');
if (SECRET.startsWith('sb_publishable_')) fail('That is a publishable key. The secret key (sb_secret_...) is needed.');

await command().catch((e) => fail(e.cause ? `${e.message} (${e.cause.message})` : e.message));
