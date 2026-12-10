import { useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Text } from '../../components/text';
import { LockView, playOpen } from '../../lib/app-lock';
import { isTestMode } from '../../lib/test-mode';

/** Test builds only: the lock screen on its own, because tests never have a fingerprint to lock behind. Touching unlock plays the door opening. */
export default function TestLock() {
  const { failed } = useLocalSearchParams<{ failed?: string }>();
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
          canUnlock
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
