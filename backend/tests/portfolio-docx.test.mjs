import { describe, it } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { generateDocx, DocxTemplateError } from "../dist/services/portfolio-docx.service.js";

const contentTypes = `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`;
const documentXml = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body><w:p><w:r><w:rPr><w:i/></w:rPr><w:t>الطالب: </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>{{student_</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>name}}</w:t></w:r></w:p><w:p><w:r><w:drawing><wp:inline><wp:extent cx="914400" cy="914400"/><a:graphic><a:graphicData><a:srcRect l="1000" r="2000"/><a:blip r:embed="rId3"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>عنوان عربي محفوظ</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Table {{course}}</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:sectPr><w:headerReference w:type="default" r:id="rId1"/><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`;

async function fixture() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", contentTypes);
  zip.file("_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/document.xml", documentXml);
  zip.file("word/_rels/document.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>`);
  zip.file("word/media/image1.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWPgEpH7DwABpAE8sdwFIwAAAABJRU5ErkJggg==", "base64"));
  zip.file("word/header1.xml", `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>{{header}}</w:t></w:r></w:p></w:hdr>`);
  zip.file("word/footer1.xml", `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>Footer {{rtl}}</w:t></w:r></w:p></w:ftr>`);
  return zip.generateAsync({ type: "uint8array" });
}

describe("DOCX-native portfolio generation", () => {
  it("replaces split-run anchors in body and table text and fills headers/footers without overlays", async () => {
    const source = await fixture();
    const original = source.slice();
    const output = await generateDocx(source, [
      { id: "name", label: "Name", type: "TEXT", defaultValue: "", placeholder: "{{student_name}}", docxLocation: { part: "word/document.xml", paragraph: 0, start: 8, end: 24 } },
      { id: "course", label: "Course", type: "TEXT", defaultValue: "", placeholder: "{{course}}" },
      { id: "header", label: "Header", type: "TEXT", defaultValue: "Header default", placeholder: "{{header}}" },
      { id: "rtl", label: "RTL", type: "TEXTAREA", defaultValue: "افتراضي", placeholder: "{{rtl}}" },
    ], { name: "Noura & Sami", course: "Civil <Engineering>", rtl: "مرحبا" });

    const zip = await JSZip.loadAsync(output);
    const body = await zip.file("word/document.xml").async("string");
    const header = await zip.file("word/header1.xml").async("string");
    const footer = await zip.file("word/footer1.xml").async("string");
    assert.match(body, /Noura &amp; Sami/);
    assert.match(body, /Civil &lt;Engineering&gt;/);
    assert.match(body, /<w:b\/>/);
    assert.match(body, /الطالب: /);
    assert.match(body, /عنوان عربي محفوظ/);
    assert.match(body, /w:pgSz/);
    assert.doesNotMatch(body, /\{\{/);
    assert.match(header, /Header default/);
    assert.match(footer, /مرحبا/);
    assert.doesNotMatch(output.toString(), /w:shd/);
    assert.deepEqual(source, original);
    assert.ok(await zip.file("[Content_Types].xml").async("string"));
  });

  it("replaces only the selected image relationship and keeps the original media untouched", async () => {
    const source = await fixture();
    const original = source.slice();
    const replacement = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWPgEpH7DwABpAE8sdwFIwAAAABJRU5ErkJggg==";
    const output = await generateDocx(source, [{ id: "logo", label: "Logo", type: "IMAGE", defaultValue: "", docxImageLocation: { part: "word/document.xml", relationshipId: "rId3" } }], { logo: replacement });
    const zip = await JSZip.loadAsync(output);
    const rels = await zip.file("word/_rels/document.xml.rels").async("string");
    const body = await zip.file("word/document.xml").async("string");
    assert.match(rels, /Target="media\/portfolio-field-logo\.png"/);
    assert.match(body, /<wp:extent cx="914400" cy="914400"\/>/);
    assert.match(body, /<a:srcRect l="1000" r="2000"\/>/);
    assert.ok(await zip.file("word/media/image1.png"));
    assert.ok(await zip.file("word/media/portfolio-field-logo.png"));
    assert.deepEqual(source, original);
  });

  it("requires an unambiguous text anchor and a stable image reference", async () => {
    const source = await fixture();
    await assert.rejects(
      generateDocx(source, [{ id: "bad", label: "Bad", type: "TEXT", defaultValue: "", placeholder: "missing" }], {}),
      (error) => error instanceof DocxTemplateError && error.code === "DOCX_PLACEHOLDER_INVALID",
    );
    await assert.rejects(
      generateDocx(source, [{ id: "image", label: "Photo", type: "IMAGE", defaultValue: "" }], {}),
      (error) => error instanceof DocxTemplateError && error.code === "DOCX_IMAGE_REFERENCE_INVALID",
    );
  });
});
