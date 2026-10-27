import { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { renderAsync } from 'docx-preview';
import { FileText, ImagePlus, Plus, Trash2, Upload } from 'lucide-react';
import { Button, Input } from '@/components/UI';
import type { TemplateFieldDefinition, TemplateFieldType } from '../model';
import { generateFieldId } from '../model';

interface Props {
  docxBytes: Uint8Array | null;
  docxName: string;
  fields: TemplateFieldDefinition[];
  onDocxChange: (file: { docxBytes: Uint8Array; docxName: string }) => void;
  onFieldsChange: (fields: TemplateFieldDefinition[]) => void;
}

interface TextBlock { part: string; paragraph: number; text: string }
export interface DocxImageReference { part: string; relationshipId: string; target: string }
interface DocxElements { textBlocks: TextBlock[]; images: DocxImageReference[] }
interface Selection { text: string; location: { part: string; paragraph: number; start: number; end: number } }
interface ImageSelection { location: { part: string; relationshipId: string } }

const DOCX_PARTS = /^word\/(document|header\d+|footer\d+|footnotes|endnotes)\.xml$/;

export async function readDocxElements(bytes: Uint8Array): Promise<DocxElements> {
  const zip = await JSZip.loadAsync(bytes);
  if (!zip.file('[Content_Types].xml') || !zip.file('word/document.xml')) throw new Error('ملف DOCX لا يحتوي على مستند Word صالح');
  const textBlocks: TextBlock[] = [];
  const images: DocxImageReference[] = [];
  for (const part of Object.keys(zip.files).filter((name) => DOCX_PARTS.test(name))) {
    const xml = await zip.file(part)?.async('string');
    if (!xml) continue;
    const document = new DOMParser().parseFromString(xml, 'application/xml');
    if (document.querySelector('parsererror')) throw new Error('تعذر قراءة محتوى مستند Word');
    Array.from(document.getElementsByTagNameNS('*', 'p')).forEach((paragraph, index) => {
      const text = Array.from(paragraph.getElementsByTagNameNS('*', 't')).map((node) => node.textContent ?? '').join('');
      if (text.trim()) textBlocks.push({ part, paragraph: index, text });
    });

    const relPath = `${part.slice(0, part.lastIndexOf('/') + 1)}_rels/${part.slice(part.lastIndexOf('/') + 1)}.rels`;
    const relXml = await zip.file(relPath)?.async('string');
    if (!relXml) continue;
    const relDoc = new DOMParser().parseFromString(relXml, 'application/xml');
    const relationships = new Map(Array.from(relDoc.getElementsByTagNameNS('*', 'Relationship')).map((rel) => [rel.getAttribute('Id') ?? '', rel.getAttribute('Target') ?? '']));
    for (const blip of Array.from(document.getElementsByTagNameNS('*', 'blip'))) {
      const relationshipId = blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
      const target = relationshipId ? relationships.get(relationshipId) : undefined;
      if (relationshipId && target) images.push({ part, relationshipId, target });
    }
  }
  return { textBlocks, images };
}

function normalizeText(value: string): string { return value.replace(/\s+/g, ' ').trim(); }

async function getImageBytes(src: string): Promise<Uint8Array | null> {
  if (src.startsWith('data:')) {
    const base64 = src.slice(src.indexOf(',') + 1);
    const binary = atob(base64);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  }
  if (src.startsWith('blob:')) {
    const response = await fetch(src);
    if (!response.ok) return null;
    return new Uint8Array(await response.arrayBuffer());
  }
  return null;
}

async function attachDocumentLocations(root: HTMLElement, zip: JSZip, elements: DocxElements): Promise<void> {
  const renderedParagraphs = Array.from(root.querySelectorAll<HTMLElement>('p'));
  const consumed = new Map<string, number>();
  for (const paragraph of renderedParagraphs) {
    const text = normalizeText(paragraph.textContent ?? '');
    if (!text) continue;
    const candidates = elements.textBlocks.filter((block) => normalizeText(block.text) === text);
    if (!candidates.length) continue;
    const index = consumed.get(text) ?? 0;
    const block = candidates[index % candidates.length];
    consumed.set(text, index + 1);
    paragraph.dataset.docxPart = block.part;
    paragraph.dataset.docxParagraph = String(block.paragraph);
    paragraph.dataset.docxText = block.text;
  }

  const refsByTarget = new Map<string, DocxImageReference[]>();
  for (const ref of elements.images) {
    const target = ref.target.startsWith('/') ? ref.target.slice(1) : `${ref.part.slice(0, ref.part.lastIndexOf('/') + 1)}${ref.target}`;
    const resolved = target.split('/').reduce<string[]>((segments, segment) => {
      if (segment === '..') segments.pop();
      else if (segment !== '.' && segment !== '') segments.push(segment);
      return segments;
    }, []).join('/');
    const refs = refsByTarget.get(resolved) ?? [];
    refs.push(ref);
    refsByTarget.set(resolved, refs);
  }
  const targetBytes = new Map<string, Uint8Array>();
  for (const target of refsByTarget.keys()) {
    const file = zip.file(target);
    if (file) targetBytes.set(target, await file.async('uint8array'));
  }
  const occurrences = new Map<string, number>();
  for (const image of Array.from(root.querySelectorAll<HTMLImageElement>('img'))) {
    const renderedBytes = await getImageBytes(image.src);
    if (!renderedBytes) continue;
    const matchedTarget = Array.from(targetBytes.entries()).find(([, source]) => source.length === renderedBytes.length && source.every((byte, index) => byte === renderedBytes[index]))?.[0];
    if (!matchedTarget) continue;
    const refs = refsByTarget.get(matchedTarget) ?? [];
    if (!refs.length) continue;
    const occurrence = occurrences.get(matchedTarget) ?? 0;
    const ref = refs[occurrence % refs.length];
    occurrences.set(matchedTarget, occurrence + 1);
    image.dataset.docxImagePart = ref.part;
    image.dataset.docxImageRelationship = ref.relationshipId;
    image.classList.add('cursor-pointer', 'outline-offset-2', 'hover:outline', 'hover:outline-2', 'hover:outline-primary-400');
  }
}

function readSelectionOffset(paragraph: HTMLElement, container: Node, offset: number): number {
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  range.setEnd(container, offset);
  return range.toString().length;
}

function highlightMappedFields(root: HTMLElement, fields: TemplateFieldDefinition[]): void {
  root.querySelectorAll('.docx-field-mapped').forEach((element) => element.classList.remove('docx-field-mapped'));
  for (const field of fields) {
    if (field.docxLocation) {
      const paragraph = root.querySelector<HTMLElement>(`[data-docx-part="${CSS.escape(field.docxLocation.part)}"][data-docx-paragraph="${field.docxLocation.paragraph}"]`);
      paragraph?.classList.add('docx-field-mapped');
    }
    if (field.docxImageLocation) {
      const selector = `[data-docx-image-part="${CSS.escape(field.docxImageLocation.part)}"][data-docx-image-relationship="${CSS.escape(field.docxImageLocation.relationshipId)}"]`;
      root.querySelector(selector)?.classList.add('docx-field-mapped');
    }
  }
}

export default function DocxTemplateEditor({ docxBytes, docxName, fields, onDocxChange, onFieldsChange }: Props) {
  const previewRef = useRef<HTMLDivElement>(null);
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;
  const [error, setError] = useState('');
  const [anchor, setAnchor] = useState<Selection | null>(null);
  const [imageAnchor, setImageAnchor] = useState<ImageSelection | null>(null);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    let active = true;
    const root = previewRef.current;
    if (!root) return;
    root.replaceChildren();
    if (!docxBytes) return;
    setRendering(true);
    setError('');
    void (async () => {
      try {
        const zip = await JSZip.loadAsync(docxBytes);
        if (!active) return;
        const elements = await readDocxElements(docxBytes);
        if (!active) return;
        await renderAsync(docxBytes, root, root, { className: 'portfolio-docx', breakPages: true, ignoreLastRenderedPageBreak: false, renderHeaders: true, renderFooters: true, renderFootnotes: true, renderEndnotes: true, useBase64URL: true });
        if (!active) return;
        await attachDocumentLocations(root, zip, elements);
        if (!active) return;
        highlightMappedFields(root, fieldsRef.current);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'تعذر عرض مستند Word');
      } finally { if (active) setRendering(false); }
    })();
    return () => { active = false; root.replaceChildren(); };
  }, [docxBytes]);

  useEffect(() => {
    if (previewRef.current) highlightMappedFields(previewRef.current, fields);
  }, [fields]);

  const upload = async (file?: File) => {
    if (!file) return;
    if (!/\.docx$/i.test(file.name) && file.type !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      setError('يرجى رفع مستند Word بصيغة DOCX.');
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    try {
      await readDocxElements(bytes);
      setError('');
      setAnchor(null);
      setImageAnchor(null);
      onDocxChange({ docxBytes: bytes, docxName: file.name });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'ملف DOCX غير صالح');
    }
  };

  const captureSelection = () => {
    previewRef.current?.querySelectorAll('.docx-image-selected').forEach((image) => image.classList.remove('docx-image-selected', 'outline', 'outline-2', 'outline-offset-2', 'outline-primary-500'));
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) { setAnchor(null); return; }
    const range = selection.getRangeAt(0);
    const node = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE ? range.commonAncestorContainer as Element : range.commonAncestorContainer.parentElement;
    const paragraph = node?.closest<HTMLElement>('[data-docx-part][data-docx-paragraph]');
    if (!paragraph || !range.startContainer || !range.endContainer || !paragraph.contains(range.startContainer) || !paragraph.contains(range.endContainer)) { setAnchor(null); return; }
    const start = readSelectionOffset(paragraph, range.startContainer, range.startOffset);
    const end = readSelectionOffset(paragraph, range.endContainer, range.endOffset);
    const text = paragraph.dataset.docxText?.slice(start, end) ?? '';
    if (!text.trim()) { setAnchor(null); return; }
    const leading = text.length - text.trimStart().length;
    const trailing = text.length - text.trimEnd().length;
    const selectedText = text.trim();
    setAnchor({ text: selectedText, location: { part: paragraph.dataset.docxPart ?? '', paragraph: Number(paragraph.dataset.docxParagraph), start: start + leading, end: end - trailing } });
    setImageAnchor(null);
  };

  const selectImage = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLImageElement>('img[data-docx-image-part][data-docx-image-relationship]');
    if (!target) return;
    event.preventDefault();
    previewRef.current?.querySelectorAll('.docx-image-selected').forEach((image) => image.classList.remove('docx-image-selected', 'outline', 'outline-2', 'outline-offset-2', 'outline-primary-500'));
    target.classList.add('docx-image-selected', 'outline', 'outline-2', 'outline-offset-2', 'outline-primary-500');
    setAnchor(null);
    setImageAnchor({ location: { part: target.dataset.docxImagePart ?? '', relationshipId: target.dataset.docxImageRelationship ?? '' } });
  };

  const addField = () => {
    if (anchor) {
      if (fields.some((field) => field.docxLocation?.part === anchor.location.part && field.docxLocation.paragraph === anchor.location.paragraph && field.docxLocation.start === anchor.location.start && field.docxLocation.end === anchor.location.end)) { setError('هذا النص مرتبط بحقل آخر بالفعل.'); return; }
      onFieldsChange([...fields, { id: generateFieldId(), label: anchor.text.slice(0, 60), type: 'TEXT', page: 1, x: 0, y: 0, width: 0, height: 0, defaultValue: '', required: false, originalText: anchor.text, placeholder: anchor.text, docxLocation: anchor.location }]);
    } else if (imageAnchor) {
      if (fields.some((field) => field.docxImageLocation?.part === imageAnchor.location.part && field.docxImageLocation.relationshipId === imageAnchor.location.relationshipId)) { setError('هذه الصورة مرتبطة بحقل آخر بالفعل.'); return; }
      onFieldsChange([...fields, { id: generateFieldId(), label: 'صورة', type: 'IMAGE', page: 1, x: 0, y: 0, width: 0, height: 0, defaultValue: '', required: false, docxImageLocation: imageAnchor.location }]);
    } else { setError('حدد نصاً أو صورة في المستند أولاً.'); return; }
    setAnchor(null);
    setImageAnchor(null);
    setError('');
  };

  const patchField = (id: string, patch: Partial<TemplateFieldDefinition>) => onFieldsChange(fields.map((field) => field.id === id ? { ...field, ...patch } : field));
  const setDefaultImage = (id: string, file?: File) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => patchField(id, { defaultValue: String(reader.result ?? '') });
    reader.readAsDataURL(file);
  };

  return (
    <section className="space-y-4 rounded-2xl border border-light-border dark:border-dark-border p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-white">
          <FileText className="w-4 h-4 text-primary-500" />
          مستند Word الأصلي
          {docxName && <span className="text-xs font-normal text-gray-500">{docxName}</span>}
        </div>
        <label className="cursor-pointer">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-primary-200 px-3 py-1.5 text-xs font-medium text-primary-600 hover:bg-primary-50 dark:border-primary-800 dark:text-primary-400">
            <Upload className="w-3.5 h-3.5" />{docxBytes ? 'استبدال DOCX' : 'رفع DOCX'}
          </span>
          <input className="hidden" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => void upload(event.target.files?.[0])} />
        </label>
      </div>
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
      {!docxBytes ? (
        <p className="text-xs text-gray-500">DOCX هو المصدر الأصلي للقالب. ارفع مستند Word يحتوي على النصوص التي تريد ربطها بالحقول.</p>
      ) : (
        <>
          <div className="max-h-[720px] overflow-auto rounded-xl bg-gray-100 p-3 dark:bg-dark-surface" onMouseUp={captureSelection} onClick={selectImage}>
            <div ref={previewRef} className="portfolio-docx-preview min-h-32" />
            {rendering && <p className="p-3 text-center text-xs text-gray-500">جارٍ عرض صفحات مستند Word…</p>}
          </div>
          <p className="text-xs text-gray-500">اسحب لتحديد نص أو انقر صورة في الصفحة لربطها بحقل. حدود اللون الأساسي تشير إلى عناصر مرتبطة بحقول.</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-xs text-gray-500">{anchor ? `النص المحدد: ${anchor.text}` : imageAnchor ? 'تم تحديد صورة مضمنة في المستند.' : 'حدد نصاً أو صورة في المستند لربطها بحقل.'}</span>
            <Button size="sm" onClick={addField} icon={<Plus className="w-3.5 h-3.5" />} disabled={!anchor && !imageAnchor}>إضافة حقل</Button>
          </div>
          <div className="space-y-3">
            {fields.map((field) => (
              <div key={field.id} className="grid grid-cols-1 gap-2 rounded-xl border border-light-border p-3 dark:border-dark-border sm:grid-cols-[1fr_1fr_1fr_auto]">
                <Input label="اسم الحقل" value={field.label} onChange={(event) => patchField(field.id, { label: event.target.value })} />
                {field.type === 'IMAGE' ? (
                  <div className="space-y-1">
                    <label className="text-xs text-gray-500">الصورة الافتراضية (اختياري)</label>
                    <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-light-border px-3 text-xs dark:border-dark-border">
                      <ImagePlus className="h-4 w-4" />{field.defaultValue ? 'تغيير الصورة الافتراضية' : 'رفع صورة افتراضية'}
                      <input type="file" accept="image/*" className="hidden" onChange={(event) => setDefaultImage(field.id, event.target.files?.[0])} />
                    </label>
                  </div>
                ) : (
                  <Input label="النص الأصلي المرتبط" value={field.placeholder ?? ''} readOnly />
                )}
                {field.type === 'IMAGE' ? <div className="flex items-end text-xs text-gray-500">ستبقى الصورة الأصلية عند عدم استبدالها.</div> : <Input label="القيمة الافتراضية (إعداد فقط)" value={field.defaultValue} onChange={(event) => patchField(field.id, { defaultValue: event.target.value })} />}
                <div className="flex items-end gap-2">
                  <select aria-label={`نوع ${field.label}`} className="h-10 min-w-24 rounded-xl border border-light-border bg-white px-2 text-xs dark:bg-dark-surface" value={field.type} onChange={(event) => patchField(field.id, { type: event.target.value as TemplateFieldType })}>
                    {field.type === 'IMAGE' ? <option value="IMAGE">صورة</option> : <><option value="TEXT">نص</option><option value="TEXTAREA">فقرة</option></>}
                  </select>
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={field.required} onChange={(event) => patchField(field.id, { required: event.target.checked })} />إلزامي</label>
                  <button type="button" aria-label={`حذف ${field.label}`} onClick={() => onFieldsChange(fields.filter((item) => item.id !== field.id))} className="rounded-lg p-2 text-red-500 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <style>{`.portfolio-docx-preview .docx-wrapper{padding:12px 0!important;background:transparent!important}.portfolio-docx-preview .docx{margin:0 auto 16px!important;box-shadow:0 2px 10px #0002}.portfolio-docx-preview [data-docx-part][data-docx-paragraph]:hover{outline:1px dashed #60a5fa;outline-offset:2px}.portfolio-docx-preview .docx-field-mapped{outline:2px dashed #60a5fa;outline-offset:2px}`}</style>
    </section>
  );
}
