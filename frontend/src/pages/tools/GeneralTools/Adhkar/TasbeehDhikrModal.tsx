import { useEffect, useState } from 'react';
import { Modal, TextArea, Input, Button } from '@/components/UI';
import type { TasbeehEntry } from '@/pages/tools/GeneralTools/Adhkar/useTasbeehStore';

type TasbeehDhikrModalProps = {
  open: boolean;
  entry: TasbeehEntry | null;
  onClose: () => void;
  onSave: (text: string, targetCount: number | null) => void;
};

/**
 * Add/edit dialog for a user-created dhikr. The text is always entered by the
 * user — the app never supplies preset phrases. Whitespace-only text is rejected.
 */
export function TasbeehDhikrModal({
  open,
  entry,
  onClose,
  onSave,
}: TasbeehDhikrModalProps) {
  const [text, setText] = useState('');
  const [unlimited, setUnlimited] = useState(true);
  const [target, setTarget] = useState('33');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setText(entry?.text ?? '');
    setUnlimited(entry?.targetCount == null);
    setTarget(entry?.targetCount != null ? String(entry.targetCount) : '33');
    setError('');
  }, [open, entry]);

  const handleSave = () => {
    const clean = text.trim();
    if (!clean) {
      setError('يرجى إدخال نص الذكر');
      return;
    }
    const parsed = Number(target);
    const targetCount = unlimited
      ? null
      : Number.isInteger(parsed) && parsed >= 1 && parsed <= 1_000_000
        ? parsed
        : null;
    if (!unlimited && targetCount === null) {
      setError('أدخل هدفاً صحيحاً بين 1 و 1000000، أو اختر «بدون هدف»');
      return;
    }
    onSave(clean, targetCount);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={entry ? 'تعديل الذكر' : 'إضافة ذكر جديد'}
      description="اكتب نص الذكر الذي تريد عدّه بنفسك"
      size="sm"
    >
      <div className="space-y-4">
        <TextArea
          label="نص الذكر"
          required
          dir="rtl"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError('');
          }}
          placeholder="اكتب الذكر هنا..."
          error={error}
          className="min-h-[96px] leading-relaxed"
        />

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
            <input
              type="checkbox"
              checked={unlimited}
              onChange={(e) => setUnlimited(e.target.checked)}
              className="w-4 h-4 accent-primary-600"
            />
            بدون هدف (عدّ غير محدود)
          </label>
          {!unlimited && (
            <Input
              label="الهدف"
              type="text"
              inputMode="numeric"
              dir="ltr"
              value={target}
              onChange={(e) => setTarget(e.target.value.replace(/[^0-9]/g, ''))}
              helperText="سيتوقف العد عند هذا الرقم ويظهر تنبيه عند بلوغه"
            />
          )}
        </div>

        <div className="flex gap-3 pt-2">
          <Button variant="ghost" onClick={onClose} className="flex-1">
            إلغاء
          </Button>
          <Button onClick={handleSave} className="flex-1">
            حفظ
          </Button>
        </div>
      </div>
    </Modal>
  );
}
