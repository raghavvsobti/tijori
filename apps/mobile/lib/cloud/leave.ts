import { signOut } from './cloud';
import { clearBrowser } from '../web-storage';
import { isLiveWeb } from './where';

/**
 * Signs out. On a phone the data stays and only the Google link goes.
 * A browser may be shared, so the web app also forgets everything it kept and goes back to its front page.
 */
export async function signOutHere(env: Parameters<typeof signOut>[0]): Promise<void> {
  await signOut(env);
  if (isLiveWeb() && typeof window !== 'undefined') {
    clearBrowser(window.localStorage);
    window.location.replace('/');
  }
}
