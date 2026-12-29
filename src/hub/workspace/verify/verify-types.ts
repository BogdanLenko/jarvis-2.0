export type TCheckSeverity = 'pass' | 'warn' | 'fail'

export interface IVerifiedCheck {
  id: string
  group: 'auto' | 'domain'
  label: string
  expected: string
  actual: string
  severity: TCheckSeverity
  testCode?: string
}

export interface IVerifiedStep {
  id: number
  title: string
  description: string
  formula: string
  codeRef: string
  fnName: string
  hits?: number
  sourceCode?: string
  live?: string
}

export interface IVerificationReport {
  status: TCheckSeverity
  sha256: string
  verifiedAt: string
  integrator: string
  domain?: string
  sourcePath: string
  constants: string[]
  assumptions: string[]
  warnings: string[]
  checks: IVerifiedCheck[]
  steps: IVerifiedStep[]
  regime?: { level: 'ok' | 'warn' | 'danger'; note: string }
  error?: string
}
