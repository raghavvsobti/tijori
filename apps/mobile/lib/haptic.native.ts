import * as Haptics from 'expo-haptics';

/** Small touches the hand feels. They never throw: a phone without a motor stays quiet. */
export function tapHaptic(): void {
  void Haptics.selectionAsync().catch(() => undefined);
}

/** A double knock for "no": a wrong fingerprint. */
export function deniedHaptic(): void {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
}
