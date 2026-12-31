export interface IStudioPalette {
  bg: string
  bgCenter: string
  bgEdge: string
  gridMajor: string
  gridMinor: string
  frame: string
  stringColor: string
  bob: string
  trail: string
  velocity: string
  accel: string
  brass: string
  anodizedBlue: string
  slateIndigo: string
  sage: string
  steel: string
}

const LIGHT_PALETTE: IStudioPalette = {
  bg: '#F4F4F1',
  bgCenter: '#FAFAF7',
  bgEdge: '#ECECE6',
  gridMajor: '#C2C6CE',
  gridMinor: '#D8DBE0',
  frame: '#9BA3AE',
  stringColor: '#5B6270',
  bob: '#3B6FA8',
  trail: '#4A7EB5',
  velocity: '#1F9D8B',
  accel: '#D95F43',
  brass: '#D99B38',
  anodizedBlue: '#3B6FA8',
  slateIndigo: '#5C5682',
  sage: '#3F8F6B',
  steel: '#8E97A4',
}

const DARK_PALETTE: IStudioPalette = {
  bg: '#181A1F',
  bgCenter: '#1E2026',
  bgEdge: '#181A1F',
  gridMajor: '#384050',
  gridMinor: '#2B313D',
  frame: '#7D8796',
  stringColor: '#9AA3B2',
  bob: '#5B93CF',
  trail: '#6CA4DF',
  velocity: '#38C9B4',
  accel: '#EE7458',
  brass: '#F2B44B',
  anodizedBlue: '#5B93CF',
  slateIndigo: '#877FB5',
  sage: '#55B689',
  steel: '#94A0B2',
}

export function isDarkTheme(): boolean {
  return document.documentElement.dataset.theme === 'dark'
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
