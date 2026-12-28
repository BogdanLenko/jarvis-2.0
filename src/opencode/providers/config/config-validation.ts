const PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/
const MODEL_ID_PATTERN = /^[a-zA-Z0-9~][a-zA-Z0-9._:/~@-]{0,127}$/
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export type TJsonObject = Record<string, unknown>

export function isPlainObject(value: unknown): value is TJsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateProviderId(rawId: string): string {
  const id = rawId.trim()
  if (!PROVIDER_ID_PATTERN.test(id) || FORBIDDEN_KEYS.has(id)) {
    throw new Error('Invalid provider ID (use lowercase letters, digits, ., _, -)')
  }
  return id
}

export function validateModelId(rawId: string): string {
  const id = rawId.trim()
  if (!MODEL_ID_PATTERN.test(id) || FORBIDDEN_KEYS.has(id)) {
    throw new Error('Invalid model slug')
  }
  return id
}

export function validateProviderBaseUrl(rawUrl: string): string {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new Error('Invalid provider base URL')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Provider base URL must use http or https')
  }
  return parsed.toString().replace(/\/+$/, '')
}
