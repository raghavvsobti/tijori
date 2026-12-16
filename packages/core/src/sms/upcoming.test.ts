import { describe, expect, it } from 'vitest';
import { parseBankSms } from './parse';
import { BANK_PROFILES } from './profiles';
import { UPI_PROFILES } from './upi';
import { genericProfile } from './generic';
import { isUpcoming } from './upcoming';

const axis = genericProfile('Axis Bank', ['AXISBK'], 'INR');
const read = (sender: string, body: string) => parseBankSms({ id: 'n', sender, body, receivedAt: '2026-12-16T22:58' }, [...BANK_PROFILES, ...UPI_PROFILES, axis]);

describe('upcoming payments', () => {
  it('are not a spend yet: autopay, mandate and scheduled notices', () => {
    expect(read('AX-AXISBK-S', 'For the upcoming mandate set for 18-12-26, INR 938.90 will be debited from your A/c towards WWW AIRTEL IN for UPI Mandate, 669757653167. To stop execution, pause mandate - Axis Bank').type).toBe('upcoming');
    expect(read('GPAY', 'Upcoming Autopay payment to WWW AIRTEL IN Autopay payment of ₹938.90 to WWW AIRTEL IN is scheduled for Dec 18, 2026. Make sure to have sufficient balance in your bank account. Tap to view details.').type).toBe(
      'upcoming',
    );
    expect(isUpcoming('Rs 499 is to be debited on 20-12 for Netflix')).toBe(true);
    expect(isUpcoming('Pre-debit notification: INR 1,200 for SIP on 05-01')).toBe(true);
  });

  it('leave real debits alone', () => {
    for (const body of [
      'INR 938.90 debited from A/c XX1234 on 18-12-26 towards WWW AIRTEL IN UPI Mandate',
      'You paid ₹200 to Swiggy',
      'Purchase of AED 95.00 at ENOC with card ending 2119.',
      'Autopay of ₹938.90 to WWW AIRTEL IN was successful',
    ]) {
      expect(isUpcoming(body)).toBe(false);
    }
  });
});
