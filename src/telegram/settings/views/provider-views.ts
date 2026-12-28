import type { ICredentialSummary, IIntegrationSummary, IProviderSummary } from '@/opencode/providers'
import type { ITelegramInlineKeyboardButton } from '@/telegram/api/types'
import type { CallbackCatalog } from '@/telegram/settings/CallbackCatalog'
import type { IRenderedPanel } from '@/telegram/settings/settings-types'

const ITEMS_PER_PAGE = 8

export function renderProvidersHome(
  catalog: CallbackCatalog,
  integrations: IIntegrationSummary[],
  providers: IProviderSummary[],
  page: number,
): IRenderedPanel {
  const entries = new Map<string, { id: string; name: string; connected: boolean }>()
  for (const integration of integrations) {
    entries.set(integration.id, { id: integration.id, name: integration.name, connected: integration.connectedCount > 0 })
  }
  for (const provider of providers) {
    if (!entries.has(provider.id)) {
      entries.set(provider.id, { id: provider.id, name: provider.name || provider.id, connected: provider.activation === 'enabled' })
    }
  }
  const list = [...entries.values()]
  const totalPages = Math.max(1, Math.ceil(list.length / ITEMS_PER_PAGE))
  const safePage = Math.min(Math.max(page, 0), totalPages - 1)
  const slice = list.slice(safePage * ITEMS_PER_PAGE, (safePage + 1) * ITEMS_PER_PAGE)
  const rows: ITelegramInlineKeyboardButton[][] = slice.map((item) => [{
    text: `${item.connected ? '✅' : '⚪'} ${item.name}`,
    callback_data: catalog.register({ type: 'provider_view', providerId: item.id, name: item.name }),
  }])
  const nav: ITelegramInlineKeyboardButton[] = []
  if (safePage > 0) nav.push({ text: '◀ Назад', callback_data: catalog.register({ type: 'providers_home', page: safePage - 1 }) })
  if (safePage + 1 < totalPages) nav.push({ text: 'Вперёд ▶', callback_data: catalog.register({ type: 'providers_home', page: safePage + 1 }) })
  if (nav.length > 0) rows.push(nav)
  rows.push([{ text: '+ Кастомный провайдер', callback_data: catalog.register({ type: 'wizard_custom_provider' }) }])
  rows.push([{ text: '🤖 Модели', callback_data: catalog.register({ type: 'models_home', page: 0 }) }])

  return {
    text: '**Провайдеры OpenCode**\nПодключите встроенный провайдер по API-ключу/OAuth или добавьте свой endpoint.',
    markup: { inline_keyboard: rows },
  }
}

export function renderProviderDetail(
  catalog: CallbackCatalog,
  providerId: string,
  name: string,
  integration: IIntegrationSummary | undefined,
): IRenderedPanel {
  const rows: ITelegramInlineKeyboardButton[][] = []
  if (integration?.hasKeyMethod) {
    rows.push([{
      text: '🔑 Подключить API-ключ',
      callback_data: catalog.register({ type: 'provider_connect_key', integrationId: integration.id, name }),
    }])
  }
  if (integration) {
    for (const method of integration.oauthMethods) {
      rows.push([{
        text: `🔐 OAuth: ${method.label}`,
        callback_data: catalog.register({ type: 'provider_oauth_start', integrationId: integration.id, methodId: method.id, name }),
      }])
    }
  }
  if (integration && integration.connectedCount > 0) {
    rows.push([{
      text: `📋 Ключи (${integration.connectedCount})`,
      callback_data: catalog.register({ type: 'provider_creds', integrationId: integration.id, name }),
    }])
  }
  rows.push([{
    text: '🤖 Модели провайдера',
    callback_data: catalog.register({ type: 'models_provider', providerId, page: 0 }),
  }])
  rows.push([{
    text: '+ Добавить модель (slug)',
    callback_data: catalog.register({ type: 'wizard_custom_model', providerId }),
  }])
  rows.push([{ text: '← К провайдерам', callback_data: catalog.register({ type: 'providers_home', page: 0 }) }])

  const statusLine = integration ? `Подключений: ${integration.connectedCount}` : 'Кастомный провайдер'
  return {
    text: `**${name}** (\`${providerId}\`)\n${statusLine}`,
    markup: { inline_keyboard: rows },
  }
}

export function renderCredentialsList(
  catalog: CallbackCatalog,
  integrationId: string,
  name: string,
  credentials: ICredentialSummary[],
): IRenderedPanel {
  const rows: ITelegramInlineKeyboardButton[][] = credentials.map((cred) => [
    {
      text: `${cred.active ? '✅' : '⚪'} ${cred.label || cred.type}`,
      callback_data: catalog.register({ type: 'cred_activate', credentialId: cred.id, integrationId, name }),
    },
    {
      text: '🗑',
      callback_data: catalog.register({ type: 'cred_remove', credentialId: cred.id, integrationId, name }),
    },
  ])
  rows.push([{ text: '← Назад', callback_data: catalog.register({ type: 'provider_view', providerId: integrationId, name }) }])
  return {
    text: `**Ключи ${name}** (${credentials.length})`,
    markup: { inline_keyboard: rows },
  }
}
