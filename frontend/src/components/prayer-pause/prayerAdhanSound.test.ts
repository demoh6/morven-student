import { afterEach, describe, expect, it, vi } from 'vitest';

describe('Prayer Adhan audio autoplay handling', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('unlocks after a gesture and plays the bundled clip at 12% volume', async () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const pause = vi.fn();
    const player = {
      preload: '', volume: 1, muted: false, currentTime: 0,
      play, pause, ontimeupdate: null,
    };
    const AudioMock = vi.fn(() => player);
    vi.stubGlobal('Audio', AudioMock);
    vi.resetModules();
    const { preparePrayerAdhanAudio, playPrayerAdhanOpening } = await import('./prayerAdhanSound');

    preparePrayerAdhanAudio();
    playPrayerAdhanOpening();
    expect(play).not.toHaveBeenCalled();

    document.dispatchEvent(new Event('pointerdown'));
    expect(AudioMock).toHaveBeenCalledWith('/audio/adhan-opening-takbirs.mp3');
    expect(play).toHaveBeenCalledTimes(1);
    expect(player.muted).toBe(true);
    await Promise.resolve();
    await Promise.resolve();

    playPrayerAdhanOpening();
    expect(play).toHaveBeenCalledTimes(2);
    expect(player.volume).toBe(0.12);
    expect(player.muted).toBe(false);
  });
});
