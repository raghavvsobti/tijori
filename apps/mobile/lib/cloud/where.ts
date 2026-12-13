import { Platform } from 'react-native';
import { APP_REDIRECT, cleanConfig, type CloudConfig } from './auth';

/** Where Google sends the person back. The phone app opens on tijori://cloud, the web app on its own /cloud page. */
export function appRedirect(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/cloud`;
  return APP_REDIRECT;
}

/** The project baked into a web build (EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY on the host), so web visitors only sign in. */
export function builtInConfig(): CloudConfig | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  return url && key ? cleanConfig(url, key) : null;
}

/** True for the web app people use, not the test build. */
export const isLiveWeb = (): boolean => Platform.OS === 'web' && process.env.EXPO_PUBLIC_TIJORI_TEST !== '1';
