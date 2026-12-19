import { PersonPicker } from '../components/person-pick';
import type { PersonPick } from '../lib/give-take-link';
import { useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Candidate } from '@tijori/capture';
import { GIVE_TAKE_CATEGORY_ID, type Account, type Category } from '@tijori/core';
import { NewCategory, PlusIcon } from '../components/new-category';
import { AvoidKeyboard, Icon, PrimaryButton, useKeyboardRoom } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { formatAbs } from '../lib/format';
import { accountLabel, whenLabel } from '../lib/present';
import { categoryLook, tone, useTheme } from '../lib/theme';

/** The categorize sheet. Also the catch-up review: it always shows whatever is first in the queue
 *  and says "All caught up" once that queue is empty. */
export default function Prompt() {
  const router = useRouter();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const { catchup, catchupTotal, candidates, confirmCandidate, ignoreCandidate, categories, accounts, store } = useAppState();
  const list = catchup ?? candidates;
  const current = list[0];
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  if (!current) {
    const ok = tone(p, 'green');
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, paddingTop: insets.top + 120, paddingBottom: insets.bottom + 24, paddingHorizontal: 16, alignItems: 'center', gap: 8 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: ok.tint, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={40} color={ok.fg} width={2.6} />
        </View>
        <Text style={{ marginTop: 6, fontSize: 26, fontWeight: '700', color: p.text }}>All caught up</Text>
        <Text style={{ fontSize: 17, color: p.sub }}>Nothing waiting for a category.</Text>
        <View style={{ marginTop: 'auto', width: '100%' }}>
          <PrimaryButton testID="prompt.done" label="Done" onPress={close} />
        </View>
      </View>
    );
  }

  const position = catchup ? catchupTotal - catchup.length + 1 : null;
  const raw = store.recentMessages().find((m) => m.id === current.rawMessageId);

  return (
    <CandidatePrompt
      key={current.id}
      candidate={current}
      position={position}
      total={catchupTotal}
      queued={list.length}
      categories={categories.filter((c) => (current.money.minor < 0 ? c.kind !== 'income' : c.kind === 'income' || c.kind === 'transfer'))}
      account={accounts.find((a) => a.id === current.accountId)}
      sms={raw?.body}
      sender={raw?.sender}
      onLater={close}
      onIgnore={() => ignoreCandidate(current.id)}
      onSave={(categoryId, alwaysUse, person) => confirmCandidate(current.id, categoryId, alwaysUse, person)}
      onCreated={() => undefined}
    />
  );
}

function CandidatePrompt({
  candidate,
  position,
  total,
  queued,
  categories,
  account,
  sms,
  sender,
  onLater,
  onIgnore,
  onSave,
  onCreated,
}: {
  candidate: Candidate;
  position: number | null;
  total: number;
  queued: number;
  categories: Category[];
  account: Account | undefined;
  sms: string | undefined;
  sender: string | undefined;
  onLater: () => void;
  onIgnore: () => void;
  onSave: (categoryId: string, alwaysUse: boolean, person?: PersonPick) => void;
  onCreated: (c: Category) => void;
}) {
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardRoom();
  // Money out with no known category waits for the person to pick: a wrong guess would skew budgets.
  // Money in starts on Salary when the message says so, else on Other income.
  const incomeGuess = /salary|payroll|wages/i.test(candidate.merchant ?? '') ? 'salary' : 'other-income';
  const startOn = candidate.suggestedCategoryId ?? (candidate.money.minor < 0 ? '' : (categories.find((c) => c.id === incomeGuess)?.id ?? categories[0]?.id ?? ''));
  const [categoryId, setCategoryId] = useState(startOn);
  const [alwaysUse, setAlwaysUse] = useState(false);
  const [person, setPerson] = useState<PersonPick | null>(null);
  const giveTake = categoryId === GIVE_TAKE_CATEGORY_ID;
  const picked = categories.find((c) => c.id === categoryId)?.name ?? 'Other';
  const short = candidate.merchant?.split(' ')[0] ?? 'this merchant';
  const spending = candidate.money.minor < 0;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <AvoidKeyboard>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: 16, gap: 12 }} {...kb.scrollProps}>
          <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: p.chev }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
            <Pressable testID="prompt.later" onPress={onLater} hitSlop={10}>
              <Text style={{ fontSize: 17, color: p.link }}>Later</Text>
            </Pressable>
            {position !== null ? (
              <Text testID="prompt.position" style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
                {position} of {total}
              </Text>
            ) : queued > 1 ? (
              <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>{queued} waiting</Text>
            ) : (
              <View />
            )}
            <Pressable testID="prompt.ignore" onPress={onIgnore} hitSlop={10}>
              <Text style={{ fontSize: 17, color: p.neg }}>Ignore</Text>
            </Pressable>
          </View>

          <View style={{ alignItems: 'center', gap: 2 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub, textTransform: 'uppercase' }}>{spending ? 'New expense detected' : 'Money received'}</Text>
            <Text testID="prompt.amount" style={{ fontSize: 40, fontWeight: '700', letterSpacing: -0.6, color: p.text }}>
              {formatAbs(candidate.money)}
            </Text>
            <Text style={{ fontSize: 15, color: p.sub2 }}>
              {candidate.merchant ? `${candidate.merchant} · ` : ''}
              {whenLabel(candidate.occurredAt, new Date())}
            </Text>
          </View>

          {sms ? (
            <View style={{ backgroundColor: p.card, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, gap: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>SMS FROM {(account?.institution ?? sender ?? '').toUpperCase()}</Text>
              <Text style={{ fontSize: 14, lineHeight: 19, color: p.sub2 }}>{sms}</Text>
            </View>
          ) : null}

          <View style={{ backgroundColor: p.card, borderRadius: 14, height: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 15, color: p.text }}>Account</Text>
            <Text style={{ fontSize: 15, color: p.sub }}>{accountLabel(account)}</Text>
          </View>

          <Text style={{ marginHorizontal: 4, marginBottom: -4, fontSize: 13, fontWeight: '600', color: p.sub, textTransform: 'uppercase' }}>Category</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {categories.map((c) => {
              const suggested = c.id === candidate.suggestedCategoryId;
              const on = c.id === categoryId;
              const look = categoryLook(c.id);
              const t = tone(p, look.tone);
              return (
                <Pressable
                  key={c.id}
                  testID={suggested ? `prompt.category.${c.name}.suggested` : `prompt.category.${c.name}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => setCategoryId(c.id)}
                  style={{ width: '23.6%', height: 66, borderRadius: 12, borderWidth: 2, borderColor: on ? p.accent : p.card, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', gap: 5 }}
                >
                  <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={look.icon} size={16} color={t.fg} />
                  </View>
                  <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '500', color: p.text, paddingHorizontal: 2 }}>
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
            <NewCategory
              kind={spending ? 'expense' : 'income'}
              testID="prompt.new"
              onCreated={(c) => {
                onCreated(c);
                setCategoryId(c.id);
              }}
              render={(open, press) => (
                <Pressable
                  testID="prompt.new.tile"
                  accessibilityRole="button"
                  onPress={press}
                  style={{ width: '23.6%', height: 66, borderRadius: 12, borderWidth: 2, borderColor: open ? p.accent : p.card, borderStyle: 'dashed', backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', gap: 5 }}
                >
                  <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center' }}>
                    <PlusIcon color={p.accent} />
                  </View>
                  <Text style={{ fontSize: 11, fontWeight: '500', color: p.link }}>New</Text>
                </Pressable>
              )}
            />
          </View>

          {giveTake ? <PersonPicker currency={candidate.money.currency} out={spending} value={person} onChange={setPerson} /> : null}

          {giveTake ? null : (
            <View style={{ backgroundColor: p.card, borderRadius: 14, minHeight: 50, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, color: p.text }}>Always use for {short}</Text>
                <Text style={{ fontSize: 12, color: p.sub }}>Skip this prompt next time</Text>
              </View>
              <Switch testID="prompt.always-use" value={alwaysUse} onValueChange={setAlwaysUse} trackColor={{ false: p.off, true: p.on }} thumbColor="#FFFFFF" ios_backgroundColor={p.off} />
            </View>
          )}
        </ScrollView>
      </AvoidKeyboard>
      <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 16, paddingTop: 8 }}>
        <PrimaryButton
          testID="prompt.save"
          label={!categoryId ? 'Pick a category' : giveTake && !person ? 'Pick a person' : `Save as ${picked}`}
          disabled={!categoryId || (giveTake && !person)}
          onPress={() => onSave(categoryId, alwaysUse && !giveTake, giveTake && person ? person : undefined)}
        />
      </View>
    </View>
  );
}
