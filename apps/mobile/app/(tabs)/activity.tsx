import { useState, useMemo } from 'react';
import { spentInRows } from '../../lib/trends';
import { Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../../components/text';
import { useRouter } from 'expo-router';
import { type CurrencyCode, balancesAfter, formatMoney, money } from '@tijori/core';
import { Card, Chip, CircleButton, Empty, GroupLabel, Icon, Row, Screen, Segmented, Toast, noOutline } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { balanceLine, formatSigned } from '../../lib/format';
import { accountLabel, categoryName, entryMeta, groupByDay, timeOf, entryTitle } from '../../lib/present';
import { categoryLook, tone, useTheme } from '../../lib/theme';
import { RECEIPTS_KEY, openAttachment, type Receipts } from '../../lib/attachments';
import { usePersisted } from '../../lib/persisted';
import { canCopy, copyParams } from '../../lib/copy-entry';
import { passes, sourceChips, type SourceFilter } from '../../lib/activity-filter';

type Filter = 'All' | CurrencyCode;

/** Tap a row to reveal its Delete action (works the same on web, where swipe gestures can't be
 *  simulated). Delete shows an Undo toast. */
export default function Activity() {
  const router = useRouter();
  const { p } = useTheme();
  const { store, categories, accounts, candidates, trackingOn, deleteEntry, undoDelete, canUndo, lastDeletedLabel, version, settings } = useAppState();
  const [receipts] = usePersisted<Receipts>(settings, RECEIPTS_KEY, {});
  void version;
  const [revealed, setRevealed] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('All');
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<SourceFilter>('all');
  const q = query.trim().toLowerCase();
  const matches = (...texts: (string | undefined)[]) => !q || texts.some((t) => t?.toLowerCase().includes(q));
  const now = new Date();
  const keep = (c: CurrencyCode) => filter === 'All' || c === filter;
  const chips = sourceChips(accounts);
  // a chip for an account that was deleted falls back to All
  const src = chips.some((c) => c.key === source) ? source : 'all';
  const entries = store
    .entries()
    .filter((e) => keep(e.money.currency) && passes(src, e.accountId, accounts) && matches(e.merchant, categoryName(categories, e.categoryId), e.kind))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const pending = trackingOn ? candidates.filter((c) => keep(c.money.currency) && passes(src, c.accountId, accounts) && matches(c.merchant)) : [];
  const after = useMemo(() => balancesAfter(store.entries()), [store, version]);
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  // In and out for the chosen source, when it all sits in one currency. Transfers between own accounts count only on one account.
  const shown = [...new Set(entries.map((e) => e.money.currency))];
  const sums =
    src !== 'all' && shown.length === 1
      ? entries.reduce(
          (t, e) => {
            if (e.kind === 'transfer' && !src.startsWith('acc:')) return t;
            if (e.money.minor > 0) t.in += e.money.minor;
            else t.out -= e.money.minor;
            return t;
          },
          { in: 0, out: 0 },
        )
      : null;
  const warn = tone(p, 'orange');

  return (
    <Screen
      title="Activity"
      actions={
        <>
          <CircleButton testID="activity.search-open" icon="search" label="Search" onPress={() => router.push('/search')} />
          <CircleButton icon="plus" label="Add log" onPress={() => router.push('/add-log')} />
        </>
      }
      footer={canUndo ? <Toast label={`${lastDeletedLabel} deleted`} action="Undo" onAction={undoDelete} actionTestID="toast.undo" /> : null}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 10, borderRadius: 10, backgroundColor: p.fill }}>
        <Icon name="search" size={16} color={p.sub} width={2.2} />
        <TextInput
          testID="activity.search"
          value={query}
          onChangeText={setQuery}
          placeholder="Search"
          placeholderTextColor={p.sub}
          clearButtonMode="while-editing"
          style={{ ...noOutline, flex: 1, fontSize: 17, color: p.text, paddingVertical: 0 }}
        />
      </View>

      {chips.length > 2 ? (
        <ScrollView testID="activity.source" horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          {chips.map((c) => (
            <Chip key={c.key} testID={`activity.source.${c.key}`} label={c.label} on={src === c.key} onPress={() => setSource(c.key)} />
          ))}
        </ScrollView>
      ) : null}

      {currencies.length > 1 ? <Segmented<Filter> testID="activity.filter" options={[{ key: 'All', label: 'All' }, ...currencies.map((c) => ({ key: c as Filter, label: c }))]} value={filter} onChange={setFilter} /> : null}

      {sums && shown[0] ? (
        <Text testID="activity.source.sums" style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>
          {[`${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`, sums.in ? `in ${formatMoney(money(sums.in, shown[0]))}` : '', sums.out ? `out ${formatMoney(money(sums.out, shown[0]))}` : ''].filter(Boolean).join(' · ')}
        </Text>
      ) : null}

      {pending.length > 0 ? (
        <View style={{ gap: 6 }}>
          <GroupLabel color={warn.fg}>Needs category</GroupLabel>
          <Card>
            {pending.map((c, i) => (
              <Row
                key={c.id}
                icon="unknown"
                iconTone="orange"
                title={c.merchant ?? 'Unknown merchant'}
                meta={`${accountLabel(accounts.find((a) => a.id === c.accountId))} · SMS · ${timeOf(c.occurredAt)}`}
                value={formatSigned(c.money)}
                onPress={() => router.push('/prompt')}
                last={i === pending.length - 1}
              />
            ))}
          </Card>
        </View>
      ) : null}

      {entries.length === 0 && pending.length === 0 ? (
        q ? (
          <Empty title="No results" body={`Nothing matches "${query.trim()}".`} />
        ) : src !== 'all' ? (
          <Empty testID="activity.source.empty" title="Nothing here yet" body={`No entries on ${chips.find((c) => c.key === src)?.label ?? 'this account'}.`} />
        ) : (
          <Empty testID="activity.empty" title="No activity yet" body="Bank SMS and your own logs show up here." />
        )
      ) : (
        groupByDay(entries, now).map((g) => (
          <View key={g.day} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <GroupLabel>{g.day}</GroupLabel>
              {(() => {
                const sum = spentInRows(g.rows);
                return sum.length ? (
                  <Text testID={`activity.day-total.${g.day}`} style={{ marginRight: 4, fontSize: 13, fontWeight: '600', color: p.sub }}>
                    Spent {sum.map((x) => formatMoney(money(x.minor, x.currency))).join(' + ')}
                  </Text>
                ) : null;
              })()}
            </View>
            <Card>
              {g.rows.map((e, i) => {
                const label = entryTitle(e, categories);
                const rowId = `activity.row.${label}`;
                const look = categoryLook(e.categoryId, e.kind);
                const open = revealed === e.id;
                return (
                  <View key={e.id}>
                    <Row
                      testID={rowId}
                      icon={look.icon}
                      iconTone={look.tone}
                      title={label}
                      meta={`${entryMeta(e, categories)}${receipts[e.id] ? ' · Bill' : ''}`}
                      value={formatSigned(e.money)}
                      valueColor={e.kind === 'transfer' ? p.sub : e.money.minor > 0 ? p.pos : p.text}
                      {...balanceLine(after.get(e.id), accounts.find((a) => a.id === e.accountId)?.kind === 'card')}
                      onPress={() => setRevealed((r) => (r === e.id ? null : e.id))}
                      last={i === g.rows.length - 1 && !open}
                    />
                    {open ? (
                      <View style={{ flexDirection: 'row' }}>
                        <Pressable
                          testID={`${rowId}.details`}
                          onPress={() => {
                            setRevealed(null);
                            router.push({ pathname: '/entry', params: { id: e.id } });
                          }}
                          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, backgroundColor: p.text }}
                        >
                          <Icon name="activity" size={16} color={p.bg} />
                          <Text style={{ color: p.bg, fontSize: 15, fontWeight: '600' }}>Details</Text>
                        </Pressable>
                        {canCopy(e) ? (
                          <Pressable
                            testID={`${rowId}.duplicate`}
                            onPress={() => {
                              setRevealed(null);
                              router.push({ pathname: '/add-log', params: copyParams(e, categories) });
                            }}
                            style={{ flex: 1.15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, backgroundColor: p.fill }}
                          >
                            <Icon name="copy" size={16} color={p.text} />
                            <Text style={{ color: p.text, fontSize: 15, fontWeight: '600' }}>Duplicate</Text>
                          </Pressable>
                        ) : null}
                        {receipts[e.id] ? (
                          <Pressable
                            testID={`${rowId}.bill`}
                            onPress={() => void openAttachment(receipts[e.id]!)}
                            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, backgroundColor: p.accent }}
                          >
                            <Icon name="doc" size={16} color="#FFFFFF" />
                            <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>Bill</Text>
                          </Pressable>
                        ) : null}
                        <Pressable
                          testID={`${rowId}.delete`}
                          onPress={() => {
                            setRevealed(null);
                            deleteEntry(e.id);
                          }}
                          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, backgroundColor: '#D70015' }}
                        >
                          <Icon name="trash" size={16} color="#FFFFFF" />
                          <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>Delete</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </Card>
          </View>
        ))
      )}
    </Screen>
  );
}
