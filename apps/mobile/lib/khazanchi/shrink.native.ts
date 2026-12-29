import { FilterMode, ImageFormat, MipmapMode, Skia } from '@shopify/react-native-skia';
import type { Media } from './types';

const MAX_SIDE = 1600;

/** A photo made small enough to send, or null when the phone cannot open it. A phone camera photo is too big for some providers as it is. */
export async function shrinkPhoto(bytes: Uint8Array, _mime: string): Promise<Media | null> {
  try {
    const img = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes));
    if (!img) return null;
    const k = Math.min(1, MAX_SIDE / Math.max(img.width(), img.height()));
    const w = Math.max(1, Math.round(img.width() * k));
    const h = Math.max(1, Math.round(img.height() * k));
    const surface = Skia.Surface.Make(w, h);
    if (!surface) return null;
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color('white'));
    canvas.drawImageRectOptions(img, Skia.XYWHRect(0, 0, img.width(), img.height()), Skia.XYWHRect(0, 0, w, h), FilterMode.Linear, MipmapMode.Linear, Skia.Paint());
    surface.flush();
    const data = surface.makeImageSnapshot().encodeToBase64(ImageFormat.JPEG, 85);
    return data ? { mime: 'image/jpeg', data } : null;
  } catch {
    return null;
  }
}
