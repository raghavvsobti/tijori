import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, radii, spacing, typeScale } from '@tijori/ui';
import { useAppState } from '../lib/app-state';

export default function SignIn() {
  const router = useRouter();
  const { completeSignIn } = useAppState();
  const [email, setEmail] = useState('');

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Tijori</Text>
      <Text style={styles.subtitle}>Your money, in one place.</Text>
      <TextInput
        testID="signin.email"
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        autoCapitalize="none"
        keyboardType="email-address"
        style={styles.input}
      />
      <Pressable
        testID="signin.continue"
        disabled={!email.trim()}
        onPress={() => {
          completeSignIn();
          router.replace('/setup');
        }}
        style={[styles.button, !email.trim() && styles.buttonDisabled]}
      >
        <Text style={styles.buttonLabel}>Continue</Text>
      </Pressable>
    </View>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background, padding: spacing.lg, justifyContent: 'center' as const, gap: spacing.md },
  title: { ...typeScale.largeTitle, color: colors.light.textPrimary, textAlign: 'center' as const },
  subtitle: { ...typeScale.body, color: colors.light.textSecondary, textAlign: 'center' as const, marginBottom: spacing.lg },
  input: {
    backgroundColor: colors.light.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: spacing.md,
    fontSize: typeScale.body.fontSize,
  },
  button: { backgroundColor: colors.light.accent, borderRadius: radii.md, padding: spacing.md, alignItems: 'center' as const },
  buttonDisabled: { opacity: 0.4 },
  buttonLabel: { color: '#FFFFFF', fontSize: typeScale.body.fontSize, fontWeight: '600' as const },
};
