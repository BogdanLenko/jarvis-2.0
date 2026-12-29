import type { IFavoriteModelsStore, IOpenCodeProviderService } from '@/opencode/providers'
import type { ITelegramApi, ITelegramInlineKeyboardMarkup } from '@/telegram/api/types'
import type { ICallbackQuery, IMessage } from '@/telegram/auth/update-types'
import type { IThread } from '@/threads/thread-types'

export type TSettingsApi = Pick<
  ITelegramApi,
  'sendRichMessage' | 'sendMessage' | 'editMessageText' | 'answerCallbackQuery' | 'deleteMessage'
>

export interface ISettingsHandler {
  handleCallback(query: ICallbackQuery): Promise<boolean>
  handleMessage(thread: IThread, message: IMessage): Promise<boolean>
}

export interface IRenderedPanel {
  text: string
  markup: ITelegramInlineKeyboardMarkup
}

export type TWizardState =
  | { kind: 'connect_key'; integrationId: string; integrationName: string; expiresAt: number }
  | { kind: 'oauth_code'; integrationId: string; integrationName: string; attemptId: string; expiresAt: number }
  | { kind: 'custom_model_provider'; expiresAt: number }
  | { kind: 'custom_model_slug'; providerId: string; expiresAt: number }
  | { kind: 'custom_model_name'; providerId: string; modelId: string; expiresAt: number }
  | { kind: 'custom_provider_id'; expiresAt: number }
  | { kind: 'custom_provider_url'; providerId: string; expiresAt: number }
  | { kind: 'custom_provider_key'; providerId: string; baseUrl: string; expiresAt: number }
  | { kind: 'custom_provider_model'; providerId: string; baseUrl: string; apiKey?: string; expiresAt: number }

export type TSettingsAction =
  | { type: 'favorites_home'; page: number; manage?: boolean }
  | { type: 'model_quick_use'; providerId: string; modelId: string; name: string; page: number }
  | { type: 'model_fav_toggle'; providerId: string; modelId: string; name: string; returnTo?: 'detail' | 'added' }
  | { type: 'model_fav_remove'; providerId: string; modelId: string; page: number }
  | { type: 'model_set_stt'; providerId: string; modelId: string; name: string; returnTo?: 'detail' | 'added' }
  | { type: 'models_home'; page: number }
  | { type: 'models_provider'; providerId: string; page: number }
  | { type: 'models_search'; query: string; page: number }
  | { type: 'model_view'; providerId: string; modelId: string; name: string }
  | { type: 'model_use_topic'; providerId: string; modelId: string }
  | { type: 'model_set_default'; providerId: string; modelId: string }
  | { type: 'model_remove_custom'; providerId: string; modelId: string }
  | { type: 'providers_home'; page: number }
  | { type: 'provider_view'; providerId: string; name: string }
  | { type: 'provider_connect_key'; integrationId: string; name: string }
  | { type: 'provider_oauth_start'; integrationId: string; methodId: string; name: string }
  | { type: 'provider_oauth_check'; integrationId: string; attemptId: string; name: string }
  | { type: 'provider_creds'; integrationId: string; name: string }
  | { type: 'cred_activate'; credentialId: string; integrationId: string; name: string }
  | { type: 'cred_remove'; credentialId: string; integrationId: string; name: string }
  | { type: 'wizard_custom_model'; providerId?: string }
  | { type: 'wizard_custom_provider' }
  | { type: 'wizard_cancel' }

export interface ISettingsControllerDeps {
  api: TSettingsApi
  chatId: number
  service: IOpenCodeProviderService
  favorites?: IFavoriteModelsStore
  defaultSttModel?: string
  resolveThread: (threadId: number | null) => Promise<IThread>
  wizardTtlMs?: number
  now?: () => number
}
