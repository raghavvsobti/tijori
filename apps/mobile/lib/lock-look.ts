/** How the lock screen dresses for each theme: what hangs in the air while it stands locked, and the colour of the light that pours out when it opens. */
export interface LockLook {
  /** What drifts over the locked door. */
  air: 'dust' | 'snow' | 'embers' | 'sparkle' | 'stars';
  /** The halo behind the mark, as `r,g,b`. */
  halo: string;
  /** The flood of light out of the open safe, centre to edge. */
  flood: [string, string, string, string];
  /** Rays and the ring of light. */
  ray: string;
  /** The specks carried out on the light, and their glow. */
  mote: string;
  moteGlow: string;
  /** The line of light down the opening edge. */
  seam: string;
  /** Short words under the title, in the theme's own voice. */
  line: string;
}

const GOLD: LockLook = {
  air: 'dust',
  halo: '255,220,140',
  flood: ['rgba(255,250,228,1)', 'rgba(250,224,150,0.92)', 'rgba(217,169,58,0.6)', 'rgba(120,84,14,0.35)'],
  ray: 'rgba(255,244,205,0.5)',
  mote: '#FFF8DC',
  moteGlow: 'rgba(255,226,150,0.35)',
  seam: '#FFE9A8',
  line: 'Touch the wheel. Fingerprint, face or PIN.',
};

const LOOKS: Record<string, LockLook> = {
  christmas: {
    air: 'snow',
    halo: '190,232,255',
    flood: ['rgba(255,255,255,1)', 'rgba(214,240,255,0.92)', 'rgba(140,200,236,0.6)', 'rgba(40,96,120,0.35)'],
    ray: 'rgba(226,246,255,0.5)',
    mote: '#FFFFFF',
    moteGlow: 'rgba(190,232,255,0.4)',
    seam: '#D8F1FF',
    line: 'Frozen shut. Touch the wheel to thaw it.',
  },
  diwali: {
    air: 'embers',
    halo: '255,170,80',
    flood: ['rgba(255,246,220,1)', 'rgba(255,200,110,0.92)', 'rgba(240,130,40,0.6)', 'rgba(130,40,20,0.35)'],
    ray: 'rgba(255,214,150,0.5)',
    mote: '#FFE2A0',
    moteGlow: 'rgba(255,150,60,0.45)',
    seam: '#FFC872',
    line: 'Lamps are lit. Touch the wheel.',
  },
  newyear: {
    air: 'sparkle',
    halo: '255,214,110',
    flood: ['rgba(255,252,236,1)', 'rgba(255,226,140,0.92)', 'rgba(242,182,50,0.6)', 'rgba(60,44,8,0.4)'],
    ray: 'rgba(255,238,180,0.55)',
    mote: '#FFF3C4',
    moteGlow: 'rgba(255,214,110,0.45)',
    seam: '#FFE08A',
    line: 'A new year inside. Touch the wheel.',
  },
  eid: {
    air: 'stars',
    halo: '160,240,210',
    flood: ['rgba(250,255,244,1)', 'rgba(200,240,200,0.9)', 'rgba(212,175,55,0.55)', 'rgba(15,90,74,0.4)'],
    ray: 'rgba(230,250,220,0.5)',
    mote: '#FFF6D0',
    moteGlow: 'rgba(212,175,55,0.45)',
    seam: '#F3E3A0',
    line: 'Under the new moon. Touch the wheel.',
  },
};

export function lockLook(design: string): LockLook {
  return LOOKS[design] ?? GOLD;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The clock on the locked door: "9:07", "PM" and "Friday, 11 December", from the phone's own time. */
export function lockClock(d: Date): { time: string; half: 'AM' | 'PM'; date: string } {
  const h = d.getHours();
  return { time: `${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')}`, half: h < 12 ? 'AM' : 'PM', date: `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}` };
}

export const LOCK_AFTER_KEY = 'lockAfter';
export const BLOCK_SHOTS_KEY = 'blockShots';
/** How long Tijori may sit in the background before it locks again, in seconds. */
export const LOCK_AFTER = [0, 60, 300] as const;
export type LockAfter = (typeof LOCK_AFTER)[number];

export function lockAfterLabel(sec: number): string {
  return sec <= 0 ? 'Right away' : sec < 120 ? '1 minute' : `${Math.round(sec / 60)} minutes`;
}

/** The next choice in the list, going round. */
export function nextLockAfter(sec: number): LockAfter {
  const i = LOCK_AFTER.indexOf(sec as LockAfter);
  return LOCK_AFTER[(i + 1) % LOCK_AFTER.length]!;
}

/** Coming back to the app: lock when it was away at least `afterSec`. A clock that went backwards locks too. */
export function shouldLock(leftAtMs: number | null, nowMs: number, afterSec: number): boolean {
  if (leftAtMs === null) return false;
  const away = nowMs - leftAtMs;
  return afterSec <= 0 || away < 0 || away >= afterSec * 1000;
}

export const LOCK_DOOR_KEY = 'lockDoor';
/** The doors Tijori can lock behind. New designs are added to this list, and the chooser in Settings picks them up. */
export const LOCK_DOORS = [
  { id: 'wheel', name: 'Vault wheel', line: 'A round dial and a brass wheel. The door swings open on its hinges.' },
  { id: 'slide', name: 'Strongroom', line: 'Number drums tell the time, then spell OPEN. The door rolls away to the left.' },
] as const;
export type LockDoorId = (typeof LOCK_DOORS)[number]['id'];

/** The saved door, or the first one when nothing or something unknown is saved. */
export function lockDoor(saved: string | null | undefined): LockDoorId {
  return LOCK_DOORS.find((d) => d.id === saved)?.id ?? 'wheel';
}

/** What the four number drums show while locked: the clock's digits, with a blank drum before a one-digit hour. */
export function drumFaces(time: string): [string, string, string, string] {
  const d = time.replace(':', '').padStart(4, ' ').slice(-4);
  return [d[0]!, d[1]!, d[2]!, d[3]!];
}

/** The small line above the title, by the hour on the phone's clock. */
export function greet(hour: number): string {
  if (hour < 5) return 'Up late';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 22) return 'Good evening';
  return 'Good night';
}
