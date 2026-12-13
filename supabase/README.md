# Family sync setup

Tijori syncs through your own free Supabase project. Set it up once. Every phone then signs in with Google.

## 1. Project

1. Make a free project at supabase.com.
2. Open SQL Editor. Paste all of `schema.sql` and run it. Running it again later is safe.

## 2. Google sign-in

1. In Google Cloud Console, make an OAuth client of type "Web application".
2. Add this authorized redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`.
3. In Supabase, Authentication, Sign In / Providers, turn on Google. Paste the client ID and secret.
4. In Authentication, URL Configuration, add `tijori://cloud` to the redirect URLs.

## 3. First phone

1. In Tijori: Settings, Family sync, Set up new.
2. Paste the project URL and the anon key from Project Settings, API.
3. Continue with Google, then Start a family Tijori. Pick a passphrase of 8 or more letters. Write it down.

## 4. More phones

- Your own phone: Family sync, Add another phone of yours. Send the code to that phone, sign in with the same Google account, type the passphrase.
- Family: Family sync, Make an invite code (Can edit or Can view). Each code works once, for 7 days. Tell the passphrase in person.

## What the server holds

- Who belongs to which family Tijori, and their role.
- Sealed rows (AES-256-GCM, done on the phone). The key is made on the phone and locked with the passphrase (PBKDF2-SHA256, 60,000 rounds). The server never gets the passphrase or the key.
- Row rules (RLS) let a person reach only a Tijori they belong to. Viewers read. Owners and members write. Only the owner invites, changes roles or removes people.

## What stays on each phone

App lock, look, alerts, SMS scan state, broker keys, saved files (docs, receipts, reports) and price caches.

## Limits

- Lost passphrase: the cloud copy cannot be opened. Data on your phones stays.
- When two phones change the same item before syncing, the one that synced first wins.
- Messages waiting for review and the activity log stay on the phone that got them.

## Following someone (one way)

For a parent whose money you look after, without them seeing yours.

1. On their phone: Family sync, sign in with their Google, Start a family Tijori with their own passphrase.
2. There: Make an invite code, Can edit (you may log and fix entries for them) or Can view.
3. On your phone: Family sync, Follow someone. Their name, the code, their passphrase.

Their accounts and entries come to your phone under their name. Pick Me, their name or All at the top of each page. New entries from their phone alert you. Your data never goes to their Tijori: you are a member of theirs, they are not a member of yours.

Changing `schema.sql`? Run the whole file again in SQL Editor. It is safe to run more than once.
