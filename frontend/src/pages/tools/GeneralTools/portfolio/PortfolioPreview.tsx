import { useEffect, useRef, useState } from 'react';
import { Card } from '@/components/UI';
import type { ImageMap } from './images';
import type { Page } from './layout';
import { PAGE_H, PAGE_W } from './layout';
import { drawPage } from './render';

function PreviewPage({ page, total, images, frame }: { page: Page; total: number; images: ImageMap; frame: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  // Only pages near the viewport are painted; long portfolios hold many photos.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '400px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !visible) return;
    const scale = ((el.clientWidth || 480) / PAGE_W) * Math.min(2, window.devicePixelRatio || 1);
    drawPage(el, page, total, Math.max(scale, 1), images, frame);
  }, [visible, page, total, images, frame]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={`صفحة ${page.number} من ${total}`}
      className="block w-full bg-white shadow-lg"
      style={{ aspectRatio: `${PAGE_W} / ${PAGE_H}` }}
    />
  );
}

export default function PortfolioPreview({ pages, images, frame }: { pages: Page[]; images: ImageMap; frame: string }) {
  return (
    <Card padding="none" className="overflow-hidden sticky top-0">
      <div className="px-4 py-3 border-b border-light-border dark:border-dark-border flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">المعاينة الحية</h3>
        <span className="text-xs text-gray-500 dark:text-gray-400">{pages.length} صفحة</span>
      </div>
      <div className="bg-gray-100 dark:bg-gray-900 p-4 space-y-4 overflow-auto" style={{ maxHeight: 'calc(100vh - 11rem)' }}>
        {pages.map((p) => <PreviewPage key={p.number} page={p} total={pages.length} images={images} frame={frame} />)}
      </div>
    </Card>
  );
}
