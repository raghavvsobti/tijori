import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Switch, View, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Bars } from '../components/charts';
import { Text } from '../components/text';
import { Card, Empty, GroupLabel, Icon, NavLink, PrimaryButton, Row, SheetScreen, Segmented } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { niceDate } from '../lib/calendar';
import { nowLocal } from '../lib/clock';
import type { Technicals } from '../lib/guidance';
import { INVEST_CORE_KEY, INVEST_HISTORY_KEY, before, compare, reportPrompt, signals, trend, type Change, type Flag, type Fresh, type Snapshot } from '../lib/invest-history';
import { freshenForReport, loadTechs, reportFreshness, saveSnapshot } from '../lib/invest-report-sync';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';

const pctText = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}%`;
const ago = (at: string | undefined, now: string) => {
  if (!at) return 'never';
  const m = Math.round((new Date(`${now}:00`).getTime() - new Date(`${at}:00`).getTime()) / 60_000);
  return m < 2 ? 'now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : niceDate(at.slice(0, 10));
};

/** The daily investment report. It syncs first, saves today's snapshot, then shows today against the last report. */
export default function InvestReport() {
  const router = useRouter();
  const { p } = useTheme();
  const { width } = useWindowDimensions();
  const { settings } = useAppState();
  const [history, setHistory] = usePersisted<Snapshot[]>(settings, INVEST_HISTORY_KEY, []);
  const [core, setCore] = usePersisted<string[]>(settings, INVEST_CORE_KEY, []);
  const [stage, setStage] = useState<'sync' | 'ready'>('sync');
  const [fresh, setFresh] = useState<Fresh[]>(() => reportFreshness(settings));
  const [needsLogin, setNeedsLogin] = useState(false);
  const [techs, setTechs] = useState<Record<string, Technicals | null>>({});
  const [amounts, setAmounts] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cur, setCur] = useState<CurrencyCode | null>(null);
  const [show, setShow] = useState<'all' | 'stock' | 'fund'>('all');
  const busy = useRef(false);
  const now = nowLocal();
  const today = now.slice(0, 10);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));

  /** Sync whatever is old, then save the snapshot. Runs on open and again when you come back from the Zerodha login. */
  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await freshenForReport(settings);
      setFresh(r.fresh);
      setNeedsLogin(r.needsZerodhaLogin);
      setHistory(saveSnapshot(settings));
      setStage('ready');
      setTechs(await loadTechs(settings, today));
    } finally {
      busy.current = false;
      setStage('ready');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, today]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(t);
  }, [copied]);

  const to = history.find((s) => s.day === today) ?? history.at(-1) ?? null;
  const from = to ? before(history, to.day) : null;
  const c = useMemo(() => (to && from ? compare(from, to) : null), [to, from]);
  const s = useMemo(() => (c ? signals(c, history, techs, core) : { attention: [], dips: [] }), [c, history, techs, core]);
  const currency = cur ?? c?.totals[0]?.currency ?? 'INR';
  const total = c?.totals.find((t) => t.currency === currency);
  const fmt = (minor: number) => formatMoney(money(Math.round(minor), currency));
  const signed = (minor: number) => `${minor >= 0 ? '+' : '−'}${fmt(Math.abs(minor))}`;
  const tone = (n: number) => (n > 0 ? p.pos : n < 0 ? p.neg : p.sub);
  const rows = (c?.changes ?? []).filter((x) => x.currency === currency && (show === 'all' || x.kind === show));
  const movers = rows.filter((x) => x.pricePct !== null && x.value > 0).sort((a, b) => a.pricePct! - b.pricePct!);
  const traded = rows.filter((x) => x.why !== 'price');
  const line = trend(history, currency, 30);
  const stale = fresh.filter((f) => !f.fresh);
  const nameOf = (x: Change) => (x.kind === 'stock' ? x.code || x.name : x.name);
  const toggleCore = (id: string) => setCore(core.includes(id) ? core.filter((x) => x !== id) : [...core, id]);

  const flagCard = (title: string, hint: string, list: Flag[], color: string, testID: string) =>
    list.length ? (
      <>
        <GroupLabel>{title}</GroupLabel>
        <Card testID={testID}>
          {list.map((f, i) => (
            <View key={f.id} style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 3, borderBottomWidth: i === list.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '600', color: p.text }} numberOfLines={1}>
                  {f.name}
                  {f.core ? ' ★' : ''}
                </Text>
                {f.pricePct !== null ? <Text style={{ fontSize: 15, fontWeight: '600', color: tone(f.pricePct) }}>{pctText(f.pricePct)}</Text> : null}
              </View>
              {f.reasons.map((r) => (
                <Text key={r} style={{ marginLeft: 16, fontSize: 13, lineHeight: 18, color: p.sub }}>
                  {r}
                </Text>
              ))}
            </View>
          ))}
        </Card>
        <Text style={{ marginHorizontal: 16, fontSize: 12, color: p.sub }}>{hint}</Text>
      </>
    ) : null;

  return (
    <SheetScreen testID="invest-report.screen" title="Daily report" left={<NavLink label="Done" onPress={close} testID="invest-report.close" />}>
      {stage === 'sync' && !c ? (
        <View style={{ padding: 28, alignItems: 'center', gap: 10 }}>
          <ActivityIndicator color={p.sub} />
          <Text style={{ fontSize: 14, color: p.sub }}>Syncing your investments first…</Text>
        </View>
      ) : !c || !total ? (
        <Card>
          <Empty title="No shares or funds yet" body="Add or sync your investments. Your first report shows here." />
        </Card>
      ) : (
        <>
          {c.totals.length > 1 ? <Segmented<CurrencyCode> options={c.totals.map((t) => ({ key: t.currency, label: t.currency }))} value={currency} onChange={setCur} /> : null}

          <Card style={{ padding: 18, gap: 4 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
              {niceDate(c.to.day)} against {niceDate(c.from.day)}
              {c.from.estimated ? ' (from closing prices)' : ''}
            </Text>
            <Text testID="invest-report.total" style={{ fontSize: 30, fontWeight: '700', color: p.text }}>
              {fmt(total.now)}
            </Text>
            <Text testID="invest-report.change" style={{ fontSize: 17, fontWeight: '600', color: tone(total.priceEffect) }}>
              {signed(total.priceEffect)} ({pctText(total.pct)}) from prices
            </Text>
            {total.change !== total.priceEffect ? <Text style={{ fontSize: 13, color: p.sub }}>{signed(total.change - total.priceEffect)} from buying and selling</Text> : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              {(
                [
                  ['Shares and ETFs', total.stocks],
                  ['Mutual funds', total.funds],
                ] as const
              ).map(([label, part]) =>
                part.now || part.then ? (
                  <View key={label} style={{ flex: 1, padding: 12, borderRadius: 12, backgroundColor: p.fill, gap: 2 }}>
                    <Text style={{ fontSize: 12, color: p.sub }}>{label}</Text>
                    <Text style={{ fontSize: 16, fontWeight: '600', color: p.text }}>{fmt(part.now)}</Text>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: tone(part.now - part.then) }}>{signed(part.now - part.then)}</Text>
                  </View>
                ) : null,
              )}
            </View>
          </Card>

          <Card style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {stage === 'sync' ? <ActivityIndicator size="small" color={p.sub} /> : <Icon name="check" size={16} color={stale.length ? p.neg : p.pos} />}
              <Text testID="invest-report.sync" style={{ flex: 1, fontSize: 14, fontWeight: '600', color: stale.length ? p.neg : p.text }}>
                {stage === 'sync' ? 'Syncing…' : stale.length ? `Not synced lately: ${stale.map((f) => f.label).join(', ')}` : 'Everything is synced'}
              </Text>
            </View>
            <Text style={{ fontSize: 12, lineHeight: 17, color: p.sub }}>{fresh.map((f) => `${f.label} ${ago(f.at, now)}`).join(' · ')}</Text>
            {needsLogin ? (
              <>
                <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>Zerodha needs today’s login. Until then its shares use the last sync, with today’s prices.</Text>
                <PrimaryButton testID="invest-report.zerodha" tone="plain" label="Log in to Zerodha" onPress={() => router.push('/kite-login')} />
              </>
            ) : stale.length && stage === 'ready' ? (
              <PrimaryButton testID="invest-report.retry" tone="plain" label="Try the sync again" onPress={() => (setStage('sync'), void refresh())} />
            ) : null}
          </Card>

          {flagCard('Needs a look', 'From price signals only. A falling price is not always a bad company.', s.attention, p.neg, 'invest-report.attention')}
          {flagCard('Dipped, but the trend is up', 'Not a tip to buy. Ask Claude below if the business is still good.', s.dips, p.pos, 'invest-report.dips')}
          {!s.attention.length && !s.dips.length ? (
            <Card style={{ padding: 16 }}>
              <Text style={{ fontSize: 14, color: p.sub }}>Nothing needs a look today.</Text>
            </Card>
          ) : null}

          {line.length > 1 ? (
            <>
              <GroupLabel>{`Last ${line.length} reports`}</GroupLabel>
              <Card style={{ padding: 12 }}>
                <Bars testID="invest-report.trend" values={line.map((x) => x.value / 100)} labels={line.map((x) => x.day.slice(8))} width={Math.min(width, 520) - 56} height={120} color={p.accent} every={Math.ceil(line.length / 6)} />
              </Card>
            </>
          ) : null}

          <GroupLabel>Each holding</GroupLabel>
          <Segmented<'all' | 'stock' | 'fund'>
            options={[
              { key: 'all', label: 'All' },
              { key: 'stock', label: 'Shares' },
              { key: 'fund', label: 'Funds' },
            ]}
            value={show}
            onChange={setShow}
          />
          <Card testID="invest-report.movers">
            {movers.map((x, i) => (
              <Pressable
                key={x.id}
                testID={`invest-report.row.${x.id}`}
                onPress={() => toggleCore(x.id)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: i === movers.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
              >
                <Text style={{ fontSize: 18, color: core.includes(x.id) ? p.accent : p.off }}>★</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }} numberOfLines={1}>
                    {nameOf(x)}
                  </Text>
                  <Text style={{ fontSize: 12, color: p.sub }}>
                    {fmt(x.then)} → {fmt(x.value)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: tone(x.pricePct!) }}>{pctText(x.pricePct!)}</Text>
                  <Text style={{ fontSize: 12, color: tone(x.priceEffect) }}>{signed(x.priceEffect)}</Text>
                </View>
              </Pressable>
            ))}
          </Card>
          <Text style={{ marginHorizontal: 16, fontSize: 12, color: p.sub }}>Worst first. Tap the star on a holding you trust. Tijori then tells you when it dips.</Text>

          {traded.length ? (
            <>
              <GroupLabel>Bought and sold</GroupLabel>
              <Card>
                {traded.map((x, i) => (
                  <Row
                    key={x.id}
                    title={nameOf(x)}
                    meta={x.why === 'new' ? 'New holding' : x.why === 'closed' ? 'Sold all' : x.why === 'bought' ? `Bought ${Number(x.unitsChange.toFixed(3))} more` : `Sold ${Number(Math.abs(x.unitsChange).toFixed(3))}`}
                    value={signed(x.change - x.priceEffect)}
                    last={i === traded.length - 1}
                  />
                ))}
              </Card>
            </>
          ) : null}

          <GroupLabel>Ask Claude about today</GroupLabel>
          <Card style={{ padding: 14, gap: 8 }}>
            <Text style={{ fontSize: 14, lineHeight: 20, color: p.text }}>Tijori sees prices, not companies. Claude can check news and results, and say which dips are worth buying.</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 14, color: p.sub }}>Include amounts</Text>
              <Switch testID="invest-report.amounts" value={amounts} onValueChange={setAmounts} trackColor={{ false: p.off, true: p.on }} thumbColor="#FFFFFF" ios_backgroundColor={p.off} />
            </View>
          </Card>
          <PrimaryButton testID="invest-report.copy" label={copied ? 'Copied. Paste it in Claude' : 'Copy message for Claude'} onPress={() => void Clipboard.setStringAsync(reportPrompt(c, s, { amounts })).then(() => setCopied(true))} />
          <PrimaryButton
            testID="invest-report.open"
            tone="plain"
            label="Open Claude"
            onPress={() => (Platform.OS === 'web' ? void window.open('https://claude.ai/new', '_blank', 'noopener') : void Linking.openURL('https://claude.ai/new'))}
          />
          <Text style={{ marginHorizontal: 16, fontSize: 12, lineHeight: 17, color: p.sub }}>This is not financial advice. It is your own data and simple price signals, to help you decide.</Text>
        </>
      )}
    </SheetScreen>
  );
}
