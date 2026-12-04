import { useRouter } from 'expo-router';
import { Card, NavLink, Row, SheetScreen } from '../components/ui';

/** IOUs with friends and family. The ledger logic exists in @tijori/core; the editing flow ships
 *  in a later version, so this screen says so plainly. */
export default function GiveTake() {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  return (
    <SheetScreen testID="give-take.screen" title="Give & Take" left={<NavLink label="Close" onPress={close} />}>
      <Card>
        <Row icon="givetake" iconTone="orange" title="Coming in the next version" meta="Track who you lent to and who owes you" last />
      </Card>
      <Card>
        <Row icon="plus" iconTone="blue" title="For now, log it as an expense" meta="Add log, then pick Family Support" chevron onPress={() => router.replace('/add-log')} last />
      </Card>
    </SheetScreen>
  );
}
