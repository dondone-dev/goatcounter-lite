import type { SiteConfig, WorkerEnv } from './types'

export function loadSites(env: WorkerEnv): SiteConfig[] {
  try {
    const parsed: unknown = JSON.parse(env.GC_SITES)
    if (!Array.isArray(parsed)) return []
    return parsed as SiteConfig[]
  } catch {
    return []
  }
}

export function findSite(env: WorkerEnv, key: string): SiteConfig | undefined {
  return loadSites(env).find((site) => site.key === key)
}
