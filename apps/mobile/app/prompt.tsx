import { PersonPicker } from '../components/person-pick';
import type { PersonPick } from '../lib/give-take-link';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { foreignAmount, type Candidate } from '@tijori/capture';
import { GIVE_TAKE_CATEGORY_ID, type Account, type Category, type Money } from '@tijori/core';
import { NewCategory, PlusIcon } from '../components/new-category';
import { AvoidKeyboard, Icon, PrimaryButton, useKeyboardRoom } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BANK_CONFIG_KEY, profilesWithTemplates, type BankConfigs } from '../lib/bank-config';
import { formatAbs } from '../lib/format';
import { readJson } from '../lib/persisted';
import { useSplit } from '../lib/split/use-split';
import { accountLabel, whenLabel } from '../lib/present';
import { categoryLook, tone, useTheme } from '../lib/theme';

/** The categorize sheet. Also the catch-up review: it always shows whatever is first in the queue
 *  and says "All caught up" once that queue is empty. */
export default function Prompt() {
  const router = useRouter();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const { catchup, catchupTotal, candidates, confirmCandidate, ignoreCandidate, categories, accounts, store, settings } = useAppState();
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

  const account = accounts.find((a) => a.id === current.accountId);
  const charged = raw && account ? foreignAmount(raw, account, profilesWithTemplates(accounts, readJson<BankConfigs>(settings, BANK_CONFIG_KEY, {}))) : null;

  return (
    <CandidatePrompt
      key={current.id}
      candidate={current}
      position={position}
      total={catchupTotal}
      queued={list.length}
      categories={categories.filter((c) => (current.money.minor < 0 ? c.kind !== 'income' : c.kind === 'income' || c.kind === 'transfer'))}
      account={account}
      charged={charged}
      sms={raw?.body}
      sender={raw?.sender}
      onLater={close}
      onIgnore={() => ignoreCandidate(current.id)}
      onSave={(categoryId, alwaysUse, person, split) => {
        const raw = current.rawMessageId;
        confirmCandidate(current.id, categoryId, alwaysUse, person);
        // "Split this?": the saved spend opens the bill sheet, filled and linked to it.
        if (split) {
          const saved = store.entries().find((e) => e.rawMessageId === raw);
          if (saved) router.replace({ pathname: '/split/expense', params: { entry: saved.id } });
        }
      }}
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
  charged,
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
  /** The amount in the message, when it is not in the account's currency. */
  charged: Money | null;
  sms: string | undefined;
  sender: string | undefined;
  onLater: () => void;
  onIgnore: () => void;
  onSave: (categoryId: string, alwaysUse: boolean, person?: PersonPick, split?: boolean) => void;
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
  const split = useSplit();
  const { store } = useAppState();
  const suggestion = useMemo(() => {
    if (!spending) return null;
    const past = store
      .entries()
      .filter((e) => e.money.minor < 0)
      .map((e) => e.merchant);
    return split.suggestFor(
      { ...(candidate.merchant ? { merchant: candidate.merchant } : {}), money: candidate.money, ...(candidate.suggestedCategoryId ? { categoryId: candidate.suggestedCategoryId } : {}), occurredAt: candidate.occurredAt },
      past,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidate.id]);
  const [splitAfter, setSplitAfter] = useState(false);
  const [splitDismissed, setSplitDismissed] = useState(false);
  // A move between your own accounts and money lent have nothing to split.
  const canSplit = spending && !giveTake && categories.find((c) => c.id === categoryId)?.kind !== 'transfer';
  const splitOn = splitAfter && canSplit;
  const splitGroup = suggestion ? split.group(suggestion.groupId) : null;
  const how = suggestion?.splitType === 'shares' ? 'by shares' : suggestion?.splitType === 'percent' ? 'by percent' : 'equally';
  const splitText =
    suggestion && splitGroup
      ? suggestion.basis === 'merchant' && candidate.merchant
        ? `You usually split ${candidate.merchant} with ${splitGroup.name} ${how}. Split ${formatAbs(candidate.money)}?`
        : `${suggestion.reason} Split ${formatAbs(candidate.money)}?`
      : '';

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
            {charged ? (
              <Text testID="prompt.charged" style={{ marginTop: 6, fontSize: 14, lineHeight: 19, textAlign: 'center', color: p.sub }}>
                Charged as {charged.currency} {(charged.minor / 100).toFixed(2)}. The {candidate.money.currency} amount is an estimate. Your bank may add a fee.
              </Text>
            ) : null}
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

          {canSplit && suggestion && splitGroup && !splitDismissed ? (
            <View testID="prompt.split" style={{ backgroundColor: p.card, borderRadius: 14, padding: 14, gap: 10, borderWidth: 1, borderColor: splitAfter ? p.accent : p.card }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="split" size={18} color={p.accent} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: p.sub, textTransform: 'uppercase' }}>Split this?</Text>
              </View>
              <Text testID="prompt.split.text" style={{ fontSize: 15, lineHeight: 20, color: p.text }}>
                {splitAfter ? `Pick a category and save. Then you split it with ${splitGroup.name}.` : splitText}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  testID="prompt.split.yes"
                  accessibilityRole="button"
                  onPress={() => setSplitAfter(!splitAfter)}
                  style={{ height: 38, paddingHorizontal: 18, borderRadius: 19, justifyContent: 'center', backgroundColor: splitAfter ? p.fill : p.accent }}
                >
                  <Text style={{ fontSize: 14, fontWeight: '700', color: splitAfter ? p.text : p.onAccent }}>{splitAfter ? 'Undo' : 'Split'}</Text>
                </Pressable>
                {splitAfter ? null : (
                  <Pressable testID="prompt.split.no" accessibilityRole="button" onPress={() => setSplitDismissed(true)} style={{ height: 38, paddingHorizontal: 18, borderRadius: 19, justifyContent: 'center', backgroundColor: p.fill }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: p.text }}>Not now</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ) : canSplit ? (
            <View testID="prompt.split-row" style={{ backgroundColor: p.card, borderRadius: 14, minHeight: 50, paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Icon name="split" size={20} color={p.accent} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, color: p.text }}>Split with friends</Text>
                <Text style={{ fontSize: 12, color: p.sub }}>{splitOn ? 'Pick a category and save. Then pick the people.' : 'Only your share counts as your spending'}</Text>
              </View>
              <Switch testID="prompt.split-toggle" value={splitAfter} onValueChange={setSplitAfter} trackColor={{ false: p.off, true: p.on }} thumbColor="#FFFFFF" ios_backgroundColor={p.off} />
            </View>
          ) : null}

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
          label={!categoryId ? 'Pick a category' : giveTake && !person ? 'Pick a person' : splitOn ? `Save as ${picked} and split` : `Save as ${picked}`}
          disabled={!categoryId || (giveTake && !person)}
          onPress={() => onSave(categoryId, alwaysUse && !giveTake, giveTake && person ? person : undefined, splitOn)}
        />
      </View>
    </View>
  );
}
