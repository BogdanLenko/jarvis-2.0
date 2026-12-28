import type { OpenCodeClient, OpenCodeEvent } from '@opencode/client'
import type { IThread } from '@/threads/thread-types'

export interface IOpenCodeModelRef {
  providerID: string
  id: string
}

export interface IOpenCodeAttachment {
  uri: string
  name?: string
}

export type TOpenCodeOutcome = 'succeeded' | 'failed' | 'interrupted'

export interface IOpenCodeRunOptions {
  thread: IThread
  text: string
  attachments?: IOpenCodeAttachment[]
  signal?: AbortSignal
  onThinking?: (status: string) => void
  onText?: (markdown: string) => void
}

export interface IOpenCodeRunResult {
  sessionId: string
  status: TOpenCodeOutcome
  text: string
  errorMessage?: string
}

export interface IOpenCodeBridge {
  runPrompt(options: IOpenCodeRunOptions): Promise<IOpenCodeRunResult>
}

export interface IOpenCodeRawClient {
  session: Pick<OpenCodeClient['session'], 'create' | 'switchModel' | 'switchAgent' | 'prompt' | 'interrupt'>
  experimental: {
    session: {
      wait: OpenCodeClient['experimental']['session']['wait']
      instructions: {
        entry: Pick<OpenCodeClient['experimental']['session']['instructions']['entry'], 'put'>
      }
    }
  }
  message: Pick<OpenCodeClient['message'], 'list'>
  event: {
    subscribe: (options?: {
      types?: ReadonlyArray<Exclude<OpenCodeEvent['type'], 'server.connected'>>
      signal?: AbortSignal
    }) => AsyncIterable<OpenCodeEvent>
  }
  permission: Pick<OpenCodeClient['permission'], 'reply'>
}

export type TOpenCodeFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>
