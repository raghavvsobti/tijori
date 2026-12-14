import { useState, type ReactNode } from 'react';
import { Pressable, Switch, View, type KeyboardTypeOptions } from 'react-native';
import { Text, TextInput } from './text';
import { Icon, noOutline } from './ui';
import { useTheme } from '../lib/theme';

/** One labelled row in a grouped form card: label left, input or value right. */
export function FormRow({ label, children, last }: { label: string; children: ReactNode; last?: boolean }) {
  const { p } = useTheme();
  return (
    <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <Text numberOfLines={1} style={{ fontSize: 17, color: p.text, width: 130, flexShrink: 0 }}>
        {label}
      </Text>
      {children}
    </View>
  );
}

export function FormInput({
  value,
  onChange,
  placeholder,
  keyboard,
  testID,
  caps,
  secure,
  raw,
}: {
  value: string;
  onChange: (t: string) => void;
  placeholder?: string;
  keyboard?: KeyboardTypeOptions;
  testID?: string;
  caps?: boolean;
  /** Hides the text, for secrets and passwords. */
  secure?: boolean;
  /** No auto-capitals or autocorrect, for keys and codes. */
  raw?: boolean;
}) {
  const { p } = useTheme();
  // A secret can be shown while typing: a hidden typo is the usual reason a passphrase "does not work".
  const [shown, setShown] = useState(false);
  const input = (
    <TextInput
      testID={testID}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={p.chev}
      keyboardType={keyboard}
      autoCapitalize={caps ? 'characters' : raw || secure ? 'none' : 'sentences'}
      autoCorrect={!(raw || secure)}
      secureTextEntry={!!secure && !shown}
      style={{ ...noOutline, flex: 1, minWidth: 0, fontSize: 17, color: p.text, textAlign: 'right', paddingVertical: 10 }}
    />
  );
  if (!secure) return input;
  return (
    <>
      {input}
      <Pressable testID={testID ? `${testID}.show` : undefined} accessibilityRole="button" accessibilityLabel={shown ? 'Hide what you typed' : 'Show what you typed'} onPress={() => setShown(!shown)} hitSlop={10}>
        <Icon name={shown ? 'eyeOff' : 'eye'} size={20} color={p.sub} />
      </Pressable>
    </>
  );
}

export function FormSwitch({ label, hint, value, onChange, last }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  const { p } = useTheme();
  return (
    <View style={{ minHeight: 50, paddingHorizontal: 16, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, color: p.text }}>{label}</Text>
        {hint ? <Text style={{ fontSize: 12, color: p.sub }}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ false: p.off, true: p.on }} thumbColor="#FFFFFF" ios_backgroundColor={p.off} />
    </View>
  );
}

/** "12.5" or "1,250" as a number; NaN when it is not one. */
export const num = (t: string): number => (t.trim() ? Number(t.replace(/,/g, '')) : NaN);
export const isDate = (t: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(new Date(t + 'T00:00:00').getTime());
