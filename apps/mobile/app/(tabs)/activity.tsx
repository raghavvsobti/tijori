import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { CurrencyCode } from '@tijori/core';
import { Card, CircleButton, Empty, GroupLabel, Icon, Row, Screen, Segmented, Toast } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { formatSigned } from '../../lib/format';
import { accountLabel, categoryName, entryMeta, groupByDay, timeOf } from '../../lib/present';
import { categoryLook, tone, useTheme } from '../../lib/theme';

type Filter = 'All' | CurrencyCode;

/** Tap a row to reveal its Delete action (works the same on web, where swipe gestures can't be
 *  simulated). Delete shows an Undo toast. */
export default function Activity() {
  const router = useRouter();
  const { p } = useTheme();
  const { store, categories, accounts, candidates, trackingOn, deleteEntry, undoDelete, canUndo, lastDeletedLabel, version } = useAppState();
  void version;
  const [revealed, setRevealed] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('All');
  const now = new Date();
  const keep = (c: CurrencyCode) => filter === 'All' || c === filter;
  const entries = store
    .entries()
    .filter((e) => e.kind !== 'opening' && keep(e.money.currency))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const pending = trackingOn ? candidates.filter((c) => keep(c.money.currency)) : [];
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const warn = tone(p, 'orange');

  return (
    <Screen
      title="Activity"
      actions={<CircleButton icon="plus" label="Add log" onPress={() => router.push('/add-log')} />}
      footer={canUndo ? <Toast label={`${lastDeletedLabel} deleted`} action="Undo" onAction={undoDelete} actionTestID="toast.undo" /> : null}
    >
      {currencies.length > 1 ? (
        <Segmented<Filter>
          testID="activity.filter"
          options={[{ key: 'All', label: 'All' }, ...currencies.map((c) => ({ key: c as Filter, label: c }))]}
          value={filter}
          onChange={setFilter}
        />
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
        <Empty testID="activity.empty" title="No activity yet" body="Bank SMS and your own logs show up here." />
      ) : (
        groupByDay(entries, now).map((g) => (
          <View key={g.day} style={{ gap: 6 }}>
            <GroupLabel>{g.day}</GroupLabel>
            <Card>
              {g.rows.map((e, i) => {
                const label = e.merchant ?? categoryName(categories, e.categoryId) ?? e.kind;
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
                      meta={entryMeta(e, categories)}
                      value={formatSigned(e.money)}
                      valueColor={e.kind === 'transfer' ? p.sub : e.money.minor > 0 ? p.pos : p.text}
                      onPress={() => setRevealed((r) => (r === e.id ? null : e.id))}
                      last={i === g.rows.length - 1 && !open}
                    />
                    {open ? (
                      <Pressable
                        testID={`${rowId}.delete`}
                        onPress={() => {
                          setRevealed(null);
                          deleteEntry(e.id);
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, backgroundColor: '#D70015' }}
                      >
                        <Icon name="trash" size={16} color="#FFFFFF" />
                        <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>Delete</Text>
                      </Pressable>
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
