import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, spacing, typeScale } from '@tijori/ui';
import { useAppState } from '../../lib/app-state';
import { getPermissionStatus, requestPermission, type SmsPermissionStatus } from '../../modules/sms-reader';

/** Android only: current READ_SMS/RECEIVE_SMS grant, and a button to (re)request it. See
 *  apps/mobile/lib/native-sms-inbox.tsx — granting here is what starts the backlog scan and the
 *  live listener. UNVERIFIED on a real device: modules/sms-reader/README.md. */
function SmsPermissionRow() {
  const [status, setStatus] = useState<SmsPermissionStatus>('undetermined');

  const refresh = useCallback(() => {
    void getPermissionStatus().then(setStatus);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onRequest = useCallback(() => {
    // Android shows the system dialog only until the user denies twice. After a denial, the only
    // way back is the app's page in system settings.
    if (status === 'denied') {
      void Linking.openSettings();
      return;
    }
    void requestPermission().then(setStatus);
  }, [status]);

  const label = status === 'granted' ? 'Granted' : status === 'denied' ? 'Denied — tap to open settings' : 'Not granted';

  return (
    <Pressable testID="settings.sms-permission" onPress={onRequest} style={styles.row}>
      <Text style={styles.rowLabel}>Read SMS automatically</Text>
      <Text style={styles.action}>{label}</Text>
    </Pressable>
  );
}

/** iOS does not let third-party apps read SMS at all (an Apple platform restriction, not something
 *  this app can work around) — explain that plainly and point at the manual-entry alternative
 *  instead of showing a permission control that could never do anything. */
function SmsUnavailableRow() {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>
        SMS auto-capture isn&apos;t available on iOS. Use Add log to enter transactions manually instead.
      </Text>
    </View>
  );
}

export default function Settings() {
  const router = useRouter();
  const { trackingOn, setTracking, catchup, catchupTotal } = useAppState();

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Settings</Text>

      <View style={styles.row}>
        <Text style={styles.rowLabel}>Track new SMS automatically</Text>
        <Switch testID="settings.tracking" value={trackingOn} onValueChange={setTracking} />
      </View>

      {Platform.OS === 'android' ? <SmsPermissionRow /> : Platform.OS === 'ios' ? <SmsUnavailableRow /> : null}

      {catchup && catchup.length > 0 ? (
        <View style={styles.row}>
          <Text style={styles.rowLabel}>
            <Text testID="catchup.count">{catchupTotal}</Text> transactions came in while tracking was off
          </Text>
          <Pressable testID="catchup.review" onPress={() => router.push('/prompt')}>
            <Text style={styles.action}>Review</Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable testID="settings.activity-log" onPress={() => router.push('/activity-log')} style={styles.row}>
        <Text style={styles.rowLabel}>Activity log</Text>
        <Text style={styles.action}>{'>'}</Text>
      </Pressable>
    </View>
  );
}

const styles = {
  screen: { flex: 1, backgroundColor: colors.light.background, padding: spacing.lg, gap: spacing.sm },
  title: { ...typeScale.title2, color: colors.light.textPrimary, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    backgroundColor: colors.light.surface,
    borderRadius: 12,
    padding: spacing.md,
  },
  rowLabel: { ...typeScale.body, color: colors.light.textPrimary, flex: 1 },
  action: { ...typeScale.body, color: colors.light.accent, fontWeight: '600' as const },
};
