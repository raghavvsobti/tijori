import { describe, expect, it } from 'vitest';
import { extOf, kindOf, shareName, sniff } from './file-kind';

const bytes = (...xs: (number | string)[]) => new Uint8Array(xs.flatMap((x) => (typeof x === 'string' ? [...x].map((c) => c.charCodeAt(0)) : [x])));

describe('file kind', () => {
  it('reads the type from the first bytes', () => {
    expect(sniff(bytes('%PDF-1.7'))?.ext).toBe('.pdf');
    expect(sniff(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe('image/jpeg');
    expect(sniff(bytes(0x89, 'PNG', 0x0d, 0x0a))?.ext).toBe('.png');
    expect(sniff(bytes('RIFF', 0, 0, 0, 0, 'WEBP'))?.ext).toBe('.webp');
    expect(sniff(bytes(0, 0, 0, 0x18, 'ftypheic'))?.ext).toBe('.heic');
    expect(sniff(bytes('hello'))).toBeNull();
  });
  it('trusts bytes over a wrong name, then the picker type, then the name', () => {
    expect(kindOf({ head: bytes('%PDF'), name: 'scan.jpg' })?.ext).toBe('.pdf');
    expect(kindOf({ mime: 'application/pdf', name: 'Passport' })?.ext).toBe('.pdf');
    expect(kindOf({ name: 'photo.JPEG' })?.ext).toBe('.jpg');
    expect(kindOf({ name: 'notes' })).toBeNull();
  });
  it('only knows document and image extensions', () => {
    expect(extOf('a.pdf')).toBe('.pdf');
    expect(extOf('file:///x/abc.PNG')).toBe('.png');
    expect(extOf('document:1234')).toBe('');
    expect(extOf('x.bin')).toBe('');
  });
  it('builds a safe share name ending in the real extension', () => {
    const pdf = kindOf({ mime: 'application/pdf' });
    expect(shareName('Passport', pdf)).toBe('Passport.pdf');
    expect(shareName('Passport.pdf', pdf)).toBe('Passport.pdf');
    expect(shareName('scan.jpg', pdf)).toBe('scan.pdf');
    expect(shareName('a/b:c?', pdf)).toBe('a b c.pdf');
    expect(shareName('', pdf)).toBe('document.pdf');
    expect(shareName('Visa', null)).toBe('Visa');
  });
});
