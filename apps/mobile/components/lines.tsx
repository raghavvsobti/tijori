import { TextInput } from 'react-native';
import { useTheme } from '../lib/theme';

/** A box for a few lines of text: an address, bank details. */
export function Lines({ value, onChange, placeholder, testID, rows = 3 }: { value: string; onChange: (t: string) => void; placeholder: string; testID?: string; rows?: number }) {
  const { p } = useTheme();
  return (
    <TextInput
      testID={testID}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={p.sub}
      multiline
      numberOfLines={rows}
      textAlignVertical="top"
      style={{ minHeight: rows * 22 + 24, padding: 14, fontSize: 16, lineHeight: 22, color: p.text, borderWidth: 0, outlineWidth: 0 } as never}
    />
  );
}
