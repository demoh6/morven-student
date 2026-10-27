import { afterEach, describe, expect, it, vi } from 'vitest';

const { playOpening } = vi.hoisted(() => ({ playOpening: vi.fn() }));

vi.mock('./prayerAdhanSound', () => ({
  playPrayerAdhanOpening: playOpening,
  preparePrayerAdhanAudio: vi.fn(),
}));

import { evaluate, stopPrayerScheduler } from './prayerScheduler';
import { getPrayerTimesForInstant } from './prayerTimes';
import { usePrayerPauseStore } from './prayerPauseStore';

describe('prayer Adhan notification', () => {
  afterEach(() => {
    stopPrayerScheduler();
    vi.useRealTimers();
    playOpening.mockClear();
    usePrayerPauseStore.setState({
      status: 'normal', activePrayerId: null, activeWindowId: null,
      activeStart: null, activeEnd: null,
    });
  });

  it('plays once when evaluation reaches a prayer start, despite repeated evaluations', () => {
    vi.useFakeTimers();
    const schedule = getPrayerTimesForInstant(new Date('2091-02-03T12:00:00Z'));
    const prayer = schedule.prayers[0];
    vi.setSystemTime(prayer.at);

    evaluate();
    evaluate();

    expect(playOpening).toHaveBeenCalledTimes(1);
    expect(usePrayerPauseStore.getState().activeStart).toBe(prayer.at.getTime());
  });
});
