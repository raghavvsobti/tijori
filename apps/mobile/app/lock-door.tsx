import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../components/text';
import { Icon, NavLink, SheetScreen } from '../components/ui';
import { LockView, playOpen } from '../lib/app-lock';
import { useAppState } from '../lib/app-state';
import { LOCK_DOORS, LOCK_DOOR_KEY, lockDoor, type LockDoorId } from '../lib/lock-look';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';

// Each door is drawn at a phone's size and shown small, so the picture is the real door and not a drawing of it.
const FULL = { width: 360, height: 720 };
const SCALE = 0.4;

/** One door, small. Choosing it plays its opening once, then it stands locked again. */
function DoorCard({ id, name, line, chosen, onChoose }: { id: LockDoorId; name: string; line: string; chosen: boolean; onChoose: () => void }) {
  const { p } = useTheme();
  const open = useRef(new Animated.Value(0)).current;
  const [state, setState] = useState<'locked' | 'opening' | 'open'>('locked');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const play = () => {
    onChoose();
    if (state !== 'locked') return;
    setState('opening');
    playOpen(open, () => {
      setState('open');
      timer.current = setTimeout(() => setState('locked'), 900);
    });
  };
  return (
    <Pressable testID={`lockDoor.${id}`} onPress={play} accessibilityRole="radio" accessibilityState={{ selected: chosen }} accessibilityLabel={`${name}. ${line}`} style={{ flex: 1, minWidth: 150, maxWidth: 220, gap: 10 }}>
      <View style={{ alignSelf: 'center', width: FULL.width * SCALE + 6, height: FULL.height * SCALE + 6, borderRadius: 18, borderWidth: 3, borderColor: chosen ? p.accent : 'transparent' }}>
        <View style={{ width: FULL.width * SCALE, height: FULL.height * SCALE, borderRadius: 15, overflow: 'hidden', backgroundColor: p.bg }}>
          {/* what stands behind the door */}
          <View style={{ padding: 14, gap: 8 }}>
            <View style={{ width: 54, height: 8, borderRadius: 4, backgroundColor: p.sep }} />
            <View style={{ height: 46, borderRadius: 10, backgroundColor: p.card }} />
            <View style={{ height: 30, borderRadius: 10, backgroundColor: p.card }} />
            <View style={{ height: 30, borderRadius: 10, backgroundColor: p.card }} />
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: FULL.width, height: FULL.height, transformOrigin: 'left top', transform: [{ scale: SCALE }] }}>
            {state !== 'open' ? <LockView still door={id} size={FULL} failed={false} canUnlock onUnlock={() => undefined} open={state === 'opening' ? open : undefined} /> : null}
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
        {chosen ? <Icon name="check" size={15} color={p.accent} /> : null}
        <Text style={{ fontSize: 15, fontWeight: '700', color: p.text }}>{name}</Text>
      </View>
      <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, textAlign: 'center' }}>{line}</Text>
    </Pressable>
  );
}

/** Pick the door Tijori locks behind. */
export default function LockDoorChooser() {
  const { p } = useTheme();
  const router = useRouter();
  const { settings } = useAppState();
  const [saved, setSaved] = usePersisted<string>(settings, LOCK_DOOR_KEY, 'wheel');
  const chosen = lockDoor(saved);
  return (
    <SheetScreen testID="lockDoor.screen" title="Door design" left={<NavLink label="Done" onPress={() => router.back()} testID="lockDoor.close" />}>
      <Text style={{ fontSize: 15, lineHeight: 22, color: p.text, paddingHorizontal: 4 }}>Tap a door to choose it and watch it open. It follows your theme.</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 18, paddingVertical: 14 }}>
        {LOCK_DOORS.map((d) => (
          <DoorCard key={d.id} id={d.id} name={d.name} line={d.line} chosen={chosen === d.id} onChoose={() => setSaved(d.id)} />
        ))}
      </View>
    </SheetScreen>
  );
}
