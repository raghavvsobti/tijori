import { describe, expect, it } from 'vitest';
import { merchantOf, parseBankStatement } from './bank-import';

// Made-up statement in the Axis PDF layout. Two accounts; the first has lines, one of which runs over a page break.
const head = `AXIS BANK Relationship Statement for the period from: 01-11-2026 to 30-11-2026
Savings Account(s)
Statement for Account No. XXXXXXXXXXX4321 for the period from 01-11-2026 to 30-11-2026
Date Transaction Details Chq No. Withdrawal Deposits Balance
Opening Balance 10,000.00
`;
const tail = `Closing Balance 7,860.00
Total 2,200.00 60.00
Statement for Account No. XXXXXXXXXXX9876 for the period from 01-11-2026 to 30-11-2026
Date Transaction Details Chq No. Withdrawal Deposits Balance
Opening Balance 0.00
Closing Balance 0.00
Total 0.00 0.00
Deposit(s)
XXXXXXXXXXX4647 NRORI 6.6 INR 134,034.00 146,873.00 139,419.00 17/0 16-04-2027
`;

// As pdftotext -raw gives it: amounts on their own line after the details.
const raw =
  head +
  `06-11-2026 ACH-CR-SAMPLE PLATFORMS
LIMI-NACH-1234567-1234567
0.00 60.00 10,060.00
09-11-2026 UPI/P2M/104442959000/STREAMINGCO
MPANY/HDFC BANK/Executio//P2V/
1,000.00 0.00 9,060.00
28-11-2026 UPI/P2M/669898238215/CORNER CAFE 700.00 0.00 8,360.00
Page 2 of 5
Date Transaction Details Chq No. Withdrawal Deposits Balance
/UPI/YES BANK LIMITED YBS
30-11-2026 UPI TO MERCHANT : SAMPLE STORE
(670055805955)
500.00 0.00 7,860.00
` +
  tail;

// As the phone reads it (by position): amounts on the date line, details wrap below.
const byPosition =
  head +
  `06-11-2026     ACH-CR-SAMPLE PLATFORMS                    0.00     60.00     10,060.00
               LIMI-NACH-1234567-1234567
09-11-2026     UPI/P2M/104442959000/STREAMINGCO       1,000.00      0.00      9,060.00
               MPANY/HDFC BANK/Executio//P2V/
28-11-2026     UPI/P2M/669898238215/CORNER CAFE         700.00      0.00      8,360.00
                                     Page 2 of 5
  Date        Transaction Details        Chq No.    Withdrawal   Deposits   Balance
               /UPI/YES BANK LIMITED YBS
30-11-2026     UPI TO MERCHANT : SAMPLE STORE           500.00      0.00      7,860.00
               (670055805955)
` +
  tail;

describe('Axis PDF statement', () => {
  for (const [name, text] of [
    ['raw text', raw],
    ['text by position', byPosition],
  ] as const) {
    it(`reads every line from ${name}`, () => {
      const st = parseBankStatement({ text });
      expect(st.format).toBe('axis');
      expect(st.account).toBe('4321');
      expect(st.closingMinor).toBe(786000);
      expect(st.rows.map((r) => [r.date, r.minor, r.merchant])).toEqual([
        ['2026-11-06', 6000, 'SAMPLE PLATFORMS LIMI'],
        ['2026-11-09', -100000, 'STREAMINGCOMPANY'],
        ['2026-11-28', -70000, 'CORNER CAFE'],
        ['2026-11-30', -50000, 'SAMPLE STORE'],
      ]);
      expect(st.rows[2]!.narration).toBe('UPI/P2M/669898238215/CORNER CAFE/UPI/YES BANK LIMITED YBS');
    });
  }

  it('picks the account by its last 4 digits', () => {
    expect(parseBankStatement({ text: raw, account: '9876' }).rows).toHaveLength(0);
    expect(() => parseBankStatement({ text: raw, account: '1111' })).toThrow(/ending 4321 or 9876, not 1111/);
  });

  it('refuses a statement whose lines do not add up', () => {
    expect(() => parseBankStatement({ text: raw.replace('9,060.00', '9,160.00') })).toThrow(/does not add up/);
  });

  it('names merchants from Axis PDF details', () => {
    expect(merchantOf('UPI TRANSFER TO JOHN DOE (244841250956)')).toBe('JOHN DOE');
    expect(merchantOf('ACH-CR-NTPC- 1ST INT-DIV 26-NACH-NT0611262736133-')).toBe('NTPC- 1ST INT-DIV 26');
  });
});
