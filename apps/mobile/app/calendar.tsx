import { useCloseOnLock } from '../lib/use-close-on-lock';
import { useWide } from '../lib/web-frame';
import { fitFont } from '../lib/fit-font';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, Icon, NavLink, PrimaryButton, Row, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BOTH_NAMES, INCOME_NAMES, bothBand, isDarkColor, CALENDAR_COLORS_KEY, CALENDAR_SCALE_KEY, bandOf, cleanColors, cleanScale, limitsFor } from '../lib/calendar-colors';
import { anchorLabel, shiftAnchor } from '../lib/cashflow';
import { formatSigned } from '../lib/format';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { categoryName, entryMeta, timeOf, entryTitle } from '../lib/present';
import {
  DAY_NOTES_KEY,
  HEAT_LABELS,
  WEEKDAYS,
  amountFor,
  daysInMonth,
  dayTotals,
  entriesOn,
  firstDay,
  heatLevel,
  incomeKindsByDay,
  monthGrid,
  monthSummary,
  monthsBack,
  mostExpensiveDay,
  noSpendDays,
  typicalDay,
  withDayNote,
  type CalendarScope,
  type DayNotes,
  type HeatLevel,
} from '../lib/spend-calendar';
import { categoryLook, tone, useTheme } from '../lib/theme';

const ALPHA: Record<HeatLevel, string> = { 0: '00', 1: '2E', 2: '59', 3: '99', 4: 'E0' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const longDay = (iso: string) => {
  const d = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
const shortDay = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** Each day of a month, tinted by how much moved compared with a typical day. Tap a day for its entries and a note. */
export default function SpendingCalendar() {
  const router = useRouter();
  const { p } = useTheme();
  const { date: openDate } = useLocalSearchParams<{ date?: string }>();
  const { store, accounts, categories, settings, version } = useAppState();
  void version;
  const today = todayIso();
  const currencies = [...new Set(accounts.map((a) => a.currency))].sort((a, b) => (a === 'INR' ? -1 : b === 'INR' ? 1 : a.localeCompare(b)));
  const [cur, setCur] = useState<CurrencyCode | null>(null);
  const [scope, setScope] = useState<CalendarScope>('out');
  // Opened from Home's "Safe to spend today" with a date: start on that day's month, with its sheet already up.
  const [month, setMonth] = useState(openDate && openDate.length === 10 ? openDate.slice(0, 7) : today.slice(0, 7));
  const [open, setOpen] = useState<string | null>(openDate && openDate.length === 10 ? openDate : null);
  const [notes, setNotes] = usePersisted<DayNotes>(settings, DAY_NOTES_KEY, {});
  const [stored] = usePersisted<unknown>(settings, CALENDAR_COLORS_KEY, {});
  const colors = cleanColors(stored);
  const [storedScale] = usePersisted<unknown>(settings, CALENDAR_SCALE_KEY, null);
  const scale = cleanScale(storedScale);
  const c = cur && currencies.includes(cur) ? cur : (currencies[0] ?? 'INR');
  const entries = store.entries();
  const totals = useMemo(() => dayTotals(store.entries(), c), [store, version, c]);
  const lastDay = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
  const monthEnd = lastDay < today ? lastDay : today;
  const typical = typicalDay(totals, scope, monthEnd);
  const top = mostExpensiveDay(totals, month, scope);
  const sum = monthSummary(totals, month, scope, today);
  const quiet = noSpendDays(totals, month, today, firstDay(entries, c));
  const fmt = (minor: number) => formatMoney(money(minor, c));
  const useScale = scale.on && scope === 'out';
  const useKinds = scale.inOn && scope === 'in';
  const useBoth = scale.bothOn && scope === 'both';
  const kinds = useMemo(() => incomeKindsByDay(store.entries(), c), [store, version, c]);
  const [lowLim, highLim] = limitsFor(scale, c);
  const lowMinor = Math.round(lowLim * 100);
  const highMinor = Math.round(highLim * 100);
  const start = firstDay(entries, c);
  const heat = colors[scope] ?? tone(p, scope === 'out' ? 'red' : scope === 'in' ? 'green' : 'blue').fg;
  const ring = colors.today ?? p.accent;
  const thisMonth = today.slice(0, 7);
  const atEnd = month >= thisMonth;
  const strip = monthsBack(thisMonth, 12);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/insights'));
  const word = scope === 'out' ? 'spending' : scope === 'in' ? 'income' : 'money moving';

  const chip = (label: string, on: boolean, onPress: () => void, testID: string) => (
    <Pressable key={testID} testID={testID} onPress={onPress} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: on ? p.accent : p.card }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.onAccent : p.text }}>{label}</Text>
    </Pressable>
  );
  const stat = (label: string, value: string, note: string, testID: string) => (
    <Card testID={testID} style={{ flex: 1, padding: 12, gap: 2 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>{label}</Text>
      <Text numberOfLines={1} style={{ fontSize: fitFont(value, 18, 7, 11), lineHeight: 24, fontWeight: '700', color: p.text }}>
        {value}
      </Text>
      <Text numberOfLines={2} style={{ fontSize: 12, color: p.sub }}>
        {note}
      </Text>
    </Card>
  );

  const grid = monthGrid(month);
  const weeks = Array.from({ length: grid.length / 7 }, (_, i) => grid.slice(i * 7, i * 7 + 7));

  return (
    <SheetScreen testID="calendar.screen" title="Spending calendar" left={<NavLink testID="calendar.back" label="Insights" onPress={close} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
        {chip('Out', scope === 'out', () => setScope('out'), 'calendar.scope.out')}
        {chip('In', scope === 'in', () => setScope('in'), 'calendar.scope.in')}
        {chip('Both', scope === 'both', () => setScope('both'), 'calendar.scope.both')}
        {currencies.length > 1 ? <View style={{ width: 1, backgroundColor: p.sep, marginHorizontal: 4 }} /> : null}
        {currencies.length > 1 ? currencies.map((x) => chip(x, x === c, () => setCur(x), `calendar.currency.${x}`)) : null}
      </ScrollView>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <Pressable
          testID="calendar.prev"
          accessibilityLabel="Previous month"
          onPress={() => setMonth(shiftAnchor('month', month, -1))}
          hitSlop={12}
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="back" size={18} color={p.link} />
        </Pressable>
        <Text testID="calendar.month" style={{ fontSize: 17, fontWeight: '600', color: p.text }}>
          {anchorLabel('month', month)}
        </Text>
        <Pressable
          testID="calendar.next"
          accessibilityLabel="Next month"
          onPress={() => !atEnd && setMonth(shiftAnchor('month', month, 1))}
          hitSlop={12}
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', opacity: atEnd ? 0.35 : 1 }}
        >
          <Icon name="chevron" size={18} color={p.link} />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 2 }}>
        {strip.map((m) => {
          const on = m === month;
          return (
            <Pressable key={m} testID={`calendar.strip.${m}`} onPress={() => setMonth(m)} style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10, backgroundColor: on ? p.text : 'transparent' }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: on ? p.bg : p.sub }}>
                {MONTHS[Number(m.slice(5, 7)) - 1]}
                {m.slice(5, 7) === '01' || m === strip[0] ? ` ${m.slice(2, 4)}` : ''}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {stat(scope === 'in' ? 'Biggest day' : 'Most expensive', top ? fmt(top.minor) : '-', top ? shortDay(top.day) : `No ${word} yet`, 'calendar.top')}
        {stat('No-spend days', String(quiet), quiet ? 'Days that are over with nothing spent' : 'Counts once a day is over', 'calendar.nospend')}
        {stat('Month total', fmt(sum.total), sum.days ? `${fmt(sum.perDay)} a day` : 'Not started', 'calendar.total')}
      </View>

      <Card style={{ padding: 12, gap: 6 }}>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((w) => (
            <Text key={w} style={{ flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: p.sub }}>
              {w.slice(0, 1)}
            </Text>
          ))}
        </View>
        {weeks.map((week, wi) => (
          <View key={wi} style={{ flexDirection: 'row', gap: 4 }}>
            {week.map((day, di) => {
              if (!day) return <View key={di} style={{ flex: 1, aspectRatio: 1 }} />;
              const amount = amountFor(totals.get(day), scope);
              const level = heatLevel(amount, typical);
              const band = useScale && day <= today && (!start || day >= start) ? bandOf(amount, lowMinor, highMinor) : null;
              const kind = useKinds ? kinds.get(day) : undefined;
              const kindIdx = kind === 'salary' ? 0 : kind === 'cash' ? 1 : 2;
              const dayTotal = totals.get(day);
              const bothIdx = bothBand(dayTotal?.in ?? 0, dayTotal?.out ?? 0);
              const blank = day > today || (!!start && day < start);
              const fill = useBoth ? (blank ? p.fill : scale.bothColors[bothIdx]) : useKinds ? (kind ? scale.inColors[kindIdx]! : p.fill) : band !== null ? scale.colors[band] : level ? `${heat}${ALPHA[level]}` : p.fill;
              const strong = useBoth ? !blank && isDarkColor(fill) : useKinds ? !!kind && isDarkColor(fill) : band !== null ? isDarkColor(fill) : level >= 3;
              const future = day > today;
              const isToday = day === today;
              const noted = !!notes[day];
              return (
                <Pressable
                  key={day}
                  testID={`calendar.day.${day}`}
                  accessibilityLabel={`${longDay(day)}, ${fmt(amount)}`}
                  onPress={() => setOpen(day)}
                  style={{
                    flex: 1,
                    aspectRatio: 1,
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: fill,
                    opacity: future ? 0.4 : 1,
                    borderWidth: isToday ? 2 : 0,
                    borderColor: ring,
                  }}
                >
                  <Text style={{ fontSize: 14, fontWeight: isToday ? '700' : '500', color: strong ? p.onAccent : p.text }}>{Number(day.slice(8, 10))}</Text>
                  {noted ? <View style={{ position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: strong ? '#FFFFFF' : ring }} /> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
        <View style={{ marginTop: 6, gap: 6 }}>
          {useBoth ? (
            <Text testID="calendar.both" style={{ fontSize: 12, color: p.sub }}>
              Green when more came in, red when more went out, yellow when nothing moved.
            </Text>
          ) : useKinds ? (
            <Text testID="calendar.kinds" style={{ fontSize: 12, color: p.sub }}>
              Colored by what came in. Days with no income stay blank.
            </Text>
          ) : useScale ? (
            <Text testID="calendar.limits" style={{ fontSize: 12, color: p.sub }}>
              Your limits: up to {fmt(lowMinor)} low, up to {fmt(highMinor)} high
            </Text>
          ) : (
            <Text testID="calendar.typical" style={{ fontSize: 12, color: p.sub }}>
              Compared with your typical {scope === 'in' ? 'income' : 'spending'} day: {typical ? fmt(typical) : 'not enough days yet'}
            </Text>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {useBoth
              ? ([0, 1, 2] as const).map((k) => (
                  <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: scale.bothColors[k] }} />
                    <Text style={{ fontSize: 11, color: p.sub }}>{BOTH_NAMES[k]}</Text>
                  </View>
                ))
              : useKinds
                ? ([0, 1, 2] as const).map((k) => (
                    <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: scale.inColors[k] }} />
                      <Text style={{ fontSize: 11, color: p.sub }}>{INCOME_NAMES[k]}</Text>
                    </View>
                  ))
                : useScale
                  ? ([0, 1, 2, 3] as const).map((b) => (
                      <View key={b} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: scale.colors[b] }} />
                        <Text style={{ fontSize: 11, color: p.sub }}>{b === 0 ? 'Nothing' : b === 1 ? `Up to ${lowLim}` : b === 2 ? `Up to ${highLim}` : `Over ${highLim}`}</Text>
                      </View>
                    ))
                  : ([1, 2, 3, 4] as const).map((l) => (
                      <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: `${heat}${ALPHA[l]}` }} />
                        <Text style={{ fontSize: 11, color: p.sub }}>{HEAT_LABELS[l]}</Text>
                      </View>
                    ))}
          </View>
        </View>
      </Card>

      <DaySheet
        day={open}
        currency={c}
        note={open ? (notes[open] ?? '') : ''}
        onSave={(text) => open && setNotes(withDayNote(notes, open, text))}
        onClose={() => setOpen(null)}
        rows={open ? entriesOn(entries, open, c) : []}
        totals={open ? totals.get(open) : undefined}
        categories={categories}
      />
    </SheetScreen>
  );
}

function DaySheet({
  day,
  currency,
  rows,
  totals,
  note,
  onSave,
  onClose,
  categories,
}: {
  day: string | null;
  currency: CurrencyCode;
  rows: ReturnType<typeof entriesOn>;
  totals: { out: number; in: number; count: number } | undefined;
  note: string;
  onSave: (text: string) => void;
  onClose: () => void;
  categories: ReturnType<typeof useAppState>['categories'];
}) {
  const { p } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? note;
  const fmt = (minor: number) => formatMoney(money(minor, currency));
  const done = () => {
    setDraft(null);
    onClose();
  };
  const wide = useWide();
  useCloseOnLock(!!day, done);
  return (
    <Modal visible={!!day} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={done}>
      <Pressable onPress={done} style={{ flex: 1, backgroundColor: p.scrim, justifyContent: wide ? 'center' : 'flex-end', alignItems: wide ? 'center' : 'stretch' }}>
        <Pressable
          onPress={() => {}}
          style={
            wide
              ? { width: 520, maxWidth: '92%', maxHeight: '85%', backgroundColor: p.bg, borderRadius: 22, padding: 20 }
              : { maxHeight: '85%', backgroundColor: p.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 32 }
          }
        >
          <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text testID="calendar.sheet.date" style={{ fontSize: 20, fontWeight: '700', color: p.text }}>
                  {day ? longDay(day) : ''}
                </Text>
                <Text style={{ fontSize: 13, color: p.sub }}>
                  {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
                </Text>
              </View>
              <NavLink testID="calendar.sheet.close" label="Done" bold onPress={done} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Card style={{ flex: 1, padding: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>In</Text>
                <Text testID="calendar.sheet.in" style={{ fontSize: 18, fontWeight: '700', color: p.pos }}>
                  {fmt(totals?.in ?? 0)}
                </Text>
              </Card>
              <Card style={{ flex: 1, padding: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>Out</Text>
                <Text testID="calendar.sheet.out" style={{ fontSize: 18, fontWeight: '700', color: p.text }}>
                  {fmt(totals?.out ?? 0)}
                </Text>
              </Card>
            </View>
            <Card>
              {rows.length === 0 ? (
                <Text testID="calendar.sheet.empty" style={{ padding: 16, fontSize: 15, color: p.sub, textAlign: 'center' }}>
                  No money moved this day.
                </Text>
              ) : (
                rows.map((e, i) => {
                  const look = categoryLook(e.categoryId, e.kind);
                  return (
                    <Row
                      key={e.id}
                      testID={`calendar.sheet.entry.${e.id}`}
                      icon={look.icon}
                      iconTone={look.tone}
                      title={entryTitle(e, categories)}
                      meta={`${timeOf(e.occurredAt)} · ${entryMeta(e, categories)}`}
                      value={formatSigned(e.money)}
                      valueColor={e.money.minor > 0 ? p.pos : p.text}
                      last={i === rows.length - 1}
                    />
                  );
                })
              )}
            </Card>
            <Text style={{ marginTop: 4, marginHorizontal: 4, fontSize: 13, fontWeight: '600', color: p.sub, textTransform: 'uppercase' }}>Day log</Text>
            <Card style={{ padding: 12 }}>
              <TextInput
                testID="calendar.sheet.note"
                value={text}
                onChangeText={setDraft}
                placeholder="What happened this day"
                placeholderTextColor={p.chev}
                multiline
                style={{ ...noOutline, minHeight: 72, fontSize: 15, color: p.text, textAlignVertical: 'top' }}
              />
            </Card>
            <PrimaryButton
              testID="calendar.sheet.save"
              label="Save note"
              disabled={draft === null || draft.trim() === note}
              onPress={() => {
                onSave(text);
                setDraft(null);
              }}
            />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
