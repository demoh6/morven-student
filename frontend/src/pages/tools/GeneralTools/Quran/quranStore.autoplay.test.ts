import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';

const mocks = vi.hoisted(() => ({
  getCachedAudioUrl: vi.fn<(reciterId: string, surahId: number) => Promise<string | null>>(),
}));

vi.mock('@/pages/tools/GeneralTools/Quran/quranDownloads', () => ({
  getCachedAudioUrl: mocks.getCachedAudioUrl,
  audioUrl: (server: string, surahId: number) =>
    `${server.endsWith('/') ? server : `${server}/`}${String(surahId).padStart(3, '0')}.mp3`,
}));

type Listener = () => void;

class FakeAudio {
  static instances: FakeAudio[] = [];

  src = '';
  currentTime = 0;
  duration = Number.NaN;
  preload = '';
  volume = 1;
  paused = true;

  private listeners = new Map<string, Set<Listener>>();

  play = vi.fn(async () => {
    this.paused = false;
    this.emit('play');
  });

  pause = vi.fn(() => {
    this.paused = true;
    this.emit('pause');
  });

  load = vi.fn();

  removeAttribute = vi.fn((name: string) => {
    if (name === 'src') this.src = '';
  });

  constructor() {
    FakeAudio.instances.push(this);
  }

  addEventListener(type: string, listener: Listener) {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  emit(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }

  reset() {
    this.play.mockClear();
    this.pause.mockClear();
    this.load.mockClear();
    this.removeAttribute.mockClear();
    this.src = '';
    this.currentTime = 0;
    this.duration = Number.NaN;
    this.paused = true;
    this.volume = 1;
  }
}

type QuranStoreModule = typeof import('@/pages/tools/GeneralTools/Quran/quranStore');

let useQuranStore: QuranStoreModule['useQuranStore'];
let audio: FakeAudio;

const reciter: Reciter = {
  id: '5',
  name: 'أحمد العجمي',
  style: '',
  server: 'https://cdn.mp3quran.net/audio/ahmad-ajmi/r1/',
};

const surahs: Surah[] = [
  { id: 1, name: 'الفاتحة' },
  { id: 2, name: 'البقرة' },
  { id: 3, name: 'آل عمران' },
];

async function flushAsyncSource(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

beforeAll(async () => {
  vi.stubGlobal('Audio', FakeAudio);
  ({ useQuranStore } = await import(
    '@/pages/tools/GeneralTools/Quran/quranStore'
  ));

  // Creates the single shared Audio element used by the store.
  useQuranStore.getState().setVolume(0.8);
  audio = FakeAudio.instances[0];
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  audio.reset();
  mocks.getCachedAudioUrl.mockReset();
  mocks.getCachedAudioUrl.mockResolvedValue(null);

  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    value: true,
  });

  useQuranStore.setState({
    currentReciter: reciter,
    currentSurah: surahs[0],
    surahs,
    isPlaying: true,
    currentTime: 42,
    duration: 100,
    shuffle: false,
    repeatCurrent: false,
    stopAfterCurrent: false,
  });

  // Pretend a source is already loaded so repeat/stop paths do not reload it.
  audio.src = 'https://cdn.mp3quran.net/audio/ahmad-ajmi/r1/001.mp3';
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    value: true,
  });
});

describe('automatic Quran playback progression', () => {
  it('plays the next surah in order and keeps the selected reciter', async () => {
    audio.emit('ended');
    await flushAsyncSource();

    const state = useQuranStore.getState();

    expect(state.currentSurah).toMatchObject({ id: 2, name: 'البقرة' });
    expect(state.currentReciter).toBe(reciter);
    expect(state.isPlaying).toBe(true);
    expect(state.currentTime).toBe(0);
    expect(mocks.getCachedAudioUrl).toHaveBeenCalledWith('5', 2);
    expect(mocks.getCachedAudioUrl).toHaveBeenCalledTimes(1);
    expect(audio.src).toBe(
      'https://cdn.mp3quran.net/audio/ahmad-ajmi/r1/002.mp3',
    );
    // One completion means one new playback request.
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.load).toHaveBeenCalledTimes(1);
  });

  it('starts automatic progression even if the player already reports paused', async () => {
    // Some browsers emit `pause` around the natural end of playback. Automatic
    // progression must not depend on the previous isPlaying flag.
    useQuranStore.setState({ isPlaying: false });

    audio.emit('ended');
    await flushAsyncSource();

    const state = useQuranStore.getState();
    expect(state.currentSurah?.id).toBe(2);
    expect(state.isPlaying).toBe(true);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('keeps manual selections paused when the user was not playing', async () => {
    useQuranStore.setState({ isPlaying: false });

    useQuranStore.getState().setSurah(surahs[1]);
    await flushAsyncSource();

    expect(useQuranStore.getState().currentSurah?.id).toBe(2);
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('picks another random surah in shuffle mode', async () => {
    useQuranStore.setState({ shuffle: true });
    vi.spyOn(Math, 'random').mockReturnValue(0.99);

    audio.emit('ended');
    await flushAsyncSource();

    const state = useQuranStore.getState();
    expect(state.currentSurah).toMatchObject({ id: 3, name: 'آل عمران' });
    expect(state.currentReciter).toBe(reciter);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('replays the current surah in repeat mode', async () => {
    useQuranStore.setState({ repeatCurrent: true, currentTime: 100 });

    audio.emit('ended');
    await flushAsyncSource();

    const state = useQuranStore.getState();
    expect(state.currentSurah?.id).toBe(1);
    expect(state.currentTime).toBe(0);
    expect(audio.currentTime).toBe(0);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('stops at the end of the current surah when stop-after is active', async () => {
    useQuranStore.setState({ stopAfterCurrent: true });

    audio.emit('ended');
    await flushAsyncSource();

    const state = useQuranStore.getState();
    expect(state.currentSurah?.id).toBe(1);
    expect(state.isPlaying).toBe(false);
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('gives stop-after precedence over repeat and shuffle', async () => {
    useQuranStore.setState({
      stopAfterCurrent: true,
      repeatCurrent: true,
      shuffle: true,
    });

    audio.emit('ended');
    await flushAsyncSource();

    expect(useQuranStore.getState().currentSurah?.id).toBe(1);
    expect(useQuranStore.getState().isPlaying).toBe(false);
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('gives repeat precedence over shuffle', async () => {
    useQuranStore.setState({ repeatCurrent: true, shuffle: true });
    vi.spyOn(Math, 'random').mockReturnValue(0.99);

    audio.emit('ended');
    await flushAsyncSource();

    expect(useQuranStore.getState().currentSurah?.id).toBe(1);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('stops after Al-Nas without restarting the Quran', async () => {
    const lastSurah: Surah = { id: 114, name: 'الناس' };
    useQuranStore.setState({
      currentSurah: lastSurah,
      surahs: [...surahs, lastSurah],
    });

    audio.emit('ended');
    await flushAsyncSource();

    const state = useQuranStore.getState();
    expect(state.currentSurah).toEqual(lastSurah);
    expect(state.isPlaying).toBe(false);
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('plays the next surah from local storage when it is downloaded', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
    });
    mocks.getCachedAudioUrl.mockImplementation(async (_reciterId, surahId) =>
      surahId === 2 ? 'blob:morven-quran-2' : null,
    );

    audio.emit('ended');
    await flushAsyncSource();

    const state = useQuranStore.getState();
    expect(state.currentSurah?.id).toBe(2);
    expect(state.currentReciter).toBe(reciter);
    expect(audio.src).toBe('blob:morven-quran-2');
    expect(audio.play).toHaveBeenCalledTimes(1);
  });
});
