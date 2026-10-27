import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { readDocxElements } from './DocxTemplateEditor';

async function makeDocx(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types/>');
  zip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><w:body><w:p><w:r><w:t>اسم الطالب</w:t></w:r></w:p><w:p><w:r><w:drawing><a:blip r:embed="rLogo"/></w:drawing></w:r></w:p></w:body></w:document>');
  zip.file('word/_rels/document.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rLogo" Type="image" Target="media/logo.png"/></Relationships>');
  zip.file('word/media/logo.png', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWPgEpH7DwABpAE8sdwFIwAAAABJRU5ErkJggg==', { base64: true });
  return zip.generateAsync({ type: 'uint8array' });
}

describe('DOCX template visual editor source mapping', () => {
  it('maps rendered text paragraphs and embedded images to stable OOXML locations', async () => {
    const elements = await readDocxElements(await makeDocx());
    expect(elements.textBlocks).toEqual([{ part: 'word/document.xml', paragraph: 0, text: 'اسم الطالب' }]);
    expect(elements.images).toEqual([{ part: 'word/document.xml', relationshipId: 'rLogo', target: 'media/logo.png' }]);
  });
});
