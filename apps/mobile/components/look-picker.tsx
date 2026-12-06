import { Pressable, View } from 'react-native';
import { Card, GroupLabel, Icon } from './ui';
import { PICKABLE_ICONS, PICKABLE_TONES, tone, useTheme, type IconName, type Tone } from '../lib/theme';

/** Icon grid plus colour dots, for a budget or category. */
export function LookPicker({ icon, tint, onChange }: { icon: IconName; tint: Tone; onChange: (look: { icon: IconName; tone: Tone }) => void }) {
  const { p } = useTheme();
  const t = tone(p, tint);
  return (
    <>
      <GroupLabel>Icon</GroupLabel>
      <Card style={{ padding: 12, gap: 12 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {PICKABLE_ICONS.map((name) => {
            const on = name === icon;
            return (
              <Pressable
                key={name}
                testID={`look.icon.${name}`}
                accessibilityLabel={name}
                accessibilityState={{ selected: on }}
                onPress={() => onChange({ icon: name, tone: tint })}
                style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.tint : p.fill, borderWidth: 2, borderColor: on ? t.fg : 'transparent' }}
              >
                <Icon name={name} size={20} color={on ? t.fg : p.sub} />
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {PICKABLE_TONES.map((tn) => {
            const c = tone(p, tn);
            const on = tn === tint;
            return (
              <Pressable
                key={tn}
                testID={`look.tone.${tn}`}
                accessibilityLabel={tn}
                accessibilityState={{ selected: on }}
                onPress={() => onChange({ icon, tone: tn })}
                style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.fg, borderWidth: 3, borderColor: on ? p.text : 'transparent' }}
              />
            );
          })}
        </View>
      </Card>
    </>
  );
}
