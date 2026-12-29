/** Opens the small zip container behind .xlsx files. Written out here so no extra package is needed. */

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface Codes {
  count: number[];
  symbol: number[];
}

function codes(lengths: readonly number[]): Codes {
  const count = new Array<number>(16).fill(0);
  for (const l of lengths) count[l]!++;
  count[0] = 0;
  const at = [0, 0];
  for (let i = 1; i < 15; i++) at[i + 1] = at[i]! + count[i]!;
  const symbol: number[] = [];
  lengths.forEach((l, s) => {
    if (l) symbol[at[l]!++] = s;
  });
  return { count, symbol };
}

const FIXED_LEN = codes([...new Array<number>(144).fill(8), ...new Array<number>(112).fill(9), ...new Array<number>(24).fill(7), ...new Array<number>(8).fill(8)]);
const FIXED_DIST = codes(new Array<number>(30).fill(5));

/** Unpacks raw deflate data. `size` is how long the result must be. */
export function inflate(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let pos = 0;
  let at = 0;
  let hold = 0;
  let have = 0;
  const bits = (n: number): number => {
    while (have < n) {
      if (at >= src.length) throw new Error('This file is cut short');
      hold |= src[at++]! << have;
      have += 8;
    }
    const v = hold & ((1 << n) - 1);
    hold >>>= n;
    have -= n;
    return v;
  };
  const read = (h: Codes): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const n = h.count[len]!;
      if (code - n < first) return h.symbol[index + (code - first)]!;
      index += n;
      first = (first + n) << 1;
      code <<= 1;
    }
    throw new Error('This file is damaged');
  };
  const put = (b: number) => {
    if (pos >= size) throw new Error('This file is damaged');
    out[pos++] = b;
  };
  for (let last = 0; !last;) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      hold = 0;
      have = 0;
      const len = src[at]! | (src[at + 1]! << 8);
      at += 4;
      if (at + len > src.length) throw new Error('This file is cut short');
      for (let i = 0; i < len; i++) put(src[at++]!);
      continue;
    }
    if (type === 3) throw new Error('This file is damaged');
    let lens = FIXED_LEN;
    let dists = FIXED_DIST;
    if (type === 2) {
      const nLen = bits(5) + 257;
      const nDist = bits(5) + 1;
      const nCode = bits(4) + 4;
      const small = new Array<number>(19).fill(0);
      for (let i = 0; i < nCode; i++) small[CODE_ORDER[i]!] = bits(3);
      const h = codes(small);
      const all: number[] = [];
      while (all.length < nLen + nDist) {
        const s = read(h);
        if (s < 16) all.push(s);
        else {
          const v = s === 16 ? all[all.length - 1]! : 0;
          for (let n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); n > 0; n--) all.push(v);
        }
      }
      lens = codes(all.slice(0, nLen));
      dists = codes(all.slice(nLen, nLen + nDist));
    }
    for (;;) {
      const s = read(lens);
      if (s < 256) put(s);
      else if (s === 256) break;
      else {
        const len = LEN_BASE[s - 257]! + bits(LEN_EXTRA[s - 257]!);
        const d = read(dists);
        const from = pos - (DIST_BASE[d]! + bits(DIST_EXTRA[d]!));
        if (from < 0) throw new Error('This file is damaged');
        for (let i = 0; i < len; i++) put(out[from + i]!);
      }
    }
  }
  return out.subarray(0, pos);
}

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0;
/** The most one packed file may grow to. A tiny file that claims more is not a statement. */
const MAX_FILE = 40_000_000;

/** A reader for the files in a zip, by name. */
export function openZip(zip: Uint8Array): { names: string[]; read: (name: string) => Uint8Array | null } {
  let end = zip.length - 22;
  while (end >= 0 && u32(zip, end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This is not an Excel .xlsx file');
  const found = new Map<string, { method: number; packed: number; size: number; at: number }>();
  let o = u32(zip, end + 16);
  for (let n = u16(zip, end + 10); n > 0 && o + 46 <= zip.length && u32(zip, o) === 0x02014b50; n--) {
    const nameLen = u16(zip, o + 28);
    const name = String.fromCharCode(...zip.subarray(o + 46, o + 46 + nameLen));
    found.set(name, { method: u16(zip, o + 10), packed: u32(zip, o + 20), size: u32(zip, o + 24), at: u32(zip, o + 42) });
    o += 46 + nameLen + u16(zip, o + 30) + u16(zip, o + 32);
  }
  return {
    names: [...found.keys()],
    read: (name) => {
      const f = found.get(name);
      if (!f) return null;
      if (f.size > MAX_FILE) throw new Error('This file is too big to read');
      const start = f.at + 30 + u16(zip, f.at + 26) + u16(zip, f.at + 28);
      const data = zip.subarray(start, start + f.packed);
      return f.method === 0 ? data : inflate(data, f.size);
    },
  };
}
