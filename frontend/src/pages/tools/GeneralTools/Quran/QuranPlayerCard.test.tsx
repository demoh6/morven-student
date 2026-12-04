import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Reciter, Surah } from '@/pages/tools/GeneralTools/Quran/quran';
import { QuranPlayerCard } from '@/pages/tools/GeneralTools/Quran/QuranPlayerCard';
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

const otherReciter: Reciter = {
  id: '6',
  name: 'محمود خليل الحصري',
  style: '',
  server: 'https://cdn.mp3quran.net/audio/husary/r1/',
};

const surahs: Surah[] = [
  { id: 1, name: 'الفاتحة' },
  { id: 2, name: 'البقرة' },
];

const downloadedLabel = 'تم التنزيل للاستماع بدون إنترنت';

function renderCard() {
  return render(
    <QuranPlayerCard reciters={[reciter, otherReciter]} surahs={surahs} />,
  );
}

beforeEach(() => {
  useQuranStore.setState({
    currentReciter: null,
    currentSurah: null,
    surahs,
    isPlaying: false,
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
  });
});

afterEach(() => {
  cleanup();
});

describe('QuranPlayerCard', () => {
  it('shows a welcome message and keeps the five controls when nothing is selected', () => {
    renderCard();

    expect(
      screen.getByText('مرحباً بك في مشغل القرآن الكريم'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('اختر قارئاً وسورة للبدء بالاستماع'),
    ).toBeInTheDocument();

    const toolbar = screen.getByRole('toolbar', {
      name: 'أدوات تشغيل القرآن الكريم',
    });
    expect(toolbar.querySelectorAll('button')).toHaveLength(5);
    expect(screen.queryByText(downloadedLabel)).not.toBeInTheDocument();
  });

  it('shows the welcome state when only a reciter is selected', () => {
    useQuranStore.setState({ currentReciter: reciter });

    renderCard();

    expect(
      screen.getByText('مرحباً بك في مشغل القرآن الكريم'),
    ).toBeInTheDocument();
    expect(screen.queryByText(reciter.name)).not.toBeInTheDocument();
  });

  it('shows the selected surah and reciter names', () => {
    useQuranStore.setState({
      currentReciter: reciter,
      currentSurah: surahs[0],
    });

    renderCard();

    expect(screen.getByText('الفاتحة')).toBeInTheDocument();
    expect(screen.getByText('أحمد العجمي')).toBeInTheDocument();
    expect(
      screen.queryByText('مرحباً بك في مشغل القرآن الكريم'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(downloadedLabel)).not.toBeInTheDocument();
  });

  it('marks only the exact downloaded reciter/surah pair as available offline', () => {
    useQuranStore.setState({
      currentReciter: reciter,
      currentSurah: surahs[0],
    });
    useQuranDownloadStore.setState({ downloaded: { '5:1': true } });

    renderCard();

    expect(screen.getByText(downloadedLabel)).toBeInTheDocument();

    act(() => {
      useQuranStore.setState({ currentSurah: surahs[1] });
    });
    expect(screen.queryByText(downloadedLabel)).not.toBeInTheDocument();

    act(() => {
      useQuranStore.setState({
        currentReciter: otherReciter,
        currentSurah: surahs[0],
      });
    });
    expect(screen.queryByText(downloadedLabel)).not.toBeInTheDocument();

    act(() => {
      useQuranDownloadStore.setState({ downloaded: { '6:1': true } });
    });
    expect(screen.getByText(downloadedLabel)).toBeInTheDocument();
  });

  it('does not show the offline label for an in-progress download', () => {
    useQuranStore.setState({
      currentReciter: reciter,
      currentSurah: surahs[0],
    });
    useQuranDownloadStore.setState({
      downloaded: {},
      busy: { '5:1': true },
      progress: { '5:1': 0.4 },
    });

    renderCard();

    expect(screen.queryByText(downloadedLabel)).not.toBeInTheDocument();
  });

  it('shows playback progress from the shared player state', () => {
    useQuranStore.setState({
      currentReciter: reciter,
      currentSurah: surahs[0],
      currentTime: 50,
      duration: 200,
    });

    renderCard();

    const progress = screen.getByRole('progressbar', {
      name: 'تقدم تشغيل السورة',
    });
    expect(progress).toHaveAttribute('aria-valuenow', '25');
    expect(progress.firstElementChild).toHaveStyle({ width: '25%' });
  });

  it('hides the progress indicator before playback metadata is available', () => {
    useQuranStore.setState({
      currentReciter: reciter,
      currentSurah: surahs[0],
      currentTime: 0,
      duration: 0,
    });

    renderCard();

    expect(
      screen.queryByRole('progressbar', { name: 'تقدم تشغيل السورة' }),
    ).not.toBeInTheDocument();
  });
});
