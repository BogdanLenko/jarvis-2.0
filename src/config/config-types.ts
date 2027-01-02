export type TAgentBackend = 'antigravity' | 'opencode'

export interface IAntigravityConfig {
  binary: string
  model?: string
  timeoutMs: number
  geminiDir?: string
  appDataDir?: string
  extraDirs: string[]
  sandbox: boolean
}

export interface IOpenCodeModelConfig {
  providerID: string
  id: string
}

export interface IOpenCodeConfig {
  baseUrl: string
  model?: IOpenCodeModelConfig
  agent?: string
  timeoutMs: number
  reconnectMs: number
  maxContextTokens: number
  password?: string
  configPath?: string
}

export type TVoiceMode = 'auto' | 'native' | 'transcribe'
export type TSttProtocol = 'auto' | 'openrouter-json' | 'openrouter-chat' | 'multipart'

export interface IVoiceConfig {
  mode: TVoiceMode
  sttBaseUrl: string
  sttApiKey?: string
  sttModel: string
  sttProtocol: TSttProtocol
  sttLanguage?: string
}

export interface IConfig {
  isClone: boolean
  token: string
  allowedUserId: number
  databasePath: string
  workspacesDir: string
  telegramBaseUrl: string
  inboxTopicName: string
  daemonTopicName: string
  timezone: string
  agentBackend: TAgentBackend
  antigravity: IAntigravityConfig
  opencode: IOpenCodeConfig
  voice: IVoiceConfig
}

export type TEnvironment = Readonly<Record<string, string | undefined>>
