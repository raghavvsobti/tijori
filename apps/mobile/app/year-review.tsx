import { useState } from 'react';
import { Share, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, Empty, NavLink, PrimaryButton, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { DEPOSITS_KEY, type Deposit } from '../lib/investments';
import { PEOPLE_KEY, usePersisted, type Person } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { categoryName } from '../lib/present';
import { useTheme } from '../lib/theme';
import { alsoThisYear, headline, monthLabel, reviewText, reviewYears, yearReview, type CurrencyYear } from '../lib/year-review';

/** The year in numbers: what you saved, where it went, and what else happened. */
export default function YearReview() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, store, categories, version } = useAppState();
  void version;
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [people] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const today = todayIso();
  const entries = store.entries();
  const years = reviewYears(entries, today).slice(0, 4);
  const [year, setYear] = useState(years[0]!);
  const review = yearReview({ entries, deposits, people, year, today });
  const all = review.main ? [review.main, ...review.others] : [];
  const [cur, setCur] = useState<CurrencyCode | null>(null);
  const shown: CurrencyYear | undefined = all.find((c) => c.currency === cur) ?? all[0];
  const close = () => (router.canGoBack() ? router.back() : router.replace('/insights'));
  const fmt = (m: number, c: CurrencyCode) => formatMoney(money(m, c));
  const catName = (id: string) => categoryName(categories, id) ?? 'Other';
  const also = alsoThisYear(shown && shown !== review.main ? { ...review, others: all.filter((c) => c !== shown) } : review);

  const share = () => {
    const r = shown && shown !== review.main ? { ...review, main: shown, others: all.filter((c) => c !== shown) } : review;
    void Share.share({ message: reviewText(r, catName) });
  };

  const tiles: { k: string; v: string; m?: string }[] = shown
    ? [
        { k: 'Top category', v: shown.topCategory ? catName(shown.topCategory.id) : 'None', ...(shown.topCategory ? { m: fmt(shown.topCategory.minor, shown.currency) } : {}) },
        { k: 'Biggest month', v: shown.biggestMonth ? monthLabel(shown.biggestMonth.month) : 'None', ...(shown.biggestMonth ? { m: `${fmt(shown.biggestMonth.minor, shown.currency)} spent` } : {}) },
        { k: 'No-spend days', v: String(shown.noSpendDays), m: `of ${shown.daysCounted} days` },
        { k: 'Transactions', v: String(shown.transactions), m: `${(shown.transactions / Math.max(1, shown.daysCounted)).toFixed(1)} a day` },
        { k: 'Earned', v: fmt(shown.earnedMinor, shown.currency) },
        { k: 'Spent', v: fmt(shown.spentMinor, shown.currency), m: 'After refunds' },
      ]
    : [];

  return (
    <SheetScreen testID="yearreview.screen" title={`Your ${year}`} left={<NavLink testID="yearreview.close" label="Close" onPress={close} />}>
      {years.length > 1 ? <Segmented<string> testID="yearreview.year" options={years.map((y) => ({ key: String(y), label: String(y) }))} value={String(year)} onChange={(y) => setYear(Number(y))} /> : null}
      {all.length > 1 ? <Segmented<CurrencyCode> testID="yearreview.currency" options={all.map((c) => ({ key: c.currency, label: c.currency }))} value={shown!.currency} onChange={setCur} /> : null}

      {!shown ? (
        <Card>
          <Empty testID="yearreview.empty" title={`Nothing in ${year} yet`} body="Your year fills in as Tijori records what you earn and spend." />
        </Card>
      ) : (
        <>
          <Card testID="yearreview.hero" style={{ padding: 20, gap: 6 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Your {year}</Text>
            <Text testID="yearreview.headline" numberOfLines={2} adjustsFontSizeToFit style={{ fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: shown.savedMinor >= 0 ? p.text : p.neg }}>
              {headline(shown)}
            </Text>
            <Text style={{ fontSize: 15, color: p.sub }}>
              {shown.savedPct === null
                ? `No earnings in ${shown.currency} this year.`
                : shown.savedMinor >= 0
                  ? `${shown.savedPct}% of everything you earned in ${shown.currency}.`
                  : `You earned ${fmt(shown.earnedMinor, shown.currency)} in ${shown.currency}.`}
            </Text>
          </Card>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {tiles.map((t) => (
              <Card key={t.k} testID={`yearreview.tile.${t.k}`} style={{ padding: 14, gap: 2, flexGrow: 1, flexBasis: '45%' }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>{t.k}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 22, fontWeight: '700', color: p.text, fontVariant: ['tabular-nums'] }}>
                  {t.v}
                </Text>
                {t.m ? <Text style={{ fontSize: 13, color: p.sub }}>{t.m}</Text> : null}
              </Card>
            ))}
          </View>
        </>
      )}

      {also.length ? (
        <Card testID="yearreview.also" style={{ padding: 16, gap: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Also this year</Text>
          <Text style={{ fontSize: 15, color: p.text }}>{also.join(' · ')}</Text>
        </Card>
      ) : null}

      {shown ? <PrimaryButton testID="yearreview.share" label="Share as text" onPress={share} /> : null}
    </SheetScreen>
  );
}
