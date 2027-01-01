import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import { ArrowLeftRight, Download, FileText, FileType2, Save, Upload } from 'lucide-react';
import { Button, Card, Spinner } from '@/components/UI';
import { useAppStore } from '@/store/useAppStore';
import coverUrl from './assets/cover.jpg';
import frameUrl from './assets/page-frame.jpg';
import { buildDocument, fileBase } from './document';
import { loadImages, type ImageMap } from './images';
import { layoutDocument, type ImageSizes, type Measurer, type PhotoHeights } from './layout';
import { ACCENT, allImages, departments, type DepartmentId, type PortfolioData } from './sections';
import { loadPortfolio, parseBackup, savePortfolio } from './storage';
import { useLaptop } from './useLaptop';
import PortfolioForm from './PortfolioForm';
import PortfolioPreview from './PortfolioPreview';
import PortfolioSetup from './PortfolioSetup';

const SAVE_DELAY = 500;
const PREVIEW_DELAY = 250;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const sizesOf = (images: ImageMap): ImageSizes =>
  new Map([...images].map(([src, img]) => [src, { width: img.naturalWidth, height: img.naturalHeight }]));

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`asset ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export default function PortfolioBuilder() {
  const [department, setDepartment] = useState<DepartmentId | null>(null);
  if (!department) return <PortfolioSetup onComplete={setDepartment} />;
  return <Workspace key={department} departmentId={department} onChangeDepartment={() => setDepartment(null)} />;
}

function Workspace({ departmentId, onChangeDepartment }: { departmentId: DepartmentId; onChangeDepartment: () => void }) {
  const department = departments[departmentId];
  const notify = useAppStore((s) => s.addNotification);
  const showPreview = useLaptop();
  const [data, setData] = useState<PortfolioData | null>(null);
  const [hideEmpty, setHideEmpty] = useState(false);
  const [format, setFormat] = useState<'pdf' | 'docx'>('pdf');
  const [exporting, setExporting] = useState(false);
  const restoreInput = useRef<HTMLInputElement>(null);

  // ── autosave on this device ──
  const unsaved = useRef<PortfolioData | null>(null);
  const warned = useRef(false);
  const flush = useCallback(() => {
    const pending = unsaved.current;
    if (!pending) return;
    unsaved.current = null;
    savePortfolio(departmentId, pending).then(
      () => { warned.current = false; },
      () => {
        if (!warned.current) notify('تعذّر الحفظ على هذا الجهاز. احفظ نسخة احتياطية حتى لا تفقد بياناتك.', 'error');
        warned.current = true;
      },
    );
  }, [departmentId, notify]);

  useEffect(() => {
    let active = true;
    loadPortfolio(departmentId).then(
      (saved) => { if (active) setData(saved); },
      () => {
        if (!active) return;
        setData({});
        notify('المتصفح يمنع حفظ البيانات على هذا الجهاز. احفظ نسخة احتياطية قبل الخروج.', 'warning');
      },
    );
    return () => { active = false; };
  }, [departmentId, notify]);

  useEffect(() => {
    if (!unsaved.current) return;
    const timer = setTimeout(flush, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [data, flush]);

  useEffect(() => {
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const change = useCallback((update: (d: PortfolioData) => PortfolioData) => {
    setData((d) => {
      const next = update(d ?? {});
      unsaved.current = next;
      return next;
    });
  }, []);

  // ── live preview (laptops only) ──
  const [measurer, setMeasurer] = useState<Measurer | null>(null);
  const [preview, setPreview] = useState<{ data: PortfolioData; images: ImageMap } | null>(null);
  const loaded = useRef<ImageMap>(new Map());
  useEffect(() => {
    if (!showPreview) return;
    let active = true;
    import('./render').then((r) => r.createMeasurer()).then((m) => { if (active) setMeasurer(m); }, () => undefined);
    return () => { active = false; };
  }, [showPreview]);
  useEffect(() => {
    if (!showPreview || !data) return;
    let active = true;
    const timer = setTimeout(async () => {
      const images = await loadImages([...allImages(data), coverUrl, frameUrl], loaded.current);
      if (!active) return;
      loaded.current = images;
      setPreview({ data, images });
    }, PREVIEW_DELAY);
    return () => { active = false; clearTimeout(timer); };
  }, [data, showPreview]);
  const pages = useMemo(
    () => (preview && measurer
      ? layoutDocument(buildDocument(department, preview.data, { hideEmpty }), measurer, sizesOf(preview.images), ACCENT, coverUrl)
      : null),
    [preview, measurer, department, hideEmpty],
  );

  const handleExport = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const sources = [...new Set(allImages(data))];
      const [render, images, frame, cover] = await Promise.all([
        import('./render'), loadImages(sources, loaded.current), fetchBytes(frameUrl), fetchBytes(coverUrl),
      ]);
      const missing = sources.length - images.size;
      if (missing) notify(`لم تدخل ${missing} من الصور في الملف لأنها تالفة. احذفها وأضفها من جديد.`, 'warning');
      const blocks = buildDocument(department, data, { hideEmpty });
      const art = { frame, cover, coverKey: coverUrl };
      const name = fileBase(department, data);
      const fitted: PhotoHeights = new Map();
      const laidOut = layoutDocument(blocks, await render.createMeasurer(), sizesOf(images), ACCENT, coverUrl, fitted);
      if (format === 'pdf') {
        saveAs(new Blob([(await render.writePdf(laidOut, art, name)) as BlobPart], { type: 'application/pdf' }), `${name}.pdf`);
      } else {
        const { writeDocx } = await import('./docx');
        saveAs(new Blob([(await writeDocx(blocks, sizesOf(images), art, ACCENT, name, fitted)) as BlobPart], { type: DOCX_MIME }), `${name}.docx`);
      }
      notify('الملف جاهز. راجعه قبل التسليم.', 'success');
    } catch (err) {
      console.error('Portfolio export failed:', err);
      notify('تعذّر تجهيز الملف. حاول مرة أخرى.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleBackup = () => {
    if (data) saveAs(new Blob([JSON.stringify(data)], { type: 'application/json' }), `${fileBase(department, data)} backup.json`);
  };
  const handleRestore = async (file: File) => {
    try {
      const restored = parseBackup(await file.text(), department);
      if (data && Object.keys(data).length && !window.confirm('ستحل النسخة محل البيانات الموجودة الآن في هذا القسم. هل تريد المتابعة؟')) return;
      change(() => restored);
      notify('تم استرجاع النسخة.', 'success');
    } catch {
      notify('هذا الملف ليس نسخة احتياطية صالحة.', 'error');
    }
  };

  if (!data) return <div className="flex justify-center py-16"><Spinner size={32} className="text-primary-500" /></div>;

  const formats = [
    { id: 'pdf', name: 'PDF', hint: 'جاهز للتسليم والطباعة', icon: FileText },
    { id: 'docx', name: 'وورد', hint: 'قابل للتعديل بعد التنزيل', icon: FileType2 },
  ] as const;

  return (
    <div className="space-y-5">
      <Card padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-bold text-gray-900 dark:text-white">بورتفوليو {department.ar}</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">بياناتك تُحفظ تلقائياً على هذا الجهاز فقط. لا تكتب ولا تصوّر ما يعرّف بالمريض.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" icon={<ArrowLeftRight className="w-4 h-4" />} onClick={onChangeDepartment}>تغيير القسم</Button>
            <Button variant="secondary" size="sm" icon={<Save className="w-4 h-4" />} onClick={handleBackup}>حفظ نسخة احتياطية</Button>
            <Button variant="secondary" size="sm" icon={<Upload className="w-4 h-4" />} onClick={() => restoreInput.current?.click()}>استرجاع نسخة</Button>
            <input
              ref={restoreInput}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-hidden="true"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleRestore(file);
              }}
            />
          </div>
        </div>
      </Card>

      <div className={showPreview ? 'grid grid-cols-2 gap-5 items-start' : ''}>
        <div className="space-y-5 min-w-0">
          <PortfolioForm department={department} data={data} onChange={change} onError={(m) => notify(m, 'error')} />

          <Card>
            <h3 className="font-semibold text-gray-900 dark:text-white mb-3">تنزيل الملف</h3>
            <div role="group" aria-label="صيغة الملف" className="grid grid-cols-2 gap-3 mb-4">
              {formats.map(({ id, name, hint, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={format === id}
                  onClick={() => setFormat(id)}
                  className={`p-4 rounded-2xl border-2 text-center transition-all duration-200 ${
                    format === id
                      ? 'border-primary-500 dark:border-primary-400 bg-primary-50 dark:bg-primary-900/20'
                      : 'border-light-border dark:border-dark-border hover:border-primary-400 dark:hover:border-primary-500'
                  }`}
                >
                  <Icon className="w-7 h-7 mx-auto mb-2 text-primary-600 dark:text-primary-400" />
                  <span className="block text-sm font-bold text-gray-900 dark:text-white">{name}</span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5">{hint}</span>
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 mb-4 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
              <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} className="w-4 h-4 accent-primary-600" />
              إخفاء الأقسام الفارغة من الملف
            </label>
            <Button size="lg" className="w-full" loading={exporting} icon={<Download className="w-5 h-5" />} onClick={handleExport}>
              {exporting ? 'جارٍ تجهيز الملف…' : `تنزيل ملف ${format === 'pdf' ? 'PDF' : 'وورد'}`}
            </Button>
          </Card>
        </div>
        {showPreview && (pages && preview
          ? <PortfolioPreview pages={pages} images={preview.images} frame={frameUrl} />
          : <Card className="flex justify-center"><Spinner size={32} className="text-primary-500" /></Card>)}
      </div>
    </div>
  );
}
