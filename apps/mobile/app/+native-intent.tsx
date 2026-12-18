/**
 * A PDF, Excel or CSV file opened with Tijori from Gmail or a file manager arrives as a content:// or file:// address,
 * which is not a page. Send it to the "What is this?" screen with the address attached. Every other link passes through untouched.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (/^(content|file):\/\//i.test(path)) return `/share-in?uri=${encodeURIComponent(path)}`;
  } catch {
    /* fall through to the path as given */
  }
  return path;
}
