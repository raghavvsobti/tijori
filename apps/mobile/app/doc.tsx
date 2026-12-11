import { useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Card, GroupLabel, NavLink, PrimaryButton, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { nowLocal } from '../lib/clock';
import { openDocFile, pickDocFile, pickDocPhotos, removeDocFile, shareDocFile } from '../lib/doc-files';
import { DOCS_KEY, DOC_CATEGORIES, expiryOf, type DocCategory, type DocFile, type DocItem } from '../lib/docs';
import { uuid } from '../lib/ids';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';
import { DateField } from '../components/date-field';

const isImageFile = (f: DocFile): boolean => /\.(jpe?g|png|webp|heic|gif)$/i.test(f.name) || /\.(jpe?g|png|webp|heic|gif)$/i.test(f.uri);

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Add or edit one document: a title, a type, its pages or photos and an expiry date. */
export default function DocScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { settings } = useAppState();
  const [docs, setDocs] = usePersisted<DocItem[]>(settings, DOCS_KEY, []);
  const existing = id ? docs.find((d) => d.id === id) : undefined;
  const [title, setTitle] = useState(existing?.title ?? '');
  const [category, setCategory] = useState<DocCategory>(existing?.category ?? 'passport');
  const [files, setFiles] = useState<DocFile[]>(existing?.files ?? []);
  const [number, setNumber] = useState(existing?.number ?? '');
  const [holder, setHolder] = useState(existing?.holder ?? '');
  const [expiresOn, setExpiresOn] = useState(existing?.expiresOn ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** Files copied in this visit. Cancelling removes them, so nothing is left behind. */
  const added = useRef<DocFile[]>([]);
  const saved = useRef(false);
  const close = () => {
    if (!saved.current) added.current.forEach(removeDocFile);
    if (router.canGoBack()) router.back();
    else router.replace('/docs');
  };

  const add = async (get: () => Promise<DocFile | DocFile[] | null>) => {
    setError('');
    try {
      const got = await get();
      const list = got ? (Array.isArray(got) ? got : [got]) : [];
      added.current.push(...list);
      setFiles((cur) => [...cur, ...list]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add the file');
    }
  };
  const dropFile = (f: DocFile) => {
    setFiles((cur) => cur.filter((x) => x.uri !== f.uri));
    if (added.current.some((a) => a.uri === f.uri)) {
      removeDocFile(f);
      added.current = added.current.filter((a) => a.uri !== f.uri);
    }
  };

  const save = () => {
    if (!title.trim()) return setError('Give the document a name');
    if (!files.length) return setError('Add a PDF or a photo');
    if (expiresOn.trim() && !DATE.test(expiresOn.trim())) return setError('Pick the expiry date');
    const item: DocItem = {
      id: existing?.id ?? uuid(),
      title: title.trim(),
      category,
      files,
      addedAt: existing?.addedAt ?? nowLocal(),
      ...(expiresOn.trim() ? { expiresOn: expiresOn.trim() } : {}),
      ...(number.trim() ? { number: number.trim() } : {}),
      ...(holder.trim() ? { holder: holder.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    // Files taken out of a saved document go now that the change is kept.
    for (const gone of (existing?.files ?? []).filter((o) => !files.some((f) => f.uri === o.uri))) removeDocFile(gone);
    setDocs(existing ? docs.map((d) => (d.id === item.id ? item : d)) : [item, ...docs]);
    saved.current = true;
    close();
  };

  const input = { ...noOutline, flex: 1, minWidth: 0, fontSize: 17, color: p.text, textAlign: 'right' as const, paddingVertical: 10 };
  const field = (label: string, el: React.ReactNode, last?: boolean) => (
    <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <Text numberOfLines={1} style={{ fontSize: 17, color: p.text, width: 100, flexShrink: 0 }}>
        {label}
      </Text>
      {el}
    </View>
  );
  const ex = expiresOn && DATE.test(expiresOn) ? expiryOf({ expiresOn }, todayIso()) : null;

  return (
    <SheetScreen testID="doc.screen" title={existing ? 'Document' : 'New document'} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="doc.save" label="Save" bold onPress={save} />}>
      <Card>
        {field('Name', <TextInput testID="doc.title" value={title} onChangeText={setTitle} placeholder="e.g. My passport" placeholderTextColor={p.chev} style={input} />)}
        {field('Holder', <TextInput testID="doc.holder" value={holder} onChangeText={setHolder} placeholder="Whose it is" placeholderTextColor={p.chev} style={input} />)}
        {field('Number', <TextInput testID="doc.number" value={number} onChangeText={setNumber} placeholder="Optional" placeholderTextColor={p.chev} autoCapitalize="characters" style={input} />)}
        {field('Expires', <DateField testID="doc.expires" value={expiresOn} onChange={setExpiresOn} title="Expires on" placeholder="Optional" optional />)}
        {field('Note', <TextInput testID="doc.note" value={note} onChangeText={setNote} placeholder="Optional" placeholderTextColor={p.chev} style={input} />, true)}
      </Card>
      {ex?.label ? <Text style={{ marginHorizontal: 4, fontSize: 13, fontWeight: '600', color: ex.status === 'expired' ? p.neg : ex.status === 'soon' ? '#F08A00' : p.sub }}>{ex.label}. Tijori reminds you 30 and 7 days before.</Text> : null}

      <GroupLabel>Type</GroupLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {DOC_CATEGORIES.map((c) => (
          <Pressable
            key={c.key}
            testID={`doc.cat.${c.key}`}
            onPress={() => setCategory(c.key)}
            style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: 'center', backgroundColor: category === c.key ? p.accent : p.card }}
          >
            <Text style={{ fontSize: 14, fontWeight: '500', color: category === c.key ? p.onAccent : p.text }}>{c.label}</Text>
          </Pressable>
        ))}
      </View>

      <GroupLabel>Files</GroupLabel>
      {files.map((f) => (
        <Card key={f.uri} style={{ padding: 12, gap: 8 }}>
          {isImageFile(f) ? <Image source={{ uri: f.uri }} style={{ width: '100%', height: 200, borderRadius: 10 }} resizeMode="contain" /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: p.text }}>
              {f.name}
            </Text>
            <NavLink label="Open" onPress={() => void openDocFile(f)} />
            <NavLink label="Share" onPress={() => void shareDocFile(f)} />
            <NavLink label="Remove" onPress={() => dropFile(f)} />
          </View>
        </Card>
      ))}
      <PrimaryButton testID="doc.file" label="Add PDF or image" onPress={() => void add(pickDocFile)} />
      <PrimaryButton testID="doc.gallery" tone="plain" label="Photos from gallery" onPress={() => void add(() => pickDocPhotos('gallery'))} />
      <PrimaryButton testID="doc.camera" tone="plain" label="Take a photo" onPress={() => void add(() => pickDocPhotos('camera'))} />
      {error ? (
        <Text testID="doc.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}

      {existing ? (
        confirmDelete ? (
          <View style={{ gap: 8, marginTop: 8 }}>
            <PrimaryButton
              testID="doc.delete.confirm"
              label="Delete this document"
              onPress={() => {
                existing.files.forEach(removeDocFile);
                setDocs(docs.filter((d) => d.id !== existing.id));
                saved.current = true;
                close();
              }}
            />
            <PrimaryButton tone="plain" label="Keep it" onPress={() => setConfirmDelete(false)} />
          </View>
        ) : (
          <PrimaryButton testID="doc.delete" tone="plain" label="Delete document" onPress={() => setConfirmDelete(true)} />
        )
      ) : null}
    </SheetScreen>
  );
}
