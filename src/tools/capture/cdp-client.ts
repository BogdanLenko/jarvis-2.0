import { accessSync, constants } from 'node:fs'

export interface ICdpClient {
  send<T = Record<string, unknown>>(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<T>
  evalJson<T>(expression: string, timeoutMs?: number): Promise<T>
  close(): Promise<void>
}

const CHROMIUM_CANDIDATES = [
  process.env.CHROMIUM_PATH,
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
].filter((item): item is string => Boolean(item))

export function findChromiumBinary(): string {
  for (const candidate of CHROMIUM_CANDIDATES) {
    try { accessSync(candidate, constants.X_OK); return candidate } catch { /* keep searching */ }
  }
  throw new Error('Chromium binary not found. Install chromium or set CHROMIUM_PATH.')
}

async function waitForDevToolsPort(stderr: ReadableStream<Uint8Array>, timeoutMs = 15_000): Promise<number> {
  const reader = stderr.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const deadline = Date.now() + timeoutMs
  try {
    while (Date.now() < deadline) {
      const remaining = Math.max(50, deadline - Date.now())
      const readPromise = reader.read()
      const timerPromise = new Promise<{ done: true; value: undefined }>((resolve) => setTimeout(() => resolve({ done: true, value: undefined }), remaining))
      const chunk = await Promise.race([readPromise, timerPromise])
      if (chunk.done || !chunk.value) break
      buffer += decoder.decode(chunk.value, { stream: true })
      const match = buffer.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//)
      if (match?.[1]) return Number(match[1])
    }
  } finally {
    reader.releaseLock()
  }
  throw new Error(`Chromium DevTools did not start within ${timeoutMs}ms: ${buffer.slice(-300)}`)
}

async function fetchPageWsUrl(port: number): Promise<string> {
  const deadline = Date.now() + 8_000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      if (res.ok) {
        const targets = (await res.json()) as Array<{ type?: string; webSocketDebuggerUrl?: string }>
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
        if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl
      }
    } catch { /* retry */ }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('No Chromium page target available on DevTools port')
}

export async function launchHeadlessChromium(url: string, width: number, height: number): Promise<ICdpClient> {
  const binary = findChromiumBinary()
  const proc = Bun.spawn([
    binary, '--headless=new', '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
    '--disable-gpu-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl',
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio',
    '--renderer-process-limit=1', '--disable-extensions', '--disable-background-networking',
    '--js-flags=--max-old-space-size=512',
    '--remote-debugging-port=0', `--window-size=${width},${height}`, url,
  ], { stdout: 'ignore', stderr: 'pipe' })
  const killHard = (): void => { try { proc.kill('SIGKILL') } catch { /* ignore */ } }
  const onSignal = (): void => { killHard() }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)
  const cleanupSignals = (): void => {
    process.removeListener('SIGINT', onSignal)
    process.removeListener('SIGTERM', onSignal)
  }

  let port: number; let wsUrl: string
  try {
    port = await waitForDevToolsPort(proc.stderr)
    wsUrl = await fetchPageWsUrl(port)
  } catch (err) {
    cleanupSignals()
    killHard()
    await proc.exited.catch(() => 0)
    throw err
  }
  const ws = new WebSocket(wsUrl)
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP WebSocket connect timeout')), 8_000)
    ws.addEventListener('open', () => { clearTimeout(timer); resolve() }, { once: true })
    ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP WebSocket error')) }, { once: true })
  }).catch(async (err) => {
    cleanupSignals()
    killHard()
    await proc.exited.catch(() => 0)
    throw err
  })

  let nextId = 1
  const pending = new Map<number, { resolve: (val: unknown) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>()
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data)) as { id?: number; error?: { message?: string }; result?: unknown }
    if (typeof msg.id !== 'number') return
    const slot = pending.get(msg.id)
    if (!slot) return
    pending.delete(msg.id)
    clearTimeout(slot.timer)
    if (msg.error?.message) { slot.reject(new Error(msg.error.message)); return }
    slot.resolve(msg.result)
  })

  const send = async <T = Record<string, unknown>>(method: string, params?: Record<string, unknown>, timeoutMs = 20_000): Promise<T> => {
    const id = nextId++
    const value = await new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP ${method} timeout (${timeoutMs}ms)`)) }, timeoutMs)
      pending.set(id, { resolve, reject, timer })
      ws.send(JSON.stringify({ id, method, ...(params ? { params } : {}) }))
    })
    return value as T
  }

  return {
    send,
    evalJson: async <T>(expression: string, timeoutMs = 20_000): Promise<T> => {
      const res = await send<{ exceptionDetails?: { text?: string; exception?: { description?: string } }; result?: { value?: unknown } }>(
        'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeoutMs,
      )
      const ex = res?.exceptionDetails
      if (ex) throw new Error(ex.exception?.description || ex.text || 'CDP evaluation error')
      return res?.result?.value as T
    },
    close: async () => {
      cleanupSignals()
      for (const slot of pending.values()) { clearTimeout(slot.timer); slot.reject(new Error('CDP closed')) }
      pending.clear()
      try { ws.close() } catch { /* ignore */ }
      try { proc.kill('SIGTERM') } catch { /* ignore */ }
      const exited = await Promise.race([proc.exited.then(() => true).catch(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 300))])
      if (!exited) { killHard(); await proc.exited.catch(() => 0) }
    },
  }
}
