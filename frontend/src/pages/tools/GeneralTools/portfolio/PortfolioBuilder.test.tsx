import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const store = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock('./storage', async (original) => ({ ...(await original<typeof import('./storage')>()), loadPortfolio: store.load, savePortfolio: store.save }));
const laptop = vi.hoisted(() => ({ value: false }));
vi.mock('./useLaptop', () => ({ useLaptop: () => laptop.value }));
vi.mock('./images', async (original) => ({ ...(await original<typeof import('./images')>()), loadImages: async () => new Map() }));

import PortfolioBuilder from './PortfolioBuilder';

async function start(name: RegExp) {
  render(<PortfolioBuilder />);
  fireEvent.click(screen.getByRole('button', { name }));
  await screen.findByLabelText('اسم الطالب');
}

describe('PortfolioBuilder', () => {
  beforeEach(() => {
    laptop.value = false;
    store.load.mockReset().mockResolvedValue({});
    store.save.mockReset().mockResolvedValue(undefined);
  });

  it('opens the chosen department and saves what is typed under it', async () => {
    await start(/الأطفال/);
    expect(store.load).toHaveBeenCalledWith('pediatrics');
    expect(screen.getByText('الأسئلة المقالية')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('اسم الطالب'), { target: { value: 'Sara' } });
    await waitFor(() => expect(store.save).toHaveBeenCalledWith('pediatrics', { me: [{ name: 'Sara' }] }), { timeout: 2000 });
  });

  it('adds and removes extra entries only beyond the required count', async () => {
    await start(/الباطنة/);
    expect(screen.queryByText('الأسئلة المقالية')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /المحاضرات/ }));
    expect(screen.queryByRole('button', { name: 'حذف' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));
    expect(screen.getByText('المحاضرة 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    expect(screen.queryByText('المحاضرة 3')).toBeNull();
  });

  it('adds a ready answer and takes it back without touching typed text', async () => {
    await start(/الباطنة/);
    fireEvent.click(screen.getByRole('button', { name: /Self-Reflection/ }));
    const box = screen.getByLabelText<HTMLTextAreaElement>('ما الذي لم يسر بشكل جيد في هذا الموديول؟');
    fireEvent.change(box, { target: { value: 'Mine' } });
    const idea = screen.getByRole('button', { name: 'كمية المادة كبيرة' });
    fireEvent.click(idea);
    expect(box.value).toMatch(/^Mine\nThe amount of material/);
    fireEvent.click(idea);
    expect(box.value).toBe('Mine');
  });

  it('uses English only for the section names students know in English', async () => {
    await start(/الأطفال/);
    for (const b of screen.getAllByRole('button', { expanded: false })) fireEvent.click(b);
    const words = [...document.querySelectorAll('button, label, p, h2, h3, span')].map((e) => e.textContent ?? '');
    const hints = [...document.querySelectorAll('[placeholder]')].map((e) => e.getAttribute('placeholder') ?? '');
    const allowed = /PDF|Clinical Sessions|Flipped Classroom|Team-Based Learning \(TBL\)|Self-directed Learning|Incisional Academy|Formative Assessment|Self-Reflection/g;
    expect([...words, ...hints].filter((t) => /[A-Za-z]/.test(t.replace(allowed, '')))).toEqual([]);
  });

  it('shows the live preview on laptops only', async () => {
    await start(/الباطنة/);
    expect(screen.queryByText('المعاينة الحية')).toBeNull();
  });

  it('renders the live preview on a laptop', async () => {
    laptop.value = true;
    await start(/الباطنة/);
    expect(await screen.findByText('المعاينة الحية', undefined, { timeout: 4000 })).toBeTruthy();
  });
});
