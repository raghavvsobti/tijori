# Tijori for Claude

Ask Claude about your money in Tijori, or have it make small changes: "what did I spend on fuel this month", "add 45 dirhams at the car wash under Fuel", "make an invoice for Acme for 12,000".

## First time

1. Install this plugin in the Claude desktop app, then quit Claude with Cmd+Q and open it again.
2. In Supabase, Authentication, URL Configuration, add `http://127.0.0.1:8787/callback` to the Redirect URLs.
3. Run `supabase/schema.sql` again in the Supabase SQL editor, if you have not since the audit log was added. It deletes nothing.
4. Ask Claude something about your money. A page opens in your browser. Paste your Supabase project URL and publishable key once (the same two as in the Tijori app), then sign in with Google and type your family passphrase.

## Each session

Claude asks you to sign in and type the passphrase again. Nothing is kept on your computer except the project URL and publishable key, which are public. The passphrase never goes into the chat.

## Safety

- Every change Claude makes, and every time it reads, goes into your family's audit log, marked "Claude".
- Claude cannot delete anything through this plugin.
- Needs Node.js 20 or newer on your Mac.
