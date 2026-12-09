/** A small reader for old Excel files (.xls, BIFF8). It reads the first sheet's text and numbers, which is what a bank statement holds. */

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;
const f64 = (b: Uint8Array, o: number) => new DataView(b.buffer, b.byteOffset + o, 8).getFloat64(0, true);

const ENDMARK = 0xfffffffe;

/** The bytes of a named stream inside the file's compound container. */
function stream(file: Uint8Array, wanted: string[]): Uint8Array {
  if (file.length < 512 || u32(file, 0) !== 0xe011cfd0) throw new Error('This is not an Excel .xls file');
  const sector = 1 << u16(file, 30);
  const mini = 1 << u16(file, 32);
  const cutoff = u32(file, 56);
  const at = (s: number) => 512 + s * sector;
  // The sector chain table.
  const difat: number[] = [];
  for (let i = 0; i < 109; i++) difat.push(u32(file, 76 + i * 4));
  let next = u32(file, 68);
  for (let n = u32(file, 72); n > 0 && next < ENDMARK; n--) {
    for (let i = 0; i < sector / 4 - 1; i++) difat.push(u32(file, at(next) + i * 4));
    next = u32(file, at(next) + sector - 4);
  }
  const fat: number[] = [];
  for (const s of difat) {
    if (s >= ENDMARK) continue;
    for (let i = 0; i < sector / 4; i++) fat.push(u32(file, at(s) + i * 4));
  }
  const chain = (start: number, table: number[]) => {
    const out: number[] = [];
    for (let s = start; s < ENDMARK && out.length < table.length + 1; s = table[s]!) out.push(s);
    return out;
  };
  const read = (start: number, size: number): Uint8Array => {
    const out = new Uint8Array(chain(start, fat).length * sector);
    chain(start, fat).forEach((s, i) => out.set(file.subarray(at(s), at(s) + sector), i * sector));
    return out.subarray(0, size);
  };
  const dir = read(u32(file, 48), Number.MAX_SAFE_INTEGER);
  type Entry = { name: string; start: number; size: number };
  const entries: Entry[] = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const len = u16(dir, o + 64);
    let name = '';
    for (let i = 0; i + 2 <= len - 2; i += 2) name += String.fromCharCode(u16(dir, o + i));
    entries.push({ name, start: u32(dir, o + 116), size: u32(dir, o + 120) });
  }
  const root = entries[0];
  const hit = entries.find((e) => wanted.includes(e.name));
  if (!root || !hit) throw new Error('No sheet found in this file');
  if (hit.size >= cutoff) return read(hit.start, hit.size);
  // Short streams live in the mini stream.
  const miniFat: number[] = [];
  const mf = chain(u32(file, 60), fat);
  for (const s of mf) for (let i = 0; i < sector / 4; i++) miniFat.push(u32(file, at(s) + i * 4));
  const store = read(root.start, root.size);
  const out = new Uint8Array(chain(hit.start, miniFat).length * mini);
  chain(hit.start, miniFat).forEach((s, i) => out.set(store.subarray(s * mini, s * mini + mini), i * mini));
  return out.subarray(0, hit.size);
}

/** Text of the shared strings table, which can run over several CONTINUE records. */
function sharedStrings(chunks: Uint8Array[]): string[] {
  let ci = 0;
  let p = 0;
  const left = () => chunks[ci]!.length - p;
  const byte = () => {
    while (left() <= 0 && ci < chunks.length - 1) {
      ci++;
      p = 0;
    }
    return chunks[ci]![p++]!;
  };
  const word = () => byte() | (byte() << 8);
  const dword = () => word() | (word() << 16);
  dword(); // total
  const count = dword();
  const out: string[] = [];
  for (let n = 0; n < count && (left() > 0 || ci < chunks.length - 1); n++) {
    let chars = word();
    const flags = byte();
    let wide = (flags & 1) === 1;
    const runs = flags & 8 ? word() : 0;
    const ext = flags & 4 ? dword() : 0;
    let text = '';
    while (chars > 0) {
      if (left() <= 0 && ci < chunks.length - 1) {
        ci++;
        p = 0;
        wide = (chunks[ci]![p++]! & 1) === 1; // a string that runs over starts with its own flag
      }
      text += String.fromCharCode(wide ? word() : byte());
      chars--;
    }
    for (let i = 0; i < runs * 4 + ext; i++) byte();
    out.push(text);
  }
  return out;
}

function rk(v: number): number {
  let n: number;
  if (v & 2) n = v >> 2;
  else {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setUint32(4, v & 0xfffffffc, true);
    n = new DataView(b.buffer).getFloat64(0, true);
  }
  return v & 1 ? n / 100 : n;
}

/** The first sheet as rows of text and numbers. Empty cells are null. */
export function readXls(file: Uint8Array): (string | number | null)[][] {
  const data = stream(file, ['Workbook', 'Book']);
  const sst: Uint8Array[] = [];
  let strings: string[] = [];
  const cells = new Map<number, Map<number, string | number>>();
  let sheets = 0;
  let inSheet = false;
  let sstOpen = false;
  const flush = () => {
    if (sst.length) strings = sharedStrings(sst);
    sst.length = 0;
    sstOpen = false;
  };
  const put = (r: number, c: number, v: string | number) => {
    if (sheets !== 1) return;
    if (!cells.has(r)) cells.set(r, new Map());
    cells.get(r)!.set(c, v);
  };
  const labelRefs: [number, number, number][] = [];
  for (let o = 0; o + 4 <= data.length;) {
    const type = u16(data, o);
    const len = u16(data, o + 2);
    const body = data.subarray(o + 4, o + 4 + len);
    o += 4 + len;
    if (type === 0x00fc) {
      sst.length = 0;
      sst.push(body);
      sstOpen = true;
      continue;
    }
    if (type === 0x003c && sstOpen) {
      sst.push(body);
      continue;
    }
    if (sstOpen) flush();
    if (type === 0x0809) {
      inSheet = u16(body, 2) === 0x0010;
      if (inSheet) sheets++;
    } else if (type === 0x000a) inSheet = false;
    else if (!inSheet) continue;
    else if (type === 0x00fd) labelRefs.push([u16(body, 0), u16(body, 2), u32(body, 6)]);
    else if (type === 0x0203) put(u16(body, 0), u16(body, 2), f64(body, 6));
    else if (type === 0x027e) put(u16(body, 0), u16(body, 2), rk(u32(body, 6)));
    else if (type === 0x00bd) {
      const row = u16(body, 0);
      const first = u16(body, 2);
      const last = u16(body, len - 2);
      for (let c = first; c <= last; c++) put(row, c, rk(u32(body, 4 + (c - first) * 6 + 2)));
    } else if (type === 0x0204) {
      const n = u16(body, 6);
      const wide = (body[8]! & 1) === 1;
      let s = '';
      for (let i = 0; i < n; i++) s += String.fromCharCode(wide ? u16(body, 9 + i * 2) : body[9 + i]!);
      put(u16(body, 0), u16(body, 2), s);
    }
  }
  flush();
  for (const [r, c, i] of labelRefs) put(r, c, strings[i] ?? '');
  const rows: (string | number | null)[][] = [];
  const maxRow = Math.max(-1, ...cells.keys());
  for (let r = 0; r <= maxRow; r++) {
    const row = cells.get(r);
    const width = row ? Math.max(...row.keys()) + 1 : 0;
    rows.push(Array.from({ length: width }, (_, c) => row?.get(c) ?? null));
  }
  return rows;
}
