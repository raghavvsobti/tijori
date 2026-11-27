import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, radii, spacing, typeScale } from '@tijori/ui';
import { parseAmount } from '@tijori/core';
import { useAppState } from '../lib/app-state';

/** A manual expense or income entry, for spend that never comes in by SMS (a cash purchase, a
 *  friend's Venmo). Kept simple: pick the first account for now; a full account picker is a
 *  follow-up once there's more than a couple of accounts to choose from in practice. */
export default function AddLog() {
  const router = useRouter();
  const { accounts, categories, store } = useAppState();
  const account = accounts[0];
  const [amountText, setAmountText] = useState('');
  const [merchant, setMerchant] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');

  const save = () => {
    if (!account || !amountText.trim()) return;
    const parsed = parseAmount(amountText, account.currency);
    store.saveEntry({
      id: `ent_${Date.now()}`,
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
  button: { backgroundColor: colors.light.accent, borderRadius: radii.md, padding: spacing.md, alignItems: 'center' as const },
  buttonLabel: { color: '#FFFFFF', fontSize: typeScale.body.fontSize, fontWeight: '600' as const },
};
