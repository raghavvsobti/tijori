import { describe, expect, it } from 'vitest';
import { lockAfterLabel, lockClock, lockLook, nextLockAfter, shouldLock, LOCK_DOORS, drumFaces, greet, lockDoor } from './lock-look';
import { frostFern, icicles, snowflake } from './weather';

describe('lockLook', () => {
  it('gives each festive theme its own air and the rest brass dust', () => {
    expect(lockLook('christmas').air).toBe('snow');
    expect(lockLook('diwali').air).toBe('embers');
    expect(lockLook('newyear').air).toBe('sparkle');
    expect(lockLook('eid').air).toBe('stars');
    expect(lockLook('safegreen').air).toBe('dust');
    expect(lockLook('nothing').air).toBe('dust');
  });
});

describe('snow and ice shapes', () => {
  it('draws a crystal with six arms, more lines with more detail', () => {
    const count = (d: string) => d.split('M').length - 1;
    expect(count(snowflake(0, 0, 10, 0, 0))).toBe(6);
    expect(count(snowflake(0, 0, 10, 0, 1))).toBe(6 + 12);
    expect(count(snowflake(0, 0, 10, 0, 2))).toBe(6 + 24 + 1);
    expect(snowflake(5, 5, 10, 0, 0)).toContain('L15 5');
    expect(snowflake(0, 0, 10)).not.toContain('NaN');
  });
  it('grows the same frost for the same seed, inside its reach', () => {
    const a = frostFern(100, 0, Math.PI / 2, 4);
    expect(a).toBe(frostFern(100, 0, Math.PI / 2, 4));
    expect(a).not.toBe(frostFern(100, 0, Math.PI / 2, 5));
    expect(a).not.toContain('NaN');
    const nums = a.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.max(...nums.map(Math.abs))).toBeLessThan(140);
  });
  it('hangs icicles the whole way across', () => {
    const d = icicles(300, 2);
    expect(d.startsWith('M0 0H300V2')).toBe(true);
    expect(d.endsWith('L0 2Z')).toBe(true);
    expect(d).not.toContain('NaN');
  });
});

describe('lockClock', () => {
  it('reads the time on a 12 hour dial', () => {
    expect(lockClock(new Date(2026, 11, 11, 21, 7))).toEqual({ time: '9:07', half: 'PM', date: 'Friday, 11 December' });
    expect(lockClock(new Date(2026, 0, 1, 0, 30))).toEqual({ time: '12:30', half: 'AM', date: 'Thursday, 1 January' });
    expect(lockClock(new Date(2026, 5, 2, 12, 0)).time).toBe('12:00');
    expect(lockClock(new Date(2026, 5, 2, 12, 0)).half).toBe('PM');
  });
});

describe('lock delay', () => {
  it('locks right away by default, and after the wait otherwise', () => {
    expect(shouldLock(null, 5000, 60)).toBe(false);
    expect(shouldLock(1000, 2000, 0)).toBe(true);
    expect(shouldLock(1000, 30_000, 60)).toBe(false);
    expect(shouldLock(1000, 61_000, 60)).toBe(true);
    expect(shouldLock(90_000, 1000, 300)).toBe(true);
  });
  it('names and cycles the choices', () => {
    expect([0, 60, 300].map(lockAfterLabel)).toEqual(['Right away', '1 minute', '5 minutes']);
    expect(nextLockAfter(0)).toBe(60);
    expect(nextLockAfter(300)).toBe(0);
    expect(nextLockAfter(7)).toBe(0);
  });
});

describe('the door designs', () => {
  it('keeps the vault wheel first and unknown choices fall back to it', () => {
    expect(LOCK_DOORS[0].id).toBe('wheel');
    expect(lockDoor(null)).toBe('wheel');
    expect(lockDoor('')).toBe('wheel');
    expect(lockDoor('a door from a newer app')).toBe('wheel');
    expect(lockDoor('slide')).toBe('slide');
    expect(new Set(LOCK_DOORS.map((d) => d.id)).size).toBe(LOCK_DOORS.length);
  });
  it('puts the clock on four drums', () => {
    expect(drumFaces('12:07')).toEqual(['1', '2', '0', '7']);
    expect(drumFaces('9:07')).toEqual([' ', '9', '0', '7']);
    expect(drumFaces('')).toEqual([' ', ' ', ' ', ' ']);
  });
  it('greets by the hour', () => {
    expect([greet(2), greet(9), greet(13), greet(19), greet(23)]).toEqual(['Up late', 'Good morning', 'Good afternoon', 'Good evening', 'Good night']);
  });
});
