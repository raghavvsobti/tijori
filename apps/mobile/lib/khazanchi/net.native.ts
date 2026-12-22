import { fetch as streamingFetch } from 'expo/fetch';
import type { FetchLike } from './types';

/** Expo's fetch hands the answer over piece by piece, which is what lets a reply type itself out. React Native's own fetch waits for the whole thing. */
export const aiFetch: FetchLike = (url, init) => streamingFetch(url, init as Parameters<typeof streamingFetch>[1]) as unknown as ReturnType<FetchLike>;
