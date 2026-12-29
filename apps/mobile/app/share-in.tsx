import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { File } from 'expo-file-system';
import { FormInput, FormRow } from '../components/form';
import { Text } from '../components/text';
import { Card, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { parseBankStatement, type ParsedStatement } from '../lib/bank-import';
import { INVOICES_KEY, type Invoice } from '../lib/invoice/model';
import { usePersisted } from '../lib/persisted';
import { readReceipt } from '../lib/receipt';
import { CHOICES, KIND_LABEL, accountsFor, fileKindOf, findInvoice, guessChoice, invalidFormat, rememberPdfText, type FileKind, type ShareChoice } from '../lib/share-in';
import { useTheme } from '../lib/theme';
import { readXls } from '../lib/xls';
import { copySharedFile, readImageText, readPdfText, type SharedFile } from '../modules/sms-reader';

interface Read {
  file: SharedFile;
  kind: FileKind;
  /** Text of a PDF or photo. Empty when locked or not read. */
  text: string;
  locked: boolean;
  statement?: ParsedStatement;
  statementError?: string;
}

/** A PDF's text as a bank statement, or why it is not one. */
const statementOf = (text: string): Pick<Read, 'statement' | 'statementError'> => {
  try {
    return { statement: parseBankStatement({ text }) };
  } catch (e) {
    return { statementError: e instanceof Error ? e.message : String(e) };
  }
};

const pdfLocked = (e: unknown) => (e as { code?: string })?.code === 'BAD_PASSWORD' || /password/i.test(String(e));

/** A file shared to Tijori: ask what it is, then send it to the right place. */
export default function ShareIn() {
  const { p } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ file?: string; name?: string; mime?: string; uri?: string; error?: string }>();
  const { accounts, settings } = useAppState();
  const [invoices] = usePersisted<Invoice[]>(settings, INVOICES_KEY, []);
  const [read, setRead] = useState<Read | null>(null);
  const [error, setError] = useState(params.error ?? '');
  const [choice, setChoice] = useState<ShareChoice | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  useEffect(() => {
    if (started.current || params.error) return;
    started.current = true;
    void (async () => {
      try {
        const file: SharedFile = params.file
          ? { uri: params.file, name: params.name ?? 'file', mime: params.mime ?? '', size: 0 }
          : params.uri
            ? await copySharedFile(params.uri)
            : (() => {
                throw new Error('No file came with the share.');
              })();
        const bytes = new Uint8Array(await new File(file.uri).arrayBuffer());
        const kind = fileKindOf(file.name, file.mime, bytes.subarray(0, 8));
        const r: Read = { file, kind, text: '', locked: false };
        if (kind === 'xls' || kind === 'csv') {
          try {
            r.statement = parseBankStatement(kind === 'xls' ? { rows: readXls(bytes) } : { text: new TextDecoder('utf-8').decode(bytes) });
          } catch (e) {
            r.statementError = e instanceof Error ? e.message : String(e);
          }
        } else if (kind === 'pdf') {
          try {
            r.text = await readPdfText(file.uri, '');
            Object.assign(r, statementOf(r.text));
            rememberPdfText(file.uri, r.text);
          } catch (e) {
            if (pdfLocked(e)) r.locked = true;
            else throw e;
          }
        } else if (kind === 'image') {
          r.text = await readImageText(file.uri).catch(() => '');
        }
        setRead(r);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [params.error, params.file, params.mime, params.name, params.uri]);

  const guess = read ? guessChoice(read.kind, read.text) : null;
  const options = useMemo(() => [...CHOICES].sort((a, b) => Number(b.key === guess) - Number(a.key === guess)), [guess]);
  const invalid = read && choice ? invalidFormat(choice, read.kind) : '';

  /** Opens a locked PDF with the password the user typed. */
  const unlock = async () => {
    if (!read) return;
    setBusy(true);
    setError('');
    try {
      const text = await readPdfText(read.file.uri, password.trim());
      rememberPdfText(read.file.uri, text);
      setRead({ ...read, text, locked: false, ...statementOf(text) });
    } catch (e) {
      setError(pdfLocked(e) ? 'Wrong password. Try again.' : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const logSpend = (note?: string) => {
    if (!read) return;
    const g = readReceipt(read.text);
    router.replace({
      pathname: '/add-log',
      params: {
        ...(g.amount ? { amount: g.amount } : {}),
        ...(g.merchant ? { merchant: g.merchant } : {}),
        ...(g.date ? { date: g.date } : {}),
        bill: read.file.uri,
        billName: read.file.name,
        billMime: read.file.mime,
        ...(note ? { note } : {}),
      },
    });
  };

  const needsText = (choice === 'receipt' || choice === 'invoice' || (choice === 'bank' && read?.kind === 'pdf')) && !!read?.locked;
  const matched = choice === 'invoice' && read && !read.locked ? findInvoice(read.text, invoices) : undefined;
  const statementAccounts = read && (choice === 'bank' || choice === 'card') ? accountsFor(choice, accounts, read.statement?.format, read.statement?.currency, read.statement?.account) : [];

  return (
    <SheetScreen testID="share-in.screen" title="What is this?" left={<NavLink label="Cancel" onPress={close} testID="share-in.close" />}>
      {error && !read ? (
        <Card style={{ padding: 16, gap: 6 }}>
          <Text style={{ fontSize: 15, color: p.neg }}>{error}</Text>
        </Card>
      ) : !read ? (
        <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
          <ActivityIndicator color={p.sub} />
          <Text style={{ fontSize: 14, color: p.sub }}>Reading the file…</Text>
        </View>
      ) : (
        <>
          <Card>
            <Row icon="doc" iconTone="gray" title={read.file.name} meta={`${KIND_LABEL[read.kind]}${read.locked ? ', has a password' : ''}`} last />
          </Card>

          <GroupLabel>Pick one</GroupLabel>
          <Card>
            {options.map((o, i) => (
              <Row
                key={o.key}
                testID={`share-in.choice.${o.key}`}
                icon={o.icon}
                iconTone={choice === o.key ? 'green' : 'blue'}
                title={o.label}
                meta={o.key === guess ? `Looks like this. ${o.hint}` : o.hint}
                value={choice === o.key ? '✓' : ''}
                onPress={() => {
                  setChoice(o.key);
                  setError('');
                }}
                last={i === options.length - 1}
              />
            ))}
          </Card>

          <Card>
            <Row
              testID="share-in.khazanchi"
              icon="doc"
              iconTone="gray"
              title="Ask Khazanchi about it"
              meta="Your AI assistant reads it. The file goes to the AI you set up"
              chevron
              onPress={() => router.replace({ pathname: '/khazanchi', params: { file: read.file.uri, name: read.file.name, mime: read.file.mime } })}
              last
            />
          </Card>

          {invalid ? (
            <Card style={{ padding: 16 }}>
              <Text testID="share-in.invalid" style={{ fontSize: 15, lineHeight: 21, color: p.neg }}>
                {invalid}
              </Text>
            </Card>
          ) : null}

          {!invalid && !needsText && (choice === 'bank' || choice === 'card') ? (
            read.statementError ? (
              <Card style={{ padding: 16 }}>
                <Text testID="share-in.invalid" style={{ fontSize: 15, lineHeight: 21, color: p.neg }}>
                  Invalid format. {read.statementError}
                </Text>
              </Card>
            ) : statementAccounts.length ? (
              <>
                <GroupLabel>{choice === 'card' ? 'Which card?' : 'Which account?'}</GroupLabel>
                <Card>
                  {statementAccounts.map(({ account, likely }, i) => (
                    <Row
                      key={account.id}
                      testID={`share-in.account.${account.id}`}
                      icon={choice === 'card' ? 'card' : 'bank'}
                      iconTone={likely ? 'green' : 'gray'}
                      title={`${account.institution}${account.last4 ? ` ••${account.last4}` : ''}`}
                      meta={likely ? `Matches this file. ${account.currency}` : account.currency}
                      chevron
                      onPress={() => router.replace({ pathname: '/bank-import', params: { id: account.id, file: read.file.uri } })}
                      last={i === statementAccounts.length - 1}
                    />
                  ))}
                </Card>
              </>
            ) : (
              <Card style={{ padding: 16 }}>
                <Text style={{ fontSize: 15, lineHeight: 21, color: p.sub }}>
                  No {choice === 'card' ? 'card' : 'bank account'}
                  {read.statement?.currency ? ` in ${read.statement.currency}` : ''} yet. Add it in Banks first, then share the file again.
                </Text>
              </Card>
            )
          ) : null}

          {!invalid && needsText ? (
            <>
              <Card>
                <FormRow label="PDF password" last>
                  <FormInput testID="share-in.password" value={password} onChange={setPassword} placeholder="The password for this PDF" raw secure />
                </FormRow>
              </Card>
              {error ? <Text style={{ fontSize: 13, color: p.neg, marginHorizontal: 16 }}>{error}</Text> : null}
              <PrimaryButton testID="share-in.unlock" label={busy ? 'Opening…' : 'Open the PDF'} disabled={busy || !password.trim()} onPress={() => void unlock()} />
            </>
          ) : null}

          {!invalid && !needsText && choice === 'receipt' ? <PrimaryButton testID="share-in.receipt" label="Log this spend" onPress={() => logSpend()} /> : null}

          {!invalid && !needsText && choice === 'invoice' ? (
            matched ? (
              <>
                <Card style={{ padding: 16, gap: 4 }}>
                  <Text style={{ fontSize: 15, color: p.text }}>
                    This is your invoice {matched.number}
                    {matched.to.name ? ` to ${matched.to.name}` : ''}.
                  </Text>
                  <Text style={{ fontSize: 13, color: p.sub }}>{matched.status === 'paid' ? 'It is already marked paid.' : 'Open it to mark it paid.'}</Text>
                </Card>
                <PrimaryButton testID="share-in.invoice.open" label="Open the invoice" onPress={() => router.replace({ pathname: '/invoice', params: { id: matched.id } })} />
                <PrimaryButton testID="share-in.invoice.spend" tone="plain" label="No, it is a bill I paid" onPress={() => logSpend()} />
              </>
            ) : (
              <PrimaryButton testID="share-in.invoice.spend" label="Log it as a bill I paid" onPress={() => logSpend('From the invoice. Check the amount before you save.')} />
            )
          ) : null}

          {!invalid && choice === 'cas' ? <PrimaryButton testID="share-in.cas" label="Import the CAS" onPress={() => router.replace({ pathname: '/cas-import', params: { uri: read.file.uri } })} /> : null}

          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, marginHorizontal: 16 }}>Tijori reads the file on your phone. It is uploaded only if you ask Khazanchi.</Text>
        </>
      )}
    </SheetScreen>
  );
}
