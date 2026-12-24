import { pdfLines } from './pdf-lines';

interface PdfJs {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(o: { data: Uint8Array; password?: string }): {
    promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: { str?: string; transform?: number[]; width?: number; height?: number }[] }> }> }>;
    destroy(): Promise<void>;
  };
}

let lib: Promise<PdfJs> | null = null;
/** pdf.js, from this site's own address. Loaded the first time someone picks a PDF. The bundler must not see this import. */
function pdfjs(): Promise<PdfJs> {
  lib ??= (new Function('u', 'return import(u)') as (u: string) => Promise<PdfJs>)(`${window.location.origin}/pdfjs/pdf.min.mjs`)
    .then((m) => {
      m.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
      return m;
    })
    .catch((e: unknown) => {
      lib = null;
      throw e;
    });
  return lib;
}

/** All text in a PDF, read inside the browser. Nothing is uploaded. Rejects with the code BAD_PASSWORD like the phone does. */
export async function readPdfInBrowser(uri: string, password: string): Promise<string> {
  const data = new Uint8Array(await (await fetch(uri)).arrayBuffer());
  const job = (await pdfjs()).getDocument({ data, ...(password ? { password } : {}) });
  try {
    const doc = await job.promise;
    const out: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      out.push(...pdfLines(items.flatMap((i) => (i.str && i.transform ? [{ text: i.str, x: i.transform[4]!, y: i.transform[5]!, width: i.width ?? 0, size: i.height || 8 }] : []))));
    }
    return out.join('\n');
  } catch (e) {
    if ((e as { name?: string }).name === 'PasswordException') throw Object.assign(new Error('This PDF needs its password'), { code: 'BAD_PASSWORD' });
    throw e;
  } finally {
    void job.destroy();
  }
}
