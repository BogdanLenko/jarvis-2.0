import type { IOpenCodeRawClient, TOpenCodeOutcome } from '@/opencode/client/opencode-types'

export interface IExtractedReply {
  status: TOpenCodeOutcome
  text: string
  errorMessage?: string
}

type TMessageItem = Awaited<ReturnType<IOpenCodeRawClient['message']['list']>>['data'][number]

const MESSAGE_PAGE_LIMIT = 200
const MAX_MESSAGE_PAGES = 50

async function collectMessagesAfterReceipt(
  client: IOpenCodeRawClient,
  sessionId: string,
  receiptId: string,
): Promise<{ found: boolean; messages: TMessageItem[] }> {
  const newerDesc: TMessageItem[] = []
  let cursor: string | undefined

  for (let pageIndex = 0; pageIndex < MAX_MESSAGE_PAGES; pageIndex += 1) {
    const page = await client.message.list({
      sessionID: sessionId,
      order: 'desc',
      limit: MESSAGE_PAGE_LIMIT,
      ...(cursor ? { cursor } : {}),
    })
    const receiptIndex = page.data.findIndex((item) => item.id === receiptId)
    if (receiptIndex !== -1) {
      newerDesc.push(...page.data.slice(0, receiptIndex))
      return { found: true, messages: newerDesc.reverse() }
    }
    newerDesc.push(...page.data)
    if (!page.cursor.next) break
    cursor = page.cursor.next
  }

  return { found: false, messages: [] }
}

export async function extractReplyAfterReceipt(
  client: IOpenCodeRawClient,
  sessionId: string,
  receiptId: string,
  fallbackOutcome?: TOpenCodeOutcome,
  fallbackError?: string,
): Promise<IExtractedReply> {
  const { found, messages } = await collectMessagesAfterReceipt(client, sessionId, receiptId)
  if (!found) {
    return {
      status: fallbackOutcome ?? 'failed',
      text: '',
      errorMessage: fallbackError ?? 'OpenCode prompt receipt was not found in session history',
    }
  }

  const textBlocks: string[] = []
  let status: TOpenCodeOutcome = fallbackOutcome ?? 'succeeded'
  let errorMessage = fallbackError

  for (const message of messages) {
    if (message.type === 'assistant') {
      for (const block of message.content) {
        if (block.type === 'text' && block.text.length > 0) textBlocks.push(block.text)
      }
      if (message.error) errorMessage = message.error.message
    } else if (message.type === 'idle') {
      status = message.outcome
      if (message.error) errorMessage = message.error.message
    }
  }

  const text = textBlocks.join('\n\n').trim()
  if (status === 'failed' && !errorMessage) {
    errorMessage = 'OpenCode execution failed'
  }
  return {
    status,
    text,
    ...(errorMessage ? { errorMessage } : {}),
  }
}
