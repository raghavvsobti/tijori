import { useLayoutEffect, useRef, type ComponentRef } from 'react';
import { Platform, type TextInput as RNTextInput, type TextInputProps } from 'react-native';
import { TextInput } from '../text';

const LINE = 22;
const PAD = 8;
/** Seven lines show at once. A longer text scrolls inside the box. */
const MAX_HEIGHT = LINE * 7 + PAD * 2;

/**
 * A text field that starts as one line and gets taller as the text wraps.
 * On the phone the field grows by itself, as long as no line count is set. A browser's field has to be measured.
 */
export function GrowInput({ value, style, ...rest }: TextInputProps & { value: string }) {
  const box = useRef<ComponentRef<typeof RNTextInput>>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = box.current as unknown as HTMLTextAreaElement | null;
    if (!el) return;
    el.style.height = '0px';
    const full = el.scrollHeight;
    el.style.height = `${Math.min(MAX_HEIGHT, full)}px`;
    el.style.overflowY = full > MAX_HEIGHT ? 'auto' : 'hidden';
  }, [value]);
  return <TextInput {...rest} ref={box} value={value} multiline {...(Platform.OS === 'web' ? { rows: 1 } : {})} style={[{ lineHeight: LINE, paddingVertical: PAD, maxHeight: MAX_HEIGHT }, style]} />;
}
