import type { Department, Entry, PortfolioData, Section } from './sections';
import { entriesOf, imagesOf, isFilled, textOf } from './sections';

/**
 * The exported portfolio as a list of blocks. Both writers (PDF and Word) and
 * the live preview consume this, so "what appears and in what order" is
 * decided only here. Blank entries and blank fields never reach the blocks.
 */
export interface Photo { src: string; caption?: string }
export interface LabelledText { label: string; text: string; inline: boolean }

export type Block =
  | { t: 'cover'; title: string[]; rows: [string, string][] }
  | { t: 'pageBreak' }
  | { t: 'heading'; level: 1 | 2; text: string; marks?: string }
  | { t: 'paragraph'; text: string }
  | { t: 'numbered'; items: string[] }
  | { t: 'entry'; title: string; meta?: string; fields: LabelledText[]; photos: Photo[]; photoHeight: number }
  | { t: 'photos'; photos: Photo[]; columns: number; photoHeight: number }
  | { t: 'table'; head: string[]; rows: string[][]; widths: number[]; boldLastRow?: boolean }
  | { t: 'answer'; question: string; marks: string; answer: string }
  | { t: 'empty'; text: string }
  /** Empty box: the mentor fills it in after submission. */
  | { t: 'feedback' }
  | { t: 'signoff'; totalMarks: string; committee: string; signatures: [string, string][] };

export interface DocumentOptions { hideEmpty: boolean }

const OBJECTIVES = [
  'Provide documented evidence of students’ participation and engagement in practical and educational activities conducted under faculty supervision.',
  'Support directed self-learning through structured academic tasks and learning activities assigned by faculty and documented within the portfolio.',
  'Promote self-directed learning by encouraging students to undertake independent learning activities and provide evidence of their learning and achievements.',
  'Develop reflective learning skills through structured self-reflection on students’ performance, learning experiences, strengths, and areas for improvement, supporting professional growth and lifelong learning.',
  'Document formative feedback and selected graded components to support monitoring of students’ progress and achievement of the intended learning outcomes.',
];
const BLANK = '……………………………';
const ORDINALS = ['1st', '2nd', '3rd'];

export const formatDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);

/** "7/7" + "5/8" -> "12/15"; empty unless every score is written as a fraction. */
export function totalScore(scores: string[]): string {
  const parts = scores.map((s) => /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(s));
  if (!parts.length || parts.some((p) => !p)) return '';
  const sum = (i: number) => +parts.reduce((a, p) => a + Number(p![i]), 0).toFixed(2);
  return `${sum(1)}/${sum(2)}`;
}

function entryBlock(s: Section, e: Entry, n: number): Block {
  const title = textOf(e, 'title');
  const imageFields = s.fields.filter((f) => f.type === 'img');
  return {
    t: 'entry',
    title: s.item ? `${s.item} ${n}${title ? `: ${title}` : ''}` : title || (s.title ?? ''),
    meta: formatDate(textOf(e, 'date')) || undefined,
    fields: s.fields
      .filter((f) => f.type !== 'img' && !['title', 'date'].includes(f.k) && textOf(e, f.k))
      .map((f) => ({ label: f.en, text: textOf(e, f.k), inline: f.type === 'text' })),
    photos: imageFields.flatMap((f) => imagesOf(e, f.k).map((src) => ({ src, caption: imageFields.length > 1 ? f.en : undefined }))),
    photoHeight: s.photoHeight,
  };
}

function sectionBody(s: Section, entries: Entry[]): Block[] {
  switch (s.layout) {
    case 'entries':
      return entries.map((e, i) => entryBlock(s, e, i + 1));
    case 'photos':
      return [{ t: 'photos', photos: entries.flatMap((e) => imagesOf(e, 'img').map((src) => ({ src }))), columns: 2, photoHeight: s.photoHeight }];
    case 'grid': {
      const photos = entries.flatMap((e) => imagesOf(e, 'img').map((src) => ({ src, caption: textOf(e, 'title') || undefined })));
      const named = entries.filter((e) => !imagesOf(e, 'img').length).map((e) => textOf(e, 'title'));
      return [
        ...(named.length ? [{ t: 'numbered', items: named } as Block] : []),
        ...(photos.length ? [{ t: 'photos', photos, columns: 2, photoHeight: s.photoHeight } as Block] : []),
      ];
    }
    case 'assessment': {
      const keys = ['week', 'topics', 'score', 'notes'];
      const rows = entries.map((e, i) => [String(i + 1), ...keys.map((k) => textOf(e, k))]);
      const photos = entries.flatMap((e, i) => imagesOf(e, 'img').map((src) => ({ src, caption: `${ORDINALS[i] ?? `${i + 1}th`} formative assessment` })));
      const hasText = entries.some((e) => keys.some((k) => textOf(e, k)));
      return [
        ...(hasText
          ? [{ t: 'table', head: ['Serial', 'Week', 'Topics', 'Score', 'Notes'], rows: [...rows, ['Total', '', '', totalScore(entries.map((e) => textOf(e, 'score')).filter(Boolean)), '']], widths: [0.11, 0.13, 0.4, 0.13, 0.23], boldLastRow: true } as Block]
          : []),
        ...(photos.length ? [{ t: 'photos', photos, columns: 3, photoHeight: s.photoHeight } as Block] : []),
      ];
    }
    case 'questions':
      return s.fields.map((f) => ({ t: 'answer', question: f.en, marks: '0.25 mark', answer: textOf(entries[0], f.k) }));
  }
}

export function buildDocument(department: Department, data: PortfolioData, options: DocumentOptions): Block[] {
  const me = data.me?.[0];
  const value = (k: string) => textOf(me, k) || BLANK;
  const visible = department.sections
    .map((s) => ({ s, entries: entriesOf(data, s).filter(isFilled) }))
    .filter(({ entries }) => entries.length > 0 || !options.hideEmpty);

  const blocks: Block[] = [
    {
      t: 'cover',
      title: ['Undergraduate Zagazig medical', 'student portfolio - 2026-2027', '(2023 bylaw)'],
      rows: [
        ['Student name', value('name')],
        ['Group', value('group')],
        ['Phase', 'II          Semester: S7'],
        ['Module', department.module],
        ['Mentor name', value('mentor')],
      ],
    },
    { t: 'pageBreak' },
    { t: 'heading', level: 1, text: 'The Objectives of the student portfolio' },
    { t: 'numbered', items: OBJECTIVES },
  ];

  let part = '';
  for (const { s, entries } of visible) {
    if (s.part && s.part.title !== part) {
      part = s.part.title;
      blocks.push({ t: 'heading', level: 1, text: s.part.title, marks: s.part.marks });
    }
    if (s.title) blocks.push({ t: 'heading', level: s.part ? 2 : 1, text: s.title, marks: s.marks });
    for (const text of s.instructions ?? []) blocks.push({ t: 'paragraph', text });
    if (entries.length) blocks.push(...sectionBody(s, entries));
    else blocks.push({ t: 'empty', text: 'Nothing has been added to this section.' });
  }
  blocks.push({ t: 'heading', level: 1, text: 'Mentor Feedback' }, { t: 'feedback' }, {
    t: 'signoff',
    totalMarks: department.totalMarks,
    committee: 'Prof. Amira Alsemeh',
    signatures: [
      ['Head of Department', department.headOfDepartment],
      ['Vice Dean of Education & Student Affairs', 'Prof. Mohamad Besher'],
      ['Dean of Faculty', 'Prof. Mahmoud Mostafa Taha'],
    ],
  });
  return blocks;
}

export const isRtl = (text: string) => {
  const m = /[A-Za-z\u00C0-\u024F\u0590-\u08FF\uFB1D-\uFEFC]/.exec(text);
  return !!m && /[\u0590-\u08FF\uFB1D-\uFEFC]/.test(m[0]);
};

/** Drops control characters that would break XML or PDF output. */
export const cleanText = (text: string) =>
  text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/[\u0000-\u0009\u000B-\u001F\u200B\uFEFF\uFFFE\uFFFF]/g, '');

export function fileBase(department: Department, data: PortfolioData): string {
  const name = textOf(data.me?.[0], 'name').replace(/[^\p{L}\p{M}\p{N} ]/gu, '').trim();
  return `${department.en} Portfolio${name ? ` - ${name}` : ''}`;
}
