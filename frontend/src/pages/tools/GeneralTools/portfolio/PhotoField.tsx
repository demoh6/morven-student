import { useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, GripVertical, Trash2 } from 'lucide-react';
import { FileUpload, Spinner } from '@/components/UI';
import { shrinkPhoto } from './images';

type PhotoFieldProps = {
  label: string;
  photos: string[];
  /** Receives an updater, so photos that finish loading late never undo newer edits. */
  onChange: (update: (photos: string[]) => string[]) => void;
  onError: (message: string) => void;
};

const ACCEPT = ['image/*', '.heic', '.heif'];

/** Morven's upload card, with the added photos below it as cards that can be dragged into order. */
export default function PhotoField({ label, photos, onChange, onError }: PhotoFieldProps) {
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);

  const handleFiles = async (files: File[]) => {
    setBusy(true);
    const added: string[] = [];
    for (const file of files) {
      try {
        added.push(await shrinkPhoto(file));
      } catch {
        onError(`تعذّر فتح الصورة «${file.name}». جرّب لقطة شاشة أو صورة بصيغة أخرى.`);
      }
    }
    if (added.length) onChange((list) => [...list, ...added]);
    setBusy(false);
  };

  const move = (from: number, to: number) =>
    onChange((list) => {
      const next = [...list];
      const [photo] = next.splice(from, 1);
      next.splice(to, 0, photo);
      return next;
    });

  return (
    <div role="group" aria-label={label || 'الصور'}>
      {label && <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">{label}</p>}
      <div
        className={`relative ${busy ? 'pointer-events-none' : ''}`}
        // Lets the same file be picked again after it was deleted.
        onClickCapture={(e) => { if (e.target instanceof HTMLInputElement) e.target.value = ''; }}
      >
        <FileUpload
          accept={ACCEPT}
          multiple
          maxFiles={Infinity}
          readFileData={false}
          hideFileList
          label="اسحب الصور هنا أو اضغط للاختيار"
          description="يمكنك إضافة أكثر من صورة"
          onFilesSelected={(files) => void handleFiles(files.map((f) => f.file))}
        />
        {busy && (
          <div className="absolute inset-0 rounded-xl bg-white/80 dark:bg-dark-card/80 flex items-center justify-center gap-2 text-sm text-gray-600 dark:text-gray-300">
            <Spinner size={18} className="text-primary-500" />
            جارٍ تجهيز الصور…
          </div>
        )}
      </div>

      {photos.length > 0 && (
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {photos.map((src, i) => (
            <motion.div
              key={`${i}-${src.length}`}
              draggable={photos.length > 1}
              onDragStart={() => setDragged(i)}
              onDragEnd={() => setDragged(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragged !== null && dragged !== i) move(dragged, i);
                setDragged(null);
              }}
              className={`relative rounded-xl border-2 overflow-hidden bg-white dark:bg-dark-surface transition-all select-none ${
                photos.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
              } ${
                dragged === i
                  ? 'border-primary-500 ring-2 ring-primary-500/30 shadow-md'
                  : 'border-light-border dark:border-dark-border hover:border-primary-300 dark:hover:border-primary-600'
              }`}
            >
              <img src={src} alt={`${label || 'صورة'} ${i + 1}`} draggable={false} className="w-full aspect-[4/3] object-cover" />
              <div className="absolute top-0 inset-x-0 flex items-center justify-between bg-gradient-to-b from-black/50 to-transparent px-2 pt-1.5 pb-3 pointer-events-none">
                <span className="text-xs font-semibold text-white">{i + 1}</span>
                {photos.length > 1 && <GripVertical className="h-4 w-4 text-white/80" />}
              </div>
              <div className="flex items-center justify-between px-1 py-1 border-t border-light-border dark:border-dark-border">
                <div className="flex">
                  {photos.length > 1 && (
                    <>
                      <button type="button" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`تقديم الصورة ${i + 1}`} className="p-2 text-gray-400 hover:text-primary-600 disabled:opacity-30">
                        <ChevronRight className="h-4 w-4" />
                      </button>
                      <button type="button" disabled={i === photos.length - 1} onClick={() => move(i, i + 1)} aria-label={`تأخير الصورة ${i + 1}`} className="p-2 text-gray-400 hover:text-primary-600 disabled:opacity-30">
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
                <button type="button" onClick={() => onChange((list) => list.filter((_, n) => n !== i))} aria-label={`حذف الصورة ${i + 1}`} className="p-2 text-gray-400 hover:text-red-500">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
