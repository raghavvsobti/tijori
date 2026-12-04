import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, radii, spacing, typeScale } from '@tijori/ui';
import type { CurrencyCode } from '@tijori/core';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';

const CURRENCIES: CurrencyCode[] = ['AED', 'USD', 'INR'];
const BANKS = ['Emirates NBD', 'Chase', 'HDFC'];

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** First-run onboarding: currencies you hold money in, the banks you want read from SMS, an
 *  opening cash balance, and (for now, always skipped) importing older statements. */
export default function Setup() {
  const router = useRouter();
  const { completeSetup } = useAppState();
  const [step, setStep] = useState(0);
  const [currencies, setCurrencies] = useState<CurrencyCode[]>([]);
  const [banks, setBanks] = useState<string[]>([]);
  const [cashAmount, setCashAmount] = useState('');

  const next = () => setStep((s) => s + 1);

  const finish = () => {
    const minor = tryParseAmount(cashAmount, currencies[0] ?? 'AED')?.minor ?? 0;
    completeSetup({ currencies, banks, openingCashMinor: minor });
    router.replace('/(tabs)');
  };

  return (
    <View style={styles.screen}>
      {step === 0 ? (
        <Step title="Which currencies do you hold money in?">
          <View style={styles.chipRow}>
            {CURRENCIES.map((code) => (
              <Chip key={code} testID={`setup.currency.${code}`} label={code} selected={currencies.includes(code)} onPress={() => setCurrencies((c) => toggle(c, code))} />
            ))}
          </View>
          <NextButton disabled={currencies.length === 0} onPress={next} />
        </Step>
      ) : null}

      {step === 1 ? (
        <Step title="Which banks should Tijori read SMS from?">
          <View style={styles.chipRow}>
            {BANKS.map((bank) => (
              <Chip key={bank} testID={`setup.bank.${bank}`} label={bank} selected={banks.includes(bank)} onPress={() => setBanks((b) => toggle(b, bank))} />
            ))}
          </View>
          <NextButton onPress={next} />
        </Step>
      ) : null}

      {step === 2 ? (
        <Step title="Tijori reads your bank SMS on-device">
          <Text style={styles.body}>
            Every message is parsed on your phone. Nothing leaves the device unless you turn on sync for a shared profile.
          </Text>
          <NextButton onPress={next} />
        </Step>
      ) : null}

      {step === 3 ? (
        <Step title="Stay on top of your spending">
          <Text style={styles.body}>Turn on notifications to get a nudge whenever a new expense needs a category.</Text>
          <NextButton onPress={next} />
        </Step>
      ) : null}

      {step === 4 ? (
        <Step title="How much cash do you have on hand?">
          <TextInput
            testID="setup.opening.cash.amount"
            value={cashAmount}
            onChangeText={setCashAmount}
            placeholder="0.00"
            keyboardType="decimal-pad"
            style={styles.input}
          />
          <NextButton onPress={next} />
        </Step>
      ) : null}

      {step === 5 ? (
        <Step title="Bring in your history?">
          <Text style={styles.body}>Tijori can scan a few months of old SMS to build your category history. You can always do this later from Settings.</Text>
          <Pressable testID="setup.skip-history" onPress={finish} style={styles.button}>
            <Text style={styles.buttonLabel}>Skip for now</Text>
          </Pressable>
        </Step>
      ) : null}
    </View>
  );
}

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.step}>
      <Text style={styles.title}>{title}</Text>
      {children}
    </View>
  );
}

function Chip({ testID, label, selected, onPress }: { testID: string; label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable testID={testID} onPress={onPress} style={[styles.chip, selected && styles.chipSelected]}>
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

function NextButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable testID="setup.next" disabled={disabled} onPress={onPress} style={[styles.button, disabled && styles.buttonDisabled]}>
      <Text style={styles.buttonLabel}>Next</Text>
    </Pressable>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background, padding: spacing.lg, justifyContent: 'center' as const },
  step: { gap: spacing.lg },
  title: { ...typeScale.title2, color: colors.light.textPrimary },
  body: { ...typeScale.body, color: colors.light.textSecondary },
  chipRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
  chip: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.light.border, backgroundColor: colors.light.surface },
  chipSelected: { backgroundColor: colors.light.accent, borderColor: colors.light.accent },
  chipLabel: { ...typeScale.body, color: colors.light.textPrimary },
  chipLabelSelected: { color: '#FFFFFF', fontWeight: '600' as const },
  input: {
    backgroundColor: colors.light.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: spacing.md,
    fontSize: typeScale.body.fontSize,
  },
  button: { backgroundColor: colors.light.accent, borderRadius: radii.md, padding: spacing.md, alignItems: 'center' as const },
  buttonDisabled: { opacity: 0.4 },
  buttonLabel: { color: '#FFFFFF', fontSize: typeScale.body.fontSize, fontWeight: '600' as const },
};
