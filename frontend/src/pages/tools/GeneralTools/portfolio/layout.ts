import type { Block, Photo } from './document';
import { cleanText, isRtl } from './document';

/**
 * Small page-layout engine (units: points, US Letter like the official
 * template). It turns blocks into positioned drawing operations, which both
 * the on-screen preview and the PDF writer paint, so the two always match.
 */
export const PAGE_W = 612;
export const PAGE_H = 792;
export const MARGIN_X = 48;
export const TOP = 92;
export const BOTTOM = 708;
const WIDTH = PAGE_W - MARGIN_X * 2;
const HEIGHT = BOTTOM - TOP;

export const RED = '#C00000';
export const INK = '#1B2430';
export const MUTED = '#5B6676';
export const BORDER = '#B9C4D3';

export type FontKey = 'R' | 'B' | 'I' | 'BI';
export interface Measurer {
  /** False when the text needs browser shaping (Arabic, Greek, ≥ …). */
  encodable(text: string): boolean;
  width(text: string, font: FontKey, size: number): number;
}
export type ImageSizes = Map<string, { width: number; height: number }>;

export type Op =
  | { k: 'text'; x: number; y: number; w: number; text: string; size: number; font: FontKey; color: string; raw: boolean; rtl: boolean }
  | { k: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lw?: number; r?: number; dash?: boolean }
  | { k: 'image'; x: number; y: number; w: number; h: number; src: string };
/** Photo heights reduced so a card could finish its page, by block. */
export type PhotoHeights = Map<Block, number>;
export interface Page { ops: Op[]; number: number }

interface Run { text: string; font?: FontKey; color?: string; size?: number }
interface Segment { text: string; font: FontKey; color: string; size: number; w: number; raw: boolean }
interface Line { segs: Segment[]; w: number; size: number; rtl: boolean }
interface Atom {
  h: number;
  draw: (y: number) => Op[];
  /** Must stay on the same page as the next atom. */
  keep?: boolean;
  /** Inside a framed card: gets side borders, and closing lines at page breaks. */
  boxed?: boolean;
  /** Blank space, dropped at the top of a page. */
  gap?: boolean;
}

/** Light tint of a hex colour. */
export function tint(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount).toString(16).padStart(2, '0');
  return `#${mix(n >> 16)}${mix((n >> 8) & 255)}${mix(n & 255)}`;
}

/** Largest size that fits the box while keeping proportions. */
export function contain(size: { width: number; height: number }, maxW: number, maxH: number) {
  const k = Math.min(maxW / size.width, maxH / size.height);
  return { w: size.width * k, h: size.height * k };
}

/** Tallest a photo may be, in points: about half of the page. */
export const PHOTO_HEIGHT = 330;

/** Keeps photos large: a wide one takes the full width, and upright ones sit in pairs. */
export function photoRows(photos: Photo[], sizes: ImageSizes): Photo[][] {
  const rows: Photo[][] = [];
  let open: Photo[] | null = null;
  for (const p of photos) {
    const size = sizes.get(p.src);
    if (!size) continue;
    if (size.width > size.height * 1.1) {
      rows.push([p]);
      open = null;
    } else if (open) {
      open.push(p);
      open = null;
    } else rows.push(open = [p]);
  }
  return rows;
}

export function layoutDocument(blocks: Block[], m: Measurer, images: ImageSizes, accent: string, coverImage: string, fitted: PhotoHeights = new Map()): Page[] {
  const pages: Page[] = [];
  let ops: Op[] = [];
  let y = TOP;
  let previous: Atom | null = null;

  const newPage = () => {
    ops = [];
    pages.push({ ops, number: pages.length + 1 });
    y = TOP;
    previous = null;
  };

  // ── text ──────────────────────────────────────────────────────────────
  const wrap = (runs: Run[], width: number, size: number): Line[] => {
    const lines: Line[] = [];
    const rtl = isRtl(runs.map((r) => r.text).join(''));
    let line: Line = { segs: [], w: 0, size, rtl };
    const flush = () => {
      const last = line.segs[line.segs.length - 1];
      if (last) {
        const text = last.text.trimEnd();
        const w = m.width(text, last.font, last.size);
        line.w += w - last.w;
        last.text = text;
        last.w = w;
      }
      lines.push(line);
      line = { segs: [], w: 0, size, rtl };
    };
    const append = (token: string, run: Run, raw: boolean) => {
      const font = run.font ?? 'R';
      const color = run.color ?? INK;
      const runSize = run.size ?? size;
      const last = line.segs[line.segs.length - 1];
      const same = last && last.font === font && last.color === color && last.size === runSize && last.raw === raw;
      const text = same ? last.text + token : token;
      const w = m.width(text, font, runSize);
      const before = same ? last.w : 0;
      // The trailing space of the last word may hang past the edge.
      if (line.w - before + m.width(text.trimEnd(), font, runSize) > width) return false;
      if (same) { last.text = text; last.w = w; } else line.segs.push({ text, font, color, size: runSize, w, raw });
      line.w += w - before;
      return true;
    };
    for (const run of runs) {
      const text = cleanText(run.text);
      const raw = !m.encodable(text);
      text.split('\n').forEach((part, i) => {
        if (i) flush();
        for (const token of part.match(/\S+\s*|\s+/g) ?? []) {
          if (append(token, run, raw)) continue;
          if (line.segs.length) flush();
          if (append(token, run, raw)) continue;
          // One unbroken word wider than the line: split it by character.
          for (const ch of token) if (!append(ch, run, raw)) { flush(); append(ch, run, raw); }
        }
      });
    }
    if (line.segs.length || !lines.length) flush();
    return lines;
  };

  const drawLine = (l: Line, x: number, width: number, top: number, leading: number, align: 'start' | 'center' | 'left' = 'start'): Op[] => {
    let cx = align === 'center' ? x + (width - l.w) / 2 : l.rtl && align === 'start' ? x + width - l.w : x;
    const baseline = top + leading * 0.76;
    const segs = l.rtl ? [...l.segs].reverse() : l.segs;
    return segs.filter((s) => s.text).map((s) => {
      const op: Op = { k: 'text', x: cx, y: baseline, w: s.w, text: s.text, size: s.size, font: s.font, color: s.color, raw: s.raw, rtl: isRtl(s.text) };
      cx += s.w;
      return op;
    });
  };

  const textAtoms = (runs: Run[], o: { size: number; x?: number; width?: number; align?: 'center' | 'left'; boxed?: boolean; keepAll?: boolean; leading?: number }): Atom[] => {
    const x = o.x ?? MARGIN_X;
    const width = o.width ?? WIDTH;
    const leading = o.leading ?? o.size * 1.34;
    const lines = wrap(runs, width, o.size);
    return lines.map((l, i) => ({
      h: leading,
      boxed: o.boxed,
      // No single line left alone at the bottom or top of a page.
      keep: o.keepAll || (lines.length > 1 && (i === 0 || i === lines.length - 2)),
      draw: (top) => drawLine(l, x, width, top, leading, o.align),
    }));
  };
  const space = (h: number, boxed = false, keep = false): Atom => ({ h, boxed, keep, gap: !boxed, draw: () => [] });

  // ── flow ──────────────────────────────────────────────────────────────
  const hline = (at: number): Op => ({ k: 'rect', x: MARGIN_X, y: at - 0.4, w: WIDTH, h: 0.8, fill: BORDER });
  const sides = (top: number, h: number): Op[] => [
    { k: 'rect', x: MARGIN_X, y: top, w: 0.8, h, fill: BORDER },
    { k: 'rect', x: MARGIN_X + WIDTH - 0.8, y: top, w: 0.8, h, fill: BORDER },
  ];
  const breakPage = (next?: Atom) => {
    const split = previous?.boxed && next?.boxed;
    if (split) ops.push(hline(y));
    newPage();
    if (split) {
      ops.push(hline(y), ...sides(y, 5));
      y += 5;
    }
  };
  const place = (atoms: Atom[]) => {
    for (let i = 0; i < atoms.length;) {
      let j = i;
      while (j < atoms.length - 1 && atoms[j].keep) j++;
      const group = atoms.slice(i, j + 1);
      const h = group.reduce((a, g) => a + g.h, 0);
      if (y + h > BOTTOM + 0.01 && y > TOP && !(group.length === 1 && group[0].gap)) breakPage(group[0]);
      for (const a of group) {
        if (a.gap && y === TOP) continue;
        if (y + a.h > BOTTOM + 0.01 && y > TOP) {
          if (a.gap) continue;
          breakPage(a);
        }
        ops.push(...a.draw(y));
        if (a.boxed) ops.push(...sides(y, a.h));
        y += a.h;
        previous = a;
      }
      i = j + 1;
    }
  };
  const heightOf = (atoms: Atom[]) => atoms.reduce((a, g) => a + g.h, 0);

  /** Headings wait here so they always move together with what follows them. */
  let pending: Atom[] = [];
  const placeWithHeading = (atoms: Atom[], together: boolean) => {
    const lead = pending;
    pending = [];
    if (lead.length) lead[lead.length - 1] = { ...lead[lead.length - 1], keep: true };
    const tail = atoms[atoms.length - 1]?.gap ? atoms[atoms.length - 1].h : 0;
    const total = heightOf(lead) + heightOf(atoms) - tail;
    // Keep a card whole when it fits on one page, unless that would leave most of this page blank.
    if (together && total <= HEIGHT && y + total > BOTTOM && y - TOP > HEIGHT * 0.25) breakPage();
    place([...lead, ...atoms]);
  };

  /** Shrinks photos a little when that lets the whole block finish on the current page. */
  const placeWithPhotos = (b: Block, build: (h: number) => Atom[]) => {
    const lead = heightOf(pending);
    // The space after the block may be cut off at the page end.
    const fits = (atoms: Atom[]) => y + lead + heightOf(atoms.filter((a, i) => !(a.gap && i === atoms.length - 1))) <= BOTTOM;
    let atoms = build(PHOTO_HEIGHT);
    for (let k = 0.95; k > 0.77 && !fits(atoms); k -= 0.05) {
      const smaller = build(PHOTO_HEIGHT * k);
      if (fits(smaller)) {
        atoms = smaller;
        fitted.set(b, PHOTO_HEIGHT * k);
      }
    }
    placeWithHeading(atoms, true);
  };

  // ── photos ────────────────────────────────────────────────────────────
  const photoAtoms = (photos: Photo[], maxH: number, boxed: boolean): Atom[] => {
    const inset = boxed ? 12 : 0;
    const gutter = 12;
    return photoRows(photos, images).map((row): Atom => {
      const colW = (WIDTH - inset * 2 - gutter * (row.length - 1)) / row.length;
      const sizes = row.map((p) => contain(images.get(p.src)!, colW - 8, maxH));
      const rowH = Math.max(...sizes.map((s) => s.h));
      const captions = row.map((p) => (p.caption ? wrap([{ text: p.caption, font: 'I', color: MUTED }], colW, 9.5) : []));
      const captionH = Math.max(...captions.map((c) => c.length)) * 12.5;
      return {
        h: rowH + (captionH ? captionH + 4 : 0) + 12,
        boxed,
        draw: (top) => row.flatMap((p, i) => {
          const cellX = MARGIN_X + inset + i * (colW + gutter);
          const x = cellX + (colW - sizes[i].w) / 2;
          const iy = top + 4 + (rowH - sizes[i].h) / 2;
          return [
            { k: 'image', x, y: iy, w: sizes[i].w, h: sizes[i].h, src: p.src } as Op,
            { k: 'rect', x, y: iy, w: sizes[i].w, h: sizes[i].h, stroke: '#8793A5', lw: 0.7 } as Op,
            ...captions[i].flatMap((l, n) => drawLine(l, cellX, colW, top + 7 + rowH + n * 12.5, 12.5, 'center')),
          ];
        }),
      };
    });
  };

  const closeBox = (): Atom => ({ h: 5, boxed: true, draw: (top) => [hline(top + 5)] });

  // ── blocks ────────────────────────────────────────────────────────────
  const entryAtoms = (b: Extract<Block, { t: 'entry' }>, photoHeight: number): Atom[] => {
    const x = MARGIN_X + 12;
    const width = WIDTH - 24;
    const title = wrap([{ text: b.title, font: 'B', color: accent }], width, 12.5);
    const meta = b.meta ? wrap([{ text: b.meta, color: MUTED }], width, 10) : [];
    const barH = title.length * 16.5 + meta.length * 13.5 + 9;
    const atoms: Atom[] = [{
      h: barH, boxed: true, keep: true,
      draw: (top) => [
        { k: 'rect', x: MARGIN_X, y: top, w: WIDTH, h: barH, fill: tint(accent, 0.91) },
        hline(top),
        { k: 'rect', x: MARGIN_X, y: top, w: 3.5, h: barH, fill: accent },
        ...title.flatMap((l, i) => drawLine(l, x, width, top + 4.5 + i * 16.5, 16.5)),
        ...meta.flatMap((l, i) => drawLine(l, x, width, top + 4 + title.length * 16.5 + i * 13.5, 13.5)),
      ],
    }, space(6, true, true)];
    for (const f of b.fields) {
      if (f.inline) {
        atoms.push(...textAtoms([{ text: `${f.label}: `, font: 'B', color: accent }, { text: f.text }], { size: 11, x, width, boxed: true, align: 'left' }));
      } else {
        atoms.push(...textAtoms([{ text: f.label, font: 'B', color: accent }], { size: 10.5, x, width, boxed: true, keepAll: true }));
        atoms.push(...textAtoms([{ text: f.text }], { size: 11, x, width, boxed: true }));
      }
      atoms.push(space(5, true));
    }
    atoms.push(...photoAtoms(b.photos, photoHeight, true));
    atoms[atoms.length - 1] = { ...atoms[atoms.length - 1], keep: true };
    atoms.push(closeBox(), space(10));
    return atoms;
  };

  const tableAtoms = (b: Extract<Block, { t: 'table' }>): Atom[] => {
    const widths = b.widths.map((w) => w * WIDTH);
    const row = (cells: string[], kind: 'head' | 'body' | 'total', index: number): Atom => {
      const lines = cells.map((c, i) => wrap([{ text: c, font: kind === 'body' ? 'R' : 'B', color: kind === 'head' ? '#FFFFFF' : INK }], widths[i] - 12, 11));
      const h = Math.max(...lines.map((l) => l.length)) * 14.5 + 7;
      return {
        h, keep: kind === 'head',
        draw: (top) => {
          let x = MARGIN_X;
          return cells.flatMap((_, i) => {
            const cx = x;
            x += widths[i];
            const fill = kind === 'head' ? accent : kind === 'total' ? tint(accent, 0.86) : index % 2 ? tint(accent, 0.95) : '#FFFFFF';
            const textTop = top + (h - lines[i].length * 14.5) / 2;
            return [
              { k: 'rect', x: cx, y: top, w: widths[i], h, fill, stroke: BORDER, lw: 0.7 } as Op,
              ...lines[i].flatMap((l, n) => drawLine(l, cx + 6, widths[i] - 12, textTop + n * 14.5, 14.5, 'center')),
            ];
          });
        },
      };
    };
    return [
      row(b.head, 'head', 0),
      ...b.rows.map((r, i) => row(r, b.boldLastRow && i === b.rows.length - 1 ? 'total' : 'body', i)),
      space(14),
    ];
  };

  /** Framed box whose text may continue on the next page. */
  const boxAtoms = (atoms: Atom[], minHeight = 0): Atom[] => {
    const filler = Math.max(0, minHeight - heightOf(atoms));
    return [
      { h: 6, boxed: true, keep: true, draw: (top) => [hline(top)] },
      ...atoms,
      ...(filler ? [space(filler, true, true)] : []),
      closeBox(),
    ];
  };

  const drawCover = (b: Extract<Block, { t: 'cover' }>) => {
    const bannerH = 96;
    ops.push({ k: 'rect', x: 62, y: 98, w: PAGE_W - 124, h: bannerH, fill: tint(accent, 0.9), stroke: accent, lw: 1.4, r: 12 });
    b.title.forEach((t, i) => {
      const [l] = wrap([{ text: t, font: 'B', color: accent }], PAGE_W - 140, i === 2 ? 17 : 21);
      ops.push(...drawLine(l, 62, PAGE_W - 124, 107 + i * 27, 26, 'center'));
    });
    const art = contain({ width: 1100, height: 566 }, 460, 240);
    ops.push({ k: 'image', x: (PAGE_W - art.w) / 2, y: 208, w: art.w, h: art.h, src: coverImage });

    const x = 82;
    const width = PAGE_W - x * 2;
    const lines = b.rows.flatMap(([label, value]) => wrap([{ text: `${label}:  `, font: 'B', color: '#D9E4F5' }, { text: value, font: 'B', color: '#FFFFFF' }], width, 15));
    const leading = Math.min(30, 210 / lines.length);
    const h = lines.length * leading + 28;
    const top = 466;
    ops.push({ k: 'rect', x: 62, y: top, w: PAGE_W - 124, h, fill: accent, r: 16 });
    // Labels are English, so rows stay left-to-right even with an Arabic name.
    lines.forEach((l, i) => ops.push(...drawLine({ ...l, rtl: false }, x, width, top + 14 + i * leading, leading, 'left')));
  };

  newPage();
  for (const b of blocks) {
    switch (b.t) {
      case 'cover': drawCover(b); y = BOTTOM; break;
      case 'pageBreak': newPage(); break;
      case 'heading': {
        const size = b.level === 1 ? 16 : 13;
        const runs: Run[] = [{ text: b.text, font: 'B', color: accent }];
        if (b.marks) runs.push({ text: `  (${b.marks})`, font: 'B', color: RED, size: size - 2 });
        pending.push(space(b.level === 1 ? 10 : 4, false, true), ...textAtoms(runs, { size, keepAll: true }));
        if (b.level === 1) pending.push({ h: 9, keep: true, draw: (top) => [{ k: 'rect', x: MARGIN_X, y: top + 2, w: WIDTH, h: 1.3, fill: accent }] });
        else pending.push(space(2, false, true));
        break;
      }
      case 'paragraph':
        pending.push(...textAtoms([{ text: b.text, color: MUTED, font: 'I' }], { size: 10.5, keepAll: true }), space(6, false, true));
        break;
      case 'numbered':
        placeWithHeading([...b.items.flatMap((text, i) => {
          const atoms = textAtoms([{ text }], { size: 11.5, x: MARGIN_X + 20, width: WIDTH - 20 });
          const draw = atoms[0].draw;
          const [n] = wrap([{ text: `${i + 1}.`, font: 'B', color: accent }], 20, 11.5);
          atoms[0] = { ...atoms[0], draw: (top) => [...drawLine(n, MARGIN_X + 2, 18, top, 11.5 * 1.34, 'left'), ...draw(top)] };
          return [...atoms, space(5)];
        }), space(4)], false);
        break;
      case 'entry': placeWithPhotos(b, (h) => entryAtoms(b, h)); break;
      case 'photos': placeWithPhotos(b, (h) => [...photoAtoms(b.photos, h, false), space(8)]); break;
      case 'table': placeWithHeading(tableAtoms(b), true); break;
      case 'answer': {
        const x = MARGIN_X + 12;
        const width = WIDTH - 24;
        const body = textAtoms([b.answer ? { text: b.answer } : { text: 'Not answered', font: 'I', color: MUTED }], { size: 11, x, width, boxed: true });
        placeWithHeading([
          ...textAtoms([{ text: b.question, font: 'B' }, { text: `  (${b.marks})`, font: 'B', color: RED, size: 10 }], { size: 12, keepAll: true }),
          space(3, false, true),
          ...boxAtoms(body),
          space(10),
        ], true);
        break;
      }
      case 'empty': {
        const [l] = wrap([{ text: b.text, font: 'I', color: MUTED }], WIDTH - 24, 10.5);
        placeWithHeading([{
          h: 28,
          draw: (top) => [
            { k: 'rect', x: MARGIN_X, y: top, w: WIDTH, h: 28, stroke: BORDER, lw: 0.8, r: 5, dash: true },
            ...drawLine(l, MARGIN_X, WIDTH, top + 7, 14, 'center'),
          ],
        }, space(10)], true);
        break;
      }
      case 'feedback':
        // Stays on one page with the signatures below it.
        pending.push(...[...boxAtoms([], 84), space(12)].map((a) => ({ ...a, keep: true })));
        break;
      case 'signoff': {
        const colW = WIDTH / 3;
        const row = (runs: Run[], size: number): Atom[] => textAtoms(runs, { size, keepAll: true, leading: size * 1.7 });
        const atoms: Atom[] = [
          ...row([{ text: 'Student mark: ', font: 'B' }, { text: '…………… ' }, { text: `/ ${b.totalMarks}`, font: 'B', color: RED }], 12),
          ...row([{ text: 'Academic mentor’s signature: ', font: 'B' }, { text: '………………………………' }], 12),
          space(8, false, true),
          ...row([{ text: 'Portfolio committee: ', font: 'B', color: accent }, { text: b.committee, font: 'B' }], 11.5),
          space(14, false, true),
          {
            h: 46,
            draw: (top) => b.signatures.flatMap(([role, name], i) => {
              const x = MARGIN_X + i * colW;
              const roles = wrap([{ text: role, font: 'BI', color: accent }], colW - 10, 10);
              return [
                ...roles.flatMap((l, n) => drawLine(l, x, colW, top + n * 13, 13, 'center')),
                ...wrap([{ text: name, font: 'B' }], colW - 6, 10.5).flatMap((l, n) => drawLine(l, x, colW, top + 28 + n * 13, 14, 'center')),
              ];
            }),
          },
        ];
        placeWithHeading(atoms.map((a, i) => (i < atoms.length - 1 ? { ...a, keep: true } : a)), true);
        break;
      }
    }
  }
  return pages;
}
