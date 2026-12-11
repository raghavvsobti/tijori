import * as Haptics from 'expo-haptics';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/** The safe opening: dial clicks, the bolt, then the heavy door. It lasts as long as the door effect. */
let player: AudioPlayer | null = null;

/** Loads the sound ahead of time, so it starts the moment the fingerprint matches. Never throws: a missing sound must not block the unlock. */
export function prepareUnlockSound(): void {
  if (player) return;
  try {
    // Plays over the person's music without stopping it, and stays quiet when the phone is on silent.
    void setAudioModeAsync({ interruptionMode: 'mixWithOthers', playsInSilentMode: false, shouldPlayInBackground: false }).catch(() => undefined);
    player = createAudioPlayer(require('../assets/sounds/unlock.mp3'));
    player.volume = 0.7;
  } catch {
    player = null;
  }
}

export function playUnlockSound(): void {
  try {
    prepareUnlockSound();
    if (!player) return;
    void player.seekTo(0).catch(() => undefined);
    player.play();
  } catch {
    // no sound, the door still opens
  }
}

/** What the hand feels: light ticks as the dial turns, one heavy knock when the lever drops, a soft one as the door lands open. Times match the door effect. */
export function playUnlockHaptics(): void {
  const tick = () => void Haptics.selectionAsync().catch(() => undefined);
  for (const ms of [210, 300, 390, 520, 620, 700, 820]) setTimeout(tick, ms);
  // each number of the combination landing: 0.27, 0.41 and 0.47 of the effect
  for (const ms of [432, 656, 752]) setTimeout(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined), ms);
  setTimeout(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined), 900);
  // the door lands open
  setTimeout(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => undefined), 1480);
}
