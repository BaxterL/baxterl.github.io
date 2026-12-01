/**
 * StageEngine — 开场舞台总控：
 * 战术 boot 校准 (0–0.90s) → 虚线时空 warp (0.90–2.35s) →
 * 机械光圈居中锁定 (2.35–3.15s) → 轨道滑移停靠 (3.15–4.00s) →
 * 与 PosterEngine 像素级无缝交棒 (3.92–4.14s)。
 */
import { computeOrbitDockTarget, type SectionId } from '../core/poses'
import { clamp, damp, easeInExpo, easeInOutQuart, easeOutBack, easeOutExpo, lerp, smoothstep } from './math'
import { PaperTextureEngine } from './paperTexture'
import { SKINS, type Skin, type ThemeMode, type ThemePalette } from './theme'
import { createResponsiveCamera, type Camera3D } from './zEngine'
import { DOCK_END, DOCK_START, renderMechanicalAperture, STAGE2_START } from './stageAperture'
import { renderTacticalGuidance } from './stageBoot'
import { renderSpacetimeLayer } from './stageSpacetime'

export interface StageOptions {
  skin: Skin
  mode: ThemeMode
  /** 停靠目标所属页面（通常是 home） */
  section?: SectionId
  /** 是否跳过开场（例如直达二级锚点页） */
  skipIntro?: boolean
  /** 光圈开始右移让出左栏时触发：正文与星图按节拍接力入场 */
  onReveal: () => void
  /** 时间更新回调：用于同步边缘条带与调试 seek */
  onTime?: (t: number, frozen: boolean) => void
}

/** 正文与外框开始入场的时间点（光圈已起步右移，为左侧主标题让位） */
export const REVEAL_AT = 3.3
/** 光圈与星图像素级交棒窗口 */
export const HANDOFF_START = 3.92
export const HANDOFF_END = 4.14
const STAGE_DONE_AT = 4.22

export class StageEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private paper = new PaperTextureEngine()

  private skin: Skin
  private mode: ThemeMode
  private section: SectionId
  private onReveal: () => void
  private onTime?: (t: number, frozen: boolean) => void

  private width = window.innerWidth
  private height = window.innerHeight
  private dpr = Math.min(window.devicePixelRatio || 1, 2)
  private isMobile = window.innerWidth <= 960
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  private t = 0
  private last = performance.now()
  private raf = 0
  private _revealed = false

  private targetX = 0
  private targetY = 0
  private ptrX = 0
  private ptrY = 0
  private wheel = 0

  constructor(canvas: HTMLCanvasElement, opts: StageOptions) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D unavailable')
    this.ctx = ctx
    this.skin = opts.skin
    this.mode = opts.mode
    this.section = opts.section ?? 'home'
    this.onReveal = opts.onReveal
    this.onTime = opts.onTime

    this.resize()
    this.bind()

    // 调试钩子：?intro=<秒> 可以把开场定格在任意一帧（含交棒帧）
    const hold = new URLSearchParams(window.location.search).get('intro')
    if (hold !== null && !Number.isNaN(Number(hold))) {
      this.seek(Number(hold))
      return
    }

    if (this.reduced || opts.skipIntro) {
      this.t = STAGE_DONE_AT + 0.5
      this.fireReveal()
      this.onTime?.(this.t, false)
      this.render()
      return
    }

    this.onTime?.(this.t, false)
    this.render()
    this.raf = requestAnimationFrame(this.loop)
  }

  get revealed(): boolean {
    return this._revealed
  }

  get time(): number {
    return this.t
  }

  get palette(): ThemePalette {
    return SKINS[this.skin][this.mode]
  }

  setLivery(skin: Skin, mode: ThemeMode) {
    if (skin === this.skin && mode === this.mode) return
    this.skin = skin
    this.mode = mode
    this.render()
  }

  replay() {
    this._revealed = false
    this.t = 0
    this.last = performance.now()
    this.onTime?.(0, false)
    this.render()
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.loop)
  }

  get isRevealed() {
    return this._revealed
  }

  /** 调试用：把开场定格在某一秒，同时通知边缘条带与主星图同步该帧 */
  seek(t: number) {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.t = Math.max(0, t)
    if (this.t >= REVEAL_AT && !this._revealed) {
      this.fireReveal()
    } else if (this.t < REVEAL_AT) {
      this._revealed = false
    }
    this.onTime?.(this.t, true)
    this.render()
  }

  freeze(on: boolean) {
    if (on) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
      this.onTime?.(this.t, true)
    } else if (!this.raf && this.t < STAGE_DONE_AT) {
      this.last = performance.now()
      this.onTime?.(this.t, false)
      this.raf = requestAnimationFrame(this.loop)
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resize)
  }

  private fireReveal() {
    if (this._revealed) return
    this._revealed = true
    this.onReveal()
  }

  private resize = () => {
    this.width = window.innerWidth
    this.height = window.innerHeight
    this.isMobile = this.width <= 960
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.canvas.width = Math.max(1, Math.round(this.width * this.dpr))
    this.canvas.height = Math.max(1, Math.round(this.height * this.dpr))
    this.canvas.style.width = `${this.width}px`
    this.canvas.style.height = `${this.height}px`
    this.render()
  }

  private bind() {
    window.addEventListener('resize', this.resize, { passive: true })
    window.addEventListener(
      'pointermove',
      (e: PointerEvent) => {
        this.targetX = clamp((e.clientX / Math.max(1, this.width) - 0.5) * 2, -1, 1)
        this.targetY = clamp((e.clientY / Math.max(1, this.height) - 0.5) * 2, -1, 1)
      },
      { passive: true },
    )
    window.addEventListener('pointerleave', () => {
      this.targetX = 0
      this.targetY = 0
    })
    window.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        if (this.t < STAGE2_START || this.t >= DOCK_START) return
        this.wheel = clamp(this.wheel + Math.sign(e.deltaY) * 0.1, -0.32, 0.4)
      },
      { passive: true },
    )
  }

  private warp(dockP: number) {
    if (this.reduced) return { tunnelZ: 13, warpVelocity: 0, tunnelIntensity: 0, roll: 0 }
    if (this.t < 0.9) return { tunnelZ: 0, warpVelocity: 0, tunnelIntensity: 0, roll: 0 }
    if (this.t < STAGE2_START) {
      const p = clamp((this.t - 0.9) / (STAGE2_START - 0.9))
      const tunnelZ = easeInExpo(p) * 9.4 + p * 5.8
      const pNext = clamp((this.t + 0.01 - 0.9) / (STAGE2_START - 0.9))
      const nextZ = easeInExpo(pNext) * 9.4 + pNext * 5.8
      return {
        tunnelZ,
        warpVelocity: Math.max(0, (nextZ - tunnelZ) / 0.01),
        tunnelIntensity: 1,
        roll: Math.sin(p * Math.PI) * 0.09,
      }
    }
    const after = this.t - STAGE2_START
    const settle = clamp(after / 0.72)
    const lockOvershoot = easeOutBack(settle, 1.32) * 1.1
    const tunnelFadeOut = 1 - smoothstep(0.0, 0.65, dockP)
    return {
      tunnelZ: 15.2 + lockOvershoot,
      warpVelocity: after < 0.42 ? lerp(6.2, 0, easeOutExpo(after / 0.42)) : 0.14,
      tunnelIntensity: lerp(0.82, 0.24, easeOutExpo(clamp(after / 0.75))) * tunnelFadeOut,
      roll: lerp(0.02, 0, easeOutExpo(clamp(after / 0.45))) * (1 - dockP),
    }
  }

  private loop = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000))
    this.last = now
    if (!this.reduced) this.t += dt
    this.ptrX = damp(this.ptrX, this.targetX, 6.2, dt)
    this.ptrY = damp(this.ptrY, this.targetY, 6.2, dt)
    this.wheel = damp(this.wheel, 0, 5.5, dt)

    if (!this._revealed && this.t >= REVEAL_AT) this.fireReveal()
    this.onTime?.(this.t, false)
    this.render()

    if (this.t >= STAGE_DONE_AT) {
      // 交棒完成后清空开场画布并停止 rAF，0 空转开销
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
      this.ctx.clearRect(0, 0, this.width, this.height)
      this.raf = 0
      return
    }
    this.raf = requestAnimationFrame(this.loop)
  }

  private render() {
    const { ctx } = this
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, this.width, this.height)

    // 交棒完毕：舞台画布保持完全透明
    if (this.t >= STAGE_DONE_AT) return

    const palette = this.palette
    const cam: Camera3D = createResponsiveCamera(this.width, this.height, this.isMobile)
    const target = computeOrbitDockTarget(this.width, this.height, this.section)

    const dockRaw = clamp((this.t - DOCK_START) / (DOCK_END - DOCK_START))
    const dockP = easeInOutQuart(dockRaw)
    const handoffAlpha = 1 - smoothstep(HANDOFF_START, HANDOFF_END, this.t)
    if (handoffAlpha <= 0.002) return

    // 相机消失点从画面中心沿轨道滑移至 PosterEngine.orbitMain 的精确像素坐标
    cam.cx = lerp(cam.cx, target.cx, dockP)
    cam.cy = lerp(cam.cy, target.cy, dockP)

    const warp = this.warp(dockP)
    const stage2T = this.reduced ? 10 : Math.max(0, this.t - STAGE2_START)
    const lockDetent =
      this.t < STAGE2_START
        ? 0
        : lerp(-0.46, 0, easeOutBack(clamp(stage2T / 0.78), 1.48)) * (1 - dockP)
    const parallaxDamp = 1 - smoothstep(0.0, 0.78, dockP)
    const gain =
      (this.reduced
        ? 0.2
        : this.t < STAGE2_START
          ? 0.14
          : lerp(0.14, 0.9, easeOutExpo(clamp(stage2T / 0.75)))) * parallaxDamp

    const maxPan = this.isMobile ? 16 : 26
    cam.camX = this.ptrX * maxPan * gain * 0.5
    cam.camY = this.ptrY * (maxPan * 0.7) * gain * 0.5
    cam.yaw = this.ptrX * 0.08 * gain * 0.45
    cam.pitch = this.ptrY * 0.06 * gain * 0.45
    cam.camZ = lockDetent + this.wheel * parallaxDamp
    cam.roll = warp.roll

    ctx.save()
    ctx.globalAlpha = handoffAlpha

    renderSpacetimeLayer(ctx, cam, palette, {
      t: this.t,
      tunnelZ: warp.tunnelZ,
      warpVelocity: warp.warpVelocity,
      tunnelIntensity: warp.tunnelIntensity,
      reducedMotion: this.reduced,
    })

    const pointerEnergy = clamp(Math.hypot(this.ptrX, this.ptrY)) * parallaxDamp
    renderMechanicalAperture(ctx, cam, palette, {
      t: this.t,
      pointerEnergy,
      reducedMotion: this.reduced,
      dock: {
        p: dockP,
        targetLimbR: target.limbR,
        targetFieldR: target.fieldR,
      },
    })

    renderTacticalGuidance(ctx, cam, palette, {
      t: this.t,
      isMobile: true,
      reducedMotion: this.reduced,
    })

    // 纸面颗粒在停靠交棒过程中柔和隐退，避免画布消失时出现亮度跳变
    const grainFade = 1 - smoothstep(DOCK_START, HANDOFF_END, this.t)
    if (grainFade > 0.02) {
      ctx.save()
      ctx.globalAlpha = handoffAlpha * grainFade
      this.paper.apply(ctx, this.width, this.height, this.t, this.mode, this.reduced)
      ctx.restore()
    }

    ctx.restore()
  }
}
