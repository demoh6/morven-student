import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  CircleStop,
  Download,
  HardDrive,
  Loader2,
  Repeat1,
  Shuffle,
  Timer,
} from 'lucide-react';

import { Tooltip } from '@/components/UI/Tooltip';
import { ProgressBar } from '@/components/UI/ProgressBar';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useAppStore } from '@/store/useAppStore';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';
import { downloadKey } from '@/pages/tools/GeneralTools/Quran/quranDownloads';
import { useQuranStore } from '@/pages/tools/GeneralTools/Quran/quranStore';
import { useQuranDownloadStore } from '@/pages/tools/GeneralTools/Quran/useQuranDownloadStore';
import { useSleepTimer } from '@/pages/tools/GeneralTools/Quran/useSleepTimer';
import { QuranDownloadsManager } from '@/pages/tools/GeneralTools/Quran/QuranDownloadsManager';

const SLEEP_PRESETS = [5, 10, 15, 30, 45, 60] as const;

const controlBase =
  'inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg border text-gray-500 outline-none transition-all duration-200 ' +
  'focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-dark-card ' +
  'disabled:cursor-not-allowed disabled:opacity-40';

const controlInactive =
  'border-light-border bg-white/80 hover:bg-light-hover hover:text-gray-800 ' +
  'dark:border-dark-border dark:bg-dark-surface dark:text-gray-400 dark:hover:bg-dark-hover dark:hover:text-gray-200';

const controlActive =
  'border-primary-500/40 bg-primary-50 text-primary-700 shadow-sm ' +
  'dark:border-primary-500/40 dark:bg-primary-900/30 dark:text-primary-300';

const controlStopActive =
  'border-amber-400/60 bg-amber-50 text-amber-700 shadow-sm ' +
  'dark:border-amber-500/40 dark:bg-amber-900/20 dark:text-amber-300';

// Alignment is supplied per popover so neither can overflow the viewport on
// narrow RTL screens. (The toolbar sits on the left of the card, so the
// download button is the right-most control and its menu must open leftwards
// while centered on mobile.)
const popoverClass =
  'absolute top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden ' +
  'rounded-xl border border-light-border bg-white p-1.5 shadow-lg sm:w-72 ' +
  'dark:border-dark-border dark:bg-dark-card';

const menuItemClass =
  'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-start transition-colors ' +
  'hover:bg-light-hover disabled:cursor-not-allowed disabled:opacity-50 ' +
  'dark:hover:bg-dark-hover';

interface QuranControlsProps {
  reciters: Reciter[];
  surahs: Surah[];
}

type OpenMenu = 'download' | 'sleep' | null;

/**
 * Compact playback/download toolbar shown in the Quran card header.
 *
 * All controls operate on the single shared Quran store/audio element, so the
 * existing player, progress bar and previous/next buttons stay in sync.
 */
export function QuranControls({ reciters, surahs }: QuranControlsProps) {
  const currentReciter = useQuranStore((s) => s.currentReciter);
  const currentSurah = useQuranStore((s) => s.currentSurah);
  const shuffle = useQuranStore((s) => s.shuffle);
  const repeatCurrent = useQuranStore((s) => s.repeatCurrent);
  const stopAfterCurrent = useQuranStore((s) => s.stopAfterCurrent);
  const setSurahs = useQuranStore((s) => s.setSurahs);
  const toggleShuffle = useQuranStore((s) => s.toggleShuffle);
  const toggleRepeatCurrent = useQuranStore((s) => s.toggleRepeatCurrent);
  const toggleStopAfterCurrent = useQuranStore((s) => s.toggleStopAfterCurrent);

  const downloaded = useQuranDownloadStore((s) => s.downloaded);
  const busy = useQuranDownloadStore((s) => s.busy);
  const progress = useQuranDownloadStore((s) => s.progress);
  const bulk = useQuranDownloadStore((s) => s.bulk);
  const download = useQuranDownloadStore((s) => s.download);
  const downloadAll = useQuranDownloadStore((s) => s.downloadAll);
  const cancelDownloadAll = useQuranDownloadStore((s) => s.cancelDownloadAll);

  const isOnline = useOnlineStatus();
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Keep the store's queue in sync so ended-playback can advance even after
  // this page component unmounts (the global mini-player keeps playing).
  useEffect(() => {
    setSurahs(surahs);
  }, [surahs, setSurahs]);

  useEffect(() => {
    if (!openMenu) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!toolbarRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const handleSleepExpire = useCallback(() => {
    const quran = useQuranStore.getState();
    if (quran.isPlaying) {
      quran.pause();
      useAppStore
        .getState()
        .addNotification('انتهى مؤقت النوم — تم إيقاف التشغيل', 'info');
    }
  }, []);

  const sleepTimer = useSleepTimer(handleSleepExpire);

  const currentKey =
    currentReciter && currentSurah
      ? downloadKey(currentReciter.id, currentSurah.id)
      : null;
  const currentDownloaded = currentKey ? Boolean(downloaded[currentKey]) : false;
  const currentBusy = currentKey ? Boolean(busy[currentKey]) : false;
  const currentPercent = Math.round(
    (currentKey ? progress[currentKey] ?? 0 : 0) * 100,
  );

  const downloadedCount = Object.values(downloaded).filter(Boolean).length;

  const allDownloaded =
    Boolean(currentReciter) &&
    surahs.length > 0 &&
    surahs.every((surah) =>
      Boolean(downloaded[downloadKey(currentReciter!.id, surah.id)]),
    );

  const bulkProcessed = bulk.completed + bulk.failed;
  const bulkPercent =
    bulk.total > 0 ? Math.round((bulkProcessed / bulk.total) * 100) : 0;
  const bulkCurrentSurah =
    bulk.currentSurahId === null
      ? null
      : surahs.find((surah) => surah.id === bulk.currentSurahId) ?? null;
  const bulkCurrentPercent =
    bulk.reciterId && bulkCurrentSurah
      ? Math.round(
          (progress[downloadKey(bulk.reciterId, bulkCurrentSurah.id)] ?? 0) *
            100,
        )
      : 0;

  const downloadLabel = bulk.active
    ? `التحميل — جارٍ ${bulkProcessed} من ${bulk.total}`
    : currentBusy
      ? `التحميل — ${currentPercent}%`
      : 'التحميل';

  const toggleDownloadMenu = () => {
    setOpenMenu((menu) => (menu === 'download' ? null : 'download'));
  };

  const toggleSleepMenu = () => {
    setOpenMenu((menu) => (menu === 'sleep' ? null : 'sleep'));
  };

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="أدوات تشغيل القرآن الكريم"
      className="flex max-w-full flex-wrap items-center justify-center gap-1.5"
    >
      {/* 1. Download */}
      <div className="relative">
        <Tooltip content={downloadLabel}>
          <button
            type="button"
            onClick={toggleDownloadMenu}
            aria-label={downloadLabel}
            aria-haspopup="menu"
            aria-expanded={openMenu === 'download'}
            className={[
              controlBase,
              openMenu === 'download' || bulk.active || currentBusy
                ? controlActive
                : controlInactive,
            ].join(' ')}
          >
            {bulk.active || currentBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
          </button>
        </Tooltip>

        {openMenu === 'download' ? (
          <motion.div
            role="menu"
            aria-label="خيارات تحميل القرآن الكريم"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.15 }}
            className={`${popoverClass} start-0 sm:start-auto sm:end-0`}
          >
            <button
              type="button"
              role="menuitem"
              disabled={
                !currentReciter ||
                !currentSurah ||
                !isOnline ||
                currentDownloaded ||
                currentBusy ||
                bulk.active
              }
              onClick={() => {
                if (!currentReciter || !currentSurah) return;
                setOpenMenu(null);
                void download(currentReciter, currentSurah);
              }}
              className={menuItemClass}
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600 dark:bg-primary-900/25 dark:text-primary-400">
                {currentBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : currentDownloaded ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-gray-800 dark:text-gray-100">
                  تحميل السورة الحالية
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-gray-500 dark:text-gray-400">
                  {!currentReciter
                    ? 'اختر قارئاً أولاً'
                    : !currentSurah
                      ? 'اختر سورة أولاً'
                      : !isOnline
                        ? 'يتطلب اتصالاً بالإنترنت'
                        : currentBusy
                          ? `جارٍ التحميل ${currentPercent}%`
                          : currentDownloaded
                            ? 'محمّلة مسبقاً'
                            : currentSurah.name}
                </span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={
                !currentReciter ||
                !isOnline ||
                currentBusy ||
                bulk.active ||
                surahs.length === 0 ||
                allDownloaded
              }
              onClick={() => {
                if (!currentReciter) return;
                void downloadAll(currentReciter, surahs);
              }}
              className={menuItemClass}
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600 dark:bg-primary-900/25 dark:text-primary-400">
                {allDownloaded ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-gray-800 dark:text-gray-100">
                  {bulk.failed > 0 && !bulk.active
                    ? 'إعادة محاولة تحميل القرآن كاملاً'
                    : 'تحميل القرآن كاملاً'}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-gray-500 dark:text-gray-400">
                  {!currentReciter
                    ? 'اختر قارئاً أولاً'
                    : !isOnline
                      ? 'يتطلب اتصالاً بالإنترنت'
                      : allDownloaded
                        ? 'جميع السور محمّلة لهذا القارئ'
                        : `${surahs.length} سورة · ${currentReciter.name}`}
                </span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenu(null);
                setManagerOpen(true);
              }}
              className={menuItemClass}
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600 dark:bg-primary-900/25 dark:text-primary-400">
                <HardDrive className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-gray-800 dark:text-gray-100">
                  إدارة التحميلات
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-gray-500 dark:text-gray-400">
                  {downloadedCount > 0
                    ? `${downloadedCount} سورة محمّلة`
                    : 'لا توجد سور محمّلة'}
                </span>
              </span>
            </button>

            {bulk.total > 0 && (bulk.active || bulk.failed > 0) ? (
              <div className="mt-1 space-y-2 border-t border-light-border px-3 py-3 dark:border-dark-border">
                <div
                  className="flex items-center justify-between text-[11px] font-medium text-gray-600 dark:text-gray-300"
                  aria-live="polite"
                >
                  <span>تم تحميل {bulk.completed} من {bulk.total}</span>
                  <span className="tabular-nums">{bulkPercent}%</span>
                </div>

                <ProgressBar
                  value={bulkProcessed}
                  max={bulk.total}
                  size="sm"
                  color={bulk.failed > 0 ? 'warning' : 'primary'}
                  animated={bulk.active}
                />

                <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                  <span className="min-w-0 truncate">
                    {bulk.active && bulkCurrentSurah
                      ? `جارٍ تحميل ${bulkCurrentSurah.name} ${bulkCurrentPercent}%`
                      : bulk.failed > 0
                        ? `تعذّر تحميل ${bulk.failed} سورة`
                        : 'اكتمل التحميل'}
                  </span>
                  {bulk.active ? (
                    <button
                      type="button"
                      onClick={cancelDownloadAll}
                      className="shrink-0 font-semibold text-red-600 transition-colors hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                    >
                      إيقاف
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </motion.div>
        ) : null}
      </div>

      {/* 2. Shuffle */}
      <Tooltip
        content={shuffle ? 'إيقاف التشغيل العشوائي' : 'تشغيل عشوائي'}
      >
        <button
          type="button"
          onClick={toggleShuffle}
          aria-label={
            shuffle ? 'إيقاف التشغيل العشوائي' : 'تشغيل عشوائي'
          }
          aria-pressed={shuffle}
          className={[
            controlBase,
            shuffle ? controlActive : controlInactive,
          ].join(' ')}
        >
          <Shuffle className="h-4 w-4" />
        </button>
      </Tooltip>

      {/* 3. Repeat current surah */}
      <Tooltip
        content={
          repeatCurrent
            ? 'إيقاف تكرار السورة الحالية'
            : 'تكرار السورة الحالية'
        }
      >
        <button
          type="button"
          onClick={toggleRepeatCurrent}
          aria-label={
            repeatCurrent
              ? 'إيقاف تكرار السورة الحالية'
              : 'تكرار السورة الحالية'
          }
          aria-pressed={repeatCurrent}
          className={[
            controlBase,
            repeatCurrent ? controlActive : controlInactive,
          ].join(' ')}
        >
          <Repeat1 className="h-4 w-4" />
        </button>
      </Tooltip>

      {/* 4. Stop after current surah */}
      <Tooltip
        content={
          stopAfterCurrent
            ? 'إلغاء الإيقاف بعد السورة الحالية'
            : 'الإيقاف بعد السورة الحالية'
        }
      >
        <button
          type="button"
          onClick={toggleStopAfterCurrent}
          aria-label={
            stopAfterCurrent
              ? 'إلغاء الإيقاف بعد السورة الحالية'
              : 'الإيقاف بعد السورة الحالية'
          }
          aria-pressed={stopAfterCurrent}
          className={[
            controlBase,
            stopAfterCurrent ? controlStopActive : controlInactive,
          ].join(' ')}
        >
          <CircleStop className="h-4 w-4" />
        </button>
      </Tooltip>

      {/* 5. Sleep timer */}
      <div className="relative">
        <Tooltip
          content={
            sleepTimer.active && sleepTimer.remainingLabel
              ? `مؤقت النوم — متبقٍ ${sleepTimer.remainingLabel}`
              : 'مؤقت النوم'
          }
        >
          <button
            type="button"
            onClick={toggleSleepMenu}
            aria-label={
              sleepTimer.active && sleepTimer.remainingLabel
                ? `مؤقت النوم، متبقٍ ${sleepTimer.remainingLabel}`
                : 'مؤقت النوم'
            }
            aria-haspopup="dialog"
            aria-expanded={openMenu === 'sleep'}
            aria-pressed={sleepTimer.active}
            className={[
              controlBase,
              sleepTimer.active ? 'px-2' : '',
              sleepTimer.active || openMenu === 'sleep'
                ? controlActive
                : controlInactive,
            ].join(' ')}
          >
            <Timer className="h-4 w-4" />
            {sleepTimer.active && sleepTimer.remainingLabel ? (
              <span className="text-[11px] font-semibold tabular-nums">
                {sleepTimer.remainingLabel}
              </span>
            ) : null}
          </button>
        </Tooltip>

        {openMenu === 'sleep' ? (
          <motion.div
            role="dialog"
            aria-label="مؤقت النوم"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.15 }}
            className={`${popoverClass} end-0`}
          >
            <div className="px-3 py-2">
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                مؤقت النوم
              </p>
              <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                سيتوقف التشغيل تلقائياً بعد المدة المحددة.
              </p>
            </div>

            {sleepTimer.active && sleepTimer.remainingLabel ? (
              <div className="mx-2 mb-2 flex items-center justify-between rounded-lg bg-primary-50 px-3 py-2 text-primary-700 dark:bg-primary-900/25 dark:text-primary-300">
                <span className="text-[11px] font-medium">الوقت المتبقي</span>
                <span className="text-sm font-bold tabular-nums">
                  {sleepTimer.remainingLabel}
                </span>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-1.5 px-1 pb-1">
              {SLEEP_PRESETS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => {
                    sleepTimer.start(minutes);
                    setOpenMenu(null);
                  }}
                  className="rounded-lg border border-light-border px-2 py-2 text-xs font-medium text-gray-700 transition-colors hover:border-primary-500/40 hover:bg-primary-50 hover:text-primary-700 dark:border-dark-border dark:text-gray-300 dark:hover:bg-primary-900/20 dark:hover:text-primary-300"
                >
                  {minutes} دقيقة
                </button>
              ))}
            </div>

            {sleepTimer.active ? (
              <div className="border-t border-light-border p-1.5 dark:border-dark-border">
                <button
                  type="button"
                  onClick={() => {
                    sleepTimer.cancel();
                    setOpenMenu(null);
                  }}
                  className="w-full rounded-lg px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
                >
                  إلغاء المؤقت
                </button>
              </div>
            ) : null}
          </motion.div>
        ) : null}
      </div>

      <QuranDownloadsManager
        open={managerOpen}
        onClose={() => setManagerOpen(false)}
        reciters={reciters}
        surahs={surahs}
      />
    </div>
  );
}
