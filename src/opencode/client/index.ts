export {
  createOpenCodeClient,
  isTransientTransportError,
  withTransientRetry,
  type ITransientRetryOptions,
} from '@/opencode/client/create-opencode-client'
export { validateAttachments } from '@/opencode/client/attachments'
export type {
  IOpenCodeAttachment,
  IOpenCodeBridge,
  IOpenCodeModelRef,
  IOpenCodeRawClient,
  IOpenCodeRunOptions,
  IOpenCodeRunResult,
  TOpenCodeOutcome,
} from '@/opencode/client/opencode-types'
