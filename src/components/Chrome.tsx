import { SECTION_META, SECTION_ORDER, type SectionId } from '../core/poses'
import type { ThemeName } from '../core/painter'

/**
 * 顶部滚动条带内嵌控制坞：紧贴顶部 22px 跑马灯右侧轨道，无多余顶栏与重复品牌标题。
 */
export function TopStripDock({
  soundOn,
  onToggleSound,
  theme,
  onToggleTheme,
  onToggleSkin,
}: {
  soundOn: boolean
  onToggleSound: () => void
  theme: ThemeName
  onToggleTheme: () => void
  onToggleSkin: () => void
}) {
  const dark = theme === 'dark' || theme === 'klein-dark'
  return (
    <div className="strip-dock strip-dock--top" role="toolbar" aria-label="外观设置">
      <button
        type="button"
        className="strip-btn"
        onClick={onToggleSkin}
        title="切换配色：STELLAR / KLEIN"
      >
        {theme.startsWith('klein') ? 'KLEIN' : 'STELLAR'}
      </button>
      <button
        type="button"
        className={`strip-btn${dark ? ' is-on' : ''}`}
        onClick={onToggleTheme}
        aria-pressed={dark}
        aria-label={`切换深浅色，当前${dark ? '深色' : '浅色'}`}
        title={`当前${dark ? '深色' : '浅色'}，点击切换`}
      >
        <span className="strip-btn__star" aria-hidden="true" />
        {dark ? 'DARK' : 'LIGHT'}
      </button>
      <button
        type="button"
        className={`strip-btn strip-btn--mobile-only${soundOn ? ' is-on' : ''}`}
        onClick={onToggleSound}
        aria-pressed={soundOn}
      >
        <span className="sound__bars" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        {soundOn ? 'ON' : 'OFF'}
      </button>
    </div>
  )
}

/**
 * 底部滚动条带内嵌控制坞：把滚轮切换、按键提示与音效开关融进底部 22px 跑马灯右侧。
 */
export function BottomStripDock({
  soundOn,
  onToggleSound,
  autoPlay,
  onToggleAuto,
}: {
  soundOn: boolean
  onToggleSound: () => void
  autoPlay: boolean
  onToggleAuto: () => void
}) {
  return (
    <div className="strip-dock strip-dock--bottom" role="toolbar" aria-label="翻页与音效">
      <span className="strip-hint" aria-hidden="true">
        {autoPlay ? 'WHEEL' : '↑ ↓'}
      </span>
      <button
        type="button"
        className={`strip-btn${autoPlay ? ' is-on' : ''}`}
        onClick={onToggleAuto}
        aria-pressed={autoPlay}
        title="开启后可用滚轮切换页面"
      >
        <span className="strip-btn__star" aria-hidden="true" />
        PLAY {autoPlay ? 'ON' : 'OFF'}
      </button>
      <button
        type="button"
        className={`strip-btn${soundOn ? ' is-on' : ''}`}
        onClick={onToggleSound}
        aria-pressed={soundOn}
      >
        <span className="sound__bars" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        SOUND {soundOn ? 'ON' : 'OFF'}
      </button>
    </div>
  )
}

export function Nav({
  current,
  go,
  onHover,
}: {
  current: SectionId
  go: (next: SectionId) => void
  onHover: () => void
}) {
  return (
    <nav className="index" aria-label="索引">
      {SECTION_ORDER.map((id) => {
        const meta = SECTION_META[id]
        const active = id === current
        return (
          <button
            key={id}
            type="button"
            className={`index__item${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => go(id)}
            onPointerEnter={onHover}
          >
            <span className="index__dot" aria-hidden="true" />
            <span className="index__num">{meta.num}</span>
            <span className="index__label">
              {meta.zh}
              <small>{meta.en}</small>
            </span>
            <span className="index__rule" aria-hidden="true" />
          </button>
        )
      })}
    </nav>
  )
}
