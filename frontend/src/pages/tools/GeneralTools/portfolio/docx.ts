import JSZip from 'jszip';
import type { Block, Photo } from './document';
import { cleanText, isRtl } from './document';
import { BORDER, INK, MARGIN_X, MUTED, PAGE_H, PAGE_W, RED, TOP, contain, photoRows, tint, type ImageSizes, type PhotoHeights } from './layout';
import { dataUrlBytes } from './images';
import type { Artwork } from './render';

// Word measures pages in twentieths of a point and pictures in EMUs.
const tw = (pt: number) => Math.round(pt * 20);
const emu = (pt: number) => Math.round(pt * 12700);
const WIDTH = PAGE_W - MARGIN_X * 2;
/** Column grid shared by every table: divisible by 1, 2 and 3 photos per row. */
const GRID = 6;
const hex = (c: string) => c.replace('#', '');
const esc = (s: string) => cleanText(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface RunStyle { b?: boolean; i?: boolean; color?: string; size?: number }
interface ParaStyle { align?: 'center' | 'left'; keep?: boolean; before?: number; after?: number; rtl?: boolean; extra?: string; indent?: number; style?: string }

function run(text: string, s: RunStyle = {}): string {
  const rtl = isRtl(text);
  const size = Math.round((s.size ?? 11) * 2);
  return `<w:r><w:rPr>${s.b ? '<w:b/><w:bCs/>' : ''}${s.i ? '<w:i/><w:iCs/>' : ''}<w:color w:val="${hex(s.color ?? INK)}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${rtl ? '<w:rtl/>' : ''}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}

function para(content: string, s: ParaStyle = {}): string {
  return `<w:p><w:pPr>${s.style ? `<w:pStyle w:val="${s.style}"/>` : ''}${s.keep ? '<w:keepNext/>' : ''}${s.extra ?? ''}${s.rtl ? '<w:bidi/>' : ''}<w:spacing w:before="${tw(s.before ?? 0)}" w:after="${tw(s.after ?? 0)}"/>${s.indent ? `<w:ind w:left="${tw(s.indent)}" w:hanging="${tw(s.indent)}"/>` : ''}${s.align ? `<w:jc w:val="${s.align}"/>` : ''}</w:pPr>${content}</w:p>`;
}

/** User text: one paragraph per line, each with its own direction. */
const userText = (text: string, keep: boolean, size = 11) =>
  cleanText(text).split('\n').map((l) => para(run(l, { size }), { rtl: isRtl(l), keep })).join('');

interface CellStyle { span?: number; fill?: string; border?: string; width: number; left?: string; margins?: [number, number] }
function cell(content: string, s: CellStyle): string {
  const side = (n: string, v: string) => `<w:${n} ${v}/>`;
  const borders = s.border ?? '';
  const [mx, my] = s.margins ?? [8, 3];
  return `<w:tc><w:tcPr><w:tcW w:w="${tw(s.width)}" w:type="dxa"/>${s.span ? `<w:gridSpan w:val="${s.span}"/>` : ''}${borders ? `<w:tcBorders>${borders}</w:tcBorders>` : ''}${s.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(s.fill)}"/>` : ''}<w:tcMar>${side('top', `w:w="${tw(my)}" w:type="dxa"`)}${side('left', `w:w="${tw(mx)}" w:type="dxa"`)}${side('bottom', `w:w="${tw(my)}" w:type="dxa"`)}${side('right', `w:w="${tw(mx)}" w:type="dxa"`)}</w:tcMar><w:vAlign w:val="center"/></w:tcPr>${content}</w:tc>`;
}
const row = (cells: string, split = false, header = false) =>
  `<w:tr><w:trPr>${split ? '' : '<w:cantSplit/>'}${header ? '<w:tblHeader/>' : ''}</w:trPr>${cells}</w:tr>`;

function table(rows: string, widths: number[], outer: string | null, inner: string | null = null): string {
  const line = (n: string, c: string | null) => `<w:${n} w:val="${c ? 'single' : 'nil'}"${c ? ` w:sz="6" w:space="0" w:color="${hex(c)}"` : ''}/>`;
  const total = widths.reduce((a, w) => a + w, 0);
  return `<w:tbl><w:tblPr><w:tblW w:w="${tw(total)}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${['top', 'left', 'bottom', 'right'].map((n) => line(n, outer)).join('')}${line('insideH', inner)}${line('insideV', inner)}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${tw(w)}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
}
const gap = (pt: number) => `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${tw(pt)}" w:lineRule="exact"/></w:pPr></w:p>`;

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const graphic = (rid: string, id: number, w: number, h: number, outline: boolean) =>
  `<wp:docPr id="${id}" name="Picture ${id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${outline ? '<a:ln w="8890"><a:solidFill><a:srgbClr val="8793A5"/></a:solidFill></a:ln>' : ''}</pic:spPr></pic:pic></a:graphicData></a:graphic>`;

export async function writeDocx(blocks: Block[], sizes: ImageSizes, art: Artwork, accent: string, title: string, fitted: PhotoHeights = new Map()): Promise<Uint8Array> {
  // Word's own line heights differ slightly, so fitted photos get a little slack.
  const photoHeight = (b: Extract<Block, { t: 'entry' | 'photos' }>) => (fitted.has(b) ? fitted.get(b)! * 0.95 : b.photoHeight);
  const zip = new JSZip();
  const rels: string[] = [];
  const media = new Map<string, string>();
  let pictureId = 1;

  const mediaRel = (src: string): string => {
    let rid = media.get(src);
    if (!rid) {
      const n = media.size + 1;
      const ext = src.startsWith('data:image/png') ? 'png' : 'jpg';
      rid = `rIdImg${n}`;
      media.set(src, rid);
      zip.file(`word/media/image${n}.${ext}`, src === art.coverKey ? art.cover : dataUrlBytes(src));
      rels.push(`<Relationship Id="${rid}" Type="${REL}/image" Target="media/image${n}.${ext}"/>`);
    }
    return rid;
  };
  const picture = (src: string, w: number, h: number, outline = true) => {
    const rid = mediaRel(src);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${emu(w)}" cy="${emu(h)}"/>${graphic(rid, ++pictureId, w, h, outline)}</wp:inline></w:drawing></w:r>`;
  };

  const col = WIDTH / GRID;
  const grid = Array<number>(GRID).fill(col);
  const photoTableRows = (photos: Photo[], columns: number, maxH: number, keepLast: boolean): string => {
    const usable = photos.filter((p) => sizes.has(p.src));
    const perRow = Math.min(columns, Math.max(1, usable.length));
    const rows = photoRows(usable, perRow);
    return rows.map((r, ri) => {
      // A short last row shares the full width, so its photos stay centred.
      const span = GRID / r.length;
      const width = col * span;
      const keep = keepLast || ri < rows.length - 1;
      return row(r.map((p) => {
        const s = contain(sizes.get(p.src)!, WIDTH / perRow - 24, maxH);
        return cell(
          para(picture(p.src, s.w, s.h), { align: 'center', keep: keep || !!p.caption })
          + (p.caption ? para(run(p.caption, { i: true, size: 9.5, color: MUTED }), { align: 'center', before: 2, keep }) : ''),
          { span, width, margins: [6, 5] },
        );
      }).join(''));
    }).join('');
  };

  const body: string[] = [];
  let breakBefore = false;
  const pageBreak = () => {
    if (!breakBefore) return '';
    breakBefore = false;
    return '<w:pageBreakBefore/>';
  };

  for (const b of blocks) {
    switch (b.t) {
      case 'cover': {
        const w = PAGE_W - 124;
        const art1 = contain({ width: 1100, height: 566 }, 460, 240);
        const border = (c: string) => ['top', 'left', 'bottom', 'right'].map((n) => `<w:${n} w:val="single" w:sz="12" w:space="0" w:color="${hex(c)}"/>`).join('');
        body.push(
          table(row(cell(b.title.map((t, i) => para(run(t, { b: true, size: i === 2 ? 17 : 21, color: accent }), { align: 'center' })).join(''), { width: w, fill: tint(accent, 0.9), border: border(accent), margins: [8, 8] })), [w], accent),
          para(picture(art.coverKey, art1.w, art1.h, false), { align: 'center', before: 12, after: 12 }),
          table(row(cell(b.rows.map(([l, v]) => para(run(`${l}:  `, { b: true, size: 15, color: '#D9E4F5' }) + run(v, { b: true, size: 15, color: '#FFFFFF' }), { before: 4, after: 4 })).join(''), { width: w, fill: accent, border: border(accent), margins: [18, 10] })), [w], accent),
        );
        break;
      }
      case 'pageBreak': breakBefore = true; break;
      case 'heading': {
        const size = b.level === 1 ? 16 : 13;
        body.push(para(
          run(b.text, { b: true, size, color: accent }) + (b.marks ? run(`  (${b.marks})`, { b: true, size: size - 2, color: RED }) : ''),
          {
            style: b.level === 1 ? 'Heading1' : 'Heading2', keep: true, before: b.level === 1 ? 10 : 6, after: b.level === 1 ? 6 : 3,
            extra: pageBreak() + (b.level === 1 ? `<w:pBdr><w:bottom w:val="single" w:sz="10" w:space="2" w:color="${hex(accent)}"/></w:pBdr>` : ''),
          },
        ));
        break;
      }
      case 'paragraph': body.push(para(run(b.text, { i: true, size: 10.5, color: MUTED }), { keep: true, after: 6 })); break;
      case 'numbered':
        b.items.forEach((t, i) => body.push(para(`${run(`${i + 1}.`, { b: true, size: 11.5, color: accent })}<w:r><w:tab/></w:r>${run(t, { size: 11.5 })}`, { indent: 20, after: 5 })));
        break;
      case 'entry': {
        const photoCount = b.photos.filter((p) => sizes.has(p.src)).length;
        // Cards move to the next page as a whole unless they are clearly longer than one.
        const keep = photoCount <= 2 && b.fields.reduce((a, f) => a + f.text.length, 0) < 1500;
        const fieldXml = b.fields.map((f, i) => {
          const k = keep && (photoCount > 0 || i < b.fields.length - 1);
          return f.inline
            ? para(run(`${f.label}: `, { b: true, color: accent }) + run(f.text), { after: 4, keep: k })
            : para(run(f.label, { b: true, size: 10.5, color: accent }), { keep: true }) + userText(f.text, k) + gap(5);
        }).join('');
        const bar = `<w:left w:val="single" w:sz="24" w:space="0" w:color="${hex(accent)}"/>`;
        const hasBody = fieldXml || photoCount;
        const head = row(cell(
          para(run(b.title, { b: true, size: 12.5, color: accent }), { keep: !!hasBody, rtl: isRtl(b.title) })
          + (b.meta ? para(run(b.meta, { size: 10, color: MUTED }), { keep: !!hasBody, rtl: isRtl(b.meta) }) : ''),
          { span: GRID, width: WIDTH, fill: tint(accent, 0.91), border: bar, margins: [9, 4] },
        ));
        const rows = head
          + (fieldXml ? row(cell(fieldXml, { span: GRID, width: WIDTH, margins: [11, 5] }), true) : '')
          + photoTableRows(b.photos, 2, photoHeight(b), false);
        body.push(table(rows, grid, BORDER), gap(10));
        break;
      }
      case 'photos': {
        const rows = photoTableRows(b.photos, b.columns, photoHeight(b), false);
        if (rows) body.push(table(rows, grid, null), gap(8));
        break;
      }
      case 'table': {
        const widths = b.widths.map((w) => w * WIDTH);
        const line = (cells: string[], kind: 'head' | 'body' | 'total', i: number) => row(cells.map((c, n) => cell(
          para(run(c, { b: kind !== 'body', color: kind === 'head' ? '#FFFFFF' : INK }), { align: 'center', keep: kind !== 'total' && i < b.rows.length - 1, rtl: isRtl(c) }),
          { width: widths[n], fill: kind === 'head' ? accent : kind === 'total' ? tint(accent, 0.86) : i % 2 ? tint(accent, 0.95) : undefined, margins: [6, 3.5] },
        )).join(''), false, kind === 'head');
        body.push(table(line(b.head, 'head', -1) + b.rows.map((r, i) => line(r, b.boldLastRow && i === b.rows.length - 1 ? 'total' : 'body', i)).join(''), widths, BORDER, BORDER), gap(14));
        break;
      }
      case 'answer':
        body.push(
          para(run(b.question, { b: true, size: 12 }) + run(`  (${b.marks})`, { b: true, size: 10, color: RED }), { keep: true, after: 3 }),
          table(row(cell(b.answer ? userText(b.answer, false) : para(run('Not answered', { i: true, color: MUTED })), { width: WIDTH, margins: [11, 5] }), true), [WIDTH], BORDER),
          gap(10),
        );
        break;
      case 'empty': {
        const dashed = ['top', 'left', 'bottom', 'right'].map((n) => `<w:${n} w:val="dashed" w:sz="6" w:space="0" w:color="${hex(BORDER)}"/>`).join('');
        body.push(table(row(cell(para(run(b.text, { i: true, size: 10.5, color: MUTED }), { align: 'center' }), { width: WIDTH, border: dashed, margins: [8, 6] })), [WIDTH], BORDER), gap(10));
        break;
      }
      case 'feedback':
        body.push(table(
          `<w:tr><w:trPr><w:trHeight w:val="${tw(90)}" w:hRule="atLeast"/></w:trPr>${cell(para('', { keep: true }), { width: WIDTH, margins: [11, 6] }).replace('<w:vAlign w:val="center"/>', '<w:vAlign w:val="top"/>')}</w:tr>`,
          [WIDTH], BORDER,
        ), para('', { keep: true }));
        break;
      case 'signoff': {
        const w = WIDTH / 3;
        body.push(
          para(run('Student mark: ', { b: true, size: 12 }) + run('…………… ', { size: 12 }) + run(`/ ${b.totalMarks}`, { b: true, size: 12, color: RED }), { keep: true, after: 7 }),
          para(run('Academic mentor’s signature: ', { b: true, size: 12 }) + run('………………………………', { size: 12 }), { keep: true, after: 14 }),
          para(run('Portfolio committee: ', { b: true, size: 11.5, color: accent }) + run(b.committee, { b: true, size: 11.5 }), { keep: true, after: 18 }),
          table(
            row(b.signatures.map(([role]) => cell(para(run(role, { b: true, i: true, size: 10, color: accent }), { align: 'center', keep: true }), { width: w, margins: [3, 2] })).join(''))
            + row(b.signatures.map(([, name]) => cell(para(run(name, { b: true, size: 10.5 }), { align: 'center' }), { width: w, margins: [3, 2] })).join('')),
            [w, w, w], null,
          ),
        );
        break;
      }
    }
  }

  const header = `${XML}<w:hdr ${NS}><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${emu(PAGE_W)}" cy="${emu(PAGE_H)}"/><wp:wrapNone/>${graphic('rId1', 1, PAGE_W, PAGE_H, false)}</wp:anchor></w:drawing></w:r></w:p></w:hdr>`;
  const fieldRun = (code: string) => {
    const pr = `<w:rPr><w:color w:val="${hex(MUTED)}"/><w:sz w:val="20"/></w:rPr>`;
    return `<w:r>${pr}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${pr}<w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r>${pr}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${pr}<w:t>1</w:t></w:r><w:r>${pr}<w:fldChar w:fldCharType="end"/></w:r>`;
  };
  const muted = { size: 10, color: MUTED };
  const footer = `${XML}<w:ftr ${NS}>${para(run('Page ', muted) + fieldRun('PAGE') + run(' of ', muted) + fieldRun('NUMPAGES'), { align: 'center' })}</w:ftr>`;
  const emptyFooter = `${XML}<w:ftr ${NS}>${para('')}</w:ftr>`;
  const section = `<w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:headerReference w:type="first" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/><w:footerReference w:type="first" r:id="rIdF1"/><w:pgSz w:w="${tw(PAGE_W)}" w:h="${tw(PAGE_H)}"/><w:pgMar w:top="${tw(TOP)}" w:right="${tw(MARGIN_X)}" w:bottom="${tw(80)}" w:left="${tw(MARGIN_X)}" w:header="360" w:footer="300" w:gutter="0"/><w:titlePg/></w:sectPr>`;
  // Word requires a paragraph after a final table; keep it too small to open a new page.
  const document = `${XML}<w:document ${NS}><w:body>${body.join('')}${gap(1)}${section}</w:body></w:document>`;
  const heading = (n: number) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:outlineLvl w:val="${n - 1}"/></w:pPr></w:style>`;
  const styles = `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:bidi="ar-EG"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading(1)}${heading(2)}</w:styles>`;

  const relationships = (items: string) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
  const WML = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  zip.file('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${WML}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${WML}.styles+xml"/><Override PartName="/word/header1.xml" ContentType="${WML}.header+xml"/><Override PartName="/word/footer1.xml" ContentType="${WML}.footer+xml"/><Override PartName="/word/footer2.xml" ContentType="${WML}.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
  zip.file('_rels/.rels', relationships(`<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>`));
  zip.file('docProps/core.xml', `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title></cp:coreProperties>`);
  zip.file('word/document.xml', document);
  zip.file('word/styles.xml', styles);
  zip.file('word/header1.xml', header);
  zip.file('word/footer1.xml', footer);
  zip.file('word/footer2.xml', emptyFooter);
  zip.file('word/media/frame.jpg', art.frame);
  zip.file('word/_rels/header1.xml.rels', relationships(`<Relationship Id="rId1" Type="${REL}/image" Target="media/frame.jpg"/>`));
  zip.file('word/_rels/document.xml.rels', relationships(`<Relationship Id="rIdS" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rIdH" Type="${REL}/header" Target="header1.xml"/><Relationship Id="rIdF" Type="${REL}/footer" Target="footer1.xml"/><Relationship Id="rIdF1" Type="${REL}/footer" Target="footer2.xml"/>${rels.join('')}`));
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
