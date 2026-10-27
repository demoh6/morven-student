import JSZip from 'jszip';
import path from 'path';
import sharp from 'sharp';

export class DocxTemplateError extends Error {
  code: string;
  constructor(message: string, code: string) { super(message); this.name = 'DocxTemplateError'; this.code = code; }
}

interface DocxLocation { part: string; paragraph: number; start: number; end: number }
interface DocxField { id: string; label: string; type: 'TEXT' | 'TEXTAREA' | 'IMAGE'; defaultValue: string; placeholder?: string; docxLocation?: DocxLocation; docxImageLocation?: { part: string; relationshipId: string } }

function decodeXmlText(text: string): string {
  return text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function encodeXmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function xmlAttribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return match?.[1]?.replace(/&amp;/g, '&').replace(/&quot;/g, '"') ?? null;
}

async function replaceDocxImage(zip: JSZip, location: NonNullable<DocxField['docxImageLocation']>, value: string, fieldId: string): Promise<void> {
  const data = /^data:image\/(png|jpeg|jpg|webp|gif|tiff);base64,([\s\S]+)$/i.exec(value);
  if (!data) throw new DocxTemplateError('صورة الحقل غير صالحة', 'DOCX_IMAGE_INVALID');
  const relationshipPath = `${path.posix.dirname(location.part)}/_rels/${path.posix.basename(location.part)}.rels`;
  const relationshipFile = zip.file(relationshipPath);
  if (!relationshipFile) throw new DocxTemplateError('تعذر العثور على مرجع الصورة في مستند Word', 'DOCX_IMAGE_REFERENCE_INVALID');
  let relationshipXml = await relationshipFile.async('string');
  const relationshipTag = [...relationshipXml.matchAll(/<Relationship\b[^>]*\/?\s*>/g)].map((match) => match[0]).find((tag) => xmlAttribute(tag, 'Id') === location.relationshipId);
  if (!relationshipTag || xmlAttribute(relationshipTag, 'TargetMode') === 'External' || !xmlAttribute(relationshipTag, 'Type')?.endsWith('/image')) throw new DocxTemplateError('مرجع صورة DOCX غير صالح', 'DOCX_IMAGE_REFERENCE_INVALID');
  const oldTarget = xmlAttribute(relationshipTag, 'Target');
  if (!oldTarget) throw new DocxTemplateError('مرجع صورة DOCX غير صالح', 'DOCX_IMAGE_REFERENCE_INVALID');
  const originalImagePath = path.posix.normalize(path.posix.join(path.posix.dirname(location.part), oldTarget));
  const originalImage = zip.file(originalImagePath);
  if (!originalImage || !originalImagePath.startsWith('word/media/')) throw new DocxTemplateError('ملف الصورة الأصلي غير موجود', 'DOCX_IMAGE_REFERENCE_INVALID');

  const extension = path.posix.extname(originalImagePath).slice(1).toLowerCase();
  const formats: Record<string, keyof import('sharp').FormatEnum> = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp', gif: 'gif', tif: 'tiff', tiff: 'tiff' };
  const outputFormat = formats[extension];
  if (!outputFormat) throw new DocxTemplateError(`صيغة الصورة .${extension} غير مدعومة للاستبدال`, 'DOCX_IMAGE_FORMAT_UNSUPPORTED');
  let imageBytes: Buffer;
  try {
    const source = Buffer.from(data[2], 'base64');
    if (!source.length || source.length > 20 * 1024 * 1024) throw new Error('invalid image size');
    imageBytes = await sharp(source, { limitInputPixels: 40_000_000 }).toFormat(outputFormat).toBuffer();
  } catch {
    throw new DocxTemplateError('تعذر قراءة الصورة البديلة أو تحويلها', 'DOCX_IMAGE_INVALID');
  }

  const safeId = fieldId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'image';
  let suffix = 0;
  let replacementPath = '';
  do {
    replacementPath = `word/media/portfolio-field-${safeId}${suffix ? `-${suffix}` : ''}.${extension}`;
    suffix += 1;
  } while (zip.file(replacementPath));
  zip.file(replacementPath, imageBytes);
  const newTarget = path.posix.relative(path.posix.dirname(location.part), replacementPath);
  relationshipXml = relationshipXml.replace(relationshipTag, relationshipTag.replace(/\bTarget="[^"]*"/, `Target="${newTarget}"`));
  zip.file(relationshipPath, relationshipXml);
}

function replacePlaceholderInParagraph(xml: string, placeholder: string, value: string, location?: DocxLocation, partName?: string): { xml: string; count: number } {
  let count = 0;
  let paragraphIndex = 0;
  const output = xml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, (paragraph) => {
    const currentParagraph = paragraphIndex++;
    if (location && (location.part !== partName || location.paragraph !== currentParagraph)) return paragraph;
    const nodes = [...paragraph.matchAll(/(<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/g)];
    const texts = nodes.map((node) => decodeXmlText(node[2]));
    const joined = texts.join('');
    const start = location ? location.start : joined.indexOf(placeholder);
    if (location && (location.end !== location.start + placeholder.length || joined.slice(location.start, location.end) !== placeholder)) return paragraph;
    if (start < 0) return paragraph;
    if (!location && joined.indexOf(placeholder, start + placeholder.length) >= 0) { count += 2; return paragraph; }
    const end = start + placeholder.length;
    let cursor = 0;
    const rebuilt = nodes.map((node, index) => {
      const nodeStart = cursor;
      const nodeEnd = cursor + texts[index].length;
      cursor = nodeEnd;
      if (nodeEnd <= start || nodeStart >= end) return node[0];
      const before = texts[index].slice(0, Math.max(0, start - nodeStart));
      const after = texts[index].slice(Math.max(0, end - nodeStart));
      const inserted = nodeStart <= start && start < nodeEnd ? value : '';
      const text = before + inserted + after;
      const opening = /xml:space=/.test(node[1]) || !/^\s|\s$/.test(text) ? node[1] : node[1].replace(/>$/, ' xml:space="preserve">');
      return `${opening}${encodeXmlText(text)}${node[3]}`;
    });
    count += 1;
    let rebuiltParagraph = paragraph;
    for (let i = nodes.length - 1; i >= 0; i -= 1) rebuiltParagraph = rebuiltParagraph.replace(nodes[i][0], `\u0000${i}\u0000`);
    return rebuiltParagraph.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => rebuilt[Number(index)]);
  });
  return { xml: output, count };
}

/** Replaces one exact text anchor in WordprocessingML across paragraphs and run splits. */
export async function generateDocx(templateBytes: Uint8Array, fields: DocxField[], values: Record<string, string>): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(templateBytes);
  const parts = Object.keys(zip.files).filter((name) => /^word\/(document|header\d+|footer\d+|footnotes|endnotes)\.xml$/.test(name));
  for (const field of fields) {
    if (field.type === 'IMAGE') {
      if (!field.docxImageLocation) throw new DocxTemplateError(`لم يتم ربط حقل الصورة «${field.label}» بصورة في مستند Word`, 'DOCX_IMAGE_REFERENCE_INVALID');
      const imageValue = values[field.id] || field.defaultValue;
      if (imageValue) await replaceDocxImage(zip, field.docxImageLocation, imageValue, field.id);
      continue;
    }
    if (!field.placeholder) throw new DocxTemplateError(`لم يتم ربط الحقل «${field.label}» بنص في مستند Word`, 'DOCX_PLACEHOLDER_REQUIRED');
    let found = 0;
    for (const partName of parts) {
      const part = zip.file(partName);
      if (!part) continue;
      const source = await part.async('string');
      const result = replacePlaceholderInParagraph(source, field.placeholder, values[field.id] ?? field.defaultValue, field.docxLocation, partName);
      if (result.count) { found += result.count; zip.file(partName, result.xml); }
    }
    if (found !== 1) throw new DocxTemplateError(`النص المرتبط بالحقل «${field.label}» يجب أن يظهر مرة واحدة (وجد ${found})`, 'DOCX_PLACEHOLDER_INVALID');
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
