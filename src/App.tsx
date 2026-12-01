import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Book } from './components/Book'
import { BottomStripDock, Nav, TopStripDock } from './components/Chrome'
import { FlipField, type FlipHandle } from './components/FlipField'
import { SectionView } from './components/Sections'
import { SECTION_ORDER, type SectionId } from './core/poses'
import { PosterEngine } from './core/engine'
import type { Gesture, ThemeName } from './core/painter'
import { SoundKit } from './core/sound'
import { StageEngine } from './stage/StageEngine'
import { EdgeStrips } from './stage/EdgeStrips'
import { modeOf, type Skin } from './stage/theme'

const hashFor = (s: SectionId) => (s === 'home' ? '#/' : `#/${s}`)

const THEME_KEY = 'baxterl-theme'
const SKIN_KEY = 'baxterl-skin'

const skinOfTheme = (t: ThemeName): Skin => (t.startsWith('klein') ? 'tenflake' : 'stellar')

const metaFor = (t: ThemeName): string =>
  t === 'dark' ? '#131020' : t === 'klein-dark' ? '#060608' : t === 'klein-light' ? '#F2EFE9' : '#F2F1F6'

const isDarkTheme = (t: ThemeName) => t === 'dark' || t === 'klein-dark'
const themeOf = (): ThemeName => {
  const t = document.documentElement.dataset.theme
  if (t === 'dark' || t === 'light' || t === 'klein-dark' || t === 'klein-light') return t
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** five mechanical verbs; the flip wall is one of them */
type Verb = Gesture | 'flip'
const GESTURES: Verb[] = ['bars', 'flip', 'disc', 'shutter', 'tiles']

function parseHash(): { book: boolean; section: SectionId } {
  const raw = window.location.hash.replace(/^#\/?/, '').trim()
  if (raw === 'book') return { book: true, section: 'home' }
  const found = SECTION_ORDER.find((id) => id === raw)
  return { book: false, section: found ?? 'home' }
}

export default function App() {
  const initial = useRef(parseHash())
  const [section, setSection] = useState<SectionId>(initial.current.section)
  const [book, setBook] = useState(initial.current.book)
  const [entering, setEntering] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [transitioning, setTransitioning] = useState(false)
  const [autoPlay, setAutoPlay] = useState(false)
  const [theme, setTheme] = useState<ThemeName>(themeOf)

  const kitRef = useRef<SoundKit | null>(null)
  const [soundOn] = useState(() => {
    kitRef.current = new SoundKit()
    return kitRef.current.enabled
  })
  const [soundEnabled, setSoundEnabled] = useState(soundOn)

  const engineRef = useRef<PosterEngine | null>(null)
  const flipRef = useRef<FlipHandle>(null)
  const sectionRef = useRef<SectionId>(initial.current.section)
  const bookRef = useRef(initial.current.book)
  const busyRef = useRef(false)
  const autoRef = useRef(false)
  const enterTimer = useRef(0)
  const themeRef = useRef(theme)
  const stageRef = useRef<HTMLCanvasElement>(null)
  const stripsRef = useRef<HTMLCanvasElement>(null)
  const stageEngine = useRef<StageEngine | null>(null)
  const stripsEngine = useRef<EdgeStrips | null>(null)
  const posterRef = useRef<HTMLCanvasElement>(null)
  const curtainRef = useRef<HTMLCanvasElement>(null)
  const gestureRef = useRef(0)

  useEffect(() => {
    autoRef.current = autoPlay
  }, [autoPlay])

  /* ------------------------------------------------- engine / intro / input */
  useEffect(() => {
    const engine = new PosterEngine({ sound: (cue, gain) => kitRef.current?.play(cue, gain) })
    engineRef.current = engine
    if (posterRef.current && curtainRef.current) engine.attach(posterRef.current, curtainRef.current)
    engine.setTheme(themeRef.current)

    const onResize = () => engine.resize()
    const onPointer = (e: PointerEvent) => {
      engine.setPointer(
        (e.clientX / window.innerWidth) * 2 - 1,
        (e.clientY / window.innerHeight) * 2 - 1,
      )
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('pointermove', onPointer, { passive: true })

    const fromHash = window.location.hash.replace(/^#\/?/, '').trim()
    const holdParam = new URLSearchParams(window.location.search).get('intro')
    const hasHold = holdParam !== null && !Number.isNaN(Number(holdParam))
    const skipIntro = Boolean(!hasHold && fromHash && fromHash !== 'home')

    const strips = stripsRef.current
    if (strips) {
      stripsEngine.current = new EdgeStrips(
        strips,
        skinOfTheme(themeRef.current),
        modeOf(themeRef.current),
        { immediate: skipIntro },
      )
    }

    // 开场交给 StageEngine：boot → warp → 居中锁定 → 轨道滑移停靠 → 与星图无缝交棒
    const stage = stageRef.current
    if (stage) {
      let revealedByStage = false
      const se = new StageEngine(stage, {
        skin: skinOfTheme(themeRef.current),
        mode: modeOf(themeRef.current),
        section: initial.current.section,
        skipIntro,
        onReveal: () => {
          if (revealedByStage) return
          revealedByStage = true
          setRevealed(true)
          setEntering(true)
          if (!hasHold) {
            void engine.playIntro(initial.current.section, {
              dockedFromStage: !skipIntro,
              instant: skipIntro,
            })
          }
        },
        onTime: (t, frozen) => {
          stripsEngine.current?.syncTime(t, frozen)
          if (frozen) {
            setRevealed(t >= 3.3)
            setEntering(t >= 3.3)
            engine.seekDockedIntro(t, initial.current.section)
          }
        },
      })
      stageEngine.current = se
      if (import.meta.env.DEV) {
        ;(window as unknown as { __stageEngine?: StageEngine }).__stageEngine = se
      }
    }

    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onPointer)
      if (import.meta.env.DEV) {
        delete (window as unknown as { __stageEngine?: StageEngine }).__stageEngine
      }
      stripsEngine.current?.dispose()
      stripsEngine.current = null
      stageEngine.current?.dispose()
      stageEngine.current = null
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  /* ------------------------------------------------------------- navigation */
  const navigate = useCallback((next: SectionId) => {
    if (bookRef.current) {
      bookRef.current = false
      setBook(false)
      window.history.replaceState(null, '', hashFor(sectionRef.current))
    }
    if (next === sectionRef.current || busyRef.current) return
    const engine = engineRef.current
    window.clearTimeout(enterTimer.current)
    if (!engine) {
      sectionRef.current = next
      setSection(next)
      return
    }
    engine.finishIntro()
    busyRef.current = true
    setTransitioning(true)
    kitRef.current?.play('whoosh', 0.8)

    const run = async () => {
      // five mechanical verbs, cycled 鈥?never the same transition twice in a row
      const gesture = GESTURES[gestureRef.current++ % GESTURES.length]
      if (gesture === 'flip') await flipRef.current?.cover()
      else await engine.curtainCover(gesture)
      sectionRef.current = next
      setSection(next)
      setEntering(false)
      window.history.replaceState(null, '', hashFor(next))
      engine.morphTo(next)
      kitRef.current?.play('clack')
      const revealed =
        gesture === 'flip' ? flipRef.current?.reveal() : engine.curtainReveal()
      enterTimer.current = window.setTimeout(() => setEntering(true), 170)
      await revealed
      setTransitioning(false)
      busyRef.current = false
    }
    void run()
  }, [])

  const closeBook = useCallback(() => {
    window.history.replaceState(null, '', hashFor(sectionRef.current))
    bookRef.current = false
    setBook(false)
  }, [])

  const toggleSound = useCallback(() => {
    const kit = kitRef.current
    if (!kit) return
    const next = !kit.enabled
    kit.setEnabled(next)
    setSoundEnabled(next)
  }, [])

  /* ------------------------------------------------------------------ theme */
  const applyTheme = useCallback((next: ThemeName, persist = false) => {
    const root = document.documentElement
    themeRef.current = next
    root.dataset.theme = next
    root.style.colorScheme = isDarkTheme(next) ? 'dark' : 'light'
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, next)
      } catch {
        /* private mode: keep the toggle for this session */
      }
    }
    setTheme(next)
    engineRef.current?.setTheme(next)
    stageEngine.current?.setLivery(skinOfTheme(next), modeOf(next))
    stripsEngine.current?.setLivery(skinOfTheme(next), modeOf(next))
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', metaFor(next))
  }, [])

  const toggleTheme = useCallback(() => {
    const next = isDarkTheme(themeRef.current)
      ? skinOfTheme(themeRef.current) === 'tenflake'
        ? 'klein-light'
        : 'light'
      : skinOfTheme(themeRef.current) === 'tenflake'
        ? 'klein-dark'
        : 'dark'
    applyTheme(next, true)
  }, [applyTheme])

  const toggleSkin = useCallback(() => {
    const dark = isDarkTheme(themeRef.current)
    const next: ThemeName =
      skinOfTheme(themeRef.current) === 'tenflake'
        ? dark
          ? 'dark'
          : 'light'
        : dark
          ? 'klein-dark'
          : 'klein-light'
    applyTheme(next, true)
    try {
      localStorage.setItem(SKIN_KEY, skinOfTheme(next))
    } catch {
      /* private mode */
    }
  }, [applyTheme])

  // no stored choice: follow the system when it flips while the page is open
  useEffect(() => {
    applyTheme(themeRef.current)
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      try {
        if (localStorage.getItem(THEME_KEY)) return
      } catch {
        /* ignore */
      }
      const klein = skinOfTheme(themeRef.current) === 'tenflake'
      applyTheme(mq.matches ? (klein ? 'klein-dark' : 'dark') : klein ? 'klein-light' : 'light')
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [applyTheme])

  /* --------------------------------------------------------------- keyboard */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      if (e.key === 'Escape' && bookRef.current) {
        closeBook()
        return
      }
      if (bookRef.current) return
      const idx = SECTION_ORDER.indexOf(sectionRef.current)
      const down = ['ArrowDown', 'ArrowRight', 'PageDown', ' ']
      const up = ['ArrowUp', 'ArrowLeft', 'PageUp']
      if (down.includes(e.key)) {
        e.preventDefault()
        navigate(SECTION_ORDER[(idx + 1) % SECTION_ORDER.length])
      } else if (up.includes(e.key)) {
        e.preventDefault()
        navigate(SECTION_ORDER[(idx - 1 + SECTION_ORDER.length) % SECTION_ORDER.length])
      } else if (/^[1-5]$/.test(e.key)) {
        navigate(SECTION_ORDER[Number(e.key) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, closeBook])

  /* ------------------------------------------------------------ hash routes */
  useEffect(() => {
    const onHash = () => {
      const parsed = parseHash()
      if (parsed.book !== bookRef.current) {
        bookRef.current = parsed.book
        setBook(parsed.book)
      }
      if (!parsed.book && parsed.section !== sectionRef.current) navigate(parsed.section)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [navigate])

  /* ------------------------------------------- one page, one viewport: lock */
  useEffect(() => {
    let last = 0
    const onWheel = (e: WheelEvent) => {
      if (bookRef.current) return
      e.preventDefault()
      if (!autoRef.current) return
      const now = performance.now()
      if (now - last < 900) return
      if (Math.abs(e.deltaY) < 24) return
      last = now
      const idx = SECTION_ORDER.indexOf(sectionRef.current)
      const step = e.deltaY > 0 ? 1 : SECTION_ORDER.length - 1
      navigate(SECTION_ORDER[(idx + step) % SECTION_ORDER.length])
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [navigate])

  /* ------------------------------------------------------------------ swipe */
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null)
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'touch') return
    swipe.current = { x: e.clientX, y: e.clientY, t: performance.now() }
  }
  const onPointerUp = (e: ReactPointerEvent) => {
    const start = swipe.current
    swipe.current = null
    if (!start || e.pointerType !== 'touch' || bookRef.current) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) < 46 && Math.abs(dy) < 46) return
    if (performance.now() - start.t > 900) return
    const idx = SECTION_ORDER.indexOf(sectionRef.current)
    if (Math.abs(dx) > Math.abs(dy)) {
      navigate(SECTION_ORDER[(idx + (dx < 0 ? 1 : SECTION_ORDER.length - 1)) % SECTION_ORDER.length])
    } else {
      navigate(SECTION_ORDER[(idx + (dy < 0 ? 1 : SECTION_ORDER.length - 1)) % SECTION_ORDER.length])
    }
  }

  return (
    <div
      className={`app${revealed ? ' is-revealed' : ' is-intro'}${
        transitioning ? ' is-transitioning' : ''
      }`}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <canvas ref={posterRef} className="plate plate--poster" aria-hidden="true" />
      <canvas ref={stageRef} className="plate plate--stage" aria-hidden="true" />
      <canvas ref={stripsRef} className="plate plate--strips" aria-hidden="true" />
      <canvas ref={curtainRef} className="plate plate--curtain" aria-hidden="true" />
      <div className="starfield" aria-hidden="true">
        <span className="starfield__patch starfield__patch--tr" />
        <span className="starfield__patch starfield__patch--bl" />
      </div>
      <FlipField ref={flipRef} />

      <TopStripDock
        soundOn={soundEnabled}
        onToggleSound={toggleSound}
        theme={theme}
        onToggleTheme={toggleTheme}
        onToggleSkin={toggleSkin}
      />
      <Nav current={section} go={navigate} onHover={() => kitRef.current?.play('tick', 0.5)} />

      <main className={`stage${entering ? ' is-entering' : ''}`} id="main">
        <SectionView section={section} go={navigate} />
      </main>

      <BottomStripDock
        soundOn={soundEnabled}
        onToggleSound={toggleSound}
        autoPlay={autoPlay}
        onToggleAuto={() => setAutoPlay((v) => !v)}
      />
      {book && <Book onClose={closeBook} />}
    </div>
  )
}




