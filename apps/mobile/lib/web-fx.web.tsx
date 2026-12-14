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
