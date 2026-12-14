---
name: tijori
description: Answers questions about the user's own money from their Tijori ledger and makes small changes there. Use when the user asks about their spending, balances, accounts, budgets, bills, invoices, fixed deposits, investments, net worth, loans or Tijori, for example "how much did I spend on fuel this month", "what's my balance", "add 45 dirhams at the car wash", "make an invoice for Acme", "mark INV-2026-003 paid".
---

# Tijori

Tijori is the user's personal money ledger. Its data is sealed with a family passphrase. The `tijori` tools read and change it for this session only.

## Opening it

1. Call `tijori_connect` before any other Tijori tool, once per session.
2. A page opens on the user's computer. The first time ever, it asks for the Supabase project URL and publishable key. Then it asks the user to sign in with Google and type the family passphrase there.
3. Tell the user, in one line, to finish on that page. Never ask for the passphrase, the key or a password in the chat, and never repeat one if the user types it.
4. If `tijori_connect` answers that it is still waiting, wait for the user to say they are done, then call it again.
5. `tijori_status` says whether the session is open. `tijori_disconnect` closes it and forgets everything.

## Reading

- Start broad questions with `tijori_summary`.
- Use `tijori_spending` for totals by category, merchant, month or day. Pass dates as YYYY-MM-DD.
- Use `tijori_list_entries` to find specific payments. It returns at most 200 at a time: use `offset` for more, and say when a list is cut short.
- For wealth, use `tijori_net_worth` (net worth per currency and what it is made of), `tijori_list_deposits` (FDs and RDs with maturity), `tijori_list_investments` (mutual funds, SIPs, stocks), `tijori_list_assets` (property, gold and others), `tijori_list_loans` (EMIs) and `tijori_list_give_take` (money lent and borrowed).
- Keep currencies apart. Never add amounts of different currencies together.
- Amounts come back already formatted with their currency. Quote them as given.

## Changing

- The tools that change things are `tijori_add_entry`, `tijori_update_entry`, `tijori_set_budget`, `tijori_create_invoice` and `tijori_mark_invoice_paid`.
- Before calling one, say in one line what will change. When the user asked for exactly that change, go ahead in the same turn.
- Each change is written to the family's audit log, marked as done by Claude, and shows on the user's phones after their next sync.
- There is no tool that deletes. If the user wants something removed, say it is done from the Tijori app.
- To find an entry's id for `tijori_update_entry`, list entries first.

## When something fails

- Read the tool's error out to the user in plain words. It names what to fix, such as an account name that matched nothing.
- "Sign in again" means call `tijori_connect` again.
- A viewer of a family Tijori can read but not change. Say so if a change is refused for that reason.
