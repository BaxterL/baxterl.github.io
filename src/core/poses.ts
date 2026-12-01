import { METRICS } from './layout'

/** Star-chart vocabulary: orbit lines, four-point stars, constellation traces,
 *  measured ticks and constructivist core. One accent colour, crisp geometry. */
export type ShapeKind = 'orbit' | 'star' | 'field' | 'constellation' | 'scale' | 'arc'

export type Ink = 'orbit' | 'flare' | 'cyan' | 'ink' | 'ink2' | 'paper'

export type SectionId = 'home' | 'work' | 'repos' | 'about' | 'links' | 'terminal'

/** Normalised frame coordinates (0-1), size in modules, rotation in radians. */
export interface Pose {
  x: number
  y: number
  s: number
  r: number
  a: number
}

export interface ActorSpec {
  id: string
  shape: ShapeKind
  ink: Ink
  /** paint order: 0 field, 1 chart lines, 2 stars */
  layer: 0 | 1 | 2
}

export const ACTORS: ActorSpec[] = [
  { id: 'field', shape: 'field', ink: 'orbit', layer: 0 },
  { id: 'orbitMain', shape: 'orbit', ink: 'orbit', layer: 1 },
  { id: 'orbitThin', shape: 'orbit', ink: 'ink2', layer: 1 },
  { id: 'arcA', shape: 'arc', ink: 'orbit', layer: 1 },
  { id: 'scaleA', shape: 'scale', ink: 'ink2', layer: 1 },
  { id: 'constA', shape: 'constellation', ink: 'orbit', layer: 1 },
  { id: 'constB', shape: 'constellation', ink: 'ink2', layer: 1 },
  { id: 'starMajor', shape: 'star', ink: 'ink', layer: 2 },
  { id: 'starGlint', shape: 'star', ink: 'flare', layer: 2 },
]

const off = (x: number, y: number): Pose => ({ x, y, s: 0.001, r: 0, a: 0 })

/**
 * Poster zone: x 0.58-0.92, y 0.06-0.92. The type column keeps the left half and
 * the index owns the right rail — chart marks never print over either.
 */
export const POSES: Record<SectionId, Record<string, Pose>> = {
  /* 00 — the plate: unified mechanical astrolabe docked cleanly between left type and right nav */
  home: {
    field: { x: 0.682, y: 0.455, s: 1.56, r: 0, a: 1 },
    orbitMain: { x: 0.682, y: 0.455, s: 3.02, r: 0, a: 0.96 },
    starMajor: { x: 0.798, y: 0.23, s: 0.54, r: 0, a: 0.92 },
    starGlint: { x: 0.585, y: 0.34, s: 0.28, r: 0, a: 0.88 },
    constA: { x: 0.76, y: 0.71, s: 1.32, r: 0, a: 0.78 },
    scaleA: { x: 0.682, y: 0.81, s: 1.38, r: 0, a: 0.74 },
    arcA: { x: 0.585, y: 0.65, s: 1.72, r: 0, a: 0.8 },
    orbitThin: off(0.86, 0.52),
    constB: off(0.7, 0.2),
  },

  /* 01 — work: editorial showcase owns the stage, compact astrolabe sits cleanly below masthead */
  work: {
    orbitMain: { x: 0.845, y: 0.245, s: 1.24, r: 0, a: 0.64 },
    field: { x: 0.845, y: 0.245, s: 0.64, r: 0, a: 0.58 },
    starMajor: { x: 0.745, y: 0.205, s: 0.38, r: 0, a: 0.82 },
    starGlint: { x: 0.91, y: 0.31, s: 0.22, r: 0, a: 0.82 },
    constA: off(0.865, 0.335),
    scaleA: { x: 0.77, y: 0.155, s: 0.88, r: 0, a: 0.44 },
    arcA: off(0.62, 0.2),
    orbitThin: off(0.86, 0.52),
    constB: off(0.7, 0.2),
  },

  /* 02 — repos: the chart steps right, the list takes the page */
  repos: {
    orbitMain: { x: 0.925, y: 0.1, s: 1.05, r: 0, a: 0.5 },
    starGlint: { x: 0.955, y: 0.155, s: 0.24, r: 0, a: 1 },
    starMajor: { x: 0.885, y: 0.055, s: 0.34, r: 0, a: 0.9 },
    constA: off(0.86, 0.3),
    scaleA: off(0.7, 0.1),
    arcA: off(0.62, 0.2),
    field: off(0.72, 0.4),
    orbitThin: off(0.86, 0.52),
    constB: off(0.7, 0.2),
  },

  /* 03 — about: a large orbit reading as a target, readouts to the right */
  about: {
    orbitMain: { x: 0.715, y: 0.365, s: 2.5, r: 0, a: 0.95 },
    starMajor: { x: 0.795, y: 0.26, s: 0.78, r: 0, a: 1 },
    starGlint: { x: 0.615, y: 0.49, s: 0.3, r: 0, a: 1 },
    constA: { x: 0.835, y: 0.595, s: 1.3, r: 0, a: 0.85 },
    scaleA: { x: 0.72, y: 0.73, s: 1.3, r: 0, a: 0.7 },
    arcA: { x: 0.665, y: 0.545, s: 1.8, r: 0, a: 0.85 },
    field: off(0.72, 0.4),
    orbitThin: off(0.86, 0.52),
    constB: off(0.7, 0.2),
  },

  /* 04 — links: ports and one bright glint at the top of the rail */
  links: {
    starMajor: { x: 0.805, y: 0.23, s: 0.9, r: 0, a: 1 },
    orbitMain: { x: 0.79, y: 0.355, s: 1.85, r: 0, a: 0.8 },
    constA: { x: 0.7, y: 0.615, s: 1.2, r: 0, a: 0.75 },
    starGlint: { x: 0.91, y: 0.16, s: 0.3, r: 0, a: 1 },
    arcA: { x: 0.665, y: 0.7, s: 1.6, r: 0, a: 0.8 },
    scaleA: off(0.72, 0.73),
    field: off(0.72, 0.4),
    orbitThin: off(0.86, 0.52),
    constB: off(0.7, 0.2),
  },

  /* 05 — terminal: the console takes the page, the chart barely shows */
  terminal: {
    orbitMain: { x: 0.935, y: 0.19, s: 0.95, r: 0, a: 0.35 },
    starGlint: { x: 0.965, y: 0.115, s: 0.24, r: 0, a: 0.95 },
    starMajor: { x: 0.055, y: 0.88, s: 0.38, r: 0, a: 0.45 },
    constA: off(0.86, 0.3),
    scaleA: off(0.7, 0.1),
    arcA: off(0.62, 0.2),
    field: off(0.72, 0.4),
    orbitThin: off(0.86, 0.52),
    constB: off(0.7, 0.2),
  },
}

export const SECTION_ORDER: SectionId[] = ['home', 'work', 'repos', 'about', 'links', 'terminal']

export const SECTION_META: Record<SectionId, { num: string; zh: string; en: string }> = {
  home: { num: '00', zh: '首页', en: 'INDEX' },
  work: { num: '01', zh: '作品', en: 'WORK' },
  repos: { num: '02', zh: '仓库', en: 'REPOS' },
  about: { num: '03', zh: '关于', en: 'ABOUT' },
  links: { num: '04', zh: '联系', en: 'LINKS' },
  terminal: { num: '05', zh: '终端', en: 'WHOAMI' },
}

/** Portrait poster: the chart sinks under the type instead of beside it. */
export const POSES_M: Record<SectionId, Record<string, Pose>> = {
  home: {
    field: { x: 0.68, y: 0.76, s: 1.3, r: 0, a: 0.9 },
    orbitMain: { x: 0.68, y: 0.76, s: 2.4, r: 0, a: 0.7 },
    starMajor: { x: 0.86, y: 0.655, s: 0.5, r: 0, a: 0.8 },
    starGlint: { x: 0.51, y: 0.682, s: 0.24, r: 0, a: 0.9 },
    constA: { x: 0.86, y: 0.835, s: 0.8, r: 0, a: 0.5 },
    scaleA: off(0.5, 0.9),
    arcA: off(0.5, 0.7),
    orbitThin: { x: 0.7, y: 0.77, s: 1.75, r: 0, a: 0.22 },
    constB: { x: 0.9, y: 0.72, s: 0.55, r: 0, a: 0.28 },
  },
  work: {
    starMajor: { x: 0.9, y: 0.08, s: 0.24, r: 0, a: 0.8 },
    starGlint: { x: 0.8, y: 0.12, s: 0.16, r: 0, a: 0.9 },
    orbitMain: off(0.8, 0.1),
    scaleA: off(0.7, 0.1),
    arcA: off(0.6, 0.2),
    field: off(0.7, 0.4),
    orbitThin: off(0.8, 0.5),
    constA: off(0.8, 0.3),
    constB: off(0.7, 0.2),
  },
  repos: {
    orbitMain: { x: 0.9, y: 0.09, s: 0.4, r: 0, a: 0.4 },
    starGlint: { x: 0.86, y: 0.93, s: 0.18, r: 0, a: 0.8 },
    starMajor: off(0.9, 0.1),
    scaleA: off(0.7, 0.1),
    arcA: off(0.6, 0.2),
    field: off(0.7, 0.4),
    orbitThin: off(0.8, 0.5),
    constA: off(0.8, 0.3),
    constB: off(0.7, 0.2),
  },
  about: {
    orbitMain: { x: 0.72, y: 0.7, s: 2.0, r: 0, a: 0.55 },
    starMajor: { x: 0.86, y: 0.6, s: 0.4, r: 0, a: 0.7 },
    starGlint: { x: 0.24, y: 0.66, s: 0.2, r: 0, a: 0.8 },
    constA: off(0.8, 0.7),
    scaleA: off(0.5, 0.9),
    arcA: off(0.5, 0.7),
    field: off(0.7, 0.4),
    orbitThin: off(0.8, 0.5),
    constB: off(0.7, 0.2),
  },
  links: {
    orbitMain: { x: 0.78, y: 0.82, s: 1.5, r: 0, a: 0.5 },
    starGlint: { x: 0.2, y: 0.9, s: 0.2, r: 0, a: 0.8 },
    starMajor: off(0.8, 0.8),
    scaleA: off(0.5, 0.9),
    arcA: off(0.5, 0.7),
    field: off(0.7, 0.4),
    orbitThin: off(0.8, 0.5),
    constA: off(0.8, 0.7),
    constB: off(0.7, 0.2),
  },
  terminal: {
    starGlint: { x: 0.92, y: 0.08, s: 0.18, r: 0, a: 0.8 },
    starMajor: off(0.05, 0.88),
    orbitMain: off(0.9, 0.2),
    scaleA: off(0.5, 0.9),
    arcA: off(0.5, 0.7),
    field: off(0.7, 0.4),
    orbitThin: off(0.8, 0.5),
    constA: off(0.8, 0.7),
    constB: off(0.7, 0.2),
  },
}

export interface OrbitDockTarget {
  /** Exact screen pixel center of orbitMain */
  cx: number
  cy: number
  /** Exact outer graduated vernier limb radius (0.62 * actorM) */
  limbR: number
  /** Exact inner field core radius (0.88 * fieldM) */
  fieldR: number
}

/** Shared pixel-exact dock target so StageEngine's intro aperture morphs directly into PosterEngine's astrolabe. */
export function computeOrbitDockTarget(
  width: number,
  height: number,
  section: SectionId = 'home',
): OrbitDockTarget {
  const w = Math.max(320, Math.round(width))
  const h = Math.max(320, Math.round(height))
  const mt = METRICS(w, h)
  const portrait = h > w * 1.02
  const table = portrait ? POSES_M[section] : POSES[section]
  const orbitPose = table.orbitMain ?? POSES.home.orbitMain
  const fieldPose = table.field ?? POSES.home.field
  const actorM = orbitPose.s * mt.m
  const fieldM = (fieldPose.a > 0.01 ? fieldPose.s : orbitPose.s * 0.517) * mt.m
  return {
    cx: orbitPose.x * w,
    cy: orbitPose.y * h,
    limbR: actorM * 0.62,
    fieldR: fieldM * 0.88,
  }
}
