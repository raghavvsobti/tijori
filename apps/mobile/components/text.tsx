import type { ComponentProps } from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput, type TextProps, type TextStyle } from 'react-native';
import { useTheme } from '../lib/theme';

/** Hanken Grotesk, one file per weight. Android and iOS pick a font by family name, so the weight in a style is turned into the matching family. */
export const FONT_FILES = {
  HankenGrotesk_400Regular: require('@expo-google-fonts/hanken-grotesk/400Regular/HankenGrotesk_400Regular.ttf'),
  HankenGrotesk_500Medium: require('@expo-google-fonts/hanken-grotesk/500Medium/HankenGrotesk_500Medium.ttf'),
  HankenGrotesk_600SemiBold: require('@expo-google-fonts/hanken-grotesk/600SemiBold/HankenGrotesk_600SemiBold.ttf'),
  HankenGrotesk_700Bold: require('@expo-google-fonts/hanken-grotesk/700Bold/HankenGrotesk_700Bold.ttf'),
  HankenGrotesk_800ExtraBold: require('@expo-google-fonts/hanken-grotesk/800ExtraBold/HankenGrotesk_800ExtraBold.ttf'),
} as const;

/** The family for a style's weight. */
export function familyFor(weight: TextStyle['fontWeight']): keyof typeof FONT_FILES {
  switch (String(weight ?? '400')) {
    case '500':
      return 'HankenGrotesk_500Medium';
    case '600':
      return 'HankenGrotesk_600SemiBold';
    case '700':
    case 'bold':
      return 'HankenGrotesk_700Bold';
    case '800':
    case '900':
      return 'HankenGrotesk_800ExtraBold';
    default:
      return 'HankenGrotesk_400Regular';
  }
}

/** Style with the themed font applied. A style that names its own family keeps it. */
export function withFont(style: TextProps['style'], themed: boolean): TextProps['style'] {
  if (!themed) return style;
  const flat = StyleSheet.flatten(style) ?? {};
  if (flat.fontFamily) return style;
  return [style, { fontFamily: familyFor(flat.fontWeight), fontWeight: 'normal' }];
}

/** Text that wears Hanken Grotesk in the themed designs and the phone's own font in Basic. */
export function Text(props: TextProps) {
  const { p } = useTheme();
  return <RNText {...props} style={withFont(props.style, p.modern)} />;
}

export function TextInput(props: ComponentProps<typeof RNTextInput>) {
  const { p } = useTheme();
  return <RNTextInput {...props} style={withFont(props.style, p.modern)} />;
}
