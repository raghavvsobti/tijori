const two = (n: number): string => String(n).padStart(2, '0');

/** Epoch millis to the app's `YYYY-MM-DDTHH:mm`, in the phone's own time zone. Core stores local
 *  wall-clock time with no zone marker, so a UTC string here would shift every message by the
 *  zone offset (4 hours for the UAE, 5.5 for India) and break duplicate detection. */
export function localIsoFromMillis(millis: number): string {
  const d = new Date(millis);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}
