import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { CardColor, CardPattern } from '../lib/card-look';

/** The pattern laid over a card's colour, drawn on a 340 × 200 board and stretched to the card. */
function Pattern({ kind, ink }: { kind: CardPattern; ink: string }) {
  if (kind === 'waves')
    return (
      <G opacity={0.16} fill="none" stroke={ink} strokeWidth={1.4}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <Path key={i} d={`M-10 ${120 + i * 14}C70 ${80 + i * 14} 150 ${170 + i * 14} 350 ${90 + i * 14}`} />
        ))}
      </G>
    );
  if (kind === 'rings')
    return (
      <G opacity={0.15} fill="none" stroke={ink} strokeWidth={1.4}>
        {[40, 70, 100, 130, 160].map((r) => (
          <Circle key={r} cx={330} cy={-10} r={r} />
        ))}
      </G>
    );
  if (kind === 'lines')
    return (
      <G opacity={0.1} stroke={ink} strokeWidth={10}>
        {Array.from({ length: 14 }, (_, i) => (
          <Path key={i} d={`M${i * 34 - 120} 210L${i * 34 + 40} -10`} />
        ))}
      </G>
    );
  if (kind === 'dots')
    return (
      <G opacity={0.16} fill={ink}>
        {Array.from({ length: 12 * 7 }, (_, i) => {
          const x = (i % 12) * 30 + 10;
          const y = Math.floor(i / 12) * 30 + 10;
          return <Circle key={i} cx={x} cy={y} r={1.2 + (x / 340) * 2.2} />;
        })}
      </G>
    );
  if (kind === 'mesh')
    return (
      <>
        <Defs>
          <RadialGradient id="cardGlowA" cx="0.85" cy="0.15" r="0.6">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="cardGlowB" cx="0.1" cy="1" r="0.7">
            <Stop offset="0" stopColor="#000000" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={340} height={200} fill="url(#cardGlowA)" />
        <Rect x={0} y={0} width={340} height={200} fill="url(#cardGlowB)" />
      </>
    );
  return null;
}

/** A credit card face: gradient, pattern, a chip and a contactless mark, with the card's own words on top. */
export function CardFace({ color, pattern, width, height, children, dim }: { color: CardColor; pattern: CardPattern; width: number; height: number; children?: ReactNode; dim?: boolean }) {
  const id = `card-${color.id}`;
  return (
    <View style={{ width, height, borderRadius: 18, overflow: 'hidden', opacity: dim ? 0.72 : 1 }}>
      <Svg width={width} height={height} viewBox="0 0 340 200" preserveAspectRatio="none" style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color.from} />
            <Stop offset="1" stopColor={color.to} />
          </LinearGradient>
          <LinearGradient id="cardSheen" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.14} />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
          <LinearGradient id="cardChip" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#F6E3A1" />
            <Stop offset="0.5" stopColor="#D9A93A" />
            <Stop offset="1" stopColor="#B8862B" />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={340} height={200} fill={`url(#${id})`} />
        <Pattern kind={pattern} ink={color.ink} />
        <Rect x={0} y={0} width={340} height={200} fill="url(#cardSheen)" />
      </Svg>
      {/* chip and contactless mark on the right, clear of the amount, kept round whatever the card's width */}
      <Svg width={64} height={40} viewBox="0 0 64 40" style={{ position: 'absolute', right: 14, top: height / 2 - 26 }}>
        <Rect x={0} y={4} width={38} height={28} rx={6} fill="url(#cardChip)" />
        <Path d="M0 18h12M26 18h12M12 4v28M26 4v28M12 13h14M12 23h14" stroke="#8A6212" strokeOpacity={0.55} strokeWidth={1} fill="none" />
        <G fill="none" stroke={color.ink} strokeOpacity={0.75} strokeWidth={1.8} strokeLinecap="round">
          <Path d="M47 11a10 10 0 0 1 0 14" />
          <Path d="M52 7a16 16 0 0 1 0 22" />
          <Path d="M57 3a22 22 0 0 1 0 30" />
        </G>
      </Svg>
      <View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>{children}</View>
    </View>
  );
}
