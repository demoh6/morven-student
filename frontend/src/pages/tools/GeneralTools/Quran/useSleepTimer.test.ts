import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatSleepRemaining,
  useSleepTimer,
} from '@/pages/tools/GeneralTools/Quran/useSleepTimer';

describe('useSleepTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats remaining time as m:ss', () => {
    expect(formatSleepRemaining(5 * 60_000)).toBe('5:00');
    expect(formatSleepRemaining(61_000)).toBe('1:01');
    expect(formatSleepRemaining(1_000)).toBe('0:01');
    expect(formatSleepRemaining(0)).toBe('0:00');
  });

  it('counts down and pauses once when the timer expires', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useSleepTimer(onExpire));

    expect(result.current.active).toBe(false);

    act(() => result.current.start(5));
    expect(result.current.active).toBe(true);
    expect(result.current.remainingLabel).toBe('5:00');

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current.remainingLabel).toBe('4:00');

    act(() => {
      vi.advanceTimersByTime(4 * 60_000);
    });

    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(result.current.active).toBe(false);
    expect(result.current.remainingLabel).toBeNull();
  });

  it('does not fire after being cancelled', () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useSleepTimer(onExpire));

    act(() => result.current.start(5));
    act(() => result.current.cancel());
    act(() => {
      vi.advanceTimersByTime(10 * 60_000);
    });

    expect(onExpire).not.toHaveBeenCalled();
    expect(result.current.active).toBe(false);
  });

  it('cleans its interval up on unmount', () => {
    const onExpire = vi.fn();
    const { result, unmount } = renderHook(() => useSleepTimer(onExpire));

    act(() => result.current.start(5));
    unmount();

    act(() => {
      vi.advanceTimersByTime(10 * 60_000);
    });

    expect(onExpire).not.toHaveBeenCalled();
  });
});
