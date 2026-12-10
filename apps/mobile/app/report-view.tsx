import { createElement, useEffect, useState } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { WebView } from 'react-native-webview';
import { Card, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { fyFilters } from '../lib/report';
import { useMakeReport } from '../lib/use-make-report';
import { todayIso } from '../lib/plans';
import { fyOf } from '../lib/tax';
import { MIME, niceName, readFile, shareText, sharePdf } from '../lib/report-files';
import { useTheme } from '../lib/theme';

/** A report as made: a preview, and the ways to send it. */
export default function ReportView() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { saved, make, remove } = useMakeReport();
  const rec = saved.find((s) => s.id === id);
  const [html, setHtml] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { height } = useWindowDimensions();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/report'));

  useEffect(() => {
    if (rec) void readFile(rec.id, 'html').then((h) => setHtml(h ?? ''));
  }, [rec?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rec) {
    return (
      <SheetScreen testID="reportview.screen" title="Report" left={<NavLink label="Close" onPress={close} />}>
        <Text style={{ color: p.sub, fontSize: 15 }}>This report is not on the phone any more.</Text>
      </SheetScreen>
    );
  }
  const base = `Tijori ${rec.label}`;
  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    try {
      await fn();
    } catch {
      setMsg(`Could not ${what}. Try again.`);
    }
    setBusy(false);
  };
  const file = async (ext: 'html' | 'txt' | 'csv') => {
    const t = await readFile(rec.id, ext);
    if (t === null) throw new Error('missing');
    return t;
  };

  return (
    <SheetScreen testID="reportview.screen" title="Report" left={<NavLink label="Close" onPress={close} />}>
      <Text style={{ fontSize: 15, color: p.sub }}>
        {rec.label}. Made {rec.createdAt.slice(0, 10)}.
      </Text>
      <Card>
        <View style={{ height: Math.max(420, Math.round(height * 0.58)), overflow: 'hidden', borderRadius: 14 }}>
          {html === null ? null : html === '' ? (
            <Text style={{ padding: 16, color: p.sub }}>The report file is gone from this phone. Make it again from Report.</Text>
          ) : Platform.OS === 'web' ? (
            createElement('iframe', { srcDoc: html, style: { width: '100%', height: '100%', border: 0 }, title: 'Report preview' })
          ) : (
            <WebView originWhitelist={['*']} source={{ html }} style={{ flex: 1 }} />
          )}
        </View>
      </Card>

      <GroupLabel>Send</GroupLabel>
      <PrimaryButton testID="reportview.pdf" label={busy ? 'Working…' : 'Share as PDF'} disabled={busy || !html} onPress={() => run('make the PDF', async () => sharePdf(niceName(base, 'pdf'), await file('html')))} />
      <Card>
        <Row
          testID="reportview.html"
          icon="link"
          iconTone="blue"
          title="Web page"
          meta="Opens in any browser"
          chevron
          onPress={() => (busy || !html ? undefined : run('share the page', async () => shareText(niceName(base, 'html'), await file('html'), MIME.html)))}
        />
        <Row
          testID="reportview.claude"
          icon="copy"
          iconTone="purple"
          title="Copy text for Claude"
          meta="Paste it and ask for advice"
          onPress={() =>
            busy || !html
              ? undefined
              : run('copy the text', async () => {
                  await Clipboard.setStringAsync(await file('txt'));
                  setMsg('Copied. Paste it into Claude.');
                })
          }
        />
        <Row
          testID="reportview.txt"
          icon="doc"
          iconTone="gray"
          title="Text file"
          meta="Plain text with tables"
          chevron
          onPress={() => (busy || !html ? undefined : run('share the text', async () => shareText(niceName(base, 'md'), await file('txt'), MIME.txt)))}
        />
        <Row
          testID="reportview.csv"
          icon="tax"
          iconTone="orange"
          title="CSV for your CA"
          meta="Opens in Excel or Sheets"
          chevron
          last
          onPress={() => (busy || !html ? undefined : run('share the CSV', async () => shareText(niceName(base, 'csv'), await file('csv'), MIME.csv)))}
        />
      </Card>
      {msg ? (
        <Text testID="reportview.msg" style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>
          {msg}
        </Text>
      ) : null}
      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Keep this file private. It holds your balances and holdings.</Text>
      {rec.kind === 'fy' && rec.fy && rec.fy === fyOf(todayIso()) ? (
        <>
          <PrimaryButton testID="reportview.update" tone="plain" label="Update with today's numbers" onPress={() => router.replace(`/report-view?id=${make(fyFilters(rec.fy!, todayIso(), rec.filters.from), rec.fy)}`)} />
          <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>This year is still running. Updating replaces the kept report with a fresh one.</Text>
        </>
      ) : null}

      {confirmDelete ? (
        <View style={{ gap: 8, marginTop: 12 }}>
          <PrimaryButton
            testID="reportview.delete.confirm"
            label="Delete this report"
            onPress={() => {
              remove(rec.id);
              close();
            }}
          />
          <PrimaryButton tone="plain" label="Keep it" onPress={() => setConfirmDelete(false)} />
        </View>
      ) : (
        <PrimaryButton testID="reportview.delete" tone="plain" label="Delete report" onPress={() => setConfirmDelete(true)} />
      )}
    </SheetScreen>
  );
}
