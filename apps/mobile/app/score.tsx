import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { ScoreRing, scoreColor } from '../components/score-ring';
import { Text } from '../components/text';
import { Bar, Card, GroupLabel, Icon, NavLink, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BUDGETS_KEY, usePersisted, type Budget } from '../lib/persisted';
import { localDate } from '../lib/present';
import { SCORE_LOG_KEY, changeText, milestones, tijoriScore, weekChange, type PartId, type ScoreLog } from '../lib/score';
import { useTheme } from '../lib/theme';
import type { CurrencyCode } from '@tijori/core';

const GO: Record<PartId, { label: string; href: string }> = {
  saving: { label: 'Open Cash flow', href: '/flow' },
  budgets: { label: 'Open Budgets', href: '/budgets' },
  steady: { label: 'Open calendar', href: '/calendar' },
  cushion: { label: 'Open Net worth', href: '/wealth' },
};

/** The Tijori Score with its four parts, what each is made of, one thing to do next, and the milestones reached. */
export default function ScoreScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const { accounts, store, settings, netWorthByCurrency, version } = useAppState();
  void version;
  const [budgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [cur, setCur] = useState<CurrencyCode>(currencies[0] ?? 'AED');
  const input = { entries: store.entries(), budgets, currency: cur, balanceMinor: netWorthByCurrency[cur] ?? 0, today: localDate(new Date()) };
  const score = tijoriScore(input);
  const wins = milestones(input);
  const [log] = usePersisted<ScoreLog>(settings, SCORE_LOG_KEY, {});
  const move = weekChange(log, cur, input.today, score.value);
  const done = wins.filter((m) => m.done).length;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  return (
    <SheetScreen testID="score.screen" title="Tijori Score" left={<NavLink testID="score.back" label="Close" onPress={close} />}>
      {currencies.length > 1 ? <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={cur} onChange={setCur} /> : null}

      <Card style={{ padding: 20, alignItems: 'center', gap: 10 }}>
        <ScoreRing value={score.value} size={148} stroke={14} />
        <Text testID="score.grade" style={{ fontSize: 22, fontWeight: '800', letterSpacing: -0.3, color: scoreColor(p, score.value) === p.chev ? p.text : scoreColor(p, score.value) }}>
          {score.grade}
        </Text>
        {move !== null ? (
          <Text testID="score.move" style={{ fontSize: 14, fontWeight: '700', color: move > 0 ? p.pos : move < 0 ? p.neg : p.sub }}>
            {changeText(move)}
          </Text>
        ) : null}
        <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, textAlign: 'center' }}>
          {score.value === null ? 'Save a few entries and your score shows here.' : `Out of 100, for ${cur}. Worked out on this phone from your own entries. Nothing is sent anywhere.`}
        </Text>
      </Card>

      <GroupLabel>What it is made of</GroupLabel>
      {score.parts.map((part) => (
        <Card key={part.id} testID={`score.part.${part.id}`} style={{ padding: 14, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: p.text }}>{part.title}</Text>
            <Text style={{ fontSize: 15, fontWeight: '700', color: part.points === null ? p.sub : p.text, fontVariant: ['tabular-nums'] }}>{part.points === null ? 'Not counted' : `${part.points} / 25`}</Text>
          </View>
          {part.points === null ? null : <Bar pct={Math.max(3, part.points * 4)} color={scoreColor(p, part.points * 4)} />}
          <Text style={{ fontSize: 14, lineHeight: 19, color: p.text }}>{part.line}</Text>
          {part.tip ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: p.sub }}>{part.tip}</Text>
              <Text testID={`score.go.${part.id}`} style={{ fontSize: 14, fontWeight: '700', color: p.link }} onPress={() => router.push(GO[part.id].href as never)}>
                {GO[part.id].label}
              </Text>
            </View>
          ) : null}
        </Card>
      ))}

      <GroupLabel>{`Milestones · ${done} of ${wins.length}`}</GroupLabel>
      <Card>
        {wins.map((m, i) => (
          <View
            key={m.id}
            testID={`score.win.${m.id}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: i === wins.length - 1 ? 0 : 0.5, borderBottomColor: p.sep, opacity: m.done ? 1 : 0.55 }}
          >
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: m.done ? p.pos : p.fill, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={m.done ? 'check' : 'lock'} size={15} color={m.done ? '#FFFFFF' : p.sub} width={2.4} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{m.title}</Text>
              <Text style={{ fontSize: 13, color: p.sub }}>{m.line}</Text>
            </View>
          </View>
        ))}
      </Card>
      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>The score is a guide, not advice. It looks at the last 30 days of saving and cushion, this month’s budgets, and the last 14 days.</Text>
    </SheetScreen>
  );
}
