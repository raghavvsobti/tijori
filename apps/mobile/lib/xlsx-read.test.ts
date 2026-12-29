import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { inflate } from './unzip';
import { workbook, zip } from './xlsx';
import { readXlsx } from './xlsx-read';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('inflate', () => {
  it('unpacks what zlib packs, at every level', () => {
    const texts = ['', 'a', 'Karak House 12.00\n'.repeat(5000), Array.from({ length: 20000 }, (_, i) => String.fromCharCode(32 + ((i * 7919) % 90))).join('')];
    for (const t of texts) {
      for (const level of [0, 1, 6, 9]) {
        const b = bytes(t);
        expect(new TextDecoder().decode(inflate(new Uint8Array(deflateRawSync(b, { level })), b.length)) === t).toBe(true);
      }
    }
  });
  it('says so when the data is cut short', () => {
    const b = bytes('hello '.repeat(500) + Math.PI);
    expect(() => inflate(new Uint8Array(deflateRawSync(b)).subarray(0, 8), b.length)).toThrow(/cut short|damaged/);
  });
});

describe('reading .xlsx', () => {
  it('reads words, numbers, dates and gaps', () => {
    const file = zip([
      { name: 'xl/workbook.xml', data: bytes('<workbook><sheets><sheet name="May &amp; June" sheetId="1" r:id="rId7"/></sheets></workbook>') },
      { name: 'xl/_rels/workbook.xml.rels', data: bytes('<Relationships><Relationship Id="rId7" Target="worksheets/main.xml"/></Relationships>') },
      { name: 'xl/sharedStrings.xml', data: bytes('<sst><si><t>Date</t></si><si><r><t>Karak </t></r><r><t>House</t></r></si></sst>') },
      { name: 'xl/styles.xml', data: bytes('<styleSheet><numFmts><numFmt numFmtId="170" formatCode="dd\\-mmm\\-yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/></cellXfs></styleSheet>') },
      {
        name: 'xl/worksheets/main.xml',
        data: bytes(
          '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"/><row r="3"><c r="A3" s="1"><v>46385</v></c><c r="B3"/><c r="D3" t="s"><v>1</v></c><c r="E3"><v>-12.5</v></c><c r="F3" t="inlineStr"><is><t>A &lt; B</t></is></c></row></sheetData>',
        ),
      },
    ]);
    expect(readXlsx(file)).toEqual([{ name: 'May & June', rows: [['Date'], ['2026-12-29', null, null, 'Karak House', -12.5, 'A < B']] }]);
  });
  it('reads the files Tijori itself exports', () => {
    const file = workbook([{ name: 'One', columns: [], rows: [[{ v: 'Fund' }, { v: 10 }]] } as unknown as Parameters<typeof workbook>[0][number]]);
    expect(readXlsx(file)[0]!.name).toBe('One');
  });
  it('refuses other files', () => {
    expect(() => readXlsx(bytes('not a zip at all, only some words here'))).toThrow(/xlsx/);
  });
});
