import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { IVerificationReport } from '@/hub/workspace/verify/verify-types'

const VERIFY_TIMEOUT_MS = 5000

function resolveWorkerPath(): string {
  const candidates = [
    resolve(import.meta.dir, 'verify-worker.ts'),
    resolve(import.meta.dir, '..', 'src/hub/workspace/verify/verify-worker.ts'),
    resolve(process.cwd(), 'src/hub/workspace/verify/verify-worker.ts'),
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]!
}

const WORKER_PATH = resolveWorkerPath()

export function transpilePhysicsCode(code: string): { compiledJs: string; sha256: string } {
  const transpiler = new Bun.Transpiler({ loader: 'ts' })
  const hasher = new Bun.CryptoHasher('sha256')
  hasher.update(code)
  return {
    compiledJs: transpiler.transformSync(code),
    sha256: hasher.digest('hex'),
  }
}

export async function verifySceneBundle(absSceneDir: string): Promise<IVerificationReport> {
  const physics2dPath = join(absSceneDir, 'physics2d.ts')
  const physicsPath = existsSync(physics2dPath) ? physics2dPath : join(absSceneDir, 'physics.ts')
  const manifestPath = join(absSceneDir, 'manifest.json')
  const proc = Bun.spawn(['bun', WORKER_PATH, '--json', physicsPath, manifestPath], {
    stdout: 'pipe',
    stderr: 'pipe',
    cwd: '/tmp',
    env: {
      PATH: process.env.PATH ?? '/usr/bin:/bin',
      HOME: '/tmp',
      TMPDIR: '/tmp',
    },
  })

  let didTimeout = false
  const timer = setTimeout(() => {
    didTimeout = true
    proc.kill()
  }, VERIFY_TIMEOUT_MS)

  try {
    const [stdoutText, stderrText] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])
    if (didTimeout) {
      return {
        status: 'fail', sha256: '', verifiedAt: new Date().toISOString(),
        integrator: 'timeout', sourcePath: physicsPath, constants: [], assumptions: [],
        warnings: [`Verification timed out after ${VERIFY_TIMEOUT_MS} ms`],
        checks: [{ id: 'timeout', group: 'auto', label: 'Sandbox timeout', expected: `< ${VERIFY_TIMEOUT_MS} ms`, actual: 'timed out', severity: 'fail' }],
        steps: [], error: 'Verification timed out',
      }
    }
    const trimmed = stdoutText.trim()
    const jsonLine = trimmed.split('\n').reverse().find((line) => line.startsWith('{'))
    if (!jsonLine) {
      const msg = stderrText.trim().slice(-300) || 'Verifier returned no report'
      return {
        status: 'fail', sha256: '', verifiedAt: new Date().toISOString(),
        integrator: 'error', sourcePath: physicsPath, constants: [], assumptions: [],
        warnings: [msg],
        checks: [{ id: 'runner', group: 'auto', label: 'Verifier execution', expected: 'valid JSON report', actual: msg, severity: 'fail' }],
        steps: [], error: msg,
      }
    }
    return JSON.parse(jsonLine) as IVerificationReport
  } finally {
    clearTimeout(timer)
  }
}
