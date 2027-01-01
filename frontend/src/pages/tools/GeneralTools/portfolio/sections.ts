export type DepartmentId = 'medicine' | 'pediatrics';
export type FieldType = 'text' | 'area' | 'date' | 'img';

/** A ready-made answer: shown in Arabic, written into the English file. */
export interface Idea { ar: string; en: string }

export interface Field {
  k: string;
  /** Arabic label in the input form; photo fields may leave it empty. */
  label: string;
  /** Label in the exported file, for fields that print one. */
  en: string;
  type: FieldType;
  placeholder?: string;
  ideas?: Idea[];
}

/** One filled-in form entry: text/date values are strings, photos are data URLs. */
export type Entry = Record<string, string | string[] | undefined>;
/** Every section stores a list of entries (single-form sections use index 0). */
export type PortfolioData = Record<string, Entry[]>;

/**
 * How a section is laid out in the exported file:
 *  - entries:    one framed card per entry
 *  - grid:       photos of all entries side by side, captioned by their title if given
 *  - photos:     a plain photo grid
 *  - assessment: score table followed by the score screenshots
 *  - questions:  question / answer boxes
 */
export type SectionLayout = 'entries' | 'grid' | 'photos' | 'assessment' | 'questions';

export interface Section {
  id: string;
  /** Title shown in the input form. */
  ar: string;
  note?: string;
  /** Numbered part this section belongs to in the official template. */
  part?: { title: string; marks: string };
  title?: string;
  marks?: string;
  instructions?: string[];
  layout: SectionLayout;
  /** Tallest a photo may be in the exported file, in points. */
  photoHeight: number;
  /** Required number of entries. */
  count: number;
  /** Entry label in the exported file. */
  item?: string;
  /** Entry label in the input form; sections without it hold a single form. */
  itemAr?: string;
  /** Whether the student may add entries beyond `count`. */
  more?: boolean;
  fields: Field[];
}

export interface Department {
  id: DepartmentId;
  ar: string;
  en: string;
  module: string;
  totalMarks: string;
  headOfDepartment: string;
  sections: Section[];
}

const text = (k: string, label: string, placeholder?: string, en = ''): Field => ({ k, label, en, type: 'text', placeholder });
const area = (k: string, label: string, placeholder?: string, en = ''): Field => ({ k, label, en, type: 'area', placeholder });
const date = (k: string, label: string): Field => ({ k, label, en: '', type: 'date' });
const photos = (k: string, label: string, en = ''): Field => ({ k, label, en, type: 'img' });
const reflection = (k: string, label: string, en: string, ideas: [string, string][]): Field => ({
  ...area(k, label, 'اختر من الإجابات الجاهزة أو اكتب إجابتك', en), ideas: ideas.map(([ar, text]) => ({ ar, en: text })),
});

export const studentSection: Section = {
  id: 'me', ar: 'بيانات الطالب', layout: 'entries', photoHeight: 0, count: 1,
  fields: [text('name', 'اسم الطالب', 'الاسم كما تريده على الغلاف'), text('group', 'المجموعة'), text('mentor', 'اسم المشرف')],
};

interface DepartmentSpec {
  lectures: number;
  lecturesWord: string;
  lecturesAr: string;
  clinical: number;
  flipped: number;
  tbl: number;
  marks: Record<'part1' | 'lec' | 'clin' | 'flip' | 'tbl' | 'part2' | 'case' | 'form', string>;
  caseExamples: string;
  essay: boolean;
}

function buildSections(d: DepartmentSpec): Section[] {
  const part1 = { title: '1- Evidence of Learning Activities', marks: d.marks.part1 };
  const part2 = { title: '2- Directed Self-learning', marks: d.marks.part2 };
  const sections: Section[] = [
    {
      id: 'lec', ar: 'المحاضرات', part: part1, title: 'Lectures', marks: d.marks.lec,
      note: `كويز أو أسايمنت من ${d.lecturesAr} لكل تخصص، ويمكنك إضافة أكثر.`,
      instructions: [`Students are required to upload ${d.lecturesWord} quizzes or assignments completed during the lectures of each speciality, as evidence of their participation and learning.`],
      layout: 'entries', photoHeight: 150, count: d.lectures, item: 'Lecture', itemAr: 'المحاضرة', more: true,
      fields: [text('title', 'عنوان المحاضرة'), date('date', 'تاريخ الحضور'), area('desc', 'وصف مختصر لمحتوى المحاضرة', undefined, 'Brief description of the lecture content'), photos('img', 'صورة الكويز أو الأسايمنت')],
    },
    {
      id: 'clin', ar: 'Clinical Sessions', part: part1, title: 'Clinical Evaluation Checklists', marks: d.marks.clin,
      note: 'ارفع صورة قائمة التقييم بعد توقيع المشرف.',
      instructions: [`Students are required to select ${d.clinical} clinical sessions involving real patients and upload a clear photo of the completed Clinical Evaluation Checklist for each session. Each checklist must be completed and signed by the clinical supervisor and include the date of evaluation.`],
      layout: 'entries', photoHeight: 205, count: d.clinical, item: 'Clinical session', itemAr: 'الجلسة',
      fields: [text('title', 'عنوان الجلسة'), date('date', 'تاريخ التقييم'), photos('img', 'صورة قائمة التقييم الموقّعة')],
    },
    {
      id: 'flip', ar: 'Flipped Classroom', part: part1, title: 'Flipped Classroom', marks: d.marks.flip,
      instructions: ['Students must provide documented evidence of attendance and active participation in the Flipped Classroom session, including submission of the completed flipped classroom checklist.'],
      layout: 'entries', photoHeight: 205, count: d.flipped, item: 'Flipped session', itemAr: 'الجلسة',
      fields: [text('title', 'عنوان الجلسة'), photos('chk', 'صورة قائمة التقييم', 'Flipped classroom checklist'), photos('img', 'صور من الجلسة', 'Photos')],
    },
    {
      id: 'tbl', ar: 'Team-Based Learning (TBL)', part: part1, title: 'Team-Based Learning (TBL): Team Application', marks: d.marks.tbl,
      instructions: ['Students should submit documented evidence of their participation in the Team-Based Learning (TBL) – Team Application component. This should include the completed case sheet discussed during the session, signed by the responsible faculty member, with the awarded grade clearly indicated.'],
      layout: 'entries', photoHeight: 205, count: d.tbl, item: 'TBL', itemAr: 'الجلسة',
      fields: [text('title', 'العنوان'), photos('img', 'صورة ورقة الحالة الموقّعة وعليها الدرجة'), text('irat', 'درجة الاختبار الفردي', undefined, 'IRAT score')],
    },
    {
      id: 'case', ar: 'الكيس شيت', part: part2, title: 'Case Sheet', marks: d.marks.case,
      note: 'تأكد أن الصور لا تُظهر اسم المريض أو أي شيء يعرّف به.',
      instructions: [
        `Select ONE clinical case from any ${d.caseExamples}, based on a case available at the hospital, and prepare a complete case sheet using the patient’s medical record.`,
        'Ensure patient confidentiality by omitting all personally identifiable information.',
      ],
      layout: 'entries', photoHeight: 290, count: 1,
      fields: [text('title', 'عنوان الحالة'), photos('img', 'صور الكيس شيت')],
    },
  ];
  if (d.essay) {
    sections.push({
      id: 'q', ar: 'الأسئلة المقالية', part: part2, title: 'Modified Essay Questions', marks: '3 marks',
      instructions: ['Students are required to answer the Modified Essay Questions uploaded by the Paediatrics staff member and document their answers in the portfolio.'],
      layout: 'entries', photoHeight: 205, count: 1, item: 'Question', itemAr: 'السؤال', more: true,
      fields: [area('q', 'نص السؤال', undefined, 'Question'), area('a', 'الإجابة', undefined, 'Answer'), photos('img', 'صورة الإجابة (اختياري)')],
    });
  }
  sections.push(
    {
      id: 'cert', ar: 'Incisional Academy', part: part2, title: 'Incisional Academy', marks: '1 mark',
      instructions: ['Insert 2 certificates of completed courses.'],
      layout: 'photos', photoHeight: 205, count: 2, itemAr: 'الشهادة',
      fields: [photos('img', '')],
    },
    {
      id: 'sdl', ar: 'Self-directed Learning', part: { title: '3- Self-directed Learning', marks: '1 mark' },
      note: '4 مواضيع لكل تخصص. لكل موضوع خريطة ذهنية أو بطاقة مراجعة، واحدة منهما تكفي.',
      instructions: ['Choose 4 topics for each speciality and design a mind map or flashcard for each.'],
      layout: 'grid', photoHeight: 205, count: 4, itemAr: 'الموضوع', more: true,
      fields: [text('title', 'اسم الموضوع (اختياري)'), photos('img', '')],
    },
    {
      id: 'log', ar: 'اللوج بوك', title: 'Logbook', marks: '1 mark',
      note: 'ارفع صفحات اللوج بوك بعد توقيعها.',
      instructions: ['Students are required to upload a clear photo/scan of the signed Logbook page of the different clinical sessions. The Logbook page must be completed and signed by the supervising staff member.'],
      layout: 'photos', photoHeight: 330, count: 1,
      fields: [photos('img', '')],
    },
    {
      id: 'form', ar: 'Formative Assessment', part: { title: '4- Formative Assessment', marks: d.marks.form },
      layout: 'assessment', photoHeight: 280, count: 3, itemAr: 'التقييم',
      fields: [text('week', 'الأسبوع'), text('topics', 'المواضيع'), text('score', 'الدرجة', 'مثال: 7/8'), text('notes', 'ملاحظات'), photos('img', 'لقطة شاشة للدرجة')],
    },
    {
      id: 'ref', ar: 'Self-Reflection', part: { title: '5- Self-Reflections', marks: '1 mark' },
      note: 'اضغط على إجابة جاهزة لتُكتب بالإنجليزية في الملف، ثم عدّلها أو اكتب إجابتك بدلاً منها.',
      layout: 'questions', photoHeight: 0, count: 1,
      fields: [
        reflection('a', 'ما الذي سار بشكل جيد في هذا الموديول؟', '1- What has gone well in this module?', [
          ['تحسّن أخذ التاريخ المرضي والفحص', 'My history taking and clinical examination skills improved through regular practice.'],
          ['ربطت المحاضرات بالحالات', 'I was able to link what I learned in lectures to real cases.'],
          ['شاركت في العمل الجماعي', 'I took an active part in team-based learning and group discussions.'],
          ['تواصلت جيداً مع المرضى', 'I became more confident when communicating with patients.'],
        ]),
        reflection('b', 'ما الذي لم يسر بشكل جيد في هذا الموديول؟', '2- What has not gone well in this module?', [
          ['صعوبة تنظيم الوقت', 'I found it difficult to manage my time between studying and clinical duties.'],
          ['كمية المادة كبيرة', 'The amount of material was large compared with the time available.'],
          ['تدريب عملي أقل من المطلوب', 'I did not get enough hands-on practice in some clinical skills.'],
          ['تأخرت في المراجعة', 'I left some of my revision until late in the module.'],
        ]),
        reflection('c', 'ما الذي ستفعله بشكل مختلف بعد ذلك؟', '3- What will you do differently after that?', [
          ['جدول أسبوعي للمراجعة', 'I will follow a weekly study plan and revise each topic soon after the lecture.'],
          ['تدريب أكثر على الفحص', 'I will practise clinical examination more often and ask for feedback.'],
          ['حل أسئلة أكثر', 'I will solve more questions regularly to check my understanding.'],
          ['تحضير قبل الجلسات', 'I will prepare for clinical sessions in advance.'],
        ]),
        reflection('d', 'ما الذي تحتاج المزيد منه في تعلّمك؟', '4- What do you need more of in your learning process?', [
          ['تدريب عند سرير المريض', 'I need more bedside teaching and supervised practice.'],
          ['ملاحظات من المشرفين', 'I need more regular feedback from my supervisors.'],
          ['نقاش حالات', 'I need more case discussions to improve my clinical reasoning.'],
          ['وقت للدراسة الذاتية', 'I need more protected time for self-directed study.'],
        ]),
      ],
    },
  );
  return sections;
}

export const departments: Record<DepartmentId, Department> = {
  medicine: {
    id: 'medicine', ar: 'الباطنة', en: 'Medicine', module: 'Medicine 1', totalMarks: '11', headOfDepartment: 'Prof. Khalid Hadhod',
    sections: buildSections({
      lectures: 2, lecturesWord: 'two', lecturesAr: 'محاضرتين', clinical: 4, flipped: 2, tbl: 1, essay: false,
      marks: { part1: '2.25 marks', lec: '0.5 mark', clin: '1 mark', flip: '0.5 mark', tbl: '0.25 mark', part2: '5 marks', case: '4 marks', form: '0.75 marks' },
      caseExamples: 'medicine subspecialty, such as chest, GIT or cardiology',
    }),
  },
  pediatrics: {
    id: 'pediatrics', ar: 'الأطفال', en: 'Paediatrics', module: 'Pediatrics', totalMarks: '18.5', headOfDepartment: 'Prof. Mohamad Sanad',
    sections: buildSections({
      lectures: 4, lecturesWord: 'four', lecturesAr: '4 محاضرات', clinical: 6, flipped: 4, tbl: 2, essay: true,
      marks: { part1: '4.5 marks', lec: '1 mark', clin: '3 marks', flip: '1 mark', tbl: '0.5 mark', part2: '8.5 marks', case: '4.5 marks', form: '1.5 marks' },
      caseExamples: 'paediatric subspecialty, such as paediatric nephrology or cardiology',
    }),
  },
};

export const formSections = (d: Department): Section[] => [studentSection, ...d.sections];

/** Entries of a section, padded with blanks up to the required count. */
export function entriesOf(data: PortfolioData, s: Section): Entry[] {
  const list = [...(data[s.id] ?? [])];
  while (list.length < s.count) list.push({});
  return list;
}

export const textOf = (e: Entry | undefined, k: string): string => {
  const v = e?.[k];
  return typeof v === 'string' ? v.trim() : '';
};
export const imagesOf = (e: Entry | undefined, k: string): string[] => {
  const v = e?.[k];
  return Array.isArray(v) ? v : [];
};
export const isFilled = (e: Entry): boolean =>
  Object.values(e).some((v) => (Array.isArray(v) ? v.length > 0 : !!v?.trim()));

export const allImages = (data: PortfolioData): string[] =>
  Object.values(data).flatMap((list) => list.flatMap((e) => Object.values(e).flatMap((v) => (Array.isArray(v) ? v : []))));

/** The official colour of headings and tables in the exported file. */
export const ACCENT = '#1F3F77';
