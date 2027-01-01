import { beforeAll, describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { readFileSync } from 'node:fs';
import { buildDocument, fileBase, totalScore, type Block } from './document';
import { writeDocx } from './docx';
import { BOTTOM, layoutDocument, photoRows, type Measurer } from './layout';
import { createMeasurer, writePdf } from './render';
import { departments, type PortfolioData } from './sections';
import { keepKnown, parseBackup } from './storage';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const med = departments.medicine;
const ped = departments.pediatrics;
const dir = 'src/pages/tools/GeneralTools/portfolio/assets';
const art = { frame: new Uint8Array(readFileSync(`${dir}/page-frame.jpg`)), cover: new Uint8Array(readFileSync(`${dir}/cover.jpg`)), coverKey: 'cover' };
const sizes = new Map([[PNG, { width: 900, height: 1200 }]]);
let m: Measurer;
beforeAll(async () => { m = await createMeasurer(); });

const headings = (b: Block[]) => b.flatMap((x) => (x.t === 'heading' ? [x.text] : []));
const long = 'Autoimmune reaction two to four weeks after pharyngitis. '.repeat(160);
const busy: PortfolioData = {
  me: [{ name: 'Student Example', group: 'C2' }],
  lec: [{}, { title: 'UTI', date: '2026-11-28', desc: long, img: [PNG, PNG, PNG] }],
  form: [{ week: '7', topics: 'Bleeding', score: '7/7' }, {}, { week: '9', topics: 'Noisy breathing', score: '5/8' }],
  ref: [{ a: 'Good' }],
};

describe('portfolio document', () => {
  it('keeps the two departments to their own requirements and marks', () => {
    const count = (d: typeof med, id: string) => d.sections.find((s) => s.id === id)?.count;
    expect([count(med, 'lec'), count(med, 'clin'), count(med, 'flip'), count(med, 'tbl'), count(med, 'q')]).toEqual([2, 4, 2, 1, undefined]);
    expect([count(ped, 'lec'), count(ped, 'clin'), count(ped, 'flip'), count(ped, 'tbl'), count(ped, 'q')]).toEqual([4, 6, 4, 2, 1]);
  });

  it('skips blank entries and numbers the filled ones in order', () => {
    const entries = buildDocument(ped, busy, { hideEmpty: false }).filter((b) => b.t === 'entry');
    expect(entries.map((e) => e.t === 'entry' && e.title)).toEqual(['Lecture 1: UTI']);
  });

  it('prints only what the form asks for, with a fixed module name', () => {
    const old = { me: [{ name: 'A', module: 'Surgery' }], lec: [{ title: 'UTI', sp: 'Nephro', learn: 'LEARN' }], clin: [{ title: 'Chest', ref: 'REF' }], flip: [{ title: 'F', case: 'CASE', qa: 'QA' }], case: [{ sp: 'Oedema', hist: 'HIST' }], cert: [{ title: 'COURSE' }], fb: [{ text: 'FEEDBACK' }] };
    const out = JSON.stringify(buildDocument(med, keepKnown(old, med), { hideEmpty: false }));
    for (const gone of ['Surgery', 'Nephro', 'LEARN', 'REF', 'CASE', 'QA', 'HIST', 'COURSE', 'FEEDBACK', 'Portfolio contents']) expect(out).not.toContain(gone);
    expect(out).toContain('Medicine 1');
    expect(out).toContain('"title":"Oedema"');
    expect(JSON.stringify(buildDocument(ped, {}, { hideEmpty: false }))).toContain('["Module","Pediatrics"]');
  });

  it('accepts one picture per self-learning topic, with or without a name', () => {
    const data = keepKnown({ sdl: [{ title: 'AKI', map: [PNG] }, { card: [PNG] }] }, med);
    const grid = buildDocument(med, data, { hideEmpty: true }).find((b) => b.t === 'photos');
    expect(grid?.t === 'photos' && grid.photos.map((p) => p.caption)).toEqual(['AKI', undefined]);
  });

  it('shows one tidy note per empty section, or drops the section on request', () => {
    const shown = buildDocument(med, {}, { hideEmpty: false });
    expect(shown.filter((b) => b.t === 'empty')).toHaveLength(med.sections.length);
    const hidden = buildDocument(med, { log: [{ img: [PNG] }] }, { hideEmpty: true });
    expect(hidden.some((b) => b.t === 'empty')).toBe(false);
    expect(headings(hidden).slice(1)).toEqual(['Logbook', 'Mentor Feedback']);
  });

  it('keeps the part heading when the first section of the part is hidden', () => {
    const b = buildDocument(ped, { tbl: [{ irat: '6' }] }, { hideEmpty: true });
    expect(headings(b)).toContain('1- Evidence of Learning Activities');
  });

  it('adds up scores only when all are fractions', () => {
    expect(totalScore(['7/7', '5.5 / 8'])).toBe('12.5/15');
    expect(totalScore(['7/7', 'good'])).toBe('');
    expect(totalScore([])).toBe('');
  });

  it('names files safely and keeps Arabic names', () => {
    expect(fileBase(med, { me: [{ name: 'محمد / أحمد' }] })).toBe('Medicine Portfolio - محمد  أحمد');
    expect(fileBase(ped, {})).toBe('Paediatrics Portfolio');
  });
});

describe('page layout', () => {
  it.each([['empty', {}], ['busy', busy]])('keeps everything inside the page body (%s)', (_n, data) => {
    for (const hideEmpty of [true, false]) {
      const pages = layoutDocument(buildDocument(ped, data, { hideEmpty }), m, sizes, '#1F3F77', 'cover');
      for (const p of pages) {
        expect(p.ops.length).toBeGreaterThan(0);
        for (const o of p.ops) {
          expect(o.k === 'text' ? o.y : o.y + o.h).toBeLessThanOrEqual(BOTTOM + 1);
          expect(o.x).toBeGreaterThanOrEqual(0);
          expect(o.x + o.w).toBeLessThanOrEqual(566);
        }
      }
    }
  });

  it('never prints two lines of text over each other', () => {
    for (const p of layoutDocument(buildDocument(ped, busy, { hideEmpty: false }), m, sizes, '#1F3F77', 'cover')) {
      const t = p.ops.flatMap((o) => (o.k === 'text' ? [o] : []));
      t.forEach((a, i) => t.slice(i + 1).forEach((b) => {
        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        if (overlapX > 0.5) expect(Math.abs(a.y - b.y)).toBeGreaterThan(8);
      }));
    }
  });

  it('keeps the signatures on the same page as the feedback box', () => {
    // Different amounts of content before it move the feedback to every position on a page.
    for (let n = 1; n < 40; n++) {
      const data: PortfolioData = { ref: [{ a: 'line\n'.repeat(n) }] };
      const pages = layoutDocument(buildDocument(med, data, { hideEmpty: true }), m, sizes, '#1F3F77', 'cover');
      const pageOf = (text: string) => pages.findIndex((p) => p.ops.some((o) => o.k === 'text' && o.text.includes(text)));
      expect(pageOf('Student mark')).toBe(pageOf('Mentor Feedback'));
      expect(pageOf('Dean of Faculty')).toBe(pageOf('Mentor Feedback'));
    }
  });

  it('keeps a lecture and its large photo on one page', () => {
    for (const size of [{ width: 900, height: 1200 }, { width: 1600, height: 900 }]) {
      const data: PortfolioData = { lec: [{ title: 'UTI', desc: 'Short description.', img: [PNG] }] };
      const pages = layoutDocument(buildDocument(ped, data, { hideEmpty: true }), m, new Map([[PNG, size]]), '#1F3F77', 'cover');
      const page = pages.find((p) => p.ops.some((o) => o.k === 'text' && o.text.includes('UTI')))!;
      const photo = page.ops.find((o) => o.k === 'image' && o.src === PNG);
      expect(photo?.k === 'image' && photo.h).toBeGreaterThan(240);
    }
  });

  it('aligns Arabic text right and wraps unbroken words', () => {
    const pages = layoutDocument(buildDocument(med, { ref: [{ a: 'تعلمت الكثير', b: 'x'.repeat(400) }] }, { hideEmpty: true }), m, sizes, '#1F3F77', 'cover');
    const ops = pages.flatMap((p) => p.ops).flatMap((o) => (o.k === 'text' ? [o] : []));
    const ar = ops.find((o) => o.text.includes('تعلمت'))!;
    expect(ar.rtl && ar.raw).toBe(true);
    expect(ar.x + ar.w).toBeCloseTo(552, 0);
    expect(ops.filter((o) => /^x+$/.test(o.text)).length).toBeGreaterThan(1);
  });

  it('pairs upright photos, gives wide ones a full row and leaves out unreadable ones', () => {
    const tall = { width: 900, height: 1200 };
    const all = new Map([['a', tall], ['b', tall], ['c', { width: 1600, height: 900 }], ['d', tall]]);
    expect(photoRows(['a', 'b', 'c', 'x', 'd'].map((src) => ({ src })), all).map((r) => r.map((p) => p.src))).toEqual([['a', 'b'], ['c'], ['d']]);
  });
});

describe('exported files', () => {
  it('writes a PDF with one page per laid-out page', async () => {
    const pages = layoutDocument(buildDocument(ped, busy, { hideEmpty: false }), m, sizes, '#1F3F77', 'cover');
    const pdf = await PDFDocument.load(await writePdf(pages, art, 'x'));
    expect(pdf.getPageCount()).toBe(pages.length);
  });

  it('writes well-formed Word XML with every picture present', async () => {
    const data: PortfolioData = { ...busy, tbl: [{ title: 'a < b & "c" \u0001' }] };
    const zip = await JSZip.loadAsync(await writeDocx(buildDocument(ped, data, { hideEmpty: false }), sizes, art, '#1F3F77', 'A & B'));
    for (const name of Object.keys(zip.files).filter((n) => /\.(xml|rels)$/.test(n))) {
      const doc = new DOMParser().parseFromString(await zip.file(name)!.async('string'), 'application/xml');
      expect(doc.querySelector('parsererror'), name).toBeNull();
    }
    const rels = await zip.file('word/_rels/document.xml.rels')!.async('string');
    for (const [, target] of rels.matchAll(/Target="(media\/[^"]+)"/g)) expect(zip.file(`word/${target}`)).not.toBeNull();
  });
});

describe('backup files', () => {
  it('keeps known fields only and rejects other files', () => {
    const json = JSON.stringify({ me: [{ name: 'A', evil: 1 }], lec: [{ title: 5, img: [PNG, 'http://x/y.png'] }], other: [] });
    expect(parseBackup(json, med)).toEqual({ me: [{ name: 'A' }], lec: [{ img: [PNG] }] });
    expect(() => parseBackup('{"a":1}', med)).toThrow();
    expect(() => parseBackup('[]', med)).toThrow();
  });
});
