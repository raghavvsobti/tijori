import { formatMoney, money } from '@tijori/core';
import type { Block, ReportData, Tone } from './report';

export const PALETTE = ['#0A66D6', '#34C759', '#FF9500', '#AF52DE', '#FF2D55', '#30B0C7', '#FFCC00', '#5856D6', '#A2845E', '#8E8E93'];
const TONE: Record<Tone, string> = { green: '#1E9E4A', red: '#E5384F', blue: '#0A66D6', orange: '#F08A00', gray: '#6B7280' };

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#EEF2F8;color:#14213D;font:15px/1.45 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif}
.wrap{max-width:900px;margin:0 auto;padding:16px}
.hero{border-radius:22px;padding:26px 24px;color:#fff;background:linear-gradient(135deg,#0A66D6 0%,#5856D6 55%,#AF52DE 100%)}
.hero h1{margin:0 0 4px;font-size:28px;letter-spacing:-.5px}
.hero p{margin:2px 0;opacity:.92;font-size:14px}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.chip{background:rgba(255,255,255,.2);border-radius:999px;padding:3px 10px;font-size:12px}
.card{background:#fff;border-radius:18px;padding:18px;margin-top:14px;box-shadow:0 1px 3px rgba(20,33,61,.08);break-inside:avoid}
h2{margin:0 0 12px;font-size:18px;display:flex;align-items:center;gap:8px}
h2:before{content:"";width:6px;height:18px;border-radius:3px;background:#0A66D6}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
.kpi{border-radius:14px;padding:12px 14px;background:#F5F8FD;border-left:5px solid var(--c)}
.kpi b{display:block;font-size:12px;font-weight:600;color:#5B6B86;text-transform:uppercase;letter-spacing:.4px}
.kpi span{display:block;font-size:20px;font-weight:700;color:var(--c);margin-top:2px}
.kpi i{display:block;font-style:normal;font-size:12px;color:#7A889F}
.donut{display:flex;flex-wrap:wrap;gap:18px;align-items:center}
.legend{flex:1;min-width:220px}
.lg{display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid #EEF2F8;font-size:14px}
.lg:last-child{border:0}
.dot{width:11px;height:11px;border-radius:4px;flex:none}
.lg em{margin-left:auto;font-style:normal;font-weight:600;white-space:nowrap}
.lg small{color:#7A889F;width:38px;text-align:right}
table{width:100%;border-collapse:collapse;font-size:13px}
th{background:#F0F4FB;text-align:left;padding:7px 8px;font-size:11px;text-transform:uppercase;letter-spacing:.4px;color:#5B6B86}
td{padding:7px 8px;border-bottom:1px solid #EEF2F8;vertical-align:top}
.r{text-align:right;white-space:nowrap}
.scroll{overflow-x:auto}
.note{font-size:12px;color:#7A889F;margin:8px 0 0}
.acc{border:1px solid #E1E8F4;border-radius:14px;padding:14px;margin-bottom:10px;border-top:5px solid var(--c)}
.acc h3{margin:0;font-size:16px;display:flex;justify-content:space-between;gap:8px}
.acc pre{margin:8px 0;white-space:pre-wrap;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;background:#F5F8FD;border-radius:10px;padding:10px}
.copy{border:0;background:#0A66D6;color:#fff;border-radius:999px;padding:6px 14px;font-size:13px;font-weight:600;cursor:pointer}
.stack{display:flex;height:16px;border-radius:8px;overflow:hidden;margin:6px 0 12px}
.total{display:flex;justify-content:space-between;font-weight:700;font-size:17px;margin-top:10px;padding-top:10px;border-top:2px solid #14213D}
.foot{text-align:center;color:#7A889F;font-size:12px;margin:18px 0}
@media print{body{background:#fff}.wrap{padding:0}.copy{display:none}.card{box-shadow:none;border:1px solid #E1E8F4}}
@page{margin:12mm}
`;

function donutSvg(items: { minor: number }[]): string {
  const total = items.reduce((s, r) => s + r.minor, 0) || 1;
  const R = 52;
  const C = 2 * Math.PI * R;
  let cum = 0;
  const arcs = items.map((r, i) => {
    const len = (r.minor / total) * C;
    const el = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="22" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-cum).toFixed(2)}" transform="rotate(-90 70 70)"/>`;
    cum += len;
    return el;
  });
  return `<svg width="150" height="150" viewBox="0 0 140 140">${arcs.join('')}</svg>`;
}

function trendSvg(b: Extract<Block, { type: 'trend' }>): string {
  const pts = b.points;
  const max = Math.max(1, ...pts.map((p) => Math.max(p.inMinor, p.outMinor)));
  const W = Math.max(520, pts.length * 46 + 40);
  const H = 210;
  const base = H - 28;
  const step = (W - 30) / Math.max(1, pts.length);
  const bw = Math.min(16, step / 2.6);
  const bars = pts
    .map((p, i) => {
      const x = 24 + i * step + step / 2;
      const hi = ((p.inMinor / max) * (base - 14)) | 0;
      const ho = ((p.outMinor / max) * (base - 14)) | 0;
      return `<rect x="${(x - bw - 1).toFixed(1)}" y="${base - hi}" width="${bw}" height="${hi}" rx="3" fill="#34C759"/><rect x="${(x + 1).toFixed(1)}" y="${base - ho}" width="${bw}" height="${ho}" rx="3" fill="#FF2D55"/><text x="${x.toFixed(1)}" y="${H - 8}" font-size="10" text-anchor="middle" fill="#7A889F">${esc(p.label)}</text>`;
    })
    .join('');
  return `<div class="scroll"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><line x1="20" x2="${W - 6}" y1="${base}" y2="${base}" stroke="#D5DDEB"/>${bars}</svg></div><div class="chips" style="margin-top:4px"><span class="lg" style="border:0"><span class="dot" style="background:#34C759"></span>In</span><span class="lg" style="border:0"><span class="dot" style="background:#FF2D55"></span>Out</span></div>`;
}

function table(b: Extract<Block, { type: 'table' }>, cap: number): string {
  const right = new Set(b.right ?? []);
  const head = b.columns.map((c, i) => `<th class="${right.has(i) ? 'r' : ''}">${esc(c)}</th>`).join('');
  const rows = b.rows
    .slice(0, cap)
    .map((r) => `<tr>${r.map((c, i) => `<td class="${right.has(i) ? 'r' : ''}">${esc(c)}</td>`).join('')}</tr>`)
    .join('');
  const more = b.rows.length > cap ? `<p class="note">${b.rows.length - cap} more rows are in the CSV file.</p>` : '';
  return `<div class="scroll"><table><tr>${head}</tr>${rows}</table></div>${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}${more}`;
}

function block(b: Block, i: number): string {
  const fm = (m: number, c: string) => formatMoney(money(m, c as 'AED'));
  let body = '';
  if (b.type === 'kpis')
    body = `<div class="kpis">${b.items.map((k) => `<div class="kpi" style="--c:${TONE[k.tone ?? 'blue']}"><b>${esc(k.label)}</b><span>${esc(k.value)}</span>${k.sub ? `<i>${esc(k.sub)}</i>` : ''}</div>`).join('')}</div>`;
  else if (b.type === 'donut') {
    body = `<div class="donut">${donutSvg(b.items)}<div class="legend">${b.items.map((r, n) => `<div class="lg"><span class="dot" style="background:${PALETTE[n % PALETTE.length]}"></span>${esc(r.label)}<em>${esc(r.display)}</em><small>${r.pct}%</small></div>`).join('')}<div class="lg"><b>Total</b><em>${esc(b.total)}</em></div></div></div>`;
  } else if (b.type === 'trend') body = trendSvg(b);
  else if (b.type === 'stack') {
    const pos = b.items.filter((r) => r.minor > 0);
    const sum = pos.reduce((s, r) => s + r.minor, 0) || 1;
    body = `<div class="stack">${pos.map((r, n) => `<span style="width:${((r.minor / sum) * 100).toFixed(2)}%;background:${PALETTE[n % PALETTE.length]}"></span>`).join('')}</div>${b.items.map((r) => `<div class="lg"><span class="dot" style="background:${r.minor > 0 ? PALETTE[pos.indexOf(r) % PALETTE.length] : TONE.red}"></span>${esc(r.label)}<em style="color:${r.minor < 0 ? TONE.red : 'inherit'}">${esc(r.display)}</em></div>`).join('')}<div class="total"><span>${esc(b.totalLabel)}</span><span>${esc(b.total)}</span></div>`;
  } else if (b.type === 'accounts') {
    body = b.items
      .map((a, n) => {
        const id = `acc${i}_${n}`;
        const d = a.detail;
        const lines = a.copyText;
        void d;
        return `<div class="acc" style="--c:${PALETTE[n % PALETTE.length]}"><h3><span>${esc(a.label)}</span><span>${esc(fm(a.balanceMinor, a.currency))}</span></h3><pre id="${id}">${esc(lines)}</pre><button class="copy" onclick="navigator.clipboard&&navigator.clipboard.writeText(document.getElementById('${id}').innerText).then(()=>{this.textContent='Copied'})">Copy details</button></div>`;
      })
      .join('');
  } else body = table(b, 400);
  return `<section class="card"><h2>${esc(b.title)}</h2>${body}</section>`;
}

/** One self-contained page: no outside files, so it opens anywhere and prints to PDF as shown. */
export function reportHtml(d: ReportData): string {
  const when = d.generatedAt.slice(0, 16).replace('T', ' ');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.title)}</title><style>${CSS}</style></head><body><div class="wrap"><div class="hero"><h1>${esc(d.title)}</h1><p>${d.name ? `${esc(d.name)} · ` : ''}Made ${esc(when)}</p><div class="chips">${d.filterNotes.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div></div>${d.blocks.map(block).join('')}<p class="foot">Made with Tijori. Keep this file private.</p></div></body></html>`;
}
