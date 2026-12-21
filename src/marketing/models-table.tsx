/* Models table on /pricing — a React island (client:load). Server-renders the
 * design's illustrative rows (crawlable, correct before hydration), then loads
 * the live catalog on mount and every 5 minutes while the tab is visible
 * (marketing/catalog.ts). The first load fills rows in as each node answers,
 * under a loading status until every probe settles; refreshes swap in the
 * complete snapshot so a live table never shrinks mid-refresh. Filters, family select and search all narrow the
 * same list; the "Show all N models" toggle expands past the first 12. */
import { useEffect, useMemo, useState } from 'react'

import { MODEL_FILTERS, compareRows, type ModelFilter, type ModelRow } from '../data/models'
import { CATALOG_REFRESH_MS, loadCatalog, type CatalogSnapshot } from './catalog'

const COLLAPSED = 12

const ext = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
)
const chevron = (size: number, width: number) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9.5l6 6 6-6" />
  </svg>
)

const numCell = 'text-right font-mono text-[13px] tabular-nums whitespace-nowrap'

export function ModelsTable({ initialRows }: { initialRows: ModelRow[] }) {
  const [rows, setRows] = useState<ModelRow[]>(initialRows)
  const [source, setSource] = useState<'initial' | 'live' | 'fallback'>('initial')
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<ModelFilter>('All')
  const [family, setFamily] = useState('')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    let timer = 0
    let last = 0
    let haveLive = false
    const apply = (snap: CatalogSnapshot) => {
      if (cancelled) return
      setRows(snap.rows)
      setSource(snap.source)
    }
    const run = async () => {
      if (document.visibilityState !== 'visible') return
      last = Date.now()
      const snap = await loadCatalog({ onUpdate: haveLive ? undefined : apply })
      apply(snap)
      if (cancelled) return
      if (snap.source === 'live') haveLive = true
      setLoading(false)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - last >= CATALOG_REFRESH_MS) void run()
    }
    void run()
    timer = window.setInterval(() => void run(), CATALOG_REFRESH_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const families = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of rows) m.set(r.family, r.familyLabel)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [rows])

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows
      .filter((r) => (filter === 'Free' ? r.free : filter === 'Image' ? r.out === null : filter === 'Text' ? r.out !== null : true))
      .filter((r) => !family || r.family === family)
      .filter((r) => !q || r.id.toLowerCase().includes(q) || r.familyLabel.toLowerCase().includes(q))
      .sort(compareRows)
  }, [rows, filter, family, query])

  const shown = expanded ? list : list.slice(0, COLLAPSED)

  return (
    <div className="flex flex-col gap-[clamp(28px,2.8vw,40px)]">
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
        <div className="flex max-w-[640px] flex-col gap-[clamp(14px,1.4vw,20px)]">
          <span className="zs-eyebrow">Models</span>
          <h2 className="text-[clamp(30px,2.8vw,40px)] leading-[1.04] font-bold tracking-[-0.03em] text-balance">
            What’s on the network.
          </h2>
          <p className="text-[clamp(16px,1.2vw,17px)] leading-[1.55] text-muted-foreground text-pretty">
            Open-weight and frontier models, listed with their capabilities and per-token rates. A million tokens is
            roughly 750,000 words.
          </p>
        </div>
        <div className="flex items-center gap-2.5 pb-2 font-mono text-[12px] whitespace-nowrap text-muted-foreground" aria-live="polite">
          {loading ? (
            <>
              <span className="zs-mloading size-[7px] rounded-full bg-muted-foreground" aria-hidden="true" />
              Loading live rates…
            </>
          ) : source === 'live' ? (
            <>
              <span className="size-[7px] rounded-full bg-(--zs-accent) shadow-[0_0_10px_var(--zs-glow)]" aria-hidden="true" />
              Live · refreshed every few minutes
            </>
          ) : (
            'Illustrative rates · live catalog unavailable'
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3.5 border-t border-(--zs-line-2) pt-5 pb-3">
          <div className="zs-mfilters -ml-4 flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1.5" role="group" aria-label="Filter models">
              {MODEL_FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className="zs-fchip"
                  aria-pressed={filter === f}
                  onClick={() => {
                    setFilter(f)
                    setExpanded(false)
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
            <label className="zs-mfamily relative ml-2.5 inline-flex h-[38px] items-center rounded-full border border-(--input) text-[14px] text-foreground">
              <span className="sr-only">Family</span>
              <select
                value={family}
                onChange={(e) => {
                  setFamily(e.target.value)
                  setExpanded(false)
                }}
                className="h-full cursor-pointer appearance-none bg-transparent py-0 pr-8 pl-3.5 text-[14px] text-foreground outline-none"
              >
                <option value="">All families</option>
                {families.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 text-muted-foreground">{chevron(14, 1.8)}</span>
            </label>
          </div>
          <label className="zs-msearch box-border flex h-[38px] w-[240px] items-center gap-2 rounded-full border border-(--input) px-3.5 text-[14px] text-muted-foreground">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setExpanded(false)
              }}
              placeholder="Search models"
              aria-label="Search models"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground"
            />
          </label>
        </div>

        <div className="flex flex-col" aria-busy={loading}>
          <div className="zs-mrow grid items-center border-b border-(--zs-line) pt-3 pb-3.5 font-mono text-[10.5px] tracking-[0.14em] uppercase text-muted-foreground">
            <span>Model</span>
            <span className="zs-mcaps">Capabilities</span>
            <span className="zs-mctx text-right">Context</span>
            <span className="flex items-center justify-end gap-1.5 whitespace-nowrap text-foreground">
              <span className="zs-mh-long">Input /1M</span>
              <span className="zs-mh-short">In /1M</span>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 5v14M6 13l6 6 6-6" />
              </svg>
            </span>
            <span className="text-right whitespace-nowrap">
              <span className="zs-mh-long">Output /1M</span>
              <span className="zs-mh-short">Out /1M</span>
            </span>
            <span className="zs-marrow" />
          </div>

          {shown.map((m) => {
            const color = m.free ? 'text-(--zs-accent-soft)' : 'text-foreground'
            const cells = (
              <>
                <span className="flex min-w-0 items-center gap-[clamp(10px,1vw,14px)]">
                  <span className="zs-mtile grid size-8 flex-none place-items-center rounded-[9px] bg-muted">
                    {m.logo ? (
                      <img src={`/logos/${m.logo}.svg`} alt="" width="16" height="16" loading="lazy" />
                    ) : (
                      <span className="font-mono text-[11px] font-semibold uppercase text-muted-foreground" aria-hidden="true">
                        {m.short.charAt(0)}
                      </span>
                    )}
                  </span>
                  <span className="zs-mid truncate font-mono text-[14px] font-semibold">{m.id}</span>
                  <span className="zs-mshort truncate font-mono text-[12.5px] font-semibold">{m.short}</span>
                  {m.free && (
                    <span className="flex-none rounded-full bg-[color-mix(in_oklch,var(--zs-accent)_12%,transparent)] px-2 py-[3px] font-mono text-[10px] tracking-[0.06em] uppercase text-(--zs-accent-soft) shadow-[0_0_0_1px_color-mix(in_oklch,var(--zs-accent)_35%,transparent)]">
                      free
                    </span>
                  )}
                </span>
                <span className="zs-mcaps flex flex-wrap gap-1">
                  {m.caps.map((c) => (
                    <span key={c} className="inline-flex h-5 items-center rounded-full bg-muted px-2 text-[11px] whitespace-nowrap text-muted-foreground">
                      {c}
                    </span>
                  ))}
                </span>
                <span className="zs-mctx text-right font-mono text-[13px] tabular-nums text-muted-foreground">{m.ctx}</span>
                <span className={`${numCell} ${color} ${m.out === null ? 'col-span-2' : ''}`}>{m.in}</span>
                {m.out !== null && <span className={`${numCell} ${color}`}>{m.out}</span>}
                <span className="zs-marrow flex justify-end text-muted-foreground">{m.href ? ext : null}</span>
              </>
            )
            const cls =
              'zs-mrow -mx-3 grid items-center rounded-xl border-b border-(--zs-line-2) px-3 py-3.5 text-foreground transition-colors duration-200 ease-(--zs-ease) hover:bg-[rgba(255,255,255,0.03)]'
            return m.href ? (
              <a key={m.id} href={m.href} target="_blank" rel="noreferrer" title="Model card" className={cls}>
                {cells}
              </a>
            ) : (
              <div key={m.id} className={cls}>
                {cells}
              </div>
            )
          })}
          {shown.length === 0 && (
            <div className="border-b border-(--zs-line-2) py-6 font-mono text-[12px] text-muted-foreground">No models match.</div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pt-5 text-[13px]">
            <span className="font-mono text-[11px] leading-[1.5] text-muted-foreground">
              Per million tokens, protocol fee included · free models: 20 messages a day
            </span>
            {list.length > COLLAPSED && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                className="zs-link inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 font-sans text-[14px] whitespace-nowrap"
              >
                {expanded ? 'Show fewer' : `Show all ${list.length} models`}
                <span className={expanded ? 'rotate-180' : undefined}>{chevron(15, 1.7)}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
