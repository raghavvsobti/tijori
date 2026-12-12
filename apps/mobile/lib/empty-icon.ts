import type { IconName } from './theme';

/** Words in an empty state's title, and the picture that goes with them. First match wins, so put the narrow words first. */
const WORDS: [RegExp, IconName][] = [
  [/^search/i, 'search'],
  [/card loan|loan/i, 'bills'],
  [/credit card|card/i, 'card'],
  [/cash/i, 'cash'],
  [/bank/i, 'bank'],
  [/bill|repeating|charge/i, 'bills'],
  [/goal/i, 'target'],
  [/sip|fund/i, 'piggy'],
  [/stock|share/i, 'insights'],
  [/deposit/i, 'bank'],
  [/propert/i, 'home2'],
  [/polic|insur/i, 'shield'],
  [/document|paper/i, 'doc'],
  [/lent|square|gave|took/i, 'givetake'],
  [/alert/i, 'bell'],
  [/budget/i, 'budget'],
  [/due|cycle/i, 'calendar'],
  [/spending|income|logged|activity/i, 'activity'],
  [/search|result|match|found/i, 'search'],
];

export function emptyIcon(title: string): IconName {
  for (const [re, icon] of WORDS) if (re.test(title)) return icon;
  return 'search';
}
