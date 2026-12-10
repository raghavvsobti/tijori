import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useRouter } from 'expo-router';
import { Card, GroupLabel, Icon, NavLink, SettingRow, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BAND_NAMES, BOTH_NAMES, INCOME_NAMES, CALENDAR_COLORS_KEY, CALENDAR_SCALE_KEY, SWATCHES, cleanColors, cleanScale, limitsFor, normalizeHex, withColor, type CalendarColorKey } from '../lib/calendar-colors';
import { usePersisted } from '../lib/persisted';
import { HEAT_LABELS } from '../lib/spend-calendar';
import { tone, useTheme } from '../lib/theme';

const ALPHA = ['00', '2E', '59', '99', 'E0'];
const ROWS: { key: CalendarColorKey; label: string; hint: string }[] = [
  { key: 'out', label: 'Spending', hint: 'Days you spent money' },
  { key: 'in', label: 'Income', hint: 'Days money came in' },
  { key: 'both', label: 'Both', hint: 'Money in and out together' },
  { key: 'today', label: 'Today', hint: 'The ring around today' },
];

/** Pick the colours of the spending calendar. */
export default function CalendarColors() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, accounts } = useAppState();
  const [storedScale, saveScale] = usePersisted<unknown>(settings, CALENDAR_SCALE_KEY, null);
  const scale = cleanScale(storedScale);
  const currencies = [...new Set(accounts.map((a) => a.currency))].sort((a, b) => (a === 'INR' ? -1 : b === 'INR' ? 1 : a.localeCompare(b)));
  const [limitDraft, setLimitDraft] = useState<Record<string, string>>({});
  const setLimit = (cur: string, i: 0 | 1, text: string) => {
    setLimitDraft((d) => ({ ...d, [`${cur}${i}`]: text }));
    const n = Number(text.replace(',', '.'));
    if (text.trim() === '' || !Number.isFinite(n) || n < 0) return;
    const [a, b] = limitsFor(scale, cur);
    const next: [number, number] = i === 0 ? [n, Math.max(b, n)] : [Math.min(a, n), n];
    saveScale({ ...scale, limits: { ...scale.limits, [cur]: next } });
  };
  const [stored, save] = usePersisted<unknown>(settings, CALENDAR_COLORS_KEY, {});
  const colors = cleanColors(stored);
  const [typing, setTyping] = useState<Record<string, string>>({});
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  const fallback = (k: CalendarColorKey) => (k === 'today' ? p.accent : tone(p, k === 'out' ? 'red' : k === 'in' ? 'green' : 'blue').fg);
  const set = (k: CalendarColorKey, hex: string | null) => save(withColor(colors, k, hex));

  return (
    <SheetScreen testID="calendar-colors.screen" title="Calendar colors" left={<NavLink testID="calendar-colors.back" label="Settings" onPress={close} />}>
      <GroupLabel>Colors by amount</GroupLabel>
      <Card>
        <SettingRow
          testID="calendar-colors.scale"
          icon="calendar"
          iconTone="green"
          label="Use my limits"
          hint="Spending view only. Pick a color for each daily amount"
          switchValue={scale.on}
          onSwitch={(v) => saveScale({ ...scale, on: v })}
          last
        />
      </Card>
      {scale.on ? (
        <View style={{ gap: 8 }}>
          <Card style={{ padding: 14, gap: 14 }}>
            {BAND_NAMES.map((name, i) => (
              <View key={name} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: scale.colors[i] }} />
                  <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{name}</Text>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                  {SWATCHES.map((s) => {
                    const on = scale.colors[i] === normalizeHex(s.hex);
                    return (
                      <Pressable
                        key={s.hex}
                        testID={`calendar-colors.band${i}.${s.name.toLowerCase()}`}
                        accessibilityLabel={`${name} ${s.name}`}
                        onPress={() => saveScale({ ...scale, colors: scale.colors.map((c, j) => (j === i ? s.hex.toUpperCase() : c)) as typeof scale.colors })}
                        style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: s.hex, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 3 : 0, borderColor: p.text }}
                      >
                        {on ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </Card>
          <GroupLabel>Daily limits</GroupLabel>
          <Card style={{ padding: 14, gap: 14 }}>
            {(currencies.length ? currencies : ['INR']).map((cur) => {
              const [a, b] = limitsFor(scale, cur);
              const box = (i: 0 | 1, label: string, val: number) => (
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>{label}</Text>
                  <TextInput
                    testID={`calendar-colors.limit.${cur}.${i}`}
                    value={limitDraft[`${cur}${i}`] ?? String(val)}
                    onChangeText={(t) => setLimit(cur, i, t)}
                    onBlur={() => setLimitDraft((d) => ({ ...d, [`${cur}${i}`]: undefined as never }))}
                    keyboardType="decimal-pad"
                    style={{ ...noOutline, fontSize: 16, color: p.text, backgroundColor: p.fill, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 }}
                  />
                </View>
              );
              return (
                <View key={cur} style={{ gap: 6 }}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{cur} a day</Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {box(0, `${BAND_NAMES[1]} up to`, a)}
                    {box(1, `${BAND_NAMES[2]} up to`, b)}
                  </View>
                  <Text style={{ fontSize: 12, color: p.sub }}>
                    0 is {BAND_NAMES[0].toLowerCase()}. Above {b} is {BAND_NAMES[3].toLowerCase()}.
                  </Text>
                </View>
              );
            })}
          </Card>
        </View>
      ) : null}

      <GroupLabel>Income colors</GroupLabel>
      <Card>
        <SettingRow
          testID="calendar-colors.income"
          icon="income"
          iconTone="green"
          label="Color income by type"
          hint="In view. Days with no income stay blank"
          switchValue={scale.inOn}
          onSwitch={(v) => saveScale({ ...scale, inOn: v })}
          last
        />
      </Card>
      {scale.inOn ? (
        <Card style={{ padding: 14, gap: 14 }}>
          {INCOME_NAMES.map((name, i) => (
            <View key={name} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: scale.inColors[i] }} />
                <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{name}</Text>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {SWATCHES.map((s) => {
                  const on = scale.inColors[i] === normalizeHex(s.hex);
                  return (
                    <Pressable
                      key={s.hex}
                      testID={`calendar-colors.in${i}.${s.name.toLowerCase()}`}
                      accessibilityLabel={`${name} ${s.name}`}
                      onPress={() => saveScale({ ...scale, inColors: scale.inColors.map((c, j) => (j === i ? s.hex.toUpperCase() : c)) as typeof scale.inColors })}
                      style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: s.hex, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 3 : 0, borderColor: p.text }}
                    >
                      {on ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
          <Text style={{ fontSize: 12, color: p.sub }}>Salary and cash deposits get their own color. Every other credit, like a transfer from someone, gets the third.</Text>
        </Card>
      ) : null}

      <GroupLabel>Both colors</GroupLabel>
      <Card>
        <SettingRow
          testID="calendar-colors.both"
          icon="transfer"
          iconTone="orange"
          label="Color by which is bigger"
          hint="Both view. Green if more came in, red if more went out"
          switchValue={scale.bothOn}
          onSwitch={(v) => saveScale({ ...scale, bothOn: v })}
          last
        />
      </Card>
      {scale.bothOn ? (
        <Card style={{ padding: 14, gap: 14 }}>
          {BOTH_NAMES.map((name, i) => (
            <View key={name} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: scale.bothColors[i] }} />
                <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{name}</Text>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {SWATCHES.map((s) => {
                  const on = scale.bothColors[i] === normalizeHex(s.hex);
                  return (
                    <Pressable
                      key={s.hex}
                      testID={`calendar-colors.both${i}.${s.name.toLowerCase()}`}
                      accessibilityLabel={`${name} ${s.name}`}
                      onPress={() => saveScale({ ...scale, bothColors: scale.bothColors.map((c, j) => (j === i ? s.hex.toUpperCase() : c)) as typeof scale.bothColors })}
                      style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: s.hex, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 3 : 0, borderColor: p.text }}
                    >
                      {on ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      <GroupLabel>Plain shades and today ring</GroupLabel>
      {ROWS.map((r) => {
        const cur = colors[r.key] ?? fallback(r.key);
        const draft = typing[r.key];
        const bad = draft !== undefined && draft.trim() !== '' && !normalizeHex(draft);
        return (
          <View key={r.key} style={{ gap: 8 }}>
            <GroupLabel>{r.label}</GroupLabel>
            <Card style={{ padding: 14, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {r.key === 'today' ? (
                  <View style={{ width: 36, height: 36, borderRadius: 8, borderWidth: 2, borderColor: cur, backgroundColor: p.fill }} />
                ) : (
                  <View style={{ flexDirection: 'row', gap: 3 }}>
                    {[1, 2, 3, 4].map((l) => (
                      <View key={l} style={{ width: 20, height: 36, borderRadius: 5, backgroundColor: `${cur}${ALPHA[l]}` }} />
                    ))}
                  </View>
                )}
                <Text style={{ flex: 1, fontSize: 13, color: p.sub }}>{r.key === 'today' ? r.hint : `${HEAT_LABELS[1]} to ${HEAT_LABELS[4]}`}</Text>
                {colors[r.key] ? (
                  <Pressable testID={`calendar-colors.${r.key}.reset`} onPress={() => set(r.key, null)} hitSlop={8}>
                    <Text style={{ fontSize: 14, fontWeight: '600', color: p.link }}>Reset</Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {SWATCHES.map((s) => {
                  const on = colors[r.key] === normalizeHex(s.hex);
                  return (
                    <Pressable
                      key={s.hex}
                      testID={`calendar-colors.${r.key}.${s.name.toLowerCase()}`}
                      accessibilityLabel={`${r.label} ${s.name}`}
                      onPress={() => {
                        setTyping((t) => ({ ...t, [r.key]: '' }));
                        set(r.key, s.hex);
                      }}
                      style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: s.hex, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 3 : 0, borderColor: p.text }}
                    >
                      {on ? <Icon name="check" size={14} color="#FFFFFF" /> : null}
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                testID={`calendar-colors.${r.key}.hex`}
                value={draft ?? colors[r.key] ?? ''}
                onChangeText={(t) => {
                  setTyping((x) => ({ ...x, [r.key]: t }));
                  const n = normalizeHex(t);
                  if (n) set(r.key, n);
                }}
                placeholder="Your own, like #E5484D"
                placeholderTextColor={p.chev}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={7}
                style={{ ...noOutline, fontSize: 15, color: bad ? p.neg : p.text, backgroundColor: p.fill, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 }}
              />
            </Card>
          </View>
        );
      })}
    </SheetScreen>
  );
}
