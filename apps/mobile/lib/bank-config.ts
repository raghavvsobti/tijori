import { GENERIC_PATTERNS, findProfile, genericProfile, profilesFor, senderMatches, type Account, type BankProfile, type Entry, type IsoDate } from '@tijori/core';
import { defaultFdWords, monthsBetween, readFdMessage, type FdMessage } from './fd-sms';
import { termLabel, type Deposit } from './investments';
import { templateFd, templatePattern, type SmsTemplate } from './sms-template';

export const BANK_CONFIG_KEY = 'bankConfigs';

/** Per-bank settings the user can grow over time: what the bank calls an FD, and messages they
 *  taught Tijori to read. */
export interface BankConfig {
  fdWords: string[];
  templates: SmsTemplate[];
}

export type BankConfigs = Record<string, BankConfig>;

export const configFor = (configs: BankConfigs, a: Account): BankConfig => configs[a.id] ?? { fdWords: defaultFdWords(a.institution), templates: [] };

export const accountForSender = (accounts: readonly Account[], sender: string): Account | undefined => accounts.find((a) => a.kind !== 'cash' && a.smsSenders.some((s) => senderMatches(s, sender)));

/** Pipeline profiles: the usual ones, with each bank's taught spend and income messages tried first. */
export function profilesWithTemplates(accounts: readonly Account[], configs: BankConfigs): BankProfile[] {
  const base = profilesFor(accounts);
  const taught = accounts.flatMap((a) => {
    const patterns = configFor(configs, a)
      .templates.map(templatePattern)
      .filter((p) => p !== null);
    if (!patterns.length || !a.smsSenders.length) return [];
    const usual = findProfile(a.smsSenders[0]!, base) ?? genericProfile(a.institution, a.smsSenders, a.currency);
    return [{ ...usual, bank: a.institution, senders: a.smsSenders, patterns: [...patterns, ...usual.patterns, ...GENERIC_PATTERNS] }];
  });
  return [...taught, ...base];
}

/** The FD message in this text for this bank, if any: a taught template first, then the bank's FD words. */
export function fdMessageFor(a: Account, config: BankConfig, body: string): FdMessage | null {
  for (const t of config.templates) {
    const m = templateFd(t, body, a.currency);
    if (m) return m;
  }
  return readFdMessage(body, config.fdWords, a.currency);
}

export interface FdOutcome {
  deposits: Deposit[];
  /** Money moving between the account and the deposit; net worth does not change. */
  entry?: Entry;
  title: string;
  text: string;
}

const fmt = (minor: number, c: string) => `${c} ${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** The term to save: what the message says, else up to the maturity date. Undefined when it gives neither. */
function termOf(m: FdMessage, day: IsoDate): Pick<Deposit, 'termMonths' | 'termDays'> | undefined {
  if (m.termMonths || m.termDays) return { termMonths: m.termMonths ?? 0, ...(m.termDays ? { termDays: m.termDays } : {}) };
  return m.maturesOn ? { termMonths: monthsBetween(day, m.maturesOn) } : undefined;
}

/** Applies an FD message: opening adds a deposit, renewal updates it, maturity removes it. */
export function applyFdMessage(deposits: readonly Deposit[], m: FdMessage, a: Account, at: string, newId: (p: string) => string): FdOutcome {
  const day = at.slice(0, 10) as IsoDate;
  const term = termOf(m, day);
  const match = (d: Deposit) => d.currency === a.currency && d.bank === a.institution && (m.ref ? d.ref === m.ref : m.amountMinor ? d.amountMinor === m.amountMinor : true);
  const existing = deposits.find(match);
  const transfer = (minor: number, label: string): Entry => ({ id: newId('ent'), accountId: a.id, kind: 'transfer', money: { minor, currency: a.currency }, occurredAt: at, source: 'sms', merchant: label });

  if (m.event === 'opened' || (m.event === 'renewed' && !existing)) {
    const d: Deposit = {
      id: newId('dep'),
      bank: a.institution,
      kind: 'FD',
      type: a.currency === 'INR' ? (/\bnre\b/i.test(a.institution) ? 'NRE' : /\bnro\b/i.test(a.institution) ? 'NRO' : 'Local') : 'Local',
      currency: a.currency,
      amountMinor: m.amountMinor ?? 0,
      ratePct: m.ratePct ?? 0,
      startOn: day,
      ...(term ?? { termMonths: 12 }),
      autoRenew: m.autoRenew ?? false,
      remindDays: 7,
      ...(m.ref ? { ref: m.ref } : {}),
    };
    return {
      deposits: [...deposits, d],
      ...(m.event === 'opened' && m.amountMinor ? { entry: transfer(-m.amountMinor, `To ${a.institution} deposit`) } : {}),
      title: `Deposit added: ${fmt(d.amountMinor, d.currency)}`,
      text: `${a.institution}${d.ratePct ? ` at ${d.ratePct}%` : ''}${term ? `, for ${termLabel(d)}` : ''}. ${term ? '' : 'The message did not say how long, so Tijori put 1 year. '}Tap to check the details.`,
    };
  }
  if (m.event === 'renewed') {
    const d = existing!;
    const { termDays: oldDays, ...rest } = d;
    const next: Deposit = {
      ...rest,
      startOn: day,
      ...(term ?? { termMonths: d.termMonths, ...(oldDays ? { termDays: oldDays } : {}) }),
      autoRenew: m.autoRenew ?? d.autoRenew,
      ratePct: m.ratePct ?? d.ratePct,
      amountMinor: m.amountMinor ?? d.amountMinor,
    };
    return { deposits: deposits.map((x) => (x.id === d.id ? next : x)), title: 'Deposit renewed', text: `${a.institution} ${fmt(next.amountMinor, next.currency)}${m.ratePct ? ` at ${m.ratePct}%` : ''}.` };
  }
  // matured or closed
  return {
    deposits: existing ? deposits.filter((x) => x.id !== existing.id) : [...deposits],
    ...(m.amountMinor ? { entry: transfer(m.amountMinor, `From ${a.institution} deposit`) } : {}),
    title: 'Deposit matured',
    text: `${a.institution}${m.amountMinor ? `: ${fmt(m.amountMinor, a.currency)} back in your account` : ''}.`,
  };
}
