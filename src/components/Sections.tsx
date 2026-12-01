import { useMemo, useState, type CSSProperties } from 'react'
import {
  ABOUT,
  FACTS,
  FINAL,
  FRIENDS,
  INTERESTS,
  LINKS,
  PHASES,
  REPO_DESC,
  SITE,
  STACK,
  WORK,
  type Phase,
} from '../content'
import { LANG_MIX, REPOS } from '../data/repos'
import type { SectionId } from '../core/poses'
import { TerminalView } from './Terminal'

const r = (i: number): CSSProperties => ({ '--i': i } as CSSProperties)

export function SectionView({
  section,
  go,
}: {
  section: SectionId
  go: (next: SectionId) => void
}) {
  return (
    <div className={`section section--${section}`}>
      <div className="section__wash" />
      <div className="stack">
        {section === 'home' && <Home go={go} />}
        {section === 'work' && <Work go={go} />}
        {section === 'repos' && <Repos />}
        {section === 'about' && <About go={go} />}
        {section === 'links' && <Links go={go} />}
        {section === 'terminal' && <TerminalScreen />}
      </div>
    </div>
  )
}

function Head({ meta, kicker }: { meta: string; kicker: string }) {
  return (
    <div className="section__head reveal" style={r(0)}>
      <span className="section__num">// {meta}</span>
      <span className="section__kicker">{kicker}</span>
    </div>
  )
}

function Title({ zh, latin }: { zh: string; latin?: string }) {
  return (
    <h1 className="section__title">
      <span className="wordmark-line" style={r(1)}>
        <span>{zh}</span>
      </span>
      {latin && (
        <span className="latin wordmark-line" style={r(2)}>
          <span className="outline">{latin}</span>
        </span>
      )}
    </h1>
  )
}

function Home({ go }: { go: (s: SectionId) => void }) {
  return (
    <>
      <div className="stamp reveal" style={r(0)}>
        <b>PORTFOLIO</b>
        <span>2019 — 2026</span>
      </div>
      <Head meta="00" kicker="INDEX │ 作品集" />
      <Title zh={SITE.name} latin={SITE.latin} />
      <p className="section__lead reveal" style={r(4)}>
        {SITE.tagline}
      </p>
      <dl className="facts reveal" style={r(5)}>
        {FACTS.map((f) => (
          <div key={f.k}>
            <dt>{f.k}</dt>
            <dd>{f.v}</dd>
          </div>
        ))}
      </dl>
      <div className="section__foot reveal" style={r(6)}>
        <button className="btn btn--solid" onClick={() => go('work')}>
          查看作品 <span className="btn__arrow">→</span>
        </button>
        <button className="btn" onClick={() => go('links')}>
          联系方式 <span className="btn__arrow">→</span>
        </button>
      </div>
    </>
  )
}

const SHORT_PERIOD: Record<string, string> = {
  '2019—2020': '19–20',
}

type WorkFilter = 'all' | 'pick' | Phase

const WORK_FILTERS: Array<{ id: WorkFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'pick', label: '精选' },
  { id: 'ai', label: 'AI' },
  { id: 'solo', label: '独立' },
  { id: 'tool', label: '工具' },
  { id: 'mc', label: 'MC' },
]

function Work({ go }: { go: (s: SectionId) => void }) {
  const ordered = useMemo(() => [...WORK].reverse(), [])
  const [filter, setFilter] = useState<WorkFilter>('all')
  const [activeId, setActiveId] = useState<string>(ordered[0]?.id ?? '')

  const list = useMemo(() => {
    if (filter === 'all') return ordered
    if (filter === 'pick') return ordered.filter((w) => w.pick)
    return ordered.filter((w) => w.phase === filter)
  }, [filter, ordered])

  const activeIndex = Math.max(
    0,
    list.findIndex((w) => w.id === activeId),
  )
  const current = list[activeIndex] ?? list[0]

  const countFor = (f: WorkFilter) => {
    if (f === 'all') return ordered.length
    if (f === 'pick') return ordered.filter((w) => w.pick).length
    return ordered.filter((w) => w.phase === f).length
  }

  return (
    <>
      <Head meta="01" kicker="WORK │ 2019 — 2026" />
      <div className="work-top reveal" style={r(1)}>
        <Title zh="一路做过来" />
        <div className="work-filters" role="tablist" aria-label="类型筛选">
          {WORK_FILTERS.map((f) => {
            const on = filter === f.id
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={on}
                className={`work-filter${on ? ' is-on' : ''}${f.id === 'pick' ? ' is-pick' : ''}`}
                onClick={() => {
                  setFilter(f.id)
                  const nextList =
                    f.id === 'all'
                      ? ordered
                      : f.id === 'pick'
                        ? ordered.filter((w) => w.pick)
                        : ordered.filter((w) => w.phase === f.id)
                  if (nextList[0] && !nextList.some((w) => w.id === activeId)) {
                    setActiveId(nextList[0].id)
                  }
                }}
              >
                {f.id === 'pick' && <i className="work-filter__star" aria-hidden="true" />}
                {f.label}
                <b>{String(countFor(f.id)).padStart(2, '0')}</b>
              </button>
            )
          })}
        </div>
      </div>

      <div className="work-ledger reveal" style={r(2)} role="list" aria-label="全部作品目录">
        {list.map((w, idx) => {
          const prev = list[idx - 1]
          const showPeriod = !prev || prev.period !== w.period
          const hot = current?.id === w.id
          const Tag = w.href ? 'a' : 'button'
          return (
            <Tag
              key={w.id}
              className={`work-row${hot ? ' is-hot' : ''}${showPeriod ? ' is-group-start' : ''}`}
              onPointerEnter={() => setActiveId(w.id)}
              onFocus={() => setActiveId(w.id)}
              {...(w.href
                ? {
                    href: w.href,
                    ...(w.href.startsWith('http')
                      ? { target: '_blank', rel: 'noreferrer' }
                      : {}),
                  }
                : { type: 'button' as const, onClick: () => setActiveId(w.id) })}
            >
              <span className="work-row__year">
                {showPeriod ? SHORT_PERIOD[w.period] ?? w.period : ''}
              </span>
              <span className="work-row__dot" aria-hidden="true" />
              <span className="work-row__main">
                <strong className="work-row__title">{w.title}</strong>
                <span className="work-row__sub">{w.sub}</span>
              </span>
              <span className="work-row__right">
                {w.pick && <i className="work-row__star" title="代表作" />}
                <span className="work-row__phase">{PHASES[w.phase].en}</span>
                {w.href && <span className="work-row__arrow" aria-hidden="true">↗</span>}
              </span>
            </Tag>
          )
        })}
      </div>

      <div className="work-bar reveal" style={r(3)} aria-live="polite">
        <div className="work-bar__info">
          <span className="work-bar__tag">
            {current ? `${current.period} │ ${PHASES[current.phase].zh}` : '2019 — 2026'}
          </span>
          <span className="work-bar__desc">
            {current ? current.desc : ''}
          </span>
        </div>
        <div className="work-bar__actions">
          {current?.href && (
            <a
              className="btn btn--solid"
              href={current.href}
              {...(current.href.startsWith('http')
                ? { target: '_blank', rel: 'noreferrer' }
                : {})}
            >
              打开 <span className="btn__arrow">↗</span>
            </a>
          )}
          <button type="button" className="btn" onClick={() => go('repos')}>
            全部仓库 <span className="btn__arrow">→</span>
          </button>
        </div>
      </div>
    </>
  )
}

function Repos() {
  const [lang, setLang] = useState('全部')
  const langs = useMemo(() => {
    const map = new Map<string, number>()
    REPOS.forEach((repo) => {
      // a repo counts for every language it actually writes (>= 5 % of its bytes)
      repo.langs.forEach((l) => map.set(l.name, (map.get(l.name) ?? 0) + 1))
    })
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [])
  const list =
    lang === '全部' ? REPOS : REPOS.filter((repo) => repo.langs.some((l) => l.name === lang))

  return (
    <>
      <Head meta="02" kicker={`REPOS │ ${REPOS.length} 个公开仓库`} />
      <Title zh="仓库" latin="REPOS" />
      <div className="langmix reveal" style={r(2)}>
        <span className="pills__label">LANG</span>
        <span className="langmix__track">
          {LANG_MIX.map((l, i) => (
            <i key={l.name} style={{ width: `${l.pct}%` }} data-i={i} />
          ))}
        </span>
        <span className="langmix__legend">
          {LANG_MIX.map((l, i) => (
            <span key={l.name} className="langmix__item">
              <i data-i={i} />
              {l.name} {l.pct}%
            </span>
          ))}
        </span>
      </div>
      <div className="chips reveal" style={r(3)}>
        <button
          type="button"
          className={`chip${lang === '全部' ? ' is-on' : ''}`}
          onClick={() => setLang('全部')}
        >
          全部 <b>{REPOS.length}</b>
        </button>
        {langs.map(([name, count]) => (
          <button
            type="button"
            key={name}
            className={`chip${lang === name ? ' is-on' : ''}`}
            onClick={() => setLang(name)}
          >
            {name} <b>{count}</b>
          </button>
        ))}
      </div>
      <div className="repo-list reveal" style={r(4)}>
        {list.map((repo) => (
          <a className="repo" key={repo.name} href={repo.url} target="_blank" rel="noreferrer">
            <span className="repo__name">
              {repo.name}
              <i aria-hidden="true">↗</i>
            </span>
            <span className="repo__desc">{REPO_DESC[repo.name] ?? repo.desc}</span>
            <span className="repo__meta">
              <b>{repo.lang || '—'}</b>
              <em>{repo.pushed}</em>
            </span>
          </a>
        ))}
      </div>
      <div className="tl-caption reveal" style={r(4)}>
        <span className="tl-caption__tag">GITHUB</span>
        <span className="tl-caption__desc">按最近提交排序 │ 语言来自 GitHub 统计 │ 点击打开</span>
      </div>
    </>
  )
}

function About({ go }: { go: (s: SectionId) => void }) {
  return (
    <>
      <Head meta="03" kicker="ABOUT │ 关于" />
      <Title zh="做东西的人" latin="ABOUT" />
      <div className="section__body reveal" style={r(3)}>
        {ABOUT.map((p) => (
          <p key={p.slice(0, 8)}>{p}</p>
        ))}
      </div>
      <div className="stack-groups reveal" style={r(4)} aria-label="技术栈">
        {STACK.map((group) => (
          <div className="stack-row" key={group.label}>
            <span className="pills__label">{group.label}</span>
            <span className="pills">
              {group.items.map((item) => (
                <span className="pill" key={item}>
                  {item}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <p className="likes reveal" style={r(5)}>
        <span className="pills__label">ALSO INTO</span>
        {INTERESTS.join(' │ ')}
      </p>
      <div className="section__foot reveal" style={r(6)}>
        <button className="btn" onClick={() => go('terminal')}>
          在终端里看 <span className="btn__arrow">→</span>
        </button>
      </div>
    </>
  )
}

function Links({ go }: { go: (s: SectionId) => void }) {
  return (
    <>
      <Head meta="04" kicker="LINKS │ 联系" />
      <Title zh="从这里出去" />
      <div className="links">
        {LINKS.map((l, i) => (
          <a
            className="link-row reveal"
            key={l.num}
            href={l.href}
            style={r(2 + i)}
            {...(l.external ? { target: '_blank', rel: 'noreferrer' } : {})}
          >
            <span className="link-row__num">{l.num}</span>
            <span className="link-row__label">
              {l.label}
              <small>{l.note}</small>
            </span>
            <span className="link-row__go">
              {l.go} <span className="arrow">{l.external ? '↗' : '→'}</span>
            </span>
          </a>
        ))}
      </div>
      <div className="friends reveal" style={r(6)}>
        <span className="pills__label">FRIENDS</span>
        {FRIENDS.map((f) => (
          <a className="friend" key={f.href} href={f.href} target="_blank" rel="noreferrer">
            {f.label}
            <small>{f.note}</small>
          </a>
        ))}
      </div>
      <div className="section__foot reveal" style={r(7)}>
        <button className="btn" onClick={() => go('terminal')}>
          最后，终端 <span className="btn__arrow">→</span>
        </button>
      </div>
    </>
  )
}

function TerminalScreen() {
  return (
    <>
      <Head meta="05" kicker="TERMINAL │ WHOAMI" />
      <div className="final">
        <div className="final__main">
          <p className="final__prompt reveal" style={r(1)}>
            $ whoami
          </p>
          <p className="final__name reveal" style={r(2)}>
            baxterl
          </p>
          <p className="final__sub reveal" style={r(3)}>
            写代码、做视觉、偶尔做模组。这台机器上还剩 {REPOS.length} 个公开仓库。
          </p>
          <TerminalView />
        </div>
        <aside className="final__spec reveal" style={r(4)}>
          <div>
            <span>NODE</span>
            <b>{FINAL.node}</b>
          </div>
          <div>
            <span>BUILD</span>
            <b>{FINAL.build}</b>
          </div>
          <div>
            <span>SYS</span>
            <b>{FINAL.system}</b>
          </div>
          <div>
            <span>STATUS</span>
            <b>{FINAL.status}</b>
          </div>
          <div>
            <span>SIGNAL</span>
            <b>{FINAL.signal.join(' / ')}</b>
          </div>
        </aside>
      </div>
    </>
  )
}
