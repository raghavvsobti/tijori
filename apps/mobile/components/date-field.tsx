import { useCloseOnLock } from '../lib/use-close-on-lock';
import { useWide } from '../lib/web-frame';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Text, TextInput } from './text';
import { Icon, noOutline } from './ui';
import { MONTH_NAMES, WEEKDAYS, allowed, dayMonthYear, isIso, isoOf, monthGrid, niceDate, quickDates } from '../lib/calendar';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';

const tick = () => void Haptics.selectionAsync().catch(() => undefined);
const two = (n: number) => String(n).padStart(2, '0');

/**
 * A date you pick, not type. Shows the date in words; a tap opens a calendar sheet with shortcuts.
 * The value stays `YYYY-MM-DD` (or `YYYY-MM-DD HH:mm` with `time`), so the screens using it keep their checks.
 */
export function DateField({
  value,
  onChange,
  testID,
  title = 'Pick a date',
  placeholder = 'Choose',
  min,
  max,
  optional,
  time,
  align = 'right',
}: {
  value: string;
  onChange: (v: string) => void;
  testID?: string;
  /** Heading of the sheet, like "Paid on". */
  title?: string;
  placeholder?: string;
  min?: string | undefined;
  max?: string | undefined;
  /** Adds a Clear button that empties the field. */
  optional?: boolean;
  /** Also picks hours and minutes: the value becomes `YYYY-MM-DD HH:mm`. */
  time?: boolean;
  align?: 'left' | 'right';
}) {
  const { p } = useTheme();
  const wide = useWide();
  const today = todayIso();
  const day = value.slice(0, 10);
  const has = isIso(day);
  const [open, setOpen] = useState(false);
  useCloseOnLock(open, () => setOpen(false));
  const [view, setView] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const [years, setYears] = useState(false);
  const [draft, setDraft] = useState('');
  const [hh, setHh] = useState('');
  const [mm, setMm] = useState('');

  const show = () => {
    const start = has ? day : max && today > max ? max : min && today < min ? min : today;
    setView({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 });
    setDraft(has ? day : '');
    setHh(time ? value.slice(11, 13) || two(new Date().getHours()) : '');
    setMm(time ? value.slice(14, 16) || two(new Date().getMinutes()) : '');
    setYears(false);
    setOpen(true);
  };
  const clock = () => `${two(Math.min(23, Number(hh) || 0))}:${two(Math.min(59, Number(mm) || 0))}`;
  const finish = (d: string) => {
    onChange(d && time ? `${d} ${clock()}` : d);
    setOpen(false);
  };
  const pick = (d: string) => {
    tick();
    setDraft(d);
    // Without a time to set, one tap is the answer.
    if (!time) finish(d);
  };
  const step = (n: number) => {
    tick();
    const t = view.y * 12 + view.m + n;
    setView({ y: Math.floor(t / 12), m: ((t % 12) + 12) % 12 });
  };

  const grid = open ? monthGrid(view.y, view.m) : [];
  const quick = quickDates(today, min, max);
  const shown = has ? (time && value.length >= 16 ? `${dayMonthYear(day)}, ${value.slice(11, 16)}` : dayMonthYear(day)) : '';
  const circle = 40;

  return (
    <>
      <Pressable
        testID={testID}
        onPress={show}
        accessibilityRole="button"
        accessibilityLabel={shown ? `${title}: ${shown}` : title}
        style={{ flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: align === 'right' ? 'flex-end' : 'flex-start', gap: 8 }}
      >
        <Text numberOfLines={1} style={{ fontSize: 17, color: shown ? p.text : p.chev }}>
          {shown || placeholder}
        </Text>
        <Icon name="calendar" size={16} color={shown ? p.accent : p.chev} />
      </Pressable>

      <Modal visible={open} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={() => setOpen(false)} statusBarTranslucent>
        {/* On a desktop the calendar is a small panel in the middle, not a sheet from the bottom edge. */}
        <Pressable
          testID={testID ? `${testID}.backdrop` : undefined}
          onPress={() => setOpen(false)}
          style={wide ? { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.38)' } : { flex: 1, backgroundColor: 'rgba(0,0,0,0.38)' }}
        />
        <View
          testID={testID ? `${testID}.sheet` : undefined}
          style={
            wide
              ? {
                  alignSelf: 'center',
                  marginVertical: 'auto',
                  width: 400,
                  maxWidth: '92%',
                  backgroundColor: p.card,
                  borderRadius: 24,
                  paddingHorizontal: 20,
                  paddingTop: 20,
                  paddingBottom: 22,
                  gap: 12,
                  boxShadow: '0 30px 70px -20px rgba(0,0,0,0.55)',
                }
              : { backgroundColor: p.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 28, gap: 12 }
          }
        >
          {wide ? null : <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: p.line }} />}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 13, fontWeight: '700', letterSpacing: 0.6, color: p.sub, textTransform: 'uppercase' }}>{title}</Text>
            {optional && has ? (
              <Pressable testID={testID ? `${testID}.clear` : undefined} onPress={() => finish('')} hitSlop={10}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: p.neg }}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
          <Text testID={testID ? `${testID}.chosen` : undefined} style={{ fontSize: 24, fontWeight: '800', letterSpacing: -0.4, color: draft ? p.text : p.chev, marginTop: -6 }}>
            {draft ? niceDate(draft, true) : 'No date yet'}
          </Text>

          {quick.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {quick.map((q) => {
                const on = draft === q.date;
                return (
                  <Pressable
                    key={q.label}
                    testID={testID ? `${testID}.quick.${q.label}` : undefined}
                    onPress={() => {
                      setView({ y: Number(q.date.slice(0, 4)), m: Number(q.date.slice(5, 7)) - 1 });
                      pick(q.date);
                    }}
                    style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', backgroundColor: on ? p.accent : p.fill }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.onAccent : p.text }}>{q.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
            <Pressable testID={testID ? `${testID}.month` : undefined} onPress={() => setYears((v) => !v)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: p.text }}>
                {MONTH_NAMES[view.m]} {view.y}
              </Text>
              <View style={{ transform: [{ rotate: years ? '-90deg' : '90deg' }] }}>
                <Icon name="chevron" size={13} color={p.accent} width={2.6} />
              </View>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[-1, 1].map((n) => (
                <Pressable
                  key={n}
                  testID={testID ? `${testID}.${n < 0 ? 'prev' : 'next'}` : undefined}
                  onPress={() => (years ? setView((v) => ({ ...v, y: v.y + n })) : step(n))}
                  accessibilityLabel={n < 0 ? 'Earlier' : 'Later'}
                  style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: p.fill }}
                >
                  <Icon name={n < 0 ? 'back' : 'chevron'} size={16} color={p.accent} width={2.6} />
                </Pressable>
              ))}
            </View>
          </View>

          {years ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, minHeight: 6 * (circle + 2) }}>
              {MONTH_NAMES.map((name, i) => {
                const on = i === view.m;
                return (
                  <Pressable
                    key={name}
                    testID={testID ? `${testID}.m.${i}` : undefined}
                    onPress={() => {
                      tick();
                      setView((v) => ({ ...v, m: i }));
                      setYears(false);
                    }}
                    style={{ width: '33.33%', alignItems: 'center' }}
                  >
                    <View style={{ height: 40, minWidth: 84, paddingHorizontal: 10, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? p.accent : 'transparent' }}>
                      <Text style={{ fontSize: 15, fontWeight: on ? '700' : '500', color: on ? p.onAccent : p.text }}>{name.slice(0, 3)}</Text>
                    </View>
                  </Pressable>
                );
              })}
              <Text style={{ width: '100%', textAlign: 'center', fontSize: 13, color: p.sub, marginTop: 6 }}>Arrows change the year</Text>
            </View>
          ) : (
            <View style={{ minHeight: 6 * (circle + 2) + 20 }}>
              <View style={{ flexDirection: 'row' }}>
                {WEEKDAYS.map((w, i) => (
                  <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: p.sub }}>
                    {w}
                  </Text>
                ))}
              </View>
              {grid.map((week, wi) => (
                <View key={wi} style={{ flexDirection: 'row', marginTop: 2 }}>
                  {week.map((d, di) => {
                    if (!d) return <View key={di} style={{ flex: 1, height: circle }} />;
                    const ok = allowed(d, min, max);
                    const on = d === draft;
                    const now = d === today;
                    return (
                      <Pressable key={d} testID={testID ? `${testID}.day.${d}` : undefined} disabled={!ok} onPress={() => pick(d)} style={{ flex: 1, height: circle, alignItems: 'center', justifyContent: 'center' }}>
                        <View
                          style={{
                            width: circle - 2,
                            height: circle - 2,
                            borderRadius: circle,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: on ? p.accent : 'transparent',
                            borderWidth: now && !on ? 1.5 : 0,
                            borderColor: p.accent,
                          }}
                        >
                          <Text style={{ fontSize: 16, fontWeight: on || now ? '700' : '500', color: on ? p.onAccent : !ok ? p.chev : now ? p.accent : p.text, opacity: ok ? 1 : 0.45 }}>{Number(d.slice(8, 10))}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          )}

          {time ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ flex: 1, fontSize: 17, color: p.text }}>Time</Text>
              {[[hh, setHh, 'hh', 23] as const, [mm, setMm, 'mm', 59] as const].map(([v, set, key, top], i) => (
                <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {i ? <Text style={{ fontSize: 20, fontWeight: '700', color: p.sub }}>:</Text> : null}
                  <TextInput
                    testID={testID ? `${testID}.${key}` : undefined}
                    value={v}
                    onChangeText={(t) => set(t.replace(/\D/g, '').slice(0, 2))}
                    onBlur={() => set(two(Math.min(top, Number(v) || 0)))}
                    keyboardType="number-pad"
                    maxLength={2}
                    style={{ ...noOutline, width: 54, height: 44, borderRadius: 12, backgroundColor: p.fill, textAlign: 'center', fontSize: 20, fontWeight: '700', color: p.text }}
                  />
                </View>
              ))}
            </View>
          ) : null}

          {time ? (
            <Pressable
              testID={testID ? `${testID}.done` : undefined}
              disabled={!draft}
              onPress={() => finish(draft)}
              style={{ height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: p.accent, opacity: draft ? 1 : 0.4 }}
            >
              <Text style={{ fontSize: 17, fontWeight: '700', color: p.onAccent }}>Done</Text>
            </Pressable>
          ) : null}
        </View>
      </Modal>
    </>
  );
}
