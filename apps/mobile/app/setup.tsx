import { PLAY_BUILD } from '../lib/distribution';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BANK_PROFILES, type CurrencyCode } from '@tijori/core';
import { Card, GroupLabel, Icon, IconTile, PrimaryButton, noOutline, useKeyboardRoom } from '../components/ui';
import { useAppState, type CustomBank } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { CURRENCY_NAME } from '../lib/present';
import { useTheme, type IconName, type Tone } from '../lib/theme';

const CURRENCIES: CurrencyCode[] = ['AED', 'USD', 'INR'];
const STEPS = 6;

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** First-run onboarding: currencies, banks to read SMS from, two short explainers, opening cash,
 *  then the history import (skipped for now). */
export default function Setup() {
  const router = useRouter();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardRoom();
  const { completeSetup } = useAppState();
  const [step, setStep] = useState(0);
  const [currencies, setCurrencies] = useState<CurrencyCode[]>([]);
  const [banks, setBanks] = useState<string[]>([]);
  const [customBanks, setCustomBanks] = useState<CustomBank[]>([]);
  const [cashAmount, setCashAmount] = useState('');
  const primary = currencies[0] ?? 'AED';

  const next = () => setStep((s) => s + 1);
  const finish = () => {
    const minor = tryParseAmount(cashAmount, primary)?.minor ?? 0;
    completeSetup({ currencies, banks, customBanks, openingCashMinor: minor });
    router.replace({ pathname: '/tour', params: { from: 'setup' } });
  };

  const head: Record<number, [string, string]> = {
    0: ['Your currencies', 'Pick every currency you hold money in. They stay separate.'],
    1: ['Your banks', PLAY_BUILD ? 'Pick your banks, or add any other for your entries and imports.' : 'Pick your banks, or add any other. Tijori reads SMS only from these.'],
    2: ['Private by design', PLAY_BUILD ? 'Enter, paste or import transactions yourself.' : 'Every message is read on your phone.'],
    3: ['You stay in charge', 'Tijori asks before it saves anything new.'],
    4: ['Cash on hand', `How much cash do you have right now, in ${primary}?`],
    5: ['Old messages', PLAY_BUILD ? 'Import statements or paste individual messages to fill in history.' : 'Tijori can read past bank SMS to fill in your history.'],
  };
  const [title, sub] = head[step]!;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 14 }} {...kb.scrollProps}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
          <Pressable onPress={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} hitSlop={10} style={{ width: 60 }}>
            <Text style={{ fontSize: 17, color: step === 0 ? 'transparent' : p.accent }}>Back</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Step ${step + 1} of ${STEPS}`}>
            {Array.from({ length: STEPS }, (_, i) => (
              <View key={i} style={{ width: i === step ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i <= step ? p.accent : p.chev }} />
            ))}
          </View>
          <View style={{ width: 60 }} />
        </View>

        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 30, fontWeight: '700', letterSpacing: -0.4, color: p.text }}>{title}</Text>
          <Text style={{ fontSize: 15, color: p.sub }}>{sub}</Text>
        </View>

        {step === 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {CURRENCIES.map((code) => {
              const on = currencies.includes(code);
              return (
                <Pressable
                  key={code}
                  testID={`setup.currency.${code}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => setCurrencies((c) => toggle(c, code))}
                  style={{ width: '48.5%', height: 72, borderRadius: 14, borderWidth: 2, borderColor: on ? p.accent : p.card, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', gap: 2 }}
                >
                  <Text style={{ fontSize: 20, fontWeight: '700', color: p.text }}>{code}</Text>
                  <Text style={{ fontSize: 13, color: p.sub }}>{CURRENCY_NAME[code]}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {step === 1
          ? currencies.map((code) => {
              const list = BANK_PROFILES.filter((b) => b.currency === code);
              const mine = customBanks.filter((b) => b.currency === code);
              const rows = [
                ...list.map((b) => ({ key: b.bank, label: b.bank, on: banks.includes(b.bank), toggle: () => setBanks((x) => toggle(x, b.bank)) })),
                ...mine.map((b) => ({ key: `custom-${b.name}`, label: b.name, on: true, toggle: () => setCustomBanks((x) => x.filter((y) => y !== b)) })),
              ];
              return (
                <View key={code} style={{ gap: 6 }}>
                  <GroupLabel>{CURRENCY_NAME[code] ?? code}</GroupLabel>
                  <Card>
                    {rows.map((r) => (
                      <Pressable
                        key={r.key}
                        testID={`setup.bank.${r.label}`}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: r.on }}
                        onPress={r.toggle}
                        style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 0.5, borderBottomColor: p.sep }}
                      >
                        <Text style={{ fontSize: 17, color: p.text }}>{r.label}</Text>
                        <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: r.on ? p.accent : p.chev, backgroundColor: r.on ? p.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                          {r.on ? <Icon name="check" size={12} color="#FFFFFF" width={3} /> : null}
                        </View>
                      </Pressable>
                    ))}
                    <AddBank currency={code} onAdd={(b) => setCustomBanks((x) => [...x, b])} />
                  </Card>
                </View>
              );
            })
          : null}

        {step === 2 ? (
          <Card>
            <Point icon="sms" tone="green" title={PLAY_BUILD ? "Manual capture" : "Bank SMS only"} body={PLAY_BUILD ? "Tijori only processes the bank messages you paste." : "OTPs, promos and personal chats are skipped."} />
            <Point icon="lock" tone="blue" title="Stays on this phone" body={PLAY_BUILD ? "Optional sync and AI features have their own sharing controls." : "No account, no server, no upload."} />
            <Point icon="pause" tone="orange" title={PLAY_BUILD ? "No inbox access" : "Pause any time"} body={PLAY_BUILD ? "Your SMS inbox stays untouched." : "Bank apps keep working when tracking is off."} last />
          </Card>
        ) : null}

        {step === 3 ? (
          <Card>
            <Point icon="message" tone="orange" title="You pick the category" body="New spends wait for one tap from you." />
            <Point icon="check" tone="green" title="Teach it once" body="Turn on Always use and it saves the rest." />
            <Point icon="trash" tone="red" title="Undo anything" body="Delete a log and undo within seconds." last />
          </Card>
        ) : null}

        {step === 4 ? (
          <View style={{ alignItems: 'center', paddingVertical: 24, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text style={{ fontSize: 24, fontWeight: '600', color: p.sub }}>{primary}</Text>
              <TextInput
                testID="setup.opening.cash.amount"
                value={cashAmount}
                onChangeText={setCashAmount}
                placeholder="0.00"
                placeholderTextColor={p.chev}
                keyboardType="decimal-pad"
                style={{ ...noOutline, minWidth: 160, fontSize: 48, fontWeight: '700', color: p.text, textAlign: 'center', padding: 0 }}
              />
            </View>
            <Text style={{ fontSize: 13, color: p.sub }}>Leave empty if you have none.</Text>
          </View>
        ) : null}

        {step === 5 ? (
          <Card>
            <Point icon="sms" tone="blue" title={PLAY_BUILD ? "Import history" : "Read past messages"} body={PLAY_BUILD ? "Open Banks to import a supported statement." : "Coming soon. For now Tijori starts from today."} last />
          </Card>
        ) : null}

        <View style={{ marginTop: 'auto', gap: 10 }}>
          {step < 5 ? <PrimaryButton testID="setup.next" label="Continue" disabled={step === 0 && currencies.length === 0} onPress={next} /> : <PrimaryButton testID="setup.skip-history" label="Start using Tijori" onPress={finish} />}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** "Add another bank" row that opens into a two-field form: bank name, and the SMS sender name. */
function AddBank({ currency, onAdd }: { currency: CurrencyCode; onAdd: (b: CustomBank) => void }) {
  const { p } = useTheme();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [sender, setSender] = useState('');
  const input = { ...noOutline, flex: 1, fontSize: 17, color: p.text, paddingVertical: 10 };
  if (!open)
    return (
      <Pressable testID={`setup.add-bank.${currency}`} onPress={() => setOpen(true)} style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="plus" size={16} color={p.link} width={2.4} />
        <Text style={{ fontSize: 17, color: p.link }}>Add another bank</Text>
      </Pressable>
    );
  const ok = name.trim() && sender.trim();
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8, gap: 4 }}>
      <TextInput testID="setup.custom.name" value={name} onChangeText={setName} placeholder="Bank name, like SBI or ADCB" placeholderTextColor={p.chev} style={input} />
      <View style={{ height: 0.5, backgroundColor: p.sep }} />
      <TextInput testID="setup.custom.sender" value={sender} onChangeText={setSender} placeholder="SMS sender, like SBIINB" placeholderTextColor={p.chev} autoCapitalize="characters" style={input} />
      <Text style={{ fontSize: 12, color: p.sub }}>Find it in your SMS app: the name on this bank’s alerts.</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 18, paddingTop: 6 }}>
        <Pressable onPress={() => setOpen(false)} hitSlop={8}>
          <Text style={{ fontSize: 17, color: p.sub }}>Cancel</Text>
        </Pressable>
        <Pressable
          testID="setup.custom.add"
          disabled={!ok}
          hitSlop={8}
          onPress={() => {
            onAdd({ name: name.trim(), currency, senders: sender.split(/[,\s]+/).filter(Boolean) });
            setName('');
            setSender('');
            setOpen(false);
          }}
        >
          <Text style={{ fontSize: 17, fontWeight: '600', color: ok ? p.accent : p.chev }}>Add</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Point({ icon, tone, title, body, last }: { icon: IconName; tone: Tone; title: string; body: string; last?: boolean }): ReactNode {
  const { p } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 12, padding: 14, alignItems: 'center', borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <IconTile name={icon} tint={tone} size={36} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{title}</Text>
        <Text style={{ fontSize: 13, color: p.sub }}>{body}</Text>
      </View>
    </View>
  );
}
