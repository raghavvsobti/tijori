/**
 * A small Excel (.xlsx) writer with no packages. It covers what Tijori needs: text, numbers,
 * formulas with their values filled in, a few cell styles, column widths, frozen rows and filters.
 * The file is a zip with no compression, which every spreadsheet app opens.
 */

export interface Look {
  bold?: boolean;
  size?: number;
  /** Text colour, as RRGGBB. */
  color?: string;
  /** Background colour, as RRGGBB. */
  fill?: string;
  /** Excel number format, for example `0.0%`. */
  format?: string;
  border?: boolean;
  wrap?: boolean;
}

export interface Cell {
  /** The value. For a formula, the value it works out to, so phone viewers that do not recalculate still show it. */
  v?: string | number;
  /** A formula without the leading `=`. */
  f?: string;
  look?: Look;
}

export interface Sheet {
  name: string;
  rows: (Cell | null)[][];
  /** Column widths in characters, from column A. */
  widths?: number[];
  /** Rows to keep on screen while scrolling, counted from the top. */
  freezeRows?: number;
  /** Range with a filter on its first row, for example `A4:K31`. */
  filter?: string;
}

/** Column letters for a 0-based index: 0 is A, 26 is AA. */
export function col(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const esc = (s: string): string =>
  s
    // Characters XML 1.0 does not allow at all.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Sheet names: no \ / ? * [ ] :, at most 31 characters. */
export const sheetName = (s: string): string => s.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet';

/** Builds styles.xml and gives each distinct look an index. */
class Styles {
  private fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'];
  private fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private formats: string[] = [];
  private xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  private seen = new Map<string, number>();

  private add(list: string[], item: string, base = 0): number {
    const at = list.indexOf(item);
    if (at >= 0) return at + base;
    list.push(item);
    return list.length - 1 + base;
  }

  index(look?: Look): number {
    if (!look) return 0;
    const key = JSON.stringify(look);
    const known = this.seen.get(key);
    if (known !== undefined) return known;
    const font = this.add(this.fonts, `<font>${look.bold ? '<b/>' : ''}<sz val="${look.size ?? 11}"/>${look.color ? `<color rgb="FF${look.color}"/>` : ''}<name val="Calibri"/></font>`);
    const fill = look.fill ? this.add(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${look.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const fmt = look.format ? this.add(this.formats, look.format, 164) : 0;
    const xf =
      `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${look.border ? 1 : 0}" xfId="0"` +
      `${fmt ? ' applyNumberFormat="1"' : ''} applyFont="1"${fill ? ' applyFill="1"' : ''}${look.border ? ' applyBorder="1"' : ''}` +
      (look.wrap ? ' applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' : '/>');
    this.xfs.push(xf);
    this.seen.set(key, this.xfs.length - 1);
    return this.xfs.length - 1;
  }

  xml(): string {
    const thin = '<left style="thin"><color rgb="FFD9D9D9"/></left><right style="thin"><color rgb="FFD9D9D9"/></right><top style="thin"><color rgb="FFD9D9D9"/></top><bottom style="thin"><color rgb="FFD9D9D9"/></bottom><diagonal/>';
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      (this.formats.length ? `<numFmts count="${this.formats.length}">${this.formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts>` : '') +
      `<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts>` +
      `<fills count="${this.fills.length}">${this.fills.join('')}</fills>` +
      `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${thin}</border></borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
    );
  }
}

function cellXml(ref: string, c: Cell, s: number): string {
  const st = s ? ` s="${s}"` : '';
  if (c.f !== undefined) {
    if (typeof c.v === 'string') return `<c r="${ref}"${st} t="str"><f>${esc(c.f)}</f><v>${esc(c.v)}</v></c>`;
    return `<c r="${ref}"${st}><f>${esc(c.f)}</f>${typeof c.v === 'number' && Number.isFinite(c.v) ? `<v>${c.v}</v>` : ''}</c>`;
  }
  if (typeof c.v === 'number') return Number.isFinite(c.v) ? `<c r="${ref}"${st}><v>${c.v}</v></c>` : `<c r="${ref}"${st}/>`;
  if (typeof c.v === 'string' && c.v !== '') return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
  return `<c r="${ref}"${st}/>`;
}

function sheetXml(sh: Sheet, styles: Styles): string {
  const rows = sh.rows
    .map((row, r) => {
      const cells = row.map((c, i) => (c ? cellXml(`${col(i)}${r + 1}`, c, styles.index(c.look)) : '')).join('');
      return cells ? `<row r="${r + 1}">${cells}</row>` : '';
    })
    .join('');
  const freeze = sh.freezeRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sh.freezeRows}" topLeftCell="A${sh.freezeRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews>`
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const cols = sh.widths?.length ? `<cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `${freeze}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rows}</sheetData>${sh.filter ? `<autoFilter ref="${sh.filter}"/>` : ''}</worksheet>`
  );
}

/** UTF-8 bytes, written out by hand so it works the same on every JavaScript engine. */
export function utf8(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip with stored (not compressed) files. */
export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const head = (size: number) => {
    const b = new Uint8Array(size);
    return { b, v: new DataView(b.buffer) };
  };
  for (const f of files) {
    const name = utf8(f.name);
    const crc = crc32(f.data);
    const { b: local, v: l } = head(30 + name.length);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x0800, true); // names are UTF-8
    l.setUint16(8, 0, true); // stored
    l.setUint16(10, 0, true);
    l.setUint16(12, 0x21, true); // 1 Jan 1980
    l.setUint32(14, crc, true);
    l.setUint32(18, f.data.length, true);
    l.setUint32(22, f.data.length, true);
    l.setUint16(26, name.length, true);
    local.set(name, 30);
    const { b: cen, v: c } = head(46 + name.length);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.data.length, true);
    c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    cen.set(name, 46);
    parts.push(local, f.data);
    central.push(cen);
    offset += local.length + f.data.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0);
  const { b: end, v: e } = head(22);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
  let at = 0;
  for (const b of all) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

/** Excel keeps the range of each sheet's filter as a hidden name. */
function definedNames(sheets: Sheet[]): string {
  const names = sheets.map((s, i) => (s.filter ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(sheetName(s.name))}'!${s.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>` : '')).join('');
  return names ? `<definedNames>${names}</definedNames>` : '';
}

/** The whole workbook as .xlsx bytes. */
export function workbook(sheets: Sheet[]): Uint8Array {
  const styles = new Styles();
  const sheetFiles = sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: utf8(sheetXml(s, styles)) }));
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const text = (name: string, s: string) => ({ name, data: utf8(x + s) });
  return zip([
    text(
      '[Content_Types].xml',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
        '</Types>',
    ),
    text(
      '_rels/.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
    text(
      'xl/workbook.xml',
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map((s, i) => `<sheet name="${esc(sheetName(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets>' +
        definedNames(sheets) +
        '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>',
    ),
    text(
      'xl/_rels/workbook.xml.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    { name: 'xl/styles.xml', data: utf8(styles.xml()) },
    ...sheetFiles,
  ]);
}
