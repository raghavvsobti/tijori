import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../components/text';
import { PrimaryButton } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { nowLocal } from '../lib/clock';
import { useTheme } from '../lib/theme';
import { smsInLine } from '../lib/sms-in-line';

/**
 * iPhone only: iOS lets no app read SMS, so a Shortcuts automation hands each bank message over.
 * The automation opens tijori://sms-in?from=<sender>&text=<message>. The message goes through the same reader as SMS on Android.
 */
export default function SmsIn() {
  const router = useRouter();
  const { p } = useTheme();
  const { from, text } = useLocalSearchParams<{ from?: string; text?: string }>();
  const { injectSms, onboarded } = useAppState();
  const [line, setLine] = useState('');
  const done = useRef(false);
  useEffect(() => {
    if (done.current || Platform.OS !== 'ios' || !onboarded || !from || !text) return;
    done.current = true;
    const result = injectSms(String(from).trim(), String(text), nowLocal());
    if (result.outcome === 'candidate') router.replace('/prompt');
    else setLine(smsInLine(result.outcome));
  }, [from, text, onboarded, injectSms, router]);
  if (Platform.OS !== 'ios' || !onboarded) return <Redirect href="/" />;
  if (!from || !text) return <Redirect href="/(tabs)" />;
  return (
    <View style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
      <Text testID="smsin.line" style={{ fontSize: 17, color: p.text, textAlign: 'center' }}>
        {line || 'Reading the message…'}
      </Text>
      {line ? <PrimaryButton label="Open Tijori" onPress={() => router.replace('/(tabs)')} /> : null}
    </View>
  );
}
