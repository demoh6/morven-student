import { create } from 'zustand';
import { useAppStore } from '@/store/useAppStore';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';
import {
  QuotaError,
  downloadKey,
  downloadSurah,
  downloadsSupported,
  listDownloadedKeys,
  removeAllDownloads,
  removeDownload,
} from '@/pages/tools/GeneralTools/Quran/quranDownloads';

export interface QuranBulkDownload {
  active: boolean;
  reciterId: string | null;
  total: number;
  completed: number;
  failed: number;
  currentSurahId: number | null;
  cancelled: boolean;
}

export const initialQuranBulkDownload: QuranBulkDownload = {
  active: false,
  reciterId: null,
  total: 0,
  completed: 0,
  failed: 0,
  currentSurahId: null,
  cancelled: false,
};

interface QuranDownloadState {
  ready: boolean;
  downloaded: Record<string, boolean>;
  busy: Record<string, boolean>;
  progress: Record<string, number>;
  bulk: QuranBulkDownload;

  init: () => Promise<void>;
  download: (reciter: Reciter, surah: Surah) => Promise<void>;
  downloadAll: (reciter: Reciter, surahs: Surah[]) => Promise<void>;
  cancelDownloadAll: () => void;
  remove: (reciterId: string, surahId: number) => Promise<boolean>;
  removeAll: () => Promise<boolean>;
  isDownloaded: (reciterId: string, surahId: number) => boolean;
  getProgress: (reciterId: string, surahId: number) => number;
}

function notify(message: string, type: 'success' | 'info' | 'warning' | 'error', duration?: number) {
  if (duration === undefined) {
    useAppStore.getState().addNotification(message, type);
  } else {
    useAppStore.getState().addNotification(message, type, duration);
  }
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

let initPromise: Promise<void> | null = null;
// Controller for the in-flight "download entire Quran" run. Individual surah
// downloads keep their existing behaviour (no signal).
let activeBulkAbort: AbortController | null = null;

export const useQuranDownloadStore = create<QuranDownloadState>((set, get) => {
  interface RunDownloadOptions {
    notifySuccess?: boolean;
    signal?: AbortSignal;
  }

  /**
   * Shared download path for single and bulk downloads. Returns true when the
   * surah is available offline afterwards. Bulk downloads stay quiet so 114
   * success notifications are never emitted; failures are summarised at the end.
   */
  async function runDownload(
    reciter: Reciter,
    surah: Surah,
    { notifySuccess = true, signal }: RunDownloadOptions = {},
  ): Promise<boolean> {
    if (!downloadsSupported()) {
      if (notifySuccess) notify('التحميل غير مدعوم في هذا المتصفح', 'error');
      return false;
    }

    const key = downloadKey(reciter.id, surah.id);

    // Duplicate-download prevention: ignore while in progress or once present.
    if (get().busy[key] || get().downloaded[key]) return false;

    set((s) => ({
      busy: { ...s.busy, [key]: true },
      progress: { ...s.progress, [key]: 0 },
    }));

    let lastReported = -1;

    try {
      await downloadSurah(
        reciter,
        surah,
        (ratio) => {
          // Throttle UI updates to whole-percent steps.
          const percent = Math.floor(ratio * 100);
          if (percent === lastReported) return;
          lastReported = percent;
          set((s) => ({ progress: { ...s.progress, [key]: ratio } }));
        },
        signal,
      );

      set((s) => ({
        downloaded: { ...s.downloaded, [key]: true },
        busy: { ...s.busy, [key]: false },
        progress: { ...s.progress, [key]: 1 },
      }));

      if (notifySuccess) {
        notify(`تم تحميل سورة ${surah.name} للاستماع دون اتصال`, 'success');
      }

      return true;
    } catch (error) {
      set((s) => ({
        busy: { ...s.busy, [key]: false },
        progress: { ...s.progress, [key]: 0 },
      }));

      if (notifySuccess && !isAbortError(error)) {
        if (error instanceof QuotaError) {
          notify('لا توجد مساحة كافية في المتصفح لتحميل هذه السورة', 'error', 5000);
        } else {
          notify('فشل تحميل السورة، حاول مرة أخرى', 'error');
        }
      }

      return false;
    }
  }

  /**
   * Reconcile the in-memory download map with the files actually present in
   * Cache Storage. Used after partial bulk deletions so the UI/offline state
   * always reflects reality.
   */
  async function syncDownloaded(): Promise<void> {
    const keys = await listDownloadedKeys();
    const downloaded: Record<string, boolean> = {};
    for (const key of keys) downloaded[key] = true;
    set({ downloaded });
  }

  return {
    ready: false,
    downloaded: {},
    busy: {},
    progress: {},
    bulk: { ...initialQuranBulkDownload },

    init: () => {
      if (initPromise) return initPromise;

      initPromise = (async () => {
        try {
          await syncDownloaded();
        } catch {
          /* cache unavailable — keep an empty map */
        } finally {
          set({ ready: true });
        }
      })();

      return initPromise;
    },

    download: async (reciter, surah) => {
      if (get().bulk.active && get().bulk.reciterId === reciter.id) {
        notify('يوجد تحميل جماعي قيد التنفيذ، انتظر حتى ينتهي', 'info');
        return;
      }

      await runDownload(reciter, surah);
    },

    downloadAll: async (reciter, surahs) => {
      if (!downloadsSupported()) {
        notify('التحميل غير مدعوم في هذا المتصفح', 'error');
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        notify('يتطلب تحميل القرآن الكريم اتصالاً بالإنترنت', 'warning');
        return;
      }

      if (get().bulk.active) {
        notify('يوجد تحميل جماعي قيد التنفيذ بالفعل', 'info');
        return;
      }

      if (surahs.length === 0) {
        notify('لا توجد سور لتحميلها', 'warning');
        return;
      }

      // Make sure already-downloaded files are recognised before deciding what
      // to fetch, so re-running a cancelled/failed queue resumes where it left.
      if (!get().ready) await get().init();

      const controller = new AbortController();
      activeBulkAbort = controller;

      set({
        bulk: {
          active: true,
          reciterId: reciter.id,
          total: surahs.length,
          completed: 0,
          failed: 0,
          currentSurahId: null,
          cancelled: false,
        },
      });

      for (const surah of surahs) {
        if (get().bulk.cancelled || controller.signal.aborted) break;

        const key = downloadKey(reciter.id, surah.id);

        if (get().downloaded[key]) {
          set((s) => ({
            bulk: { ...s.bulk, completed: s.bulk.completed + 1 },
          }));
          continue;
        }

        set((s) => ({
          bulk: { ...s.bulk, currentSurahId: surah.id },
        }));

        const ok = await runDownload(reciter, surah, {
          notifySuccess: false,
          signal: controller.signal,
        });

        if (get().bulk.cancelled || controller.signal.aborted) break;

        // A concurrent single-surah download can make runDownload return false
        // even though the file is now safely cached; count that as success.
        const available = ok || Boolean(get().downloaded[key]);

        set((s) => ({
          bulk: {
            ...s.bulk,
            completed: s.bulk.completed + (available ? 1 : 0),
            failed: s.bulk.failed + (available ? 0 : 1),
            currentSurahId: null,
          },
        }));
      }

      const final = get().bulk;
      const cancelled = final.cancelled || controller.signal.aborted;
      const completed = final.completed;
      const failed = final.failed;

      set((s) => ({
        bulk: { ...s.bulk, active: false, currentSurahId: null },
      }));

      if (activeBulkAbort === controller) activeBulkAbort = null;

      if (cancelled) {
        notify('تم إيقاف تحميل القرآن الكريم', 'info');
      } else if (failed === 0) {
        notify(
          `تم تحميل القرآن الكريم كاملاً (${completed} سورة)`,
          'success',
          5000,
        );
      } else if (completed > 0) {
        notify(
          `تم تحميل ${completed} من ${final.total} سورة، وتعذّر تحميل ${failed}`,
          'warning',
          6000,
        );
      } else {
        notify(
          'فشل تحميل القرآن الكريم، تحقق من الاتصال وحاول مرة أخرى',
          'error',
          6000,
        );
      }
    },

    cancelDownloadAll: () => {
      if (!get().bulk.active) return;

      activeBulkAbort?.abort();
      set((s) => ({ bulk: { ...s.bulk, cancelled: true } }));
    },

    remove: async (reciterId, surahId) => {
      const key = downloadKey(reciterId, surahId);

      if (get().busy[key]) {
        notify('انتظر اكتمال التحميل قبل حذفه', 'info');
        return false;
      }

      try {
        await removeDownload(reciterId, surahId);
      } catch {
        notify('تعذّر حذف التحميل، حاول مرة أخرى', 'error');
        return false;
      }

      set((s) => {
        const downloaded = { ...s.downloaded };
        delete downloaded[key];
        const progress = { ...s.progress };
        delete progress[key];
        return { downloaded, progress };
      });

      notify('تم حذف التحميل', 'info');
      return true;
    },

    removeAll: async () => {
      if (get().bulk.active || Object.values(get().busy).some(Boolean)) {
        notify('انتظر اكتمال التحميل قبل حذف التحميلات', 'info');
        return false;
      }

      try {
        await removeAllDownloads();
      } catch {
        // A partial failure can leave some files behind; re-sync so the UI and
        // offline state match what is actually still stored.
        try {
          await syncDownloaded();
        } catch {
          /* ignore — the error notification below is enough */
        }
        notify('تعذّر حذف جميع التحميلات، حاول مرة أخرى', 'error');
        return false;
      }

      set({ downloaded: {}, progress: {} });
      notify('تم حذف جميع تحميلات القرآن الكريم', 'success');
      return true;
    },

    isDownloaded: (reciterId, surahId) =>
      Boolean(get().downloaded[downloadKey(reciterId, surahId)]),

    getProgress: (reciterId, surahId) =>
      get().progress[downloadKey(reciterId, surahId)] ?? 0,
  };
});
