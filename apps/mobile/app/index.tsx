import { Redirect } from 'expo-router';
import { useAppState } from '../lib/app-state';

/** The app's front door: route to wherever this profile already is in the onboarding sequence. */
export default function Index() {
  const { signedIn, onboarded } = useAppState();
  if (!signedIn) return <Redirect href="/sign-in" />;
  if (!onboarded) return <Redirect href="/setup" />;
  return <Redirect href="/(tabs)" />;
}
