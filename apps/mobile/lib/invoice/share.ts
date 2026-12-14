import { Linking, Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { withoutLock } from '../lock-hold';
import { niceName } from '../report-files';
import { layoutInvoice } from './layout';
import { shareMessage, type Invoice } from './model';
import { writePdf } from './pdf';

export const pdfName = (inv: Invoice): string => niceName(`Invoice ${inv.number}${inv.to.name ? ` ${inv.to.name}` : ''}`, 'pdf');
export const pdfBytes = (inv: Invoice): Uint8Array => writePdf(layoutInvoice(inv), { title: `Invoice ${inv.number}`, author: inv.from.name });

const webFile = (inv: Invoice): File | globalThis.File => new globalThis.File([pdfBytes(inv) as BlobPart], pdfName(inv), { type: 'application/pdf' });

/**
 * Hands the invoice's PDF to another app. On a phone that is the share sheet: pick WhatsApp, Gmail or anything else,
 * and the PDF goes as an attachment. A browser that can share files does the same. Otherwise the PDF is downloaded.
 */
export async function sharePdf(inv: Invoice): Promise<'shared' | 'downloaded'> {
  if (Platform.OS === 'web') {
    const file = webFile(inv) as globalThis.File;
    const nav = navigator as Navigator & { canShare?: (d: { files: globalThis.File[] }) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: `Invoice ${inv.number}`, text: shareMessage(inv) });
        return 'shared';
      } catch (e) {
        // closing the share box is not a failure
        if ((e as { name?: string }).name === 'AbortError') return 'shared';
      }
    }
    downloadPdf(inv);
    return 'downloaded';
  }
  const out = new File(Paths.cache, pdfName(inv));
  if (out.exists) out.delete();
  out.create();
  await out.write(pdfBytes(inv));
  await withoutLock(() => Sharing.shareAsync(out.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: pdfName(inv) }));
  return 'shared';
}

/** Web: saves the PDF to the downloads folder. */
export function downloadPdf(inv: Invoice): void {
  if (Platform.OS !== 'web') return;
  const url = URL.createObjectURL(webFile(inv) as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = pdfName(inv);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Web: opens the PDF in the browser's own PDF viewer, in a new tab. */
export function openPdf(inv: Invoice): void {
  if (Platform.OS !== 'web') return;
  const url = URL.createObjectURL(webFile(inv) as Blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
}

const digits = (phone: string): string => phone.replace(/\D/g, '');

/** A WhatsApp chat with the client, the message already typed. A link cannot carry a file: the PDF goes through Share PDF. */
export const whatsappUrl = (inv: Invoice): string => `https://wa.me/${digits(inv.to.phone)}?text=${encodeURIComponent(shareMessage(inv))}`;

/** An email to the client with subject and message filled in. Attach the PDF from Share PDF, or add it in the mail app. */
export const mailUrl = (inv: Invoice): string => `mailto:${encodeURIComponent(inv.to.email.trim())}?subject=${encodeURIComponent(`Invoice ${inv.number} from ${inv.from.name}`.trim())}&body=${encodeURIComponent(shareMessage(inv))}`;

export async function openLink(url: string): Promise<void> {
  if (Platform.OS === 'web') return void window.open(url, '_blank', 'noopener');
  await withoutLock(() => Linking.openURL(url));
}
