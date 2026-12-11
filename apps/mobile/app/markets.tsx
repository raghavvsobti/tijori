import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { requestMarkets } from '../lib/market-open';

/** Where the rates widget sends a tap: home, with the markets drawer open. */
export default function Markets() {
  const router = useRouter();
  useEffect(() => {
    requestMarkets();
    router.replace('/');
  }, [router]);
  return null;
}
