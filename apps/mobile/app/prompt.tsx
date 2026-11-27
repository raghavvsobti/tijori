import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, radii, spacing, typeScale } from '@tijori/ui';
import type { Candidate } from '@tijori/capture';
import { useAppState } from '../lib/app-state';
import { formatAbs } from '../lib/format';

/** The categorize sheet. Also doubles as the catch-up review screen (#18, E2E-05): reached either
 *  from Home's "N need a category" banner or from Settings' catch-up review link, it always shows
 *  whatever is first in the relevant queue and reports "All caught up" once that queue is empty. */
export default function Prompt() {
  const router = useRouter();
  const { catchup, catchupTotal, candidates, confirmCandidate, categories } = useAppState();
  const list = catchup ?? candidates;
  const current = list[0];

  if (!current) {
    return (
      <View style={styles.screen}>
        <Text style={styles.allCaughtUp}>All caught up</Text>
        <Pressable testID="prompt.done" onPress={() => router.back()} style={styles.button}>
          <Text style={styles.buttonLabel}>Done</Text>
        </Pressable>
      </View>
    );
  }

  const position = catchup ? catchupTotal - catchup.length + 1 : null;

  return (
    <CandidatePrompt
      key={current.id}
      candidate={current}
      position={position}
      total={catchupTotal}
      categories={categories}
      onSave={(categoryId, alwaysUse) => confirmCandidate(current.id, categoryId, alwaysUse)}
    />
  );
}

function CandidatePrompt({
  candidate,
  position,
  total,
  categories,
  onSave,
}: {
  candidate: Candidate;
  position: number | null;
  total: number;
  categories: { id: string; name: string }[];
  onSave: (categoryId: string, alwaysUse: boolean) => void;
}) {
  const [categoryId, setCategoryId] = useState(candidate.suggestedCategoryId ?? categories[0]?.id ?? '');
  const [alwaysUse, setAlwaysUse] = useState(false);

  return (
    <View style={styles.screen}>
      {position !== null ? (
        <Text testID="prompt.position" style={styles.position}>
          {position} of {total}
        </Text>
      ) : null}

      <Text testID="prompt.amount" style={styles.amount}>
        {formatAbs(candidate.money)}
      </Text>
      {candidate.merchant ? <Text style={styles.merchant}>{candidate.merchant}</Text> : null}

      <View style={styles.chipRow}>
        {categories.map((c) => {
          const suggested = c.id === candidate.suggestedCategoryId;
          const selected = c.id === categoryId;
          return (
            <Pressable
              key={c.id}
              testID={suggested ? `prompt.category.${c.name}.suggested` : `prompt.category.${c.name}`}
              onPress={() => setCategoryId(c.id)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>{c.name}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.row}>
        <Text style={styles.rowLabel}>Always use this category for {candidate.merchant ?? 'this merchant'}</Text>
        <Switch testID="prompt.always-use" value={alwaysUse} onValueChange={setAlwaysUse} />
      </View>

      <Pressable testID="prompt.save" onPress={() => onSave(categoryId, alwaysUse)} style={styles.button}>
        <Text style={styles.buttonLabel}>Save</Text>
      </Pressable>
    </View>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background, padding: spacing.lg, gap: spacing.lg },
  position: { ...typeScale.footnote, color: colors.light.textSecondary },
  amount: { ...typeScale.largeTitle, color: colors.light.textPrimary },
  merchant: { ...typeScale.body, color: colors.light.textSecondary },
  chipRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing.sm },
  chip: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.light.border, backgroundColor: colors.light.surface },
  chipSelected: { backgroundColor: colors.light.accent, borderColor: colors.light.accent },
  chipLabel: { ...typeScale.body, color: colors.light.textPrimary },
  chipLabelSelected: { color: '#FFFFFF', fontWeight: '600' as const },
  row: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, gap: spacing.md },
  rowLabel: { ...typeScale.footnote, color: colors.light.textSecondary, flex: 1 },
  button: { backgroundColor: colors.light.accent, borderRadius: radii.md, padding: spacing.md, alignItems: 'center' as const },
  buttonLabel: { color: '#FFFFFF', fontSize: typeScale.body.fontSize, fontWeight: '600' as const },
  allCaughtUp: { ...typeScale.title2, color: colors.light.textPrimary, textAlign: 'center' as const, marginTop: spacing.xxl },
};
