/** Festival scenes for the banner on Home, drawn on a 358 × 132 board. Plain data: the phone draws it with
 *  Skia (moving), the web and the design canvas with SVG. Everything here is an original drawing. */

export const ART_W = 358;
export const ART_H = 132;

export interface Shape {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
  opacity?: number;
}

export interface Burst {
  x: number;
  y: number;
  r: number;
  color: string;
}

export interface Scene {
  id: 'christmas' | 'diwali' | 'newyear' | 'eid';
  title: string;
  sub: string;
  ink: string;
  sky: [string, string];
  /** Still drawing, back to front. */
  shapes: Shape[];
  /** Two sets of lights that blink in turn. */
  blinkA: Shape[];
  blinkB: Shape[];
  /** Falling snow flakes, and falling confetti colours. */
  snow?: number;
  confetti?: string[];
  /** Firework bursts that bloom and fade one after another. */
  bursts?: Burst[];
}

const n = (v: number) => Math.round(v * 10) / 10;
export const circle = (cx: number, cy: number, r: number) => `M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
export const star = (cx: number, cy: number, r: number, inner = 0.42) => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * inner : r;
    pts.push(`${i ? 'L' : 'M'}${n(cx + rr * Math.cos(a))} ${n(cy + rr * Math.sin(a))}`);
  }
  return `${pts.join('')}Z`;
};

/** A wire of bulbs across the top, swinging in arcs. Bulbs alternate between the two blink sets. */
function lights(colors: string[], y = 12, sag = 9, every = 20): { wire: Shape; a: Shape[]; b: Shape[] } {
  const span = 90;
  const wire = `M0 ${y}${[0, 1, 2, 3].map((k) => `Q${k * span + span / 2} ${y + sag * 2} ${(k + 1) * span} ${y}`).join('')}`;
  const a: Shape[] = [];
  const b: Shape[] = [];
  for (let i = 0, x = 10; x < ART_W; x += every, i++) {
    const t = (x % span) / span;
    const cy = y + sag * 2 * 2 * t * (1 - t) + 4;
    const s: Shape = { d: circle(x, cy, 3.2), fill: colors[i % colors.length]! };
    (i % 2 ? b : a).push(s);
  }
  return { wire: { d: wire, stroke: 'rgba(20,20,20,0.55)', width: 1.2 }, a, b };
}

// ---------- Christmas ----------
const xl = lights(['#FF3B3B', '#FFD166', '#4ADE80', '#60A5FA']);
const CHRISTMAS: Scene = {
  id: 'christmas',
  title: 'Merry Christmas',
  sub: 'Ho ho ho, spend merry, save merrier',
  ink: '#F7F0E0',
  sky: ['#14532D', '#14532D'],
  shapes: [
    // snowy hills
    { d: 'M0 112Q60 96 120 108T240 104T358 106V132H0Z', fill: '#F4F7FB' },
    { d: 'M0 120Q90 110 180 118T358 116V132H0Z', fill: '#E2E8F0' },
    // tree
    { d: 'M299 104h12v12h-12Z', fill: '#7A4A26' },
    { d: 'M305 62L344 106H266Z', fill: '#0B5D3B' },
    { d: 'M305 44L336 84H274Z', fill: '#0F6B41' },
    { d: 'M305 28L328 62H282Z', fill: '#14804F' },
    { d: star(305, 26, 8), fill: '#FFD166' },
    { d: circle(294, 56, 3), fill: '#FF3B3B' },
    { d: circle(316, 72, 3), fill: '#FFD166' },
    { d: circle(288, 92, 3.4), fill: '#60A5FA' },
    { d: circle(322, 96, 3.4), fill: '#FF3B3B' },
    { d: circle(305, 82, 3), fill: '#FFFFFF' },
    // Santa's sack
    { d: 'M150 116Q144 88 162 84Q180 88 176 116Z', fill: '#8B5E3C' },
    { d: 'M157 86h10v4h-10Z', fill: '#5C3B20' },
    // Santa
    { d: 'M196 116Q197 82 222 80Q247 82 248 116Z', fill: '#D62828' },
    { d: 'M196 112h52v4h-52Z', fill: '#FFFFFF' },
    { d: 'M199 101h46v6h-46Z', fill: '#1F1F1F' },
    { d: 'M218 100h8v8h-8Z', fill: '#FFD166' },
    { d: 'M220 80v20h4V80Z', fill: '#FFFFFF', opacity: 0.9 },
    { d: circle(222, 66, 11), fill: '#F6C7A1' },
    { d: 'M209 66Q210 88 222 90Q234 88 235 66Q229 74 222 74Q215 74 209 66Z', fill: '#FFFFFF' },
    { d: 'M216 72Q222 76 228 72Q222 70 216 72Z', fill: '#E9E9E9' },
    { d: circle(218, 63, 1.3), fill: '#1D2A1F' },
    { d: circle(226, 63, 1.3), fill: '#1D2A1F' },
    { d: circle(222, 67, 1.8), fill: '#E8907A' },
    { d: 'M210 58L222 38L240 50L234 58Z', fill: '#D62828' },
    { d: 'M208 55h28a3 3 0 0 1 0 6h-28a3 3 0 0 1 0-6Z', fill: '#FFFFFF' },
    { d: circle(241, 50, 4.5), fill: '#FFFFFF' },
    xl.wire,
  ],
  blinkA: xl.a,
  blinkB: xl.b,
  snow: 22,
  confetti: ['#FF3B3B', '#FFD166', '#4ADE80', '#FFFFFF'],
};

// ---------- Diwali ----------
const dl = lights(['#FFB703', '#FB8500', '#FFD43B', '#F72585'], 10, 8, 18);
const diya = (x: number): Shape[] => [
  { d: `M${x - 10} 118Q${x} 130 ${x + 10} 118Z`, fill: '#C2410C' },
  { d: `M${x - 10} 118h20v1.6h-20Z`, fill: '#9A3412' },
];
const flame = (x: number): Shape => ({ d: `M${x} 106Q${x + 4.5} 112 ${x} 117Q${x - 4.5} 112 ${x} 106Z`, fill: '#FFD43B' });
const gold = '#FFD27A';
const DIWALI: Scene = {
  id: 'diwali',
  title: 'Shubh Deepavali',
  sub: 'Light up the home, and the savings',
  ink: '#F7F0E0',
  sky: ['#5E1830', '#7A1F3D'],
  shapes: [
    { d: 'M0 120H358V132H0Z', fill: '#431024' },
    // Shri Ram with his bow
    { d: 'M46 46L48 38L51 43L54 37L56 43L59 38L60 46Z', fill: gold },
    { d: circle(53, 52, 6.5), fill: gold },
    { d: 'M46 60Q53 57 60 60L63 90L58 118H55L53 96L51 118H48L43 90Z', fill: gold },
    { d: 'M60 66L72 72', stroke: gold, width: 3 },
    { d: 'M72 40Q88 72 72 104', stroke: gold, width: 2.6 },
    { d: 'M72 40V104', stroke: gold, width: 0.9 },
    // Shri Hanuman with his gada
    { d: 'M126 50L128 44L131 48L134 44L136 50Z', fill: gold },
    { d: circle(131, 56, 6.5), fill: gold },
    { d: 'M124 64Q131 61 138 64L141 92L137 118H133L131 100L129 118H125L121 92Z', fill: gold },
    { d: 'M122 98Q104 104 106 88Q108 76 118 82', stroke: gold, width: 2.6 },
    { d: 'M139 70L153 44', stroke: gold, width: 3 },
    { d: circle(155, 40, 7), fill: gold },
    { d: 'M155 30v-4', stroke: gold, width: 2 },
    // Ravan: ten crowned heads in an arc, the middle one largest
    ...[-4.5, -3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5, 4.5].flatMap((k) => {
      const x = 271 + k * 10.5;
      const y = 50 + k * k * 0.9;
      const r = Math.abs(k) < 1 ? 6.2 : 4.8;
      return [
        { d: `M${n(x - r)} ${n(y - r + 1)}L${n(x - r * 0.5)} ${n(y - r - 4)}L${n(x)} ${n(y - r - 1)}L${n(x + r * 0.5)} ${n(y - r - 4)}L${n(x + r)} ${n(y - r + 1)}Z`, fill: '#FFB4A2' },
        { d: circle(x, y, r), fill: '#E85D3A' },
        { d: circle(x - r * 0.35, y - r * 0.15, 0.9), fill: '#431024' },
        { d: circle(x + r * 0.35, y - r * 0.15, 0.9), fill: '#431024' },
      ];
    }),
    { d: 'M261 58Q271 55 281 58L286 92L281 118H275L271 98L267 118H261L256 92Z', fill: '#E85D3A' },
    { d: 'M284 66L302 52', stroke: '#E85D3A', width: 3 },
    { d: 'M302 52L308 47', stroke: '#FFE8D1', width: 2 },
    // diyas
    ...[16, 98, 190, 222, 330].flatMap(diya),
    dl.wire,
  ],
  blinkA: [...dl.a, flame(16), flame(190), flame(330)],
  blinkB: [...dl.b, flame(98), flame(222)],
  bursts: [
    { x: 190, y: 40, r: 22, color: '#FFD43B' },
    { x: 330, y: 34, r: 18, color: '#F72585' },
    { x: 230, y: 26, r: 14, color: '#4CC9F0' },
  ],
};

// ---------- New Year ----------
const NEW_YEAR: Scene = {
  id: 'newyear',
  title: 'Happy New Year',
  sub: 'A fresh year, a fuller tijori',
  ink: '#FFF6DD',
  sky: ['#121214', '#1C1B17'],
  shapes: [
    { d: 'M0 118L20 104L34 112L52 96L70 108L92 92L112 106L130 100L150 112L174 94L196 108L220 98L240 110L262 90L284 106L306 98L330 108L358 100V132H0Z', fill: '#05040A' },
    ...[
      [30, 100, 6],
      [96, 96, 8],
      [178, 98, 7],
      [266, 94, 9],
      [310, 102, 6],
    ].map(([x, y, h]) => ({ d: `M${x} ${y! + 12}h4v-${h}h-4Z`, fill: '#FFD166', opacity: 0.7 })),
  ],
  blinkA: [
    [40, 24],
    [120, 14],
    [250, 20],
    [320, 40],
  ].map(([x, y]) => ({ d: star(x!, y!, 2.6), fill: '#FFFFFF' })),
  blinkB: [
    [80, 38],
    [160, 30],
    [290, 12],
    [344, 62],
  ].map(([x, y]) => ({ d: star(x!, y!, 2.2), fill: '#FFE8A3' })),
  confetti: ['#FFD166', '#E9C46A', '#B08BFF', '#FFFFFF'],
  bursts: [
    { x: 250, y: 42, r: 24, color: '#FFD166' },
    { x: 318, y: 30, r: 18, color: '#B08BFF' },
    { x: 200, y: 28, r: 16, color: '#FF6B9A' },
  ],
};

// ---------- Eid ----------
/** A crescent: the part of one disc outside a second, offset disc. */
export function crescent(cx: number, cy: number, r: number, dx: number, dy: number, r2: number): string {
  const ox = cx + dx;
  const oy = cy + dy;
  const d = Math.hypot(dx, dy);
  const a = (r * r - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r * r - a * a));
  const mx = cx + (a * dx) / d;
  const my = cy + (a * dy) / d;
  const p1 = { x: mx + (h * dy) / d, y: my - (h * dx) / d };
  const p2 = { x: mx - (h * dy) / d, y: my + (h * dx) / d };
  void ox;
  void oy;
  return `M${n(p1.x)} ${n(p1.y)}A${n(r)} ${n(r)} 0 1 0 ${n(p2.x)} ${n(p2.y)}A${n(r2)} ${n(r2)} 0 0 1 ${n(p1.x)} ${n(p1.y)}Z`;
}

const lantern = (x: number, top: number, len: number): Shape[] => [
  { d: `M${x} 0V${top}`, stroke: '#E9C46A', width: 1 },
  { d: `M${x - 6} ${top}h12l-2 4h-8Z`, fill: '#C9A227' },
  { d: `M${x - 8} ${top + 4}h16l-3 ${len}h-10Z`, fill: '#B8860B' },
  { d: `M${x - 5} ${top + 8}h10l-2 ${len - 8}h-6Z`, fill: '#FFE8A3' },
  { d: `M${x - 3} ${top + 4 + len}h6l-3 5Z`, fill: '#C9A227' },
];
const EID: Scene = {
  id: 'eid',
  title: 'Eid Mubarak',
  sub: 'Blessings, and a little extra in the tijori',
  ink: '#F7F0E0',
  sky: ['#0C4A3D', '#0F5A4A'],
  shapes: [
    { d: crescent(306, 40, 20, 9, -6, 17), fill: '#E9C46A' },
    // mosque
    { d: 'M150 132V96h60v36Z', fill: '#053B2E' },
    { d: 'M156 96Q180 62 204 96Z', fill: '#053B2E' },
    { d: 'M179 66h2v-8h-2Z', fill: '#E9C46A' },
    { d: 'M140 132V74h8v58Z', fill: '#053B2E' },
    { d: 'M140 74l4-10 4 10Z', fill: '#053B2E' },
    { d: 'M212 132V74h8v58Z', fill: '#053B2E' },
    { d: 'M212 74l4-10 4 10Z', fill: '#053B2E' },
    { d: 'M104 132V108h36v24Z', fill: '#053B2E' },
    { d: 'M108 108Q122 90 136 108Z', fill: '#053B2E' },
    { d: 'M220 132V110h40v22Z', fill: '#053B2E' },
    { d: 'M224 110Q240 92 256 110Z', fill: '#053B2E' },
    { d: 'M0 126H358V132H0Z', fill: '#042F24' },
    ...lantern(28, 22, 20),
    ...lantern(62, 12, 16),
    ...lantern(340, 30, 18),
  ],
  blinkA: [
    [100, 20],
    [150, 40],
    [250, 16],
    [280, 70],
  ].map(([x, y]) => ({ d: star(x!, y!, 2.6), fill: '#FFFFFF' })),
  blinkB: [
    [124, 54],
    [214, 30],
    [264, 46],
    [92, 70],
  ].map(([x, y]) => ({ d: star(x!, y!, 2.2), fill: '#FFE8A3' })),
};

export const SCENES: Record<Scene['id'], Scene> = { christmas: CHRISTMAS, diwali: DIWALI, newyear: NEW_YEAR, eid: EID };

export const sceneFor = (themeId: string): Scene | undefined => SCENES[themeId as Scene['id']];

/** Rays of one firework burst, as a path (lines from near the centre out to `r`). */
export function burstRays(b: Burst, rays = 12): string {
  return Array.from({ length: rays }, (_, i) => {
    const a = (i / rays) * Math.PI * 2;
    return `M${n(b.x + Math.cos(a) * b.r * 0.3)} ${n(b.y + Math.sin(a) * b.r * 0.3)}L${n(b.x + Math.cos(a) * b.r)} ${n(b.y + Math.sin(a) * b.r)}`;
  }).join('');
}

/** Same pieces every time: positions and sizes for snow or confetti. */
export function pieces(count: number, seed: number): { x: number; y: number; s: number }[] {
  let x = seed;
  const r = () => {
    x = (x * 9301 + 49297) % 233280;
    return x / 233280;
  };
  return Array.from({ length: count }, () => ({ x: r() * ART_W, y: r() * ART_H, s: r() }));
}
