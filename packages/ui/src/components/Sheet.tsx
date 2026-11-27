import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { colors, radii, spacing } from '../tokens';

export interface SheetProps {
  testID: string;
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** A bottom sheet: the categorize prompt, Add log, account setup. Tapping the dimmed backdrop
 *  closes it; tapping the sheet itself does not, so a stray tap inside never dismisses it. */
export function Sheet({ testID, visible, onClose, children }: SheetProps) {
  if (!visible) return null;
  return (
    <View testID={`${testID}-overlay`} style={styles.overlay}>
      <Pressable testID={`${testID}-backdrop`} onPress={onClose} style={styles.backdrop} />
      <View testID={testID} style={styles.sheet}>
        {children}
      </View>
    </View>
  );
}

const styles = {
  overlay: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' as const },
  backdrop: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: colors.light.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.lg,
  },
};
