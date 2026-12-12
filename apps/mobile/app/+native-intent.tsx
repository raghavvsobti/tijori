/**
 * A PDF opened with Tijori from Gmail or a file manager arrives as a content:// or file:// address, which is not a page.
 * Send it to the CAS import with the address attached. Every other link passes through untouched.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (/^(content|file):\/\//i.test(path)) return `/cas-import?uri=${encodeURIComponent(path)}`;
  } catch {
    /* fall through to the path as given */
  }
  return path;
}
