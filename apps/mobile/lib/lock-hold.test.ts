import { describe, expect, it } from 'vitest';
import { closeWhenLocked, doorShutting } from './lock-hold';

describe('sheets close when the door shuts', () => {
  it('closes every open sheet, and none that has gone', () => {
    const log: string[] = [];
    const offDrawer = closeWhenLocked(() => log.push('drawer'));
    closeWhenLocked(() => log.push('picker'));
    doorShutting();
    expect(log).toEqual(['drawer', 'picker']);
    offDrawer();
    doorShutting();
    expect(log).toEqual(['drawer', 'picker', 'picker']);
  });
  it('a sheet that takes itself off while closing does not upset the rest', () => {
    const log: string[] = [];
    const off = closeWhenLocked(() => {
      log.push('a');
      off();
    });
    closeWhenLocked(() => log.push('b'));
    doorShutting();
    expect(log).toEqual(['a', 'b']);
  });
});
