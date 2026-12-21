import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const { startScheduler, getDebugState, playAdhan } = vi.hoisted(() => ({
  startScheduler: vi.fn(),
  getDebugState: vi.fn(() => ({})),
  playAdhan: vi.fn(),
}));

vi.mock('./prayerScheduler', () => ({
  startPrayerScheduler: startScheduler,
  getSchedulerDebugState: getDebugState,
}));
vi.mock('./prayerAdhanSound', () => ({ playPrayerAdhanOpening: playAdhan }));
vi.mock('./PrayerPauseOverlay', () => ({ PrayerPauseOverlay: () => null }));

import { PrayerPauseHost } from './PrayerPauseHost';

describe('PrayerPauseHost development audio test hook', () => {
  afterEach(() => {
    cleanup();
    delete (window as Window & { __morvenTestPrayerAdhan?: () => void }).__morvenTestPrayerAdhan;
    startScheduler.mockClear();
    playAdhan.mockClear();
  });

  it('exposes the configured playback function in development and removes it on unmount', () => {
    const { unmount } = render(<PrayerPauseHost />);
    const testPlayback = (window as Window & { __morvenTestPrayerAdhan?: () => void }).__morvenTestPrayerAdhan;

    expect(startScheduler).toHaveBeenCalledOnce();
    expect(testPlayback).toBe(playAdhan);
    testPlayback?.();
    expect(playAdhan).toHaveBeenCalledOnce();

    unmount();
    expect((window as Window & { __morvenTestPrayerAdhan?: () => void }).__morvenTestPrayerAdhan).toBeUndefined();
  });
});
