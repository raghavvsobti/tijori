import { useMemo, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { InvoicePaper } from '../components/invoice-paper';
import { Text } from '../components/text';
import { Card, NavLink, PrimaryButton, SettingRow, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { layoutInvoice } from '../lib/invoice/layout';
import { INVOICES_KEY, formatAmount, isOverdue, niceDate, totals, type Invoice } from '../lib/invoice/model';
import { downloadPdf, mailUrl, openLink, openPdf, sharePdf, whatsappUrl } from '../lib/invoice/share';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';

const sure = (title: string, body: string, yes: string): Promise<boolean> =>
  Platform.OS === 'web'
    ? Promise.resolve(window.confirm(`${title}\n\n${body}`))
    : new Promise((resolve) =>
        Alert.alert(title, body, [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: yes, style: 'destructive', onPress: () => resolve(true) },
        ]),
      );

/** One invoice as it will arrive: the paper itself, and the ways to send it. */
export default function InvoiceView() {
  const { p } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { settings } = useAppState();
  const [invoices, setInvoices] = usePersisted<Invoice[]>(settings, INVOICES_KEY, []);
  const inv = invoices.find((i) => i.id === id);
  const pages = useMemo(() => (inv ? layoutInvoice(inv) : []), [inv]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/invoices'));
  if (!inv) {
    return (
      <SheetScreen testID="invoice.screen" title="Invoice" left={<NavLink label="Done" onPress={back} />}>
        <Text style={{ fontSize: 16, color: p.sub }}>This invoice is no longer here.</Text>
      </SheetScreen>
    );
  }
  const web = Platform.OS === 'web';
  const today = todayIso();
  const late = isOverdue(inv, today);
  const run = (fn: () => Promise<unknown> | void) => {
    setError('');
    setNote('');
    Promise.resolve()
      .then(fn)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  const setPaid = (paid: boolean) => {
    const next: Invoice = { ...inv, status: paid ? 'paid' : 'unpaid', updatedAt: new Date().toISOString() };
    if (paid) next.paidOn = today;
    else delete next.paidOn;
    setInvoices(invoices.map((i) => (i.id === inv.id ? next : i)));
  };
  const remove = () =>
    void sure(`Delete ${inv.number}?`, 'The invoice is removed from Tijori. A PDF you already sent stays with whoever has it.', 'Delete').then((yes) => {
      if (!yes) return;
      setInvoices(invoices.filter((i) => i.id !== inv.id));
      back();
    });
  return (
    <SheetScreen
      testID="invoice.screen"
      title={inv.number}
      left={<NavLink label="Done" onPress={back} testID="invoice.close" />}
      right={<NavLink label="Edit" bold onPress={() => router.push(`/invoice-edit?id=${inv.id}`)} testID="invoice.edit" />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <Text testID="invoice.total" style={{ fontSize: 24, fontWeight: '800', letterSpacing: -0.4, color: p.text }}>
          {formatAmount(totals(inv).total, inv.currency)}
        </Text>
        <Text testID="invoice.status" style={{ fontSize: 14, fontWeight: '700', color: inv.status === 'paid' ? p.pos : late ? p.neg : p.sub }}>
          {inv.status === 'paid' ? `Paid${inv.paidOn ? ` ${niceDate(inv.paidOn)}` : ''}` : late ? `Overdue since ${niceDate(inv.due!)}` : inv.due ? `Due ${niceDate(inv.due)}` : 'Unpaid'}
        </Text>
      </View>

      <PrimaryButton
        testID="invoice.share"
        label={web ? 'Share or download PDF' : 'Share PDF'}
        onPress={() =>
          run(async () => {
            const how = await sharePdf(inv);
            if (how === 'downloaded') setNote('PDF saved to your downloads. Attach it in WhatsApp or your mail.');
          })
        }
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <PrimaryButton
            testID="invoice.whatsapp"
            tone="plain"
            label="WhatsApp"
            onPress={() => run(() => (inv.to.phone.replace(/\D/g, '').length >= 8 ? openLink(whatsappUrl(inv)) : setError('Add the client’s WhatsApp number with its country code first. Tap Edit.')))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <PrimaryButton testID="invoice.email" tone="plain" label="Email" onPress={() => run(() => (inv.to.email.includes('@') ? openLink(mailUrl(inv)) : setError('Add the client’s email first. Tap Edit.')))} />
        </View>
      </View>
      <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>
        {web
          ? 'WhatsApp and Email open with the message written. A link cannot carry a file, so add the downloaded PDF there.'
          : 'Share PDF opens your apps: pick WhatsApp or Gmail and the PDF goes attached. The two buttons under it open a chat or a mail with the message written.'}
      </Text>
      {note ? (
        <Text testID="invoice.note" style={{ fontSize: 14, color: p.pos, paddingHorizontal: 4 }}>
          {note}
        </Text>
      ) : null}
      {error ? (
        <Text testID="invoice.error" style={{ fontSize: 14, color: p.neg, paddingHorizontal: 4 }}>
          {error}
        </Text>
      ) : null}

      <InvoicePaper testID="invoice.paper" pages={pages} />

      <Card>
        {web ? <SettingRow testID="invoice.open" icon="doc" iconTone="blue" label="Open the PDF in a new tab" hint="The browser's own PDF viewer, for printing" onPress={() => run(() => openPdf(inv))} /> : null}
        {web ? <SettingRow testID="invoice.download" icon="income" iconTone="blue" label="Download PDF" onPress={() => run(() => downloadPdf(inv))} /> : null}
        <SettingRow testID="invoice.paid" icon="check" iconTone="green" label="Paid" hint={inv.status === 'paid' ? 'The PDF says PAID' : 'Turn on when the money arrives'} switchValue={inv.status === 'paid'} onSwitch={setPaid} />
        <SettingRow testID="invoice.copy" icon="plus" iconTone="purple" label="Bill this client again" hint="A new invoice with the same client and lines" onPress={() => router.push(`/invoice-edit?copy=${inv.id}`)} />
        <SettingRow testID="invoice.delete" icon="close" iconTone="red" label="Delete invoice" onPress={remove} last />
      </Card>
    </SheetScreen>
  );
}
