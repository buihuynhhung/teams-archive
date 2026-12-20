import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib';
import type { ArchivedConversation, ArchivedMessage } from '../types/archive';
import { clusterChannelThreads, isChannelId, isChannelMessage } from './thread';

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 48;
const INNER = PAGE.width - MARGIN * 2;

function fmtTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function glyphWidth(font: PDFFont, text: string, size: number): number {
  if (!text) return 0;
  try {
    const w = font.widthOfTextAtSize(text, size);
    return Number.isFinite(w) ? w : 0;
  } catch {
    return 0;
  }
}

function sanitizeForFont(text: string, font: PDFFont, size = 10): string {
  const raw = (text || '')
    .replace(/\t/g, '  ')
    .replace(/\r/g, '')
    // eslint-disable-next-line no-control-regex -- strip control chars the font cannot draw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  let out = '';
  for (const ch of raw) {
    try {
      font.encodeText(ch);
      out += glyphWidth(font, ch, size) > 0 || ch === ' ' ? ch : '?';
    } catch {
      out += '?';
    }
  }
  return out;
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const width = Number.isFinite(maxWidth) && maxWidth > 8 ? maxWidth : INNER;
  const safe = sanitizeForFont(text || '', font, size);
  const lines: string[] = [];
  for (const para of safe.split(/\n/)) {
    if (!para) {
      lines.push('');
      continue;
    }
    let line = '';
    const tokens = para.split(/(\s+)/);
    for (const token of tokens) {
      const trial = line + token;
      if (glyphWidth(font, trial, size) <= width) {
        line = trial;
        continue;
      }
      if (line.trim()) lines.push(line.replace(/\s+$/, ''));
      if (glyphWidth(font, token, size) <= width) {
        line = token.replace(/^\s+/, '');
        continue;
      }
      let chunk = '';
      for (const ch of token) {
        if (glyphWidth(font, chunk + ch, size) > width && chunk) {
          lines.push(chunk);
          chunk = ch;
        } else chunk += ch;
      }
      line = chunk;
    }
    if (line) lines.push(line.replace(/\s+$/, ''));
  }
  return lines.length ? lines : [''];
}

type DrawCtx = {
  doc: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  y: number;
  pageNo: number;
};

function drawSafe(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  size: number,
  font: PDFFont,
  color: ReturnType<typeof rgb>,
) {
  const line = sanitizeForFont(text, font, size);
  if (!line || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(size)) return;
  page.drawText(line, { x, y, size, font, color });
}

function newPage(ctx: DrawCtx, title: string) {
  ctx.page = ctx.doc.addPage([PAGE.width, PAGE.height]);
  ctx.y = PAGE.height - MARGIN;
  ctx.pageNo += 1;
  drawSafe(ctx.page, title, MARGIN, PAGE.height - 28, 8, ctx.bold, rgb(0.4, 0.4, 0.45));
  drawSafe(ctx.page, String(ctx.pageNo), PAGE.width - MARGIN - 24, 22, 8, ctx.font, rgb(0.45, 0.45, 0.5));
}

function ensure(ctx: DrawCtx, title: string, need: number) {
  if (ctx.y - need < MARGIN + 16) {
    newPage(ctx, title);
  }
}

function drawLines(
  ctx: DrawCtx,
  title: string,
  lines: string[],
  size: number,
  font: PDFFont,
  indent = 0,
  color = rgb(0.12, 0.12, 0.14),
) {
  const lineH = size + 4;
  const x = MARGIN + indent;
  for (const line of lines) {
    ensure(ctx, title, lineH);
    if (line) drawSafe(ctx.page, line, x, ctx.y, size, font, color);
    ctx.y -= lineH;
  }
}

function drawMessage(ctx: DrawCtx, title: string, m: ArchivedMessage, indent: number, reply: boolean) {
  const meta = `${m.author || '[unknown]'}  ·  ${fmtTime(m.timestamp)}${reply ? '  ·  trả lời' : ''}${m.subject ? '' : ''}`;
  const metaLines = wrap(meta, ctx.bold, 9, INNER - indent);
  const subjectLines = m.subject ? wrap(m.subject, ctx.bold, 11, INNER - indent) : [];
  const bodyLines = wrap(m.text || '', ctx.font, 10, INNER - indent);
  const files = m.attachments.length
    ? wrap('File: ' + m.attachments.map(a => a.label).join(', '), ctx.font, 8, INNER - indent)
    : [];
  ensure(ctx, title, 28);
  ctx.y -= 8;
  drawLines(ctx, title, metaLines, 9, ctx.bold, indent, rgb(0.25, 0.27, 0.55));
  if (subjectLines.length) drawLines(ctx, title, subjectLines, 11, ctx.bold, indent);
  drawLines(ctx, title, bodyLines, 10, ctx.font, indent);
  if (files.length) drawLines(ctx, title, files, 8, ctx.font, indent, rgb(0.4, 0.4, 0.42));
}

async function loadFontBytes(): Promise<Uint8Array> {
  const url = chrome.runtime.getURL('fonts/NotoSans-Regular.ttf');
  const buf = await fetch(url).then(r => {
    if (!r.ok) throw new Error('Không tải được font PDF');
    return r.arrayBuffer();
  });
  return new Uint8Array(buf);
}

export type PdfProgress = {
  phase: 'layout' | 'save';
  done: number;
  total: number;
};

export async function buildArchivePdf(
  sections: Array<{
    conv: ArchivedConversation | { id: string; name: string; kind: string };
    messages: ArchivedMessage[];
  }>,
  onProgress?: (p: PdfProgress) => void,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fontBytes = await loadFontBytes();
  const font = await doc.embedFont(fontBytes, { subset: false });
  const ctx: DrawCtx = {
    doc,
    page: undefined as unknown as PDFPage,
    font,
    bold: font,
    y: 0,
    pageNo: 0,
  };

  const total = Math.max(
    1,
    sections.reduce((n, s) => n + s.messages.length, 0),
  );
  let done = 0;
  const tick = async () => {
    onProgress?.({ phase: 'layout', done, total });
    if (done % 20 === 0) await new Promise<void>(r => setTimeout(r, 0));
  };

  for (const section of sections) {
    const title = section.conv.name || 'Hội thoại';
    newPage(ctx, title);
    drawLines(ctx, title, wrap(title, font, 16, INNER), 16, font);
    const kind = section.conv.kind || 'chat';
    drawLines(
      ctx,
      title,
      wrap(`Xuất ${new Date().toLocaleString()}  ·  ${section.messages.length} tin  ·  ${kind}`, font, 9, INNER),
      9,
      font,
      0,
      rgb(0.4, 0.4, 0.45),
    );
    ctx.y -= 8;

    const channel = kind === 'channel' || isChannelId(section.conv.id) || section.messages.some(isChannelMessage);
    if (channel) {
      const threads = clusterChannelThreads(section.messages);
      for (const t of threads) {
        drawMessage(ctx, title, t.root, 0, false);
        done++;
        await tick();
        for (const r of t.replies) {
          drawMessage(ctx, title, r, 18, true);
          done++;
          await tick();
        }
      }
    } else {
      for (const m of section.messages) {
        drawMessage(ctx, title, m, 0, false);
        done++;
        await tick();
      }
    }
  }

  onProgress?.({ phase: 'save', done: total, total });
  await new Promise<void>(r => setTimeout(r, 0));
  return doc.save();
}
