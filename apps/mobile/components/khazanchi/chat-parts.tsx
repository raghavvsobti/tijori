import { memo, useEffect, useMemo, type ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { formatMoney, type Account, type Category, type CurrencyCode } from '@tijori/core';
import { termLabel } from '../../lib/investments';
import { shortCount, type ChatItem } from '../../lib/khazanchi/config';
import { openFile, type FileRef } from '../../lib/khazanchi/files';
import { blocks, type Block, type Span } from '../../lib/khazanchi/md';
import type { Card as ChatCard } from '../../lib/khazanchi/tools';
import { useTypewriter } from '../../lib/khazanchi/typewriter';
import { accountLabel } from '../../lib/present';
import { useTheme, type Palette } from '../../lib/theme';
import { Text } from '../text';

const GLYPHS = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  send: 'M12 19V5M5 12l7-7 7 7',
  stop: 'M7 7h10v10H7z',
  speaker: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6',
  down: 'M12 5v14M5 12l7 7 7-7',
  up: 'M12 19V5M5 12l7-7 7 7',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.3l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2.3-1.3L14 3h-4l-.3 2.5a7 7 0 0 0-2.3 1.3l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.6l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2.3 1.3L10 21h4l.3-2.5a7 7 0 0 0 2.3-1.3l2.3 1 2-3.4-2-1.5c.1-.4.1-.9.1-1.3z',
  plus: 'M12 5v14M5 12h14',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15.5 9.5h.01',
  camera: 'M4 8h4l1.5-2.5h5L16 8h4v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  newChat: 'M4 5h10M4 5v11h4v4l4-4h8V9M18 2v6M15 5h6',
} as const;
export type GlyphName = keyof typeof GLYPHS;

export function Glyph({ name, size = 20, color, width = 2 }: { name: GlyphName; size?: number; color: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      <Path d={GLYPHS[name]} />
    </Svg>
  );
}

// ---------- rich text ----------

const runs = (spans: Span[], p: Palette): ReactNode =>
  spans.map((s, i) =>
    s.bold ? (
      <Text key={i} style={{ fontWeight: '700' }}>
        {s.text}
      </Text>
    ) : s.code ? (
      <Text key={i} style={{ backgroundColor: p.fill, fontSize: 14 }}>
        {` ${s.text} `}
      </Text>
    ) : (
      s.text
    ),
  );

const isNumber = (cell: string): boolean => /^[^a-z]*\d[\d,.]*\s*%?$/i.test(cell.replace(/^(AED|INR|USD|Rs\.?|₹|\$)\s*/i, '').trim());

function BlockView({ b, color }: { b: Block; color: string }) {
  const { p } = useTheme();
  if (b.type === 'rule') return <View style={{ height: 0.5, backgroundColor: p.line, marginVertical: 4 }} />;
  if (b.type === 'h') return <Text style={{ fontSize: 17, lineHeight: 23, fontWeight: '700', color, marginTop: 4 }}>{runs(b.spans, p)}</Text>;
  if (b.type === 'li') {
    return (
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Text style={{ fontSize: 16, lineHeight: 23, color: p.sub, minWidth: 14, textAlign: 'right' }}>{b.mark}</Text>
        <Text style={{ flex: 1, fontSize: 16, lineHeight: 23, color }}>{runs(b.spans, p)}</Text>
      </View>
    );
  }
  if (b.type === 'table') {
    const row = (cells: string[], head: boolean, key: number | string, last = false) => (
      <View key={key} style={{ flexDirection: 'row', gap: 8, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: head ? p.fill : 'transparent', borderBottomWidth: head || last ? 0 : 0.5, borderBottomColor: p.sep }}>
        {b.head.map((_h, i) => (
          <Text key={i} style={{ flex: i === 0 ? 1.4 : 1, fontSize: 14, lineHeight: 19, fontWeight: head ? '700' : '400', color: head ? p.sub : color, textAlign: i > 0 && isNumber(b.rows[0]?.[i] ?? '') ? 'right' : 'left' }}>
            {cells[i] ?? ''}
          </Text>
        ))}
      </View>
    );
    return (
      <View style={{ borderRadius: 12, borderWidth: 0.5, borderColor: p.line, overflow: 'hidden', backgroundColor: p.card }}>
        {row(b.head, true, 'h')}
        {b.rows.map((r, i) => row(r, false, i, i === b.rows.length - 1))}
      </View>
    );
  }
  return <Text style={{ fontSize: 16, lineHeight: 23, color }}>{runs(b.spans, p)}</Text>;
}

/** An answer drawn with its headings, lists and tables. */
export const Rich = memo(function Rich({ text, color, caret }: { text: string; color: string; caret?: boolean }) {
  const parsed = useMemo(() => {
    const list = blocks(text);
    if (!caret) return list;
    const last = list[list.length - 1];
    // The typing mark rides on the last line of words. After a table it gets a line of its own.
    if (last && last.type !== 'table' && last.type !== 'rule') return [...list.slice(0, -1), { ...last, spans: [...last.spans, { text: ' ▍' }] }];
    return [...list, { type: 'p' as const, spans: [{ text: '▍' }] }];
  }, [text, caret]);
  return (
    <View style={{ gap: 8 }}>
      {parsed.map((b, i) => (
        <BlockView key={i} b={b} color={color} />
      ))}
    </View>
  );
});

// ---------- cards ----------

export interface CardActions {
  accounts: readonly Account[];
  categories: readonly Category[];
  onSave: (card: ChatCard) => void;
  onCancel: (card: ChatCard) => void;
  onEdit: (card: ChatCard) => void;
  onOpenEntry: (entryId: string) => void;
  /** Ticks or unticks one line of a list. */
  onToggle: (card: ChatCard, row: number) => void;
  onOpenImport: (card: ChatCard) => void;
}

function SmallButton({ label, onPress, kind = 'quiet', testID }: { label: string; onPress: () => void; kind?: 'main' | 'quiet'; testID?: string }) {
  const { p } = useTheme();
  const main = kind === 'main';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ flex: main ? 1.4 : 1, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? p.accent : p.fill, opacity: pressed ? 0.75 : 1 })}
    >
      <Text style={{ fontSize: 15, fontWeight: '700', color: main ? p.onAccent : p.text }}>{label}</Text>
    </Pressable>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const { p } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Text style={{ width: 78, fontSize: 14, color: p.sub }}>{label}</Text>
      <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: p.text }}>{value}</Text>
    </View>
  );
}

const shortDate = (day: string): string => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const niceDate = (day: string): string => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function Shell({ children, tone, testID }: { children: ReactNode; tone?: string | undefined; testID?: string }) {
  const { p } = useTheme();
  return (
    <View testID={testID} style={{ borderRadius: 18, padding: 14, gap: 10, backgroundColor: p.card, borderWidth: 1, borderColor: tone ?? p.line }}>
      {children}
    </View>
  );
}

function EntryCard({ card, a }: { card: Extract<ChatCard, { type: 'entry' }>; a: CardActions }) {
  const { p } = useTheme();
  const d = card.draft;
  const account = a.accounts.find((x) => x.id === d.accountId);
  const category = a.categories.find((c) => c.id === d.categoryId);
  const out = d.kind === 'expense';
  return (
    <Shell testID="khazanchi.card.entry" tone={card.status === 'saved' ? p.pos : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ paddingHorizontal: 10, height: 24, borderRadius: 12, justifyContent: 'center', backgroundColor: p.fill }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: out ? p.neg : p.pos }}>{out ? 'Expense' : 'Income'}</Text>
        </View>
        <Text style={{ flex: 1, textAlign: 'right', fontSize: 22, fontWeight: '800', color: p.text }}>{formatMoney({ minor: d.minor, currency: d.currency })}</Text>
      </View>
      <View style={{ gap: 5 }}>
        {d.merchant ? <Line label={out ? 'Paid to' : 'From'} value={d.merchant} /> : null}
        <Line label="Category" value={category?.name ?? 'Unknown'} />
        <Line label="Account" value={accountLabel(account)} />
        <Line label="Date" value={niceDate(d.date)} />
        {d.note ? <Line label="Note" value={d.note} /> : null}
      </View>
      {card.status === 'pending' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <SmallButton testID="khazanchi.card.save" kind="main" label="Save" onPress={() => a.onSave(card)} />
          <SmallButton testID="khazanchi.card.edit" label="Edit" onPress={() => a.onEdit(card)} />
          <SmallButton testID="khazanchi.card.cancel" label="Cancel" onPress={() => a.onCancel(card)} />
        </View>
      ) : card.status === 'saved' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text testID="khazanchi.card.saved" style={{ flex: 1, fontSize: 14, fontWeight: '700', color: p.pos }}>
            Saved to your ledger
          </Text>
          {card.entryId ? (
            <Pressable hitSlop={10} onPress={() => a.onOpenEntry(card.entryId!)}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: p.link }}>Open</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Text style={{ fontSize: 14, color: p.sub }}>{card.status === 'edited' ? 'Opened in the form. Finish it there.' : 'Cancelled. Nothing was saved.'}</Text>
      )}
    </Shell>
  );
}

/** Several entries read from a file, with a tick on each line. */
function EntriesCard({ card, a }: { card: Extract<ChatCard, { type: 'entries' }>; a: CardActions }) {
  const { p } = useTheme();
  const pending = card.status === 'pending';
  const on = card.rows.filter((r) => r.on);
  const known = card.rows.filter((r) => r.dup).length;
  const label = [...new Set(card.rows.map((r) => r.draft.accountId))].map((id) => accountLabel(a.accounts.find((x) => x.id === id))).join(', ');
  const sum = (kind: 'expense' | 'income') => {
    const by = new Map<CurrencyCode, number>();
    for (const { draft } of on) if (draft.kind === kind) by.set(draft.currency, (by.get(draft.currency) ?? 0) + draft.minor);
    return [...by].map(([currency, minor]) => formatMoney({ minor, currency })).join(' + ');
  };
  const out = sum('expense');
  const into = sum('income');
  return (
    <Shell testID="khazanchi.card.entries" tone={card.status === 'saved' ? p.pos : undefined}>
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>{card.rows.length} entries found</Text>
        <Text style={{ fontSize: 13, color: p.sub }}>{label}</Text>
        {known && pending ? (
          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>{known === 1 ? '1 looks like it is in Tijori already, so it is not ticked.' : `${known} look like they are in Tijori already, so they are not ticked.`}</Text>
        ) : null}
      </View>
      <View>
        {card.rows.map((r, i) => {
          const d = r.draft;
          return (
            <Pressable
              key={i}
              testID={`khazanchi.row.${i}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: r.on, disabled: !pending }}
              disabled={!pending}
              onPress={() => a.onToggle(card, i)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: i ? 0.5 : 0, borderTopColor: p.sep, opacity: r.on ? 1 : 0.5 }}
            >
              <View style={{ width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: r.on ? 0 : 1.5, borderColor: p.sub2, backgroundColor: r.on ? p.accent : 'transparent' }}>
                {r.on ? <Glyph name="check" size={14} width={3} color={p.onAccent} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: p.text }}>
                  {d.merchant || (d.kind === 'expense' ? 'Expense' : 'Income')}
                </Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: p.sub }}>
                  {[shortDate(d.date), a.categories.find((c) => c.id === d.categoryId)?.name, r.dup ? 'In Tijori already' : ''].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Text style={{ fontSize: 15, fontWeight: '700', color: d.kind === 'expense' ? p.text : p.pos }}>
                {d.kind === 'expense' ? '−' : '+'}
                {formatMoney({ minor: d.minor, currency: d.currency })}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {out || into ? (
        <View style={{ gap: 5, borderTopWidth: 0.5, borderTopColor: p.sep, paddingTop: 10 }}>
          {out ? <Line label="Money out" value={out} /> : null}
          {into ? <Line label="Money in" value={into} /> : null}
        </View>
      ) : null}
      {pending ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {on.length ? <SmallButton testID="khazanchi.entries.save" kind="main" label={`Save ${on.length}`} onPress={() => a.onSave(card)} /> : null}
          <SmallButton testID="khazanchi.entries.cancel" label="Cancel" onPress={() => a.onCancel(card)} />
        </View>
      ) : (
        <Text testID="khazanchi.entries.done" style={{ fontSize: 14, fontWeight: card.status === 'saved' ? '700' : '400', color: card.status === 'saved' ? p.pos : p.sub }}>
          {card.status === 'saved' ? `Saved ${on.length} to your ledger` : 'Cancelled. Nothing was saved.'}
        </Text>
      )}
    </Shell>
  );
}

function DepositCard({ card, a }: { card: Extract<ChatCard, { type: 'deposit' }>; a: CardActions }) {
  const { p } = useTheme();
  const d = card.deposit;
  return (
    <Shell testID="khazanchi.card.deposit" tone={card.status === 'saved' ? p.pos : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: p.sub }}>Fixed deposit</Text>
          <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>{d.bank}</Text>
        </View>
        <Text style={{ fontSize: 20, fontWeight: '800', color: p.text }}>{formatMoney({ minor: d.amountMinor, currency: d.currency })}</Text>
      </View>
      <View style={{ gap: 5 }}>
        <Line label="Rate" value={`${d.ratePct}% a year`} />
        <Line label="Started" value={niceDate(d.startOn)} />
        <Line label="Term" value={termLabel(d)} />
        {d.currency === 'INR' ? <Line label="Type" value={d.type === 'Local' ? 'Resident' : d.type} /> : null}
      </View>
      {card.status === 'pending' ? (
        <>
          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>This adds the deposit only. It does not take the money out of an account.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <SmallButton testID="khazanchi.deposit.save" kind="main" label="Save" onPress={() => a.onSave(card)} />
            <SmallButton label="Cancel" onPress={() => a.onCancel(card)} />
          </View>
        </>
      ) : (
        <Text style={{ fontSize: 14, fontWeight: card.status === 'saved' ? '700' : '400', color: card.status === 'saved' ? p.pos : p.sub }}>{card.status === 'saved' ? 'Saved in Deposits' : 'Cancelled. Nothing was saved.'}</Text>
      )}
    </Shell>
  );
}

function ImportCard({ card, a }: { card: Extract<ChatCard, { type: 'import' }>; a: CardActions }) {
  const { p } = useTheme();
  const account = card.accountId ? a.accounts.find((x) => x.id === card.accountId) : undefined;
  return (
    <Shell testID="khazanchi.card.import">
      <View style={{ gap: 2 }}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>{account ? `Import into ${accountLabel(account)}` : 'Update your funds and shares'}</Text>
        <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>{card.about}. You see a preview before anything is saved.</Text>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <SmallButton testID="khazanchi.import.open" kind="main" label="Open the import" onPress={() => a.onOpenImport(card)} />
      </View>
    </Shell>
  );
}

function BudgetCard({ card, a }: { card: Extract<ChatCard, { type: 'budget' }>; a: CardActions }) {
  const { p } = useTheme();
  const category = a.categories.find((c) => c.id === card.categoryId);
  return (
    <Shell testID="khazanchi.card.budget" tone={card.status === 'saved' ? p.pos : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: p.sub }}>Monthly budget</Text>
          <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>{category?.name ?? 'Unknown'}</Text>
        </View>
        <Text style={{ fontSize: 22, fontWeight: '800', color: p.text }}>{formatMoney({ minor: card.limitMinor, currency: card.currency })}</Text>
      </View>
      {card.status === 'pending' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <SmallButton kind="main" label="Save" onPress={() => a.onSave(card)} />
          <SmallButton label="Cancel" onPress={() => a.onCancel(card)} />
        </View>
      ) : (
        <Text style={{ fontSize: 14, fontWeight: card.status === 'saved' ? '700' : '400', color: card.status === 'saved' ? p.pos : p.sub }}>{card.status === 'saved' ? 'Budget saved' : 'Cancelled. Nothing was saved.'}</Text>
      )}
    </Shell>
  );
}

const shortNumber = (n: number): string => (Math.abs(n) >= 100_000 ? `${(n / 1000).toFixed(0)}k` : n.toLocaleString('en-US', { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2 }));

function ChartCard({ card }: { card: Extract<ChatCard, { type: 'chart' }> }) {
  const { p } = useTheme();
  const max = Math.max(...card.points.map((x) => Math.abs(x.value)), 1);
  return (
    <Shell testID="khazanchi.card.chart">
      <Text style={{ fontSize: 15, fontWeight: '700', color: p.text }}>
        {card.title}
        {card.unit ? <Text style={{ fontWeight: '400', color: p.sub }}>{`  ${card.unit}`}</Text> : null}
      </Text>
      <View style={{ gap: 8 }}>
        {card.points.map((pt, i) => (
          <View key={i} style={{ gap: 3 }}>
            <View style={{ flexDirection: 'row' }}>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: p.sub }}>
                {pt.label}
              </Text>
              <Text style={{ fontSize: 13, fontWeight: '700', color: pt.value < 0 ? p.neg : p.text }}>{shortNumber(pt.value)}</Text>
            </View>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: p.track, overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(2, (Math.abs(pt.value) / max) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: pt.value < 0 ? p.neg : p.series[0] }} />
            </View>
          </View>
        ))}
      </View>
    </Shell>
  );
}

export function Cards({ cards, a }: { cards: readonly ChatCard[]; a: CardActions }) {
  return (
    <>
      {cards.map((c) => {
        if (c.type === 'entry') return <EntryCard key={c.id} card={c} a={a} />;
        if (c.type === 'entries') return <EntriesCard key={c.id} card={c} a={a} />;
        if (c.type === 'deposit') return <DepositCard key={c.id} card={c} a={a} />;
        if (c.type === 'import') return <ImportCard key={c.id} card={c} a={a} />;
        if (c.type === 'budget') return <BudgetCard key={c.id} card={c} a={a} />;
        return <ChartCard key={c.id} card={c} />;
      })}
    </>
  );
}

// ---------- bubbles ----------

/** One attached file: a small picture for a photo, an icon and the name for the rest. */
export function FileChip({ file, uri, onRemove }: { file: FileRef; uri?: string | undefined; onRemove?: () => void }) {
  const { p } = useTheme();
  const image = file.kind === 'image' && uri;
  return (
    <View testID="khazanchi.file" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 240, padding: 6, paddingRight: 12, borderRadius: 14, backgroundColor: p.card, borderWidth: 1, borderColor: p.line }}>
      <View style={{ width: 36, height: 36, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: p.fill }}>
        {image ? <Image source={{ uri }} style={{ width: 36, height: 36 }} resizeMode="cover" /> : <Glyph name={file.kind === 'image' ? 'photo' : 'file'} size={18} color={p.sub} />}
      </View>
      <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 14, fontWeight: '600', color: p.text }}>
        {file.name}
      </Text>
      {onRemove ? (
        <Pressable testID="khazanchi.file.remove" accessibilityLabel={`Remove ${file.name}`} hitSlop={12} onPress={onRemove}>
          <Glyph name="close" size={15} color={p.sub} />
        </Pressable>
      ) : null}
    </View>
  );
}

export const UserBubble = memo(function UserBubble({ text, files }: { text: string; files?: readonly FileRef[] | undefined }) {
  const { p } = useTheme();
  if (files?.length) {
    return (
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        {files.map((f) => (
          <FileChip key={f.id} file={f} uri={openFile(f.id)?.uri} />
        ))}
        <UserBubble text={text} />
      </View>
    );
  }
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '86%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderBottomRightRadius: 6, backgroundColor: p.accent }}>
      <Text selectable style={{ fontSize: 16, lineHeight: 22, color: p.onAccent }}>
        {text}
      </Text>
    </View>
  );
});

export const AnswerBubble = memo(function AnswerBubble({ item, a, onSpeak, onRetry, speaking }: { item: ChatItem; a: CardActions; onSpeak: (item: ChatItem) => void; onRetry?: () => void; speaking: boolean }) {
  const { p } = useTheme();
  if (item.failed) {
    return (
      <View testID="khazanchi.failed" style={{ alignSelf: 'stretch', borderRadius: 16, padding: 14, gap: 10, backgroundColor: p.card, borderWidth: 1, borderColor: p.neg }}>
        <Text style={{ fontSize: 15, lineHeight: 21, color: p.text }}>{item.text}</Text>
        {onRetry ? <Pressable hitSlop={8} onPress={onRetry}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: p.link }}>Try again</Text>
        </Pressable> : null}
      </View>
    );
  }
  return (
    <View testID="khazanchi.answer" style={{ alignSelf: 'stretch', gap: 10 }}>
      {item.text ? <Rich text={item.text} color={p.text} /> : null}
      {item.cards?.length ? <Cards cards={item.cards} a={a} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {item.text ? (
          <Pressable hitSlop={10} accessibilityLabel={speaking ? 'Stop reading' : 'Read aloud'} onPress={() => onSpeak(item)}>
            <Glyph name={speaking ? 'stop' : 'speaker'} size={17} color={p.sub} />
          </Pressable>
        ) : null}
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 11, color: p.sub2 }}>
          {[item.model, item.usage ? `${shortCount(item.usage.input)} in, ${shortCount(item.usage.output)} out tokens` : ''].filter(Boolean).join('  ·  ')}
        </Text>
      </View>
    </View>
  );
});

/** The answer that is still arriving. It types itself out and tells its parent when the typing has caught up. */
export function LiveBubble({
  text,
  cards,
  status,
  typing,
  finished,
  a,
  onCaughtUp,
  onGrow,
}: {
  text: string;
  cards: readonly ChatCard[];
  status: string | null;
  typing: boolean;
  finished: boolean;
  a: CardActions;
  onCaughtUp: () => void;
  onGrow: () => void;
}) {
  const { p } = useTheme();
  const t = useTypewriter(text, typing);
  const caughtUp = finished && !t.typing;
  useEffect(() => {
    if (caughtUp) onCaughtUp();
  }, [caughtUp, onCaughtUp]);
  useEffect(() => {
    onGrow();
  }, [t.shown.length, cards.length, status, onGrow]);
  return (
    <View testID="khazanchi.live" style={{ alignSelf: 'stretch', gap: 10 }}>
      {t.shown ? <Rich text={t.shown} color={p.text} caret={!caughtUp} /> : null}
      {cards.length ? <Cards cards={cards} a={a} /> : null}
      {status ? (
        <Text testID="khazanchi.status" style={{ fontSize: 14, color: p.sub }}>
          {status}…
        </Text>
      ) : null}
    </View>
  );
}
