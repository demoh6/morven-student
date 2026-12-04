import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';

const { addNotification } = vi.hoisted(() => ({ addNotification: vi.fn() }));

vi.mock('@/store/useAppStore', () => ({
  useAppStore: { getState: () => ({ addNotification }) },
}));

import {
  initialQuranBulkDownload,
  useQuranDownloadStore,
} from '@/pages/tools/GeneralTools/Quran/useQuranDownloadStore';

class FakeCache {
  store = new Map<string, Response>();

  async keys(): Promise<Array<{ url: string }>> {
    return [...this.store.keys()].map((url) => ({ url }));
  }

  async match(key: string | { url: string }): Promise<Response | undefined> {
    return this.store.get(typeof key === 'string' ? key : key.url);
  }

  async put(key: string | { url: string }, response: Response): Promise<void> {
    this.store.set(typeof key === 'string' ? key : key.url, response);
  }

  async delete(key: string | { url: string }): Promise<boolean> {
    return this.store.delete(typeof key === 'string' ? key : key.url);
  }
}

function okResponse(bytes: Uint8Array): Response {
  const headers = new Map<string, string>([
    ['content-type', 'audio/mpeg'],
    ['content-length', String(bytes.length)],
  ]);
  return {
    ok: true,
    headers: { get: (key: string) => headers.get(key.toLowerCase()) ?? null },
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
    arrayBuffer: async () => bytes.buffer,
  } as unknown as Response;
}

const reciter: Reciter = {
  id: '5',
  name: 'أحمد العجمي',
  style: '',
  server: 'https://cdn.mp3quran.net/audio/ahmad-ajmi/r1/',
};

const surah: Surah = { id: 1, name: 'الفاتحة' };

const surahs: Surah[] = [
  { id: 1, name: 'الفاتحة' },
  { id: 2, name: 'البقرة' },
  { id: 3, name: 'آل عمران' },
];

let cache: FakeCache;

beforeEach(() => {
  cache = new FakeCache();
  vi.stubGlobal('caches', { open: async () => cache });
  localStorage.clear();
  addNotification.mockClear();
  useQuranDownloadStore.setState({
    ready: true,
    downloaded: {},
    busy: {},
    progress: {},
    bulk: { ...initialQuranBulkDownload },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useQuranDownloadStore', () => {
  it('downloads a surah and marks it downloaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse(new Uint8Array([1, 2, 3]))));

    await useQuranDownloadStore.getState().download(reciter, surah);

    const state = useQuranDownloadStore.getState();
    expect(state.downloaded['5:1']).toBe(true);
    expect(state.busy['5:1']).toBe(false);
    expect(addNotification).toHaveBeenCalledWith(
      expect.stringContaining('تم تحميل'),
      'success',
    );
  });

  it('prevents duplicate downloads of the same surah while in progress', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse(new Uint8Array([1, 2, 3])));
    vi.stubGlobal('fetch', fetchMock);

    await Promise.all([
      useQuranDownloadStore.getState().download(reciter, surah),
      useQuranDownloadStore.getState().download(reciter, surah),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not download a surah that is already cached', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    useQuranDownloadStore.setState({ downloaded: { '5:1': true } });
    await useQuranDownloadStore.getState().download(reciter, surah);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports insufficient storage without marking the surah downloaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse(new Uint8Array([1, 2, 3]))));
    vi.spyOn(cache, 'put').mockRejectedValue(
      new DOMException('quota exceeded', 'QuotaExceededError'),
    );

    await useQuranDownloadStore.getState().download(reciter, surah);

    const state = useQuranDownloadStore.getState();
    expect(state.downloaded['5:1']).toBeUndefined();
    expect(addNotification).toHaveBeenCalledWith(
      expect.stringContaining('مساحة'),
      'error',
      expect.any(Number),
    );
  });

  it('reports a failed download for network errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    await useQuranDownloadStore.getState().download(reciter, surah);

    expect(useQuranDownloadStore.getState().downloaded['5:1']).toBeUndefined();
    expect(addNotification).toHaveBeenCalledWith(
      expect.stringContaining('فشل'),
      'error',
    );
  });

  it('removes a downloaded surah from state and cache', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse(new Uint8Array([1, 2, 3]))));
    await useQuranDownloadStore.getState().download(reciter, surah);

    await useQuranDownloadStore.getState().remove('5', 1);

    expect(useQuranDownloadStore.getState().downloaded['5:1']).toBeUndefined();
    expect(cache.store.size).toBe(0);
  });

  it('downloads the entire Quran sequentially and reports overall progress', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => okResponse(new Uint8Array([1, 2, 3])));
    vi.stubGlobal('fetch', fetchMock);

    await useQuranDownloadStore.getState().downloadAll(reciter, surahs);

    const state = useQuranDownloadStore.getState();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(state.bulk).toMatchObject({
      active: false,
      total: 3,
      completed: 3,
      failed: 0,
    });
    expect(state.downloaded['5:1']).toBe(true);
    expect(state.downloaded['5:2']).toBe(true);
    expect(state.downloaded['5:3']).toBe(true);
    expect(addNotification).toHaveBeenCalledWith(
      expect.stringContaining('تم تحميل القرآن الكريم'),
      'success',
      expect.any(Number),
    );
  });

  it('resumes an incomplete full-Quran download without re-fetching completed surahs', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async (url: string) => {
        if (url.endsWith('/002.mp3')) throw new Error('network down');
        return okResponse(new Uint8Array([1, 2, 3]));
      });
    vi.stubGlobal('fetch', fetchMock);

    await useQuranDownloadStore.getState().downloadAll(reciter, surahs);

    expect(useQuranDownloadStore.getState().bulk).toMatchObject({
      active: false,
      completed: 2,
      failed: 1,
    });
    expect(addNotification).toHaveBeenCalledWith(
      expect.stringContaining('تعذّر تحميل'),
      'warning',
      expect.any(Number),
    );

    fetchMock.mockImplementation(async () =>
      okResponse(new Uint8Array([1, 2, 3])),
    );

    await useQuranDownloadStore.getState().downloadAll(reciter, surahs);

    // Only the previously failed surah is fetched on the retry.
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(useQuranDownloadStore.getState().bulk).toMatchObject({
      active: false,
      completed: 3,
      failed: 0,
    });
    expect(useQuranDownloadStore.getState().downloaded['5:2']).toBe(true);
  });

  it('stops a full-Quran download safely when cancelled', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => {
      useQuranDownloadStore.getState().cancelDownloadAll();
      return okResponse(new Uint8Array([1, 2, 3]));
    });
    vi.stubGlobal('fetch', fetchMock);

    await useQuranDownloadStore.getState().downloadAll(reciter, surahs);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useQuranDownloadStore.getState().bulk).toMatchObject({
      active: false,
      cancelled: true,
    });
    expect(useQuranDownloadStore.getState().downloaded['5:2']).toBeUndefined();
    expect(addNotification).toHaveBeenCalledWith(
      expect.stringContaining('تم إيقاف'),
      'info',
    );
  });

  it('removes all downloads and clears the download state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(okResponse(new Uint8Array([1, 2, 3]))),
    );
    await useQuranDownloadStore.getState().downloadAll(reciter, surahs);

    const ok = await useQuranDownloadStore.getState().removeAll();

    expect(ok).toBe(true);
    expect(useQuranDownloadStore.getState().downloaded).toEqual({});
    expect(cache.store.size).toBe(0);
    expect(addNotification).toHaveBeenCalledWith(
      expect.stringContaining('جميع'),
      'success',
    );
  });

  it('keeps a download when its deletion fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(okResponse(new Uint8Array([1, 2, 3]))),
    );
    await useQuranDownloadStore.getState().download(reciter, surah);

    vi.spyOn(cache, 'delete').mockRejectedValue(new Error('delete failed'));

    const ok = await useQuranDownloadStore.getState().remove('5', 1);

    expect(ok).toBe(false);
    expect(useQuranDownloadStore.getState().downloaded['5:1']).toBe(true);
    expect(addNotification).toHaveBeenCalledWith(
      expect.stringContaining('تعذّر حذف'),
      'error',
    );
  });

  it('re-syncs stored downloads when a bulk deletion fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(okResponse(new Uint8Array([1, 2, 3]))),
    );
    await useQuranDownloadStore.getState().download(reciter, surah);

    vi.spyOn(cache, 'delete').mockRejectedValue(new Error('delete failed'));

    const ok = await useQuranDownloadStore.getState().removeAll();

    expect(ok).toBe(false);
    expect(useQuranDownloadStore.getState().downloaded['5:1']).toBe(true);
    expect(addNotification).toHaveBeenCalledWith(
      expect.stringContaining('جميع'),
      'error',
    );
  });
});
