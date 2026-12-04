import type { Surah } from '@/pages/tools/GeneralTools/Quran/quran';

/**
 * Pure playback-order helpers for the Quran player.
 *
 * Keeping the selection logic here makes the behaviour of shuffle/repeat/
 * stop-after-current easy to reason about (and test) without touching the
 * shared audio element.
 */

/** The sequential next surah, or null when the current surah is the last one. */
export function pickNextSurah(
  surahs: Surah[],
  current: Surah | null,
): Surah | null {
  if (!current || surahs.length === 0) return null;

  const index = surahs.findIndex((surah) => surah.id === current.id);
  if (index === -1) return null;

  return surahs[index + 1] ?? null;
}

/**
 * Pick a random surah, never the current one while other surahs are available.
 * `random` is injectable so the behaviour can be tested deterministically.
 */
export function pickShuffledSurah(
  surahs: Surah[],
  current: Surah | null,
  random: () => number = Math.random,
): Surah | null {
  if (surahs.length === 0) return null;

  const candidates = current
    ? surahs.filter((surah) => surah.id !== current.id)
    : surahs;

  // Only one surah exists — replay it instead of returning nothing.
  if (candidates.length === 0) return current;

  const index = Math.min(
    candidates.length - 1,
    Math.max(0, Math.floor(random() * candidates.length)),
  );

  return candidates[index];
}
