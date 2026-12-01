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
  IS_DARK = theme === 'dark' || theme === 'klein-dark'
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
  ctx.globalAlpha *= alpha
  ctx.fillStyle = INK_COLOR[ink]
  starPath(ctx, r)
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
    at: [0.045, 0.145],
    span: 0.25,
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
    at: [0.31, 0.13],
    span: 0.16,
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
    at: [0.56, 0.125],
    span: 0.15,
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
    at: [0.075, 0.62],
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
    ctx.globalAlpha = 0.38 * tw * e * boost
    ctx.fillStyle = INK_COLOR[!IS_DARK && ink === 'flare' ? 'orbit' : ink]
    starPath(ctx, rr * scale * 1.15, 0.16)
    ctx.fill()
    ctx.restore()
  }

  const groups = portrait ? CONSTELLATIONS_M : CONSTELLATIONS
  for (const g of groups) {
    const span = u * g.span
    const ox = g.at[0] * w
    const oy = g.at[1] * h
    const pts = g.pts.map(([px, py]) => [ox + px * span, oy + py * span] as const)

    ctx.globalAlpha = (IS_DARK ? 0.16 : 0.11) * e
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
      ctx.globalAlpha = (IS_DARK ? 0.44 : 0.32) * e * (big ? 1 : 0.65)
      ctx.fillStyle = INK_COLOR[big && i % 3 === 0 ? 'orbit' : 'ink']
      ctx.save()
      ctx.translate(pts[i][0], pts[i][1])
      starPath(ctx, (big ? 3.2 : 1.9) * scale, 0.14)
      ctx.fill()
      ctx.restore()
    }
  }

  ctx.restore()
}

/* ------------------------------------------------------------------ grid */

/** Subtle full-viewport archival horizon frame (no misaligned lines crossing the astrolabe). */
export function drawGrid(_ctx: CanvasRenderingContext2D, _mt: Metrics, _p: number) {
  // All architectural sightlines now radiate cleanly from the astrolabe's own mathematical center.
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
  /** 0 -> 1 progressive unfurl of auxiliary sculptural wings (gimbals, sightlines, telemetry) */
  detail?: number
  /** damped normalized pointer (-1..1) for subtle Z-layer optical parallax */
  px?: number
  py?: number
  /** active section tag for integrated telemetry readout */
  tag?: string
}

/** Layered astrolabe: seconds per full turn. Negative = counter-clockwise. */
const ORBIT_PERIOD = {
  outer: 150, // vernier chronometer bezel
  inner: -90, // inner accent ring
  minor: -120, // orbital precession
} as const

const TAU = Math.PI * 2
const turn = (spin: number, period: number) => (TAU * spin) / period

function drawShape(
  ctx: CanvasRenderingContext2D,
  m: number,
  spec: ActorSpec,
  asm: number,
  spin = 0,
  detail = 1,
  px = 0,
  py = 0,
  tag = '00 // INDEX',
) {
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
        const det = io2(clamp(detail))

        if (rich) {
          const rLimb = m * 0.62
          const rSat = m * 0.5
          const rInner = m * 0.34
          const large = rLimb > 110

          // 0. Centered architectural sightlines & whisper outer halo (unfurl cleanly post-dock)
          if (det > 0.01 && large) {
            ctx.save()
            ctx.translate(-px * 4, -py * 4)
            const axisFar = rLimb * 1.46
            const axisNear = rLimb + 46

            ctx.strokeStyle = `rgba(${INK_RGB},${0.09 * det})`
            ctx.lineWidth = 1
            ctx.beginPath()
            // Horizontal & vertical extension sightlines strictly aligned to instrument origin
            ctx.moveTo(-axisFar, 0)
            ctx.lineTo(-axisNear, 0)
            ctx.moveTo(axisNear, 0)
            ctx.lineTo(axisFar, 0)
            ctx.moveTo(0, -axisFar)
            ctx.lineTo(0, -axisNear)
            ctx.moveTo(0, axisNear)
            ctx.lineTo(0, axisFar)
            ctx.stroke()

            // Subtle 45° diagonal alignment hairlines outside bezel
            const d0 = rLimb + 14
            const d1 = rLimb * 1.24
            ctx.strokeStyle = `rgba(${ORBIT_RGB},${0.12 * det})`
            ctx.setLineDash([2, 6])
            ctx.beginPath()
            for (let k = 0; k < 4; k++) {
              const a = Math.PI / 4 + (k * Math.PI) / 2
              ctx.moveTo(Math.cos(a) * d0, Math.sin(a) * d0)
              ctx.lineTo(Math.cos(a) * d1, Math.sin(a) * d1)
            }
            ctx.stroke()

            // Expansive whisper outer halo orbit
            ctx.strokeStyle = `rgba(${INK_RGB},${0.14 * det})`
            ctx.setLineDash([2, 10])
            ctx.beginPath()
            ctx.arc(0, 0, rLimb * 1.24, 0, TAU)
            ctx.stroke()
            ctx.setLineDash([])

            // Precision curved azimuth sector bracket (upper-left arc) + live degree tag
            const secR = rLimb + 16
            const secA0 = Math.PI * 0.94
            const secA1 = Math.PI * 1.34
            ctx.strokeStyle = `rgba(${ORBIT_RGB},${0.52 * det})`
            ctx.lineWidth = 1.5
            ctx.beginPath()
            ctx.arc(0, 0, secR, secA0, secA1)
            ctx.stroke()
            // Chamfered end-caps on azimuth sector
            ctx.lineWidth = 1
            for (const ea of [secA0, secA1]) {
              ctx.beginPath()
              ctx.moveTo(Math.cos(ea) * (secR - 4), Math.sin(ea) * (secR - 4))
              ctx.lineTo(Math.cos(ea) * (secR + 4), Math.sin(ea) * (secR + 4))
              ctx.stroke()
            }
            // 45° leader to crisp azimuth readout
            const la = Math.PI * 1.22
            const lx0 = Math.cos(la) * (secR + 2)
            const ly0 = Math.sin(la) * (secR + 2)
            const lx1 = lx0 - 14
            const ly1 = ly0 - 14
            const lx2 = lx1 - 32
            ctx.strokeStyle = `rgba(${INK_RGB},${0.26 * det})`
            ctx.beginPath()
            ctx.moveTo(lx0, ly0)
            ctx.lineTo(lx1, ly1)
            ctx.lineTo(lx2, ly1)
            ctx.stroke()
            ctx.fillStyle = orbitInk
            ctx.globalAlpha = base * 0.85 * det
            ctx.fillRect(lx0 - 1.5, ly0 - 1.5, 3, 3)

            const degLive = ((((outer * 180) / Math.PI) % 360) + 360) % 360
            ctx.font = '500 9px "JetBrains Mono", "Cascadia Code", monospace'
            ctx.fillStyle = `rgba(${INK_RGB},${0.54 * det})`
            ctx.textAlign = 'right'
            ctx.textBaseline = 'bottom'
            ctx.fillText(`AZ ${degLive.toFixed(1).padStart(5, '0')}°`, lx1, ly1 - 4)
            ctx.restore()
          }

          // 1. Dual 3D foreshortened gimbal ellipses (true sculptural depth, unfurl post-dock)
          if (det > 0.01) {
            ctx.save()
            ctx.translate(px * 3, py * 3)
            const gimbalA = -0.54 + Math.sin(spin * 0.14) * 0.04
            const gimbalB = 1.02 - Math.cos(spin * 0.11) * 0.04
            const gRx = m * 0.56
            const gRy = m * 0.21

            ctx.save()
            ctx.rotate(gimbalA)
            ctx.strokeStyle = thinInk
            ctx.globalAlpha = base * 0.24 * det
            ctx.lineWidth = 1
            ctx.setLineDash([2, 6])
            ctx.beginPath()
            ctx.ellipse(0, 0, gRx, gRy, 0, 0, TAU)
            ctx.stroke()
            ctx.setLineDash([])
            // Travelling orbital beacon on gimbal A
            const pA = turn(spin, 42)
            ctx.fillStyle = orbitInk
            ctx.globalAlpha = base * 0.86 * det
            ctx.beginPath()
            ctx.arc(Math.cos(pA) * gRx, Math.sin(pA) * gRy, 2.3, 0, TAU)
            ctx.fill()
            ctx.restore()

            ctx.save()
            ctx.rotate(gimbalB)
            ctx.strokeStyle = orbitInk
            ctx.globalAlpha = base * 0.2 * det
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.ellipse(0, 0, gRx * 0.92, gRy * 0.88, 0, 0, TAU)
            ctx.stroke()
            // Travelling orbital beacon on gimbal B
            const pB = turn(spin, -56) + 1.4
            ctx.fillStyle = ink
            ctx.globalAlpha = base * 0.72 * det
            ctx.beginPath()
            ctx.arc(Math.cos(pB) * gRx * 0.92, Math.sin(pB) * gRy * 0.88, 2.0, 0, TAU)
            ctx.fill()
            ctx.restore()
            ctx.restore()
          }

          // 2. Inner accent dashed ring (matches docked stageAperture rInnerDash)
          ctx.save()
          ctx.translate(px * 4, py * 4)
          ctx.rotate(inner)
          ctx.strokeStyle = orbitInk
          ctx.globalAlpha = base * 0.56
          ctx.lineWidth = 1
          ctx.setLineDash([2, 5])
          ctx.beginPath()
          ctx.arc(0, 0, rInner, 0, TAU)
          ctx.stroke()
          ctx.restore()

          // 3. Outer chronometer vernier bezel + 120 micro-graduations + 4 orbital satellites
          ctx.save()
          ctx.rotate(outer)

          // Satellite dashed orbital ring (rSat = 0.50 * m)
          ctx.strokeStyle = ink
          ctx.globalAlpha = base * 0.46
          ctx.lineWidth = 1
          ctx.setLineDash([4, 6])
          ctx.beginPath()
          ctx.arc(0, 0, rSat, 0, TAU)
          ctx.stroke()

          // Double-hairline precision bezel (rLimb & subtle inner bevel)
          ctx.setLineDash([])
          ctx.strokeStyle = orbitInk
          ctx.globalAlpha = base * 0.62
          ctx.beginPath()
          ctx.arc(0, 0, rLimb, 0, TAU)
          ctx.stroke()

          if (det > 0.01 && rLimb > 70) {
            ctx.strokeStyle = `rgba(${INK_RGB},${0.16 * det})`
            ctx.beginPath()
            ctx.arc(0, 0, rLimb - 5, 0, TAU)
            ctx.stroke()
          }

          // 120 precision chronometer graduations (72 primary + finer intermediate ticks)
          ctx.beginPath()
          const tickCount = rLimb > 90 ? 120 : 72
          for (let i = 0; i < tickCount; i++) {
            const ang = (i / tickCount) * TAU
            const isCardinal = i % (tickCount / 4) === 0
            const isMajor = i % (tickCount / 12) === 0
            const isMid = tickCount === 120 && i % 5 === 0
            const len = isCardinal ? 11 : isMajor ? 7 : isMid ? 4.5 : 2.2
            ctx.moveTo(Math.cos(ang) * rLimb, Math.sin(ang) * rLimb)
            ctx.lineTo(Math.cos(ang) * (rLimb + len), Math.sin(ang) * (rLimb + len))
          }
          ctx.strokeStyle = ink
          ctx.globalAlpha = base * 0.42
          ctx.stroke()

          // Cardinal degree markers (000° / 090° / 180° / 270°) + 000° index chevron
          if (rLimb > 96) {
            ctx.font = '500 9px "JetBrains Mono", "Cascadia Code", monospace'
            ctx.fillStyle = ink
            ctx.globalAlpha = base * 0.48
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            const degLabels = ['000°', '090°', '180°', '270°']
            for (let k = 0; k < 4; k++) {
              const a = (k * Math.PI) / 2 - Math.PI / 2
              const lr = rLimb + 23
              ctx.fillText(degLabels[k], Math.cos(a) * lr, Math.sin(a) * lr)
            }
            // Crisp triangular index pointer at 000°
            ctx.fillStyle = orbitInk
            ctx.globalAlpha = base * 0.9
            ctx.beginPath()
            ctx.moveTo(0, -(rLimb - 1))
            ctx.lineTo(-3.2, -(rLimb - 7))
            ctx.lineTo(3.2, -(rLimb - 7))
            ctx.closePath()
            ctx.fill()
          }

          // 4 orbital satellite nodes riding rSat (exact 1:1 continuation of stageAperture)
          const satRot = turn(spin, 110)
          for (let k = 0; k < 4; k++) {
            const a = satRot + (k * Math.PI) / 2
            const sx = Math.cos(a) * rSat
            const sy = Math.sin(a) * rSat
            const isAccent = k % 2 === 0

            ctx.strokeStyle = isAccent ? orbitInk : ink
            ctx.globalAlpha = base * (isAccent ? 0.56 : 0.42)
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.arc(sx, sy, 7.5, 0, TAU)
            ctx.stroke()

            // Delicate radial tether hairlines linking satellite to bezel
            if (det > 0.01 && large) {
              ctx.globalAlpha = base * 0.22 * det
              ctx.beginPath()
              ctx.moveTo(Math.cos(a) * (rSat + 9), Math.sin(a) * (rSat + 9))
              ctx.lineTo(Math.cos(a) * (rLimb - 6), Math.sin(a) * (rLimb - 6))
              ctx.stroke()
            }

            ctx.fillStyle = isAccent ? orbitInk : ink
            ctx.globalAlpha = base * 0.94
            ctx.beginPath()
            ctx.arc(sx, sy, isAccent ? 3.0 : 2.5, 0, TAU)
            ctx.fill()
          }
          ctx.restore()

          // 4. Fixed horizon cardinal calibration ticks (unrotated, matching stageAperture)
          const calInner = rLimb + 26
          const calOuter = rLimb + 42
          ctx.strokeStyle = ink
          ctx.globalAlpha = base * 0.28
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(-calOuter, 0)
          ctx.lineTo(-calInner, 0)
          ctx.moveTo(calInner, 0)
          ctx.lineTo(calOuter, 0)
          ctx.moveTo(0, -calOuter)
          ctx.lineTo(0, -calInner)
          ctx.moveTo(0, calInner)
          ctx.lineTo(0, calOuter)
          ctx.stroke()

          // 5. Integrated bottom-right micro-vernier telemetry wing (replaces dangling scaleA/constA)
          if (det > 0.01 && large) {
            ctx.save()
            ctx.translate(-px * 2, -py * 2)
            const wa = Math.PI * 0.24
            const wx0 = Math.cos(wa) * (rLimb + 8)
            const wy0 = Math.sin(wa) * (rLimb + 8)
            const wx1 = wx0 + 18
            const wy1 = wy0 + 18
            const barW = 92

            ctx.strokeStyle = `rgba(${INK_RGB},${0.28 * det})`
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(wx0, wy0)
            ctx.lineTo(wx1, wy1)
            ctx.lineTo(wx1 + barW, wy1)
            ctx.stroke()

            // Anchor pip on bezel
            ctx.fillStyle = orbitInk
            ctx.globalAlpha = base * 0.9 * det
            ctx.fillRect(wx0 - 1.5, wy0 - 1.5, 3, 3)

            // Fine graduated ticks along telemetry bar
            ctx.beginPath()
            for (let i = 0; i <= 16; i++) {
              const tx = wx1 + (i / 16) * barW
              const th = i % 4 === 0 ? 5.5 : 2.5
              ctx.moveTo(tx, wy1)
              ctx.lineTo(tx, wy1 - th)
            }
            ctx.strokeStyle = `rgba(${INK_RGB},${0.32 * det})`
            ctx.stroke()

            // Live gliding vernier phase cursor
            const cursorFrac = 0.5 + 0.42 * Math.sin(spin * 0.55)
            const cxBar = wx1 + cursorFrac * barW
            ctx.strokeStyle = orbitInk
            ctx.globalAlpha = base * 0.95 * det
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.moveTo(cxBar - 8, wy1)
            ctx.lineTo(cxBar + 8, wy1)
            ctx.stroke()

            ctx.font = '500 8.5px "JetBrains Mono", "Cascadia Code", monospace'
            ctx.fillStyle = `rgba(${INK_RGB},${0.52 * det})`
            ctx.textAlign = 'left'
            ctx.textBaseline = 'top'
            ctx.fillText(tag, wx1, wy1 + 5)
            ctx.restore()
          }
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
        // Unified constructivist mechanical core: direct continuation of stageAperture with Z-layer parallax
        const R = m * 0.88
        const base = ctx.globalAlpha
        const det = io2(clamp(detail))
        const accentArcRot = turn(spin, -78)
        const monoArcRot = turn(spin, 108)
        const frameOuterRot = Math.PI / 4 + turn(spin, 180)
        const frameInnerRot = turn(spin, -140)
        const starRot = turn(spin, -220)

        // Subtle architectural lens wash
        ctx.save()
        ctx.translate(px * 4, py * 4)
        ctx.rotate(frameOuterRot)
        for (let i = 0; i < 4; i++) {
          if (i % 2 === 1) continue
          const a0 = (i / 4) * TAU
          const a1 = ((i + 1) / 4) * TAU
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.arc(0, 0, R * 0.96, a0, a1)
          ctx.closePath()
          ctx.globalAlpha = base * 0.036
          ctx.fillStyle = INK_COLOR.orbit
          ctx.fill()
        }
        ctx.restore()

        // Outer segmented accent arc (4 segments, duty 0.42, lw 3.2) + dashed track + end-pips
        ctx.save()
        ctx.translate(px * 6, py * 6)
        ctx.rotate(accentArcRot)
        ctx.strokeStyle = INK_COLOR.orbit
        ctx.globalAlpha = base * 0.86
        ctx.lineWidth = 3.2
        ctx.lineCap = 'butt'
        const spanA = TAU / 4
        for (let s = 0; s < 4; s++) {
          const a0 = s * spanA
          ctx.beginPath()
          ctx.arc(0, 0, R * 0.96, a0, a0 + spanA * 0.42)
          ctx.stroke()
        }
        ctx.strokeStyle = INK_COLOR.ink
        ctx.globalAlpha = base * 0.16
        ctx.lineWidth = 1
        ctx.setLineDash([3, 7])
        ctx.beginPath()
        ctx.arc(0, 0, R * 0.96, 0, TAU)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.restore()

        // Inner segmented monochrome arc (6 segments, duty 0.46, lw 1.6)
        ctx.save()
        ctx.translate(px * 7, py * 7)
        ctx.rotate(monoArcRot)
        ctx.strokeStyle = INK_COLOR.ink
        ctx.globalAlpha = base * 0.52
        ctx.lineWidth = 1.6
        ctx.lineCap = 'butt'
        const spanM = TAU / 6
        for (let s = 0; s < 6; s++) {
          const a0 = s * spanM
          ctx.beginPath()
          ctx.arc(0, 0, R * 0.8, a0, a0 + spanM * 0.46)
          ctx.stroke()
        }
        ctx.restore()

        // Outer precision diamond frame + external chamfered L-brackets + accent pips
        ctx.save()
        ctx.translate(px * 10, py * 10)
        ctx.rotate(frameOuterRot)
        const s1 = R * 1.12
        const h1 = s1 * 0.5
        ctx.strokeStyle = INK_COLOR.ink
        ctx.globalAlpha = base * 0.48
        ctx.lineWidth = 1.2
        ctx.strokeRect(-h1, -h1, s1, s1)
        if (s1 > 42) {
          ctx.fillStyle = INK_COLOR.orbit
          ctx.globalAlpha = base * 0.92
          for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
              ctx.fillRect(sx * h1 - 1.5, sy * h1 - 1.5, 3, 3)
            }
          }
          // Subtle external corner brackets (Arknights optical sight finish)
          if (det > 0.01 && s1 > 80) {
            const bOff = h1 + 6
            const bArm = 9
            ctx.strokeStyle = INK_COLOR.orbit
            ctx.globalAlpha = base * 0.58 * det
            ctx.lineWidth = 1.2
            ctx.beginPath()
            for (const sx of [-1, 1]) {
              for (const sy of [-1, 1]) {
                ctx.moveTo(sx * bOff, sy * (bOff - bArm))
                ctx.lineTo(sx * bOff, sy * bOff)
                ctx.lineTo(sx * (bOff - bArm), sy * bOff)
              }
            }
            ctx.stroke()
          }
        }
        ctx.restore()

        // Inner dashed calibration square
        ctx.save()
        ctx.translate(px * 11, py * 11)
        ctx.rotate(frameInnerRot)
        const s2 = R * 0.78
        const h2 = s2 * 0.5
        ctx.strokeStyle = INK_COLOR.ink
        ctx.globalAlpha = base * 0.34
        ctx.lineWidth = 1
        ctx.setLineDash([5, 5])
        ctx.strokeRect(-h2, -h2, s2, s2)
        ctx.setLineDash([])
        ctx.restore()

        // Deep focal core: 4-point ✦ jewel bearing + crosshair reticle + dashed ring
        const starR = Math.max(9, Math.min(22, R * 0.17))
        const retInner = starR * 1.22
        const retOuter = starR * 1.95
        ctx.save()
        ctx.translate(px * 14, py * 14)
        ctx.strokeStyle = INK_COLOR.ink
        ctx.globalAlpha = base * 0.34
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(-retOuter, 0)
        ctx.lineTo(-retInner, 0)
        ctx.moveTo(retInner, 0)
        ctx.lineTo(retOuter, 0)
        ctx.moveTo(0, -retOuter)
        ctx.lineTo(0, -retInner)
        ctx.moveTo(0, retInner)
        ctx.lineTo(0, retOuter)
        ctx.stroke()

        ctx.strokeStyle = INK_COLOR.orbit
        ctx.globalAlpha = base * 0.48
        ctx.setLineDash([2, 4])
        ctx.beginPath()
        ctx.arc(0, 0, starR * 1.52, 0, TAU)
        ctx.stroke()
        ctx.setLineDash([])

        ctx.rotate(starRot)
        ctx.globalAlpha = base
        ctx.fillStyle = INK_COLOR.orbit
        starPath(ctx, starR, 0.22)
        ctx.fill()

        // Crisp precision jewel-bearing micro-cutout in the center of the star
        if (det > 0.01 && starR > 11) {
          ctx.fillStyle = INK_COLOR.paper
          ctx.globalAlpha = base * 0.92 * det
          const cr = starR * 0.17
          ctx.beginPath()
          ctx.moveTo(0, -cr)
          ctx.lineTo(cr, 0)
          ctx.lineTo(0, cr)
          ctx.lineTo(-cr, 0)
          ctx.closePath()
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
  const detail = opt.detail ?? 1
  const px = opt.px ?? 0
  const py = opt.py ?? 0
  const tag = opt.tag ?? '00 // INDEX'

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
    drawShape(ctx, m, spec, asm, chartSpin, detail, px, py, tag)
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
