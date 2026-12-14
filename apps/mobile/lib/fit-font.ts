/** A font size that lets `text` fit where `roomChars` characters fit at `base`. Never under `min`.
 *  The web has no auto-shrink for text, so amounts in tight tiles are sized by their length. */
export function fitFont(text: string, base: number, roomChars: number, min = 10): number {
  if (text.length <= roomChars) return base;
  return Math.max(min, Math.floor(((base * roomChars) / text.length) * 10) / 10);
}
