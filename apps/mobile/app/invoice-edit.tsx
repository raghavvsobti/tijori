import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { DateField } from '../components/date-field';
import { FormInput, FormRow, num } from '../components/form';
import { Text } from '../components/text';
import { Card, Chip, GroupLabel, Icon, NavLink, PrimaryButton, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { newId } from '../lib/ids';
import {
  COUNTRIES,
  CURRENCIES,
  INVOICES_KEY,
  INVOICE_PROFILE_KEY,
  decimalsOf,
  draftInvoice,
  emptyProfile,
  formatAmount,
  lineAmount,
  parseAmount,
  pastClients,
  presetFor,
  totals,
  type Invoice,
  type InvoiceProfile,
  type TaxMode,
} from '../lib/invoice/model';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';
import { Lines } from '../components/lines';

const plain = (minor: number, currency: string): string => (minor ? (minor / 10 ** decimalsOf(currency)).toString() : '');

/** Make an invoice, or change one. `copy` starts a new one from an old one's client and lines. */
export default function InvoiceEdit() {
  const { p } = useTheme();
  const router = useRouter();
  const { id, copy } = useLocalSearchParams<{ id?: string; copy?: string }>();
  const { settings } = useAppState();
  const [invoices, setInvoices] = usePersisted<Invoice[]>(settings, INVOICES_KEY, []);
  const [profile] = usePersisted<InvoiceProfile>(settings, INVOICE_PROFILE_KEY, emptyProfile());
  const existing = invoices.find((i) => i.id === id);
  const [inv, setInv] = useState<Invoice>(() => {
    if (existing) return existing;
    const fresh = draftInvoice(profile, invoices, todayIso(), newId('inv'), new Date().toISOString());
    const from = invoices.find((i) => i.id === copy);
    return from
      ? {
          ...fresh,
          country: from.country,
          currency: from.currency,
          to: { ...from.to },
          items: from.items.map((x) => ({ ...x })),
          taxMode: from.taxMode,
          taxName: from.taxName,
          taxRate: from.taxRate,
          discount: from.discount,
          payment: from.payment,
          notes: from.notes,
        }
      : fresh;
  });
  // what is being typed in the money and number boxes, kept as text so "12." does not jump to "12"
  const [rates, setRates] = useState<string[]>(() => inv.items.map((it) => plain(it.rate, inv.currency)));
  const [qtys, setQtys] = useState<string[]>(() => inv.items.map((it) => String(it.qty)));
  const [discount, setDiscount] = useState(() => plain(inv.discount, inv.currency));
  const [rate, setRate] = useState(() => String(inv.taxRate));
  const set = (patch: Partial<Invoice>) => setInv((v) => ({ ...v, ...patch }));
  const to = (patch: Partial<Invoice['to']>) => setInv((v) => ({ ...v, to: { ...v.to, ...patch } }));
  const tax = presetFor(inv.country);
  const clients = useMemo(() => pastClients(invoices), [invoices]);
  const tot = totals(inv);

  const pickCountry = (code: string) => {
    const c = presetFor(code);
    // a new country brings its own money and tax. Prices typed so far keep their digits.
    setInv((v) => ({
      ...v,
      country: c.code,
      currency: c.currency,
      taxMode: c.rate > 0 ? 'single' : 'none',
      taxName: c.taxName,
      taxRate: c.rate,
      items: v.items.map((it, i) => ({ ...it, rate: parseAmount(rates[i] ?? '', c.currency) })),
      discount: parseAmount(discount, c.currency),
    }));
    setRate(String(c.rate));
  };
  const pickCurrency = (currency: string) => setInv((v) => ({ ...v, currency, items: v.items.map((it, i) => ({ ...it, rate: parseAmount(rates[i] ?? '', currency) })), discount: parseAmount(discount, currency) }));
  const item = (i: number, patch: Partial<Invoice['items'][number]>) => setInv((v) => ({ ...v, items: v.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) }));
  const addItem = () => {
    setInv((v) => ({ ...v, items: [...v.items, { desc: '', qty: 1, rate: 0 }] }));
    setRates((r) => [...r, '']);
    setQtys((q) => [...q, '1']);
  };
  const dropItem = (i: number) => {
    setInv((v) => ({ ...v, items: v.items.filter((_, k) => k !== i) }));
    setRates((r) => r.filter((_, k) => k !== i));
    setQtys((q) => q.filter((_, k) => k !== i));
  };
  const taxMode = (m: TaxMode) => set({ taxMode: m, taxName: m === 'split' ? 'GST' : inv.country === 'IN' && m === 'single' ? 'IGST' : inv.taxName === 'IGST' ? tax.taxName : inv.taxName || tax.taxName || 'Tax' });

  const clash = invoices.some((i) => i.id !== inv.id && i.number.trim().toLowerCase() === inv.number.trim().toLowerCase());
  const missing = !inv.to.name.trim()
    ? 'Add the client’s name.'
    : !inv.number.trim()
      ? 'Give it a number.'
      : clash
        ? 'Another invoice already has this number.'
        : tot.subtotal <= 0
          ? 'Add at least one line with a price.'
          : inv.due && inv.due < inv.date
            ? 'The due date is before the invoice date.'
            : '';
  const save = () => {
    if (missing) return;
    const clean: Invoice = { ...inv, number: inv.number.trim(), items: inv.items.filter((it) => it.desc.trim() || lineAmount(it) > 0), updatedAt: new Date().toISOString() };
    if (!clean.due) delete clean.due;
    setInvoices(existing ? invoices.map((i) => (i.id === clean.id ? clean : i)) : [clean, ...invoices]);
    router.replace(`/invoice?id=${clean.id}`);
  };

  return (
    <SheetScreen
      testID="invoice-edit.screen"
      title={existing ? 'Edit invoice' : 'New invoice'}
      left={<NavLink label="Cancel" onPress={() => router.back()} />}
      right={<NavLink label="Save" bold onPress={save} testID="invoice-edit.save" {...(missing ? { color: p.sub } : {})} />}
      footer={
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={{ fontSize: 14, color: p.sub }}>{tot.tax > 0 ? `Total with ${tot.taxes.map((t) => t.label).join(' + ')}` : 'Total'}</Text>
            <Text testID="invoice-edit.total" style={{ fontSize: 22, fontWeight: '800', letterSpacing: -0.4, color: p.text }}>
              {formatAmount(tot.total, inv.currency)}
            </Text>
          </View>
          {missing ? (
            <Text testID="invoice-edit.missing" style={{ fontSize: 13, color: p.sub }}>
              {missing}
            </Text>
          ) : null}
        </View>
      }
    >
      <GroupLabel>Bill to</GroupLabel>
      {clients.length > 0 && !existing ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {clients.slice(0, 8).map((c) => (
            <Chip key={c.name} testID={`invoice-edit.client.${c.name}`} label={c.name} on={inv.to.name === c.name} onPress={() => set({ to: { ...c } })} />
          ))}
        </View>
      ) : null}
      <Card>
        <FormRow label="Client">
          <FormInput testID="invoice-edit.to.name" value={inv.to.name} onChange={(name) => to({ name })} placeholder="Person or company" caps />
        </FormRow>
        <FormRow label="Email">
          <FormInput testID="invoice-edit.to.email" value={inv.to.email} onChange={(email) => to({ email })} placeholder="For sending by email" keyboard="email-address" raw />
        </FormRow>
        <FormRow label="WhatsApp">
          <FormInput testID="invoice-edit.to.phone" value={inv.to.phone} onChange={(phone) => to({ phone })} placeholder="With country code" keyboard="phone-pad" />
        </FormRow>
        <FormRow label={`Their ${tax.idLabel}`} last>
          <FormInput testID="invoice-edit.to.taxId" value={inv.to.taxId} onChange={(taxId) => to({ taxId })} placeholder="If they gave one" caps />
        </FormRow>
      </Card>
      <Card>
        <Lines testID="invoice-edit.to.address" value={inv.to.address} onChange={(address) => to({ address })} placeholder={'Client address\nCity, country'} rows={2} />
      </Card>

      <GroupLabel>Country and money</GroupLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {COUNTRIES.map((c) => (
          <Chip key={c.code} testID={`invoice-edit.country.${c.code}`} label={c.name} on={inv.country === c.code} onPress={() => pickCountry(c.code)} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CURRENCIES.map((c) => (
          <Chip key={c} testID={`invoice-edit.currency.${c}`} label={c} on={inv.currency === c} onPress={() => pickCurrency(c)} />
        ))}
      </View>

      <GroupLabel>Invoice</GroupLabel>
      <Card>
        <FormRow label="Number">
          <FormInput testID="invoice-edit.number" value={inv.number} onChange={(number) => set({ number })} placeholder="INV-2026-001" caps />
        </FormRow>
        <FormRow label="Date">
          <DateField testID="invoice-edit.date" value={inv.date} onChange={(date) => set({ date })} title="Invoice date" />
        </FormRow>
        <FormRow label="Due" last>
          <DateField testID="invoice-edit.due" value={inv.due ?? ''} onChange={(due) => set({ due })} title="Pay by" placeholder="No due date" min={inv.date} optional />
        </FormRow>
      </Card>

      <GroupLabel>What you are billing for</GroupLabel>
      {inv.items.map((it, i) => (
        <Card key={i} testID={`invoice-edit.item.${i}`}>
          <FormRow label={`Line ${i + 1}`}>
            <FormInput testID={`invoice-edit.item.${i}.desc`} value={it.desc} onChange={(desc) => item(i, { desc })} placeholder="Work done or thing sold" />
            {inv.items.length > 1 ? (
              <Pressable testID={`invoice-edit.item.${i}.remove`} accessibilityRole="button" accessibilityLabel={`Remove line ${i + 1}`} onPress={() => dropItem(i)} hitSlop={10}>
                <Icon name="close" size={18} color={p.sub} />
              </Pressable>
            ) : null}
          </FormRow>
          <FormRow label="Quantity">
            <FormInput
              testID={`invoice-edit.item.${i}.qty`}
              value={qtys[i] ?? ''}
              onChange={(t) => {
                setQtys((q) => q.map((x, k) => (k === i ? t : x)));
                const n = num(t);
                item(i, { qty: Number.isFinite(n) && n > 0 ? n : 0 });
              }}
              placeholder="1"
              keyboard="decimal-pad"
            />
          </FormRow>
          <FormRow label={`Price each, ${inv.currency}`} last>
            <FormInput
              testID={`invoice-edit.item.${i}.rate`}
              value={rates[i] ?? ''}
              onChange={(t) => {
                setRates((r) => r.map((x, k) => (k === i ? t : x)));
                item(i, { rate: Math.max(0, parseAmount(t, inv.currency)) });
              }}
              placeholder="0.00"
              keyboard="decimal-pad"
            />
            <Text testID={`invoice-edit.item.${i}.amount`} style={{ fontSize: 15, fontWeight: '700', color: p.sub }}>
              {formatAmount(lineAmount(it), inv.currency).replace(`${inv.currency} `, '')}
            </Text>
          </FormRow>
        </Card>
      ))}
      <PrimaryButton testID="invoice-edit.add-item" tone="plain" label="Add another line" onPress={addItem} />

      <GroupLabel>Tax</GroupLabel>
      <Segmented<TaxMode>
        testID="invoice-edit.tax"
        options={
          tax.split
            ? [
                { key: 'none', label: 'No tax' },
                { key: 'split', label: 'CGST + SGST' },
                { key: 'single', label: 'IGST' },
              ]
            : [
                { key: 'none', label: 'No tax' },
                { key: 'single', label: inv.taxName || tax.taxName || 'Tax' },
              ]
        }
        value={!tax.split && inv.taxMode === 'split' ? 'single' : inv.taxMode}
        onChange={taxMode}
      />
      {inv.taxMode !== 'none' ? (
        <Card>
          {inv.taxMode === 'single' ? (
            <FormRow label="Called">
              <FormInput testID="invoice-edit.tax.name" value={inv.taxName} onChange={(taxName) => set({ taxName })} placeholder="VAT" caps />
            </FormRow>
          ) : null}
          <FormRow label="Rate, %" last>
            <FormInput
              testID="invoice-edit.tax.rate"
              value={rate}
              onChange={(t) => {
                setRate(t);
                const n = num(t);
                set({ taxRate: Number.isFinite(n) && n >= 0 && n <= 100 ? n : 0 });
              }}
              placeholder={String(tax.rate)}
              keyboard="decimal-pad"
            />
          </FormRow>
        </Card>
      ) : null}
      <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>
        {tax.rate > 0
          ? `${tax.name}: the standard ${tax.taxName} rate is ${tax.rate}%.${tax.split ? ' Same state: CGST + SGST. Another state: IGST.' : ''} Some goods and services have a lower rate or none. Change the rate if yours does.`
          : `${tax.name} has no national tax on invoices. Add a rate here if your sale needs one.`}
      </Text>

      <Card>
        <FormRow label={`Discount, ${inv.currency}`} last>
          <FormInput
            testID="invoice-edit.discount"
            value={discount}
            onChange={(t) => {
              setDiscount(t);
              set({ discount: Math.max(0, parseAmount(t, inv.currency)) });
            }}
            placeholder="None"
            keyboard="decimal-pad"
          />
        </FormRow>
      </Card>
      {tot.tax > 0 || tot.discount > 0 ? (
        <Card style={{ padding: 14, gap: 6 }}>
          {[['Subtotal', tot.subtotal] as const, ...(tot.discount > 0 ? [['Discount', -tot.discount] as const] : []), ...tot.taxes.map((t) => [t.label, t.amount] as const)].map(([k, v]) => (
            <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 14, color: p.sub }}>{k}</Text>
              <Text style={{ fontSize: 14, fontWeight: '600', color: p.text }}>{formatAmount(v, inv.currency)}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      <GroupLabel>How to pay</GroupLabel>
      <Card>
        <Lines testID="invoice-edit.payment" value={inv.payment} onChange={(payment) => set({ payment })} placeholder={'Bank name\nIBAN or account number, or UPI ID'} rows={3} />
      </Card>
      <GroupLabel>Notes</GroupLabel>
      <Card>
        <Lines testID="invoice-edit.notes" value={inv.notes} onChange={(notes) => set({ notes })} placeholder="Anything the client should know" rows={2} />
      </Card>
    </SheetScreen>
  );
}
