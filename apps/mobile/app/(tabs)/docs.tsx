import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Text, TextInput } from '../../components/text';
import { useRouter } from 'expo-router';
import { Card, CircleButton, Empty, Icon, Screen, Segmented, noOutline } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { DOCS_KEY, DOC_CATEGORIES, categoryLabel, expiryOf, filterDocs, isPdf, sortDocs, type DocCategory, type DocItem, type DocSort } from '../../lib/docs';
import { usePersisted } from '../../lib/persisted';
import { todayIso } from '../../lib/plans';
import { useTheme } from '../../lib/theme';

const wrap = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 };

/** Passport, visa, licence, contracts and certificates, as PDFs or photos, kept on this phone. */
export default function Docs() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [docs] = usePersisted<DocItem[]>(settings, DOCS_KEY, []);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<DocCategory | 'all'>('all');
  const [sort, setSort] = useState<DocSort>('expiry');
  const today = todayIso();
  const present = DOC_CATEGORIES.filter((c) => docs.some((d) => d.category === c.key));
  const list = sortDocs(filterDocs(docs, q, cat), sort);
  const expiring = docs.filter((d) => ['expired', 'soon'].includes(expiryOf(d, today).status)).length;

  return (
    <Screen testID="docs.screen" title="Documents" actions={<CircleButton testID="docs.add" icon="plus" label="Add document" onPress={() => router.push('/doc')} />}>
      {docs.length === 0 ? (
        <Card>
          <Empty testID="docs.empty" title="No documents yet" body="Keep your passport, visa, Emirates ID, licence, contracts and certificates here as PDFs or photos. Tap + to add one." />
        </Card>
      ) : (
        <>
          <TextInput
            testID="docs.search"
            value={q}
            onChangeText={setQ}
            placeholder="Search documents"
            placeholderTextColor={p.chev}
            style={{ ...noOutline, height: 40, borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: p.text, backgroundColor: p.card }}
          />
          {present.length > 1 ? (
            <View style={wrap}>
              {[{ key: 'all' as const, label: 'All' }, ...present].map((c) => (
                <Pressable
                  key={c.key}
                  testID={`docs.cat.${c.key}`}
                  onPress={() => setCat(c.key)}
                  style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: 'center', backgroundColor: cat === c.key ? '#0A66D6' : p.card }}
                >
                  <Text style={{ fontSize: 14, fontWeight: '500', color: cat === c.key ? '#FFFFFF' : p.text }}>{c.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Segmented<DocSort>
            testID="docs.sort"
            options={[
              { key: 'expiry', label: 'Expiry' },
              { key: 'category', label: 'Type' },
              { key: 'recent', label: 'Newest' },
            ]}
            value={sort}
            onChange={setSort}
          />
          {expiring ? (
            <Text testID="docs.expiring" style={{ marginHorizontal: 4, fontSize: 13, fontWeight: '600', color: p.neg }}>
              {expiring} document{expiring === 1 ? '' : 's'} expired or expiring in 90 days
            </Text>
          ) : null}
          {list.length === 0 ? (
            <Card>
              <Empty title="No match" body="Try another word or type." />
            </Card>
          ) : (
            <Card>
              {list.map((d, i) => {
                const ex = expiryOf(d, today);
                const first = d.files[0];
                const color = ex.status === 'expired' ? p.neg : ex.status === 'soon' ? '#F08A00' : p.sub;
                return (
                  <Pressable
                    key={d.id}
                    testID={`docs.row.${d.id}`}
                    onPress={() => router.push(`/doc?id=${d.id}`)}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 10,
                      paddingHorizontal: 16,
                      backgroundColor: pressed ? p.fill : 'transparent',
                      borderBottomWidth: i === list.length - 1 ? 0 : 0.5,
                      borderBottomColor: p.sep,
                    })}
                  >
                    <View style={{ width: 48, height: 48, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: p.fill }}>
                      {first && !isPdf(first) ? <Image source={{ uri: first.uri }} style={{ width: 48, height: 48 }} resizeMode="cover" /> : <Icon name="doc" size={24} color={p.sub} />}
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '500', color: p.text }}>
                        {d.title}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: 13, color: p.sub }}>
                        {categoryLabel(d.category)}
                        {d.files.length > 1 ? ` · ${d.files.length} pages` : first && isPdf(first) ? ' · PDF' : ''}
                      </Text>
                      {ex.label ? (
                        <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: ex.status === 'ok' ? '400' : '600', color }}>
                          {ex.label}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </Card>
          )}
        </>
      )}
      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Files stay inside Tijori on this phone. A backup keeps the list but not the files.</Text>
    </Screen>
  );
}
