import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readXls } from './xls';

describe.skipIf(!existsSync('/tmp/fx/liv.xls'))('readXls', () => {
  it('reads the Liv statement', () => {
    const rows = readXls(new Uint8Array(readFileSync('/tmp/fx/liv.xls')));
    expect(rows).toHaveLength(24);
    expect(rows[3]).toEqual(['09 Dec 2026', 'Own Account Transfer', 'Topup Transfer From 095xxxxxxxx01', 28550, 'AED', 309847.2, 'Credit', 'SUCCESS']);
  });
});
