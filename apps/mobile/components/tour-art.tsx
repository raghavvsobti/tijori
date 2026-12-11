import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { CARD_COLORS } from '../lib/card-look';
import { tone, useTheme, type IconName, type Tone } from '../lib/theme';
import type { TourArt as ArtId } from '../lib/tour';
import { CardFace } from './card-face';
import { Text } from './text';
import { BrandMark, Icon } from './ui';

/** The picture on each tour card: a small mock of the real screen, drawn from plain views so it follows the theme. Every number here is a sample. */

function Panel({ children, w, pad = 12, style }: { children: ReactNode; w: number; pad?: number; style?: object }) {
  const { p } = useTheme();
  return <View style={[{ width: w, padding: pad, borderRadius: 16, backgroundColor: p.card, borderWidth: 1, borderColor: p.line, gap: 8 }, style]}>{children}</View>;
}

function Dot({ icon, tint, size = 30 }: { icon: IconName; tint: Tone; size?: number }) {
  const { p } = useTheme();
  const t = tone(p, tint);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={size * 0.52} color={t.fg} />
    </View>
  );
}

function Welcome({ size }: { size: number }) {
  const { p } = useTheme();
  const rings = [1, 0.74, 0.5];
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {rings.map((r, i) => (
        <View key={r} style={{ position: 'absolute', width: size * r, height: size * r, borderRadius: size, borderWidth: 1.5, borderColor: p.accent, opacity: 0.14 + i * 0.14 }} />
      ))}
      <BrandMark size={size * 0.36} />
    </View>
  );
}

function Capture({ w }: { w: number }) {
  const { p } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Panel w={w} style={{ borderBottomLeftRadius: 4 }}>
        <Text style={{ fontSize: 11, fontWeight: '700', color: p.sub }}>BANK SMS</Text>
        <Text style={{ fontSize: 13, lineHeight: 18, color: p.text }}>AED 86.50 spent at CARREFOUR on card ending 2119.</Text>
      </Panel>
      <Icon name="income" size={22} color={p.accent} width={2.4} />
      <Panel w={w} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Dot icon="groceries" tint="green" size={36} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: p.text }}>Carrefour</Text>
          <Text style={{ fontSize: 12, color: p.sub }}>Groceries · Card 2119</Text>
        </View>
        <Text style={{ fontSize: 15, fontWeight: '700', color: p.text }}>-86.50</Text>
      </Panel>
    </View>
  );
}

function Home({ w }: { w: number }) {
  const { p } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ width: w, padding: 14, borderRadius: 18, backgroundColor: p.hero[1], gap: 4 }}>
        <Text style={{ fontSize: 11, fontWeight: '700', color: p.onHero, opacity: 0.7 }}>NET WORTH · AED</Text>
        <Text style={{ fontSize: 26, fontWeight: '800', color: p.onHero }}>48,210.00</Text>
      </View>
      <Panel w={w}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>Safe to spend today</Text>
          <Text style={{ fontSize: 12, color: p.sub }}>20 days left</Text>
        </View>
        <Text style={{ fontSize: 22, fontWeight: '800', color: p.text }}>AED 142.00</Text>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: p.track, overflow: 'hidden' }}>
          <View style={{ width: '38%', height: 6, backgroundColor: p.accent }} />
        </View>
      </Panel>
    </View>
  );
}

function Dock({ w }: { w: number }) {
  const { p } = useTheme();
  const items: { icon: IconName; label: string }[] = [
    { icon: 'home', label: 'Home' },
    { icon: 'activity', label: 'Activity' },
    { icon: 'budget', label: 'Budgets' },
    { icon: 'wealth', label: 'Worth' },
    { icon: 'more', label: 'More' },
  ];
  return (
    <View style={{ alignItems: 'center', gap: 12 }}>
      <Panel w={w * 0.72} pad={10}>
        {(['Insights', 'Byaaz', 'Docs'] as const).map((label, i) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: p.text }}>{label}</Text>
            <Icon name="pin" size={16} color={i === 0 ? p.accent : p.chev} width={i === 0 ? 2.4 : 1.8} />
          </View>
        ))}
      </Panel>
      <View style={{ width: w, height: 60, borderRadius: 30, backgroundColor: p.card, borderWidth: 1, borderColor: p.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 8 }}>
        {items.map((it, i) => (
          <View key={it.label} style={{ alignItems: 'center', gap: 2, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 18, backgroundColor: i === 0 ? p.fill : 'transparent' }}>
            <Icon name={it.icon} size={18} color={i === 0 ? p.accent : p.sub} />
            <Text style={{ fontSize: 9, fontWeight: '600', color: i === 0 ? p.accent : p.sub }}>{it.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Cards({ w }: { w: number }) {
  const cw = w * 0.78;
  const ch = cw * 0.6;
  const face = (i: number, name: string, rot: string, left: number, top: number, pattern: 'waves' | 'rings' | 'mesh') => (
    <View key={name} style={{ position: 'absolute', left, top, transform: [{ rotate: rot }], borderRadius: 16, overflow: 'hidden' }}>
      <CardFace color={CARD_COLORS[i % CARD_COLORS.length]!} pattern={pattern} width={cw} height={ch}>
        <View style={{ flex: 1, padding: 14, justifyContent: 'flex-end' }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: CARD_COLORS[i % CARD_COLORS.length]!.ink }}>{name}</Text>
        </View>
      </CardFace>
    </View>
  );
  return (
    <View style={{ width: w, height: ch + 64 }}>
      {face(4, 'Travel card', '-7deg', 0, 6, 'rings')}
      {face(7, 'Shopping card', '5deg', w - cw - 4, 30, 'mesh')}
      {face(0, 'Everyday card', '0deg', (w - cw) / 2, 54, 'waves')}
    </View>
  );
}

function Plan({ w }: { w: number }) {
  const { p } = useTheme();
  const rows: { icon: IconName; tint: Tone; name: string; pct: number }[] = [
    { icon: 'groceries', tint: 'green', name: 'Groceries', pct: 62 },
    { icon: 'dining', tint: 'orange', name: 'Eating out', pct: 91 },
    { icon: 'fuel', tint: 'blue', name: 'Fuel', pct: 34 },
  ];
  return (
    <Panel w={w} pad={14} style={{ gap: 14 }}>
      {rows.map((r) => (
        <View key={r.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Dot icon={r.icon} tint={r.tint} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: p.text }}>{r.name}</Text>
              <Text style={{ fontSize: 12, color: r.pct > 85 ? p.neg : p.sub }}>{r.pct}%</Text>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: p.track, overflow: 'hidden' }}>
              <View style={{ width: `${r.pct}%`, height: 6, backgroundColor: r.pct > 85 ? p.neg : p.accent }} />
            </View>
          </View>
        </View>
      ))}
    </Panel>
  );
}

function Grow({ w }: { w: number }) {
  const { p } = useTheme();
  const cw = w - 28;
  const ch = 96;
  const pts = [0.82, 0.74, 0.78, 0.6, 0.64, 0.46, 0.4, 0.24, 0.16].map((y, i, a) => [(i / (a.length - 1)) * cw, y * ch] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1]!;
  return (
    <Panel w={w} pad={14}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: p.sub }}>NET WORTH</Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text style={{ fontSize: 24, fontWeight: '800', color: p.text }}>3,84,500</Text>
        <Text style={{ fontSize: 13, fontWeight: '700', color: p.pos }}>+12.4%</Text>
      </View>
      <Svg width={cw} height={ch}>
        <Defs>
          <LinearGradient id="tourGrow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={p.accent} stopOpacity={0.3} />
            <Stop offset="1" stopColor={p.accent} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={`${line} L${cw} ${ch} L0 ${ch} Z`} fill="url(#tourGrow)" />
        <Path d={line} stroke={p.accent} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={last[0] - 3} cy={last[1]} r={4.5} fill={p.accent} />
      </Svg>
    </Panel>
  );
}

function Markets({ w }: { w: number }) {
  const { p } = useTheme();
  const rows: { icon: IconName; tint: Tone; name: string; value: string }[] = [
    { icon: 'transfer', tint: 'blue', name: 'AED 1', value: 'Rs 24.49' },
    { icon: 'metal', tint: 'orange', name: 'Gold 24K · 10 g', value: 'AED 4,971' },
    { icon: 'metal', tint: 'gray', name: 'Silver · 10 g', value: 'AED 61' },
    { icon: 'insights', tint: 'green', name: 'RELIANCE', value: '+1.20%' },
  ];
  return (
    <View style={{ width: w, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Panel w={w * 0.78} pad={12} style={{ borderTopLeftRadius: 4, borderBottomLeftRadius: 4, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: p.pos }} />
          <Text style={{ fontSize: 11, fontWeight: '700', color: p.sub }}>MARKETS · LIVE</Text>
        </View>
        {rows.map((r) => (
          <View key={r.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Dot icon={r.icon} tint={r.tint} size={26} />
            <Text style={{ flex: 1, fontSize: 12, fontWeight: '600', color: p.text }}>{r.name}</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: r.value.startsWith('+') ? p.pos : p.text }}>{r.value}</Text>
          </View>
        ))}
      </Panel>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Icon name="chevron" size={22} color={p.accent} width={2.6} />
        <Text style={{ fontSize: 10, fontWeight: '700', color: p.accent }}>SWIPE</Text>
      </View>
    </View>
  );
}

function Widgets({ w }: { w: number }) {
  const { p } = useTheme();
  const cell = (w - 16 - 3 * 10) / 4;
  const app = (k: number) => <View key={k} style={{ width: cell, height: cell, borderRadius: cell * 0.28, backgroundColor: p.fill }} />;
  return (
    <View style={{ width: w, padding: 8, borderRadius: 22, borderWidth: 1.5, borderColor: p.line, gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1, padding: 10, borderRadius: 16, backgroundColor: p.hero[1], gap: 2 }}>
          <Text style={{ fontSize: 9, fontWeight: '700', color: p.onHero, opacity: 0.7 }}>SPENT TODAY</Text>
          <Text style={{ fontSize: 18, fontWeight: '800', color: p.onHero }}>AED 86</Text>
          <Text style={{ fontSize: 10, color: p.onHero, opacity: 0.8 }}>Safe: AED 142</Text>
        </View>
        <View style={{ flex: 1, padding: 10, borderRadius: 16, backgroundColor: p.card, borderWidth: 1, borderColor: p.line, gap: 2 }}>
          <Text style={{ fontSize: 9, fontWeight: '700', color: p.sub }}>CARDS</Text>
          <Text style={{ fontSize: 18, fontWeight: '800', color: p.text }}>12,400</Text>
          <Text style={{ fontSize: 10, color: p.sub }}>left · due 20 Dec</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>{[0, 1, 2, 3].map(app)}</View>
    </View>
  );
}

function Safe({ size }: { size: number }) {
  const { p } = useTheme();
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size, borderWidth: 1.5, borderColor: p.accent, opacity: 0.2 }} />
      <View style={{ width: size * 0.62, height: size * 0.62, borderRadius: size, backgroundColor: p.card, borderWidth: 1, borderColor: p.line, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="fingerprint" size={size * 0.3} color={p.accent} width={1.8} />
      </View>
      <View style={{ position: 'absolute', right: size * 0.06, bottom: size * 0.1 }}>
        <Dot icon="backup" tint="blue" size={size * 0.22} />
      </View>
      <View style={{ position: 'absolute', left: size * 0.04, top: size * 0.12 }}>
        <Dot icon="lock" tint="green" size={size * 0.2} />
      </View>
    </View>
  );
}

export function TourArt({ id, width }: { id: ArtId; width: number }) {
  const w = Math.min(width, 320);
  switch (id) {
    case 'welcome':
      return <Welcome size={Math.min(w, 230)} />;
    case 'capture':
      return <Capture w={w} />;
    case 'home':
      return <Home w={w} />;
    case 'dock':
      return <Dock w={w} />;
    case 'cards':
      return <Cards w={w} />;
    case 'plan':
      return <Plan w={w} />;
    case 'grow':
      return <Grow w={w} />;
    case 'markets':
      return <Markets w={w} />;
    case 'widgets':
      return <Widgets w={w} />;
    case 'safe':
      return <Safe size={Math.min(w, 220)} />;
  }
}
