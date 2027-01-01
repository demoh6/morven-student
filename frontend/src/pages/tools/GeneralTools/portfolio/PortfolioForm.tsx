import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award, BookOpen, Check, ChevronDown, ClipboardList, FileText, GraduationCap, HelpCircle, Lightbulb,
  MessagesSquare, Plus, Presentation, Stethoscope, Trash2, TrendingUp, User, Users, type LucideIcon,
} from 'lucide-react';
import { Badge, Button, Card, Input, TextArea } from '@/components/UI';
import type { Department, Entry, Field, PortfolioData, Section } from './sections';
import { entriesOf, formSections, imagesOf, isFilled } from './sections';
import PhotoField from './PhotoField';

type PortfolioFormProps = {
  department: Department;
  data: PortfolioData;
  /** Receives an updater, so photos that finish loading late never undo newer edits. */
  onChange: (update: (data: PortfolioData) => PortfolioData) => void;
  onError: (message: string) => void;
};

const icons: Record<string, LucideIcon> = {
  me: User, lec: Presentation, clin: Stethoscope, flip: GraduationCap, tbl: Users, case: FileText, q: HelpCircle,
  cert: Award, sdl: Lightbulb, log: BookOpen, form: TrendingUp, ref: MessagesSquare,
};

/** Ready answers as chips: each one adds its sentence to the box, or takes it back out. */
function Ideas({ field, value, onChange }: { field: Field; value: string; onChange: (value: string) => void }) {
  const lines = value.split('\n').filter((l) => l.trim());
  return (
    <div role="group" aria-label={`إجابات جاهزة: ${field.label}`} className="flex flex-wrap gap-2 mt-2">
      {field.ideas!.map(({ ar, en }) => {
        const active = lines.includes(en);
        return (
          <button
            key={en}
            type="button"
            aria-pressed={active}
            onClick={() => onChange((active ? lines.filter((l) => l !== en) : [...lines, en]).join('\n'))}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
              active
                ? 'bg-primary-600 border-primary-600 text-white'
                : 'border-light-border dark:border-dark-border text-gray-600 dark:text-gray-300 hover:border-primary-400 dark:hover:border-primary-500'
            }`}
          >
            {active ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {ar}
          </button>
        );
      })}
    </div>
  );
}

function TextField({ field, value, onChange }: { field: Field; value: string; onChange: (value: string) => void }) {
  const shared = {
    label: field.label,
    value,
    placeholder: field.placeholder,
    // English answers read left to right; an empty box follows the Arabic page.
    dir: value && field.type !== 'date' ? 'auto' : 'rtl',
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  if (field.type !== 'area') return <Input {...shared} type={field.type} className={field.type === 'date' ? 'dark:[color-scheme:dark]' : ''} />;
  return (
    <div>
      <TextArea {...shared} rows={3} className="!resize-y" />
      {field.ideas && <Ideas field={field} value={value} onChange={onChange} />}
    </div>
  );
}

export default function PortfolioForm({ department, data, onChange, onError }: PortfolioFormProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({ me: true });

  const updateEntry = (s: Section, index: number, patch: (e: Entry) => Entry) =>
    onChange((d) => ({ ...d, [s.id]: entriesOf(d, s).map((e, i) => (i === index ? patch(e) : e)) }));

  const fieldsOf = (s: Section, entry: Entry, index: number) => (
    <div className="space-y-4">
      {s.fields.map((f) => {
        if (f.type === 'img') {
          return (
            <PhotoField
              key={f.k}
              label={f.label}
              photos={imagesOf(entry, f.k)}
              onError={onError}
              onChange={(update) => updateEntry(s, index, (e) => ({ ...e, [f.k]: update(imagesOf(e, f.k)) }))}
            />
          );
        }
        const raw = entry[f.k];
        return (
          <TextField
            key={f.k}
            field={f}
            value={typeof raw === 'string' ? raw : ''}
            onChange={(value) => updateEntry(s, index, (e) => ({ ...e, [f.k]: value }))}
          />
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4">
      {formSections(department).map((s) => {
        const entries = entriesOf(data, s);
        const filled = entries.filter(isFilled).length;
        const isOpen = !!open[s.id];
        const Icon = icons[s.id] ?? ClipboardList;
        return (
          <Card key={s.id} padding="none">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen((o) => ({ ...o, [s.id]: !isOpen }))}
              className="w-full flex items-center gap-3 p-4 text-start"
            >
              <span className="w-10 h-10 shrink-0 rounded-xl bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0 font-semibold text-gray-900 dark:text-white">{s.ar}</span>
              <Badge variant={filled >= entries.length ? 'success' : 'neutral'}>
                {filled} من {entries.length}
              </Badge>
              <ChevronDown className={`w-5 h-5 shrink-0 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden"
                >
                  <div className="px-4 pb-4 space-y-4">
                    {s.note && <p className="text-sm text-gray-500 dark:text-gray-400">{s.note}</p>}
                    {!s.itemAr ? fieldsOf(s, entries[0], 0) : entries.map((entry, index) => (
                      <div key={index} className="rounded-xl border border-light-border dark:border-dark-border p-4">
                        <div className="flex items-center justify-between mb-4">
                          <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-100 text-xs font-bold text-primary-700 dark:bg-primary-900/30 dark:text-primary-400">{index + 1}</span>
                            <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">{s.itemAr} {index + 1}</span>
                          </div>
                          {index >= s.count && (
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<Trash2 className="w-4 h-4" />}
                              onClick={() => onChange((d) => ({ ...d, [s.id]: entriesOf(d, s).filter((_, i) => i !== index) }))}
                            >
                              حذف
                            </Button>
                          )}
                        </div>
                        {fieldsOf(s, entry, index)}
                      </div>
                    ))}
                    {s.more && (
                      <Button
                        variant="secondary"
                        className="w-full"
                        icon={<Plus className="w-4 h-4" />}
                        onClick={() => onChange((d) => ({ ...d, [s.id]: [...entriesOf(d, s), {}] }))}
                      >
                        إضافة
                      </Button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        );
      })}
    </div>
  );
}
