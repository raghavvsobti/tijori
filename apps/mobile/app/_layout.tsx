import { Stack } from 'expo-router';
import { AppStateProvider } from '../lib/app-state';
import { TestHarness } from '../lib/test-harness';
import { NativeSmsInbox } from '../lib/native-sms-inbox';

export default function RootLayout() {
  return (
    <AppStateProvider>
      <TestHarness />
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
