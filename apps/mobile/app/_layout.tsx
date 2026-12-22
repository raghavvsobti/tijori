import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { AppStateProvider, useAppState } from '../lib/app-state';
import { ThemeProvider, useTheme } from '../lib/theme';
import { isTestMode } from '../lib/test-mode';
import { NativeSmsInbox } from '../lib/native-sms-inbox';
import { NativeUpiInbox } from '../lib/native-upi-inbox';
import { SharedFileWatch } from '../lib/shared-file-watch';
import { UpdateBanner } from '../components/update-banner';
import { AppIconSync } from '../lib/app-icon-sync';
import { NativeAlertWatch } from '../lib/native-alerts';
import { ReminderSync } from '../lib/reminder-sync';
import { PriceSync } from '../lib/price-sync';
import { CloudSync } from '../lib/cloud/use-cloud';
import { SplitProvider } from '../lib/split/use-split';
import { AppLock } from '../lib/app-lock';
import { IncomeCelebration } from '../lib/celebrate-watch';
import { FONT_FILES } from '../components/text';
import { PhoneFrame } from '../lib/web-frame';

// Loaded only in test builds, so a release bundle never contains the harness or its seed data.
const TestHarness: (() => null) | null = isTestMode() ? (require('../lib/test-harness') as { TestHarness: () => null }).TestHarness : null;

export default function RootLayout() {
  const [fontsReady, fontError] = useFonts(FONT_FILES);
  // The files ship inside the app, so this takes a blink. A failure falls back to the phone's own font.
  if (!fontsReady && !fontError) return null;
  return (
    <AppStateProvider>
      {TestHarness ? <TestHarness /> : null}
      <NativeSmsInbox />
      <NativeUpiInbox />
      <AppIconSync />
      <SharedFileWatch />
      <NativeAlertWatch />
      <ReminderSync />
      <PriceSync />
      <CloudSync />
      <SplitProvider>
        <Themed>
          <AppLock>
            <Stack screenOptions={{ headerShown: false, animation: 'ios_from_right' }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="sign-in" />
              <Stack.Screen name="setup" />
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="tour" options={{ animation: 'fade', gestureEnabled: false }} />
              <Stack.Screen name="prompt" options={{ presentation: 'modal' }} />
              <Stack.Screen name="notif-open" options={{ animation: 'none' }} />
              <Stack.Screen name="add-log" options={{ presentation: 'modal' }} />
              <Stack.Screen name="audit" options={{ presentation: 'modal' }} />
              <Stack.Screen name="claude" options={{ presentation: 'modal' }} />
              <Stack.Screen name="lock-door" options={{ presentation: 'modal' }} />
              <Stack.Screen name="app-icon" options={{ presentation: 'modal' }} />
              <Stack.Screen name="guidance" options={{ presentation: 'modal' }} />
              <Stack.Screen name="khazanchi" options={{ presentation: 'modal' }} />
              <Stack.Screen name="khazanchi-settings" options={{ presentation: 'modal' }} />
              <Stack.Screen name="app-updates" options={{ presentation: 'modal' }} />
              <Stack.Screen name="export-invest" options={{ presentation: 'modal' }} />
              <Stack.Screen name="invest-report" options={{ presentation: 'modal' }} />
              <Stack.Screen name="share-in" options={{ presentation: 'modal' }} />
              <Stack.Screen name="invoices" options={{ presentation: 'modal' }} />
              <Stack.Screen name="invoice" options={{ presentation: 'modal' }} />
              <Stack.Screen name="invoice-edit" options={{ presentation: 'modal' }} />
              <Stack.Screen name="invoice-profile" options={{ presentation: 'modal' }} />
              <Stack.Screen name="cash" options={{ presentation: 'modal' }} />
              <Stack.Screen name="give-take" options={{ presentation: 'modal' }} />
              <Stack.Screen name="byaaz-loan" options={{ presentation: 'modal' }} />
              <Stack.Screen name="split/index" options={{ presentation: 'modal' }} />
              <Stack.Screen name="split/add-friend" options={{ presentation: 'modal' }} />
              <Stack.Screen name="split/add-group" options={{ presentation: 'modal' }} />
              <Stack.Screen name="split/friend" options={{ presentation: 'modal' }} />
              <Stack.Screen name="split/group" options={{ presentation: 'modal' }} />
              <Stack.Screen name="split/expense" options={{ presentation: 'modal' }} />
              <Stack.Screen name="split/settle" options={{ presentation: 'modal' }} />
              <Stack.Screen name="split/invite" options={{ presentation: 'modal' }} />
              <Stack.Screen name="split/join" options={{ presentation: 'modal' }} />
              <Stack.Screen name="activity-log" />
              <Stack.Screen name="cloud" />
              <Stack.Screen name="afford" options={{ presentation: 'modal' }} />
              <Stack.Screen name="sms-in" options={{ animation: 'none' }} />
            </Stack>
            <UpdateBanner />
          </AppLock>
        </Themed>
      </SplitProvider>
    </AppStateProvider>
  );
}

function Themed({ children }: { children: ReactNode }) {
  const { settings } = useAppState();
  return (
    <ThemeProvider settings={settings}>
      <Bar />
      <PhoneFrame>
        {children}
        <IncomeCelebration />
      </PhoneFrame>
    </ThemeProvider>
  );
}

function Bar() {
  const { p } = useTheme();
  return <StatusBar style={p.dark ? 'light' : 'dark'} />;
}
