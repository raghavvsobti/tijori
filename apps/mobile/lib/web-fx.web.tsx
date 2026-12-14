import { useEffect, useRef } from 'react';
import { mix, type Palette } from './theme';

/**
 * Sand for the web app. Grains pour off the mouse, fall, and gather in a low dune along the bottom of the window.
 * A click throws a handful. A slow wind carries the dune away again, so it never grows over the page.
 * Drawn on one canvas above everything, which lets every click through.
 */
export function SandFx({ p }: { p: Palette }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  // The loop reads colours from here, so a theme change recolours the sand without restarting it.
  const tones = useRef<string[]>([]);
  tones.current = [p.accent, mix(p.accent, p.text, 0.25), mix(p.accent, p.bg, 0.35), p.heroBar, mix(p.hero[0], p.accent, 0.5)];
  const dune = useRef('');
  dune.current = mix(p.accent, p.bg, p.dark ? 0.35 : 0.2);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cx = cv.getContext('2d');
    if (!cx) return;
    const CELL = 4;
    const MAX = 30;
    type Grain = { x: number; y: number; vx: number; vy: number; s: number; c: string };
    let W = 0;
    let H = 0;
    let heap: number[] = [];
    let grains: Grain[] = [];
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.ceil(W / CELL) + 1;
      heap = Array.from({ length: n }, (_, i) => heap[Math.floor((i / n) * heap.length)] ?? 0);
    };
    const add = (x: number, y: number, vx: number, vy: number) => {
      if (grains.length > 900) return;
      const t = tones.current;
      grains.push({ x, y, vx: vx + (Math.random() - 0.5) * 0.7, vy, s: Math.random() < 0.3 ? 2.4 : 1.6, c: t[(Math.random() * t.length) | 0]! });
    };
    let px = 0;
    let py = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const dx = e.clientX - px;
      const dy = e.clientY - py;
      px = e.clientX;
      py = e.clientY;
      const n = Math.min(4, (Math.hypot(dx, dy) / 14) | 0);
      for (let i = 0; i < n; i++) add(e.clientX + (Math.random() - 0.5) * 8, e.clientY + (Math.random() - 0.5) * 8, dx * 0.04, dy * 0.03);
    };
    const down = (e: PointerEvent) => {
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 1 + Math.random() * 3.4;
        add(e.clientX, e.clientY, Math.cos(a) * v, Math.sin(a) * v - 1.6);
      }
    };
    // the vault door opening throws gold from the middle of the window
    const burst = () => {
      for (let i = 0; i < 160; i++) {
        const a2 = Math.random() * Math.PI * 2;
        const v = 2 + Math.random() * 9;
        add(W / 2, H * 0.62, Math.cos(a2) * v, Math.sin(a2) * v - 3);
      }
    };
    let raf = 0;
    let idle = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const busy = grains.length > 0 || heap.some((h) => h > 0.3);
      // nothing moving: stop painting until the mouse stirs things again
      if (!busy && ++idle > 2) return;
      if (busy) idle = 0;
      cx.clearRect(0, 0, W, H);
      for (let i = grains.length - 1; i >= 0; i--) {
        const g = grains[i]!;
        g.vy = Math.min(g.vy + 0.18, 9);
        g.vx *= 0.985;
        g.x += g.vx;
        g.y += g.vy;
        const col = Math.max(0, Math.min(heap.length - 1, Math.round(g.x / CELL)));
        if (g.y >= H - heap[col]!) {
          if (heap[col]! < MAX) heap[col]! += 0.9;
          grains.splice(i, 1);
          continue;
        }
        if (g.x < -8 || g.x > W + 8) {
          grains.splice(i, 1);
          continue;
        }
        cx.fillStyle = g.c;
        cx.fillRect(g.x, g.y, g.s, g.s);
      }
      // sand slumps to its angle of repose, and the wind takes a little every frame
      for (let i = 1; i < heap.length; i++) {
        const d = heap[i]! - heap[i - 1]!;
        if (Math.abs(d) > 2.4) {
          heap[i]! -= d * 0.25;
          heap[i - 1]! += d * 0.25;
        }
      }
      let any = false;
      for (let i = 0; i < heap.length; i++) {
        heap[i] = Math.max(0, heap[i]! - 0.012);
        if (heap[i]! > 0.3) any = true;
      }
      if (any) {
        cx.beginPath();
        cx.moveTo(0, H);
        for (let i = 0; i < heap.length; i++) cx.lineTo(i * CELL, H - heap[i]!);
        cx.lineTo(W, H);
        cx.closePath();
        cx.fillStyle = dune.current;
        cx.fill();
      }
    };
    size();
    window.addEventListener('resize', size);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', down, { passive: true });
    window.addEventListener('tijori-sand-burst', burst);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('tijori-sand-burst', burst);
    };
  }, []);

  return <canvas ref={ref} aria-hidden style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 9999 }} />;
}

const BULBS = ['#E5383B', '#2FA36B', '#F2C14E', '#4EA8DE', '#F08A5D'];

/**
 * Christmas on the web: snow falls over the whole window, every page, and settles in a low drift along the bottom.
 * A string of lights hangs across the top and twinkles. A click shakes loose a puff of snow.
 * One canvas above everything, which lets every click through.
 */
export function SnowFx({ p }: { p: Palette }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const dark = useRef(p.dark);
  dark.current = p.dark;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const cx = cv.getContext('2d');
    if (!cx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const CELL = 6;
    const MAX = 20;
    // Real snow is not little stars. It is soft white clumps: specks far off, tufts in the middle, and big blurred ones
    // close to the eye. k picks the clump's shape, or is -1 for a far speck.
    type Flake = { x: number; y: number; r: number; vy: number; vx: number; ph: number; k: number; spin: number };
    // Each clump is drawn once, then stamped. On a pale page white snow needs a soft shadow under it, like cut paper lying on the page.
    const CLUMPS = [
      [
        [0, 0, 0.62],
        [0.34, -0.22, 0.42],
        [-0.36, 0.2, 0.44],
        [0.12, 0.38, 0.36],
        [-0.2, -0.36, 0.34],
      ],
      [
        [0, 0, 0.56],
        [0.42, 0.12, 0.4],
        [-0.3, -0.3, 0.42],
        [-0.28, 0.34, 0.34],
      ],
      [
        [0.05, 0, 0.6],
        [-0.4, -0.06, 0.38],
        [0.3, 0.34, 0.4],
        [0.26, -0.38, 0.32],
        [-0.14, 0.42, 0.3],
      ],
    ];
    const stamp = (k: number, pale: boolean, soft: boolean): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      const S = 72;
      c.width = S;
      c.height = S;
      const g = c.getContext('2d')!;
      g.translate(S / 2, S / 2);
      const R = S / 2 - 14;
      if (soft) g.filter = 'blur(3.5px)';
      if (pale) {
        g.shadowColor = 'rgba(64,92,130,0.5)';
        g.shadowBlur = soft ? 10 : 6;
        g.shadowOffsetY = 2;
      } else {
        g.shadowColor = 'rgba(255,255,255,0.55)';
        g.shadowBlur = soft ? 10 : 5;
      }
      g.fillStyle = '#FFFFFF';
      g.beginPath();
      for (const [x, y, r] of CLUMPS[k]!) {
        g.moveTo(x! * R + r! * R, y! * R);
        g.arc(x! * R, y! * R, r! * R, 0, 6.3);
      }
      g.fill();
      return c;
    };
    const make = (pale: boolean) => ({ crisp: [0, 1, 2].map((k) => stamp(k, pale, false)), soft: [0, 1, 2].map((k) => stamp(k, pale, true)) });
    const stamps = { pale: make(true), dark: make(false) };
    let W = 0;
    let H = 0;
    let heap: number[] = [];
    let flakes: Flake[] = [];
    const flake = (y: number): Flake => {
      // most snow is far away. A few flakes pass close to the eye, big and out of focus
      const d = Math.random();
      const r = d < 0.5 ? 1 + Math.random() * 1.2 : d < 0.9 ? 3 + Math.random() * 3 : 9 + Math.random() * 8;
      const vy = d < 0.5 ? 0.3 + Math.random() * 0.4 : d < 0.9 ? 0.6 + Math.random() * 0.6 : 1.1 + Math.random() * 0.7;
      return { x: Math.random() * W, y, r, vy, vx: 0, ph: Math.random() * 6.28, k: d < 0.5 ? -1 : (Math.random() * 3) | 0, spin: (Math.random() - 0.5) * 0.0009 };
    };
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      heap = Array.from({ length: Math.ceil(W / CELL) + 1 }, (_, i) => heap[i] ?? 0);
      const want = Math.min(200, Math.round((W * H) / 9000));
      flakes = Array.from({ length: want }, (_, i) => flakes[i] ?? flake(Math.random() * H));
    };
    const down = (e: PointerEvent) => {
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 0.6 + Math.random() * 2.6;
        flakes.push({
          x: e.clientX,
          y: e.clientY,
          r: i % 3 ? 1 + Math.random() * 1.4 : 3 + Math.random() * 3,
          vy: Math.sin(a) * v - 0.8,
          vx: Math.cos(a) * v,
          ph: Math.random() * 6.28,
          k: i % 3 ? -1 : i % 9 === 0 ? 1 : 0,
          spin: (Math.random() - 0.5) * 0.004,
        });
      }
    };
    // the drift's own gentle shape, so the bottom edge is never a ruler line
    const base = (i: number) => 5 + 3 * Math.sin(i * 0.05) + 2 * Math.sin(i * 0.013 + 1.7);
    const lights = (t: number) => {
      const span = 132;
      const n = Math.ceil(W / span);
      cx.lineWidth = 1.4;
      cx.strokeStyle = dark.current ? 'rgba(255,255,255,0.28)' : 'rgba(40,60,45,0.45)';
      cx.beginPath();
      for (let k = 0; k < n; k++) {
        cx.moveTo(k * span, 0);
        cx.quadraticCurveTo(k * span + span / 2, 26, (k + 1) * span, 0);
      }
      cx.stroke();
      let b = 0;
      for (let k = 0; k < n; k++)
        for (const u of [0.2, 0.5, 0.8]) {
          // a point on the sagging wire, and the bulb hanging just under it
          const x = k * span + span * u;
          const y = 2 * (1 - u) * u * 26 + 5;
          const glow = 0.55 + 0.45 * Math.sin(t / 520 + b * 1.9);
          const c = BULBS[b % BULBS.length]!;
          cx.globalAlpha = 0.22 * glow;
          cx.fillStyle = c;
          cx.beginPath();
          cx.arc(x, y, 9, 0, 6.3);
          cx.fill();
          cx.globalAlpha = 0.5 + 0.5 * glow;
          cx.beginPath();
          cx.ellipse(x, y, 3.2, 4.4, 0, 0, 6.3);
          cx.fill();
          b++;
        }
      cx.globalAlpha = 1;
    };
    let raf = 0;
    const tick = (t: number) => {
      if (!still) raf = requestAnimationFrame(tick);
      cx.clearRect(0, 0, W, H);
      const wind = Math.sin(t / 5200) * 0.35;
      const set = dark.current ? stamps.dark : stamps.pale;
      const speck = dark.current ? '#FFFFFF' : '#9DB7D6';
      const cap = Math.min(200, Math.round((W * H) / 9000));
      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i]!;
        const near = f.r > 8;
        f.vx *= 0.97;
        f.vy = Math.min(f.vy + 0.01, near ? 2 : f.k < 0 ? 0.8 : 1.3);
        // a flake has almost no weight: it drifts on every small breath of air, the big ones most
        f.x += f.vx + wind * (near ? 1.6 : 1) + Math.sin(t / (near ? 1500 : 1000) + f.ph) * (f.k < 0 ? 0.25 : near ? 0.9 : 0.5);
        f.y += f.vy;
        if (f.x < -24) f.x = W + 24;
        if (f.x > W + 24) f.x = -24;
        const col = Math.max(0, Math.min(heap.length - 1, Math.round(f.x / CELL)));
        if (f.y >= H - base(col) - heap[col]!) {
          if (heap[col]! < MAX) heap[col]! += f.k < 0 ? 0.25 : near ? 1.2 : 0.7;
          if (flakes.length > cap) flakes.splice(i, 1);
          else flakes[i] = flake(-24);
          continue;
        }
        if (f.k < 0) {
          cx.globalAlpha = 0.75;
          cx.fillStyle = speck;
          cx.beginPath();
          cx.arc(f.x, f.y, f.r, 0, 6.3);
          cx.fill();
        } else {
          // the stamp has room round the clump for its shadow, so it is drawn larger than the flake
          const half = f.r * 1.9;
          cx.globalAlpha = near ? 0.6 : 0.95;
          cx.save();
          cx.translate(f.x, f.y);
          cx.rotate(f.ph + t * f.spin);
          cx.drawImage((near ? set.soft : set.crisp)[f.k]!, -half, -half, half * 2, half * 2);
          cx.restore();
        }
      }
      cx.globalAlpha = 1;
      for (let i = 1; i < heap.length; i++) {
        const d = heap[i]! - heap[i - 1]!;
        if (Math.abs(d) > 1.6) {
          heap[i]! -= d * 0.25;
          heap[i - 1]! += d * 0.25;
        }
        heap[i] = Math.max(0, heap[i]! - 0.004);
      }
      cx.beginPath();
      cx.moveTo(0, H);
      for (let i = 0; i < heap.length; i++) cx.lineTo(i * CELL, H - base(i) - heap[i]!);
      cx.lineTo(W, H);
      cx.closePath();
      cx.fillStyle = '#FFFFFF';
      cx.fill();
      if (!dark.current) {
        cx.beginPath();
        for (let i = 0; i < heap.length; i++) cx[i ? 'lineTo' : 'moveTo'](i * CELL, H - base(i) - heap[i]!);
        cx.strokeStyle = 'rgba(110,140,170,0.5)';
        cx.lineWidth = 1;
        cx.stroke();
      }
      lights(t);
    };
    size();
    window.addEventListener('resize', size);
    window.addEventListener('pointerdown', down, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
      window.removeEventListener('pointerdown', down);
    };
  }, []);

  return <canvas ref={ref} aria-hidden style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 9999 }} />;
}
