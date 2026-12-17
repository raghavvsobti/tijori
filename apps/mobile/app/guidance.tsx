import { useMemo, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Text } from '../components/text';
import { Card, Empty, GroupLabel, NavLink, PrimaryButton, SettingRow, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';
import { todayIso } from '../lib/plans';
import { DEPOSITS_KEY, SIPS_KEY, STOCKS_KEY, type Deposit, type Sip, type Stock } from '../lib/investments';
import { foldRows, fundGroups, fundRow, stockRow } from '../lib/portfolio';
import { fundKey, mfapiUrl, parseMfapi } from '../lib/holdings';
import { shareInvestments } from '../lib/invest-export-share';
import { parseSeries, yahooSymbol, type Fetcher } from '../lib/prices';
import { VERDICT_WORD, checkAll, guidancePrompt, health, ipoPrompt, keepTechs, technicals, todaysTechs, type HoldingCheck, type HoldingInput, type Technicals, type Verdict } from '../lib/guidance';

const http = fetch as unknown as Fetcher;
const HEADERS = { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } };

async function stockCloses(s: Stock): Promise<number[]> {
  try {
    const res = await http(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(s))}?interval=1d&range=1y`, HEADERS);
    return res.ok ? parseSeries(await res.json()) : [];
  } catch {
    return [];
  }
}

async function fundCloses(code: string): Promise<number[]> {
  try {
    const res = await http(mfapiUrl(code));
    return res.ok
      ? parseMfapi(await res.json())
          .slice(-260)
          .map(([, nav]) => nav)
      : [];
  } catch {
    return [];
  }
}

const LOOK: Record<Verdict, { label: string; group: string }> = {
  weak: { label: VERDICT_WORD.weak, group: 'Falling: look at these first' },
  watch: { label: VERDICT_WORD.watch, group: 'Mixed signals' },
  strong: { label: VERDICT_WORD.strong, group: 'Rising' },
};

/** Investment guidance: trend and spread checks on the phone, then a prompt for the user's own Claude chat. */
export default function Guidance() {
  const { p } = useTheme();
  const router = useRouter();
  const { settings } = useAppState();
  const [stocks] = usePersisted<Stock[]>(settings, STOCKS_KEY, []);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const today = todayIso();
  const [techs, setTechs] = useState<Record<string, Technicals | null> | null>(todaysTechs(today));
  const [busy, setBusy] = useState(false);
  const [amounts, setAmounts] = useState(false);
  const [copied, setCopied] = useState('');
  const [saving, setSaving] = useState(false);

  // One line per holding. Funds held in two places (a folio and demat) count once.
  const { items, codeOf, stockOf } = useMemo(() => {
    const groups = fundGroups(sips, fundKey);
    const byId = new Map(sips.map((f) => [f.id, f]));
    const funds = foldRows(
      sips.map((f) => fundRow(f)),
      (r) => groups.get(r.id) ?? r.id,
    );
    const codeOf = new Map<string, string>();
    for (const r of funds) {
      const code = (r.ids ?? [r.id]).map((id) => byId.get(id)?.schemeCode).find(Boolean);
      if (code) codeOf.set(r.id, code);
    }
    const stockOf = new Map(stocks.map((s) => [s.id, s]));
    const rows = [...stocks.map(stockRow), ...funds].filter((r) => r.current > 0 || r.invested > 0);
    const items: HoldingInput[] = rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, ...(r.kind === 'stock' ? { symbol: r.code } : {}), currency: r.currency, valueMinor: r.current, investedMinor: r.invested }));
    return { items, codeOf, stockOf };
  }, [stocks, sips]);

  const fixed = useMemo(() => {
    const out: Partial<Record<CurrencyCode, number>> = {};
    for (const d of deposits) out[d.currency] = (out[d.currency] ?? 0) + (d.kind === 'FD' ? d.amountMinor : d.amountMinor * Math.max(1, Math.min(d.termMonths, monthsSince(d.startOn, today))));
    return out;
  }, [deposits, today]);

  const checks = useMemo(() => checkAll(items, techs ?? {}), [items, techs]);
  const healths = useMemo(() => health(checks, fixed), [checks, fixed]);
  const markets = [...new Set(stocks.map((s) => s.market))].map((m) => (m === 'UAE' ? 'the UAE (DFM and ADX)' : m === 'US' ? 'the US' : 'India (NSE and BSE)'));
  if (!markets.length && sips.length) markets.push('India (NSE and BSE)');

  const run = async () => {
    setBusy(true);
    const out: Record<string, Technicals | null> = {};
    await Promise.all(
      items.map(async (h) => {
        const s = stockOf.get(h.id);
        const code = codeOf.get(h.id);
        const closes = s ? await stockCloses(s) : code ? await fundCloses(code) : [];
        out[h.id] = technicals(closes);
      }),
    );
    keepTechs(today, out);
    setTechs(out);
    setBusy(false);
  };

  const copy = (what: string, text: string) => {
    void Clipboard.setStringAsync(text).then(() => {
      setCopied(what);
      setTimeout(() => setCopied((c) => (c === what ? '' : c)), 2200);
    });
  };
  const openClaude = () => (Platform.OS === 'web' ? void window.open('https://claude.ai/new', '_blank', 'noopener') : void Linking.openURL('https://claude.ai/new'));

  const fmt = (minor: number, c: CurrencyCode) => formatMoney(money(minor, c));
  const tone: Record<Verdict, string> = { weak: p.neg, watch: p.sub, strong: p.pos };
  const groups = (['weak', 'watch', 'strong'] as Verdict[]).map((v) => ({ v, list: checks.filter((c) => c.verdict === v) })).filter((g) => g.list.length);
  const withData = techs ? checks.filter((c) => c.tech).length : 0;

  return (
    <SheetScreen testID="guidance.screen" title="AI guidance" left={<NavLink label="Done" onPress={() => router.back()} testID="guidance.close" />}>
      <Text style={{ fontSize: 15, lineHeight: 22, color: p.text, paddingHorizontal: 4 }}>
        Tijori looks at the price of each share and fund over the last year, and shows which are rising and which are falling. Then it gives you a message to paste in Claude. Claude reads the news and company results and tells you what to
        buy more of, keep, or sell.
      </Text>

      {!items.length ? (
        <Empty testID="guidance.empty" title="No shares or funds yet" body="Add them in Investments, or connect Zerodha, Groww or CAS. Then come back here." />
      ) : (
        <>
          <PrimaryButton testID="guidance.run" label={busy ? `Checking ${items.length} holdings…` : techs ? 'Check again' : `Check my ${items.length} holdings`} disabled={busy} onPress={() => void run()} />
          {techs ? (
            <Text testID="guidance.coverage" style={{ fontSize: 12, color: p.sub, paddingHorizontal: 4 }}>
              {withData === checks.length ? `Found prices for all ${withData}.` : `Found prices for ${withData} of ${checks.length}. The rest have no trend.`}
            </Text>
          ) : null}

          {healths.map((h) => (
            <View key={h.currency} style={{ gap: 8 }}>
              <GroupLabel>{healths.length > 1 ? `${h.currency} portfolio` : 'Your portfolio'}</GroupLabel>
              <Card testID={`guidance.health.${h.currency}`} style={{ padding: 14, gap: 8 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: p.text }}>
                  {fmt(h.totalMinor, h.currency)}
                  <Text style={{ fontWeight: '600', color: h.gainPct >= 0 ? p.pos : p.neg }}>{`  ${h.gainPct >= 0 ? '+' : ''}${h.gainPct.toFixed(1)}%`}</Text>
                </Text>
                <Text style={{ fontSize: 13, color: p.sub }}>
                  {[
                    h.shares ? `${h.shares} share${h.shares === 1 ? '' : 's'}` : '',
                    h.funds ? `${h.funds} fund${h.funds === 1 ? '' : 's'}` : '',
                    h.losers ? `${h.losers} below what you paid` : '',
                    h.fixedMinor ? `${Math.round(h.equityPct)}% in market, ${100 - Math.round(h.equityPct)}% in FDs` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {techs
                  ? h.notes.map((n) => (
                      <Text key={n} style={{ fontSize: 14, lineHeight: 20, color: p.text }}>
                        {`• ${n}`}
                      </Text>
                    ))
                  : null}
              </Card>
            </View>
          ))}

          {techs
            ? groups.map((g) => (
                <View key={g.v} style={{ gap: 8 }}>
                  <GroupLabel>{LOOK[g.v].group}</GroupLabel>
                  <Card style={{ paddingVertical: 4 }}>
                    {g.list.map((c, i) => (
                      <HoldingCard key={c.id} c={c} color={tone[c.verdict]} last={i === g.list.length - 1} fmt={fmt} />
                    ))}
                  </Card>
                </View>
              ))
            : null}

          <GroupLabel>Ask Claude</GroupLabel>
          <Card style={{ padding: 14, gap: 10 }}>
            <Text style={{ fontSize: 14, lineHeight: 20, color: p.text }}>
              1. Copy the message.{'\n'}2. Open Claude and paste it.{'\n'}3. Turn on web search in Claude, then send.{'\n\n'}Claude reads today’s prices and news. It uses your own Claude plan, so it costs nothing extra.
            </Text>
            <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>{techs ? 'The message includes the checks above.' : 'Tap the check button first for a better message. It works without it too.'}</Text>
          </Card>
          <Card>
            <SettingRow testID="guidance.amounts" label="Include amounts" hint={amounts ? 'Your amounts go in the message' : 'Only percentages go in the message, no amounts'} switchValue={amounts} onSwitch={setAmounts} last />
          </Card>
          <PrimaryButton testID="guidance.copy" label={copied === 'all' ? 'Copied. Now paste it in Claude' : 'Copy message for Claude'} onPress={() => copy('all', guidancePrompt(checks, healths, { today, amounts, markets }))} />
          <PrimaryButton testID="guidance.ipo" tone="plain" label={copied === 'ipo' ? 'Copied. Now paste it in Claude' : 'Copy message about new IPOs'} onPress={() => copy('ipo', ipoPrompt(markets, today))} />
          <PrimaryButton testID="guidance.open" tone="plain" label="Open Claude" onPress={openClaude} />

          <GroupLabel>Excel file</GroupLabel>
          <Card style={{ padding: 14, gap: 6 }}>
            <Text style={{ fontSize: 14, lineHeight: 20, color: p.text }}>All your shares, funds and FDs in one Excel file, with totals by group.</Text>
            <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>{techs ? 'The file shows the rising and falling checks above.' : 'Tap the check button first to add rising and falling to the file.'}</Text>
          </Card>
          <PrimaryButton
            testID="guidance.excel"
            tone="plain"
            label={saving ? 'Making the file…' : 'Save as Excel file'}
            disabled={saving}
            onPress={() => {
              setSaving(true);
              void shareInvestments(stocks, sips, deposits, today)
                .catch(() => undefined)
                .finally(() => setSaving(false));
            }}
          />
        </>
      )}

      <Text testID="guidance.note" style={{ fontSize: 12, lineHeight: 17, color: p.sub, paddingHorizontal: 4 }}>
        This is not financial advice. These checks only look at past prices, not company news. Claude makes mistakes too. Check the numbers yourself before you buy or sell.
      </Text>
    </SheetScreen>
  );
}

function HoldingCard({ c, color, last, fmt }: { c: HoldingCheck; color: string; last: boolean; fmt: (m: number, c: CurrencyCode) => string }) {
  const { p } = useTheme();
  const facts = [`${Math.round(c.weightPct)}% of your money`, c.investedMinor ? `${c.gainPct >= 0 ? 'up' : 'down'} ${Math.abs(c.gainPct).toFixed(1)}%` : ''].filter(Boolean).join(' · ');
  return (
    <View testID={`guidance.holding.${c.id}`} style={{ paddingHorizontal: 14, paddingVertical: 10, gap: 4, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: '600', color: p.text }}>
          {c.name}
        </Text>
        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, borderWidth: 1, borderColor: color }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color }}>{LOOK[c.verdict].label}</Text>
        </View>
      </View>
      <Text style={{ fontSize: 12, color: p.sub }}>{`${fmt(c.valueMinor, c.currency)} · ${facts}`}</Text>
      {c.reasons.slice(0, 3).map((r) => (
        <Text key={r} style={{ fontSize: 13, lineHeight: 18, color: p.text }}>
          {`• ${r}`}
        </Text>
      ))}
    </View>
  );
}

function monthsSince(start: string, today: string): number {
  const [y1, m1] = start.split('-').map(Number) as [number, number];
  const [y2, m2] = today.split('-').map(Number) as [number, number];
  return (y2 - y1) * 12 + (m2 - m1);
}
