export interface SiteConfig {
  key: string
  code: string
  token: string
}

export interface WorkerEnv {
  GC_SITES: string
  CACHE_TTL_SECONDS: string
  ALLOWED_ORIGINS: string
}

export interface DateRange {
  start: string
  end: string
}

export interface SummaryResponse {
  site: string
  range: DateRange
  total: number
  totalEvents: number
}

export interface TimeseriesPoint {
  date: string
  count: number
}

export interface TimeseriesResponse {
  site: string
  range: DateRange
  series: TimeseriesPoint[]
}

export interface TopPage {
  path: string
  title: string
  count: number
}

export interface TopPagesResponse {
  site: string
  range: DateRange
  pages: TopPage[]
}

export interface PageViewsResponse {
  site: string
  range: DateRange
  pages: TopPage[]
}

export interface BreakdownEntry {
  label: string
  count: number
}

export interface BreakdownResponse {
  site: string
  range: DateRange
  kind: string
  items: BreakdownEntry[]
}
