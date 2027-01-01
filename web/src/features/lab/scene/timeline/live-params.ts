import type { ISceneManifest } from '@/store'

export type TParamAction = 'none' | 'adapt' | 'reset'

export interface IResolveResetOptions {
  hasParamAdapter?: boolean
  structuralParams?: string[]
}

const PARAM_EPSILON = 1e-6

export function paramsEqual(
  prev: Record<string, number>,
  next: Record<string, number>,
): boolean {
  const prevKeys = Object.keys(prev)
  const nextKeys = Object.keys(next)
  if (prevKeys.length !== nextKeys.length) return false
  for (const key of nextKeys) {
    if (!(key in prev)) return false
    if (Math.abs((prev[key] ?? 0) - (next[key] ?? 0)) > PARAM_EPSILON) return false
  }
  return true
}

export function resolveResetParamIds(
  manifest: ISceneManifest,
  options: IResolveResetOptions,
): string[] {
  if (options.hasParamAdapter) return []
  const hasFlag = manifest.params.some((item) => typeof item.resetsTrajectory === 'boolean')
  if (hasFlag) {
    return manifest.params.filter((item) => item.resetsTrajectory).map((item) => item.id)
  }
  return options.structuralParams ?? []
}

export function classifyParamChange(
  prev: Record<string, number>,
  next: Record<string, number>,
  manifest: ISceneManifest,
  options: IResolveResetOptions,
): TParamAction {
  if (paramsEqual(prev, next)) return 'none'
  const resetIds = resolveResetParamIds(manifest, options)
  for (const id of resetIds) {
    if (Math.abs((prev[id] ?? 0) - (next[id] ?? 0)) > PARAM_EPSILON) return 'reset'
  }
  return options.hasParamAdapter ? 'adapt' : 'none'
}
