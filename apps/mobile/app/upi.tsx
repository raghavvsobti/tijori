import { PLAY_BUILD } from '../lib/distribution';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { UPI_APPS, WALLET_APPS } from '@tijori/core';
import { Card, GroupLabel, Icon, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { accountLabel } from '../lib/present';
import { linkUpi, upiAccount } from '../lib/upi-link';
import { useTheme } from '../lib/theme';
import { isNotificationAccessGranted, lastUpiNotification, openNotificationAccessSettings } from '../modules/sms-reader';
import { whenLabel } from '../lib/present';

/** Google Pay, PhonePe, Paytm, BHIM and Google Wallet: turn on notification access, pick the account UPI pays from. */
export default function Upi() {
  const router = useRouter();
  const { p } = useTheme();
  const { accounts, saveAccount } = useAppState();
  const [granted, setGranted] = useState(isNotificationAccessGranted());
  const [last, setLast] = useState(lastUpiNotification());
  const linked = upiAccount(accounts);
  const banks = accounts.filter((a) => a.kind !== 'cash');
  const tapCards = banks.filter((a) => a.last4);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        setGranted(isNotificationAccessGranted());
        setLast(lastUpiNotification());
      }
    });
    return () => sub.remove();
  }, []);

  const link = (id: string | null) => linkUpi(accounts, id).forEach(saveAccount);

  if (PLAY_BUILD) return <SheetScreen title="UPI payments" left={<NavLink label="Close" onPress={close} />}><Text>Paste the payment message in Add expense/income, or enter it manually. This version does not read other apps’ notifications.</Text></SheetScreen>;
  return (
    <SheetScreen testID="upi.screen" title="UPI apps" left={<NavLink label="Close" onPress={close} />}>
      <Text style={{ marginHorizontal: 4, fontSize: 15, lineHeight: 21, color: p.sub2 }}>
        Tijori reads payment notifications from {[...UPI_APPS, ...WALLET_APPS].map((a) => a.app).join(', ')}. Only these apps. If your bank also sends an SMS for the same payment, Tijori counts it once.
      </Text>

      <GroupLabel>Step 1 · Notification access</GroupLabel>
      <Card>
        <Row
          testID="upi.access"
          icon={granted ? 'check' : 'bell'}
          iconTone={granted ? 'green' : 'orange'}
          title={granted ? 'Allowed' : 'Not allowed yet'}
          meta={granted ? 'Tijori sees UPI payment notifications' : 'Tap, find Tijori in the list, turn it on'}
          chevron={!granted}
          {...(granted ? {} : { onPress: openNotificationAccessSettings })}
          last
        />
      </Card>
      {granted ? (
        <Text testID="upi.last" style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>
          {last ? `Last seen ${whenLabel(last.receivedAt, new Date())}: ${last.body}` : 'No UPI notification seen yet. Send yourself ₹1 to test.'}
        </Text>
      ) : null}
      {Platform.OS !== 'android' ? (
        <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Only Android lets apps read UPI app notifications. On iPhone and the web, add these by hand or from the Android phone with Family sync.</Text>
      ) : null}

      <GroupLabel>Step 2 · UPI pays from</GroupLabel>
      <Card>
        {banks.map((a, i) => (
          <Row
            key={a.id}
            testID={`upi.account.${a.institution}`}
            icon="bank"
            iconTone="blue"
            title={accountLabel(a)}
            meta={a.currency}
            trailing={a.id === linked?.id ? <Icon name="check" size={18} color={p.link} width={2.6} /> : undefined}
            onPress={() => link(a.id)}
            last={i === banks.length - 1}
          />
        ))}
      </Card>
      {linked ? (
        <PrimaryButton tone="plain" label="Stop reading UPI apps" onPress={() => link(null)} />
      ) : (
        <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Pick the bank account linked to your UPI ID. Until you do, Tijori uses your first INR bank.</Text>
      )}

      <GroupLabel>Google Wallet · card taps</GroupLabel>
      {tapCards.length ? (
        <Card>
          {tapCards.map((a, i) => (
            <Row key={a.id} testID={`upi.wallet.${a.last4}`} icon={a.kind === 'card' ? 'card' : 'bank'} iconTone="blue" title={accountLabel(a)} meta={`••${a.last4} · ${a.currency}`} last={i === tapCards.length - 1} />
          ))}
        </Card>
      ) : null}
      <Text testID="upi.wallet.help" style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>
        {tapCards.length
          ? 'Each tap in Google Wallet adds a spend to the card with the same last 4 digits. Taps abroad wait for the bank SMS, which has the charged amount.'
          : 'Add the last 4 digits to a card in Accounts. Each tap in Google Wallet then adds a spend to that card.'}
      </Text>
    </SheetScreen>
  );
}
