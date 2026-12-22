import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useAppState } from '../../lib/app-state';
import { nowLocal } from '../../lib/clock';
import { KHAZANCHI_MODELS_KEY, type ModelCache } from '../../lib/khazanchi/config';
import { aiFetch } from '../../lib/khazanchi/net';
import { listModels, pickDefault } from '../../lib/khazanchi/providers';
import { providerName, type ProviderId } from '../../lib/khazanchi/types';
import { readJson, usePersisted } from '../../lib/persisted';
import { useTheme } from '../../lib/theme';
import { Text } from '../text';
import { Icon } from '../ui';

/**
 * The models a key may use, asked from the provider every time this opens, so new models show up on their own.
 * The last list is shown at once while the fresh one loads. When nothing is picked yet, the newest low-cost model is picked.
 */
export function ModelList({ provider, apiKey, selected, onPick }: { provider: ProviderId; apiKey: string; selected: string | undefined; onPick: (id: string) => void }) {
  const { p } = useTheme();
  const { settings } = useAppState();
  const [cache, setCache] = usePersisted<ModelCache>(settings, KHAZANCHI_MODELS_KEY, {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const models = cache[provider]?.models ?? [];

  useEffect(() => {
    if (!apiKey) return;
    let live = true;
    setBusy(true);
    setError('');
    listModels(provider, apiKey, aiFetch)
      .then((list) => {
        if (!live) return;
        setCache({ ...readJson<ModelCache>(settings, KHAZANCHI_MODELS_KEY, {}), [provider]: { at: nowLocal(), models: list } });
        const still = list.some((m) => m.id === selected);
        const first = pickDefault(provider, list);
        if (!still && first) onPick(first);
      })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Could not fetch the models.'))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
    // Fetch once for each provider and key. The cache and the pick change as a result, and must not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, apiKey]);

  if (!apiKey) return <Text style={{ fontSize: 14, color: p.sub, padding: 14 }}>{`Add a ${providerName(provider)} API key to see its models.`}</Text>;
  return (
    <View testID="khazanchi.models">
      {busy ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10 }}>
          <ActivityIndicator size="small" color={p.sub} />
          <Text style={{ fontSize: 13, color: p.sub }}>{models.length ? 'Checking for new models' : 'Fetching models'}</Text>
        </View>
      ) : null}
      {error ? <Text style={{ fontSize: 13, color: p.neg, paddingHorizontal: 14, paddingVertical: 10 }}>{error}</Text> : null}
      {models.map((m, i) => {
        const on = m.id === selected;
        return (
          <Pressable
            key={m.id}
            testID={`khazanchi.model.${m.id}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(m.id)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingHorizontal: 14,
              paddingVertical: 10,
              minHeight: 50,
              borderBottomWidth: i === models.length - 1 ? 0 : 0.5,
              borderBottomColor: p.sep,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: on ? '700' : '400', color: p.text }}>{m.name}</Text>
              {m.name !== m.id || m.note ? <Text style={{ fontSize: 12, color: p.sub }}>{[m.name !== m.id ? m.id : '', m.note ?? ''].filter(Boolean).join('  ·  ')}</Text> : null}
            </View>
            {on ? <Icon name="check" size={18} color={p.accent} width={2.6} /> : null}
          </Pressable>
        );
      })}
      {!busy && !error && !models.length ? <Text style={{ fontSize: 14, color: p.sub, padding: 14 }}>This key has no chat models.</Text> : null}
    </View>
  );
}
