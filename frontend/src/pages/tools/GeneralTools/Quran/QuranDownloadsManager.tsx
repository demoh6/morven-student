import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FileAudio,
  HardDrive,
  Inbox,
  Loader2,
  Trash2,
} from 'lucide-react';

import { Button } from '@/components/UI/Button';
import { Modal } from '@/components/UI/Modal';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';
import {
  type StoredAudioDownload,
  formatAudioSize,
  listStoredDownloads,
} from '@/pages/tools/GeneralTools/Quran/quranDownloads';
import { useQuranDownloadStore } from '@/pages/tools/GeneralTools/Quran/useQuranDownloadStore';

interface QuranDownloadsManagerProps {
  open: boolean;
  onClose: () => void;
  reciters: Reciter[];
  surahs: Surah[];
}

type PendingDelete =
  | { type: 'one'; key: string; reciterId: string; surahId: number; label: string }
  | { type: 'all' };

/**
 * Manage the Quran audio files that are actually stored in Cache Storage.
 *
 * The list is always built from the cache (not the in-memory flags) so it
 * reflects what is genuinely available offline, including files downloaded in
 * a previous session or before the current reciter list was loaded.
 */
export function QuranDownloadsManager({
  open,
  onClose,
  reciters,
  surahs,
}: QuranDownloadsManagerProps) {
  const remove = useQuranDownloadStore((s) => s.remove);
  const removeAll = useQuranDownloadStore((s) => s.removeAll);
  const bulkActive = useQuranDownloadStore((s) => s.bulk.active);

  const [items, setItems] = useState<StoredAudioDownload[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingDelete | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const reciterNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const reciter of reciters) map.set(reciter.id, reciter.name);
    return map;
  }, [reciters]);

  const surahNames = useMemo(() => {
    const map = new Map<number, string>();
    for (const surah of surahs) map.set(surah.id, surah.name);
    return map;
  }, [surahs]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const stored = await listStoredDownloads();
      setItems(stored);
    } catch {
      setLoadError('تعذّر قراءة التحميلات من التخزين المحلي. حاول مرة أخرى.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setPending(null);
    setActionError(null);
  }, [open]);

  // Reload whenever the dialog opens and again when an in-flight whole-Quran
  // download finishes, so newly stored files appear without reopening it.
  useEffect(() => {
    if (!open || bulkActive) return;
    void load();
  }, [open, bulkActive, load]);

  const totalSize = items.reduce((sum, item) => sum + item.size, 0);
  const busy = deletingKey !== null || deletingAll;

  const surahLabel = (item: StoredAudioDownload) =>
    item.surahName ?? surahNames.get(item.surahId) ?? `رقم ${item.surahId}`;

  const reciterLabel = (item: StoredAudioDownload) =>
    item.reciterName ?? reciterNames.get(item.reciterId) ?? `القارئ ${item.reciterId}`;

  const requestDelete = (item: StoredAudioDownload) => {
    setActionError(null);
    setPending({
      type: 'one',
      key: item.key,
      reciterId: item.reciterId,
      surahId: item.surahId,
      label: surahLabel(item),
    });
  };

  const confirmDelete = async () => {
    if (!pending || busy) return;

    setActionError(null);

    if (pending.type === 'all') {
      setDeletingAll(true);
      const ok = await removeAll();
      setDeletingAll(false);
      setPending(null);

      if (ok) {
        setItems([]);
      } else {
        setActionError('تعذّر حذف جميع التحميلات. قد تكون بعض الملفات ما زالت محفوظة.');
        await load();
      }
      return;
    }

    setDeletingKey(pending.key);
    const ok = await remove(pending.reciterId, pending.surahId);
    setDeletingKey(null);

    if (ok) {
      setItems((current) => current.filter((item) => item.key !== pending.key));
      setPending(null);
    } else {
      setActionError('تعذّر حذف هذه السورة. حاول مرة أخرى.');
      setPending(null);
      await load();
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="إدارة التحميلات"
      description="السور المتاحة للاستماع إليها دون اتصال بالإنترنت."
      size="lg"
    >
      <div className="space-y-4">
        {/* Storage summary */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-light-border bg-light-hover/60 px-3 py-2.5 dark:border-dark-border dark:bg-dark-surface">
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
              <FileAudio className="h-3.5 w-3.5" />
              السور المحمّلة
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-gray-900 dark:text-white">
              {items.length}
            </p>
          </div>
          <div className="rounded-xl border border-light-border bg-light-hover/60 px-3 py-2.5 dark:border-dark-border dark:bg-dark-surface">
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
              <HardDrive className="h-3.5 w-3.5" />
              المساحة المستخدمة
            </p>
            <p className="mt-1 text-lg font-bold tabular-nums text-gray-900 dark:text-white">
              {formatAudioSize(totalSize)}
            </p>
          </div>
        </div>

        {bulkActive ? (
          <div className="flex items-center gap-2 rounded-xl border border-primary-200 bg-primary-50 px-3 py-2.5 text-xs text-primary-700 dark:border-primary-500/30 dark:bg-primary-900/20 dark:text-primary-300">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            يوجد تحميل قيد التنفيذ — ستظهر السور الجديدة هنا بعد اكتمالها.
          </div>
        ) : null}

        {loadError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-900/20 dark:text-red-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex-1">
              <p>{loadError}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-1 font-semibold underline underline-offset-2"
              >
                إعادة المحاولة
              </button>
            </div>
          </div>
        ) : null}

        {actionError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-900/20 dark:text-amber-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1">{actionError}</p>
          </div>
        ) : null}

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-sm text-gray-500 dark:text-gray-400">
            <Loader2 className="h-6 w-6 animate-spin text-primary-500" />
            جارٍ قراءة الملفات المحمّلة…
          </div>
        ) : items.length === 0 && !loadError ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-light-border px-4 py-10 text-center dark:border-dark-border">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-50 text-primary-500 dark:bg-primary-900/25 dark:text-primary-400">
              <Inbox className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
              لا توجد سور محمّلة
            </p>
            <p className="mt-1 max-w-xs text-xs text-gray-500 dark:text-gray-400">
              حمّل السورة الحالية أو القرآن كاملاً من قائمة التحميل، وستظهر الملفات هنا.
            </p>
          </div>
        ) : (
          <ul className="max-h-[45vh] space-y-1.5 overflow-y-auto pe-0.5">
            {items.map((item) => {
              const label = surahLabel(item);
              const isDeleting = deletingKey === item.key;

              return (
                <li
                  key={item.key}
                  className="flex items-center gap-3 rounded-xl border border-light-border bg-white px-3 py-2.5 dark:border-dark-border dark:bg-dark-card"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600 dark:bg-primary-900/25 dark:text-primary-400">
                    <FileAudio className="h-4 w-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="truncate text-sm font-semibold text-gray-800 dark:text-gray-100">
                        سورة {label}
                      </p>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-900/25 dark:text-emerald-300">
                        <Check className="h-3 w-3" />
                        متاحة دون اتصال
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-gray-500 dark:text-gray-400">
                      {reciterLabel(item)}
                      <span className="mx-1.5 text-gray-300 dark:text-gray-600">·</span>
                      <span className="tabular-nums">{formatAudioSize(item.size)}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => requestDelete(item)}
                    disabled={busy}
                    aria-label={`حذف سورة ${label}`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 outline-none transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-red-900/20 dark:hover:text-red-400"
                  >
                    {isDeleting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {pending ? (
          <div
            role="alertdialog"
            aria-label="تأكيد الحذف"
            className="rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-500/30 dark:bg-red-900/20"
          >
            <div className="flex items-start gap-2 text-red-700 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {pending.type === 'all'
                    ? 'حذف جميع السور المحمّلة؟'
                    : `حذف سورة ${pending.label}؟`}
                </p>
                <p className="mt-1 text-xs opacity-90">
                  سيتم حذف الملف الصوتي من التخزين المحلي نهائياً، ولن يكون متاحاً
                  للاستماع دون اتصال. لا يمكن التراجع عن هذا الإجراء.
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="danger"
                loading={deletingAll || deletingKey !== null}
                onClick={() => void confirmDelete()}
              >
                تأكيد الحذف
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => setPending(null)}
              >
                إلغاء
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-light-border pt-3 dark:border-dark-border">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              الإجمالي:{' '}
              <span className="font-semibold tabular-nums text-gray-700 dark:text-gray-200">
                {formatAudioSize(totalSize)}
              </span>
            </p>
            <Button
              type="button"
              size="sm"
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
              disabled={items.length === 0 || loading || busy}
              onClick={() => {
                setActionError(null);
                setPending({ type: 'all' });
              }}
            >
              حذف جميع التحميلات
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
