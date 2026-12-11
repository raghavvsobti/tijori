import type { Weather } from '../lib/weather';

/** The web build and tests have no weather. The phone uses weather.native.tsx. */
export const HAS_WEATHER = false;

export function WeatherBackdrop(_: { width: number; height: number; top: number; mode: Weather; band?: boolean }) {
  return null;
}

export function WeatherFront(_: { width: number; height: number; mode: Weather }) {
  return null;
}

export function WeatherCap(_: { width: number; height: number; radius: number; mode: Weather; active?: boolean }) {
  return null;
}
