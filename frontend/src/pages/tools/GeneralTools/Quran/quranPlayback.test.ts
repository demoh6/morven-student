import { describe, expect, it } from 'vitest';
import type { Surah } from '@/pages/tools/GeneralTools/Quran/quran';
import {
  pickNextSurah,
  pickShuffledSurah,
} from '@/pages/tools/GeneralTools/Quran/quranPlayback';

const surahs: Surah[] = [
  { id: 1, name: 'الفاتحة' },
  { id: 2, name: 'البقرة' },
  { id: 3, name: 'آل عمران' },
];

describe('quranPlayback', () => {
  describe('pickNextSurah', () => {
    it('returns the following surah in normal order', () => {
      expect(pickNextSurah(surahs, surahs[1])).toEqual(surahs[2]);
    });

    it('returns null at the end of the list', () => {
      expect(pickNextSurah(surahs, surahs[2])).toBeNull();
    });

    it('returns null without a current surah', () => {
      expect(pickNextSurah(surahs, null)).toBeNull();
    });
  });

  describe('pickShuffledSurah', () => {
    it('never immediately repeats the current surah when others exist', () => {
      for (let i = 0; i < 20; i += 1) {
        const picked = pickShuffledSurah(surahs, surahs[0]);
        expect(picked).not.toBeNull();
        expect(picked!.id).not.toBe(1);
      }
    });

    it('covers all other surahs using the injected random source', () => {
      expect(pickShuffledSurah(surahs, surahs[0], () => 0)).toEqual(surahs[1]);
      expect(pickShuffledSurah(surahs, surahs[0], () => 0.99)).toEqual(surahs[2]);
    });

    it('replays the only available surah', () => {
      const only = [surahs[0]];
      expect(pickShuffledSurah(only, surahs[0])).toEqual(surahs[0]);
    });

    it('starts from the whole list when nothing is playing', () => {
      expect(pickShuffledSurah(surahs, null, () => 0)).toEqual(surahs[0]);
    });
  });
});
