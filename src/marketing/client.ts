/* Page-level behavior for every marketing page, as ONE vanilla module (not a
 * React island). Loaded via a <script> in Layout.astro, so it runs against the
 * static HTML with zero React hydration. Each init no-ops when its elements
 * aren't on the current page.
 *   - initSmoothScroll  → delegated same-page smooth-scroll
 *   - initHashScroll    → honor a `#section` deep link on load
 *   - initNav           → blur/border after 40px + mobile auto-hide (<768)
 *   - initMenu          → mobile menu sheet (data-menu on the .zs root)
 *   - initInstall       → macOS/Linux/Windows toggle + Copy (home)
 *   - initCatalogHighlight → the "lit" tile in the model-catalog card (home)
 *   - initModalTriggers → [data-open-modal] → `zs:open-modal` for the island
 *   - initFaqSpy        → sticky-index scroll-spy on /faq
 *   - initSky (sky.ts)  → starfield canvas, twinkle/meteor loop, parallax (home) */
import { copyCodeBlockToClipboard } from './clipboard'
import { initSky } from './sky'

declare global {
  interface Window {
    /** Set when a trigger is clicked before the modal island has hydrated. */
    __zsModalPending?: boolean
  }
}

const reduceMotion =
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const root = document.getElementById('top')
const menuOpen = () => root?.dataset.menu === '1'

/* ---------- in-page smooth-scroll (delegated) ---------- */
function smoothScrollTo(href: string, block: ScrollLogicalPosition = 'start'): boolean {
  if (!href.startsWith('#')) return false
  const target = document.querySelector(href)
  if (!target) return false
  target.scrollIntoView({ behavior: 'smooth', block })
  return true
}

function initSmoothScroll() {
  document.addEventListener('click', (e) => {
    const anchor = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[href]')
    if (!anchor) return
    const href = anchor.getAttribute('href') || ''
    // Brand / `#top` on the page they already point at: scroll to the top
    // instead of reloading. Cross-page links (`/pricing#models`) navigate.
    if ((href === '/' && window.location.pathname === '/') || href === '#top') {
      e.preventDefault()
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    if (href.startsWith('#') && smoothScrollTo(href)) e.preventDefault()
  })
}

/* ---------- honor a hash deep link on load ---------- */
function initHashScroll() {
  const hash = window.location.hash
  if (!hash || hash === '#top' || hash === '#') return
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      // A fragment that isn't an element id (`#c=1`, `#a b`) is an invalid
      // selector and throws.
      let target: Element | null = null
      try {
        target = document.querySelector(hash)
      } catch {
        return
      }
      if (target) target.scrollIntoView({ behavior: 'auto' })
    })
  })
}

/* ---------- nav: blur/border on scroll + mobile auto-hide ---------- */
function initNav() {
  const nav = document.getElementById('zs-nav')
  if (!nav) return

  let lastY = window.scrollY
  let travel = 0
  let hidden = false
  const REVEAL_AT = 64 // within this many px of the top, always show
  const THRESHOLD = 12 // px of consistent travel before hiding/revealing

  const onScroll = (y: number) => {
    nav.dataset.scrolled = y > 40 ? '1' : '0'

    const delta = y - lastY
    lastY = y
    const reversed = delta > 0 ? travel < 0 : delta < 0 && travel > 0
    if (reversed) travel = 0
    travel += delta

    if (reduceMotion || y <= REVEAL_AT || menuOpen()) hidden = false
    else if (travel > THRESHOLD) hidden = true
    else if (travel < -THRESHOLD) hidden = false
    nav.dataset.hidden = hidden ? '1' : '0'
  }

  // Single rAF-throttled scroll/resize subscription.
  let raf = 0
  const tick = () => {
    raf = 0
    onScroll(window.scrollY)
  }
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(tick)
  }
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule, { passive: true })
  onScroll(window.scrollY)
}

/* ---------- mobile menu (<1024) ---------- */
function initMenu(): { close: () => void } {
  const burger = document.getElementById('zs-burger')
  const backdrop = document.getElementById('zs-mm-backdrop')
  const panel = document.getElementById('zs-mm-panel')
  const noop = { close: () => {} }
  if (!root || !burger || !backdrop || !panel) return noop

  const set = (open: boolean) => {
    root.dataset.menu = open ? '1' : '0'
    burger.setAttribute('aria-expanded', String(open))
    // `inert` keeps the (visually hidden) sheet out of the tab order + a11y tree.
    panel.inert = !open
    backdrop.inert = !open
    document.body.style.overflow = open ? 'hidden' : ''
    if (!open) burger.focus({ preventScroll: true })
  }
  panel.inert = true
  backdrop.inert = true

  burger.addEventListener('click', () => set(!menuOpen()))
  backdrop.addEventListener('click', () => set(false))
  panel.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest('a')) set(false)
  })
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuOpen()) set(false)
  })
  window.addEventListener('resize', () => {
    if (window.innerWidth >= 1024 && menuOpen()) set(false)
  })
  return { close: () => menuOpen() && set(false) }
}

/* ---------- install block: OS toggle + copy ---------- */
const INSTALL_CMDS: Record<string, string> = {
  mac: 'brew install txnlab/tap/zs-proxy',
  linux: 'curl -fsSL https://zerosignal.ai/install.sh | sh',
  win: 'scoop install zs-proxy',
}

function initInstall() {
  const block = document.getElementById('zs-install')
  const cmdEl = document.getElementById('zs-install-cmd')
  const copyBtn = document.getElementById('zs-install-copy')
  if (!block || !cmdEl || !copyBtn) return

  const segs = Array.from(block.querySelectorAll<HTMLButtonElement>('button[data-os]'))
  let os = 'mac'
  let timer = 0

  const resetCopied = () => {
    window.clearTimeout(timer)
    copyBtn.textContent = 'Copy'
  }
  const setOs = (next: string) => {
    if (!(next in INSTALL_CMDS)) return
    os = next
    cmdEl.textContent = INSTALL_CMDS[os]
    segs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.os === os)))
    resetCopied()
  }
  segs.forEach((b) => b.addEventListener('click', () => setOs(b.dataset.os || 'mac')))

  copyBtn.addEventListener('click', async () => {
    await copyCodeBlockToClipboard(INSTALL_CMDS[os], 'bash')
    copyBtn.textContent = 'Copied'
    window.clearTimeout(timer)
    timer = window.setTimeout(() => (copyBtn.textContent = 'Copy'), 1500)
  })
}

/* ---------- model-catalog card: move the "lit" tile every 2.4s ---------- */
function initCatalogHighlight() {
  const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-logo]'))
  if (tiles.length < 2) return
  const names = tiles.map((t) => t.dataset.logo!)
  let lit = tiles.find((t) => t.classList.contains('zs-lit'))?.dataset.logo ?? names[0]
  const BEAT = 2400

  // Shuffled order that visits every logo before reshuffling, and never lands
  // on the currently-lit tile first (so the same tile is never lit twice in a row).
  let order: string[] = []
  let i = 0
  const reshuffle = () => {
    order = names.slice()
    for (let k = order.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1))
      ;[order[k], order[j]] = [order[j], order[k]]
    }
    if (order[0] === lit) order.push(order.shift()!)
    i = 0
  }
  reshuffle()

  const setLit = (name: string) => {
    lit = name
    tiles.forEach((t) => t.classList.toggle('zs-lit', t.dataset.logo === name))
  }

  let next = performance.now() + BEAT
  const tick = (now: number) => {
    requestAnimationFrame(tick)
    if (document.hidden) {
      next = now + BEAT
      return
    }
    if (now < next) return
    next += BEAT
    if (i >= order.length) reshuffle()
    setLit(order[i++])
  }
  requestAnimationFrame(tick)
}

/* ---------- connect-modal triggers → the React island ---------- */
function initModalTriggers(menu: { close: () => void }) {
  document.addEventListener('click', (e) => {
    const trigger = (e.target as Element | null)?.closest<HTMLElement>('[data-open-modal]')
    if (!trigger) return
    menu.close()
    // The island (client:idle) may not have hydrated yet on a very early click;
    // it checks this flag on mount.
    window.__zsModalPending = true
    window.dispatchEvent(new CustomEvent('zs:open-modal', { detail: { trigger } }))
  })
}

/* ---------- faq: sticky index scroll-spy ---------- */
function initFaqSpy() {
  const index = document.querySelector<HTMLElement>('.zs-findex')
  if (!index || !root) return
  const links = Array.from(index.querySelectorAll<HTMLAnchorElement>('a[href^="#faq-"]'))
  const questions = Array.from(document.querySelectorAll<HTMLElement>('[id^="faq-"]'))
  if (!links.length || !questions.length) return

  const LINE = 104 // px from the viewport top a question must pass to become active
  let active = ''
  let lock = '' // a clicked link owns the highlight until its smooth scroll settles
  let quiet = 0
  let raf = 0

  const setActive = (id: string) => {
    if (id === active) return
    active = id
    links.forEach((a) => (a.dataset.active = a.getAttribute('href') === `#${id}` ? '1' : '0'))
  }
  const spy = () => {
    raf = 0
    if (lock) return
    let cur = questions[0].id
    for (const q of questions) if (q.getBoundingClientRect().top <= LINE) cur = q.id
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2)
      cur = questions[questions.length - 1].id
    setActive(cur)
  }
  const release = () => {
    lock = ''
    root.dataset.scrolling = '0'
  }
  const onScroll = () => {
    if (lock) {
      // no scroll events for 150ms = the smooth scroll has settled
      window.clearTimeout(quiet)
      quiet = window.setTimeout(release, 150)
      return
    }
    if (!raf) raf = requestAnimationFrame(spy)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll, { passive: true })
  links.forEach((a) =>
    a.addEventListener('click', () => {
      const id = (a.getAttribute('href') || '').slice(1)
      lock = id
      root.dataset.scrolling = '1'
      setActive(id)
      window.clearTimeout(quiet)
      quiet = window.setTimeout(release, 600)
    }),
  )
  spy()
}

initSmoothScroll()
initHashScroll()
initNav()
const menu = initMenu()
initInstall()
initCatalogHighlight()
initModalTriggers(menu)
initFaqSpy()
initSky()
