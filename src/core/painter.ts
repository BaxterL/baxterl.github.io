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

export type ThemeName = 'light' | 'dark' | 'klein-dark' | 'klein-light'

interface Palette {
  ink: Record<Ink, string>
  orbitRgb: string
  inkRgb: string
  curtain: string
}

const PALETTES: Record<ThemeName, Palette> = {
  'klein-dark': {
    ink: {
      orbit: '#2F4BFF',
      flare: '#F7F5F0',
      cyan: '#6E85FF',
      ink: '#F7F5F0',
      ink2: 'rgba(247,245,240,0.64)',
      paper: '#060608',
    },
    orbitRgb: '47,75,255',
    inkRgb: '247,245,240',
    curtain: '#08080A',
  },
  'klein-light': {
    ink: {
      orbit: '#0A2EF5',
      flare: '#0B0B0E',
      cyan: '#3C58F0',
      ink: '#0B0B0E',
      ink2: 'rgba(11,11,14,0.62)',
      paper: '#F2EFE9',
    },
    orbitRgb: '10,46,245',
    inkRgb: '11,11,14',
    curtain: '#F2EFE9',
  },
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
let IS_DARK = false

/** Swap the canvas palette; the chart is repainted on the next frame. */
export function setPalette(theme: ThemeName) {
  const p = PALETTES[theme]
  Object.assign(INK_COLOR, p.ink)
  ORBIT_RGB = p.orbitRgb
  INK_RGB = p.inkRgb
  CURTAIN = p.curtain
  IS_DARK = theme === 'dark'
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

/** Seven tips, seven valleys: the one baroque mark allowed on the chart. */
export function sevenPath(ctx: CanvasRenderingContext2D, r: number, waist = 0.44) {
  ctx.beginPath()
  for (let i = 0; i < 14; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 7
    const rr = i % 2 === 0 ? r : r * waist
    const x = Math.cos(a) * rr
    const y = Math.sin(a) * rr
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
}

/** Regular polygon with the first vertex at the top. */
function polyPath(ctx: CanvasRenderingContext2D, sides: number, r: number) {
  ctx.beginPath()
  for (let i = 0; i < sides; i++) {
    const a = -Math.PI / 2 + (i / sides) * Math.PI * 2
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
}

/** {7/3} heptagram: seven vertices joined every third step. */
function heptagramPath(ctx: CanvasRenderingContext2D, r: number) {
  const pts = Array.from({ length: 7 }, (_, i) => {
    const a = -Math.PI / 2 + (i / 7) * Math.PI * 2
    return [Math.cos(a) * r, Math.sin(a) * r] as const
  })
  ctx.beginPath()
  let k = 0
  for (let i = 0; i <= 7; i++) {
    const [x, y] = pts[k % 7]
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
    k += 3
  }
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
  ctx.globalAlpha *= alpha
  ctx.fillStyle = INK_COLOR[ink]
  starPath(ctx, r)
  ctx.fill()
  ctx.restore()
}

function drawSeven(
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
  ctx.globalAlpha *= alpha
  ctx.fillStyle = INK_COLOR[ink]
  sevenPath(ctx, r)
  ctx.fill()
  ctx.restore()
}

/* ------------------------------------------------------------------ sky */

type SkyTier = 'far' | 'mid' | 'bright'

interface SkyStar {
  x: number
  y: number
  r: number
  a: number
  phase: number
  speed: number
  tier: SkyTier
  ink: Ink
}

/** Seeded draw: the same sky prints on every load. */
const skyRand = (() => {
  let s = 0x6d2b79f5
  return () => {
    s = (s + 0x9e3779b9) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
})()

const SKY: SkyStar[] = (() => {
  const list: SkyStar[] = []
  const seed = (
    n: number,
    r0: number,
    r1: number,
    a0: number,
    a1: number,
    tier: SkyTier,
    inks: Ink[],
  ) => {
    for (let i = 0; i < n; i++) {
      list.push({
        x: skyRand(),
        y: skyRand(),
        r: r0 + skyRand() * (r1 - r0),
        a: a0 + skyRand() * (a1 - a0),
        phase: skyRand() * Math.PI * 2,
        speed: 0.18 + skyRand() * 0.7,
        tier,
        ink: inks[Math.floor(skyRand() * inks.length)] ?? 'ink',
      })
    }
  }
  seed(150, 0.35, 0.7, 0.1, 0.24, 'far', ['ink', 'ink', 'ink', 'ink2'])
  seed(70, 0.55, 0.95, 0.15, 0.32, 'far', ['ink', 'ink', 'ink2'])
  seed(44, 0.8, 1.4, 0.2, 0.44, 'mid', ['ink', 'ink', 'orbit', 'ink2'])
  seed(14, 1.5, 2.3, 0.36, 0.68, 'bright', ['ink', 'ink', 'orbit', 'cyan', 'flare'])
  return list
})()

type Spark = readonly [number, number, number, Ink]

const SPARKS: readonly Spark[] = [
  [0.238, 0.082, 4.2, 'orbit'],
  [0.462, 0.05, 3.1, 'ink'],
  [0.552, 0.176, 5.0, 'flare'],
  [0.104, 0.3, 3.0, 'ink'],
  [0.158, 0.462, 4.4, 'cyan'],
  [0.05, 0.73, 3.0, 'orbit'],
  [0.444, 0.435, 3.6, 'ink'],
  [0.3, 0.858, 4.2, 'orbit'],
  [0.615, 0.925, 3.2, 'ink'],
  [0.905, 0.072, 2.8, 'cyan'],
]

const SPARKS_M: readonly Spark[] = [
  [0.11, 0.048, 3.0, 'orbit'],
  [0.46, 0.152, 2.6, 'ink'],
  [0.9, 0.31, 3.2, 'orbit'],
  [0.095, 0.47, 2.5, 'ink'],
  [0.51, 0.55, 2.8, 'orbit'],
  [0.3, 0.665, 2.4, 'ink'],
  [0.87, 0.9, 3.0, 'flare'],
  [0.075, 0.88, 2.4, 'orbit'],
]

interface Constellation {
  name: string
  /** screen position (0-1) of the group's local origin */
  at: readonly [number, number]
  /** group size as a fraction of the short side */
  span: number
  ink: Ink
  /** local positions, 0-1, traced from the real asterism */
  pts: ReadonlyArray<readonly [number, number]>
  edges: ReadonlyArray<readonly [number, number]>
  bright: readonly number[]
}

const CONSTELLATIONS: readonly Constellation[] = [
  {
    name: 'URSA MAJOR',
    at: [0.035, 0.085],
    span: 0.29,
    ink: 'ink2',
    pts: [
      [0.06, 0.3],
      [0.1, 0.62],
      [0.34, 0.72],
      [0.4, 0.44],
      [0.6, 0.33],
      [0.78, 0.27],
      [0.95, 0.18],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
    bright: [0, 4, 6],
  },
  {
    name: 'CASSIOPEIA',
    at: [0.3, 0.045],
    span: 0.17,
    ink: 'orbit',
    pts: [
      [0.02, 0.55],
      [0.24, 0.86],
      [0.45, 0.22],
      [0.7, 0.82],
      [0.95, 0.3],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
    bright: [0, 2, 4],
  },
  {
    name: 'CYGNUS',
    at: [0.595, 0.012],
    span: 0.18,
    ink: 'ink2',
    pts: [
      [0.5, 0.02],
      [0.5, 0.4],
      [0.5, 0.95],
      [0.18, 0.48],
      [0.84, 0.36],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
    ],
    bright: [0, 1],
  },
  {
    name: 'ORION',
    at: [0.075, 0.6],
    span: 0.24,
    ink: 'orbit',
    pts: [
      [0.22, 0.1],
      [0.6, 0.06],
      [0.36, 0.5],
      [0.47, 0.52],
      [0.58, 0.54],
      [0.32, 0.94],
      [0.68, 0.9],
    ],
    edges: [
      [0, 2],
      [1, 4],
      [2, 3],
      [3, 4],
      [2, 5],
      [4, 6],
    ],
    bright: [0, 6],
  },
]

const CONSTELLATIONS_M: readonly Constellation[] = [
  {
    name: 'CASSIOPEIA',
    at: [0.04, 0.095],
    span: 0.23,
    ink: 'orbit',
    pts: [
      [0.02, 0.55],
      [0.24, 0.86],
      [0.45, 0.22],
      [0.7, 0.82],
      [0.95, 0.3],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
    bright: [0, 2, 4],
  },
  {
    name: 'URSA MAJOR',
    at: [0.48, 0.026],
    span: 0.31,
    ink: 'ink2',
    pts: [
      [0.06, 0.3],
      [0.1, 0.62],
      [0.34, 0.72],
      [0.4, 0.44],
      [0.6, 0.33],
      [0.78, 0.27],
      [0.95, 0.18],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
    bright: [0, 4, 6],
  },
  {
    name: 'CYGNUS',
    at: [0.56, 0.4],
    span: 0.19,
    ink: 'ink2',
    pts: [
      [0.5, 0.02],
      [0.5, 0.4],
      [0.5, 0.95],
      [0.18, 0.48],
      [0.84, 0.36],
    ],
    edges: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
    ],
    bright: [0, 1],
  },
  {
    name: 'ORION',
    at: [0.055, 0.66],
    span: 0.22,
    ink: 'orbit',
    pts: [
      [0.22, 0.1],
      [0.6, 0.06],
      [0.36, 0.5],
      [0.47, 0.52],
      [0.58, 0.54],
      [0.32, 0.94],
      [0.68, 0.9],
    ],
    edges: [
      [0, 2],
      [1, 4],
      [2, 3],
      [3, 4],
      [2, 5],
      [4, 6],
    ],
    bright: [0, 6],
  },
]

/** The night around the astrolabe: dust, bright stars, real asterisms. */
export function drawSky(ctx: CanvasRenderingContext2D, mt: Metrics, p: number, spin = 0) {
  if (p <= 0) return
  const e = io2(clamp(p))
  const { w, h } = mt
  const portrait = h > w * 1.02
  const u = Math.min(w, h)
  const scale = Math.max(0.78, Math.min(1.35, u / 860))
  const boost = IS_DARK ? 1.18 : 1

  ctx.save()

  for (let i = 0; i < SKY.length; i++) {
    const s = SKY[i]
    if (portrait && s.tier === 'far' && i % 2 === 1) continue
    const tw = 0.74 + 0.26 * Math.sin(spin * s.speed + s.phase)
    const a = s.a * tw * e * boost
    if (a < 0.015) continue
    const ink: Ink = !IS_DARK && s.ink === 'flare' ? 'orbit' : s.ink
    const x = s.x * w
    const y = s.y * h
    ctx.globalAlpha = a
    ctx.fillStyle = INK_COLOR[ink]
    if (s.tier === 'bright') {
      ctx.save()
      ctx.translate(x, y)
      starPath(ctx, s.r * scale * 1.2)
      ctx.fill()
      ctx.restore()
    } else if (s.tier === 'mid' && s.r > 1.05) {
      ctx.beginPath()
      ctx.arc(x, y, s.r * scale * 0.5, 0, TAU)
      ctx.fill()
    } else {
      const d = Math.max(0.7, s.r * scale)
      ctx.fillRect(x - d / 2, y - d / 2, d, d)
    }
  }

  const sparks = portrait ? SPARKS_M : SPARKS
  for (let i = 0; i < sparks.length; i++) {
    const [nx, ny, rr, ink] = sparks[i]
    const tw = 0.76 + 0.24 * Math.sin(spin * 0.36 + i * 1.9)
    ctx.save()
    ctx.translate(nx * w, ny * h)
    ctx.rotate(turn(spin, 360) * (i % 2 === 0 ? 1 : -1) + i * 0.7)
    ctx.globalAlpha = 0.42 * tw * e * boost
    ctx.fillStyle = INK_COLOR[!IS_DARK && ink === 'flare' ? 'orbit' : ink]
    sevenPath(ctx, rr * scale, 0.46)
    ctx.fill()
    ctx.restore()
  }

  const groups = portrait ? CONSTELLATIONS_M : CONSTELLATIONS
  for (const g of groups) {
    const span = u * g.span
    const ox = g.at[0] * w
    const oy = g.at[1] * h
    const pts = g.pts.map(([px, py]) => [ox + px * span, oy + py * span] as const)
    let minX = Infinity
    let minY = Infinity
    for (const [px, py] of pts) {
      minX = Math.min(minX, px)
      minY = Math.min(minY, py)
    }

    ctx.globalAlpha = (IS_DARK ? 0.2 : 0.13) * e
    ctx.strokeStyle = INK_COLOR[g.ink]
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const [a, b] of g.edges) {
      ctx.moveTo(pts[a][0], pts[a][1])
      ctx.lineTo(pts[b][0], pts[b][1])
    }
    ctx.stroke()

    for (let i = 0; i < pts.length; i++) {
      const big = g.bright.includes(i)
      ctx.globalAlpha = (IS_DARK ? 0.52 : 0.36) * e * (big ? 1 : 0.68)
      ctx.fillStyle = INK_COLOR[big && i % 3 === 0 ? 'orbit' : 'ink']
      ctx.save()
      ctx.translate(pts[i][0], pts[i][1])
      starPath(ctx, (big ? 3.6 : 2.1) * scale, 0.14)
      ctx.fill()
      ctx.restore()
    }

    ctx.globalAlpha = (IS_DARK ? 0.34 : 0.22) * e
    ctx.fillStyle = INK_COLOR[g.ink]
    ctx.font = `600 ${(8 * scale).toFixed(1)}px Saira, "Noto Sans SC", sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText(g.name, minX, Math.max(9 * scale, minY - 7 * scale))
  }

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
  field: { mode: 'fan', n: 4 },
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
  /** elapsed seconds on the chart clock (absolute, so angles never jump); 0 = static */
  spin?: number
}

/** Layered astrolabe: seconds per full turn. Negative = counter-clockwise. */
const ORBIT_PERIOD = {
  outer: 150, // dashed outer ring + measured ticks
  inner: -90, // inner rings
  minor: -120, // the two small stars
} as const

const TAU = Math.PI * 2
const turn = (spin: number, period: number) => (TAU * spin) / period

function drawShape(ctx: CanvasRenderingContext2D, m: number, spec: ActorSpec, asm: number, spin = 0) {
  switch (spec.shape) {
      case 'star': {
        ctx.fillStyle = INK_COLOR[spec.ink]
        starPath(ctx, m * 0.5)
        ctx.fill()
        break
      }
      case 'orbit': {
        const rich = spec.ink === 'orbit'
        const orbitInk = INK_COLOR.orbit
        const thinInk = INK_COLOR.ink2
        const ink = INK_COLOR.ink
        const base = ctx.globalAlpha
        const outer = turn(spin, ORBIT_PERIOD.outer)
        const inner = turn(spin, ORBIT_PERIOD.inner)
        const minor = turn(spin, ORBIT_PERIOD.minor)

        // concentric hairlines: the fixed plate
        const rings = rich ? [0.18, 0.34, 0.5] : [0.22, 0.4, 0.58]
        rings.forEach((r, i) => {
          ctx.save()
          if (i === 1) {
            ctx.rotate(inner)
            ctx.setLineDash([1, 5])
          } else if (i === 2) {
            ctx.rotate(outer)
            ctx.setLineDash([2, 6])
          } else {
            ctx.setLineDash([])
          }
          ctx.strokeStyle = i === 0 ? thinInk : i === 1 ? orbitInk : thinInk
          ctx.globalAlpha = base * (i === 0 ? 0.6 : 0.72)
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.arc(0, 0, m * r, 0, TAU)
          ctx.stroke()
          ctx.restore()
        })
        ctx.setLineDash([])

        if (rich) {
          // graduated limb with magnitude beads
          ctx.save()
          ctx.rotate(outer)
          ctx.strokeStyle = orbitInk
          ctx.globalAlpha = base * 0.7
          ctx.beginPath()
          ctx.arc(0, 0, m * 0.62, 0, TAU)
          ctx.stroke()
          ctx.beginPath()
          for (let i = 0; i < 72; i++) {
            const ang = (i / 72) * TAU
            const long = i % 6 === 0
            const r0 = m * 0.62
            const len = long ? m * 0.045 : m * 0.018
            ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0)
            ctx.lineTo(Math.cos(ang) * (r0 + len), Math.sin(ang) * (r0 + len))
          }
          ctx.stroke()
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * TAU
            ctx.beginPath()
            ctx.arc(
              Math.cos(ang) * m * 0.62,
              Math.sin(ang) * m * 0.62,
              i % 3 === 0 ? 1.6 : 1,
              0,
              TAU,
            )
            ctx.fillStyle = orbitInk
            ctx.fill()
          }
          ctx.restore()

          // tilted reference orbit, nearly a whisper
          ctx.save()
          ctx.rotate(-0.38)
          ctx.strokeStyle = thinInk
          ctx.globalAlpha = base * 0.32
          ctx.setLineDash([2, 7])
          ctx.beginPath()
          ctx.ellipse(0, 0, m * 0.56, m * 0.24, 0, 0, TAU)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.restore()

          // alidade: needle to the limb, seven-point at the tip
          ctx.save()
          ctx.rotate(outer)
          ctx.strokeStyle = ink
          ctx.globalAlpha = base * 0.5
          ctx.beginPath()
          ctx.moveTo(0, -m * 0.12)
          ctx.lineTo(0, -m * 0.66)
          ctx.stroke()
          drawSeven(ctx, 0, -m * 0.73, m * 0.034, 'flare', 1)
          ctx.restore()

          // counter-hand on the inner ring
          ctx.save()
          ctx.rotate(inner)
          ctx.fillStyle = INK_COLOR.cyan
          ctx.globalAlpha = base * 0.8
          ctx.beginPath()
          ctx.arc(m * 0.34, 0, 1.8, 0, TAU)
          ctx.fill()
          ctx.restore()

          // the pole star stays pinned while the plate turns under it
          drawStar(ctx, 0, -m * 0.62, 6.6, 'ink', 0.95)
          ctx.save()
          ctx.rotate(minor)
          drawSeven(ctx, m * 0.44, m * 0.44, m * 0.02, 'ink', 0.72)
          drawStar(ctx, -m * 0.3, m * 0.5, 2.8, 'ink', 0.5)
          ctx.restore()
        } else {
          ctx.save()
          ctx.rotate(minor)
          ctx.fillStyle = ink
          ctx.globalAlpha = base * 0.5
          ctx.beginPath()
          ctx.arc(m * 0.5, 0, 2, 0, TAU)
          ctx.fill()
          ctx.restore()
        }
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
        const R = m * 0.88
        const base = ctx.globalAlpha
        const outer = turn(spin, 90)
        const mid = turn(spin, -64)
        const star = turn(spin, 150)
        const inner = turn(spin, 48)

        // faceted violet wash: alternating wedges, faint enough to read the sky through
        ctx.save()
        ctx.rotate(outer)
        for (let i = 0; i < 12; i++) {
          if (i % 2 === 1) continue
          const a0 = (i / 12) * TAU
          const a1 = ((i + 1) / 12) * TAU
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.arc(0, 0, R, a0, a1)
          ctx.closePath()
          ctx.globalAlpha = base * 0.055
          ctx.fillStyle = INK_COLOR.orbit
          ctx.fill()
        }
        ctx.beginPath()
        ctx.arc(0, 0, R * 0.94, 0, TAU)
        ctx.globalAlpha = base * 0.035
        ctx.fill()
        ctx.restore()

        // outer dodecagon: measured ticks on every vertex, star nodes on the quarters
        ctx.save()
        ctx.rotate(outer)
        ctx.strokeStyle = INK_COLOR.orbit
        ctx.lineWidth = 1
        ctx.globalAlpha = base * 0.9
        polyPath(ctx, 12, R)
        ctx.stroke()
        ctx.beginPath()
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU
          const len = i % 3 === 0 ? m * 0.075 : m * 0.032
          ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R)
          ctx.lineTo(Math.cos(a) * (R + len), Math.sin(a) * (R + len))
        }
        ctx.stroke()
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU
          const px = Math.cos(a) * R
          const py = Math.sin(a) * R
          if (i % 3 === 0) {
            drawStar(ctx, px, py, m * 0.02, 'flare', 0.95)
          } else {
            ctx.globalAlpha = base * 0.85
            ctx.fillStyle = INK_COLOR.orbit
            ctx.beginPath()
            ctx.arc(px, py, m * 0.007, 0, TAU)
            ctx.fill()
          }
        }
        ctx.restore()

        // inner hexagon, counter-turning
        ctx.save()
        ctx.rotate(mid)
        ctx.strokeStyle = INK_COLOR.ink2
        ctx.globalAlpha = base * 0.5
        ctx.lineWidth = 1
        polyPath(ctx, 6, R * 0.74)
        ctx.stroke()
        ctx.restore()

        // heptagram wireframe with travelling nodes
        ctx.save()
        ctx.rotate(-star * 0.6)
        ctx.strokeStyle = INK_COLOR.orbit
        ctx.globalAlpha = base * 0.45
        heptagramPath(ctx, R * 0.55)
        ctx.stroke()
        for (let i = 0; i < 7; i++) {
          const a = -Math.PI / 2 + (i / 7) * TAU
          ctx.globalAlpha = base * (i % 2 === 0 ? 0.7 : 0.4)
          ctx.fillStyle = INK_COLOR[i % 3 === 0 ? 'flare' : 'orbit']
          ctx.beginPath()
          ctx.arc(
            Math.cos(a) * R * 0.55,
            Math.sin(a) * R * 0.55,
            i % 3 === 0 ? 1.5 : 1,
            0,
            TAU,
          )
          ctx.fill()
        }
        ctx.restore()

        // centre: seven-point star on a slow mechanical spin
        ctx.save()
        ctx.rotate(star)
        drawSeven(ctx, 0, 0, m * 0.3, 'flare', 1)
        ctx.restore()

        // satellite ring around the core
        ctx.save()
        ctx.rotate(inner)
        ctx.strokeStyle = INK_COLOR.ink2
        ctx.globalAlpha = base * 0.4
        ctx.setLineDash([1, 5])
        ctx.beginPath()
        ctx.arc(0, 0, R * 0.4, 0, TAU)
        ctx.stroke()
        ctx.setLineDash([])
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU
          ctx.globalAlpha = base * 0.8
          ctx.fillStyle = INK_COLOR[i === 1 ? 'cyan' : 'ink']
          ctx.beginPath()
          ctx.arc(Math.cos(a) * R * 0.4, Math.sin(a) * R * 0.4, 1.4, 0, TAU)
          ctx.fill()
        }
        ctx.restore()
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
  const spin = spec.shape === 'orbit' || spec.shape === 'field' ? (opt.spin ?? 0) : 0

  const render = (
    dx: number,
    dy: number,
    rot: number,
    clip: (() => void) | null,
    chartSpin = 0,
  ) => {
    ctx.save()
    ctx.translate(x + dx, y + dy)
    ctx.rotate(pose.r + rot)
    ctx.globalAlpha = a
    ctx.lineCap = 'butt'
    if (clip) clip()
    drawShape(ctx, m, spec, asm, chartSpin)
    ctx.restore()
  }

  if (!split || away <= 0.002) {
    render(0, 0, 0, null, spin)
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
