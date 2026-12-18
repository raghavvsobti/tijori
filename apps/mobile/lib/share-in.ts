import type { Account } from '@tijori/core';
import type { BankFormat } from './bank-import';

/** What the shared file is, by its bytes, name and type. */
export type FileKind = 'pdf' | 'xls' | 'xlsx' | 'csv' | 'image' | 'other';

/** What the user says the file is. */
export type ShareChoice = 'bank' | 'card' | 'receipt' | 'invoice' | 'cas';

export const CHOICES: { key: ShareChoice; label: string; hint: string; icon: 'bank' | 'card' | 'bills' | 'doc' | 'wealth' }[] = [
  { key: 'bank', label: 'Bank statement', hint: 'Add new lines to an account and match the balance', icon: 'bank' },
  { key: 'card', label: 'Card statement', hint: 'Add new lines to a credit card', icon: 'card' },
  { key: 'receipt', label: 'Bill or receipt', hint: 'Log the spend, with the file attached', icon: 'bills' },
  { key: 'invoice', label: 'Invoice', hint: 'Mark your invoice paid, or log a bill you paid', icon: 'doc' },
  { key: 'cas', label: 'Mutual fund statement (CAS)', hint: 'Update your funds and demat holdings', icon: 'wealth' },
];

export const KIND_LABEL: Record<FileKind, string> = { pdf: 'PDF', xls: 'Excel (.xls)', xlsx: 'Excel (.xlsx)', csv: 'CSV', image: 'Photo', other: 'File' };

/** File kind from the first bytes, then the name, then the type the sending app gave. */
export function fileKindOf(name: string, mime: string, head?: Uint8Array): FileKind {
  if (head && head.length >= 4) {
    if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return 'pdf'; // %PDF
    if (head[0] === 0xd0 && head[1] === 0xcf) return 'xls'; // old Office file
    if (head[0] === 0x50 && head[1] === 0x4b) return /\.(xlsx|xlsm)$/i.test(name) || /spreadsheetml/.test(mime) ? 'xlsx' : 'other'; // zip
    if (head[0] === 0xff && head[1] === 0xd8) return 'image'; // JPEG
    if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'image'; // PNG
  }
  const n = name.toLowerCase();
  if (n.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (n.endsWith('.xlsx') || /spreadsheetml/.test(mime)) return 'xlsx';
  if (n.endsWith('.xls') || mime === 'application/vnd.ms-excel') return 'xls';
  if (n.endsWith('.csv') || /csv|comma-separated/.test(mime)) return 'csv';
  if (/\.(jpe?g|png|webp|heic)$/.test(n) || mime.startsWith('image/')) return 'image';
  return 'other';
}

/** Which file kinds each choice can read today. */
const READS: Record<ShareChoice, FileKind[]> = {
  bank: ['xls', 'csv', 'pdf'],
  card: ['xls', 'csv'],
  receipt: ['image', 'pdf'],
  invoice: ['image', 'pdf'],
  cas: ['pdf'],
};

export const canRead = (choice: ShareChoice, kind: FileKind): boolean => READS[choice].includes(kind);

/** The message when Tijori cannot read this file for this choice. Empty when it can. */
export function invalidFormat(choice: ShareChoice, kind: FileKind): string {
  if (canRead(choice, kind)) return '';
  const got = KIND_LABEL[kind];
  switch (choice) {
    case 'bank':
    case 'card':
      return kind === 'xlsx'
        ? 'Invalid format. Tijori reads statements as .xls or .csv files, not .xlsx. Download the .xls or .csv statement from your bank and share it again.'
        : `Invalid format. Tijori cannot read a ${got} ${choice} statement yet. ${choice === 'bank' ? 'Axis works as a PDF. For other banks, ' : ''}Download the .xls or .csv statement and share it again.`;
    case 'receipt':
    case 'invoice':
      return `Invalid format. Share a photo or a PDF of the ${choice === 'receipt' ? 'bill' : 'invoice'}, not a ${got} file.`;
    case 'cas':
      return 'Invalid format. A CAS is a PDF from CAMS, KFintech, MF Central, NSDL or CDSL.';
  }
}

/** A first guess from the file kind and, for a PDF or photo, its text. The user still picks. */
export function guessChoice(kind: FileKind, text = ''): ShareChoice | null {
  if (kind === 'xls' || kind === 'csv' || kind === 'xlsx') return 'bank';
  if (kind === 'image') return /\binvoice\b/i.test(text) ? 'invoice' : 'receipt';
  if (kind !== 'pdf') return null;
  if (/consolidated\s+account\s+statement|\bCAMS\b|KFin|MF\s*Central|NSDL|CDSL/i.test(text)) return 'cas';
  if (/credit\s+card\s+statement|minimum\s+(amount\s+)?due|total\s+amount\s+due/i.test(text)) return 'card';
  if (/statement\s+of\s+account|account\s+statement|opening\s+balance|closing\s+balance/i.test(text)) return 'bank';
  if (/\b(tax\s+)?invoice\b/i.test(text)) return 'invoice';
  if (text.trim()) return 'receipt';
  return null;
}

const BANK_NAME: Record<BankFormat, RegExp> = { liv: /\bliv\b/i, axis: /axis/i, hdfc: /hdfc/i };

/** Accounts that could take this statement, the likely one first. */
export function accountsFor(choice: 'bank' | 'card', accounts: readonly Account[], format?: BankFormat, currency?: string, last4?: string): { account: Account; likely: boolean }[] {
  const fits = accounts.filter((a) => a.kind === choice && (!currency || a.currency === currency));
  return fits.map((account) => ({ account, likely: last4 && account.last4 ? account.last4 === last4 : !!format && BANK_NAME[format].test(account.institution) })).sort((a, b) => Number(b.likely) - Number(a.likely));
}

/** One of the user's own invoices whose number is in the text, so it can be marked paid. */
export function findInvoice<T extends { id: string; number: string }>(text: string, invoices: readonly T[]): T | undefined {
  const flat = text.replace(/\s+/g, ' ').toUpperCase();
  return invoices.find((i) => i.number.trim().length >= 3 && flat.includes(i.number.trim().toUpperCase()));
}

/** Text of a shared PDF the user already unlocked, so the import screen does not ask for the password again. Kept in memory only. */
const pdfTexts = new Map<string, string>();
export const rememberPdfText = (uri: string, text: string): void => void pdfTexts.set(uri, text);
export const recallPdfText = (uri: string): string | undefined => pdfTexts.get(uri);
