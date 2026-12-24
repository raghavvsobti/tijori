import { useRouter } from 'expo-router';
import { Card, Empty, NavLink, PrimaryButton, SheetScreen } from './ui';
import { View } from 'react-native';

/** Shown when a page about one account was opened without saying which, for example from an old link. */
export function PickFirst({ title }: { title: string }) {
  const router = useRouter();
  return (
    <SheetScreen testID="pick-first.screen" title={title} left={<NavLink label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/banks'))} />}>
      <Card>
        <Empty icon="wealth" title="Pick an account first" body="This page works on one account. Open the account, then come back here from it." />
        <View style={{ padding: 16, paddingTop: 0 }}>
          <PrimaryButton testID="pick-first.go" label="See my accounts" onPress={() => router.replace('/banks')} />
        </View>
      </Card>
    </SheetScreen>
  );
}
