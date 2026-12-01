import { clamp, easeOutExpo, lerp } from './math';
import { rgba, type ThemePalette } from './theme';

export interface StripParams {
  t: number;
  width: number;
  height: number;
  isMobile: boolean;
  reducedMotion: boolean;
  topY?: number;
  bottomInset?: number;
  showBottom?: boolean;
}

const TOP_MARQUEE =
  'TENFLAKE.CN  //  01 → ∞  //  凛冬初十  ✦  BAXTERL  //  CONSTRUCTIVE SPACE   ✦   ';
const BOTTOM_MARQUEE =
  '© 2026 凛冬初十  ✦  BAXTERL  //  MINECRAFT · TOOLS · AI · WEB MOTION  //  QQ 2954839300  //  CHONGQING UTC+8   ✦   ';

/** Matches CSS --mx: clamp(20px, 4vw, 56px) on desktop, 16px on small mobile */
function stripPadX(width: number): number {
  if (width <= 768) return 16;
  return Math.min(56, Math.max(20, width * 0.04));
}

/**
 * Unified Top & Bottom Kinetic Edge Frame (Stage 2.55s+ -> Persistent Live HUD)
 *  - Top: elastic sine-wave barcode + 22px hairline marquee band (houses right-docked theme controls)
 *  - Bottom: 22px hairline marquee band (houses right-docked play/sound controls) + mirrored elastic barcode
 */
export function renderKineticStrips(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  params: StripParams
): void {
  const { t, width, height, isMobile, reducedMotion } = params;
  const showBottom = params.showBottom ?? width > 1024;

  const enterT = reducedMotion ? 1 : clamp((t - 2.55) / 0.62);
  if (enterT <= 0.001) return;

  const wipe = easeOutExpo(enterT);
  const padX = stripPadX(width);
  const innerW = Math.max(120, width - padX * 2);
  const barH = isMobile ? 6 : 7;
  const gap = isMobile ? 3 : 4;
  const marqueeH = 22;
  const topY = params.topY ?? (isMobile ? 8 : 10);
  const bottomInset = params.bottomInset ?? 10;
  const blockH = barH + marqueeH + gap;
  const bottomY = height - bottomInset - blockH;

  ctx.save();

  drawClippedWipe(ctx, padX, topY, innerW, blockH, wipe, 'left', () => {
    drawElasticBarcode(ctx, padX, topY, innerW, barH, t, 1, palette, isMobile, reducedMotion);
    drawHairlineMarquee(
      ctx,
      padX,
      topY + barH + gap,
      innerW,
      marqueeH,
      TOP_MARQUEE,
      t,
      1,
      palette,
      isMobile,
      reducedMotion
    );
  });

  if (showBottom) {
    drawClippedWipe(ctx, padX, bottomY, innerW, blockH, wipe, 'right', () => {
      drawHairlineMarquee(
        ctx,
        padX,
        bottomY,
        innerW,
        marqueeH,
        BOTTOM_MARQUEE,
        t,
        -1,
        palette,
        isMobile,
        reducedMotion
      );
      drawElasticBarcode(
        ctx,
        padX,
        bottomY + marqueeH + gap,
        innerW,
        barH,
        t,
        -1,
        palette,
        isMobile,
        reducedMotion
      );
    });
  }

  ctx.restore();
}

function drawClippedWipe(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  wipe: number,
  from: 'left' | 'right',
  drawFn: () => void
): void {
  const cw = w * wipe;
  const cx = from === 'left' ? x : x + (w - cw);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx, y - 1, cw, h + 2);
  ctx.clip();
  drawFn();
  ctx.restore();
}

function drawElasticBarcode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
  dir: 1 | -1,
  palette: ThemePalette,
  isMobile: boolean,
  reducedMotion: boolean
): void {
  const cols = isMobile ? 34 : Math.max(48, Math.min(84, Math.floor(w / 18)));
  const cellW = w / cols;
  const phaseT = reducedMotion ? 0.5 : t;

  const rawAccentPos = (((phaseT * 7.5 * dir) % cols) + cols) % cols;
  const accentIdx = Math.floor(rawAccentPos);

  for (let i = 0; i < cols; i++) {
    const wave = 0.5 + 0.5 * Math.sin(i * 0.36 - phaseT * 3.4 * dir);
    const barW = Math.max(1, cellW * lerp(0.14, 0.72, wave));
    const bx = x + i * cellW + (cellW - barW) * 0.5;

    if (i === accentIdx) {
      ctx.fillStyle = palette.accent;
      ctx.fillRect(bx, y, Math.max(barW, 2.5), h);
    } else {
      ctx.fillStyle = rgba(palette.fgRgb, lerp(0.22, 0.56, wave));
      ctx.fillRect(bx, y, barW, h);
    }
  }
}

function drawHairlineMarquee(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  t: number,
  dir: 1 | -1,
  palette: ThemePalette,
  isMobile: boolean,
  reducedMotion: boolean
): void {
  ctx.strokeStyle = rgba(palette.fgRgb, 0.16);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, Math.round(y) + 0.5);
  ctx.lineTo(x + w, Math.round(y) + 0.5);
  ctx.moveTo(x, Math.round(y + h) + 0.5);
  ctx.lineTo(x + w, Math.round(y + h) + 0.5);
  ctx.stroke();

  const fontSize = isMobile ? 9.5 : 10.5;
  ctx.font = `500 ${fontSize}px "JetBrains Mono", "Cascadia Code", "Noto Sans SC", monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = rgba(palette.fgRgb, 0.56);

  const tw = ctx.measureText(text).width;
  if (tw <= 1) return;

  const speed = isMobile ? 26 : 32;
  const scrollOffset = reducedMotion ? 0 : (t * speed * dir) % tw;
  const startX = x + (((scrollOffset % tw) + tw) % tw) - tw;
  const midY = y + h * 0.52;

  for (let px = startX; px < x + w + tw; px += tw) {
    ctx.fillText(text, px, midY);
  }
}
