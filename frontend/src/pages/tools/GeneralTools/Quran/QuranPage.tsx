import { motion } from 'framer-motion';
import { useQuranStore } from '@/pages/tools/GeneralTools/Quran/quranStore';
import { Card } from '@/components/UI/Card';
import { Spinner } from '@/components/UI/Loading';
import { ReciterSelector } from '@/pages/tools/GeneralTools/Quran/ReciterSelector';
import { SurahSelector } from '@/pages/tools/GeneralTools/Quran/SurahSelector';
import { QuranPlayer } from '@/pages/tools/GeneralTools/Quran/QuranPlayer';
import { QuranPlayerCard } from '@/pages/tools/GeneralTools/Quran/QuranPlayerCard';
import { useQuranData } from '@/pages/tools/GeneralTools/Quran/quranApi';
import { useQuranDownloadStore } from '@/pages/tools/GeneralTools/Quran/useQuranDownloadStore';
import { useOnlineStatus, useOfflineNotice } from '@/hooks/useOnlineStatus';
import { Button } from '@/components/UI/Button';
import { useEffect, useRef } from 'react';
import { Headphones, AlertCircle, WifiOff } from 'lucide-react';

export default function QuranPage() {
  const { currentReciter, currentSurah, setReciter, setSurah } = useQuranStore();
  const { reciters, surahs, loading, error, refetch } = useQuranData();
  const isOnline = useOnlineStatus();
  const showOffline = useOfflineNotice();
  const wasOffline = useRef(!isOnline);

  const initDownloads = useQuranDownloadStore((s) => s.init);

  useEffect(() => {
    void initDownloads();
  }, [initDownloads]);

  useEffect(() => {
    if (wasOffline.current && isOnline) {
      refetch();
    }
    wasOffline.current = !isOnline;
  }, [isOnline, refetch]);

  const hasData = reciters.length > 0 && surahs.length > 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Spinner className="w-8 h-8 text-primary-500" />
      </div>
    );
  }

  if (!isOnline && !hasData) {
    return (
      <Card padding="lg">
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <WifiOff className="w-12 h-12 text-amber-500 mb-3" />
          <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-1">
            أنت غير متصل بالإنترنت
          </h3>
          <p className="text-sm text-gray-400 dark:text-gray-500 max-w-md mb-4">
            يتطلب القرآن الكريم اتصالاً بالإنترنت لتحميل القراء والسور. قم بتحميل
            السور التي تريدها أثناء الاتصال للاستماع إليها لاحقاً دون اتصال.
          </p>
          <Button onClick={refetch}>
            إعادة المحاولة
          </Button>
        </div>
      </Card>
    );
  }

  if (error) {
    return (
      <Card padding="lg">
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <AlertCircle className="w-12 h-12 text-red-500 mb-3" />
          <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-1">
            خطأ في التحميل
          </h3>
          <p className="text-sm text-gray-400 dark:text-gray-500 max-w-md mb-4">{error}</p>
          <Button onClick={refetch}>
            إعادة المحاولة
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {showOffline && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-2 rounded-xl border border-amber-300/60 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-900/20 px-4 py-3 text-sm text-amber-700 dark:text-amber-300"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            أنت غير متصل بالإنترنت — يمكنك تشغيل السور التي حمّلتها فقط.
          </span>
        </motion.div>
      )}

      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        <QuranPlayerCard reciters={reciters} surahs={surahs} />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.3 }}
        className="grid grid-cols-1 lg:grid-cols-2 gap-6"
      >
        <SurahSelector
          surahs={surahs}
          currentSurah={currentSurah}
          reciter={currentReciter}
          onSelect={setSurah}
        />

        <ReciterSelector
          reciters={reciters}
          currentReciter={currentReciter}
          onSelect={setReciter}
        />
      </motion.div>

      {currentReciter && currentSurah && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.4 }}
        >
          <QuranPlayer surahs={surahs} />
        </motion.div>
      )}

      {!currentReciter || !currentSurah ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
        >
          <Card padding="lg">
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <div className="w-16 h-16 rounded-2xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center mb-4">
                <Headphones className="w-8 h-8 text-primary-500 dark:text-primary-400" />
              </div>
              <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-1">
                اختر قارئاً وسورة
              </h3>
              <p className="text-sm text-gray-400 dark:text-gray-500 max-w-md">
                اختر قارئاً وسورة من القائمة أعلاه لبدء الاستماع
              </p>
            </div>
          </Card>
        </motion.div>
      ) : null}
    </div>
  );
}
