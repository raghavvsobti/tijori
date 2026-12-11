import type { LockLook } from '../lib/lock-look';

/** The web build and tests draw the lock screen without Skia. The phone uses lock-fx.native.tsx. */
export const HAS_LOCK_FX = false;

export function DoorSteel(_: { width: number; height: number; ink: string; idle: boolean }) {
  return null;
}

export function SeamLight(_: { width: number; height: number; color?: string }) {
  return null;
}

export function VaultBurst(_: { width: number; height: number; ms: number; delay: number; look: LockLook }) {
  return null;
}

export function LeverImpact(_: { width: number; height: number; cx: number; cy: number; r: number; ms: number; delay: number; color?: string }) {
  return null;
}

export function DoorAura(_: { width: number; height: number; cx: number; cy: number; r: number; ink: string; idle: boolean; look: LockLook }) {
  return null;
}

export function DoorRipples(_: { width: number; height: number; tap: { x: number; y: number; n: number } | null; color: string }) {
  return null;
}

export function AcceptWave(_: { width: number; height: number; cx: number; cy: number; ms: number; look: LockLook }) {
  return null;
}
