import type { TThemeMode } from '@/store/workspace-types'

export interface IStudioPalette {
  bg: string; bgCenter: string; bgEdge: string; gridMajor: string; gridMinor: string
  frame: string; stringColor: string; bob: string; trail: string; velocity: string; accel: string
  brass: string; anodizedBlue: string; slateIndigo: string; sage: string; steel: string
}

const LIGHT_PALETTE: IStudioPalette = {
  bg: '#F4F4F1', bgCenter: '#FAFAF7', bgEdge: '#ECECE6', gridMajor: '#C2C6CE', gridMinor: '#D8DBE0',
  frame: '#9BA3AE', stringColor: '#5B6270', bob: '#3B6FA8', trail: '#4A7EB5', velocity: '#1F9D8B', accel: '#D95F43',
  brass: '#D99B38', anodizedBlue: '#3B6FA8', slateIndigo: '#5C5682', sage: '#3F8F6B', steel: '#8E97A4',
}

const DARK_PALETTE: IStudioPalette = {
  bg: '#181A1F', bgCenter: '#1E2026', bgEdge: '#181A1F', gridMajor: '#384050', gridMinor: '#2B313D',
  frame: '#7D8796', stringColor: '#9AA3B2', bob: '#5B93CF', trail: '#6CA4DF', velocity: '#38C9B4', accel: '#EE7458',
  brass: '#F2B44B', anodizedBlue: '#5B93CF', slateIndigo: '#877FB5', sage: '#55B689', steel: '#94A0B2',
}

const THEME_STEP1_BG: Record<TThemeMode, string> = {
  graphite: '#111111',
  slate: '#111113',
  light: '#fcfcfd',
}

export function isDarkTheme(): boolean {
  return document.documentElement.dataset.theme !== 'light'
}

export function resolveThemeStep1Bg(theme: TThemeMode): string { return THEME_STEP1_BG[theme] }
const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
function invertAcesChannel(y: number, exposure: number): number {
  const clamped = Math.max(0, Math.min(0.985, y))
  const a = 1 - 0.983729 * clamped; const b = 0.0245786 - 0.432951 * clamped; const c = -0.000090537 - 0.238081 * clamped
  return (((-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a)) * 0.6) / Math.max(0.1, exposure)
}
export function computeStageBgRgb(theme: TThemeMode, exposure: number, isToneMapped: boolean): [number, number, number] {
  const hex = THEME_STEP1_BG[theme]
  const lr = srgbToLinear(parseInt(hex.slice(1, 3), 16) / 255)
  const lg = srgbToLinear(parseInt(hex.slice(3, 5), 16) / 255)
  const lb = srgbToLinear(parseInt(hex.slice(5, 7), 16) / 255)
  return isToneMapped ? [invertAcesChannel(lr, exposure), invertAcesChannel(lg, exposure), invertAcesChannel(lb, exposure)] : [lr, lg, lb]
}

export function readStudioPalette(isDark = isDarkTheme()): IStudioPalette {
  return isDark ? DARK_PALETTE : LIGHT_PALETTE
}

export function resolveStudioColor(token?: string, isDark = isDarkTheme()): string {
  const p = readStudioPalette(isDark)
  if (!token) return p.anodizedBlue
  if (token.startsWith('#')) return token
  switch (token) {
    case 'slate':
    case 'blue':
      return p.anodizedBlue
    case 'teal':
    case 'cyan':
    case 'velocity':
      return p.velocity
    case 'coral':
    case 'orange':
    case 'red':
    case 'force':
    case 'accel':
      return p.accel
    case 'amber':
    case 'gold':
    case 'brass':
    case 'sun':
    case 'star':
      return p.brass
    case 'plum':
    case 'indigo':
    case 'violet':
      return p.slateIndigo
    case 'sage':
    case 'green':
    case 'energy':
      return p.sage
    case 'ink':
      return isDark ? '#DCE1EA' : '#262A33'
    case 'muted':
    case 'frame':
    case 'steel':
    case 'aluminum':
      return p.frame
    case 'surface':
      return isDark ? '#20252F' : '#F8F8F6'
    default:
      return p.anodizedBlue
  }
}

export interface IStudioMaterialPreset { color: string; metalness: number; roughness: number; opacity?: number }

const MATERIAL_PRESETS: Record<string, (isDark: boolean) => IStudioMaterialPreset> = {
  chrome: () => ({ color: '#CFD5DF', metalness: 0.88, roughness: 0.16 }),
  steel: () => ({ color: '#C8CFD9', metalness: 0.86, roughness: 0.18 }),
  silver: () => ({ color: '#CFD5DF', metalness: 0.88, roughness: 0.16 }),
  metal: () => ({ color: '#C2C9D4', metalness: 0.82, roughness: 0.22 }),
  brass: () => ({ color: '#D8A64E', metalness: 0.82, roughness: 0.24 }),
  gold: () => ({ color: '#E0B25A', metalness: 0.84, roughness: 0.22 }),
  copper: () => ({ color: '#C97D56', metalness: 0.80, roughness: 0.26 }),
  graphite: () => ({ color: '#4B5362', metalness: 0.62, roughness: 0.40 }),
  iron: () => ({ color: '#505866', metalness: 0.68, roughness: 0.36 }),
  'dark-metal': () => ({ color: '#464E5C', metalness: 0.65, roughness: 0.38 }),
  frame: () => ({ color: '#525B6B', metalness: 0.60, roughness: 0.38 }),
  ceramic: (d) => ({ color: d ? '#262B35' : '#E4E6EB', metalness: 0.04, roughness: 0.78 }),
  base: (d) => ({ color: d ? '#262B35' : '#DCDFE6', metalness: 0.06, roughness: 0.74 }),
  stone: (d) => ({ color: d ? '#323741' : '#C8CCD4', metalness: 0.04, roughness: 0.82 }),
  matte: (d) => ({ color: d ? '#2E3440' : '#E2E4E9', metalness: 0.02, roughness: 0.86 }),
  plastic: (d) => ({ color: d ? '#3B4352' : '#D0D5DE', metalness: 0.04, roughness: 0.46 }),
  polymer: (d) => ({ color: d ? '#3B4352' : '#D0D5DE', metalness: 0.04, roughness: 0.46 }),
  wood: () => ({ color: '#B08962', metalness: 0.04, roughness: 0.74 }),
  oak: () => ({ color: '#B8916A', metalness: 0.04, roughness: 0.72 }),
  glass: () => ({ color: '#BFD8F2', metalness: 0.08, roughness: 0.08, opacity: 0.34 }),
}

export function resolveStudioMaterial(colorToken?: string, materialToken?: string, isDark = isDarkTheme()): IStudioMaterialPreset {
  const matKey = (materialToken ?? '').toLowerCase()
  const colKey = (colorToken ?? '').toLowerCase()
  const matFactory = MATERIAL_PRESETS[matKey]
  const colFactory = MATERIAL_PRESETS[colKey]
  if (matFactory) {
    const base = matFactory(isDark)
    if (colorToken && !colFactory) return { ...base, color: resolveStudioColor(colorToken, isDark) }
    return base
  }
  if (colFactory) return colFactory(isDark)
  return { color: resolveStudioColor(colorToken, isDark), metalness: 0.22, roughness: 0.38 }
}

export function resolveVectorColor(id?: string, token?: string, isDark = isDarkTheme()): string {
  if (token && token.startsWith('#')) return token
  const p = readStudioPalette(isDark)
  const key = (id ?? '').toLowerCase()
  if (key.includes('vel') || key === 'v' || key.startsWith('v_')) return p.velocity
  if (key.includes('grav') || key.includes('force') || key.includes('acc') || key.includes('tens') || key === 'f') {
    return p.accel
  }
  return resolveStudioColor(token, isDark)
}
