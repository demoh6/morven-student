import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useAuthStore } from '@/pages/auth/useAuthStore';
import { useAdhkarStore } from '@/pages/tools/GeneralTools/Adhkar/useAdhkarStore';
import {
  useTasbeehStore,
  type TasbeehEntry,
} from '@/pages/tools/GeneralTools/Adhkar/useTasbeehStore';
import AdhkarPage from '@/pages/tools/GeneralTools/Adhkar/AdhkarPage';
import { scopedKey } from '@/storage/scope';

vi.mock('@/pages/tools/GeneralTools/Adhkar/adhkarApi', () => ({
  fetchApprovedAdhkar: vi.fn().mockResolvedValue({
    adhkar: [],
    officialEdits: [],
    officialDeletions: [],
  }),
  submitDhikrSubmission: vi.fn(),
  listDhikrSubmissions: vi.fn(),
  approveDhikrSubmission: vi.fn(),
  rejectDhikrSubmission: vi.fn(),
}));

function todayKey(): string {
  const now = new Date();
  const m = `${now.getMonth() + 1}`.padStart(2, '0');
  const d = `${now.getDate()}`.padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

function resetStores() {
  useAuthStore.setState({ user: null });
  useAdhkarStore.setState({
    currentCategory: null,
    tasbeehOpen: false,
    counts: {},
    day: todayKey(),
  });
  useTasbeehStore.setState({
    entries: [],
    selectedId: null,
    loading: false,
    error: null,
  });
}

beforeEach(() => {
  localStorage.clear();
  resetStores();
});

describe('useTasbeehStore (user-created entries only)', () => {
  it('rejects empty/whitespace text and keeps each counter independent', () => {
    const s = useTasbeehStore.getState();
    s.add('   ', 33);
    expect(useTasbeehStore.getState().entries).toHaveLength(0);

    s.add('سبحان الله', 3);
    s.add('الحمد لله', null);
    const [second, first] = useTasbeehStore.getState().entries;
    expect(first.text).toBe('سبحان الله');
    expect(second.text).toBe('الحمد لله');

    useTasbeehStore.getState().increment(first.clientId);
    useTasbeehStore.getState().increment(first.clientId);
    useTasbeehStore.getState().increment(second.clientId);
    const after = useTasbeehStore.getState().entries;
    expect(after.find((e) => e.clientId === first.clientId)?.count).toBe(2);
    expect(after.find((e) => e.clientId === second.clientId)?.count).toBe(1);
  });

  it('clamps at the target and leaves unlimited counters uncapped', () => {
    const s = useTasbeehStore.getState();
    s.add('سبحان الله وبحمده', 3);
    s.add('لا إله إلا الله', null);
    const [unlimited, limited] = useTasbeehStore.getState().entries;

    for (let i = 0; i < 5; i += 1) {
      useTasbeehStore.getState().increment(limited.clientId);
      useTasbeehStore.getState().increment(unlimited.clientId);
    }
    const entries = useTasbeehStore.getState().entries;
    expect(entries.find((e) => e.clientId === limited.clientId)?.count).toBe(3);
    expect(entries.find((e) => e.clientId === unlimited.clientId)?.count).toBe(5);
  });

  it('edits text/target without losing the count, resets and deletes individually', () => {
    const s = useTasbeehStore.getState();
    s.add('ذكر أول', 10);
    s.add('ذكر ثانٍ', null);
    const [other, target] = useTasbeehStore.getState().entries;
    useTasbeehStore.getState().increment(target.clientId);
    useTasbeehStore.getState().increment(target.clientId);

    useTasbeehStore.getState().update(target.clientId, 'ذكر معدّل', 2);
    let entry = useTasbeehStore.getState().entries.find(
      (e) => e.clientId === target.clientId,
    );
    expect(entry?.text).toBe('ذكر معدّل');
    expect(entry?.targetCount).toBe(2);
    expect(entry?.count).toBe(2);

    useTasbeehStore.getState().reset(target.clientId);
    entry = useTasbeehStore.getState().entries.find(
      (e) => e.clientId === target.clientId,
    );
    expect(entry?.count).toBe(0);
    expect(
      useTasbeehStore.getState().entries.find((e) => e.clientId === other.clientId)
        ?.count,
    ).toBe(0);

    useTasbeehStore.getState().remove(target.clientId);
    const remaining = useTasbeehStore.getState().entries;
    expect(remaining.some((e) => e.clientId === target.clientId)).toBe(false);
    expect(remaining.some((e) => e.clientId === other.clientId)).toBe(true);
  });

  it('persists entries and counts in the guest scope and survives rehydration', async () => {
    useTasbeehStore.getState().add('ذكر محفوظ', 5);
    const id = useTasbeehStore.getState().entries[0].clientId;
    useTasbeehStore.getState().increment(id);

    const key = scopedKey('tasbeeh');
    const raw = localStorage.getItem(key);
    expect(raw).toBeTruthy();

    // `setState` also persists, so restore the captured snapshot before
    // rehydrating to simulate a fresh page load.
    useTasbeehStore.setState({ entries: [], selectedId: null });
    localStorage.setItem(key, raw!);
    await useTasbeehStore.persist.rehydrate();
    const restored = useTasbeehStore.getState().entries.find((e) => e.clientId === id);
    expect(restored?.text).toBe('ذكر محفوظ');
    expect(restored?.count).toBe(1);
    expect(restored?.targetCount).toBe(5);
  });

  it('does not let a stale server snapshot discard offline-local changes', () => {
    useTasbeehStore.getState().add('ذكر محلي', 3);
    const local = useTasbeehStore.getState().entries[0];
    useTasbeehStore.getState().increment(local.clientId);

    const stale: TasbeehEntry = {
      ...local,
      text: 'نسخة قديمة',
      count: 0,
      dirty: false,
    };
    useTasbeehStore.getState().mergeServer([stale], new Set([local.clientId]));

    const merged = useTasbeehStore.getState().entries.find(
      (e) => e.clientId === local.clientId,
    );
    expect(merged?.text).toBe('ذكر محلي');
    expect(merged?.count).toBe(1);
    expect(merged?.dirty).toBe(true);
  });
});

describe('Tasbeeh sub-view inside AdhkarPage', () => {
  it('is reachable from the overview and adds/edits/counts/resets/deletes entries', async () => {
    const user = userEvent.setup();
    render(<AdhkarPage />);

    await user.click(screen.getByTestId('open-tasbeeh'));

    expect(await screen.findByText('لم تضف أي ذكر بعد')).toBeInTheDocument();

    // Add — whitespace-only is rejected with a visible validation message.
    await user.click(
      screen.getByRole('button', { name: /إضافة ذكر/ }) as HTMLButtonElement,
    );
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/نص الذكر/), '   ');
    await user.click(within(dialog).getByRole('button', { name: /حفظ/ }));
    expect(within(dialog).getByText('يرجى إدخال نص الذكر')).toBeInTheDocument();

    const textInput = within(dialog).getByLabelText(/نص الذكر/);
    await user.clear(textInput);
    await user.type(textInput, 'سبحان الله وبحمده');
    await user.click(within(dialog).getByLabelText(/بدون هدف/));
    await user.clear(within(dialog).getByLabelText('الهدف'));
    await user.type(within(dialog).getByLabelText('الهدف'), '3');
    await user.click(within(dialog).getByRole('button', { name: /حفظ/ }));

    expect(await screen.findByTestId('tasbeeh-text')).toHaveTextContent(
      'سبحان الله وبحمده',
    );
    expect(screen.getByTestId('tasbeeh-count')).toHaveTextContent('0');
    expect(screen.getByText('الهدف: 3')).toBeInTheDocument();

    // Count — clamps at the target and shows the reached state.
    const counter = screen.getByTestId('tasbeeh-counter');
    await user.click(counter);
    await user.click(counter);
    expect(screen.getByTestId('tasbeeh-count')).toHaveTextContent('2');
    await user.click(counter);
    expect(screen.getByTestId('tasbeeh-count')).toHaveTextContent('3');
    expect(screen.getByText('تم بلوغ الهدف')).toBeInTheDocument();
    await user.click(counter);
    expect(screen.getByTestId('tasbeeh-count')).toHaveTextContent('3');

    // Edit keeps the count.
    await user.click(screen.getByRole('button', { name: /تعديل الذكر/ }));
    const editDialog = await screen.findByRole('dialog');
    const editInput = within(editDialog).getByLabelText(/نص الذكر/);
    await user.clear(editInput);
    await user.type(editInput, 'ذكر معدّل');
    await user.click(within(editDialog).getByRole('button', { name: /حفظ/ }));
    expect(screen.getByTestId('tasbeeh-text')).toHaveTextContent('ذكر معدّل');
    expect(screen.getByTestId('tasbeeh-count')).toHaveTextContent('3');

    // Reset requires confirmation.
    await user.click(screen.getByRole('button', { name: /إعادة تعيين عداد/ }));
    const resetDialog = await screen.findByRole('dialog');
    expect(resetDialog).toHaveTextContent('سيتم تصفير عدّاد');
    await user.click(
      within(resetDialog).getByRole('button', { name: 'تأكيد إعادة التعيين' }),
    );
    expect(screen.getByTestId('tasbeeh-count')).toHaveTextContent('0');

    // Delete requires confirmation.
    await user.click(screen.getByRole('button', { name: /حذف الذكر/ }));
    const deleteDialog = await screen.findByRole('dialog');
    expect(deleteDialog).toHaveTextContent('نهائياً');
    await user.click(
      within(deleteDialog).getByRole('button', { name: 'تأكيد الحذف' }),
    );
    expect(await screen.findByText('لم تضف أي ذكر بعد')).toBeInTheDocument();
  });

  it('keeps the Tasbeeh out of the standalone tool list and returns to overview', async () => {
    const user = userEvent.setup();
    render(<AdhkarPage />);
    await user.click(screen.getByTestId('open-tasbeeh'));
    const back = await screen.findByRole('button', { name: /العودة لقائمة الأذكار/ });
    await user.click(back);
    expect(await screen.findByRole('button', { name: /أذكار الصباح والمساء/ })).toBeInTheDocument();
    expect(screen.queryByTestId('tasbeeh-counter')).not.toBeInTheDocument();
  });

  it('centers short and long Dhikr names on the same axis as the counter', async () => {
    const user = userEvent.setup();
    render(<AdhkarPage />);
    await user.click(screen.getByTestId('open-tasbeeh'));
    await screen.findByText('لم تضف أي ذكر بعد');

    const addEntry = async (phrase: string) => {
      await user.click(screen.getByRole('button', { name: /إضافة ذكر/ }));
      const dialog = await screen.findByRole('dialog');
      await user.type(within(dialog).getByLabelText(/نص الذكر/), phrase);
      await user.click(within(dialog).getByRole('button', { name: /حفظ/ }));
    };

    const assertCentered = async (phrase: string) => {
      await vi.waitFor(() =>
        expect(screen.getByTestId('tasbeeh-text')).toHaveTextContent(phrase),
      );
      const text = screen.getByTestId('tasbeeh-text');
      const counter = screen.getByTestId('tasbeeh-counter');
      expect(text.parentElement).toHaveClass('w-full', 'text-center');
      expect(counter.parentElement).toHaveClass('flex', 'flex-col', 'items-center');
      // Name container and counter are siblings in the same centered column.
      expect(counter.parentElement).toBe(text.parentElement?.parentElement);
      expect(counter.className).not.toMatch(/\b(m[lr]|[ps]e)-/);
    };

    await addEntry('سبحان الله');
    await assertCentered('سبحان الله');

    const longPhrase =
      'سبحان الله وبحمده سبحان الله العظيم أستغفر الله وأتوب إليه ولا حول ولا قوة إلا بالله العلي العظيم';
    await addEntry(longPhrase);
    await assertCentered(longPhrase);
  });
});
