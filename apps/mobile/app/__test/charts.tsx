import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Donut, LegendRow } from '../../components/charts';
import { Card } from '../../components/ui';
import { isTestMode } from '../../lib/test-mode';
import { tone, useTheme, type Tone } from '../../lib/theme';

const PARTS: { label: string; minor: number; tone: Tone }[] = [
  { label: 'Rent', minor: 370000, tone: 'blue' },
  { label: 'Subscriptions', minor: 34161, tone: 'red' },
  { label: 'Fuel', minor: 15730, tone: 'orange' },
  { label: 'Dining', minor: 8870, tone: 'teal' },
  { label: 'Transport', minor: 5300, tone: 'green' },
  { label: 'Laundry', minor: 3500, tone: 'purple' },
];

/** Test builds only: a donut with its legend, to check picking and the space round a picked slice. */
export default function TestCharts() {
  const { p } = useTheme();
  const [pick, setPick] = useState(-1);
  if (!isTestMode()) return <Redirect href="/" />;
  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <Card testID="charts.card" style={{ padding: 16, gap: 8 }}>
        <View style={{ alignItems: 'center' }}>
          <Donut testID="charts.donut" parts={PARTS.map((x) => ({ minor: x.minor, tone: x.tone, label: x.label }))} size={188} stroke={24} selected={pick} onSelect={setPick} />
        </View>
        {PARTS.map((x, i) => (
          <LegendRow key={x.label} testID={`charts.row.${i}`} color={tone(p, x.tone).fg} label={x.label} share={`${Math.round((x.minor / 437561) * 100)}%`} value={`AED ${(x.minor / 100).toFixed(2)}`} picked={pick} on={i} onPick={setPick} />
        ))}
      </Card>
    </ScrollView>
  );
}
