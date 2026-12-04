import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, radii, spacing, typeScale } from '@tijori/ui';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { newId } from '../lib/ids';

/** A manual expense or income entry, for spend that never comes in by SMS (a cash purchase, a
 *  friend's Venmo). Kept simple: pick the first account for now; a full account picker is a
 *  follow-up once there's more than a couple of accounts to choose from in practice. */
export default function AddLog() {
  const router = useRouter();
  const { accounts, categories, addEntry } = useAppState();
  const account = accounts[0];
  const [amountText, setAmountText] = useState('');
  const [merchant, setMerchant] = useState('');
  const [categoryId] = useState(categories[0]?.id ?? '');
  const [error, setError] = useState('');

  const save = () => {
    if (!account) return;
    const parsed = tryParseAmount(amountText, account.currency);
    if (!parsed) {
      setError('Enter an amount like 95 or 1,250.50');
      return;
    }
    addEntry({
      id: newId('ent'),
      accountId: account.id,
      kind: 'expense',
      money: { ...parsed, minor: -Math.abs(parsed.minor) },
      occurredAt: new Date().toISOString().slice(0, 16),
      source: 'manual',
      categoryId,
      ...(merchant ? { merchant } : {}),
    });
    router.back();
  };

  return (
    <View style={styles.screen} testID="add-log.screen">
      <Text style={styles.title}>Add expense</Text>
      <TextInput testID="add-log.amount" value={amountText} onChangeText={setAmountText} placeholder="0.00" keyboardType="decimal-pad" style={styles.input} />
      <TextInput testID="add-log.merchant" value={merchant} onChangeText={setMerchant} placeholder="Where" style={styles.input} />
      {error ? <Text testID="add-log.error" style={styles.error}>{error}</Text> : null}
      <Pressable testID="add-log.save" onPress={save} style={styles.button}>
        <Text style={styles.buttonLabel}>Save</Text>
      </Pressable>
    </View>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background, padding: spacing.lg, gap: spacing.md },
  title: { ...typeScale.title2, color: colors.light.textPrimary },
  input: { backgroundColor: colors.light.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.light.border, padding: spacing.md, fontSize: typeScale.body.fontSize },
  error: { ...typeScale.footnote, color: colors.light.danger },
  button: { backgroundColor: colors.light.accent, borderRadius: radii.md, padding: spacing.md, alignItems: 'center' as const },
  buttonLabel: { color: '#FFFFFF', fontSize: typeScale.body.fontSize, fontWeight: '600' as const },
};
