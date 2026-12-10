import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from './text';
import type { Category, CategoryKind } from '@tijori/core';
import { useAppState } from '../lib/app-state';
import { useTheme } from '../lib/theme';
import { Icon, noOutline } from './ui';

/** A "New" tile for a category grid. Tapping it opens a name box right under the grid, so a category
 *  can be made on the spot while filing a transaction. `render` draws the tile in the grid's own shape. */
export function NewCategory({ kind, testID, onCreated, render }: { kind: CategoryKind; testID?: string; onCreated: (c: Category) => void; render: (open: boolean, press: () => void) => ReactNode }) {
  const { p } = useTheme();
  const { addCategory } = useAppState();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const add = () => {
    if (!name.trim()) return;
    onCreated(addCategory(name, kind));
    setName('');
    setOpen(false);
  };
  return (
    <>
      {render(open, () => setOpen(!open))}
      {open ? (
        <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: p.card, borderRadius: 14, paddingLeft: 14, paddingRight: 6, minHeight: 48 }}>
          <TextInput
            testID={testID ? `${testID}.name` : undefined}
            autoFocus
            value={name}
            onChangeText={setName}
            onSubmitEditing={add}
            returnKeyType="done"
            placeholder={kind === 'income' ? 'New income category' : 'New category, like Pets'}
            placeholderTextColor={p.chev}
            maxLength={24}
            style={{ ...noOutline, flex: 1, fontSize: 16, color: p.text, paddingVertical: 10 }}
          />
          <Pressable testID={testID ? `${testID}.add` : undefined} onPress={add} style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', backgroundColor: name.trim() ? '#0A66D6' : p.fill }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: name.trim() ? '#FFFFFF' : p.sub }}>Add</Text>
          </Pressable>
        </View>
      ) : null}
    </>
  );
}

export const PlusIcon = ({ color }: { color: string }) => <Icon name="plus" size={16} color={color} width={2.4} />;
