import { Book, Check } from 'lucide-react';

import { Card } from '@/components/UI/Card';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';
import { downloadKey } from '@/pages/tools/GeneralTools/Quran/quranDownloads';
import { useQuranStore } from '@/pages/tools/GeneralTools/Quran/quranStore';
import { useQuranDownloadStore } from '@/pages/tools/GeneralTools/Quran/useQuranDownloadStore';
import { QuranControls } from '@/pages/tools/GeneralTools/Quran/QuranControls';

interface QuranPlayerCardProps {
  reciters: Reciter[];
  surahs: Surah[];
}

/**
 * Compact mini player shown above the surah/reciter selectors.
 *
 * It only reads the shared Quran store (the real player still lives in
 * QuranPlayer) and the download store. The five utility controls keep their
 * existing behaviour; this card only adds identity and playback information.
 */
export function QuranPlayerCard({ reciters, surahs }: QuranPlayerCardProps) {
  const currentReciter = useQuranStore((s) => s.currentReciter);
  const currentSurah = useQuranStore((s) => s.currentSurah);
  const currentTime = useQuranStore((s) => s.currentTime);
  const duration = useQuranStore((s) => s.duration);
  const downloaded = useQuranDownloadStore((s) => s.downloaded);

  const hasSelection = Boolean(currentReciter && currentSurah);
  const statusKey =
    currentReciter && currentSurah
      ? downloadKey(currentReciter.id, currentSurah.id)
      : null;
  // Only mark as downloaded when the store says this exact reciter/surah pair
  // finished downloading; an in-progress download never sets this flag.
  const isAvailableOffline = statusKey ? Boolean(downloaded[statusKey]) : false;

  const progress =
    duration > 0
      ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
      : 0;

  return (
    <Card>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-5">
        {/* Right (RTL): Quran identity */}
        <div
          aria-hidden="true"
          className="w-12 h-14 rounded-2xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400"
        >
          <Book className="w-6 h-6" />
        </div>

        {/* Center: current playback information / welcome state */}
        <div className="min-w-0">
          {hasSelection && currentReciter && currentSurah ? (
            <>
              <p className="truncate text-base font-bold text-gray-800 dark:text-white sm:text-lg">
                {currentSurah.name}
              </p>
              <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400 sm:text-sm">
                {currentReciter.name}
              </p>

              {isAvailableOffline ? (
                <span className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-medium leading-tight text-primary-700 dark:bg-primary-900/25 dark:text-primary-300">
                  <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                  تم التنزيل للاستماع بدون إنترنت
                </span>
              ) : null}

              {duration > 0 ? (
                <div
                  role="progressbar"
                  aria-label="تقدم تشغيل السورة"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress)}
                  dir="ltr"
                  className="mt-2 h-1 w-full overflow-hidden rounded-full bg-primary-100 dark:bg-primary-900/30"
                >
                  <div
                    className="h-full rounded-full bg-primary-500 transition-[width] duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 sm:text-base">
                مرحباً بك في مشغل القرآن الكريم
              </p>
              <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400 sm:text-xs">
                اختر قارئاً وسورة للبدء بالاستماع
              </p>
            </>
          )}
        </div>

        {/* Left (RTL): utility controls */}
        <div className="col-span-2 flex justify-center sm:col-span-1 sm:justify-self-start">
          <QuranControls reciters={reciters} surahs={surahs} />
        </div>
      </div>
    </Card>
  );
}
