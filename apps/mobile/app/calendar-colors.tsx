import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, GroupLabel, Icon, NavLink, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { CALENDAR_COLORS_KEY, SWATCHES, cleanColors, normalizeHex, withColor, type CalendarColorKey } from '../lib/calendar-colors';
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
  const { settings } = useAppState();
  const [stored, save] = usePersisted<unknown>(settings, CALENDAR_COLORS_KEY, {});
  const colors = cleanColors(stored);
  const [typing, setTyping] = useState<Record<string, string>>({});
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  const fallback = (k: CalendarColorKey) => (k === 'today' ? p.accent : tone(p, k === 'out' ? 'red' : k === 'in' ? 'green' : 'blue').fg);
  const set = (k: CalendarColorKey, hex: string | null) => save(withColor(colors, k, hex));

  return (
    <SheetScreen testID="calendar-colors.screen" title="Calendar colors" left={<NavLink testID="calendar-colors.back" label="Settings" onPress={close} />}>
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
                    <Text style={{ fontSize: 14, fontWeight: '600', color: p.accent }}>Reset</Text>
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
