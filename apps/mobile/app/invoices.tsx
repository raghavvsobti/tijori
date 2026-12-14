import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../components/text';
import { Card, Chip, GroupLabel, NavLink, PrimaryButton, Row, SettingRow, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { INVOICES_KEY, INVOICE_PROFILE_KEY, emptyProfile, formatAmount, isOverdue, niceDate, totals, type Invoice, type InvoiceProfile } from '../lib/invoice/model';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';

type Filter = 'all' | 'unpaid' | 'paid';
const PAGE_SIZE = 20;

/** Every invoice you have made, newest first, with what is still owed to you. */
export default function Invoices() {
  const { p } = useTheme();
  const router = useRouter();
  const { settings } = useAppState();
  const [invoices] = usePersisted<Invoice[]>(settings, INVOICES_KEY, []);
  const [profile] = usePersisted<InvoiceProfile>(settings, INVOICE_PROFILE_KEY, emptyProfile());
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE_SIZE);
  const today = todayIso();
  const sorted = useMemo(() => [...invoices].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)), [invoices]);
  const list = sorted.filter((i) => filter === 'all' || i.status === filter);
  // what clients still owe, per currency: different monies are never added together
  const owed = useMemo(() => {
    const by = new Map<string, number>();
    for (const i of invoices) if (i.status === 'unpaid') by.set(i.currency, (by.get(i.currency) ?? 0) + totals(i).total);
    return [...by];
  }, [invoices]);
  const ready = profile.me.name.trim().length > 0;
  return (
    <SheetScreen
      testID="invoices.screen"
      title="Invoices"
      left={<NavLink label="Done" onPress={() => router.back()} testID="invoices.close" />}
      right={<NavLink label="New" bold onPress={() => router.push(ready ? '/invoice-edit' : '/invoice-profile?next=1')} testID="invoices.new" />}
    >
      {owed.length > 0 ? (
        <Card style={{ padding: 16, gap: 6 }}>
          <Text style={{ fontSize: 13, color: p.sub }}>Clients owe you</Text>
          {owed.map(([cur, minor]) => (
            <Text key={cur} testID={`invoices.owed.${cur}`} style={{ fontSize: 26, fontWeight: '800', letterSpacing: -0.5, color: p.text }}>
              {formatAmount(minor, cur)}
            </Text>
          ))}
        </Card>
      ) : null}
      <Card>
        <SettingRow
          testID="invoices.profile"
          icon="family"
          iconTone="blue"
          label="My details"
          hint={ready ? `${profile.me.name}. Goes on every new invoice` : 'Your name, address, tax number and how to pay you'}
          onPress={() => router.push('/invoice-profile')}
          last
        />
      </Card>
      {invoices.length === 0 ? (
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: 28 }}>
          <Text style={{ fontSize: 19, fontWeight: '700', color: p.text }}>No invoices yet</Text>
          <Text style={{ fontSize: 15, lineHeight: 21, color: p.sub, textAlign: 'center', maxWidth: 320 }}>Make one in a minute. Tax is worked out for the country you pick, and it goes out as a PDF.</Text>
          <View style={{ alignSelf: 'stretch' }}>
            <PrimaryButton testID="invoices.first" label={ready ? 'New invoice' : 'Add my details first'} onPress={() => router.push(ready ? '/invoice-edit' : '/invoice-profile?next=1')} />
          </View>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['all', 'unpaid', 'paid'] as const).map((f) => (
              <Chip
                key={f}
                testID={`invoices.filter.${f}`}
                label={f === 'all' ? `All ${invoices.length}` : f === 'unpaid' ? 'Unpaid' : 'Paid'}
                on={filter === f}
                onPress={() => {
                  setFilter(f);
                  setShown(PAGE_SIZE);
                }}
              />
            ))}
          </View>
          <GroupLabel>{list.length === 1 ? '1 invoice' : `${list.length} invoices`}</GroupLabel>
          {list.length === 0 ? <Text style={{ fontSize: 15, color: p.sub, paddingHorizontal: 4 }}>None here.</Text> : null}
          {list.length > 0 ? (
            <Card testID="invoices.list">
              {list.slice(0, shown).map((inv, i, arr) => {
                const late = isOverdue(inv, today);
                return (
                  <Row
                    key={inv.id}
                    testID={`invoices.row.${inv.number}`}
                    icon="doc"
                    iconTone={inv.status === 'paid' ? 'green' : late ? 'red' : 'orange'}
                    title={inv.to.name || 'No client name'}
                    meta={`${inv.number} · ${niceDate(inv.date)}`}
                    value={formatAmount(totals(inv).total, inv.currency)}
                    subValue={inv.status === 'paid' ? 'Paid' : late ? 'Overdue' : inv.due ? `Due ${niceDate(inv.due)}` : 'Unpaid'}
                    valueColor={inv.status === 'paid' ? p.pos : late ? p.neg : p.text}
                    chevron
                    onPress={() => router.push(`/invoice?id=${inv.id}`)}
                    last={i === arr.length - 1}
                  />
                );
              })}
            </Card>
          ) : null}
          {list.length > shown ? <PrimaryButton testID="invoices.more" tone="plain" label={`Show ${Math.min(PAGE_SIZE, list.length - shown)} more`} onPress={() => setShown(shown + PAGE_SIZE)} /> : null}
        </>
      )}
    </SheetScreen>
  );
}
