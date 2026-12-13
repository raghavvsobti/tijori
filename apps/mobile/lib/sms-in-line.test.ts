import { describe, expect, it } from 'vitest';
import { smsInLine } from './sms-in-line';

describe('iPhone Shortcut messages', () => {
  it('says what each message became', () => {
    expect(smsInLine('candidate')).toMatch(/Review/);
    expect(smsInLine('saved')).toMatch(/Saved/);
    expect(smsInLine('balance-checked')).toMatch(/Balance/);
    expect(smsInLine('skipped')).toMatch(/Skipped/);
  });
});
