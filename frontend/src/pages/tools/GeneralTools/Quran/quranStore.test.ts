import { afterEach, describe, expect, it } from 'vitest';
import { useQuranStore } from '@/pages/tools/GeneralTools/Quran/quranStore';

describe('quranStore playback modes', () => {
  afterEach(() => {
    useQuranStore.setState({
      shuffle: false,
      repeatCurrent: false,
      stopAfterCurrent: false,
      surahs: [],
    });
  });

  it('toggles shuffle and repeat independently', () => {
    useQuranStore.getState().toggleShuffle();
    expect(useQuranStore.getState().shuffle).toBe(true);

    useQuranStore.getState().toggleRepeatCurrent();
    expect(useQuranStore.getState().repeatCurrent).toBe(true);
    expect(useQuranStore.getState().shuffle).toBe(true);

    useQuranStore.getState().toggleShuffle();
    expect(useQuranStore.getState().shuffle).toBe(false);
    expect(useQuranStore.getState().repeatCurrent).toBe(true);
  });

  it('toggles stop-after-current independently', () => {
    useQuranStore.getState().toggleShuffle();
    useQuranStore.getState().toggleStopAfterCurrent();

    expect(useQuranStore.getState().stopAfterCurrent).toBe(true);
    expect(useQuranStore.getState().shuffle).toBe(true);

    useQuranStore.getState().toggleStopAfterCurrent();
    expect(useQuranStore.getState().stopAfterCurrent).toBe(false);
  });

  it('stores the surah queue used by automatic progression', () => {
    const surahs = [
      { id: 1, name: 'الفاتحة' },
      { id: 2, name: 'البقرة' },
    ];

    useQuranStore.getState().setSurahs(surahs);
    expect(useQuranStore.getState().surahs).toEqual(surahs);
  });
});
