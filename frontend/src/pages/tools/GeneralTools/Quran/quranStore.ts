import { create } from 'zustand';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';
import { audioUrl, getCachedAudioUrl } from '@/pages/tools/GeneralTools/Quran/quranDownloads';
import { pickNextSurah, pickShuffledSurah } from '@/pages/tools/GeneralTools/Quran/quranPlayback';
import { useAppStore } from '@/store/useAppStore';
import { OFFLINE_NOTICE_DURATION_MS } from '@/hooks/useOnlineStatus';

let _audio: HTMLAudioElement | null = null;

// Object URL for the currently loaded cached (offline) audio blob. Owned by
// this module and revoked whenever the source changes.
let _objectUrl: string | null = null;
// Guards against out-of-order async source resolution when the user rapidly
// switches surah/reciter.
let _sourceToken = 0;

function releaseObjectUrl(): void {
  if (_objectUrl) {
    try {
      URL.revokeObjectURL(_objectUrl);
    } catch {
      /* ignore */
    }
    _objectUrl = null;
  }
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Resolve the audio source for a reciter/surah pair: prefer the downloaded
 * (offline) copy and fall back to the remote URL. Never attempts a network
 * request for a surah that is not downloaded while offline.
 */
async function applyAudioSource(
  reciter: Reciter,
  surah: Surah,
  autoplay: boolean,
): Promise<void> {
  const token = ++_sourceToken;
  const audio = initAudio();

  let cachedUrl: string | null = null;
  try {
    cachedUrl = await getCachedAudioUrl(reciter.id, surah.id);
  } catch {
    cachedUrl = null;
  }

  // A newer source request superseded this one; discard the stale URL.
  if (token !== _sourceToken) {
    if (cachedUrl) {
      try {
        URL.revokeObjectURL(cachedUrl);
      } catch {
        /* ignore */
      }
    }
    return;
  }

  if (!cachedUrl && isOffline()) {
    releaseObjectUrl();
    audio.removeAttribute('src');
    audio.load();
    useAppStore
      .getState()
      .addNotification(
        'هذه السورة غير محمّلة، حمّلها أولاً للاستماع دون اتصال',
        'warning',
        OFFLINE_NOTICE_DURATION_MS,
      );
    return;
  }

  releaseObjectUrl();

  if (cachedUrl) {
    _objectUrl = cachedUrl;
    audio.src = cachedUrl;
  } else {
    audio.src = audioUrl(reciter.server, surah.id);
  }

  audio.load();

  if (autoplay) {
    audio.play().catch(() => {});
  }
}

/** Fallback for audio that ended naturally, keeping currentTime in sync. */
function replayCurrent(reciter: Reciter, surah: Surah): void {
  const audio = initAudio();
  useQuranStore.setState({ currentTime: 0 });
  audio.currentTime = 0;
  audio.play().catch(() => {});
  // If the source was released for any reason (e.g. a failed load), rebuild it.
  if (!audio.src || audio.src === window.location.href) {
    void applyAudioSource(reciter, surah, true);
  }
}

function initAudio(): HTMLAudioElement {
  if (_audio) return _audio;

  _audio = new Audio();
  _audio.preload = 'metadata';

  _audio.addEventListener('timeupdate', () => {
    const store = useQuranStore.getState();
    if (_audio) {
      store._setCurrentTime(_audio.currentTime);
    }
  });

  _audio.addEventListener('loadedmetadata', () => {
    const store = useQuranStore.getState();
    if (_audio && isFinite(_audio.duration)) {
      store._setDuration(_audio.duration);
    }
  });

  _audio.addEventListener('ended', () => {
    const state = useQuranStore.getState();

    // Stop-after-current wins over every other mode: the user explicitly
    // asked playback not to continue past this surah.
    if (state.stopAfterCurrent) {
      useQuranStore.setState({ isPlaying: false });
      return;
    }

    if (state.repeatCurrent && state.currentSurah && state.currentReciter) {
      replayCurrent(state.currentReciter, state.currentSurah);
      return;
    }

    const next = state.shuffle
      ? pickShuffledSurah(state.surahs, state.currentSurah)
      : pickNextSurah(state.surahs, state.currentSurah);

    if (next && state.currentReciter) {
      // Automatic progression must always start the next surah, even if the
      // browser reported a pause alongside `ended`. The reciter is preserved.
      state.setSurah(next, { autoplay: true });
      return;
    }

    useQuranStore.setState({ isPlaying: false });
  });

  _audio.addEventListener('play', () => {
    useQuranStore.setState({ isPlaying: true });
  });

  _audio.addEventListener('pause', () => {
    useQuranStore.setState({ isPlaying: false });
  });

  return _audio;
}

interface QuranStore {
  currentReciter: Reciter | null;
  currentSurah: Surah | null;
  surahs: Surah[];
  isPlaying: boolean;
  volume: number;
  duration: number;
  currentTime: number;

  shuffle: boolean;
  repeatCurrent: boolean;
  stopAfterCurrent: boolean;

  setReciter: (reciter: Reciter) => void;
  setSurah: (surah: Surah, options?: { autoplay?: boolean }) => void;
  setSurahs: (surahs: Surah[]) => void;
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  setVolume: (volume: number) => void;

  toggleShuffle: () => void;
  toggleRepeatCurrent: () => void;
  toggleStopAfterCurrent: () => void;

  _setCurrentTime: (time: number) => void;
  _setDuration: (duration: number) => void;
}

export const useQuranStore = create<QuranStore>((set, get) => ({
  currentReciter: null,
  currentSurah: null,
  surahs: [],
  isPlaying: false,
  volume: 0.8,
  duration: 0,
  currentTime: 0,

  shuffle: false,
  repeatCurrent: false,
  stopAfterCurrent: false,

  setReciter: (reciter) => {
    set({ currentReciter: reciter });

    if (get().currentSurah) {
      get().setSurah(get().currentSurah!);
    }
  },

  setSurah: (surah, options) => {
    const state = get();
    const autoplay = options?.autoplay ?? state.isPlaying;

    set({ currentSurah: surah, currentTime: 0, duration: 0 });

    if (!state.currentReciter) return;

    void applyAudioSource(state.currentReciter, surah, autoplay);
  },

  setSurahs: (surahs) => {
    set({ surahs });
  },

  play: () => {
    const audio = initAudio();
    const state = get();

    if (!state.currentSurah || !state.currentReciter) return;

    const hasSource =
      Boolean(audio.src) && audio.src !== window.location.href;

    if (!hasSource) {
      void applyAudioSource(state.currentReciter, state.currentSurah, true);
      return;
    }

    audio.play().catch(() => {});
  },

  pause: () => {
    const audio = initAudio();
    audio.pause();
  },

  seek: (time) => {
    const audio = initAudio();
    audio.currentTime = time;
    set({ currentTime: time });
  },

  setVolume: (volume) => {
    const audio = initAudio();
    audio.volume = volume;
    set({ volume });
  },

  // All three playback modes are independent toggles. When more than one is
  // active the ended handler applies a fixed precedence so the result is still
  // predictable: stop-after-current > repeat-current > shuffle/next.
  toggleShuffle: () => {
    set((state) => ({ shuffle: !state.shuffle }));
  },

  toggleRepeatCurrent: () => {
    set((state) => ({ repeatCurrent: !state.repeatCurrent }));
  },

  toggleStopAfterCurrent: () => {
    set((state) => ({ stopAfterCurrent: !state.stopAfterCurrent }));
  },

  _setCurrentTime: (time) => {
    set({ currentTime: time });
  },

  _setDuration: (duration) => {
    set({ duration });
  },
}));
