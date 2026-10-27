import { useEffect, useState } from 'react';
import { exportPortfolioDocx } from '../api/portfolioApi';

interface Props { templateId: string; values: Record<string, string> }

export default function DocxPortfolioPreview({ templateId, values }: Props) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    const timer = setTimeout(() => {
      setLoading(true);
      setError('');
      void exportPortfolioDocx(templateId, values, 'pdf').then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      }).catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'تعذر إنشاء المعاينة');
      }).finally(() => { if (active) setLoading(false); });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [templateId, values]);

  if (error) return <p role="alert" className="p-4 text-sm text-red-500">{error}</p>;
  return <div className="relative min-h-[70vh] bg-gray-100 dark:bg-gray-900">
    {loading && <p className="absolute inset-x-0 top-3 z-10 text-center text-xs text-gray-500">جارٍ تحديث معاينة Word…</p>}
    {url && <iframe title="معاينة مستند Word" src={url} className="h-[70vh] w-full border-0" />}
  </div>;
}
