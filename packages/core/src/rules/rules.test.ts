import { describe, expect, it } from 'vitest';
import { suggestCategory, ruleFromChoice } from './rules';
import { anEntry } from '@tijori/test-kit';

const rules = [
  { id: 'r1', categoryId: 'fuel', keywords: ['ENOC', 'ADNOC', 'EPPCO'] },
  { id: 'r2', categoryId: 'groceries', keywords: ['CARREFOUR', 'LULU', 'SPINNEYS'] },
  { id: 'r3', categoryId: 'transport', keywords: ['CAREEM'], accountId: 'acc_enbd' },
];

describe('suggestCategory', () => {
  it('matches a rule keyword in the merchant, ignoring case', () => {
    expect(suggestCategory({ merchant: 'pos enoc 1042', accountId: 'acc_enbd' }, rules, [])).toEqual({ categoryId: 'fuel', reason: 'rule', ruleId: 'r1' });
  });

  it('respects a rule limited to one account', () => {
    expect(suggestCategory({ merchant: 'CAREEM', accountId: 'acc_mashreq' }, rules, [])).toEqual({ categoryId: undefined, reason: 'none' });
  });

  it('falls back to the last category used for the same merchant', () => {
    const history = [
      anEntry({ merchant: 'Talabat', categoryId: 'dining', occurredAt: '2026-11-20T20:00' }),
      anEntry({ merchant: 'Talabat', categoryId: 'groceries', occurredAt: '2026-11-25T20:00' }),
    ];
    expect(suggestCategory({ merchant: 'TALABAT', accountId: 'x' }, rules, history)).toEqual({ categoryId: 'groceries', reason: 'history' });
  });

  it('suggests nothing for a merchant never seen', () => {
    expect(suggestCategory({ merchant: 'New Shop', accountId: 'x' }, rules, [])).toEqual({ categoryId: undefined, reason: 'none' });
  });

  it('suggests nothing when there is no merchant', () => {
    expect(suggestCategory({ accountId: 'x' }, rules, [])).toEqual({ categoryId: undefined, reason: 'none' });
  });
});

describe('ruleFromChoice ("Always use for ENOC")', () => {
  it('builds a rule from the first word of the merchant', () => {
    expect(ruleFromChoice('POS ENOC 1042', 'fuel', 'rule_9')).toEqual({ id: 'rule_9', categoryId: 'fuel', keywords: ['ENOC'] });
    expect(ruleFromChoice('AMZN Mktp US', 'shopping', 'rule_10')).toEqual({ id: 'rule_10', categoryId: 'shopping', keywords: ['AMZN'] });
  });
});
