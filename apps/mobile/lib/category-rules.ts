import { DEFAULT_CATEGORIES, type Category, type CurrencyCode, type Entry } from '@tijori/core';
import type { Budget } from './persisted';

/** Keyword rules: an SMS or merchant that mentions one of a category's keywords goes to that category. */
export interface CategoryKeywordRule {
  categoryId: string;
  keywords: string[];
}

export const CATEGORY_RULES_KEY = 'categoryRules';
/** Ids of user-made categories the user deleted. They stay in the store, hidden from every list. */
export const HIDDEN_CATEGORIES_KEY = 'hiddenCategories';

const isWordChar = (ch: string | undefined): boolean => !!ch && /[\p{L}\p{N}]/u.test(ch);

/** True when `keyword` appears in `text` as a whole word or phrase, case ignored. */
export function mentions(text: string, keyword: string): boolean {
  const k = keyword.trim().toLowerCase();
  if (!k) return false;
  const t = text.toLowerCase();
  for (let i = t.indexOf(k); i >= 0; i = t.indexOf(k, i + 1)) {
    const before = t[i - 1];
    const after = t[i + k.length];
    // Only a word character at the keyword's own edge needs a boundary: "uber*eats" still matches "uber".
    const okBefore = !isWordChar(k[0]) || !isWordChar(before);
    const okAfter = !isWordChar(k[k.length - 1]) || !isWordChar(after);
    if (okBefore && okAfter) return true;
  }
  return false;
}

/** The category whose keyword the text mentions. The longest keyword wins, then the earlier rule. */
export function ruleFor(text: string | undefined, rules: readonly CategoryKeywordRule[]): string | null {
  if (!text) return null;
  let best: { categoryId: string; len: number } | null = null;
  for (const r of rules) {
    for (const kw of r.keywords) {
      const len = kw.trim().length;
      if (len > (best?.len ?? 0) && mentions(text, kw)) best = { categoryId: r.categoryId, len };
    }
  }
  return best?.categoryId ?? null;
}

/** Cleans a typed keyword list: trimmed, no blanks, no repeats (case ignored). */
export function cleanKeywords(keywords: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of keywords) {
    const k = raw.trim().replace(/\s+/g, ' ');
    if (!k || seen.has(k.toLowerCase())) continue;
    seen.add(k.toLowerCase());
    out.push(k);
  }
  return out;
}

export const keywordsOf = (rules: readonly CategoryKeywordRule[], categoryId: string): string[] => rules.find((r) => r.categoryId === categoryId)?.keywords ?? [];

/** Sets one category's keywords. An empty list removes its rule. Order of other rules is kept. */
export function setKeywords(rules: readonly CategoryKeywordRule[], categoryId: string, keywords: readonly string[]): CategoryKeywordRule[] {
  const clean = cleanKeywords(keywords);
  const i = rules.findIndex((r) => r.categoryId === categoryId);
  if (!clean.length) return rules.filter((r) => r.categoryId !== categoryId);
  if (i < 0) return [...rules, { categoryId, keywords: clean }];
  return rules.map((r, j) => (j === i ? { categoryId, keywords: clean } : r));
}

export const dropRule = (rules: readonly CategoryKeywordRule[], categoryId: string): CategoryKeywordRule[] => rules.filter((r) => r.categoryId !== categoryId);

/** The suggested category for a captured transaction: the keyword rule's category when the
 *  merchant or SMS mentions one and its kind fits the direction, else the pipeline's own pick. */
export function suggestWithRules(
  input: { merchant?: string | undefined; body?: string | undefined; minor: number; suggested: string | undefined },
  rules: readonly CategoryKeywordRule[],
  categories: readonly Category[],
): string | undefined {
  const text = [input.merchant, input.body].filter(Boolean).join(' \n ');
  const id = ruleFor(text, rules);
  const cat = id ? categories.find((c) => c.id === id) : undefined;
  if (!cat) return input.suggested;
  return cat.kind === (input.minor < 0 ? 'expense' : 'income') ? cat.id : input.suggested;
}

/** Built-in categories ship with the app. Anything else the user made. */
export const isUserMade = (categoryId: string): boolean => !DEFAULT_CATEGORIES.some((c) => c.id === categoryId);

/** Uncategorized entries of the right kind whose merchant or note mentions one of the keywords. */
export function pastMatches(entries: readonly Entry[], keywords: readonly string[], kind: Category['kind']): Entry[] {
  const rules = [{ categoryId: 'x', keywords: [...keywords] }];
  return entries.filter((e) => !e.categoryId && e.kind === kind && ruleFor([e.merchant, e.note].filter(Boolean).join(' \n '), rules) !== null);
}

/** Entries filed under a category. */
export const entriesIn = (entries: readonly Entry[], categoryId: string): Entry[] => entries.filter((e) => e.categoryId === categoryId);

/** A category can be deleted when the user made it and no entry uses it. */
export const canDelete = (entries: readonly Entry[], categoryId: string): boolean => isUserMade(categoryId) && entriesIn(entries, categoryId).length === 0;

/** Sets or clears a category's monthly budget in one currency, in the same list the Budgets tab uses. */
export function withBudget(budgets: readonly Budget[], categoryId: string, currency: CurrencyCode, limitMinor: number | null): Budget[] {
  const rest = budgets.filter((b) => !(b.categoryId === categoryId && b.currency === currency));
  return limitMinor && limitMinor > 0 ? [...rest, { categoryId, currency, limitMinor }] : rest;
}

/** Moves every entry in one category to another, for deleting a category that is in use. */
export const moveEntries = (entries: readonly Entry[], fromId: string, toId: string): Entry[] => entriesIn(entries, fromId).map((e) => ({ ...e, categoryId: toId }));
