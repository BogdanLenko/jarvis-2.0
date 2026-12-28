import type { IModelSummary, IProviderSummary } from '@/opencode/providers'
import type { ITelegramInlineKeyboardButton } from '@/telegram/api/types'
import type { CallbackCatalog } from '@/telegram/settings/CallbackCatalog'
import type { IRenderedPanel, TSettingsAction } from '@/telegram/settings/settings-types'

const ITEMS_PER_PAGE = 8
const LABEL_MAX_CHARS = 48

function truncateLabel(label: string): string {
  return label.length <= LABEL_MAX_CHARS ? label : `${label.slice(0, LABEL_MAX_CHARS - 1)}…`
}

function paginationRow(
  catalog: CallbackCatalog,
  page: number,
  totalPages: number,
  makeAction: (targetPage: number) => TSettingsAction,
): ITelegramInlineKeyboardButton[] {
  const row: ITelegramInlineKeyboardButton[] = []
  if (page > 0) row.push({ text: '◀ Назад', callback_data: catalog.register(makeAction(page - 1)) })
  if (page + 1 < totalPages) row.push({ text: 'Вперёд ▶', callback_data: catalog.register(makeAction(page + 1)) })
  return row
}

export function renderModelsHome(
  catalog: CallbackCatalog,
  providers: IProviderSummary[],
  defaultModel: IModelSummary | null,
  page: number,
): IRenderedPanel {
  const totalPages = Math.max(1, Math.ceil(providers.length / ITEMS_PER_PAGE))
  const safePage = Math.min(Math.max(page, 0), totalPages - 1)
  const slice = providers.slice(safePage * ITEMS_PER_PAGE, (safePage + 1) * ITEMS_PER_PAGE)
  const rows: ITelegramInlineKeyboardButton[][] = slice.map((provider) => [{
    text: `${provider.activation === 'enabled' ? '✅' : '⚪'} ${truncateLabel(provider.name || provider.id)}`,
    callback_data: catalog.register({ type: 'models_provider', providerId: provider.id, page: 0 }),
  }])
  const nav = paginationRow(catalog, safePage, totalPages, (next) => ({ type: 'models_home', page: next }))
  if (nav.length > 0) rows.push(nav)
  rows.push([{ text: '+ Добавить модель (slug)', callback_data: catalog.register({ type: 'wizard_custom_model' }) }])
  rows.push([{ text: '🔌 Провайдеры и ключи', callback_data: catalog.register({ type: 'providers_home', page: 0 }) }])

  const defaultLine = defaultModel ? `${defaultModel.providerId}/${defaultModel.modelId}` : 'не задана'
  return {
    text: `**Модели OpenCode**\nПо умолчанию: \`${defaultLine}\`\nВыберите провайдера или добавьте кастомный slug (например, OpenRouter).`,
    markup: { inline_keyboard: rows },
  }
}

export function renderModelList(
  catalog: CallbackCatalog,
  title: string,
  models: IModelSummary[],
  page: number,
  backAction: TSettingsAction,
  pageAction: (targetPage: number) => TSettingsAction,
  addCustomProviderId?: string,
): IRenderedPanel {
  const totalPages = Math.max(1, Math.ceil(models.length / ITEMS_PER_PAGE))
  const safePage = Math.min(Math.max(page, 0), totalPages - 1)
  const slice = models.slice(safePage * ITEMS_PER_PAGE, (safePage + 1) * ITEMS_PER_PAGE)
  const rows: ITelegramInlineKeyboardButton[][] = slice.map((model) => [{
    text: `${model.enabled ? '✅' : '⚪'} ${truncateLabel(model.name || model.modelId)}`,
    callback_data: catalog.register({
      type: 'model_view',
      providerId: model.providerId,
      modelId: model.modelId,
      name: model.name,
    }),
  }])
  const nav = paginationRow(catalog, safePage, totalPages, pageAction)
  if (nav.length > 0) rows.push(nav)
  if (addCustomProviderId) {
    rows.push([{
      text: `+ Добавить slug в ${addCustomProviderId}`,
      callback_data: catalog.register({ type: 'wizard_custom_model', providerId: addCustomProviderId }),
    }])
  }
  rows.push([{ text: '← Назад', callback_data: catalog.register(backAction) }])

  const emptyHint = models.length === 0 ? '\nМодели не найдены — вы можете добавить кастомный slug.' : ''
  return {
    text: `**${title}** (${models.length})${emptyHint}`,
    markup: { inline_keyboard: rows },
  }
}

export function renderModelDetail(
  catalog: CallbackCatalog,
  providerId: string,
  modelId: string,
  name: string,
  canEditCustom: boolean,
): IRenderedPanel {
  const rows: ITelegramInlineKeyboardButton[][] = [
    [{ text: '💬 Для этого топика', callback_data: catalog.register({ type: 'model_use_topic', providerId, modelId }) }],
    [{ text: '⭐ По умолчанию', callback_data: catalog.register({ type: 'model_set_default', providerId, modelId }) }],
  ]
  if (canEditCustom) {
    rows.push([{ text: '🗑 Удалить из кастомных', callback_data: catalog.register({ type: 'model_remove_custom', providerId, modelId }) }])
  }
  rows.push([{ text: '← К моделям', callback_data: catalog.register({ type: 'models_provider', providerId, page: 0 }) }])

  return {
    text: `**${name}**\nПровайдер: \`${providerId}\`\nSlug: \`${modelId}\``,
    markup: { inline_keyboard: rows },
  }
}
