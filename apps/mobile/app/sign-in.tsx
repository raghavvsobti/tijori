import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Icon, PrimaryButton } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { useTheme } from '../lib/theme';

export default function SignIn() {
  const router = useRouter();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const { completeSignIn } = useAppState();
  const [email, setEmail] = useState('');

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ flex: 1, paddingTop: insets.top + 110, paddingBottom: insets.bottom + 32, paddingHorizontal: 24, alignItems: 'center', gap: 14 }}>
        <View style={{ width: 88, height: 88, borderRadius: 22, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={44} height={44} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M4 19h16M6 19V11M10 19V7M14 19v-9M18 19V5" />
          </Svg>
        </View>
        <Text style={{ marginTop: 8, fontSize: 30, fontWeight: '700', letterSpacing: -0.4, color: p.text }}>Tijori</Text>
        <Text style={{ fontSize: 17, color: p.sub, textAlign: 'center' }}>Every account, card and deposit in one place.</Text>

        <View style={{ marginTop: 'auto', width: '100%', gap: 10 }}>
          <TextInput
            testID="signin.email"
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            placeholderTextColor={p.sub}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            style={{ height: 52, borderRadius: 14, backgroundColor: p.card, borderWidth: 0.5, borderColor: p.line, paddingHorizontal: 16, fontSize: 17, color: p.text }}
          />
          <PrimaryButton
            testID="signin.continue"
            label="Continue"
            disabled={!email.trim()}
            onPress={() => {
              completeSignIn();
              router.replace('/setup');
            }}
          />
          <Text testID="signin.family" onPress={() => router.push('/cloud?from=signin')} style={{ fontSize: 15, color: p.link, textAlign: 'center', paddingVertical: 8 }}>
            Join your family Tijori with Google
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="lock" size={14} color={p.sub} />
          <Text style={{ fontSize: 13, color: p.sub }}>Stays on this phone unless you turn on family sync.</Text>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
