import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, GroupLabel, Screen, Segmented, SettingRow } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { useTheme, type Appearance } from '../../lib/theme';
import { upiAccount } from '../../lib/upi-link';
import { getPermissionStatus, requestPermission, type SmsPermissionStatus } from '../../modules/sms-reader';

/** Android only: current READ_SMS/RECEIVE_SMS grant, tap to request it. After a denial, the only
 *  way back is the app's page in system settings. */
function SmsPermissionRow() {
  const [status, setStatus] = useState<SmsPermissionStatus>('undetermined');
  useEffect(() => {
    void getPermissionStatus().then(setStatus);
  }, []);
  const onRequest = useCallback(() => {
    if (status === 'denied') {
      void Linking.openSettings();
      return;
    }
    void requestPermission().then(setStatus);
  }, [status]);
  const value = status === 'granted' ? 'Allowed' : status === 'denied' ? 'Open settings' : 'Allow';
  return <SettingRow testID="settings.sms-permission" icon="sms" iconTone="green" label="SMS access" value={value} onPress={onRequest} />;
}

export default function Settings() {
  const router = useRouter();
  const { p, appearance, setAppearance } = useTheme();
  const { trackingOn, setTracking, catchup, catchupTotal, accounts } = useAppState();
  const banks = accounts.filter((a) => a.kind === 'bank').length;
  const currencies = [...new Set(accounts.map((a) => a.currency))].join(' · ');

  return (
    <Screen title="Settings">
      <View style={{ gap: 6 }}>
        <Card>
          <SettingRow label="Track bank messages" switchValue={trackingOn} onSwitch={setTracking} testID="settings.tracking" last />
        </Card>
        <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, marginHorizontal: 16 }}>
          {trackingOn ? 'Reads bank SMS only. Bank apps work as normal.' : 'Paused. Bank apps work as normal. Messages wait until you turn this back on.'}
        </Text>
      </View>

      {catchup && catchup.length > 0 ? (
        <Card>
          <SettingRow
            testID="catchup.review"
            icon="pause"
            iconTone="orange"
            label="Catch up"
            hint={`${catchupTotal} came in while tracking was off`}
            value="Review"
            onPress={() => router.push('/prompt')}
            last
          />
          <Text testID="catchup.count" style={{ position: 'absolute', opacity: 0 }}>
            {catchupTotal}
          </Text>
        </Card>
      ) : null}

      <GroupLabel>Capture & setup</GroupLabel>
      <Card>
        {Platform.OS === 'android' ? <SmsPermissionRow /> : null}
        {Platform.OS === 'ios' ? <SettingRow icon="sms" iconTone="green" label="SMS access" hint="iPhone does not allow SMS reading. Use Add expense." /> : null}
        <SettingRow testID="settings.upi" icon="bell" iconTone="purple" label="UPI apps" hint="Google Pay, PhonePe, Paytm" value={upiAccount(accounts) ? 'On' : 'Off'} onPress={() => router.push('/upi')} />
        <SettingRow testID="settings.banks" icon="bank" iconTone="teal" label="Banks & accounts" value={`${currencies}${banks ? ` · ${banks} bank${banks === 1 ? '' : 's'}` : ''}`} onPress={() => router.push('/banks')} last />
      </Card>

      <GroupLabel>Data & privacy</GroupLabel>
      <Card>
        <SettingRow testID="settings.statements" icon="bills" iconTone="blue" label="Statements & audit" hint="Check a month against your bank" onPress={() => router.push('/statements')} />
        <SettingRow testID="settings.activity-log" icon="log" iconTone="gray" label="Activity log" onPress={() => router.push('/activity-log')} />
        <SettingRow icon="lock" iconTone="green" label="Storage" value="On this phone" last />
      </Card>

      <GroupLabel>Appearance</GroupLabel>
      <Segmented<Appearance>
        testID="settings.appearance"
        options={[
          { key: 'light', label: 'Light' },
          { key: 'dark', label: 'Dark' },
          { key: 'system', label: 'Auto' },
        ]}
        value={appearance}
        onChange={setAppearance}
      />
    </Screen>
  );
}
