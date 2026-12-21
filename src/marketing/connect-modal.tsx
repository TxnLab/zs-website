/* "Connect your tools" modal — the one React island on the home page
 * (client:idle). Opens on the `zs:open-modal` window event dispatched by
 * marketing/client.ts for any [data-open-modal] trigger. Tabs, per-step copy
 * buttons, Escape/backdrop close, body scroll lock, focus in/out. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import { copyCodeBlockToClipboard } from './clipboard'

type TabId = 'codex' | 'opencode' | 'hermes' | 'pi'

interface Step {
  title: string
  cmd: string
  /** Backtick spans render as <kbd>. */
  desc: string
}
interface Tab {
  id: TabId
  label: string
  note: string
  guide: string
  steps: Step[]
}

const START_STEP: Step = {
  title: 'Start the proxy',
  cmd: 'zs-proxy proxy start',
  desc: 'Leave it running. Every tool talks to it at `localhost:9376`; it handles encryption and payment.',
}

const TABS: Tab[] = [
  {
    id: 'codex',
    label: 'Codex',
    note: 'Codex CLI · OpenAI’s coding agent',
    guide: 'https://docs.zerosignal.ai/using-the-proxy/guides/codex',
    steps: [
      START_STEP,
      {
        title: 'Connect Codex',
        cmd: 'zs-proxy connect codex --model qwen3-coder',
        desc: 'Merges a `zerosignal` provider into `~/.codex/config.toml` and makes it active. The original is backed up. No API key.',
      },
      {
        title: 'Start a session',
        cmd: 'codex',
        desc: 'Send a message. Codex’s picker only lists OpenAI models, so switch models with `connect codex --model`.',
      },
    ],
  },
  {
    id: 'opencode',
    label: 'opencode',
    note: 'opencode · terminal coding agent',
    guide: 'https://docs.zerosignal.ai/using-the-proxy/guides/opencode',
    steps: [
      START_STEP,
      {
        title: 'Connect opencode',
        cmd: 'zs-proxy connect opencode',
        desc: 'Adds a `zerosignal` provider to `opencode.jsonc`, seeded with the live model catalog. Your comments and settings are kept.',
      },
      {
        title: 'Pick a model',
        cmd: 'opencode',
        desc: 'Open `/models` and choose any `zerosignal/` entry. The first reply confirms the whole path works.',
      },
    ],
  },
  {
    id: 'hermes',
    label: 'Hermes',
    note: 'Hermes · Nous Research CLI/TUI agent',
    guide: 'https://docs.zerosignal.ai/using-the-proxy/guides/hermes',
    steps: [
      START_STEP,
      {
        title: 'Connect Hermes',
        cmd: 'zs-proxy connect hermes --plugin',
        desc: 'Writes Hermes’ settings, then runs Hermes’ own installer for the ZeroSignal plugin. Add `--model qwen3-coder` to pin a default model.',
      },
      {
        title: 'Start a session',
        cmd: 'hermes --tui',
        desc: 'Run `hermes model`, pick `ZeroSignal`, then a model. Send a message.',
      },
    ],
  },
  {
    id: 'pi',
    label: 'Pi',
    note: 'Pi · minimal terminal coding agent',
    guide: 'https://docs.zerosignal.ai/using-the-proxy/guides/pi',
    steps: [
      START_STEP,
      {
        title: 'Connect Pi',
        cmd: 'zs-proxy connect pi',
        desc: 'Seeds `~/.pi/agent/models.json` with a `zerosignal` provider and the live catalog. Pi’s built-in providers stay alongside it.',
      },
      {
        title: 'Pick a model',
        cmd: 'pi',
        desc: 'Choose a `zerosignal` model with `/model`. Pi remembers your pick between sessions.',
      },
    ],
  },
]

/** `desc` with backtick spans as <kbd>. */
function renderDesc(desc: string): ReactNode[] {
  return desc.split('`').map((text, j) =>
    j % 2 === 1 ? (
      <kbd
        key={j}
        className="rounded-[5px] border border-(--zs-line) bg-muted px-[5px] py-px font-mono text-[11.5px] whitespace-nowrap text-foreground"
      >
        {text}
      </kbd>
    ) : (
      text
    ),
  )
}

export function ConnectModal() {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<TabId>('codex')
  const [copiedStep, setCopiedStep] = useState(-1)
  const dialogRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const timer = useRef(0)

  const close = useCallback(() => setOpen(false), [])

  // Open on the page-level trigger event (or the pre-hydration flag).
  useEffect(() => {
    const onOpen = (e: Event) => {
      const t = (e as CustomEvent<{ trigger?: HTMLElement }>).detail?.trigger
      triggerRef.current = t ?? (document.activeElement as HTMLElement | null)
      window.__zsModalPending = false
      setOpen(true)
    }
    window.addEventListener('zs:open-modal', onOpen)
    if (window.__zsModalPending) {
      window.__zsModalPending = false
      setOpen(true)
    }
    return () => window.removeEventListener('zs:open-modal', onOpen)
  }, [])

  // While open: lock scroll, focus the dialog, Escape closes; restore on close.
  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      window.clearTimeout(timer.current)
      setCopiedStep(-1)
      triggerRef.current?.focus?.({ preventScroll: true })
    }
  }, [open, close])

  const copy = async (i: number, cmd: string) => {
    await copyCodeBlockToClipboard(cmd, 'bash')
    setCopiedStep(i)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopiedStep(-1), 1500)
  }

  if (!open) return null
  const active = TABS.find((t) => t.id === tab) ?? TABS[0]

  return (
    <div
      className="zs-modal-bd fixed inset-0 z-60 box-border grid justify-items-center bg-black/50 backdrop-blur-[2px]"
      onClick={close}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="zs-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="box-border flex h-fit w-full max-w-[560px] flex-col overflow-hidden rounded-[18px] border border-border bg-popover text-popover-foreground shadow-(--shadow-2xl) outline-none"
      >
        <div className="flex items-start justify-between px-[18px] pt-[18px] pb-3">
          <div className="flex flex-col gap-0.5">
            <span id="zs-modal-title" className="text-[16px] font-semibold">
              Connect your tools
            </span>
            <span className="text-[12.5px] text-muted-foreground">
              Three steps. Nothing leaves your machine but the encrypted prompt.
            </span>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="-mt-1 -mr-1.5 grid size-7 flex-none cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-muted-foreground transition-colors duration-200 ease-(--zs-ease) hover:bg-muted hover:text-foreground"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex flex-wrap gap-2 px-[18px] pb-3.5" role="tablist" aria-label="Tool">
          {TABS.map((t) => {
            const on = t.id === active.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                data-active={on || undefined}
                onClick={() => {
                  setTab(t.id)
                  setCopiedStep(-1)
                }}
                className="h-7 cursor-pointer rounded-full border border-(--zs-line) bg-transparent px-3.5 text-[12.5px] font-medium text-muted-foreground transition-[background-color,color,border-color] duration-200 ease-(--zs-ease) data-active:border-primary data-active:bg-primary data-active:text-primary-foreground"
              >
                {t.label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-[18px] border-t border-(--zs-line-2) px-[18px] pt-1" role="tabpanel">
          <div className="pt-3.5 text-[13px] text-muted-foreground">{active.note}</div>
          {active.steps.map((s, i) => (
            <div key={s.title} className="grid grid-cols-[24px_minmax(0,1fr)] gap-x-3">
              <span className="grid size-6 place-items-center rounded-full bg-muted font-mono text-[11.5px] text-foreground">
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-2">
                <span className="text-[14px] leading-6 font-semibold">{s.title}</span>
                <div className="flex items-center gap-2.5 rounded-xl border border-(--zs-line) bg-muted py-2.5 pr-3 pl-3.5 font-mono text-[13px]">
                  <span className="text-muted-foreground" aria-hidden="true">
                    $
                  </span>
                  <code className="min-w-0 flex-1 truncate">{s.cmd}</code>
                  <button
                    type="button"
                    onClick={() => copy(i, s.cmd)}
                    className="h-[26px] flex-none cursor-pointer rounded-[7px] border border-(--zs-line) bg-transparent px-2.5 font-sans text-[12px] font-medium text-muted-foreground transition-colors duration-200 ease-(--zs-ease) hover:text-foreground"
                  >
                    {copiedStep === i ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="m-0 text-[13px] leading-[1.6] text-muted-foreground text-pretty">{renderDesc(s.desc)}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-[18px] text-[12.5px] text-muted-foreground">
          <span>Also: Aider, Open WebUI, SillyTavern, and more.</span>
          <a href={active.guide} target="_blank" rel="noreferrer" className="zs-link">
            Full guide and troubleshooting →
          </a>
        </div>
      </div>
    </div>
  )
}
