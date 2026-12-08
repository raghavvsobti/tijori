import { describe, expect, it } from 'vitest';
import { docReminders, expiryOf, filterDocs, isPdf, sortDocs, type DocItem } from './docs';

const today = '2026-12-08';
const d = (id: string, over: Partial<DocItem> = {}): DocItem => ({ id, title: id, category: 'other', files: [{ uri: `file:///${id}.pdf`, name: `${id}.pdf` }], addedAt: '2026-01-01T10:00', ...over });

describe('docs', () => {
  it('tells a PDF from a photo', () => {
    expect(isPdf({ uri: 'file:///a', name: 'Visa.PDF' })).toBe(true);
    expect(isPdf({ uri: 'file:///a.jpg', name: 'photo.jpg' })).toBe(false);
  });
  it('works out expiry', () => {
    expect(expiryOf({}, today).status).toBe('none');
    expect(expiryOf({ expiresOn: '2026-12-01' }, today)).toMatchObject({ status: 'expired', label: 'Expired 7 days ago' });
    expect(expiryOf({ expiresOn: '2026-12-08' }, today).label).toBe('Expires today');
    expect(expiryOf({ expiresOn: '2027-01-07' }, today)).toMatchObject({ status: 'soon', days: 30 });
    expect(expiryOf({ expiresOn: '2028-01-01' }, today).status).toBe('ok');
  });
  it('sorts by nearest expiry with none last, by type, and by newest', () => {
    const list = [d('c'), d('a', { expiresOn: '2027-05-01' }), d('b', { expiresOn: '2026-12-20' }), d('p', { category: 'passport', addedAt: '2026-06-01T00:00' })];
    expect(sortDocs(list, 'expiry').map((x) => x.id)).toEqual(['b', 'a', 'c', 'p']);
    expect(sortDocs(list, 'category')[0]!.id).toBe('p');
    expect(sortDocs(list, 'recent')[0]!.id).toBe('p');
  });
  it('searches title, number and type, and filters by type', () => {
    const list = [d('Passport', { category: 'passport', number: 'K1234567' }), d('Lease', { category: 'contract', note: 'Marina flat' })];
    expect(filterDocs(list, 'k123', 'all').map((x) => x.id)).toEqual(['Passport']);
    expect(filterDocs(list, 'marina', 'all').map((x) => x.id)).toEqual(['Lease']);
    expect(filterDocs(list, '', 'contract').map((x) => x.id)).toEqual(['Lease']);
  });
  it('reminds 30 and 7 days before and on the day, skipping the past', () => {
    const r = docReminders([d('visa', { title: 'Visa', expiresOn: '2027-01-07' })], '2026-12-08T10:00');
    expect(r.map((x) => x.at)).toEqual(['2026-12-31T09:00', '2027-01-07T09:00']);
    expect(docReminders([d('x', { expiresOn: '2026-11-01' })], '2026-12-08T10:00')).toEqual([]);
    expect(docReminders([d('n')], '2026-12-08T10:00')).toEqual([]);
  });
});
