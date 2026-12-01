import { gsap } from 'gsap'
import { METRICS, type Metrics } from './layout'
import {
  drawActor,
  drawCurtain,
  drawGrid,
  drawSky,
  setPalette,
  type CurtainState,
  type Gesture,
  type ThemeName,
} from './painter'
import { ACTORS, POSES, POSES_M, SECTION_META, type ActorSpec, type Pose, type SectionId } from './poses'
import { HANDOFF_END, HANDOFF_START, REVEAL_AT } from '../stage/StageEngine'

interface ActorState {
  spec: ActorSpec
  pose: Pose
  /** 1 = assembled, 0 = pieces exploded */
  asm: number
}

type Cue = 'tick' | 'thock' | 'clack' | 'blip' | 'click' | 'whoosh' | 'flap' | 'impact'

const HIDDEN: Pose = { x: 0.5, y: 0.5, s: 0.001, r: 0, a: 0 }
const HANDOFF_DELAY = HANDOFF_START - REVEAL_AT
const HANDOFF_DUR = HANDOFF_END - HANDOFF_START

export interface PlayIntroOptions {
  /** True when StageEngine physically docked the aperture onto orbitMain */
  dockedFromStage?: boolean
  /** Jump straight to live state (e.g. direct hash link or reduced motion) */
  instant?: boolean
}

/** Owns the poster plate and the mechanical clock. */
export class PosterEngine {
  private posterEl: HTMLCanvasElement | null = null
  private curtainEl: HTMLCanvasElement | null = null
  private pctx: CanvasRenderingContext2D | null = null
  private cctx: CanvasRenderingContext2D | null = null
  private curtain: CurtainState = { p: 0, gesture: 'bars', revealing: false }
  private curtainTl: gsap.core.Animation | null = null
  private dpr = 1
  private mt: Metrics = METRICS(1440, 900)
  private portrait = false
  private current: SectionId = 'home'
  // Start fully transparent so StageEngine owns the canvas cleanly before reveal
  private actors: ActorState[] = ACTORS.map((spec) => ({
    spec,
    pose: { ...POSES.home[spec.id], a: 0 },
    asm: 1,
  }))
  private order: number[] = []
  private raf = 0
  private running = false
  private grid = { v: 0 }
  private detail = { v: 0 }
  private morphTl: gsap.core.Timeline | null = null
  private introTl: gsap.core.Timeline | null = null
  private sound: (cue: Cue, gain?: number) => void
  private reduce: boolean
  private clock0 = 0
  private lastTick = performance.now()
  private spinOverride: number | null = null
  private targetPx = 0
  private targetPy = 0
  private ptrX = 0
  private ptrY = 0

  constructor(opts: { sound?: (cue: Cue, gain?: number) => void } = {}) {
    this.sound = opts.sound ?? (() => {})
    this.reduce =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    this.order = ACTORS.map((_, i) => i).sort((a, b) => ACTORS[a].layer - ACTORS[b].layer)
  }

  attach(poster: HTMLCanvasElement, curtain: HTMLCanvasElement) {
    this.posterEl = poster
    this.curtainEl = curtain
    this.pctx = poster.getContext('2d')
    this.cctx = curtain.getContext('2d')
    this.clock0 = performance.now()
    this.resize()
    this.start()
  }

  /** Palette for the chart; the paper underneath is handled by CSS. */
  setTheme(theme: ThemeName) {
    setPalette(theme)
    this.render()
  }

  /** One of the mechanical plates: close, then peel. */
  curtainCover(gesture: Gesture): Promise<void> {
    this.curtainTl?.kill()
    this.curtain.gesture = gesture
    this.curtain.revealing = false
    return new Promise((resolve) => {
      this.curtainTl = gsap.fromTo(
        this.curtain,
        { p: 0 },
        { p: 1, duration: 0.34, ease: 'power2.in', onComplete: resolve },
      )
    })
  }

  curtainReveal(): Promise<void> {
    this.curtainTl?.kill()
    this.curtain.revealing = true
    return new Promise((resolve) => {
      this.curtainTl = gsap.to(this.curtain, {
        p: 0,
        duration: 0.4,
        ease: 'power2.inOut',
        onComplete: () => {
          this.curtain.revealing = false
          this.curtain.p = 0
          resolve()
        },
      })
    })
  }

  resize() {
    if (!this.posterEl) return
    const rect = this.posterEl.getBoundingClientRect()
    const w = Math.max(320, Math.round(rect.width))
    const h = Math.max(320, Math.round(rect.height))
    this.mt = METRICS(w, h)
    const portrait = h > w * 1.02
    const flipped = portrait !== this.portrait
    this.portrait = portrait
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    for (const el of [this.posterEl, this.curtainEl]) {
      if (!el) continue
      el.width = Math.round(w * this.dpr)
      el.height = Math.round(h * this.dpr)
    }
    if (flipped && this.grid.v > 0.01) this.snapTo(this.current)
    this.render()
  }

  private posesFor(id: SectionId) {
    return this.portrait ? POSES_M[id] : POSES[id]
  }

  private poseOf(section: SectionId, actorId: string): Pose {
    return this.posesFor(section)[actorId] ?? HIDDEN
  }

  private snapTo(section: SectionId) {
    this.actors.forEach(({ spec, pose }) => {
      const t = this.poseOf(section, spec.id)
      pose.x = t.x
      pose.y = t.y
      pose.s = t.s
      pose.r = t.r
      pose.a = t.a
    })
    this.current = section
    this.render()
  }

  private hideAll() {
    this.grid.v = 0
    this.detail.v = 0
    this.actors.forEach((a) => {
      a.pose.a = 0
      a.asm = 1
    })
  }

  /** Subtle differential Z-layer optical parallax across the astrolabe rings. */
  setPointer(nx: number, ny: number) {
    this.targetPx = Math.max(-1, Math.min(1, nx))
    this.targetPy = Math.max(-1, Math.min(1, ny))
  }

  start() {
    if (this.running) return
    this.running = true
    this.lastTick = performance.now()
    const tick = (now: number) => {
      if (!this.running) return
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTick) / 1000))
      this.lastTick = now
      const k = 1 - Math.exp(-5.5 * dt)
      this.ptrX += (this.targetPx - this.ptrX) * k
      this.ptrY += (this.targetPy - this.ptrY) * k
      this.render()
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  stop() {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  private render() {
    const ctx = this.pctx
    if (!ctx) return
    const { w, h } = this.mt
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    if (this.cctx) {
      this.cctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
      this.cctx.clearRect(0, 0, w, h)
      drawCurtain(this.cctx, this.mt, this.curtain)
    }
    const spin = this.reduce
      ? 0
      : this.spinOverride !== null
        ? this.spinOverride
        : Math.max(0, (performance.now() - this.clock0) / 1000)
    const meta = SECTION_META[this.current]
    const tag = `${meta.num} // ${meta.en}`
    const pGain = this.reduce ? 0 : this.detail.v
    drawSky(ctx, this.mt, this.grid.v, spin)
    drawGrid(ctx, this.mt, this.grid.v)
    for (const i of this.order) {
      const { spec, pose, asm } = this.actors[i]
      drawActor(ctx, this.mt, spec, pose, {
        asm,
        spin,
        detail: this.detail.v,
        px: this.ptrX * pGain,
        py: this.ptrY * pGain,
        tag,
      })
    }
  }

  private buildDockedTimeline(start: SectionId, paused: boolean): gsap.core.Timeline {
    const tl = gsap.timeline({ paused })
    tl.fromTo(this.grid, { v: 0 }, { v: 1, duration: 0.65, ease: 'power2.out' }, 0.44)
    // Auxiliary sculptural wings (3D gimbals, sightlines, azimuth readout, vernier bar) unfurl cleanly right after lock-in
    tl.fromTo(this.detail, { v: 0 }, { v: 1, duration: 0.58, ease: 'power2.out' }, HANDOFF_DELAY + 0.16)

    let secIdx = 0
    this.actors.forEach((actor) => {
      const { spec, pose } = actor
      const target = this.poseOf(start, spec.id)
      pose.x = target.x
      pose.y = target.y
      pose.s = target.s
      pose.r = target.r
      pose.a = 0

      // Core astrolabe (orbitMain + field) stays locked at exact docked coordinates and
      // performs a pixel-locked phase-matched handoff with StageEngine.
      if (spec.id === 'orbitMain' || spec.id === 'field') {
        actor.asm = 1
        tl.to(pose, { a: target.a, duration: HANDOFF_DUR, ease: 'none' }, HANDOFF_DELAY)
        return
      }

      // Secondary chart layers unfurl cleanly outward from the docked astrolabe
      actor.asm = 0
      const at = 0.56 + secIdx++ * 0.048
      tl.to(pose, { a: target.a, duration: 0.34, ease: 'power2.out' }, at)
      tl.to(actor, { asm: 1, duration: 0.44, ease: 'power2.out' }, at)
    })

    if (!paused) {
      tl.call(() => this.sound('clack', 0.75), [], HANDOFF_DELAY)
      tl.call(() => this.sound('tick', 0.65), [], HANDOFF_DELAY + 0.22)
    }
    return tl
  }

  /** Landing choreography: seamlessly accepts the docked astrolabe from StageEngine. */
  playIntro(start: SectionId = 'home', opts: PlayIntroOptions = {}): Promise<void> {
    this.introTl?.kill()
    this.spinOverride = null
    this.current = start

    if (opts.instant || this.reduce) {
      this.clock0 = performance.now()
      this.grid.v = 1
      this.detail.v = 1
      this.actors.forEach((a) => (a.asm = 1))
      this.snapTo(start)
      return Promise.resolve()
    }

    if (opts.dockedFromStage) {
      // Align spin=0 to the exact start of optical handoff so ring rotation never jumps
      this.clock0 = performance.now() + HANDOFF_DELAY * 1000
      const tl = this.buildDockedTimeline(start, false)
      this.introTl = tl
      return new Promise((resolve) => tl.eventCallback('onComplete', resolve))
    }

    this.clock0 = performance.now()
    const tl = gsap.timeline()
    this.introTl = tl
    tl.fromTo(this.grid, { v: 0 }, { v: 1, duration: 0.55, ease: 'power2.out' }, 0)
    tl.fromTo(this.detail, { v: 0 }, { v: 1, duration: 0.55, ease: 'power2.out' }, 0.1)
    this.actors.forEach((actor, i) => {
      const { spec, pose } = actor
      const target = this.poseOf(start, spec.id)
      pose.x = target.x
      pose.y = target.y + 0.06
      pose.s = target.s
      pose.r = target.r
      pose.a = 0
      actor.asm = 0
      const at = 0.06 + i * 0.03
      tl.to(pose, { y: target.y, duration: 0.38, ease: 'power2.out' }, at)
      tl.to(pose, { a: target.a, duration: 0.2, ease: 'power2.out' }, at)
      tl.to(actor, { asm: 1, duration: 0.38, ease: 'power2.out' }, at + 0.04)
    })
    tl.call(() => this.sound('thock', 0.8), [], 0.06)
    tl.call(() => this.sound('clack', 0.7), [], 0.24)
    return new Promise((resolve) => tl.eventCallback('onComplete', resolve))
  }

  /** Frame-accurate debug scrub synced with StageEngine.seek(t). */
  seekDockedIntro(stageT: number, start: SectionId = 'home') {
    this.introTl?.kill()
    this.current = start
    const elapsed = stageT - REVEAL_AT
    if (elapsed < 0) {
      this.spinOverride = 0
      this.hideAll()
      this.render()
      return
    }
    this.spinOverride = Math.max(0, elapsed - HANDOFF_DELAY)
    const tl = this.buildDockedTimeline(start, true)
    this.introTl = tl
    tl.time(elapsed, false)
    this.render()
  }

  /** Skip the landing choreography and set the poster at once. */
  finishIntro() {
    if (!this.introTl) return
    this.introTl.kill()
    this.introTl = null
    this.spinOverride = null
    this.grid.v = 1
    this.detail.v = 1
    this.actors.forEach((a) => (a.asm = 1))
    this.snapTo(this.current)
  }

  /** Re-print the poster for a new section: pieces scatter, then snap together. */
  morphTo(next: SectionId) {
    this.morphTl?.kill()
    this.spinOverride = null
    this.current = next
    const tl = gsap.timeline()
    this.morphTl = tl
    this.actors.forEach((actor, i) => {
      const { spec, pose } = actor
      const t = this.poseOf(next, spec.id)
      if (this.reduce) {
        Object.assign(pose, t)
        actor.asm = 1
        return
      }
      tl.set(actor, { asm: 0.15 }, 0.01 * i)
      tl.to(
        pose,
        { x: t.x, y: t.y, s: t.s, r: t.r, a: t.a, duration: 0.34, ease: 'power2.inOut' },
        0.008 * i,
      )
      tl.to(actor, { asm: 1, duration: 0.4, ease: 'power2.out' }, 0.04 + 0.01 * i)
    })
  }

  dispose() {
    this.stop()
    this.introTl?.kill()
    this.morphTl?.kill()
    this.curtainTl?.kill()
    gsap.killTweensOf(this.grid)
    gsap.killTweensOf(this.detail)
    this.actors.forEach((actor) => {
      gsap.killTweensOf(actor.pose)
      gsap.killTweensOf(actor)
    })
  }
}
