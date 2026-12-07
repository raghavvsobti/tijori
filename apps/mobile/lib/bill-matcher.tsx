import { useEffect } from 'react';
import { useAppState } from './app-state';
import { BILLS_KEY, markPaid, matchBill, type Bill } from './bills';
import { nowLocal } from './clock';
import { readJson, writeJson } from './persisted';

/** Marks a bill paid when a matching spend arrives (from SMS, a UPI alert or by hand). Looks at the
 *  last 40 days of entries each time the ledger changes. An entry pays one bill at most, once. */
export function BillMatcher() {
  const { settings, store, version } = useAppState();
  useEffect(() => {
    let bills = readJson<Bill[]>(settings, BILLS_KEY, []);
    if (!bills.length) return;
    const used = new Set(bills.flatMap((b) => b.payments.map((p) => p.entryId).filter(Boolean)));
    const since = nowLocal().slice(0, 10);
    const from = new Date(`${since}T00:00:00`);
    from.setDate(from.getDate() - 40);
    const fromIso = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
    let changed = false;
    for (const e of store.entries()) {
      if (e.occurredAt.slice(0, 10) < fromIso || used.has(e.id)) continue;
      const m = matchBill(e, bills);
      if (!m) continue;
      bills = bills.map((b) => (b.id === m.bill.id ? markPaid(b, m.due, e.occurredAt.slice(0, 10), m.amountMinor, e.id) : b));
      used.add(e.id);
      changed = true;
    }
    if (changed) writeJson(settings, BILLS_KEY, bills);
  }, [settings, store, version]);
  return null;
}
