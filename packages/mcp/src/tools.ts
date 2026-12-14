import { Book, BookError, type Rec } from './book';

/** What a tool needs from the live connection. Tests give it a fake. */
export interface Live {
  book: () => Book;
  /** Seals and saves rows to the family Tijori. */
  save: (recs: readonly Rec[]) => Promise<void>;
  /** Notes in the family's audit log that Claude read something. */
  noteRead: (tool: string) => void;
  newId: (prefix: string) => string;
  /** Fetches what other devices changed since the last look. */
  refresh: () => Promise<void>;
}

type Schema = { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties: false };
export interface Tool {
  name: string;
  description: string;
  inputSchema: Schema;
  /** True for tools that change the Tijori. */
  writes: boolean;
  run: (live: Live, args: Record<string, unknown>) => Promise<unknown> | unknown;
}

const obj = (properties: Record<string, unknown>, required: string[] = []): Schema => ({ type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false });
const str = (description: string) => ({ type: 'string', description });
const num = (description: string) => ({ type: 'number', description });
const DATE = 'A date as YYYY-MM-DD.';

const write = (name: string, description: string, inputSchema: Schema, make: (b: Book, a: never, live: Live) => { recs: Rec[]; said: string }): Tool => ({
  name,
  description: `${description} This changes the family Tijori and is written to its audit log as done by Claude.`,
  inputSchema,
  writes: true,
  run: async (live, args) => {
    await live.refresh();
    const { recs, said } = make(live.book(), args as never, live);
    await live.save(recs);
    live.book().apply(recs);
    return said;
  },
});
const read = (name: string, description: string, inputSchema: Schema, get: (b: Book, a: never) => unknown): Tool => ({
  name,
  description,
  inputSchema,
  writes: false,
  run: async (live, args) => {
    await live.refresh();
    live.noteRead(name);
    return get(live.book(), args as never);
  },
});

/** Everything Claude can do in a Tijori. There is no tool that deletes. */
export const TOOLS: Tool[] = [
  read('tijori_summary', 'A quick picture of the money: each account and its balance, what was spent and earned this month, budgets, unpaid invoices and net worth. Start here.', obj({}), (b) => b.summary()),
  read('tijori_list_accounts', 'Every account (bank, card, cash) with its balance.', obj({}), (b) => b.listAccounts()),
  read(
    'tijori_list_entries',
    'Entries in the ledger, newest first. Filter by dates, account, category, kind or words in the merchant name. Returns up to 200 at a time: use offset for the next page.',
    obj({
      from: str(DATE),
      to: str(DATE),
      account: str('Part of an account name, or its last four digits.'),
      category: str('Part of a category name.'),
      text: str('Words to find in the merchant or note.'),
      kind: { type: 'string', enum: ['expense', 'income', 'transfer', 'refund', 'opening', 'investment', 'adjustment'] },
      limit: num('How many to return. 50 if left out, 200 at most.'),
      offset: num('How many to skip.'),
    }),
    (b, a) => b.listEntries(a),
  ),
  read(
    'tijori_spending',
    'Spending added up between two dates, grouped by category, merchant, month or day. Without dates it covers this month.',
    obj({ from: str(DATE), to: str(DATE), group_by: { type: 'string', enum: ['category', 'merchant', 'month', 'day'] } }),
    (b, a) => b.spending(a),
  ),
  read('tijori_net_worth', 'Net worth for each currency, split into what is held (bank and cash, fixed deposits, mutual funds, stocks, property, gold, money lent) and what is owed (cards, loans, money borrowed).', obj({}), (b) =>
    b.netWorth(),
  ),
  read('tijori_list_deposits', 'Fixed and recurring deposits: bank, amount, rate, term, maturity date, days left and maturity value.', obj({}), (b) => b.listDeposits()),
  read('tijori_list_investments', 'Mutual funds and SIPs, and stocks: invested, value today, gain, and the next SIP date.', obj({}), (b) => b.listInvestments()),
  read('tijori_list_assets', 'Property, gold, silver, PF, crypto, insurance and other assets with their values.', obj({}), (b) => b.listAssets()),
  read('tijori_list_loans', 'Loans and card EMIs: instalment, what is left to pay, next EMI and end date.', obj({}), (b) => b.listLoans()),
  read('tijori_list_give_take', 'Money lent to people and borrowed from them (Give and Take), with what is still left.', obj({}), (b) => b.listGiveTake()),
  read('tijori_list_budgets', 'Each monthly budget: its limit, what is spent this month and what is left.', obj({}), (b) => b.listBudgets()),
  read('tijori_list_categories', 'The categories entries can be filed under.', obj({}), (b) => b.categories().map((c) => ({ name: c.name, kind: c.kind }))),
  read('tijori_list_invoices', 'Invoices made in Tijori, newest first.', obj({ status: { type: 'string', enum: ['paid', 'unpaid'] } }), (b, a) => b.listInvoices(a)),
  write(
    'tijori_add_entry',
    'Adds an expense or income to an account.',
    obj(
      {
        account: str('Part of the account name, or its last four digits.'),
        kind: { type: 'string', enum: ['expense', 'income'] },
        amount: num('The amount in the account’s own currency, as a positive number.'),
        merchant: str('Who was paid, or who paid.'),
        category: str('A category name. Left out, the entry has no category.'),
        date: str('YYYY-MM-DD or YYYY-MM-DDTHH:MM. Left out, it is now.'),
        note: str('A note to keep with it.'),
      },
      ['account', 'kind', 'amount'],
    ),
    (b, a, live) => b.addEntry(a, live.newId('ent')),
  ),
  write(
    'tijori_update_entry',
    'Changes the category, merchant name or note of one entry. Get the id from tijori_list_entries.',
    obj({ id: str('The entry id.'), category: str('The new category name.'), merchant: str('The new merchant name.'), note: str('The new note.') }, ['id']),
    (b, a) => b.updateEntry(a),
  ),
  write(
    'tijori_set_budget',
    'Sets the monthly budget for a spending category.',
    obj({ category: str('The category name.'), currency: str('Three letters, such as AED or INR.'), limit: num('The monthly limit.') }, ['category', 'currency', 'limit']),
    (b, a) => b.setBudget(a),
  ),
  write(
    'tijori_create_invoice',
    'Makes an invoice from the user’s saved details. Tax follows the country unless a rate is given. The PDF is viewed and sent from the Tijori app.',
    obj(
      {
        client_name: str('Who is billed.'),
        client_email: str('Their email.'),
        client_phone: str('Their WhatsApp number with country code.'),
        client_address: str('Their address.'),
        client_tax_id: str('Their tax number.'),
        country: str('Two letters: AE, IN, SA, OM, BH, QA, KW, GB, US, CA, SG, AU, DE, FR. Left out, the user’s own country.'),
        currency: str('Three letters. Left out, the country’s own.'),
        items: {
          type: 'array',
          minItems: 1,
          items: { type: 'object', properties: { description: str('What it is for.'), quantity: num('How many. 1 if left out.'), price: num('Price of one.') }, required: ['description', 'price'], additionalProperties: false },
        },
        tax_rate: num('Percent. Left out, the country’s standard rate.'),
        date: str(DATE),
        due: str(DATE),
        notes: str('A note at the bottom.'),
      },
      ['client_name', 'items'],
    ),
    (b, a, live) => b.createInvoice(a, live.newId('inv')),
  ),
  write(
    'tijori_mark_invoice_paid',
    'Marks an invoice paid, or unpaid again.',
    obj({ number: str('The invoice number, such as INV-2026-003.'), paid: { type: 'boolean', description: 'False to mark it unpaid. True if left out.' } }, ['number']),
    (b, a) => b.markInvoicePaid(a),
  ),
];

export { BookError };
