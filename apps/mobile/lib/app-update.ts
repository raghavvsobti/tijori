import { PLAY_BUILD } from './distribution';
import { Linking, Platform } from 'react-native';
import * as Updates from 'expo-updates';
import { Paths } from 'expo-file-system';
import { createDownloadResumable, getContentUriAsync } from 'expo-file-system/legacy';
import { appBuild, canInstallApk, canInstallApps, installApk, openInstallSettings } from '../modules/sms-reader';

const RELEASES = 'https://api.github.com/repos/raghavvsobti/tijori/releases?per_page=10';

export interface ApkRelease {
  build: number;
  url: string;
  sizeBytes: number;
}

/** What is new, if anything. An APK carries the newest code too, so it wins over an OTA update. */
export type Found = { kind: 'apk'; release: ApkRelease } | { kind: 'ota' } | { kind: 'none' };

interface GhRelease {
  tag_name: string;
  draft?: boolean;
  assets?: { name: string; browser_download_url: string; size: number }[];
}

/** The newest apk-N release with an .apk file in it. */
export function newestApk(releases: readonly GhRelease[]): ApkRelease | null {
  let best: ApkRelease | null = null;
  for (const r of releases) {
    const n = /^apk-(\d+)$/.exec(r.tag_name)?.[1];
    const asset = r.assets?.find((a) => a.name.endsWith('.apk'));
    if (!n || r.draft || !asset) continue;
    const build = Number(n);
    if (!best || build > best.build) best = { build, url: asset.browser_download_url, sizeBytes: asset.size };
  }
  return best;
}

/** True when the release is newer than the installed APK. A build that cannot tell its number counts as old. */
export const isNewer = (release: ApkRelease, installed: number | null): boolean => release.build > (installed ?? 0);

async function findApk(): Promise<ApkRelease | null> {
  const res = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) return null;
  const r = newestApk((await res.json()) as GhRelease[]);
  return r && isNewer(r, appBuild()) ? r : null;
}

/** Looks for a newer APK, then for an OTA update. Downloads the OTA update so one tap restarts into it. Android only. */
export async function findUpdate(): Promise<Found> {
  if (PLAY_BUILD || Platform.OS !== 'android') return { kind: 'none' };
  const apk = await findApk().catch(() => null);
  if (apk) return { kind: 'apk', release: apk };
  if (!Updates.isEnabled) return { kind: 'none' };
  const check = await Updates.checkForUpdateAsync();
  if (!check.isAvailable) return { kind: 'none' };
  const got = await Updates.fetchUpdateAsync();
  return got.isNew ? { kind: 'ota' } : { kind: 'none' };
}

/** Restarts into the downloaded OTA update. */
export const restartIntoUpdate = (): Promise<void> => Updates.reloadAsync();

/**
 * Downloads the APK and opens Android's installer. Builds without the installer bridge open the download in the browser.
 * Returns 'allow' when the user must first let Tijori install apps.
 */
export async function installRelease(release: ApkRelease, onProgress: (share: number) => void): Promise<'started' | 'allow' | 'browser'> {
  if (PLAY_BUILD) throw new Error('Update Tijori through Google Play.');
  if (!canInstallApk()) {
    await Linking.openURL(release.url);
    return 'browser';
  }
  if (!canInstallApps()) {
    openInstallSettings();
    return 'allow';
  }
  const target = `${Paths.cache.uri.replace(/\/?$/, '/')}tijori-apk-${release.build}.apk`;
  const dl = createDownloadResumable(release.url, target, {}, (p) => {
    const total = p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : release.sizeBytes;
    if (total > 0) onProgress(Math.min(1, p.totalBytesWritten / total));
  });
  const done = await dl.downloadAsync();
  if (!done || done.status !== 200) throw new Error('The download did not finish. Check the internet and try again.');
  installApk(await getContentUriAsync(done.uri));
  return 'started';
}
