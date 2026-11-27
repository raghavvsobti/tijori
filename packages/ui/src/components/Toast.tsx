import type { ComponentType } from 'react';
import { Text, View, type ViewProps } from 'react-native';
import { colors, radii, spacing, typeScale } from '../tokens';

/** `dataSet` is a react-native-web-only escape hatch (it becomes `data-*` attributes in the DOM) with
 *  no equivalent on native, so it is missing from React Native's own ViewProps. Used here only so a
 *  web test can key off the variant without parsing inline styles; native code never reads it back. */
const WebView = View as unknown as ComponentType<ViewProps & { dataSet?: Record<string, string> }>;

export type ToastVariant = 'info' | 'success' | 'error';

export interface ToastProps {
  testID: string;
  visible: boolean;
  message: string;
  variant?: ToastVariant;
}

const variantColor: Record<ToastVariant, string> = {
  info: colors.light.textPrimary,
  success: colors.light.success,
  error: colors.light.danger,
};

/** A brief banner: "Entry saved", "Could not reach the server", "Synced". The caller owns timing;
 *  this component just shows or hides based on `visible`. */
export function Toast({ testID, visible, message, variant = 'info' }: ToastProps) {
  if (!visible) return null;
  return (
    <WebView testID={testID} dataSet={{ variant }} style={[styles.toast, { borderLeftColor: variantColor[variant] }]}>
      <Text style={styles.message}>{message}</Text>
    </WebView>
  );
}

const styles = {
  toast: {
    backgroundColor: colors.dark.surface,
    borderRadius: radii.md,
    borderLeftWidth: 4,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  message: { color: colors.dark.textPrimary, fontSize: typeScale.footnote.fontSize },
};
