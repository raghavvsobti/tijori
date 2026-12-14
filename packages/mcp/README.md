# Tijori for Claude (MCP server)

Lets a Claude session read your Tijori and do small jobs in it: "what did I spend on fuel this month", "add 45 dirhams at the car wash", "make an invoice for Acme for 12,000".

It runs on your own computer. Each new Claude session asks you to sign in with Google and type your family passphrase on a page that this server opens on your computer. The passphrase is never typed into the chat and never reaches Claude. Nothing is saved to disk: when the session ends, the passphrase, the key and the data are gone.

Everything Claude changes is written to the family's audit log, marked "Claude". Claude's reads are logged too. There is no tool that deletes.

## Set up, once

1. You need Node 20 or newer, and this repository on your computer.

2. In Supabase, open Authentication, URL Configuration, and add this to Redirect URLs:

   ```
   http://127.0.0.1:8787/callback
   ```

3. Run `supabase/schema.sql` again in the Supabase SQL editor if you have not since the audit log was added. It is safe to run again.

4. Tell Claude about the server. Use your project URL and your publishable key, the same two the app uses. Never the secret or service_role key.

   Claude Code:

   ```
   claude mcp add tijori \
     --env TIJORI_SUPABASE_URL=https://YOUR-PROJECT.supabase.co \
     --env TIJORI_SUPABASE_KEY=sb_publishable_YOUR_KEY \
     -- node /full/path/to/tijori/packages/mcp/dist/tijori-mcp.mjs
   ```

   Claude Desktop, in `claude_desktop_config.json`:

   ```json
   {
     "mcpServers": {
       "tijori": {
         "command": "node",
         "args": ["/full/path/to/tijori/packages/mcp/dist/tijori-mcp.mjs"],
         "env": {
           "TIJORI_SUPABASE_URL": "https://YOUR-PROJECT.supabase.co",
           "TIJORI_SUPABASE_KEY": "sb_publishable_YOUR_KEY"
         }
       }
     }
   }
   ```

## Use

Ask Claude something about your money. It calls `tijori_connect`, your browser opens `http://127.0.0.1:8787/`, you sign in and type the passphrase, and Claude carries on. Do this once per session.

| Tool | What it does |
| --- | --- |
| `tijori_connect`, `tijori_status`, `tijori_disconnect` | Open, check and close the session |
| `tijori_summary` | Balances, this month, budgets, unpaid invoices |
| `tijori_list_accounts` | Accounts and balances |
| `tijori_list_entries` | Entries, filtered, 200 a page |
| `tijori_spending` | Spending by category, merchant, month or day |
| `tijori_list_budgets`, `tijori_list_categories`, `tijori_list_invoices` | What the names say |
| `tijori_add_entry` | Adds an expense or income |
| `tijori_update_entry` | Changes category, merchant or note |
| `tijori_set_budget` | Sets a monthly budget |
| `tijori_create_invoice` | Makes an invoice with the country's tax |
| `tijori_mark_invoice_paid` | Marks an invoice paid or unpaid |

## Good to know

- It works in Claude Code and Claude Desktop, where Claude can start a program on your computer. It does not work in claude.ai in a browser or on a phone: a hosted server would have to hold your passphrase.
- Port 8787 is in use? Set `TIJORI_MCP_PORT` to another number, and put that number in the Supabase redirect URL too.
- A viewer of a family Tijori can read through Claude, not change.
- After changing code in `packages/mcp/src`, run `pnpm build:mcp` to rebuild `dist/tijori-mcp.mjs`.
