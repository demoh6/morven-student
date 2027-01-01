import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from 'pdf-lib';
import type { FontKey, Measurer, Op, Page } from './layout';
import { MUTED, PAGE_H, PAGE_W } from './layout';
import { dataUrlBytes, type ImageMap } from './images';

const CSS_FONT: Record<FontKey, string> = { R: '', B: 'bold ', I: 'italic ', BI: 'italic bold ' };
const cssFont = (font: FontKey, size: number) => `${CSS_FONT[font]}${size}px "Times New Roman", Times, serif`;

async function embedFonts(pdf: PDFDocument): Promise<Record<FontKey, PDFFont>> {
  const [R, B, I, BI] = await Promise.all([
    StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic,
  ].map((f) => pdf.embedFont(f)));
  return { R, B, I, BI };
}

/** Text widths come from the PDF fonts, so page breaks are identical on every device. */
export async function createMeasurer(): Promise<Measurer> {
  const fonts = await embedFonts(await PDFDocument.create());
  const charset = new Set(fonts.R.getCharacterSet());
  const ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  const encodable = (text: string) => {
    for (const ch of text) if (ch !== '\n' && !charset.has(ch.codePointAt(0)!)) return false;
    return true;
  };
  const known = new Map<string, number>();
  const charWidth = (font: FontKey, ch: string) => {
    const key = font + ch;
    let w = known.get(key);
    if (w === undefined) known.set(key, (w = fonts[font].widthOfTextAtSize(ch, 1)));
    return w;
  };
  return {
    encodable,
    width(text, font, size) {
      // Summed per character: pdf-lib's own text width counts kerning that it does not draw.
      if (encodable(text)) return [...text].reduce((sum, ch) => sum + charWidth(font, ch === '\n' ? ' ' : ch), 0) * size;
      if (!ctx) return text.length * size * 0.5;
      ctx.font = cssFont(font, 100);
      return (ctx.measureText(text).width * size) / 100;
    },
  };
}

function roundedPath(ctx: CanvasRenderingContext2D, o: Extract<Op, { k: 'rect' }>) {
  const r = Math.min(o.r ?? 0, o.w / 2, o.h / 2);
  ctx.beginPath();
  ctx.moveTo(o.x + r, o.y);
  ctx.arcTo(o.x + o.w, o.y, o.x + o.w, o.y + o.h, r);
  ctx.arcTo(o.x + o.w, o.y + o.h, o.x, o.y + o.h, r);
  ctx.arcTo(o.x, o.y + o.h, o.x, o.y, r);
  ctx.arcTo(o.x, o.y, o.x + o.w, o.y, r);
  ctx.closePath();
}

function fillText(ctx: CanvasRenderingContext2D, o: Extract<Op, { k: 'text' }>, x: number, y: number) {
  ctx.font = cssFont(o.font, o.size);
  ctx.fillStyle = o.color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.direction = o.rtl ? 'rtl' : 'ltr';
  ctx.fillText(o.text, x, y, o.raw ? undefined : o.w + 0.5);
}

const pageLabel = (page: Page, total: number) => (page.number === 1 ? '' : `Page ${page.number} of ${total}`);

export function drawPage(canvas: HTMLCanvasElement, page: Page, total: number, scale: number, images: ImageMap, frame: string) {
  canvas.width = Math.round(PAGE_W * scale);
  canvas.height = Math.round(PAGE_H * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  const bg = images.get(frame);
  if (bg) ctx.drawImage(bg, 0, 0, PAGE_W, PAGE_H);
  for (const o of page.ops) {
    if (o.k === 'text') fillText(ctx, o, o.x, o.y);
    else if (o.k === 'image') {
      const img = images.get(o.src);
      if (img) ctx.drawImage(img, o.x, o.y, o.w, o.h);
    } else {
      roundedPath(ctx, o);
      if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
      if (o.stroke) {
        ctx.setLineDash(o.dash ? [4, 3] : []);
        ctx.strokeStyle = o.stroke;
        ctx.lineWidth = o.lw ?? 1;
        ctx.stroke();
      }
    }
  }
  const label = pageLabel(page, total);
  if (label) {
    ctx.font = cssFont('R', 10);
    ctx.fillStyle = MUTED;
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillText(label, PAGE_W / 2, 773);
  }
}

const color = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** Draws text the PDF fonts cannot encode (Arabic, symbols) using the browser's own shaping. */
async function rasterText(o: Extract<Op, { k: 'text' }>): Promise<{ bytes: Uint8Array; w: number; h: number; pad: number } | null> {
  const k = 4;
  const pad = o.size * 0.3;
  const w = o.w + pad * 2;
  const h = o.size * 1.7;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * k);
  canvas.height = Math.ceil(h * k);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(k, k);
  fillText(ctx, o, pad, o.size * 1.15);
  return { bytes: dataUrlBytes(canvas.toDataURL('image/png')), w: canvas.width / k, h: canvas.height / k, pad };
}

export interface Artwork { frame: Uint8Array; cover: Uint8Array; coverKey: string }

export async function writePdf(pages: Page[], art: Artwork, title: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setCreator('Morven Student');
  const fonts = await embedFonts(pdf);
  const frame = await pdf.embedJpg(art.frame);
  const embedded = new Map<string, PDFImage>([[art.coverKey, await pdf.embedJpg(art.cover)]]);
  const embed = async (src: string) => {
    let img = embedded.get(src);
    if (!img) {
      const bytes = dataUrlBytes(src);
      img = src.startsWith('data:image/png') ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      embedded.set(src, img);
    }
    return img;
  };

  for (const page of pages) {
    const p = pdf.addPage([PAGE_W, PAGE_H]);
    p.drawImage(frame, { x: 0, y: 0, width: PAGE_W, height: PAGE_H });
    for (const o of page.ops) {
      if (o.k === 'text') {
        if (!o.raw) p.drawText(o.text, { x: o.x, y: PAGE_H - o.y, size: o.size, font: fonts[o.font], color: color(o.color) });
        else {
          const r = await rasterText(o);
          if (r) p.drawImage(await pdf.embedPng(r.bytes), { x: o.x - r.pad, y: PAGE_H - (o.y - o.size * 1.15) - r.h, width: r.w, height: r.h });
        }
      } else if (o.k === 'image') {
        p.drawImage(await embed(o.src), { x: o.x, y: PAGE_H - o.y - o.h, width: o.w, height: o.h });
      } else {
        const r = Math.min(o.r ?? 0, o.w / 2, o.h / 2);
        const path = r
          ? `M${r},0 H${o.w - r} Q${o.w},0 ${o.w},${r} V${o.h - r} Q${o.w},${o.h} ${o.w - r},${o.h} H${r} Q0,${o.h} 0,${o.h - r} V${r} Q0,0 ${r},0 Z`
          : `M0,0 H${o.w} V${o.h} H0 Z`;
        p.drawSvgPath(path, {
          x: o.x, y: PAGE_H - o.y,
          color: o.fill ? color(o.fill) : undefined,
          borderColor: o.stroke ? color(o.stroke) : undefined,
          borderWidth: o.stroke ? o.lw ?? 1 : 0,
          borderDashArray: o.dash ? [4, 3] : undefined,
        });
      }
    }
    const label = pageLabel(page, pages.length);
    if (label) p.drawText(label, { x: (PAGE_W - fonts.R.widthOfTextAtSize(label, 10)) / 2, y: PAGE_H - 773, size: 10, font: fonts.R, color: color(MUTED) });
  }
  return pdf.save();
}
