// The year in reading drawn on a canvas as a 1080×1350 image (a 4:5 post), then shared with the browser's share sheet
// where it can take files (phones), or downloaded (computers). Same look as the card on screen (app/year.tsx).
import type { YearImage } from './yearImageTypes';

export type { YearImage } from './yearImageTypes';

// The browser APIs used here, typed by hand: the project is typed without the DOM library (like pickTextFile.web.ts).
type Gradient = { addColorStop(offset: number, color: string): void };
type Img = { crossOrigin: string; onload: (() => void) | null; onerror: (() => void) | null; src: string };
type Ctx = {
  fillStyle: string | Gradient;
  globalAlpha: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  letterSpacing: string;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(s: string, x: number, y: number): void;
  measureText(s: string): { width: number };
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, a: number, b: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  fill(): void;
  save(): void;
  restore(): void;
  clip(): void;
  drawImage(img: Img, x: number, y: number, w: number, h: number): void;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): Gradient;
};
type Canvas = { width: number; height: number; getContext(kind: '2d'): Ctx | null; toBlob(cb: (b: unknown) => void, type: string): void };
type Anchor = { href: string; download: string; click(): void };
type Web = {
  document?: {
    createElement(tag: 'canvas'): Canvas;
    createElement(tag: 'a'): Anchor;
    fonts?: { ready: Promise<unknown> };
  };
  Image: new () => Img;
  File: new (parts: unknown[], name: string, options: { type: string }) => unknown;
  URL: { createObjectURL(blob: unknown): string; revokeObjectURL(url: string): void };
  navigator: { share?: (data: { files?: unknown[]; text?: string }) => Promise<void>; canShare?: (data: { files: unknown[] }) => boolean };
};
const web = globalThis as unknown as Web;

export const canShareYearImage = typeof web.document !== 'undefined';

const W = 1080;
const H = 1350;
const C = { ground: '#1E1328', ink: '#FFFFFF', soft: 'rgba(255,255,255,0.72)', faint: 'rgba(255,255,255,0.10)', pink: '#F2437B', mint: '#3FBF8F' };
// The app's own fonts are loaded on the page (expo-font registers them under these names).
const F = { display: 'SofiaSans_800ExtraBold', body: 'SofiaSans_400Regular', bold: 'SofiaSans_700Bold', moment: 'CormorantGaramond_700Bold_Italic' };

function loadImage(src: string): Promise<Img | null> {
  return new Promise((resolve) => {
    const img = new web.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
    setTimeout(() => resolve(null), 6000);
  });
}

function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Text cut to fit a width, with an ellipsis. */
function fit(ctx: Ctx, s: string, width: number): string {
  if (ctx.measureText(s).width <= width) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > width) out = out.slice(0, -1);
  return `${out}…`;
}

async function draw(card: YearImage): Promise<Canvas> {
  const canvas = web.document!.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = C.ground;
  ctx.fillRect(0, 0, W, H);
  glow(ctx, W - 80, 60, 520, C.pink, 0.45);
  glow(ctx, 60, H - 40, 560, C.mint, 0.32);

  const mid = W / 2;
  const width = W - 160;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const line = (s: string, font: string, color: string, y: number) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(fit(ctx, s, width), mid, y);
  };

  let y = 104;
  // Kicker with the two dots before it.
  ctx.font = `26px ${F.bold}`;
  ctx.letterSpacing = '5px';
  const kicker = card.kicker.toUpperCase();
  const kw = ctx.measureText(kicker).width;
  ctx.fillStyle = C.mint;
  ctx.beginPath();
  ctx.arc(mid - kw / 2 - 40, y - 9, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.pink;
  ctx.beginPath();
  ctx.arc(mid - kw / 2 - 24, y - 9, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.mint;
  ctx.fillText(kicker, mid, y);
  ctx.letterSpacing = '0px';

  y += 88;
  line(card.title, `78px ${F.moment}`, C.ink, y);
  // A short pink line between the title and the count (PO, 27 Dec 2026).
  y += 44;
  ctx.fillStyle = C.pink;
  roundRect(ctx, mid - 60, y, 120, 4, 2);
  ctx.fill();
  y += 92;
  line(card.stories, `68px ${F.display}`, C.ink, y);
  y += 50;
  line(card.split, `34px ${F.bold}`, C.pink, y);
  y += 30;

  for (const sec of card.sections.slice(0, 3)) {
    y += 34;
    ctx.fillStyle = C.faint;
    ctx.fillRect(160, y, W - 320, 2);
    y += 52;
    ctx.letterSpacing = '5px';
    line(sec.title.toUpperCase(), `26px ${F.bold}`, C.pink, y);
    ctx.letterSpacing = '0px';
    if (sec.headline) {
      y += 58;
      line(sec.headline, `50px ${F.display}`, C.ink, y);
    }
    if (sec.goal) {
      y += 30;
      const bw = 560;
      ctx.fillStyle = C.faint;
      roundRect(ctx, mid - bw / 2, y, bw, 16, 8);
      ctx.fill();
      ctx.fillStyle = sec.goal.reached ? C.mint : C.pink;
      roundRect(ctx, mid - bw / 2, y, Math.max(16, bw * sec.goal.share), 16, 8);
      ctx.fill();
      y += 52;
      line(sec.goal.text, `28px ${F.bold}`, sec.goal.reached ? C.mint : C.soft, y);
    }
    for (const d of sec.details.slice(0, 2)) {
      y += 44;
      line(d, `30px ${F.body}`, C.soft, y);
    }
  }

  // Covers: one or two centred rows, whatever fits above the footer.
  const n = Math.min(card.covers.length, 24);
  if (n) {
    const perRow = Math.min(n > 12 ? 12 : n, 12);
    const gap = 12;
    const cw = Math.min(110, Math.floor((W - 160 - gap * (perRow - 1)) / perRow));
    const ch = Math.round(cw * 1.5);
    const rows = Math.ceil(n / perRow);
    const images = await Promise.all(card.covers.slice(0, n).map((src) => (src ? loadImage(src) : Promise.resolve(null))));
    const top = Math.max(y + 40, H - 130 - rows * ch - (rows - 1) * gap);
    images.forEach((img, i) => {
      const row = Math.floor(i / perRow);
      const inRow = row === rows - 1 ? n - row * perRow : perRow;
      const startX = mid - (inRow * cw + (inRow - 1) * gap) / 2;
      const cx = startX + (i % perRow) * (cw + gap);
      const cy = top + row * (ch + gap);
      ctx.save();
      roundRect(ctx, cx, cy, cw, ch, 8);
      ctx.clip();
      if (img) {
        ctx.drawImage(img, cx, cy, cw, ch);
      } else {
        ctx.fillStyle = i % 2 ? '#5C4290' : '#8E1B3A';
        ctx.fillRect(cx, cy, cw, ch);
        ctx.fillStyle = C.ink;
        ctx.font = `${Math.max(12, Math.round(cw / 6))}px ${F.bold}`;
        ctx.textAlign = 'left';
        ctx.fillText(fit(ctx, card.titles[i] ?? '', cw - 10), cx + 5, cy + ch / 2);
        ctx.textAlign = 'center';
      }
      ctx.restore();
    });
  }

  line(card.footer, `32px ${F.bold}`, C.ink, H - 60);
  return canvas;
}

function toBlob(canvas: Canvas): Promise<unknown | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b ?? null), 'image/png');
    } catch {
      // A cover from a site that doesn't allow drawing it "taints" the canvas.
      resolve(null);
    }
  });
}

export async function shareYearImage(card: YearImage): Promise<'shared' | 'downloaded' | 'failed'> {
  try {
    await web.document?.fonts?.ready;
    let blob = await toBlob(await draw(card));
    // A cover that refused to be drawn: draw again with title tiles only.
    if (!blob) blob = await toBlob(await draw({ ...card, covers: card.covers.map(() => null) }));
    if (!blob) return 'failed';
    const file = new web.File([blob], card.fileName, { type: 'image/png' });
    const nav = web.navigator;
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        // The image alone: with text (and its link) alongside, Facebook and Instagram post a link preview instead of
        // the picture, and Stories don't offer at all (PO, 27 Dec 2026). The image says livami.app itself.
        await nav.share({ files: [file] });
        return 'shared';
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') return 'shared';
      }
    }
    const url = web.URL.createObjectURL(blob);
    const a = web.document!.createElement('a');
    a.href = url;
    a.download = card.fileName;
    a.click();
    setTimeout(() => web.URL.revokeObjectURL(url), 10000);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
