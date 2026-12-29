import type { ICompactResult, ISessionUsageSnapshot } from '@/opencode/context'

export function formatTokens(value: number): string {
  const safe = Math.max(0, Math.round(value))
  if (safe < 1_000) return String(safe)
  if (safe < 1_000_000) return `${(safe / 1_000).toFixed(1)}k`
  return `${(safe / 1_000_000).toFixed(2)}M`
}

export function formatUsd(cost: number): string {
  const safe = Number.isFinite(cost) && cost > 0 ? cost : 0
  if (safe === 0) return '$0.00'
  if (safe < 0.1) return `$${safe.toFixed(4)}`
  return `$${safe.toFixed(2)}`
}

export function formatUsageMessage(snapshot: ISessionUsageSnapshot | null, configuredMaxTokens: number): string {
  const thresholdLine = configuredMaxTokens > 0
    ? `Порог авто-сжатия: ${formatTokens(configuredMaxTokens)} токенов`
    : 'Порог авто-сжатия: выкл.'

  if (!snapshot) {
    return [
      '📊 Контекст текущей темы',
      'Активной сессии ещё нет — история пуста.',
      thresholdLine,
      '',
      'Команды: /compact — сжать историю, /new — начать заново.',
    ].join('\n')
  }

  const limitLabel = snapshot.effectiveLimit !== null
    ? `${formatTokens(snapshot.contextTokens)} / ${formatTokens(snapshot.effectiveLimit)}${snapshot.usagePercent !== null ? ` (${snapshot.usagePercent}%)` : ''}`
    : formatTokens(snapshot.contextTokens)
  const contextLine = snapshot.wasJustCompacted
    ? `Контекст сейчас: ${formatTokens(snapshot.contextTokens)} токенов (только что сжато)`
    : `Контекст сейчас: ${limitLabel}`

  const lines = [
    '📊 Контекст текущей темы',
    ...(snapshot.modelRef ? [`Модель: ${snapshot.modelRef}`] : []),
    contextLine,
    ...(snapshot.modelContextWindow ? [`Окно модели: ${formatTokens(snapshot.modelContextWindow)} токенов`] : []),
    snapshot.effectiveLimit !== null
      ? `Эффективный порог: ${formatTokens(snapshot.effectiveLimit)} токенов`
      : thresholdLine,
    '',
    `Всего за сессию: in ${formatTokens(snapshot.sessionTokens.input)} · out ${formatTokens(snapshot.sessionTokens.output)} · cache ${formatTokens(snapshot.sessionTokens.cacheRead)}`,
    `Стоимость сессии: ${formatUsd(snapshot.sessionCostUsd)}`,
    '',
    'Команды: /compact — сжать сейчас, /new — чистая сессия.',
  ]
  return lines.join('\n')
}

export function formatAutoCompactNotice(result: ICompactResult): string {
  const limit = result.effectiveLimit ?? result.beforeTokens
  return `🗜 Контекст достиг ${formatTokens(result.beforeTokens)} / ${formatTokens(limit)} токенов — история темы автоматически сжата.`
}
