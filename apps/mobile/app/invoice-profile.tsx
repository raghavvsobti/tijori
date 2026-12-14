import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FormInput, FormRow } from '../components/form';
import { Lines } from '../components/lines';
import { Text } from '../components/text';
import { Card, Chip, GroupLabel, NavLink, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { COUNTRIES, INVOICE_PROFILE_KEY, emptyProfile, presetFor, type InvoiceProfile } from '../lib/invoice/model';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';

/** Your own details: saved once, stamped on every new invoice. */
export default function InvoiceProfilePage() {
  const { p } = useTheme();
  const router = useRouter();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { settings } = useAppState();
  const [saved, setSaved] = usePersisted<InvoiceProfile>(settings, INVOICE_PROFILE_KEY, emptyProfile());
  const [f, setF] = useState<InvoiceProfile>(saved);
  const me = (patch: Partial<InvoiceProfile['me']>) => setF({ ...f, me: { ...f.me, ...patch } });
  const tax = presetFor(f.country);
  const ok = f.me.name.trim().length > 0;
  const save = () => {
    if (!ok) return;
    setSaved({ ...f, prefix: f.prefix.trim().toUpperCase() || 'INV' });
    if (next) router.replace('/invoice-edit');
    else router.back();
  };
  return (
    <SheetScreen
      testID="invoice-profile.screen"
      title="My details"
      left={<NavLink label="Cancel" onPress={() => router.back()} />}
      right={<NavLink label="Save" bold onPress={save} testID="invoice-profile.save" {...(ok ? {} : { color: p.sub })} />}
    >
      <Text style={{ fontSize: 14, lineHeight: 20, color: p.sub, paddingHorizontal: 4 }}>This is the "from" on your invoices. Change it any time. Invoices already made keep what they said.</Text>
      <Card>
        <FormRow label="Name">
          <FormInput testID="invoice-profile.name" value={f.me.name} onChange={(name) => me({ name })} placeholder="You or your business" caps />
        </FormRow>
        <FormRow label="Email">
          <FormInput testID="invoice-profile.email" value={f.me.email} onChange={(email) => me({ email })} placeholder="you@example.com" keyboard="email-address" raw />
        </FormRow>
        <FormRow label="Phone" last>
          <FormInput testID="invoice-profile.phone" value={f.me.phone} onChange={(phone) => me({ phone })} placeholder="+971 50 000 0000" keyboard="phone-pad" />
        </FormRow>
      </Card>
      <GroupLabel>Address</GroupLabel>
      <Card>
        <Lines testID="invoice-profile.address" value={f.me.address} onChange={(address) => me({ address })} placeholder={'Building, street\nCity, country'} />
      </Card>
      <GroupLabel>Where you bill from</GroupLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {COUNTRIES.map((c) => (
          <Chip key={c.code} testID={`invoice-profile.country.${c.code}`} label={c.name} on={f.country === c.code} onPress={() => setF({ ...f, country: c.code })} />
        ))}
      </View>
      <Text style={{ fontSize: 13, color: p.sub, paddingHorizontal: 4 }}>
        {tax.rate > 0 ? `New invoices start in ${tax.currency} with ${tax.taxName} at ${tax.rate}%. You can change both on each invoice.` : `New invoices start in ${tax.currency} with no tax. You can add one on each invoice.`}
      </Text>
      <Card>
        <FormRow label={tax.idLabel}>
          <FormInput testID="invoice-profile.taxId" value={f.me.taxId} onChange={(taxId) => me({ taxId })} placeholder="If you are registered" caps />
        </FormRow>
        <FormRow label="Number starts" last>
          <FormInput testID="invoice-profile.prefix" value={f.prefix} onChange={(prefix) => setF({ ...f, prefix })} placeholder="INV" caps />
        </FormRow>
      </Card>
      <GroupLabel>How clients pay you</GroupLabel>
      <Card>
        <Lines testID="invoice-profile.payment" value={f.payment} onChange={(payment) => setF({ ...f, payment })} placeholder={'Bank name\nAccount name\nIBAN or account number, or UPI ID'} rows={4} />
      </Card>
      <GroupLabel>Note at the bottom</GroupLabel>
      <Card>
        <Lines testID="invoice-profile.notes" value={f.notes} onChange={(notes) => setF({ ...f, notes })} placeholder="Thank you for your business." rows={2} />
      </Card>
    </SheetScreen>
  );
}
