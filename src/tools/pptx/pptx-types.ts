export type TPptxLayout = 'cover' | 'assertion-visual' | 'full-visual' | 'two-column' | 'table' | 'statement'

export interface IPptxSourceRef {
  label: string
  url?: string
  date?: string
}

export interface IPptxTableSpec {
  headers: string[]
  rows: string[][]
}

export interface IPptxColumnSpec {
  heading?: string
  text?: string
  points?: string[]
}

export interface IPptxSlideSpec {
  layout: TPptxLayout
  assertion: string
  subtitle?: string
  body?: string
  points?: string[]
  imagePath?: string
  imageCaption?: string
  formula?: string
  left?: IPptxColumnSpec
  right?: IPptxColumnSpec
  table?: IPptxTableSpec
  sources?: IPptxSourceRef[]
  notes?: string
}

export interface IPptxDeckSpec {
  title: string
  subtitle?: string
  author?: string
  date?: string
  theme?: 'light' | 'dark'
  slides: IPptxSlideSpec[]
}
