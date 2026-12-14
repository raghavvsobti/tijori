import { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Text } from '../../components/text';
import { LockView, playOpen } from '../../lib/app-lock';
import { lockDoor } from '../../lib/lock-look';
import { isTestMode } from '../../lib/test-mode';
import { savedTheme, useTheme } from '../../lib/theme';

/** Test builds only: the lock screen on its own, because tests never have a fingerprint to lock behind. Touching unlock plays the door opening. */
export default function TestLock() {
  const { failed, design, dark, scanning, door } = useLocalSearchParams<{ failed?: string; design?: string; dark?: string; scanning?: string; door?: string }>();
  const theme = useTheme();
  // ?design=safegreen&dark=1 dresses the door, so every theme's lock can be looked at
  useEffect(() => {
    if (design) theme.setDesign(savedTheme(design));
    if (dark) theme.setAppearance(dark === '1' ? 'dark' : 'light');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, dark]);
  const open = useRef(new Animated.Value(0)).current;
  const [state, setState] = useState<'locked' | 'opening' | 'open'>('locked');
  if (!isTestMode()) return <Redirect href="/" />;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F2EC' }}>
      <Text testID="lock.behind" style={{ fontSize: 22, fontWeight: '700' }}>
        The app behind the door
      </Text>
      {state !== 'open' ? (
        <LockView
          failed={failed === '1'}
          scanning={scanning === '1'}
          canUnlock
          door={door ? lockDoor(door) : undefined}
          onUnlock={() => {
            setState('opening');
            playOpen(open, () => setState('open'));
          }}
          open={state === 'opening' ? open : undefined}
        />
      ) : null}
    </View>
  );
}
