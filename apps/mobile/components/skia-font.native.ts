import { useEffect, useMemo, useState } from 'react';
import { Image } from 'react-native';
import { Skia, type SkFont, type SkTypeface, type SkTypefaceFontProvider } from '@shopify/react-native-skia';
import { tryAgain } from '../lib/try-again';
import { FONT_FILES } from './text';

type Face = keyof typeof FONT_FILES;

/**
 * Skia's own useFont asks for the file once. On Android a failed read never answers, so the text stayed blank until
 * the app was closed. Here each file is read once for the whole app, tried again when it fails, and kept.
 */
const ready = new Map<Face, SkTypeface>();
const loading = new Map<Face, Promise<SkTypeface | null>>();

function load(face: Face): Promise<SkTypeface | null> {
  const have = ready.get(face);
  if (have) return Promise.resolve(have);
  const busy = loading.get(face);
  if (busy) return busy;
  const job = tryAgain(async () => {
    // looked up on every try: the path changes once the file has been copied to the phone
    const data = await Skia.Data.fromURI(Image.resolveAssetSource(FONT_FILES[face])?.uri ?? '');
    return Skia.Typeface.MakeFreeTypeFaceFromData(data);
  }).then((got) => {
    if (got) ready.set(face, got);
    // a failure is not kept, so the next screen tries again
    loading.delete(face);
    return got;
  });
  loading.set(face, job);
  return job;
}

/** The font for Skia text, or null while it is not there. Always show ordinary text while this is null. */
export function useSkiaFont(face: Face, size: number): SkFont | null {
  const [, redraw] = useState(0);
  const typeface = ready.get(face) ?? null;
  useEffect(() => {
    if (ready.has(face)) return;
    let live = true;
    void load(face).then((got) => {
      if (live && got) redraw((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [face]);
  return useMemo(() => (typeface ? Skia.Font(typeface, size) : null), [typeface, size]);
}

/** Several weights under one family name, for Skia paragraphs. `faces` must not change between renders. */
export function useSkiaFamily(name: string, faces: readonly Face[]): SkTypefaceFontProvider | null {
  const [family, setFamily] = useState<SkTypefaceFontProvider | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all(faces.map(load)).then((got) => {
      const found = got.filter((g): g is SkTypeface => g !== null);
      if (!live || !found.length) return;
      const provider = Skia.TypefaceFontProvider.Make();
      for (const t of found) provider.registerFont(t, name);
      setFamily(provider);
    });
    return () => {
      live = false;
    };
  }, [name, faces]);
  return family;
}
