import type { Media } from './types';

/** The longest side a photo is sent with. Enough to read small print, and it keeps the cost low. */
const MAX_SIDE = 1600;

/** A photo made small enough to send, or null when this browser cannot open it. The phone build uses shrink.native.ts. */
export async function shrinkPhoto(bytes: Uint8Array, mime: string): Promise<Media | null> {
  try {
    const img = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime || 'image/jpeg' }));
    const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * k));
    canvas.height = Math.max(1, Math.round(img.height * k));
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.85).split(',')[1]! };
  } catch {
    return null;
  }
}
