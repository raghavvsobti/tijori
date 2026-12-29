import {
  BANK_PROFILES,
  balanceOf,
  checkBalance,
  isDuplicate,
  findEchoSource,
  normalizeSender,
  UPI_SENDERS,
  WALLET_SENDERS,
  walletCardDigits,
  makeTransfer,
  findPartner,
  transferCategory,
  AUTO_PAIR_MINUTES,
  pairRefund,
  minutesApart,
  parseBankSms,
  cardPayment,
  cardLabel,
  senderMatches,
  suggestCategory,
  knownCategory,
  type Account,
  type BalanceCheck,
  type BankProfile,
  type Category,
  type CurrencyCode,
  type CategoryRule,
  type Entry,
  type Money,
  type RawMessage,
} from '@tijori/core';

/** What the pipeline needs from storage. `packages/db` implements it over SQLite; tests use the
 *  in-memory store. The app (#18) also reads and mutates through this interface: candidates() and
 *  removeCandidate() for the pending list and the categorize prompt, deleteEntry() for swipe-to-
 *  delete, addRule() for the prompt's "always use" switch, categories() for the picker. */
export interface CaptureStore {
  accounts(): Account[];
  categories(): Category[];
  entries(): Entry[];
  rules(): CategoryRule[];
  recentMessages(): RawMessage[];
  candidates(): Candidate[];
  /** Everything `log()` has recorded, oldest first. The app's activity log (#18) reads this to
   *  show "OTP skipped", "Duplicate ignored", and the rest of the capture trail. */
  events(): LogEvent[];
  /** Adds an account, or replaces the one with the same id (bank added or edited after setup). */
  saveAccount(a: Account): void;
  /** Adds a category, or renames the one with the same id. */
  saveCategory(c: Category): void;
  /** Removes an account. Its entries stay, so history and balances elsewhere are kept. */
  removeAccount(id: string): void;
  saveMessage(m: RawMessage): void;
  saveEntry(e: Entry): void;
  deleteEntry(id: string): void;
  saveCandidate(c: Candidate): void;
  removeCandidate(id: string): void;
  addRule(rule: CategoryRule): void;
  log(event: LogEvent): void;
}

export interface Candidate {
  id: string;
  rawMessageId: string;
  accountId: string;
  money: Money;
  merchant?: string;
  occurredAt: string;
  suggestedCategoryId: string | undefined;
}

export type LogEvent =
  | { type: 'skipped'; reason: 'tracking-off' | 'otp' | 'promo' | 'upcoming' | 'duplicate' | 'unknown-account' | 'unreadable'; messageId: string }
  | { type: 'captured'; messageId: string; candidateId: string }
  | { type: 'auto-saved'; messageId: string; entryId: string; ruleId: string }
  | { type: 'refund-paired'; entryId: string; originalId: string }
  | { type: 'cash-withdrawal'; transferId: string }
  /** Money moved between a bank and its savings pot. */
  | { type: 'pot-transfer'; transferId: string }
  | { type: 'pot-interest'; entryId: string }
  /** A debit on one own account and the same credit on another, minutes apart: one transfer, not a spend and an income. */
  | { type: 'own-transfer'; transferId: string }
  /** A credit card bill paid from a bank account: a transfer to the card, never a spend. */
  | { type: 'card-payment'; transferId: string }
  | { type: 'balance-check'; accountId: string; check: BalanceCheck }
  /** A bank SMS and a UPI app notification for one payment: the later one is not counted again. */
  | { type: 'echo'; messageId: string; matchedMessageId: string };

export interface CaptureContext {
  store: CaptureStore;
  trackingOn: boolean;
  newId: (prefix: string) => string;
  profiles?: readonly BankProfile[];
  /** Savings pots and the bank account their money moves through. */
  pots?: readonly PotLink[];
  /** How many of `to` one unit of `from` buys, for a card charged in another currency. Null when it is not known. */
  rate?: (from: CurrencyCode, to: CurrencyCode) => number | null;
}

/** The dirham is fixed to the dollar, so this one is always known. */
const AED_PER_USD = 3.6725;

/** An amount in the account's own currency. Null when there is no rate for it. */
export function inCurrency(m: Money, to: CurrencyCode, ctx: Pick<CaptureContext, 'rate'>): Money | null {
  const known = ctx.rate?.(m.currency, to);
  const fixed = m.currency === 'USD' && to === 'AED' ? AED_PER_USD : m.currency === 'AED' && to === 'USD' ? 1 / AED_PER_USD : null;
  const r = known && known > 0 ? known : fixed;
  return r ? { minor: Math.round(m.minor * r), currency: to } : null;
}

/** What the message says was charged, when that is not the account's own currency: USD 25.00 on a card in dirhams. */
export function foreignAmount(raw: RawMessage, account: Pick<Account, 'currency'>, profiles: readonly BankProfile[]): Money | null {
  const parsed = parseBankSms(raw, profiles);
  return parsed.type === 'transaction' && parsed.amount.currency !== account.currency ? parsed.amount : null;
}

/** Kept on the entry, so the amount the shop charged is never lost. */
export const foreignNote = (m: Money): string => `Charged as ${m.currency} ${(Math.abs(m.minor) / 100).toFixed(2)}. The amount here is an estimate.`;

export interface PotLink {
  potId: string;
  parentId: string;
  /** Words that mark a message as a move to or from this pot. Defaults to goal and pot words. */
  keywords?: readonly string[];
}

/** Liv names a goal move "RULE TRANSFER TO SAVE FOR …" or mentions the goal. */
/** Words only a move into or out of a savings goal uses. Plain "goal" is too common to count. */
const GOAL_MOVE = /rule\s*trans-?\s*fer|save\s+for\s|savings?\s+pot/i;

/** A transfer out to another account: an IBAN after "to", or a bank's own fund transfer notice. */
const SENT_AWAY = /\btransfer\s+to\s+[A-Z]{2}\d{2}|fund\s+transfer/i;

export const POT_WORDS = ['goal', 'rule transfer', 'save for', 'savings pot', 'saving pot', 'piggy'];

/** The pot a message on `accountId` is about, if its text names one. */
export function potFor(body: string, accountId: string, pots: readonly PotLink[] = []): PotLink | undefined {
  const text = body.toLowerCase();
  // Money sent to another bank account ("MOBILE BANKING TRANSFER TO AE45…", "Fund Transfer through Liv app") never
  // goes into a pot, even if a pot keyword such as "transfer" appears.
  if (SENT_AWAY.test(body) && !GOAL_MOVE.test(body)) return undefined;
  return pots.find((p) => p.parentId === accountId && (p.keywords?.length ? p.keywords : POT_WORDS).some((w) => w && text.includes(w.toLowerCase())));
}

export type Outcome = 'skipped' | 'candidate' | 'saved' | 'balance-checked';

/** The single path every bank message takes: receive → dedupe → parse → classify → suggest → store → check balance. */
export function processMessage(raw: RawMessage, ctx: CaptureContext): Outcome {
  const { store } = ctx;
  if (!ctx.trackingOn) return skip(ctx, raw, 'tracking-off');

  const accounts = store.accounts();
  // A Google Wallet notification ends with the card's digits: the card with those digits is the account.
  const fromWallet = WALLET_SENDERS.includes(normalizeSender(raw.sender));
  const walletDigits = fromWallet ? walletCardDigits(raw.body) : undefined;
  const bankAccounts = fromWallet
    ? accounts.filter((a) => a.kind !== 'cash' && (a.smsSenders.some((s) => senderMatches(s, raw.sender)) || (walletDigits !== undefined && a.last4 === walletDigits)))
    : accounts.filter((a) => a.smsSenders.some((s) => senderMatches(s, raw.sender)));
  if (!bankAccounts.length) return skip(ctx, raw, 'unknown-account');
  // UPI and Wallet notifications are de-duplicated on the phone by notification, so two equal
  // payments with identical wording ("X paid you ₹1.00") stay two. Bank SMS repeats are caught by text here.
  const fromApp = fromWallet || UPI_SENDERS.includes(normalizeSender(raw.sender));
  if (!fromApp && isDuplicate(raw, store.recentMessages())) return skip(ctx, raw, 'duplicate');
  store.saveMessage(raw);

  let parsed = parseBankSms(raw, ctx.profiles ?? BANK_PROFILES);
  if (parsed.type === 'otp' || parsed.type === 'promo' || parsed.type === 'upcoming') return skip(ctx, raw, parsed.type);
  if (parsed.type === 'ignored' || parsed.type === 'unknown') return skip(ctx, raw, 'unreadable');

  const digits = parsed.last4;
  // A card bill payment names the card's digits, not the account's: the money leaves the bank account, not the card.
  const paysCard = parsed.type === 'transaction' && !parsed.isRefund ? cardPayment(raw.body) : null;
  const account = paysCard && parsed.type === 'transaction' && parsed.direction === 'debit' ? payingAccount(bankAccounts, raw.body, paysCard.cardLast4) : (bankAccounts.find((a) => !digits || a.last4 === digits) ?? bankAccounts[0]!);

  // A tap abroad shows the foreign amount. The bank's SMS gives the amount the card was charged, so leave it to that.
  if (fromWallet && parsed.type === 'transaction' && parsed.amount.currency !== account.currency) return skip(ctx, raw, 'unreadable');

  // The card was charged in another currency. The account is kept in its own, so the amount is converted.
  let charged: Money | undefined;
  if (parsed.type === 'transaction' && parsed.amount.currency !== account.currency) {
    const amount = inCurrency(parsed.amount, account.currency, ctx);
    if (!amount) return skip(ctx, raw, 'unreadable');
    charged = parsed.amount;
    parsed = { ...parsed, amount };
  }
  const note = charged ? { note: foreignNote(charged) } : {};

  if (parsed.type === 'balanceOnly') {
    runBalanceCheck(ctx, account, parsed.availableBalance, raw.receivedAt);
    return 'balance-checked';
  }

  const signed: Money = { ...parsed.amount, minor: parsed.direction === 'debit' ? -parsed.amount.minor : parsed.amount.minor };

  // A GPay, PhonePe or Google Wallet notification and the bank's SMS for one payment are the same money.
  const byId = new Map(store.recentMessages().map((m) => [m.id, m]));
  const earlier = [
    ...store.candidates().map((c) => ({ accountId: c.accountId, amountMinor: c.money.minor, raw: byId.get(c.rawMessageId) })),
    ...store
      .entries()
      .filter((e) => e.rawMessageId)
      .map((e) => ({ accountId: e.accountId, amountMinor: e.money.minor, raw: byId.get(e.rawMessageId!) })),
  ];
  const matched = new Set(store.events().flatMap((e) => (e.type === 'echo' ? [e.matchedMessageId] : [])));
  const echoOf = findEchoSource(raw, account.id, signed.minor, earlier, matched);
  if (echoOf) {
    store.log({ type: 'echo', messageId: raw.id, matchedMessageId: echoOf });
    return 'skipped';
  }

  if (parsed.isAtm) {
    const cash = accounts.find((a) => a.kind === 'cash' && a.currency === account.currency);
    if (cash) {
      const t = makeTransfer({ id: ctx.newId('trf'), fromAccountId: account.id, toAccountId: cash.id, amount: parsed.amount, at: raw.receivedAt });
      store.saveEntry({ ...t.from, source: 'sms', rawMessageId: raw.id });
      store.saveEntry({ ...t.to, source: 'sms', rawMessageId: raw.id });
      store.log({ type: 'cash-withdrawal', transferId: t.id });
      if (parsed.availableBalance) runBalanceCheck(ctx, account, parsed.availableBalance, raw.receivedAt);
      return 'saved';
    }
  }

  const pot = potFor(raw.body, account.id, ctx.pots);
  if (pot) {
    // Interest paid into the pot is income on the pot. A debit is a top up, a credit a withdrawal.
    if (parsed.direction === 'credit' && /\b(interest|profit)\b/i.test(raw.body)) {
      const entry: Entry = { id: ctx.newId('ent'), accountId: pot.potId, kind: 'income', money: parsed.amount, occurredAt: raw.receivedAt, source: 'sms', rawMessageId: raw.id, merchant: 'Interest' };
      const cat = store.categories().find((c) => c.id === 'interest' || c.id === 'other-income');
      if (cat) entry.categoryId = cat.id;
      store.saveEntry(entry);
      store.log({ type: 'pot-interest', entryId: entry.id });
      return 'saved';
    }
    const toPot = parsed.direction === 'debit';
    const t = makeTransfer({ id: ctx.newId('trf'), fromAccountId: toPot ? account.id : pot.potId, toAccountId: toPot ? pot.potId : account.id, amount: parsed.amount, at: raw.receivedAt });
    store.saveEntry({ ...t.from, source: 'sms', rawMessageId: raw.id, merchant: parsed.merchant ?? (toPot ? 'To savings pot' : 'From savings pot') });
    store.saveEntry({ ...t.to, source: 'sms', rawMessageId: raw.id, merchant: toPot ? 'Top up' : 'Withdrawal' });
    store.log({ type: 'pot-transfer', transferId: t.id });
    if (parsed.availableBalance) runBalanceCheck(ctx, account, parsed.availableBalance, raw.receivedAt);
    return 'saved';
  }

  if (paysCard) {
    payCard(ctx, raw, account, signed, paysCard.cardLast4);
    if (parsed.availableBalance) runBalanceCheck(ctx, account, parsed.availableBalance, raw.receivedAt);
    return 'saved';
  }

  if (!parsed.isRefund) {
    const own = ownTransfer(ctx, raw, account, signed);
    if (own) {
      if (parsed.availableBalance) runBalanceCheck(ctx, account, parsed.availableBalance, raw.receivedAt);
      return 'saved';
    }
  }

  // A move to or from a savings goal the app has no pot for yet: still the user's own money, never spending.
  if (!parsed.isRefund && GOAL_MOVE.test(raw.body)) {
    const transferId = ctx.newId('trf');
    const categoryId = transferCategory(store.categories())?.id;
    const out = parsed.direction === 'debit';
    store.saveEntry({
      id: ctx.newId('ent'),
      accountId: account.id,
      kind: 'transfer',
      money: signed,
      occurredAt: raw.receivedAt,
      source: 'sms',
      rawMessageId: raw.id,
      transferId,
      merchant: out ? 'To savings goal' : 'From savings goal',
      ...(categoryId ? { categoryId } : {}),
    });
    store.log({ type: 'own-transfer', transferId });
    if (parsed.availableBalance) runBalanceCheck(ctx, account, parsed.availableBalance, raw.receivedAt);
    return 'saved';
  }

  if (parsed.isRefund) {
    const entry: Entry = { id: ctx.newId('ent'), accountId: account.id, kind: 'refund', money: signed, occurredAt: raw.receivedAt, source: 'sms', rawMessageId: raw.id, ...(parsed.merchant ? { merchant: parsed.merchant } : {}), ...note };
    const original = pairRefund(entry, store.entries());
    if (original?.categoryId) entry.categoryId = original.categoryId;
    store.saveEntry(entry);
    if (original) store.log({ type: 'refund-paired', entryId: entry.id, originalId: original.id });
    return 'saved';
  }

  const suggestion = suggestCategory({ accountId: account.id, ...(parsed.merchant ? { merchant: parsed.merchant } : {}) }, store.rules(), store.entries());

  // No rule and no history: a shop known by name (Starbucks, DEWA, Zomato) still gets its usual category, when this person has it.
  const guess = suggestion.categoryId || signed.minor >= 0 ? undefined : knownCategory(parsed.merchant);
  const known = guess && store.categories().some((c) => c.id === guess && c.kind === 'expense') ? guess : undefined;

  if (suggestion.reason === 'rule' && suggestion.categoryId && suggestion.ruleId) {
    const entry: Entry = {
      id: ctx.newId('ent'),
      accountId: account.id,
      kind: parsed.direction === 'debit' ? 'expense' : 'income',
      money: signed,
      occurredAt: raw.receivedAt,
      source: 'sms',
      rawMessageId: raw.id,
      categoryId: suggestion.categoryId,
      ...(parsed.merchant ? { merchant: parsed.merchant } : {}),
      ...note,
    };
    store.saveEntry(entry);
    store.log({ type: 'auto-saved', messageId: raw.id, entryId: entry.id, ruleId: suggestion.ruleId });
    if (parsed.availableBalance) runBalanceCheck(ctx, account, parsed.availableBalance, raw.receivedAt);
    return 'saved';
  }

  const candidate: Candidate = {
    id: ctx.newId('cand'),
    rawMessageId: raw.id,
    accountId: account.id,
    money: signed,
    occurredAt: raw.receivedAt,
    suggestedCategoryId: suggestion.categoryId ?? known,
    ...(parsed.merchant ? { merchant: parsed.merchant } : {}),
  };
  store.saveCandidate(candidate);
  store.log({ type: 'captured', messageId: raw.id, candidateId: candidate.id });
  // The candidate is not yet an entry, so compare the SMS balance against entries plus this amount.
  if (parsed.availableBalance) runBalanceCheck(ctx, account, parsed.availableBalance, raw.receivedAt, signed);
  return 'candidate';
}

/**
 * The other leg of a move between two of the user's own accounts: the same amount the other way, on another
 * account, minutes ago. Both become one linked transfer, so the move counts as neither spending nor earning.
 */
function ownTransfer(ctx: CaptureContext, raw: RawMessage, account: Account, signed: Money): boolean {
  const { store } = ctx;
  const legs = [
    ...store
      .entries()
      .filter((e) => e.source === 'sms' && !e.transferId && (e.kind === 'expense' || e.kind === 'income'))
      .map((e) => ({ accountId: e.accountId, money: e.money, occurredAt: e.occurredAt, entry: e as Entry | undefined, candidate: undefined as Candidate | undefined })),
    ...store.candidates().map((c) => ({ accountId: c.accountId, money: c.money, occurredAt: c.occurredAt, entry: undefined as Entry | undefined, candidate: c as Candidate | undefined })),
  ];
  const twin = findPartner({ accountId: account.id, money: signed, occurredAt: raw.receivedAt }, legs, AUTO_PAIR_MINUTES);
  if (!twin) return false;
  const transferId = ctx.newId('trf');
  const categoryId = transferCategory(store.categories())?.id;
  const leg = (e: Entry): Entry => ({ ...e, kind: 'transfer', transferId, ...(categoryId ? { categoryId } : {}) });
  if (twin.entry) {
    store.deleteEntry(twin.entry.id);
    store.saveEntry(leg(twin.entry));
  } else if (twin.candidate) {
    const c = twin.candidate;
    store.removeCandidate(c.id);
    store.saveEntry(leg({ id: ctx.newId('ent'), accountId: c.accountId, kind: 'transfer', money: c.money, occurredAt: c.occurredAt, source: 'sms', rawMessageId: c.rawMessageId, ...(c.merchant ? { merchant: c.merchant } : {}) }));
  }
  const toName = store.accounts().find((a) => a.id === twin.accountId)?.institution;
  store.saveEntry(
    leg({
      id: ctx.newId('ent'),
      accountId: account.id,
      kind: 'transfer',
      money: signed,
      occurredAt: raw.receivedAt,
      source: 'sms',
      rawMessageId: raw.id,
      merchant: toName ? `${signed.minor < 0 ? 'To' : 'From'} ${toName}` : 'Own account transfer',
    }),
  );
  store.log({ type: 'own-transfer', transferId });
  return true;
}

/**
 * A credit card bill paid from a bank account, or the card's own "payment received" message. Both sides are the user's,
 * so it is a transfer: out of the bank, into the card when Tijori tracks that card. If the other side already arrived
 * (as a transfer leg or a waiting payment), the two are joined and nothing is counted twice.
 */
function payCard(ctx: CaptureContext, raw: RawMessage, account: Account, signed: Money, cardLast4: string | undefined): void {
  const { store } = ctx;
  const categoryId = transferCategory(store.categories())?.id;
  const accounts = store.accounts();
  const card = account.kind === 'card' ? account : accounts.find((a) => a.kind === 'card' && a.currency === account.currency && !!cardLast4 && a.last4 === cardLast4);
  const out = signed.minor < 0;
  const other = out ? card : undefined;
  // The other side may already be here: a waiting payment or a lone leg with the opposite amount.
  const legs = [
    ...store
      .entries()
      .filter((e) => e.source === 'sms' && e.accountId !== account.id && (e.kind === 'expense' || e.kind === 'income' || (e.kind === 'transfer' && !e.transferId)))
      .map((e) => ({ accountId: e.accountId, money: e.money, occurredAt: e.occurredAt, entry: e as Entry | undefined, candidate: undefined as Candidate | undefined })),
    ...store
      .candidates()
      .filter((c) => c.accountId !== account.id)
      .map((c) => ({ accountId: c.accountId, money: c.money, occurredAt: c.occurredAt, entry: undefined as Entry | undefined, candidate: c as Candidate | undefined })),
  ];
  const twin = findPartner({ accountId: account.id, money: signed, occurredAt: raw.receivedAt }, legs, AUTO_PAIR_MINUTES);
  // The card side when this leg is already joined to it: a card payment leg on the card with the same amount, just now.
  if (!out && !twin) {
    const done = store.entries().find((e) => e.accountId === account.id && e.transferId && e.money.minor === signed.minor && e.money.currency === signed.currency && minutesApart(e.occurredAt, raw.receivedAt) <= AUTO_PAIR_MINUTES);
    if (done) {
      store.log({ type: 'echo', messageId: raw.id, matchedMessageId: done.rawMessageId ?? done.id });
      return;
    }
  }
  // The card's "payment received" came first and stands alone on the card: this is its other half.
  const entries = store.entries();
  const alone =
    out && other && !twin
      ? entries.find(
          (e) =>
            e.accountId === other.id &&
            e.kind === 'transfer' &&
            e.transferId &&
            e.money.minor === -signed.minor &&
            e.money.currency === signed.currency &&
            minutesApart(e.occurredAt, raw.receivedAt) <= AUTO_PAIR_MINUTES &&
            entries.filter((x) => x.transferId === e.transferId).length === 1,
        )
      : undefined;
  const transferId = alone?.transferId ?? ctx.newId('trf');
  const leg = (e: Entry): Entry => ({ ...e, kind: 'transfer', transferId, ...(categoryId ? { categoryId } : {}) });
  const label = cardLabel(cardLast4 ?? card?.last4);
  if (twin?.entry) {
    store.deleteEntry(twin.entry.id);
    store.saveEntry(leg(twin.entry));
  } else if (twin?.candidate) {
    const c = twin.candidate;
    store.removeCandidate(c.id);
    store.saveEntry(leg({ id: ctx.newId('ent'), accountId: c.accountId, kind: 'transfer', money: c.money, occurredAt: c.occurredAt, source: 'sms', rawMessageId: c.rawMessageId, merchant: out ? `From ${account.institution}` : label }));
  } else if (other && !alone) {
    // The card is tracked but its message has not come: put the payment on the card now, so its balance is right.
    store.saveEntry(leg({ id: ctx.newId('ent'), accountId: other.id, kind: 'transfer', money: { ...signed, minor: -signed.minor }, occurredAt: raw.receivedAt, source: 'sms', rawMessageId: raw.id, merchant: `From ${account.institution}` }));
  }
  store.saveEntry(leg({ id: ctx.newId('ent'), accountId: account.id, kind: 'transfer', money: signed, occurredAt: raw.receivedAt, source: 'sms', rawMessageId: raw.id, merchant: out ? `${label} payment` : 'Card payment received' }));
  store.log({ type: 'card-payment', transferId });
}

/** The bank account a card bill was paid from: one whose own digits the message names, else the bank. Never the card itself. */
function payingAccount(bankAccounts: readonly Account[], body: string, cardLast4: string | undefined): Account {
  return (
    bankAccounts.find((a) => a.kind !== 'card' && a.kind !== 'pot' && a.last4 && body.includes(a.last4) && a.last4 !== cardLast4) ??
    bankAccounts.find((a) => a.kind === 'bank') ??
    bankAccounts.find((a) => a.kind !== 'card') ??
    bankAccounts[0]!
  );
}

/**
 * Card bill payments read before Tijori knew them: still waiting for a category, or saved as a spend or income.
 * Each becomes the transfer it is, out of the bank and onto the card when the card is tracked. Safe to run again:
 * a payment already turned into a transfer is left alone. Returns how many it fixed.
 */
export function fixCardPayments(ctx: CaptureContext): number {
  const { store } = ctx;
  const accounts = store.accounts();
  const byId = new Map(store.recentMessages().map((m) => [m.id, m]));
  const wrong = [
    ...store.candidates().map((c) => ({ id: c.id, rawMessageId: c.rawMessageId, money: c.money, candidate: true })),
    ...store
      .entries()
      .filter((e) => e.rawMessageId && !e.transferId && (e.kind === 'expense' || e.kind === 'income'))
      .map((e) => ({ id: e.id, rawMessageId: e.rawMessageId!, money: e.money, candidate: false })),
  ];
  let fixed = 0;
  for (const w of wrong) {
    const raw = byId.get(w.rawMessageId);
    const pays = raw ? cardPayment(raw.body) : null;
    if (!raw || !pays) continue;
    const senders = accounts.filter((a) => a.smsSenders.some((x) => senderMatches(x, raw.sender)));
    if (!senders.length) continue;
    if (w.candidate) store.removeCandidate(w.id);
    else store.deleteEntry(w.id);
    const account = w.money.minor < 0 ? payingAccount(senders, raw.body, pays.cardLast4) : (senders.find((a) => a.kind === 'card' && a.last4 === pays.cardLast4) ?? senders[0]!);
    payCard(ctx, raw, account, w.money, pays.cardLast4);
    fixed++;
  }
  return fixed;
}

/**
 * Spends in another currency read before Tijori looked at it: "USD 25.00" kept as AED 25.00. Each gets the converted
 * amount. An amount the person has changed since is left alone, and so is one already converted. Returns how many it fixed.
 */
export function fixForeignSpends(ctx: CaptureContext): number {
  const { store } = ctx;
  const accounts = new Map(store.accounts().map((a) => [a.id, a]));
  const byId = new Map(store.recentMessages().map((m) => [m.id, m]));
  const right = (x: { accountId: string; rawMessageId?: string; money: Money }): { money: Money; charged: Money } | null => {
    const raw = x.rawMessageId ? byId.get(x.rawMessageId) : undefined;
    const account = accounts.get(x.accountId);
    if (!raw || !account || x.money.currency !== account.currency) return null;
    const charged = foreignAmount(raw, account, ctx.profiles ?? BANK_PROFILES);
    if (!charged || charged.minor !== Math.abs(x.money.minor)) return null;
    const m = inCurrency(charged, account.currency, ctx);
    return m && m.minor !== charged.minor ? { money: { ...m, minor: x.money.minor < 0 ? -m.minor : m.minor }, charged } : null;
  };
  let fixed = 0;
  for (const c of [...store.candidates()]) {
    const r = right(c);
    if (!r) continue;
    store.removeCandidate(c.id);
    store.saveCandidate({ ...c, money: r.money });
    fixed++;
  }
  for (const e of [...store.entries()]) {
    if (e.transferId || (e.kind !== 'expense' && e.kind !== 'income' && e.kind !== 'refund')) continue;
    const r = right(e);
    if (!r) continue;
    store.deleteEntry(e.id);
    store.saveEntry({ ...e, money: r.money, note: e.note ? `${e.note} ${foreignNote(r.charged)}` : foreignNote(r.charged) });
    fixed++;
  }
  return fixed;
}

function skip(ctx: CaptureContext, raw: RawMessage, reason: Extract<LogEvent, { type: 'skipped' }>['reason']): Outcome {
  ctx.store.log({ type: 'skipped', reason, messageId: raw.id });
  return 'skipped';
}

function runBalanceCheck(ctx: CaptureContext, account: Account, smsBalance: Money, at: string, pending?: Money): void {
  const app = balanceOf(account.id, account.currency, ctx.store.entries(), at);
  const withPending = pending ? { ...app, minor: app.minor + pending.minor } : app;
  ctx.store.log({ type: 'balance-check', accountId: account.id, check: checkBalance(withPending, smsBalance) });
}
