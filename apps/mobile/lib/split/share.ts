import { Alert, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';

/** Opens the share sheet with a message. The web build has none, so it copies. Returns true when copied. */
export async function shareText(message: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    await Clipboard.setStringAsync(message);
    return true;
  }
  await Share.share({ message });
  return false;
}

export async function copyText(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
}

/** Asks before something that cannot be undone. Resolves true on the action. */
export function confirmAction(title: string, body: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(typeof window !== 'undefined' && window.confirm(`${title}\n\n${body}`));
  return new Promise((resolve) =>
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}
