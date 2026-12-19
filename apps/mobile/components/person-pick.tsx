import { useState } from 'react';
import { View } from 'react-native';
import { formatMoney, outstanding, type CurrencyCode } from '@tijori/core';
import type { PersonPick } from '../lib/give-take-link';
import { PEOPLE_KEY, usePersisted, type Person } from '../lib/persisted';
import { useAppState } from '../lib/app-state';
import { useTheme } from '../lib/theme';
import { FormInput, FormRow } from './form';
import { Text } from './text';
import { Card, Chip } from './ui';

/** What the entry will do to a person's balance, in words. */
function hintFor(person: Person | undefined, out: boolean, name: string): string {
  if (!person) return name.trim() ? (out ? `You lent ${name.trim()} this money.` : `You borrowed this from ${name.trim()}.`) : 'Pick a person, or type a new name.';
  const adds = (person.direction === 'give') === out;
  const left = formatMoney(outstanding(person));
  if (person.direction === 'give') return adds ? `More lent to ${person.name}. They owe ${left} now.` : `${person.name} paid you back. They owe ${left} before this.`;
  return adds ? `More borrowed from ${person.name}. You owe ${left} now.` : `You paid ${person.name} back. You owe ${left} before this.`;
}

/** Pick who an entry is with, for Give & take: open people in this currency, or a new name. */
export function PersonPicker({ currency, out, value, onChange }: { currency: CurrencyCode; out: boolean; value: PersonPick | null; onChange: (v: PersonPick | null) => void }) {
  const { p } = useTheme();
  const { settings } = useAppState();
  const [people] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const [name, setName] = useState(value && 'name' in value ? value.name : '');
  const mine = people.filter((x) => x.money.currency === currency).sort((a, b) => outstanding(b).minor - outstanding(a).minor);
  const chosen = value && 'id' in value ? mine.find((x) => x.id === value.id) : undefined;

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ marginHorizontal: 4, fontSize: 13, fontWeight: '600', color: p.sub, textTransform: 'uppercase' }}>With who?</Text>
      {mine.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {mine.map((x) => (
            <Chip
              key={x.id}
              testID={`person-pick.${x.id}`}
              label={`${x.name}${outstanding(x).minor > 0 ? ` · ${x.direction === 'give' ? 'owes you' : 'you owe'} ${formatMoney(outstanding(x))}` : ''}`}
              on={chosen?.id === x.id}
              onPress={() => {
                setName('');
                onChange(chosen?.id === x.id ? null : { id: x.id });
              }}
            />
          ))}
        </View>
      ) : null}
      <Card>
        <FormRow label="New person" last>
          <FormInput
            testID="person-pick.name"
            value={name}
            onChange={(t) => {
              setName(t);
              onChange(t.trim() ? { name: t } : null);
            }}
            placeholder="Name"
          />
        </FormRow>
      </Card>
      <Text testID="person-pick.hint" style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>
        {hintFor(chosen, out, name)} It is not counted as spending or income.
      </Text>
    </View>
  );
}
