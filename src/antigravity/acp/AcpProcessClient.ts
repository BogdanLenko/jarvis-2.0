import { buildAcpChildEnv, buildAcpSpawnArgs, buildPermissionResponse } from '@/antigravity/acp/acp-events'
import type { IAcpPromptBlock, IAcpPromptResult, IAcpRawClient, IAcpSessionNewResult } from '@/antigravity/acp/acp-types'
import type { IAntigravityConfig } from '@/config/config-types'

interface IPendingRequest {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

export class AcpProcessClient implements IAcpRawClient {
  private proc: Bun.Subprocess<'pipe', 'pipe', 'pipe'> | null = null
  private initPromise: Promise<void> | null = null
  private nextId = 1
  private readonly pending = new Map<number, IPendingRequest>()
  private readonly sessionListeners = new Map<string, (update: Record<string, unknown>) => void>()

  constructor(private readonly config: IAntigravityConfig) {}

  async initialize(): Promise<void> { await this.ensureStarted() }

  async newSession(params: { cwd: string; additionalDirectories?: string[]; systemPromptAppend?: string }): Promise<IAcpSessionNewResult> {
    await this.ensureStarted()
    const payload: Record<string, unknown> = { cwd: params.cwd, mcpServers: [] }
    if (params.additionalDirectories?.length) payload.additionalDirectories = params.additionalDirectories
    if (params.systemPromptAppend) payload._meta = { antigravity: { systemPrompt: { append: params.systemPromptAppend } } }
    return (await this.sendRequest('session/new', payload)) as IAcpSessionNewResult
  }

  async resumeSession(params: { sessionId: string; cwd: string; additionalDirectories?: string[] }): Promise<void> {
    await this.ensureStarted()
    const payload: Record<string, unknown> = { sessionId: params.sessionId, cwd: params.cwd }
    if (params.additionalDirectories?.length) payload.additionalDirectories = params.additionalDirectories
    await this.sendRequest('session/resume', payload)
  }

  async closeSession(sessionId: string): Promise<void> { if (this.proc) await this.sendRequest('session/close', { sessionId }) }
  async setModel(sessionId: string, modelId: string): Promise<void> { await this.ensureStarted(); await this.sendRequest('session/set_model', { sessionId, modelId }) }

  async prompt(sessionId: string, prompt: IAcpPromptBlock[], onUpdate: (update: Record<string, unknown>) => void, signal?: AbortSignal): Promise<IAcpPromptResult> {
    await this.ensureStarted()
    this.sessionListeners.set(sessionId, onUpdate)
    const onAbort = (): void => { void this.cancel(sessionId).catch(() => undefined) }
    signal?.addEventListener('abort', onAbort, { once: true })
    try { return (await this.sendRequest('session/prompt', { sessionId, prompt })) as IAcpPromptResult }
    finally { signal?.removeEventListener('abort', onAbort); this.sessionListeners.delete(sessionId) }
  }

  async cancel(sessionId: string): Promise<void> {
    if (this.proc) this.writeJson({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } })
  }

  dispose(): void {
    const active = this.proc
    this.resetProcessState(new Error('ACP client disposed'))
    try { active?.kill() } catch { /* already exited */ }
  }

  private ensureStarted(): Promise<void> {
    if (this.initPromise) return this.initPromise
    this.initPromise = (async () => {
      const child = Bun.spawn(buildAcpSpawnArgs(this.config), { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env: buildAcpChildEnv() })
      this.proc = child
      void this.readStdout(child.stdout)
      void child.exited.then((code) => { if (this.proc === child) this.resetProcessState(new Error(`Antigravity ACP exited with code ${code}`)) })
      await this.sendRequest('initialize', { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'jarvis', version: '2.0.0' } })
    })().catch((error: unknown) => {
      this.resetProcessState(error instanceof Error ? error : new Error(String(error)))
      throw error
    })
    return this.initPromise
  }

  private resetProcessState(reason: Error): void {
    this.proc = null; this.initPromise = null
    for (const [id, entry] of this.pending) { this.pending.delete(id); entry.reject(reason) }
  }

  private writeJson(payload: Record<string, unknown>): void {
    if (!this.proc) throw new Error('Antigravity ACP process is not running')
    this.proc.stdin.write(`${JSON.stringify(payload)}\n`)
  }

  private sendRequest(method: string, params: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      try { this.writeJson({ jsonrpc: '2.0', id, method, params }) } catch (error: unknown) {
        this.pending.delete(id)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  private async readStdout(stream: ReadableStream<Uint8Array>): Promise<void> {
    const reader = stream.getReader(); const decoder = new TextDecoder(); let buffer = ''
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let newlineIndex = buffer.indexOf('\n')
        while (newlineIndex !== -1) {
          const line = buffer.slice(0, newlineIndex).trim()
          buffer = buffer.slice(newlineIndex + 1)
          newlineIndex = buffer.indexOf('\n')
          if (line) this.handleIncomingLine(line)
        }
      }
    } catch { /* stream closed on exit */ } finally { reader.releaseLock() }
  }

  private handleIncomingLine(line: string): void {
    let msg: Record<string, unknown>
    try { msg = JSON.parse(line) as Record<string, unknown> } catch { return }
    const hasId = typeof msg.id === 'number'; const hasMethod = typeof msg.method === 'string'
    if (hasId && !hasMethod) {
      const entry = this.pending.get(msg.id as number)
      if (!entry) return
      this.pending.delete(msg.id as number)
      if (msg.error) {
        const errObj = msg.error as { message?: unknown }
        entry.reject(new Error(typeof errObj?.message === 'string' ? errObj.message : 'ACP request failed'))
      } else entry.resolve(msg.result)
      return
    }
    if (!hasId && msg.method === 'session/update') {
      const params = msg.params as { sessionId?: unknown; update?: unknown } | undefined
      if (typeof params?.sessionId === 'string' && params.update && typeof params.update === 'object') {
        this.sessionListeners.get(params.sessionId)?.(params.update as Record<string, unknown>)
      }
      return
    }
    if (hasId && hasMethod) {
      const id = msg.id as number; const method = msg.method as string
      if (method === 'session/request_permission') this.writeJson({ jsonrpc: '2.0', id, result: buildPermissionResponse(msg.params) })
      else this.writeJson({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unsupported client method: ${method}` } })
    }
  }
}
