/**
 * 涓婁笅杈圭紭鐨勫姩鏉★細寮规€ф潯褰㈢爜 + 鏋佺粏璺戦┈鐏€?
 * 瀹冭窡寮€鍦烘槸鍚屼竴濂楃敾娉曪紝寮€鍦虹粨鏉熷悗浠嶇劧鐣欑潃锛屾墍浠ヤ袱娈佃瑙夋槸杩炵潃鐨勩€?
 */
import { SKINS, type Skin, type ThemeMode } from './theme'
import { renderKineticStrips } from './kineticStrips'

export class EdgeStrips {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private skin: Skin
  private mode: ThemeMode
  private t = 14.2
  private last = performance.now()
  private raf = 0
  private dpr = Math.min(window.devicePixelRatio || 1, 2)
  private width = window.innerWidth
  private height = window.innerHeight
  private isMobile = window.innerWidth <= 960
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private topY = 66
  private bottomInset = 66

  constructor(canvas: HTMLCanvasElement, skin: Skin, mode: ThemeMode) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D unavailable')
    this.ctx = ctx
    this.skin = skin
    this.mode = mode
    this.resize()
    window.addEventListener('resize', this.resize, { passive: true })
    this.raf = requestAnimationFrame(this.loop)
  }

  setLivery(skin: Skin, mode: ThemeMode) {
    if (skin === this.skin && mode === this.mode) return
    this.skin = skin
    this.mode = mode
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
  }

  /** 条带占一整条 31px 的带子，落在页面最外侧的留白里 */
  private measure() {
    this.topY = 8
    this.bottomInset = 20
  }

  private loop = (now: number) => {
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
    })
  }
}
