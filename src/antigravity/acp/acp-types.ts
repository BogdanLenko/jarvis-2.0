export interface IAcpModelInfo {
  modelId: string
  name: string
}

export interface IAcpTurnUsage {
  inputTokens: number
  outputTokens: number
  cachedReadTokens: number
  cachedWriteTokens: number
  thoughtTokens: number
  totalTokens: number
}

export interface IAcpSessionUsage {
  used: number
  size: number
  turnUsage?: IAcpTurnUsage
  modelId?: string
}

export interface IAcpSessionNewResult {
  sessionId: string
  models?: {
    availableModels?: IAcpModelInfo[]
    currentModelId?: string
  }
  _meta?: {
    antigravity?: {
      tier?: {
        name?: string
        id?: string
      }
    }
  }
}

export type IAcpPromptBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }
  | { type: 'audio'; data: string; mimeType: string }

export interface IAcpPromptResult {
  stopReason?: string
  usage?: Partial<IAcpTurnUsage>
}

export interface IAcpUpdateNotification {
  sessionId: string
  update: Record<string, unknown>
}

export interface IAcpRawClient {
  initialize(): Promise<void>
  newSession(params: {
    cwd: string
    additionalDirectories?: string[]
    systemPromptAppend?: string
  }): Promise<IAcpSessionNewResult>
  resumeSession(params: {
    sessionId: string
    cwd: string
    additionalDirectories?: string[]
  }): Promise<void>
  closeSession(sessionId: string): Promise<void>
  setModel(sessionId: string, modelId: string): Promise<void>
  prompt(
    sessionId: string,
    prompt: IAcpPromptBlock[],
    onUpdate: (update: Record<string, unknown>) => void,
    signal?: AbortSignal,
  ): Promise<IAcpPromptResult>
  cancel(sessionId: string): Promise<void>
  dispose(): void
}
