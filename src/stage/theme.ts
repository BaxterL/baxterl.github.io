/** 两套配色，同一套几何。
 *  tenflake — 近黑 / 暖纸 + International Klein Blue
 *  stellar  — 夜紫 / 淡紫纸 + violet
 */
export type ThemeMode = 'void' | 'paper'
export type Skin = 'tenflake' | 'stellar'

export interface ThemePalette {
  mode: ThemeMode
  bg: string
  fg: string
  bgRgb: string
  fgRgb: string
  accent: string
  accentRgb: string
  accentSoft: string
  lineAlpha: number
  subtleAlpha: number
}

export const KLEIN_BLUE = '#0A2EF5'

export const TENFLAKE: Record<ThemeMode, ThemePalette> = {
  void: {
    mode: 'void',
    bg: '#060608',
    fg: '#F7F5F0',
    bgRgb: '6, 6, 8',
    fgRgb: '247, 245, 240',
    accent: KLEIN_BLUE,
    accentRgb: '10, 46, 245',
    accentSoft: 'rgba(10, 46, 245, 0.28)',
    lineAlpha: 0.24,
    subtleAlpha: 0.56,
  },
  paper: {
    mode: 'paper',
    bg: '#F2EFE9',
    fg: '#0B0B0E',
    bgRgb: '242, 239, 233',
    fgRgb: '11, 11, 14',
    accent: KLEIN_BLUE,
    accentRgb: '10, 46, 245',
    accentSoft: 'rgba(10, 46, 245, 0.22)',
    lineAlpha: 0.22,
    subtleAlpha: 0.56,
  },
}

export const STELLAR: Record<ThemeMode, ThemePalette> = {
  void: {
    mode: 'void',
    bg: '#131020',
    fg: '#F2F1F6',
    bgRgb: '19, 16, 32',
    fgRgb: '242, 241, 246',
    accent: '#B388FF',
    accentRgb: '179, 136, 255',
    accentSoft: 'rgba(179, 136, 255, 0.26)',
    lineAlpha: 0.26,
    subtleAlpha: 0.58,
  },
  paper: {
    mode: 'paper',
    bg: '#F2F1F6',
    fg: '#1A1726',
    bgRgb: '242, 241, 246',
    fgRgb: '26, 23, 38',
    accent: '#9859FF',
    accentRgb: '152, 89, 255',
    accentSoft: 'rgba(152, 89, 255, 0.22)',
    lineAlpha: 0.24,
    subtleAlpha: 0.56,
  },
}

export const SKINS: Record<Skin, Record<ThemeMode, ThemePalette>> = {
  tenflake: TENFLAKE,
  stellar: STELLAR,
}

export function rgba(rgb: string, alpha: number): string {
  return `rgba(${rgb}, ${alpha.toFixed(4)})`
}


/** 页面主题名 → 舞台明暗（klein-* 算作 tenflake 皮肤） */
export const modeOf = (theme: string): ThemeMode =>
  theme === 'dark' || theme === 'klein-dark' ? 'void' : 'paper'

export const skinOf = (theme: string): Skin =>
  theme.startsWith('klein') ? 'tenflake' : 'stellar'
