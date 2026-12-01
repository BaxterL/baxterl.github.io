/**
 * 上下边缘的常驻动态条带：弹性条形码 + 极细跑马灯。
 * 开场时随光圈锁定（2.55s）从左右展开，交棒后持续常驻在页面最外侧留白带。
 */
import { SKINS, type Skin, type ThemeMode } from './theme'
import { renderKineticStrips } from './kineticStrips'

export class EdgeStrips {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private skin: Skin
  private mode: ThemeMode
  private t = 0
  private last = performance.now()
  private raf = 0
  private frozen = false
  private dpr = Math.min(window.devicePixelRatio || 1, 2)
  private width = window.innerWidth
  private height = window.innerHeight
  private isMobile = window.innerWidth <= 960
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private topY = 8
  private bottomInset = 20

  constructor(
    canvas: HTMLCanvasElement,
    skin: Skin,
    mode: ThemeMode,
    opts: { immediate?: boolean } = {},
  ) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D unavailable')
    this.ctx = ctx
    this.skin = skin
    this.mode = mode
    this.t = opts.immediate || this.reduced ? 14.2 : 0
    this.resize()
    window.addEventListener('resize', this.resize, { passive: true })
    this.raf = requestAnimationFrame(this.loop)
  }

  setLivery(skin: Skin, mode: ThemeMode) {
    if (skin === this.skin && mode === this.mode) return
    this.skin = skin
    this.mode = mode
    this.render()
  }

  /** 与 StageEngine 调试 seek / 开场时间轴对齐 */
  syncTime(t: number, frozen: boolean) {
    this.t = Math.max(0, t)
    this.frozen = frozen
    if (frozen) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
      this.render()
    } else if (!this.raf) {
      this.last = performance.now()
      this.raf = requestAnimationFrame(this.loop)
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resize)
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
    this.measure()
    this.render()
  }

  private measure() {
    this.topY = this.isMobile ? 8 : 10
    this.bottomInset = 10
  }

  private loop = (now: number) => {
    if (this.frozen) return
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000))
    this.last = now
    if (!this.reduced) this.t += dt
    this.render()
    this.raf = requestAnimationFrame(this.loop)
  }

  private render() {
    const palette = SKINS[this.skin][this.mode]
    const ctx = this.ctx
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, this.width, this.height)
    renderKineticStrips(ctx, palette, {
      t: this.t,
      width: this.width,
      height: this.height,
      isMobile: this.isMobile,
      reducedMotion: this.reduced,
      topY: this.topY,
      bottomInset: this.bottomInset,
      showBottom: this.width > 1024,
    })
  }
}
