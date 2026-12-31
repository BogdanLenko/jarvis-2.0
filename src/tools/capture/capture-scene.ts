import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, normalize, resolve, sep } from 'node:path'
import { guessMimeType } from '@/hub/workspace'
import { transpilePhysicsCode } from '@/hub/workspace/verify'
import { launchHeadlessChromium } from '@/tools/capture/cdp-client'

export interface ICaptureSceneOptions {
  sceneDir: string; mode?: 'png' | 'mp4'; outPath?: string; mirrorPath?: string
  atSec?: number; durationSec?: number; fps?: number; width?: number; height?: number
  theme?: 'light' | 'dark'; cameraPos?: [number, number, number]; cameraTarget?: [number, number, number]
  params?: Record<string, number>
}

export interface ICaptureSceneResult {
  ok: true; mode: 'png' | 'mp4'; path: string; mirrorPath?: string
  width: number; height: number; frames: number; fps: number; atSec: number
}

const DEFAULT_WIDTH = 1280; const DEFAULT_HEIGHT = 720

function resolveWebDistDir(): string {
  const candidates = [process.env.HUB_WEB_DIST_DIR, resolve(import.meta.dir, '../../../web/dist'), join(process.cwd(), 'web/dist'), '/app/web/dist']
  for (const dir of candidates) if (dir && existsSync(join(dir, 'index.html'))) return resolve(dir)
  throw new Error('web/dist not found. Run: bun run web:build')
}

function decodePngDataUrl(dataUrl: string): Uint8Array {
  const prefix = 'data:image/png;base64,'
  if (!dataUrl.startsWith(prefix)) throw new Error('Expected PNG data URL from capture driver')
  return new Uint8Array(Buffer.from(dataUrl.slice(prefix.length), 'base64'))
}
function resolveFfmpeg(): string { return existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg' }
async function serveBundle(webDist: string, bundleJson: string) {
  return Bun.serve({
    hostname: '127.0.0.1', port: 0,
    fetch: async (req) => {
      const { pathname } = new URL(req.url)
      if (pathname === '/api/capture-bundle') return new Response(bundleJson, { headers: { 'content-type': 'application/json; charset=utf-8' } })
      const safeRel = normalize(pathname === '/' ? 'index.html' : pathname).replace(/^[/\\]+/, '')
      const target = resolve(webDist, safeRel)
      if (target !== webDist && !target.startsWith(`${webDist}${sep}`)) return new Response('Forbidden', { status: 403 })
      try { if ((await stat(target)).isFile()) return new Response(await readFile(target), { headers: { 'content-type': guessMimeType(target) } }) } catch { /* fallback */ }
      return new Response(await readFile(join(webDist, 'index.html')), { headers: { 'content-type': 'text/html; charset=utf-8' } })
    },
  })
}

export async function captureScene(options: ICaptureSceneOptions): Promise<ICaptureSceneResult> {
  const mode = options.mode ?? 'png'
  const width = Math.max(320, Math.min(2560, Math.round(options.width ?? DEFAULT_WIDTH)))
  const height = Math.max(240, Math.min(1440, Math.round(options.height ?? DEFAULT_HEIGHT)))
  const fps = Math.max(5, Math.min(60, Math.round(options.fps ?? 30)))
  const durationSec = Math.max(0.2, Math.min(30, options.durationSec ?? 5))
  const atSec = Math.max(0, Math.min(120, options.atSec ?? 0))
  const sceneDir = resolve(options.sceneDir)
  const manifest = JSON.parse(await readFile(join(sceneDir, 'manifest.json'), 'utf8')) as Record<string, unknown>
  const physicsCode = await readFile(join(sceneDir, 'physics2d.ts'), 'utf8').catch(() => readFile(join(sceneDir, 'physics.ts'), 'utf8').catch(() => ''))
  const state = await readFile(join(sceneDir, 'state.json'), 'utf8').then((raw) => JSON.parse(raw) as Record<string, unknown>).catch(() => ({}))
  const compiledJs = physicsCode ? transpilePhysicsCode(physicsCode).compiledJs : undefined
  const bundleJson = JSON.stringify({
    manifest, compiledJs, state, params: options.params, theme: options.theme ?? 'light', width, height, atSec,
    ...(options.cameraPos || options.cameraTarget ? { camera: { ...(options.cameraPos ? { position: options.cameraPos } : {}), ...(options.cameraTarget ? { target: options.cameraTarget } : {}) } } : {}),
  })
  const slug = String(manifest.id ?? 'scene').replace(/[^a-z0-9_-]+/gi, '-')
  const outPath = resolve(options.outPath ?? join(dirname(sceneDir), 'output', `${slug}-${Date.now()}.${mode}`))
  await mkdir(dirname(outPath), { recursive: true, mode: 0o700 })

  const server = await serveBundle(resolveWebDistDir(), bundleJson)
  let cdp: Awaited<ReturnType<typeof launchHeadlessChromium>> | null = null
  try {
    cdp = await launchHeadlessChromium(`http://127.0.0.1:${server.port}/?capture=1`, width, height)
    const deadline = Date.now() + 30_000; let isReady = false
    while (Date.now() < deadline) {
      const st = await cdp.evalJson<{ status?: string; error?: string }>('({ status: window.__jarvisCaptureState?.status, error: window.__jarvisCaptureState?.error })')
      if (st?.status === 'ready') { isReady = true; break }
      if (st?.status === 'error') throw new Error(`Scene capture boot failed: ${st.error ?? 'unknown error'}`)
      await new Promise((r) => setTimeout(r, 120))
    }
    if (!isReady) throw new Error('Scene capture boot timed out after 30s')
    let frames = 1
    if (mode === 'png') {
      const url = await cdp.evalJson<string>('window.__jarvisCaptureState.driver.advance(0)', 45_000)
      await writeFile(outPath, decodePngDataUrl(url))
    } else {
      frames = Math.max(1, Math.round(durationSec * fps))
      const proc = Bun.spawn([
        resolveFfmpeg(), '-y', '-f', 'image2pipe', '-vcodec', 'png', '-framerate', String(fps), '-i', '-',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', outPath,
      ], { stdin: 'pipe', stdout: 'ignore', stderr: 'pipe' })
      const stderrPromise = new Response(proc.stderr).text()
      const dt = 1 / fps
      for (let i = 0; i < frames; i++) {
        const url = await cdp.evalJson<string>(`window.__jarvisCaptureState.driver.advance(${i === 0 ? 0 : dt})`, 45_000)
        proc.stdin.write(decodePngDataUrl(url))
      }
      await proc.stdin.flush()
      proc.stdin.end()
      const [exitCode, stderrText] = await Promise.all([proc.exited, stderrPromise])
      if (exitCode !== 0) throw new Error(`ffmpeg failed (${exitCode}): ${stderrText.slice(-260)}`)
    }
    let mirrorPath: string | undefined
    if (options.mirrorPath) {
      mirrorPath = resolve(options.mirrorPath)
      await mkdir(dirname(mirrorPath), { recursive: true, mode: 0o700 })
      await copyFile(outPath, mirrorPath)
    }
    return { ok: true, mode, path: outPath, ...(mirrorPath ? { mirrorPath } : {}), width, height, frames, fps, atSec }
  } finally {
    await cdp?.close()
    server.stop(true)
  }
}

function parseVec3(raw: string): [number, number, number] {
  const parts = raw.split(',').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) throw new Error(`Invalid vector3: ${raw}`)
  return [parts[0]!, parts[1]!, parts[2]!]
}

function parseCliArgs(argv: string[]): ICaptureSceneOptions {
  const sceneDir = argv[0]
  if (!sceneDir) throw new Error('Usage: capture-scene <absSceneDir> [--mode png|mp4] [--out p] [--mirror p] [--at s] [--duration s] [--fps n] [--width px] [--height px] [--theme light|dark] [--cam x,y,z] [--target x,y,z] [--param k=v]')
  const opts: ICaptureSceneOptions = { sceneDir, params: {} }
  for (let i = 1; i < argv.length; i++) {
    const flag = argv[i]; const val = argv[++i]; if (!val) throw new Error(`Missing value for ${flag}`)
    if (flag === '--mode') opts.mode = val === 'mp4' ? 'mp4' : 'png'
    else if (flag === '--out') opts.outPath = val
    else if (flag === '--mirror') opts.mirrorPath = val
    else if (flag === '--at') opts.atSec = Number(val)
    else if (flag === '--duration') opts.durationSec = Number(val)
    else if (flag === '--fps') opts.fps = Number(val)
    else if (flag === '--width') opts.width = Number(val)
    else if (flag === '--height') opts.height = Number(val)
    else if (flag === '--theme') opts.theme = val === 'dark' ? 'dark' : 'light'
    else if (flag === '--cam') opts.cameraPos = parseVec3(val)
    else if (flag === '--target') opts.cameraTarget = parseVec3(val)
    else if (flag === '--param') {
      const eq = val.indexOf('='); const k = eq > 0 ? val.slice(0, eq).trim() : ''; const v = eq > 0 ? Number(val.slice(eq + 1)) : Number.NaN
      if (!k || !Number.isFinite(v)) throw new Error(`Invalid --param: ${val}`); opts.params![k] = v
    }
  }
  return opts
}

if (import.meta.main) {
  captureScene(parseCliArgs(process.argv.slice(2)))
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((err: unknown) => { console.error(err instanceof Error ? err.message : String(err)); process.exitCode = 1 })
}
