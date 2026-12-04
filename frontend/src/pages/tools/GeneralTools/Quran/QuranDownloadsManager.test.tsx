import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';
import type { StoredAudioDownload } from '@/pages/tools/GeneralTools/Quran/quranDownloads';

const mocks = vi.hoisted(() => ({
  listStoredDownloads: vi.fn(),
}));

vi.mock('@/pages/tools/GeneralTools/Quran/quranDownloads', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@/pages/tools/GeneralTools/Quran/quranDownloads')
    >();
  return {
    ...actual,
    listStoredDownloads: mocks.listStoredDownloads,
  };
});

import { QuranDownloadsManager } from '@/pages/tools/GeneralTools/Quran/QuranDownloadsManager';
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
];

const originalActions = useQuranDownloadStore.getState();

function stored(overrides: Partial<StoredAudioDownload> = {}): StoredAudioDownload {
  return {
    key: '5:1',
    reciterId: '5',
    surahId: 1,
    size: 1024,
    downloadedAt: Date.now(),
    reciterName: null,
    surahName: null,
    ...overrides,
  };
}

function renderManager() {
  return render(
    <QuranDownloadsManager
      open
      onClose={() => undefined}
      reciters={[reciter]}
      surahs={surahs}
    />,
  );
}

let remove: ReturnType<typeof vi.fn>;
let removeAll: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mocks.listStoredDownloads.mockReset();
  remove = vi.fn().mockResolvedValue(true);
  removeAll = vi.fn().mockResolvedValue(true);
  useQuranDownloadStore.setState({
    remove,
    removeAll,
    bulk: { ...initialQuranBulkDownload },
  });
});

afterEach(() => {
  cleanup();
  useQuranDownloadStore.setState({
    remove: originalActions.remove,
    removeAll: originalActions.removeAll,
  });
});

describe('QuranDownloadsManager', () => {
  it('shows an empty state when nothing is downloaded', async () => {
    mocks.listStoredDownloads.mockResolvedValue([]);

    renderManager();

    expect(
      await screen.findByText('لا توجد سور محمّلة'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('dialog', { name: 'إدارة التحميلات' }),
    ).toBeInTheDocument();
  });

  it('lists stored downloads with names, sizes and totals', async () => {
    mocks.listStoredDownloads.mockResolvedValue([
      stored(),
      stored({ key: '5:2', surahId: 2, size: 2048 }),
    ]);

    renderManager();

    expect(await screen.findByText('سورة الفاتحة')).toBeInTheDocument();
    expect(screen.getByText('سورة البقرة')).toBeInTheDocument();
    expect(screen.getAllByText('أحمد العجمي')).toHaveLength(2);
    expect(screen.getByText('1.0 كيلوبايت')).toBeInTheDocument();
    expect(screen.getByText('2.0 كيلوبايت')).toBeInTheDocument();
    expect(screen.getAllByText('3.0 كيلوبايت')).toHaveLength(2);
  });

  it('asks for confirmation before deleting one surah and updates the list', async () => {
    mocks.listStoredDownloads.mockResolvedValue([stored()]);

    renderManager();

    fireEvent.click(
      await screen.findByRole('button', { name: 'حذف سورة الفاتحة' }),
    );

    expect(
      screen.getByRole('alertdialog', { name: 'تأكيد الحذف' }),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    });

    expect(remove).toHaveBeenCalledWith('5', 1);
    await waitFor(() => {
      expect(screen.queryByText('سورة الفاتحة')).not.toBeInTheDocument();
    });
    expect(screen.getByText('لا توجد سور محمّلة')).toBeInTheDocument();
  });

  it('does not delete when the confirmation is cancelled', async () => {
    mocks.listStoredDownloads.mockResolvedValue([stored()]);

    renderManager();

    fireEvent.click(
      await screen.findByRole('button', { name: 'حذف سورة الفاتحة' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));

    expect(remove).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('alertdialog', { name: 'تأكيد الحذف' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('سورة الفاتحة')).toBeInTheDocument();
  });

  it('asks for explicit confirmation before deleting everything', async () => {
    mocks.listStoredDownloads.mockResolvedValue([
      stored(),
      stored({ key: '5:2', surahId: 2 }),
    ]);

    renderManager();

    fireEvent.click(
      await screen.findByRole('button', { name: 'حذف جميع التحميلات' }),
    );

    expect(
      screen.getByText('حذف جميع السور المحمّلة؟'),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    });

    expect(removeAll).toHaveBeenCalledTimes(1);
    expect(screen.getByText('لا توجد سور محمّلة')).toBeInTheDocument();
  });

  it('shows an error and reloads the list when a deletion fails', async () => {
    mocks.listStoredDownloads.mockResolvedValue([stored()]);
    remove.mockResolvedValue(false);

    renderManager();

    fireEvent.click(
      await screen.findByRole('button', { name: 'حذف سورة الفاتحة' }),
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    });

    expect(
      await screen.findByText(/تعذّر حذف هذه السورة/),
    ).toBeInTheDocument();
    expect(mocks.listStoredDownloads).toHaveBeenCalledTimes(2);
    expect(screen.getByText('سورة الفاتحة')).toBeInTheDocument();
  });

  it('shows a reload action when the stored files cannot be read', async () => {
    mocks.listStoredDownloads.mockRejectedValueOnce(new Error('cache error'));
    mocks.listStoredDownloads.mockResolvedValue([stored()]);

    renderManager();

    expect(
      await screen.findByText(/تعذّر قراءة التحميلات/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));

    expect(await screen.findByText('سورة الفاتحة')).toBeInTheDocument();
  });
});
