import type { FetchLike } from './types';

/** How Khazanchi reaches a provider. A browser's own fetch already streams. The phone build uses net.native.ts. */
export const aiFetch: FetchLike = (url, init) => fetch(url, init as RequestInit) as unknown as ReturnType<FetchLike>;
