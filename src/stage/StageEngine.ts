/**
 * StageEngine — 复刻 tenflake.cn 的开场：战术 boot 校准 → 虚线时空 warp →
 * 机械光圈锁定 → 单屏场景。只负责背景与开场，不动作品集自己的排版和转场。
 */
import { clamp, damp, easeInExpo, easeOutBack, easeOutExpo, lerp } from './math'
import { PaperTextureEngine } from './paperTexture'
import { SKINS, type Skin, type ThemeMode, type ThemePalette } from './theme'
import { createResponsiveCamera, type Camera3D } from './zEngine'
import { renderMechanicalAperture, STAGE2_START, STAGE3_START } from './stageAperture'
import { renderTacticalGuidance } from './stageBoot'
import { renderSpacetimeLayer } from './stageSpacetime'

export interface StageOptions {
  skin: Skin
  mode: ThemeMode
  /** 开场锁定后回调：页面按自己的节奏入场 */
  onReveal: () => void
}

/** 页面开始入场的时间点，跟 tenflake 一致 */
export const REVEAL_AT = 3.55

export class StageEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private paper = new PaperTextureEngine()

  private skin: Skin
  private mode: ThemeMode
  private onReveal: () => void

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
    this.onReveal = opts.onReveal

    this.resize()
    this.bind()

    if (this.reduced) {
      this.t = 4.6
      this.fireReveal()
    }

    this.render()
    this.raf = requestAnimationFrame(this.loop)

    // 调试钩子：?intro=<秒> 可以把开场定格在某一帧
    const hold = new URLSearchParams(window.location.search).get('intro')
    if (hold !== null) {
      const at = Number(hold)
      if (!Number.isNaN(at)) {
        cancelAnimationFrame(this.raf)
        this.raf = 0
        this.seek(at)
        this.render()
      }
    }
  }

  /** 开场是否已经锁定（reduced-motion 下立即为 true） */
  get revealed(): boolean {
    return this._revealed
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
    this.render()
  }

  /** 把舞台压暗一档：交棒后它只做很淡的背景 */
  get isRevealed() {
    return this._revealed
  }

  /** 调试用：把开场定格在某一秒（不自动播放），方便逐帧检查 */
  seek(t: number) {
    this._revealed = t >= REVEAL_AT
    this.t = Math.max(0, t)
    this.render()
  }

  freeze(on: boolean) {
    if (on) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    } else if (!this.raf) {
      this.last = performance.now()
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
        if (this.t < STAGE3_START) return
        this.wheel = clamp(this.wheel + Math.sign(e.deltaY) * 0.1, -0.32, 0.4)
      },
      { passive: true },
    )
  }

  private warp() {
    if (this.reduced) return { tunnelZ: 13, warpVelocity: 0, tunnelIntensity: 0.2, roll: 0 }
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
        roll: Math.sin(p * Math.PI) * 0.095,
      }
    }
    const after = this.t - STAGE2_START
    const settle = clamp(after / 0.75)
    const lockOvershoot = easeOutBack(settle, 1.35) * 1.15
    const idle = Math.max(0, this.t - STAGE3_START) * 0.24
    return {
      tunnelZ: 15.2 + lockOvershoot + idle,
      warpVelocity: after < 0.45 ? lerp(6.5, 0, easeOutExpo(after / 0.45)) : 0.22,
      tunnelIntensity: lerp(0.85, 0.22, easeOutExpo(clamp(after / 0.9))),
      roll: lerp(0.02, 0, easeOutExpo(clamp(after / 0.45))) + this.ptrX * -0.022,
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
    this.render()
    this.raf = requestAnimationFrame(this.loop)
  }

  private render() {
    const palette = this.palette
    const { ctx } = this
    const cam: Camera3D = createResponsiveCamera(this.width, this.height, this.isMobile)
    const warp = this.warp()

    const stage2T = this.reduced ? 10 : Math.max(0, this.t - STAGE2_START)
    const lockDetent =
      this.t < STAGE2_START ? 0 : lerp(-0.5, 0, easeOutBack(clamp(stage2T / 0.85), 1.55))
    const gain = this.reduced
      ? 0.25
      : this.t < STAGE2_START
        ? 0.14
        : lerp(0.14, 1, easeOutExpo(clamp(stage2T / 0.9)))

    // 作品集有自己的排版，光圈只做背景：视差压一半
    const maxPan = this.isMobile ? 18 : 30
    cam.camX = this.ptrX * maxPan * gain * 0.55
    cam.camY = this.ptrY * (maxPan * 0.72) * gain * 0.55
    cam.yaw = this.ptrX * 0.09 * gain * 0.5
    cam.pitch = this.ptrY * 0.07 * gain * 0.5
    cam.camZ = lockDetent + this.wheel
    cam.roll = warp.roll

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.fillStyle = palette.bg
    ctx.fillRect(0, 0, this.width, this.height)

    renderSpacetimeLayer(ctx, cam, palette, {
      t: this.t,
      tunnelZ: warp.tunnelZ,
      warpVelocity: warp.warpVelocity,
      tunnelIntensity: this._revealed ? warp.tunnelIntensity * 0.6 : warp.tunnelIntensity,
      reducedMotion: this.reduced,
    })

    const pointerEnergy = clamp(Math.hypot(this.ptrX, this.ptrY))
    ctx.save()
    ctx.globalAlpha = this._revealed ? 0.9 : 1
    renderMechanicalAperture(ctx, cam, palette, {
      t: this.t,
      pointerEnergy,
      reducedMotion: this.reduced,
    })
    ctx.restore()

    renderTacticalGuidance(ctx, cam, palette, {
      t: this.t,
      // 引线只在 tenflake 那种左右分栏里成立，这里只要 boot 校准与锁定冲击波
      isMobile: true,
      reducedMotion: this.reduced,
    })

    this.paper.apply(ctx, this.width, this.height, this.t, this.mode, this.reduced)
  }
}
