# Dummy test users

Creates six confirmed dummy accounts in the Supabase project the app points to, so you can sign in
as different members on your phone. It is a developer tool: the app and CI do not use it.

| E-mail (all `@example.com`) | Display name | Username |
|---|---|---|
| `bt.anna` | Anna (organizer) | `bt_anna` |
| `bt.boris` | Boris (player) | `bt_boris` |
| `bt.cyril` | Cyril (player) | `bt_cyril` |
| `bt.dana` | Dana (player) | `bt_dana` |
| `bt.emil` | Emil (replacement) | `bt_emil` |
| `bt.filip` | Filip (replacement) | `bt_filip` |

All six share one generated password. No e-mail is sent and `example.com` has no inboxes, so
password reset and magic links do not work for them. Phone numbers are fictional (`+1202555010x`).

## Use it
Run from the repository root. Needs Node 18 or newer. `app/.env` must already be filled in.

```powershell
node tools/test-users/seed-test-users.mjs create   # create or reset the users
node tools/test-users/seed-test-users.mjs list     # show them
node tools/test-users/seed-test-users.mjs delete   # remove them again
```

`create` asks for the Supabase **secret key** (`sb_secret_...`, from *Project Settings > API Keys*).
Typing is hidden and the key is **never saved**: not in `app/.env`, not in a file here. Alternatively
set it for one command only (`$env:SUPABASE_SECRET_KEY = "sb_secret_..."`, then
`Remove-Item Env:SUPABASE_SECRET_KEY` afterwards). Never paste it into a chat, an issue or a pull request.

Each user should report `login OK`: the script signs in as the user with the publishable key from
`app/.env`, the same way the app does. The shared password is written to
`tools/test-users/test-users.local.json` (git-ignored). Running `create` again keeps that password.

## Why the users carry consent, username and phone
The trigger `on_auth_user_created` (`supabase/migrations/20261204000000_req5_member_profiles.sql`)
rejects any new user without `consent` in the metadata (error "consent required") and copies
`username` and `phone` into `profiles` and `profile_private`. The script sends the same metadata as
`app/src/services/registration.ts`, so the dummy users get profile rows and a consent time equal to
the creation time. They are marked `app_metadata.is_test_user = true`; `list` and `delete` touch
only accounts with that mark, and `create` skips an existing account that does not have it.

The Supabase dashboard's "Create new user" cannot be used instead: its form has no metadata field,
so the trigger always refuses the user.

## Limits
- Accounts only. No teams, plays or payments are created for them.
- The accounts are real accounts in the project you point it at. Prefer a development project.
- `delete` also removes their profile rows (the foreign keys cascade). If you later add a table that
  references `auth.users` without `on delete cascade`, `delete` reports it and leaves that user.
