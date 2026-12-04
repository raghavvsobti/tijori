import { Stack } from 'expo-router';
import { AppStateProvider } from '../lib/app-state';
import { isTestMode } from '../lib/test-mode';
import { NativeSmsInbox } from '../lib/native-sms-inbox';

// Loaded only in test builds, so a release bundle never contains the harness or its seed data.
const TestHarness: (() => null) | null = isTestMode() ? (require('../lib/test-harness') as { TestHarness: () => null }).TestHarness : null;

export default function RootLayout() {
  return (
    <AppStateProvider>
      {TestHarness ? <TestHarness /> : null}
      <NativeSmsInbox />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="setup" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="prompt" options={{ presentation: 'modal' }} />
        <Stack.Screen name="add-log" options={{ presentation: 'modal' }} />
        <Stack.Screen name="cash" options={{ presentation: 'modal' }} />
        <Stack.Screen name="give-take" options={{ presentation: 'modal' }} />
        <Stack.Screen name="activity-log" />
      </Stack>
    </AppStateProvider>
  );
}
