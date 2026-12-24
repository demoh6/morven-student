import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
} from '@/components/UI';
import {
  AlertCircle,
  Check,
  ChevronRight,
  CircleDot,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import {
  pendingMutationCount,
  subscribeQueue,
} from '@/services/offlineQueue';
import {
  useTasbeehStore,
  type TasbeehEntry,
} from '@/pages/tools/GeneralTools/Adhkar/useTasbeehStore';
import { TasbeehDhikrModal } from '@/pages/tools/GeneralTools/Adhkar/TasbeehDhikrModal';

type Confirmation = {
  kind: 'reset' | 'delete';
  entry: TasbeehEntry;
};

export function TasbeehView({ onBack }: { onBack: () => void }) {
  const entries = useTasbeehStore((s) => s.entries);
  const selectedId = useTasbeehStore((s) => s.selectedId);
  const loading = useTasbeehStore((s) => s.loading);
  const error = useTasbeehStore((s) => s.error);
  const load = useTasbeehStore((s) => s.load);
  const select = useTasbeehStore((s) => s.select);
  const add = useTasbeehStore((s) => s.add);
  const update = useTasbeehStore((s) => s.update);
  const remove = useTasbeehStore((s) => s.remove);
  const increment = useTasbeehStore((s) => s.increment);
  const reset = useTasbeehStore((s) => s.reset);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<TasbeehEntry | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [pending, setPending] = useState(0);
  const online = useOnlineStatus();

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const refresh = () => {
      void pendingMutationCount().then(setPending).catch(() => setPending(0));
    };
    refresh();
    return subscribeQueue(refresh);
  }, []);

  const selected = useMemo(
    () => entries.find((e) => e.clientId === selectedId) ?? null,
    [entries, selectedId],
  );

  const target = selected?.targetCount ?? null;
  const count = selected?.count ?? 0;
  const reached = target !== null && count >= target;
  const needsSync = !online || pending > 0 || !!selected?.dirty;

  const openAdd = () => {
    setEditing(null);
    setEditorOpen(true);
  };

  const openEdit = (entry: TasbeehEntry) => {
    setEditing(entry);
    setEditorOpen(true);
  };

  const confirmAction = () => {
    if (!confirmation) return;
    if (confirmation.kind === 'reset') reset(confirmation.entry.clientId);
    else remove(confirmation.entry.clientId);
    setConfirmation(null);
  };

  return (
    <div className="space-y-6">
      {/* Back */}
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-2 text-gray-500 hover:text-primary-500 dark:text-gray-400 dark:hover:text-primary-400 transition-colors group"
      >
        <ChevronRight className="w-5 h-5 transition-transform group-hover:-translate-x-1" />
        <span className="text-sm font-medium">العودة لقائمة الأذكار</span>
      </button>

      {/* Header */}
      <Card padding="md">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0">
              <CircleDot className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-gray-900 dark:text-white">
                المسبحة الرقمية
              </h2>
              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                أذكارك التي تضيفها بنفسك، بعدّاد خاص لكل ذكر — حتى دون اتصال
              </p>
            </div>
          </div>
          {entries.length > 0 && (
            <Button
              icon={<Plus className="w-4 h-4" />}
              onClick={openAdd}
              aria-label="إضافة ذكر"
              className="shrink-0"
            >
              إضافة ذكر
            </Button>
          )}
        </div>
      </Card>

      {/* Sync state */}
      {needsSync && (
        <div
          role="status"
          aria-live="polite"
          className={`items-center gap-2 text-xs text-amber-700 dark:text-amber-300 ${
            online ? 'hidden sm:flex' : 'flex'
          }`}
        >
          {!online ? (
            <WifiOff className="w-4 h-4 shrink-0" />
          ) : (
            <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
          )}
          <span>
            {!online
              ? 'أنت غير متصل — كل التغييرات محفوظة وستُزامن تلقائياً عند عودة الاتصال'
              : 'جارٍ مزامنة تغييراتك...'}
          </span>
        </div>
      )}

      {loading && entries.length === 0 ? (
        <Card padding="lg" className="text-center text-sm text-gray-500 dark:text-gray-400">
          <Loader2 className="w-6 h-6 mx-auto mb-2 animate-spin text-primary-500" />
          جارٍ تحميل المسبحة...
        </Card>
      ) : error && entries.length === 0 ? (
        <Card padding="md" className="border-red-200 dark:border-red-900/50">
          <div className="flex flex-col items-center gap-3 text-center">
            <AlertCircle className="w-8 h-8 text-red-500" />
            <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            <Button variant="secondary" size="sm" onClick={() => void load()}>
              إعادة المحاولة
            </Button>
          </div>
        </Card>
      ) : entries.length === 0 ? (
        <Card padding="none">
          <EmptyState
            icon={<CircleDot className="w-9 h-9" />}
            title="لم تضف أي ذكر بعد"
            description="ابدأ بإضافة ذكر من اختيارك، ثم استخدم العدّاد لتتبع عدد مرات ذكره."
            action={{ label: 'إضافة ذكر', onClick: openAdd }}
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {/* Dhikr selector */}
          <div
            className="flex gap-2 overflow-x-auto pb-2"
            role="tablist"
            aria-label="الأذكار المحفوظة"
          >
            {entries.map((entry) => (
              <button
                key={entry.clientId}
                type="button"
                role="tab"
                aria-selected={entry.clientId === selectedId}
                data-testid={`tasbeeh-entry-${entry.clientId}`}
                onClick={() => select(entry.clientId)}
                className={`shrink-0 max-w-[15rem] rounded-xl px-4 py-2 text-sm font-medium border transition-colors ${
                  entry.clientId === selectedId
                    ? 'bg-primary-600 text-white border-primary-600 shadow-md'
                    : 'bg-white dark:bg-dark-card text-gray-600 dark:text-gray-300 border-light-border dark:border-dark-border hover:bg-primary-50 dark:hover:bg-primary-900/20'
                }`}
              >
                <span className="block truncate" dir="rtl">{entry.text}</span>
                <span className="text-xs opacity-80 tabular-nums">
                  {entry.count}
                  {entry.targetCount !== null ? ` / ${entry.targetCount}` : ''}
                </span>
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            {selected && (
              <motion.div
                key={selected.clientId}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
              >
                <Card padding="lg" className="relative pb-16">
                  {/* Target indicator — top-left, subtle, omitted without a target */}
                  {target !== null && (
                    <span className="absolute top-3 left-4 text-[11px] text-amber-600 dark:text-amber-400 tabular-nums">
                      الهدف: {target}
                    </span>
                  )}

                  {/* Centered main content — shared horizontal center axis */}
                  <div className="flex flex-col items-center gap-4 sm:gap-6">
                    {/* Dhikr text — full width so wrapping never shifts the axis */}
                    <div className={`w-full text-center ${target !== null ? 'pt-4' : ''}`}>
                      <p
                        dir="rtl"
                        className="text-xl sm:text-2xl font-semibold leading-[1.8] text-gray-800 dark:text-gray-100 break-words"
                        data-testid="tasbeeh-text"
                      >
                        {selected.text}
                      </p>
                      {reached && (
                        <div className="flex items-center justify-center gap-2 mt-2 flex-wrap">
                          <Badge variant="success" size="sm">
                            <Check className="w-3 h-3 me-1" />
                            تم بلوغ الهدف
                          </Badge>
                        </div>
                      )}
                    </div>

                    {/* Circular counter — centered flex item */}
                    <button
                      type="button"
                      data-testid="tasbeeh-counter"
                      aria-label={`عدّ الذكر، العدد الحالي ${count}${target !== null ? ` من ${target}` : ''}`}
                      onClick={() => increment(selected.clientId)}
                      className={`relative w-40 h-40 sm:w-44 sm:h-44 rounded-full flex flex-col items-center justify-center select-none touch-manipulation transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/50 ${
                        reached
                          ? 'bg-emerald-100 dark:bg-emerald-900/30 ring-4 ring-emerald-400/60'
                          : 'bg-primary-50 dark:bg-primary-900/20 ring-4 ring-primary-500/30 hover:ring-primary-500/50'
                      }`}
                    >
                      <span
                        className={`font-black tabular-nums leading-none ${
                          count > 99999
                            ? 'text-2xl sm:text-3xl'
                            : 'text-3xl sm:text-4xl'
                        } ${reached ? 'text-emerald-700 dark:text-emerald-300' : 'text-primary-700 dark:text-primary-300'}`}
                        data-testid="tasbeeh-count"
                      >
                        {count}
                      </span>
                      <span className="mt-3 text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                        اضغط للعدّ
                      </span>
                    </button>
                  </div>

                  {/* Per-dhikr actions — absolute bottom-left, icon-only row */}
                  <div className="absolute bottom-4 left-4 flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="md"
                      icon={<Pencil className="w-4 h-4" />}
                      onClick={() => openEdit(selected)}
                      aria-label={`تعديل الذكر ${selected.text}`}
                    />
                    <Button
                      variant="ghost"
                      size="md"
                      icon={<RotateCcw className="w-4 h-4" />}
                      onClick={() =>
                        setConfirmation({ kind: 'reset', entry: selected })
                      }
                      aria-label={`إعادة تعيين عداد ${selected.text}`}
                    />
                    <Button
                      variant="ghost"
                      size="md"
                      icon={<Trash2 className="w-4 h-4" />}
                      onClick={() =>
                        setConfirmation({ kind: 'delete', entry: selected })
                      }
                      aria-label={`حذف الذكر ${selected.text}`}
                      className="text-red-600 dark:text-red-400"
                    />
                  </div>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <TasbeehDhikrModal
        open={editorOpen}
        entry={editing}
        onClose={() => setEditorOpen(false)}
        onSave={(text, targetCount) => {
          if (editing) update(editing.clientId, text, targetCount);
          else add(text, targetCount);
        }}
      />

      <Modal
        open={confirmation !== null}
        onClose={() => setConfirmation(null)}
        title={
          confirmation?.kind === 'delete' ? 'حذف الذكر' : 'إعادة تعيين العدّاد'
        }
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
            {confirmation?.kind === 'delete'
              ? `سيتم حذف «${confirmation.entry.text}» نهائياً. لا يمكن التراجع عن هذا الإجراء.`
              : `سيتم تصفير عدّاد «${confirmation?.entry.text ?? ''}». لا يمكن التراجع عن هذا الإجراء.`}
          </p>
          <div className="flex gap-3">
            <Button
              variant="ghost"
              className="flex-1"
              onClick={() => setConfirmation(null)}
            >
              إلغاء
            </Button>
            <Button
              variant={confirmation?.kind === 'delete' ? 'danger' : 'primary'}
              className="flex-1"
              onClick={confirmAction}
              aria-label={
                confirmation?.kind === 'delete'
                  ? 'تأكيد الحذف'
                  : 'تأكيد إعادة التعيين'
              }
            >
              {confirmation?.kind === 'delete' ? 'حذف' : 'إعادة تعيين'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
