import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';
import { QuranControls } from '@/pages/tools/GeneralTools/Quran/QuranControls';
import { useQuranStore } from '@/pages/tools/GeneralTools/Quran/quranStore';
import {
  initialQuranBulkDownload,
  useQuranDownloadStore,
} from '@/pages/tools/GeneralTools/Quran/useQuranDownloadStore';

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

const reciters = [reciter];

const downloadActions = useQuranDownloadStore.getState();

beforeEach(() => {
  useQuranStore.setState({
    currentReciter: reciter,
    currentSurah: surahs[0],
    surahs,
    duration: 0,
    currentTime: 0,
    shuffle: false,
    repeatCurrent: false,
    stopAfterCurrent: false,
  });

  useQuranDownloadStore.setState({
    ready: true,
    downloaded: {},
    busy: {},
    progress: {},
    bulk: { ...initialQuranBulkDownload },
    download: downloadActions.download,
    downloadAll: downloadActions.downloadAll,
  });
});

afterEach(() => {
  cleanup();
  useQuranDownloadStore.setState({
    download: downloadActions.download,
    downloadAll: downloadActions.downloadAll,
  });
});

describe('QuranControls', () => {
  it('renders the five controls in the required order', () => {
    render(<QuranControls reciters={reciters} surahs={surahs} />);

    const toolbar = screen.getByRole('toolbar', {
      name: 'أدوات تشغيل القرآن الكريم',
    });
    const buttons = within(toolbar).getAllByRole('button');

    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'التحميل',
      'تشغيل عشوائي',
      'تكرار السورة الحالية',
      'الإيقاف بعد السورة الحالية',
      'مؤقت النوم',
    ]);
  });

  it('toggles shuffle, repeat and stop-after-current', () => {
    render(<QuranControls reciters={reciters} surahs={surahs} />);

    fireEvent.click(screen.getByRole('button', { name: 'تشغيل عشوائي' }));
    expect(useQuranStore.getState().shuffle).toBe(true);
    expect(
      screen.getByRole('button', { name: 'إيقاف التشغيل العشوائي' }),
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(
      screen.getByRole('button', { name: 'تكرار السورة الحالية' }),
    );
    expect(useQuranStore.getState().repeatCurrent).toBe(true);
    expect(useQuranStore.getState().shuffle).toBe(true);

    fireEvent.click(
      screen.getByRole('button', { name: 'الإيقاف بعد السورة الحالية' }),
    );
    expect(useQuranStore.getState().stopAfterCurrent).toBe(true);
    expect(
      screen.getByRole('button', { name: 'إلغاء الإيقاف بعد السورة الحالية' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers current-surah, entire-Quran and manage downloads options', async () => {
    const download = vi.fn().mockResolvedValue(undefined);
    const downloadAll = vi.fn().mockResolvedValue(undefined);
    useQuranDownloadStore.setState({ download, downloadAll });

    render(<QuranControls reciters={reciters} surahs={surahs} />);

    fireEvent.click(screen.getByRole('button', { name: 'التحميل' }));

    const menu = screen.getByRole('menu', {
      name: 'خيارات تحميل القرآن الكريم',
    });
    const items = within(menu).getAllByRole('menuitem');
    expect(items).toHaveLength(3);

    fireEvent.click(
      within(menu).getByRole('menuitem', {
        name: /تحميل السورة الحالية/,
      }),
    );
    expect(download).toHaveBeenCalledWith(reciter, surahs[0]);

    fireEvent.click(screen.getByRole('button', { name: 'التحميل' }));
    fireEvent.click(
      screen.getByRole('menuitem', { name: /تحميل القرآن كاملاً/ }),
    );
    expect(downloadAll).toHaveBeenCalledWith(reciter, surahs);

    fireEvent.click(
      screen.getByRole('menuitem', { name: /إدارة التحميلات/ }),
    );

    expect(
      screen.getByRole('dialog', { name: 'إدارة التحميلات' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('لا توجد سور محمّلة'),
    ).toBeInTheDocument();
  });

  it('starts and displays a sleep timer', () => {
    render(<QuranControls reciters={reciters} surahs={surahs} />);

    fireEvent.click(screen.getByRole('button', { name: 'مؤقت النوم' }));

    const dialog = screen.getByRole('dialog', { name: 'مؤقت النوم' });
    for (const minutes of [5, 10, 15, 30, 45, 60]) {
      expect(
        within(dialog).getByRole('button', { name: `${minutes} دقيقة` }),
      ).toBeInTheDocument();
    }

    fireEvent.click(
      within(dialog).getByRole('button', { name: '5 دقيقة' }),
    );

    expect(
      screen.getByRole('button', { name: /مؤقت النوم، متبقٍ/ }),
    ).toBeInTheDocument();
  });
});
