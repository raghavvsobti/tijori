import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money, type CategoryKind, type CurrencyCode } from '@tijori/core';
import { Card, GroupLabel, Icon, NavLink, PrimaryButton, Segmented, SheetScreen, noOutline } from '../components/ui';
import { FormInput, FormRow } from '../components/form';
import { LookPicker } from '../components/look-picker';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { CATEGORY_RULES_KEY, cleanKeywords, entriesIn, isUserMade, keywordsOf, pastMatches, setKeywords, withBudget, type CategoryKeywordRule } from '../lib/category-rules';
import { BUDGETS_KEY, usePersisted, type Budget } from '../lib/persisted';
import { categoryLook, tone, useTheme, type IconName, type Tone } from '../lib/theme';

/** New category (no id, optional ?kind=income) or one category (?id=): name, monthly budget,
 *  SMS keywords that file into it, icon and colour. User-made ones can be deleted. */
export default function CategorySheet() {
  const router = useRouter();
  const { p, setLook } = useTheme();
  const params = useLocalSearchParams<{ id?: string; kind?: string }>();
  const { categories, accounts, store, settings, addCategory, renameCategory, removeCategory, updateEntry, version } = useAppState();
  void version;
  const existing = categories.find((c) => c.id === params.id);
  const kind: CategoryKind = existing?.kind ?? (params.kind === 'income' ? 'income' : 'expense');
  const [budgets, setBudgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const [rules, setRules] = usePersisted<CategoryKeywordRule[]>(settings, CATEGORY_RULES_KEY, []);
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [currency, setCurrency] = useState<CurrencyCode>(currencies[0] ?? 'AED');
  const budgetText = (c: CurrencyCode) => {
    const b = existing ? budgets.find((x) => x.categoryId === existing.id && x.currency === c) : undefined;
    return b ? String(b.limitMinor / 100) : '';
  };
  const [amounts, setAmounts] = useState<Partial<Record<CurrencyCode, string>>>(() => Object.fromEntries(currencies.map((c) => [c, budgetText(c)])));
  const [name, setName] = useState(existing?.name ?? '');
  const [keywords, setKw] = useState<string[]>(existing ? keywordsOf(rules, existing.id) : []);
  const [draft, setDraft] = useState('');
  const [look, setLookDraft] = useState<{ icon: IconName; tone: Tone }>(() => {
    const l = categoryLook(existing?.id, kind);
    return l.icon === 'unknown' || !existing ? { icon: kind === 'income' ? 'income' : 'other', tone: kind === 'income' ? 'green' : 'purple' } : l;
  });
  const [error, setError] = useState('');
  const [applied, setApplied] = useState<number | null>(null);
  const [moveTo, setMoveTo] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/categories'));

  if (params.id && !existing) {
    return (
      <SheetScreen testID="category.screen" title="Category" left={<NavLink label="Close" onPress={close} />}>
        <Text style={{ fontSize: 15, color: p.sub, textAlign: 'center', marginTop: 24 }}>This category no longer exists.</Text>
      </SheetScreen>
    );
  }

  const addKeyword = () => {
    const next = cleanKeywords([...keywords, ...draft.split(',')]);
    setKw(next);
    setDraft('');
  };
  const allKeywords = cleanKeywords([...keywords, ...draft.split(',')]);

  const save = () => {
    const clean = name.trim();
    if (!clean) return setError('Name the category, like Pets or Rent');
    const clash = categories.find((c) => c.kind === kind && c.id !== existing?.id && c.name.toLowerCase() === clean.toLowerCase());
    if (clash) return setError(`You already have ${clash.name}`);
    const limits: [CurrencyCode, number | null][] = [];
    if (kind === 'expense') {
      for (const c of currencies) {
        const text = amounts[c] ?? '';
        if (!text.trim()) {
          limits.push([c, null]);
          continue;
        }
        const m = tryParseAmount(text, c);
        if (!m || m.minor < 0) return setError(`Enter a ${c} budget like 500, or leave it empty`);
        limits.push([c, m.minor]);
      }
    }
    const id = existing ? existing.id : addCategory(clean, kind).id;
    if (existing && clean !== existing.name) renameCategory(id, clean);
    setLook(id, look);
    setRules(setKeywords(rules, id, allKeywords));
    if (limits.length) setBudgets(limits.reduce((list, [c, minor]) => withBudget(list, id, c, minor), budgets));
    close();
  };

  const entries = store.entries();
  const matches = existing ? pastMatches(entries, allKeywords, kind) : [];
  const applyPast = () => {
    if (!existing) return;
    for (const e of matches) updateEntry({ ...e, categoryId: existing.id });
    setApplied(matches.length);
  };
  const used = existing ? entriesIn(entries, existing.id) : [];
  const targets = categories.filter((c) => c.kind === kind && c.id !== existing?.id);
  const remove = () => {
    if (!existing) return;
    if (!confirming) return setConfirming(true);
    if (used.length) {
      if (!moveTo) return setError('Pick where its entries go');
      for (const e of used) updateEntry({ ...e, categoryId: moveTo });
    }
    removeCategory(existing.id);
    close();
  };

  const t = tone(p, look.tone);
  const chipStyle = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, height: 32, paddingLeft: 12, paddingRight: 8, borderRadius: 16, backgroundColor: p.fill };

  return (
    <SheetScreen
      testID="category.screen"
      title={existing ? existing.name : 'New category'}
      left={<NavLink testID="category.cancel" label={existing ? 'Close' : 'Cancel'} onPress={close} />}
      right={<NavLink testID="category.save" label="Save" bold onPress={save} />}
    >
      <View style={{ alignItems: 'center', paddingVertical: 8 }}>
        <View style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={look.icon} size={30} color={t.fg} />
        </View>
      </View>

      <Card>
        <FormRow label="Category name" last={kind !== 'expense'}>
          <FormInput
            testID="category.name"
            value={name}
            onChange={(v) => {
              setName(v);
              setError('');
            }}
            placeholder={kind === 'income' ? 'Rent, Freelance' : 'Pets, Rent'}
          />
        </FormRow>
        {kind === 'expense' ? (
          <FormRow label="Monthly budget" last>
            <FormInput
              testID="category.budget"
              value={amounts[currency] ?? ''}
              onChange={(v) => {
                setAmounts({ ...amounts, [currency]: v });
                setError('');
              }}
              placeholder={`${currency} 500 · optional`}
              keyboard="decimal-pad"
            />
          </FormRow>
        ) : null}
      </Card>
      {kind === 'expense' && currencies.length > 1 ? <Segmented<CurrencyCode> testID="category.currency" options={currencies.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} /> : null}

      <GroupLabel>Auto-assign SMS that mention</GroupLabel>
      <Card style={{ padding: 12, gap: 10 }}>
        {keywords.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {keywords.map((k) => (
              <View key={k.toLowerCase()} testID={`category.keyword.${k}`} style={chipStyle}>
                <Text style={{ fontSize: 14, fontWeight: '500', color: p.text }}>{k}</Text>
                <Pressable testID={`category.keyword.${k}.remove`} accessibilityLabel={`Remove ${k}`} hitSlop={8} onPress={() => setKw(keywords.filter((x) => x !== k))}>
                  <Text style={{ fontSize: 16, lineHeight: 18, color: p.sub }}>×</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TextInput
            testID="category.keyword-input"
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={addKeyword}
            placeholder="Merchant or word, like Careem"
            placeholderTextColor={p.chev}
            autoCapitalize="none"
            returnKeyType="done"
            style={{ ...noOutline, flex: 1, fontSize: 16, color: p.text, paddingVertical: 8 }}
          />
          <Pressable testID="category.keyword-add" onPress={addKeyword} disabled={!draft.trim()} hitSlop={8} style={{ opacity: draft.trim() ? 1 : 0.4 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: p.link }}>Add</Text>
          </Pressable>
        </View>
      </Card>
      <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>New SMS that mention one of these words get this category as the suggestion. You still confirm each one.</Text>

      {existing ? (
        <>
          <PrimaryButton
            testID="category.apply-past"
            tone="plain"
            label={matches.length ? `Apply to ${matches.length} past entr${matches.length === 1 ? 'y' : 'ies'}` : 'Apply to past entries'}
            disabled={!matches.length}
            onPress={applyPast}
          />
          <Text testID="category.apply-note" style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>
            {applied !== null
              ? `Moved ${applied} entr${applied === 1 ? 'y' : 'ies'} to ${existing.name}.`
              : matches.length
                ? `Files uncategorized ${kind === 'income' ? 'income' : 'expenses'} that mention these words, like ${matches[0]!.merchant ?? 'an entry'} for ${formatMoney(money(Math.abs(matches[0]!.money.minor), matches[0]!.money.currency))}.`
                : 'No uncategorized entries mention these words.'}
          </Text>
        </>
      ) : null}

      <LookPicker icon={look.icon} tint={look.tone} onChange={setLookDraft} />

      {error ? (
        <Text testID="category.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}

      {existing && isUserMade(existing.id) ? (
        <>
          {confirming && used.length ? (
            <>
              <GroupLabel>{`Move its ${used.length} entr${used.length === 1 ? 'y' : 'ies'} to`}</GroupLabel>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {targets.map((c) => {
                  const on = moveTo === c.id;
                  const l = categoryLook(c.id, c.kind);
                  return (
                    <Pressable
                      key={c.id}
                      testID={`category.move.${c.name}`}
                      onPress={() => {
                        setMoveTo(c.id);
                        setError('');
                      }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 10, borderRadius: 18, borderWidth: 2, borderColor: on ? p.accent : p.card, backgroundColor: p.card }}
                    >
                      <Icon name={l.icon} size={15} color={tone(p, l.tone).fg} />
                      <Text style={{ fontSize: 14, fontWeight: '500', color: p.text }}>{c.name}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
          <Pressable testID="category.delete" onPress={remove} style={{ marginTop: 8, height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 17, color: p.neg }}>{confirming ? (used.length ? 'Move entries and delete' : 'Tap again to delete') : 'Delete category'}</Text>
          </Pressable>
        </>
      ) : null}
    </SheetScreen>
  );
}
