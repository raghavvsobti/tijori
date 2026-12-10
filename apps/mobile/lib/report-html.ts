import { formatMoney, money } from '@tijori/core';
import type { Block, ReportData, Tone } from './report';

/** Chart colours in the Tijori family: safe green, brass, clay, then quieter tones. */
export const PALETTE = ['#2C4337', '#D9A93A', '#B4553A', '#5E8C74', '#8C6A3F', '#3F6C86', '#C9925C', '#77608C', '#9AA38C', '#8B8F8A'];
const TONE: Record<Tone, string> = { green: '#2F7D55', red: '#B4442F', blue: '#2C4337', orange: '#A9781C', gray: '#6F756F' };

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#EFE8DA;color:#1F2A24;font:15px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-variant-numeric:tabular-nums}
.wrap{max-width:920px;margin:0 auto;padding:16px}
.serif{font-family:Georgia,'Iowan Old Style','Times New Roman',serif}
.hero{position:relative;overflow:hidden;border-radius:24px;padding:28px 26px 24px;color:#F3EBDD;background:radial-gradient(120% 140% at 0% 0%,#3A5747 0%,#2C4337 45%,#1D2E25 100%)}
.hero .mark{position:absolute;right:-70px;top:-70px;opacity:.32}
.hero small{display:block;font-size:11px;letter-spacing:2.4px;text-transform:uppercase;color:#D9A93A;font-weight:700}
.hero h1{position:relative;margin:6px 0 2px;font:700 34px/1.1 Georgia,'Times New Roman',serif;letter-spacing:-.4px;max-width:80%}
.hero p{position:relative;margin:2px 0;font-size:14px;color:rgba(243,235,221,.82)}
.rule{height:1px;margin:16px 0 12px;background:linear-gradient(90deg,#D9A93A,rgba(217,169,58,0))}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{border:1px solid rgba(243,235,221,.28);border-radius:999px;padding:3px 10px;font-size:12px;color:rgba(243,235,221,.9)}
.toc{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.toc a{text-decoration:none;color:#2C4337;background:#FFFDF8;border:1px solid #E2D8C4;border-radius:999px;padding:5px 12px;font-size:12px;font-weight:600}
.card{background:#FFFDF8;border:1px solid #E6DDCB;border-radius:20px;padding:20px;margin-top:14px}
.card.fit{break-inside:avoid}
h2{margin:0 0 14px;font:700 20px/1.2 Georgia,'Times New Roman',serif;display:flex;align-items:baseline;gap:10px;color:#1F2A24}
h2 b{font:700 11px/1 -apple-system,Segoe UI,Roboto,Arial,sans-serif;letter-spacing:1.6px;color:#A9781C}
h2 i{flex:1;height:1px;background:#E6DDCB;align-self:center}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}
.kpi{border-radius:16px;padding:14px 16px;background:#F7F1E4;border:1px solid #EBE2D0}
.kpi b{display:flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:#6B6F66;text-transform:uppercase;letter-spacing:.8px}
.kpi b:before{content:"";width:8px;height:8px;border-radius:50%;background:var(--c)}
.kpi span{display:block;font:700 23px/1.2 Georgia,'Times New Roman',serif;color:var(--c);margin-top:6px}
.kpi i{display:block;font-style:normal;font-size:12px;color:#7C8078;margin-top:2px}
.donut{display:flex;flex-wrap:wrap;gap:22px;align-items:center}
.legend{flex:1;min-width:230px}
.lg{display:flex;align-items:center;gap:9px;padding:6px 0;border-bottom:1px solid #EFE8DA;font-size:14px}
.lg:last-child{border:0}
.dot{width:11px;height:11px;border-radius:4px;flex:none}
.lg em{margin-left:auto;font-style:normal;font-weight:600;white-space:nowrap}
.lg small{color:#7C8078;width:40px;text-align:right}
.lg .mini{flex:none;width:64px;height:5px;border-radius:3px;background:#EFE8DA;overflow:hidden}
.lg .mini u{display:block;height:100%;border-radius:3px}
table{width:100%;border-collapse:collapse;font-size:13px}
thead{display:table-header-group}
th{text-align:left;padding:8px;font-size:10.5px;text-transform:uppercase;letter-spacing:.8px;color:#6B6F66;border-bottom:2px solid #2C4337;white-space:nowrap}
td{padding:8px;border-bottom:1px solid #EFE8DA;vertical-align:top}
tr{break-inside:avoid}
tbody tr:nth-child(even) td{background:#FAF6EC}
.r{text-align:right;white-space:nowrap}
.pos{color:#2F7D55;font-weight:600}
.neg{color:#B4442F;font-weight:600}
.tag{display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;background:#F0E9DA;color:#5C6158}
.scroll{overflow-x:auto}
.note{font-size:12px;color:#7C8078;margin:10px 0 0}
.acc{border:1px solid #E6DDCB;border-radius:16px;padding:16px;margin-bottom:10px;background:#FBF7EE;break-inside:avoid}
.acc h3{margin:0;font-size:16px;display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.acc h3 span:last-child{font-family:Georgia,'Times New Roman',serif;color:#2C4337}
.acc pre{margin:10px 0;white-space:pre-wrap;font:13px/1.6 ui-monospace,Menlo,Consolas,monospace;background:#fff;border:1px dashed #D9CDB4;border-radius:12px;padding:12px}
.copy{border:0;background:#2C4337;color:#F3EBDD;border-radius:999px;padding:7px 16px;font-size:13px;font-weight:600;cursor:pointer}
.stack{display:flex;height:18px;border-radius:9px;overflow:hidden;margin:4px 0 14px;gap:2px}
.total{display:flex;justify-content:space-between;align-items:baseline;font-weight:700;font-size:15px;margin-top:12px;padding-top:12px;border-top:2px solid #2C4337}
.total span:last-child{font:700 24px/1 Georgia,'Times New Roman',serif;color:#2C4337}
.bud{padding:10px 0;border-bottom:1px solid #EFE8DA;break-inside:avoid}
.bud:last-of-type{border:0}
.bud div{display:flex;justify-content:space-between;gap:10px;font-size:14px}
.bud div b{font-weight:600}
.bud .track{height:8px;border-radius:4px;background:#EFE8DA;margin:7px 0 5px;display:block;overflow:hidden}
.bud .track u{display:block;height:100%;border-radius:4px}
.bud small{color:#7C8078;font-size:12px}
.key{display:flex;gap:16px;margin-top:6px;font-size:12px;color:#5C6158}
.key span{display:flex;align-items:center;gap:6px}
.foot{text-align:center;color:#7C8078;font-size:12px;margin:20px 0 8px}
.foot b{color:#2C4337;font-family:Georgia,serif}
@media (max-width:520px){.hero .mark{width:170px;height:170px;right:-54px;top:-54px}.hero h1{font-size:27px}.card{padding:16px}.kpi span{font-size:20px}}
@media print{.kpis{grid-template-columns:repeat(4,1fr)}.kpi{padding:10px 12px}.kpi span{font-size:17px}body{background:#fff}.wrap{padding:0;max-width:none}.copy,.toc{display:none}.scroll{overflow:visible}.hero{border-radius:14px}.card{border-radius:14px}}
@page{margin:12mm}
`;

/** The safe dial, drawn in brass lines for the cover. */
function dialSvg(): string {
  const ticks = Array.from({ length: 36 }, (_, i) => {
    const a = (i * 10 * Math.PI) / 180;
    const r1 = i % 3 === 0 ? 74 : 80;
    return `<line x1="${(100 + r1 * Math.cos(a)).toFixed(1)}" y1="${(100 + r1 * Math.sin(a)).toFixed(1)}" x2="${(100 + 88 * Math.cos(a)).toFixed(1)}" y2="${(100 + 88 * Math.sin(a)).toFixed(1)}"/>`;
  }).join('');
  return `<svg class="mark" width="230" height="230" viewBox="0 0 200 200" fill="none" stroke="#D9A93A" stroke-width="1.4" stroke-linecap="round"><circle cx="100" cy="100" r="96"/><circle cx="100" cy="100" r="62"/><circle cx="100" cy="100" r="22"/>${ticks}<path d="M100 38V78M100 122V162M38 100H78M122 100H162"/></svg>`;
}

/** 12500000 minor as "125k": short axis labels. */
function short(minor: number): string {
  const v = minor / 100;
  if (v >= 1e7) return `${(v / 1e6).toFixed(0)}M`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace(/\.0$/, '')}k`;
  return v.toFixed(0);
}

function donutSvg(items: { minor: number }[], centre: string): string {
  const total = items.reduce((s, r) => s + r.minor, 0) || 1;
  const R = 52;
  const C = 2 * Math.PI * R;
  let cum = 0;
  const arcs = items.map((r, i) => {
    const len = (r.minor / total) * C;
    const el = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="18" stroke-dasharray="${Math.max(0, len - 1.5).toFixed(2)} ${(C - Math.max(0, len - 1.5)).toFixed(2)}" stroke-dashoffset="${(-cum).toFixed(2)}" transform="rotate(-90 70 70)"/>`;
    cum += len;
    return el;
  });
  const size = centre.length > 12 ? 10 : centre.length > 9 ? 12 : 14;
  return `<svg width="170" height="170" viewBox="0 0 140 140"><circle r="${R}" cx="70" cy="70" fill="none" stroke="#EFE8DA" stroke-width="18"/>${arcs.join('')}<text x="70" y="64" text-anchor="middle" font-size="8" letter-spacing="1.2" fill="#7C8078">TOTAL</text><text x="70" y="80" text-anchor="middle" font-size="${size}" font-weight="700" font-family="Georgia,serif" fill="#1F2A24">${esc(centre)}</text></svg>`;
}

function trendSvg(b: Extract<Block, { type: 'trend' }>): string {
  const pts = b.points;
  const max = Math.max(1, ...pts.map((p) => Math.max(p.inMinor, p.outMinor)));
  const L = 44;
  const W = Math.max(360, pts.length * 46 + L + 16);
  const H = 230;
  const top = 14;
  const base = H - 30;
  const span = base - top;
  const step = (W - L - 10) / Math.max(1, pts.length);
  const bw = Math.min(15, step / 2.7);
  const grid = [0, 0.5, 1]
    .map((t) => {
      const y = (base - t * span).toFixed(1);
      return `<line x1="${L}" x2="${W - 6}" y1="${y}" y2="${y}" stroke="${t ? '#EFE8DA' : '#CFC4AC'}" ${t ? 'stroke-dasharray="3 4"' : ''}/><text x="${L - 6}" y="${Number(y) + 3}" font-size="10" text-anchor="end" fill="#7C8078">${short(max * t)}</text>`;
    })
    .join('');
  const bars = pts
    .map((p, i) => {
      const x = L + 4 + i * step + step / 2;
      const hi = Math.round((p.inMinor / max) * span);
      const ho = Math.round((p.outMinor / max) * span);
      return `<rect x="${(x - bw - 1).toFixed(1)}" y="${base - hi}" width="${bw.toFixed(1)}" height="${hi}" rx="3" fill="#2F7D55"/><rect x="${(x + 1).toFixed(1)}" y="${base - ho}" width="${bw.toFixed(1)}" height="${ho}" rx="3" fill="#D9A93A"/><text x="${x.toFixed(1)}" y="${H - 10}" font-size="10" text-anchor="middle" fill="#7C8078">${esc(p.label)}</text>`;
    })
    .join('');
  // Money kept each month, as a line over the bars.
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${(L + 4 + i * step + step / 2).toFixed(1)} ${(base - (Math.max(0, p.inMinor - p.outMinor) / max) * span).toFixed(1)}`).join(' ');
  const kept = pts.length > 1 ? `<path d="${line}" fill="none" stroke="#1F2A24" stroke-width="1.6" stroke-linejoin="round" stroke-dasharray="1 4" stroke-linecap="round"/>` : '';
  const best = pts.reduce((a, p) => (p.inMinor - p.outMinor > a.inMinor - a.outMinor ? p : a), pts[0] ?? { label: '', inMinor: 0, outMinor: 0 });
  const fm = (m: number) => formatMoney(money(m, b.currency));
  const bestNote = pts.length > 1 && best.inMinor - best.outMinor > 0 ? `<p class="note">Best month: ${esc(best.label)}, ${esc(fm(best.inMinor - best.outMinor))} kept.</p>` : '';
  return `<div class="scroll"><svg viewBox="0 0 ${W} ${H}" style="display:block;width:100%;height:auto;min-width:${Math.min(W, pts.length * 34 + L)}px">${grid}${bars}${kept}</svg></div><div class="key"><span><span class="dot" style="background:#2F7D55"></span>Money in</span><span><span class="dot" style="background:#D9A93A"></span>Money out</span>${pts.length > 1 ? '<span>· · · Kept</span>' : ''}</div>${bestNote}`;
}

const KIND: Record<string, string> = { expense: 'Spent', income: 'Received', transfer: 'Transfer', refund: 'Refund', investment: 'Invested', adjustment: 'Adjusted', opening: 'Opening' };

/** A cell's class and text: amounts lean right, signed ones take a colour, entry kinds read as words. */
function cellHtml(b: Extract<Block, { type: 'table' }>, text: string, col: number, right: boolean): string {
  const name = b.columns[col];
  if (name === 'Kind') return `<td><span class="tag">${esc(KIND[text] ?? text)}</span></td>`;
  let cls = right ? 'r' : '';
  if (name === 'Gain' || (b.id === 'transactions' && name === 'Amount')) cls += text.startsWith('-') ? ' neg' : /^\+|^[\d.]+$/.test(text) && Number.parseFloat(text.replace('+', '')) !== 0 ? ' pos' : '';
  return `<td class="${cls.trim()}">${esc(text)}</td>`;
}

function table(b: Extract<Block, { type: 'table' }>, cap: number): string {
  const right = new Set(b.right ?? []);
  const head = b.columns.map((c, i) => `<th class="${right.has(i) ? 'r' : ''}">${esc(c)}</th>`).join('');
  const rows = b.rows
    .slice(0, cap)
    .map((r) => `<tr>${r.map((c, i) => cellHtml(b, c, i, right.has(i))).join('')}</tr>`)
    .join('');
  const more = b.rows.length > cap ? `<p class="note">${b.rows.length - cap} more rows are in the CSV file.</p>` : '';
  return `<div class="scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}${more}`;
}

/** Budgets as bars: green while there is room, brass when close, clay once over. */
function budgets(b: Extract<Block, { type: 'table' }>): string {
  const rows = b.rows
    .map(([name = '', limit = '', spent = '', used = '']) => {
      const pct = Number.parseInt(used, 10) || 0;
      const colour = pct > 100 ? TONE.red : pct >= 80 ? '#D9A93A' : TONE.green;
      return `<div class="bud"><div><b>${esc(name)}</b><span>${esc(spent)} of ${esc(limit)}</span></div><span class="track"><u style="width:${Math.min(100, pct)}%;background:${colour}"></u></span><small>${pct > 100 ? `${pct - 100}% over the limit` : `${pct}% used`}</small></div>`;
    })
    .join('');
  return `${rows}${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}`;
}

function block(b: Block, i: number): string {
  const fm = (m: number, c: string) => formatMoney(money(m, c as 'AED'));
  let body = '';
  if (b.type === 'kpis')
    body = `<div class="kpis">${b.items.map((k) => `<div class="kpi" style="--c:${TONE[k.tone ?? 'blue']}"><b>${esc(k.label)}</b><span>${esc(k.value)}</span>${k.sub ? `<i>${esc(k.sub)}</i>` : ''}</div>`).join('')}</div>`;
  else if (b.type === 'donut') {
    const colour = (n: number) => PALETTE[n % PALETTE.length];
    body = `<div class="donut">${donutSvg(b.items, b.total)}<div class="legend">${b.items.map((r, n) => `<div class="lg"><span class="dot" style="background:${colour(n)}"></span>${esc(r.label)}<em>${esc(r.display)}</em><span class="mini"><u style="width:${Math.min(100, r.pct)}%;background:${colour(n)}"></u></span><small>${r.pct}%</small></div>`).join('')}</div></div>`;
  } else if (b.type === 'trend') body = trendSvg(b);
  else if (b.type === 'stack') {
    const pos = b.items.filter((r) => r.minor > 0);
    const sum = pos.reduce((s, r) => s + r.minor, 0) || 1;
    body = `<div class="stack">${pos.map((r, n) => `<span style="width:${((r.minor / sum) * 100).toFixed(2)}%;background:${PALETTE[n % PALETTE.length]}"></span>`).join('')}</div>${b.items.map((r) => `<div class="lg"><span class="dot" style="background:${r.minor > 0 ? PALETTE[pos.indexOf(r) % PALETTE.length] : TONE.red}"></span>${esc(r.label)}<em style="color:${r.minor < 0 ? TONE.red : 'inherit'}">${esc(r.display)}</em></div>`).join('')}<div class="total"><span>${esc(b.totalLabel)}</span><span>${esc(b.total)}</span></div>`;
  } else if (b.type === 'accounts') {
    body = b.items
      .map((a, n) => {
        const id = `acc${i}_${n}`;
        return `<div class="acc"><h3><span>${esc(a.label)}</span><span>${esc(fm(a.balanceMinor, a.currency))}</span></h3><pre id="${id}">${esc(a.copyText)}</pre><button class="copy" onclick="navigator.clipboard&&navigator.clipboard.writeText(document.getElementById('${id}').innerText).then(()=>{this.textContent='Copied'})">Copy details</button></div>`;
      })
      .join('');
  } else body = b.id === 'budgets' ? budgets(b) : table(b, 400);
  const long = b.type === 'table' && b.rows.length > 12;
  return `<section class="card${long ? '' : ' fit'}" id="s${i}"><h2><b>${String(i + 1).padStart(2, '0')}</b>${esc(b.title)}<i></i></h2>${body}</section>`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = (d: string): string => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

/** One self-contained page: no outside files, so it opens anywhere and prints to PDF as shown. */
export function reportHtml(d: ReportData): string {
  const when = `${day(d.generatedAt)}, ${d.generatedAt.slice(11, 16)}`;
  const period = `${day(d.filters.from)} to ${day(d.filters.to)}`;
  const chips = d.filterNotes.filter((n) => !n.startsWith('Dates:'));
  const toc = d.blocks.length > 3 ? `<nav class="toc">${d.blocks.map((b, i) => `<a href="#s${i}">${esc(b.title)}</a>`).join('')}</nav>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.title)}</title><style>${CSS}</style></head><body><div class="wrap"><header class="hero">${dialSvg()}<small>${esc(d.title)}</small><h1>${esc(d.heading ?? period)}</h1><p>${d.byline ? `${esc(d.byline)} · ` : d.name ? `Prepared for ${esc(d.name)} · ` : ''}Made ${esc(when)}</p><div class="rule"></div><div class="chips">${chips.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div></header>${toc}${d.blocks.map(block).join('')}${d.blocks.length ? '' : '<section class="card"><p class="note">Nothing to show for these dates and filters.</p></section>'}<p class="foot"><b>Tijori</b> · Made on your phone. Keep this file private.</p></div></body></html>`;
}
