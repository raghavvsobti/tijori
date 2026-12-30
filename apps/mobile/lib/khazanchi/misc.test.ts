import { describe, expect, it } from 'vitest';
import { historyFor, shortCount, type ChatItem } from './config';
import { blocks, spans } from './md';
import { fromBase64, pcmToWav, speakable, toBase64 } from './speech-api';
import { nextShown } from './typewriter';

describe('markdown', () => {
  it('reads headings, lists, bold and a table', () => {
    const b = blocks('## December\nYou spent **AED 4,245**.\nMost on rent.\n\n- Rent: AED 4,000\n2. Fuel\n\n| Category | Spent |\n|---|---:|\n| Rent | 4,000 |\n| Fuel | 200 |\n\nDone.');
    expect(b.map((x) => x.type)).toEqual(['h', 'p', 'li', 'li', 'table', 'p']);
    expect(b[1]).toEqual({ type: 'p', spans: [{ text: 'You spent ' }, { text: 'AED 4,245', bold: true }, { text: '.' }, { text: '\n' }, { text: 'Most on rent.' }] });
    expect(b[3]).toMatchObject({ type: 'li', mark: '2.' });
    expect(b[4]).toEqual({
      type: 'table',
      head: ['Category', 'Spent'],
      rows: [
        ['Rent', '4,000'],
        ['Fuel', '200'],
      ],
    });
  });

  it('does not flash stars while a bold word is still arriving', () => {
    expect(spans('You spent **AED 4')).toEqual([{ text: 'You spent AED 4' }]);
    expect(spans('use `get` now')).toEqual([{ text: 'use ' }, { text: 'get', code: true }, { text: ' now' }]);
  });
});

describe('speaking', () => {
  it('turns an answer into words to say', () => {
    expect(speakable('## Summary\n- **Rent**: AED 4,000\n- Fuel: AED 200\n\n| A | B |\n|---|---|\n| 1 | 2 |')).toBe('Summary. Rent: AED 4,000. Fuel: AED 200. A, B. 1, 2');
  });

  it('cuts a long answer at the end of a sentence', () => {
    expect(speakable('One two three. Four five six. Seven eight nine.', 32)).toBe('One two three. Four five six.');
  });

  it('wraps raw sound in a WAV header', () => {
    const wav = pcmToWav(new Uint8Array([1, 2, 3, 4]), 24000);
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe('RIFF');
    expect(new DataView(wav.buffer).getUint32(24, true)).toBe(24000);
    expect(wav.length).toBe(48);
  });

  it('reads and writes base64', () => {
    for (const s of ['', 'a', 'ab', 'abc', 'Khazanchi!']) {
      const bytes = new TextEncoder().encode(s);
      expect(toBase64(bytes)).toBe(Buffer.from(s).toString('base64'));
      expect(new TextDecoder().decode(fromBase64(toBase64(bytes)))).toBe(s);
    }
  });
});

describe('chat', () => {
  it('types faster when it is far behind and never passes the end', () => {
    expect(nextShown(0, 5)).toBe(1);
    expect(nextShown(0, 280)).toBe(20);
    expect(nextShown(9, 10)).toBe(10);
    expect(nextShown(12, 10)).toBe(10);
  });

  it('tells the model what happened to the cards it showed, and skips failed answers', () => {
    const items: ChatItem[] = [
      { id: '1', role: 'user', provider: 'claude', text: 'add 45 car wash', at: '' },
      {
        id: '2',
        role: 'assistant',
        provider: 'claude',
        text: 'Ready.',
        at: '',
        cards: [{ type: 'entry', id: 'c', status: 'saved', draft: { kind: 'expense', minor: 4500, currency: 'AED', accountId: 'a', categoryId: 'c', merchant: 'Car wash', date: '2026-12-22' } }],
      },
      { id: '3', role: 'user', provider: 'claude', text: 'and fuel?', at: '' },
      { id: '4', role: 'assistant', provider: 'claude', text: 'Could not reach Claude.', at: '', failed: true },
    ];
    expect(historyFor(items, 'claude')).toEqual([
      { role: 'user', text: 'add 45 car wash' },
      { role: 'assistant', text: 'Ready.\n[You showed an entry card: expense AED 45.00 at Car wash on 2026-12-22. The user saved it.]' },
      { role: 'user', text: 'and fuel?' },
    ]);
  });

  it('shortens token counts', () => {
    expect([shortCount(950), shortCount(1200), shortCount(1000), shortCount(18400)]).toEqual(['950', '1.2k', '1k', '18k']);
  });
});
