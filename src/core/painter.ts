import { clamp, io2 } from './ease'
import type { Metrics } from './layout'
import type { ActorSpec, Ink, Pose } from './poses'

export type Gesture = 'bars' | 'disc' | 'tiles' | 'shutter'

export interface CurtainState {
  /** 0 = page visible, 1 = plate fully closed */
  p: number
  gesture: Gesture
  /** true while the plate is being pulled off again */
  revealing: boolean
}

export type ThemeName = 'light' | 'dark'

interface Palette {
  ink: Record<Ink, string>
  orbitRgb: string
  inkRgb: string
  curtain: string
}

const PALETTES: Record<ThemeName, Palette> = {
  light: {
    ink: {
      orbit: '#9859FF',
      flare: '#D1FF57',
      cyan: '#62D4F5',
      ink: '#1A1726',
      ink2: '#5D5970',
      paper: '#F2F1F6',
    },
    orbitRgb: '152,89,255',
    inkRgb: '26,23,38',
    curtain: '#1A1726',
  },
  dark: {
    ink: {
      orbit: '#B388FF',
      flare: '#D1FF57',
      cyan: '#7ADCF7',
      ink: '#F2F1F6',
      ink2: '#A9A3BD',
      paper: '#131020',
    },
    orbitRgb: '179,136,255',
    inkRgb: '242,241,246',
    curtain: '#0E0B17',
  },
}

export const INK_COLOR: Record<Ink, string> = { ...PALETTES.light.ink }
let ORBIT_RGB = PALETTES.light.orbitRgb
let INK_RGB = PALETTES.light.inkRgb
let CURTAIN = PALETTES.light.curtain

/** Swap the canvas palette; the chart is repainted on the next frame. */
export function setPalette(theme: ThemeName) {
  const p = PALETTES[theme]
  Object.assign(INK_COLOR, p.ink)
  ORBIT_RGB = p.orbitRgb
  INK_RGB = p.inkRgb
  CURTAIN = p.curtain
}

/* ------------------------------------------------------------------ star */

/** Every star is a four-point star: tips on the axes, sides bowed to a waist. */
export function starPath(ctx: CanvasRenderingContext2D, r: number, waist = 0.12) {
  const w = r * waist
  ctx.beginPath()
  ctx.moveTo(0, -r)
  ctx.quadraticCurveTo(w, -w, r, 0)
  ctx.quadraticCurveTo(w, w, 0, r)
  ctx.quadraticCurveTo(-w, w, -r, 0)
  ctx.quadraticCurveTo(-w, -w, 0, -r)
  ctx.closePath()
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  ink: Ink,
  alpha = 1,
) {
  if (r < 0.5) return
  ctx.save()
  ctx.translate(x, y)
  ctx.globalAlpha = alpha
  ctx.fillStyle = INK_COLOR[ink]
  starPath(ctx, r)
  ctx.fill()
  ctx.restore()
}

/* ------------------------------------------------------------------ grid */

/** The chart frame: a few hairlines over the poster zone, star-marked. */
export function drawGrid(ctx: CanvasRenderingContext2D, mt: Metrics, p: number) {
  if (p <= 0) return
  const e = io2(clamp(p))
  const { w, h } = mt
  const x0 = w * 0.585
  const x1 = w * 0.805
  const y0 = h * 0.13
  const y1 = h * 0.87
  const cy = (y0 + y1) / 2
  const cx = (x0 + x1) / 2

  ctx.save()
  ctx.lineWidth = 1

  ctx.strokeStyle = `rgba(${ORBIT_RGB},${0.16 * e})`
  ctx.beginPath()
  ;[0.28, 0.52, 0.76].forEach((k) => {
    const x = Math.round(x0 + (x1 - x0) * k) + 0.5
    const half = ((y1 - y0) / 2) * e
    ctx.moveTo(x, cy - half)
    ctx.lineTo(x, cy + half)
  })
  ;[0.32, 0.72].forEach((k) => {
    const y = Math.round(y0 + (y1 - y0) * k) + 0.5
    const half = ((x1 - x0) / 2) * e
    ctx.moveTo(cx - half, y)
    ctx.lineTo(cx + half, y)
  })
  ctx.stroke()

  // lead lines end in a four-point star, never a crosshair
  drawStar(ctx, x0 + (x1 - x0) * 0.76, y0 + (y1 - y0) * 0.32, 6.5, 'ink', 0.62 * e)
  drawStar(ctx, x0 + (x1 - x0) * 0.28, y0 + (y1 - y0) * 0.72, 5, 'ink', 0.46 * e)
  drawStar(ctx, x0 + (x1 - x0) * 0.52, y0 + (y1 - y0) * 0.32, 3.2, 'orbit', 0.7 * e)
  drawStar(ctx, x0 + (x1 - x0) * 0.76, y0 + (y1 - y0) * 0.72, 3.6, 'orbit', 0.55 * e)

  ctx.strokeStyle = `rgba(${INK_RGB},${0.14 * e})`
  ctx.beginPath()
  ctx.moveTo(mt.mx, h - mt.my)
  ctx.lineTo(w - mt.mx, h - mt.my)
  ctx.stroke()
  ctx.restore()
}

/* ---------------------------------------------------------------- actors */

export type SplitMode = 'fan' | 'quad'

/** Chart marks are assembled from pieces on landing, like plates off a press. */
export const SPLIT: Partial<Record<ActorSpec['shape'], { mode: SplitMode; n: number }>> = {
  orbit: { mode: 'fan', n: 4 },
  arc: { mode: 'fan', n: 2 },
  star: { mode: 'fan', n: 4 },
  field: { mode: 'quad', n: 2 },
}

function piecePath(ctx: CanvasRenderingContext2D, mode: SplitMode, k: number, n: number, m: number) {
  ctx.beginPath()
  if (mode === 'fan') {
    const a0 = (k / n) * Math.PI * 2
    const a1 = ((k + 1) / n) * Math.PI * 2
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, m * 1.8, a0, a1)
    ctx.closePath()
  } else if (n === 2) {
    ctx.rect(-m * 1.6, k === 0 ? -m * 1.8 : 0, m * 3.2, m * 1.8)
  } else {
    const x = k % 2 === 0 ? -m : 0
    const y = k < 2 ? -m : 0
    ctx.rect(x, y, m, m)
  }
}

function pieceOffset(mode: SplitMode, k: number, n: number, m: number, away: number) {
  if (mode === 'fan') {
    const mid = ((k + 0.5) / n) * Math.PI * 2
    return {
      dx: Math.cos(mid) * m * 0.1 * away,
      dy: Math.sin(mid) * m * 0.1 * away,
      rot: 0,
    }
  }
  return { dx: 0, dy: (k === 0 ? -1 : 1) * m * 0.2 * away, rot: 0 }
}

export interface DrawActorOptions {
  /** 1 = assembled, 0 = pieces exploded */
  asm?: number
  /** slow astrolabe rotation, radians */
  spin?: number
}

function drawShape(ctx: CanvasRenderingContext2D, m: number, spec: ActorSpec, asm: number) {
  switch (spec.shape) {
      case 'star': {
        ctx.fillStyle = INK_COLOR[spec.ink]
        starPath(ctx, m * 0.5)
        ctx.fill()
        break
      }
      case 'orbit': {
        const col = INK_COLOR[spec.ink]
        const radii = [0.16, 0.3, 0.44, 0.58]
        radii.forEach((r, i) => {
          ctx.beginPath()
          if (i === 3) {
            ctx.setLineDash([2, 6])
          } else if (i === 1) {
            ctx.setLineDash([1, 5])
          } else {
            ctx.setLineDash([])
          }
          ctx.strokeStyle = col
          ctx.lineWidth = 1
          ctx.arc(0, 0, m * r, 0, Math.PI * 2)
          ctx.stroke()
        })
        ctx.setLineDash([])
        // measured ticks on the outer ring
        ctx.beginPath()
        for (let i = 0; i < 24; i++) {
          const ang = (i / 24) * Math.PI * 2
          const len = i % 6 === 0 ? m * 0.055 : m * 0.026
          const r0 = m * 0.58
          ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0)
          ctx.lineTo(Math.cos(ang) * (r0 + len), Math.sin(ang) * (r0 + len))
        }
        ctx.strokeStyle = col
        ctx.stroke()
        drawStar(ctx, 0, -m * 0.58, 6, 'ink', 0.95)
        drawStar(ctx, m * 0.41, m * 0.41, 3.2, 'ink', 0.72)
        drawStar(ctx, -m * 0.3, m * 0.5, 2.6, 'ink', 0.55)
        break
      }
      case 'arc': {
        ctx.beginPath()
        ctx.strokeStyle = INK_COLOR[spec.ink]
        ctx.lineWidth = 1
        ctx.arc(0, 0, m * 0.55, Math.PI * 0.62, Math.PI * 1.72)
        ctx.stroke()
        ctx.beginPath()
        ctx.setLineDash([2, 5])
        ctx.arc(0, 0, m * 0.72, Math.PI * 0.78, Math.PI * 1.55)
        ctx.stroke()
        ctx.setLineDash([])
        const ex = Math.cos(Math.PI * 0.62) * m * 0.55
        const ey = Math.sin(Math.PI * 0.62) * m * 0.55
        drawStar(ctx, ex, ey, 4.5, 'flare', 0.95)
        break
      }
      case 'constellation': {
        const pts: Array<[number, number]> = [
          [-0.5, -0.18],
          [-0.2, -0.42],
          [0.06, -0.14],
          [0.32, -0.34],
          [0.46, 0.06],
          [0.2, 0.32],
          [-0.12, 0.44],
        ]
        const scaled = pts.map(([px, py]) => [px * m * 0.9, py * m * 0.9] as const)
        const reveal = clamp(asm)

        ctx.beginPath()
        ctx.strokeStyle = INK_COLOR[spec.ink]
        ctx.lineWidth = 1
        ctx.moveTo(scaled[0][0], scaled[0][1])
        let total = 0
        for (let i = 1; i < scaled.length; i++) {
          total += Math.hypot(scaled[i][0] - scaled[i - 1][0], scaled[i][1] - scaled[i - 1][1])
        }
        for (let i = 1; i < scaled.length; i++) ctx.lineTo(scaled[i][0], scaled[i][1])
        ctx.setLineDash([total * reveal, total])
        ctx.stroke()
        ctx.setLineDash([])

        scaled.forEach(([px, py], i) => {
          const r = i === 3 ? 5 : i === 1 ? 3.4 : 2.4
          const ink: Ink = i === 3 ? 'flare' : i === 1 ? 'orbit' : 'ink'
          if (reveal > i / scaled.length) drawStar(ctx, px, py, r, ink, 0.95)
        })
        break
      }
      case 'scale': {
        const w = m * 1.15
        const step = w / 20
        ctx.strokeStyle = INK_COLOR[spec.ink]
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(-w / 2, 0)
        ctx.lineTo(w / 2, 0)
        for (let i = 0; i <= 20; i++) {
          const len = i % 5 === 0 ? m * 0.055 : m * 0.026
          ctx.moveTo(-w / 2 + i * step, 0)
          ctx.lineTo(-w / 2 + i * step, -len)
        }
        ctx.stroke()
        ctx.beginPath()
        ctx.strokeStyle = INK_COLOR.orbit
        ctx.lineWidth = 2
        ctx.moveTo(-w / 2 + step * 8, 0)
        ctx.lineTo(-w / 2 + step * 13, 0)
        ctx.stroke()
        drawStar(ctx, w / 2, 0, 3.6, 'ink', 0.8)
        break
      }
      case 'field': {
        const w = m * 1.4
        const h = m * 1.7
        const cut = m * 0.16
        ctx.beginPath()
        ctx.moveTo(-w / 2, -h / 2)
        ctx.lineTo(w / 2, -h / 2)
        ctx.lineTo(w / 2, h / 2 - cut)
        ctx.lineTo(w / 2 - cut, h / 2)
        ctx.lineTo(-w / 2, h / 2)
        ctx.closePath()
        ctx.fillStyle = INK_COLOR.orbit
        ctx.fill()

        ctx.strokeStyle = 'rgba(255,255,255,0.55)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(-w * 0.3, h * 0.16)
        ctx.lineTo(w * 0.3, h * 0.16)
        ctx.stroke()

        drawStar(ctx, 0, -h * 0.06, m * 0.32, 'flare', 1)
        break
      }
  }
}

export function drawActor(
  ctx: CanvasRenderingContext2D,
  mt: Metrics,
  spec: ActorSpec,
  pose: Pose,
  opt: DrawActorOptions,
) {
  const a = pose.a
  if (a <= 0.002 || pose.s <= 0.002) return
  const m = pose.s * mt.m
  const x = pose.x * mt.w
  const y = pose.y * mt.h
  const asm = clamp(opt.asm ?? 1)
  const away = 1 - asm
  const split = SPLIT[spec.shape]
  const spin = spec.shape === 'orbit' ? (opt.spin ?? 0) : 0

  const render = (dx: number, dy: number, rot: number, clip: (() => void) | null) => {
    ctx.save()
    ctx.translate(x + dx, y + dy)
    ctx.rotate(pose.r + rot)
    ctx.globalAlpha = a
    ctx.lineCap = 'butt'
    if (clip) clip()
    drawShape(ctx, m, spec, asm)
    ctx.restore()
  }

  if (!split || away <= 0.002) {
    render(0, 0, spin, null)
    return
  }
  for (let k = 0; k < split.n; k++) {
    const off = pieceOffset(split.mode, k, split.n, m, away)
    render(off.dx, off.dy, off.rot, () => {
      piecePath(ctx, split.mode, k, split.n, m)
      ctx.clip()
    })
  }
}

/* --------------------------------------------------------------- curtain */

const BARS = 12
const TILE_COLS = 8
const TILE_ROWS = 5
const SHUTTER = 6

/** The plate that closes over the page: every navigation is one mechanical verb. */
export function drawCurtain(ctx: CanvasRenderingContext2D, mt: Metrics, s: CurtainState) {
  const p = clamp(s.p)
  if (p <= 0.0005) return
  const q = s.revealing ? 1 - p : p

  ctx.save()

  /** staggered local progress: 0 = open, 1 = this part of the plate has landed */
  const local = (base: number, index: number, count: number, step: number, reverse: boolean) => {
    const maxOff = (count - 1) * step
    const i = reverse ? count - 1 - index : index
    return io2(clamp((base - i * step) / (1 - maxOff)))
  }

  if (s.gesture === 'bars') {
    const bw = mt.w / BARS + 0.5
    for (let i = 0; i < BARS; i++) {
      const l = s.revealing ? 1 - local(q, i, BARS, 0.032, true) : local(q, i, BARS, 0.032, false)
      if (l <= 0.001) continue
      const hh = mt.h * l
      ctx.fillStyle = CURTAIN
      ctx.fillRect(i * bw, s.revealing ? 0 : mt.h - hh, bw, hh)
      ctx.fillStyle = INK_COLOR.orbit
      ctx.fillRect(i * bw, s.revealing ? 0 : mt.h - hh, 1.5, hh)
      if (i === 6) {
        const edge = s.revealing ? 0 : mt.h - hh
        drawStar(ctx, i * bw + bw / 2, edge + 9, 6, 'flare', 0.95)
      }
    }
  } else if (s.gesture === 'shutter') {
    const bh = mt.h / SHUTTER + 0.5
    for (let i = 0; i < SHUTTER; i++) {
      const l = s.revealing
        ? 1 - local(q, i, SHUTTER, 0.07, true)
        : local(q, i, SHUTTER, 0.07, false)
      if (l <= 0.001) continue
      const ww = mt.w * l
      const x = i % 2 === 0 ? 0 : mt.w - ww
      ctx.fillStyle = CURTAIN
      ctx.fillRect(x, i * bh, ww, bh)
      ctx.fillStyle = INK_COLOR.orbit
      ctx.fillRect(x, i * bh, ww, 1.5)
      if (i === 2) drawStar(ctx, x + (i % 2 === 0 ? ww : 0), i * bh + bh / 2, 6, 'flare', 0.9)
    }
  } else if (s.gesture === 'tiles') {
    const cw = mt.w / TILE_COLS
    const ch = mt.h / TILE_ROWS
    const rows = TILE_COLS + TILE_ROWS - 1
    for (let r = 0; r < TILE_ROWS; r++) {
      for (let c = 0; c < TILE_COLS; c++) {
        const rank = c + r
        const l = s.revealing
          ? 1 - local(q, rank, rows, 0.045, true)
          : local(q, rank, rows, 0.045, false)
        if (l <= 0.001) continue
        ctx.fillStyle = CURTAIN
        const hh = ch * l
        ctx.fillRect(c * cw, r * ch + (ch - hh) / 2, cw + 0.5, hh)
        if ((c + r) % 9 === 0) {
          ctx.fillStyle = INK_COLOR.orbit
          ctx.fillRect(c * cw, r * ch + (ch - hh) / 2, cw + 0.5, 1.5)
        }
      }
    }
    drawStar(ctx, mt.w / 2, mt.h / 2, 9, 'flare', io2(q) * 0.9)
  } else {
    // two quarter-plates sweeping from opposite corners, a violet edge riding each
    const e = io2(q)
    const r = Math.hypot(mt.w, mt.h) * 1.02
    const swing = s.revealing ? e : 1 - e
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, r, 90 * (Math.PI / 180) * swing, 90 * (Math.PI / 180) * swing + Math.PI / 2)
    ctx.closePath()
    ctx.fillStyle = CURTAIN
    ctx.fill()
    ctx.restore()
    ctx.save()
    ctx.translate(mt.w, mt.h)
    const b0 = Math.PI + 90 * (Math.PI / 180) * swing
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, r, b0, b0 + Math.PI / 2)
    ctx.closePath()
    ctx.fillStyle = CURTAIN
    ctx.fill()
    ctx.restore()

    const edge = s.revealing ? e : 1 - e
    ctx.save()
    ctx.globalAlpha = clamp((edge - 0.1) * 2) * 0.9
    ctx.strokeStyle = INK_COLOR.orbit
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(0, 0)
    const a0 = 90 * (Math.PI / 180) * swing
    ctx.lineTo(Math.cos(a0) * r, Math.sin(a0) * r)
    ctx.stroke()
    ctx.restore()
    if (edge > 0.15) {
      drawStar(ctx, mt.w * 0.3, mt.h * 0.3, 8, 'flare', clamp((edge - 0.15) * 2))
    }
  }

  if (p > 0.965) {
    ctx.globalAlpha = 1
    ctx.fillStyle = CURTAIN
    ctx.fillRect(0, 0, mt.w, mt.h)
    drawStar(ctx, mt.w / 2, mt.h / 2, 11, 'flare', 1)
    ctx.strokeStyle = INK_COLOR.orbit
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(mt.w / 2 - 34, mt.h / 2)
    ctx.lineTo(mt.w / 2 - 16, mt.h / 2)
    ctx.moveTo(mt.w / 2 + 16, mt.h / 2)
    ctx.lineTo(mt.w / 2 + 34, mt.h / 2)
    ctx.stroke()
  }
  ctx.restore()
}
