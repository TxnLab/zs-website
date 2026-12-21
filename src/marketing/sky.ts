/* Hero sky: a static starfield canvas + a second canvas running the slow
 * "scintillate" twinkle and the occasional shooting star. Ported as-is from the
 * design prototype's drawStars() / startTwinkle(), with the tuning knobs baked
 * in to the production values from the design. Vanilla, no React.
 *
 * Parallax is a CSS scroll-driven animation (global.css `.zs-sky`); this module
 * only supplies the JS fallback where `animation-timeline` is unsupported. */

type Star = [x: number, y: number, lum: number, radius: number, r: number, g: number, b: number]

const FIELD_W = 3840
const FIELD_H = 1100
const STARS_URL = '/stars-wide.json'

const FADE_IN_S = 3.5
const FADE_EASE = 'cubic-bezier(0.22,0.61,0.36,1)'
/** Static stars are drawn at 65% so twinkles can crest above them. */
const SCINTILLATE_DIM = 0.65

const TWINKLE_POOL = 700 // brightest N (rows are sorted brightest-first)
const TWINKLE_COUNT = 20 // concurrent
const TWINKLE_DUR_MS = 2200
const TWINKLE_STRENGTH = 2
const FRAME_MS = 33 // ≤30fps

const METEOR_FIRST_MS: [number, number] = [5000, 8000]
const METEOR_GAP_MS: [number, number] = [10000, 20000]
const METEOR_LEN = 240
const METEOR_SPEED_MS = 700

const PARALLAX = 0.35 // = 1 − 0.65 (the sky moves 840px over the first 2400px)

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo)

interface Twinkle {
  s: Star
  t: number
  d: number
  k: number
}
interface Meteor {
  x: number
  y: number
  dx: number
  dy: number
  t: number
  d: number
  len: number
  w: number
}

export function initSky() {
  const wrap = document.getElementById('zs-sky')
  const staticCv = document.getElementById('zs-stars') as HTMLCanvasElement | null
  const twinkleCv = document.getElementById('zs-twinkle') as HTMLCanvasElement | null
  const hero = document.getElementById('zs-hero')
  if (!wrap || !staticCv || !twinkleCv) return

  const mq = (q: string) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches
  const reduced = mq('(prefers-reduced-motion: reduce)')
  const coarse = mq('(pointer: coarse)')
  const dpr = () => (window.innerWidth < 768 ? 1 : Math.min(window.devicePixelRatio || 1, 2))

  /* ---- parallax: JS fallback only where scroll-driven animations aren't supported ---- */
  const hasScrollTimeline =
    typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timeline: scroll()')
  if (!hasScrollTimeline && !reduced && !coarse) {
    let raf = 0
    const apply = () => {
      raf = 0
      const y = Math.round(Math.max(0, Math.min(window.scrollY, 2400)) * PARALLAX)
      wrap.style.transform = `translate3d(-50%, ${y}px, 0)`
    }
    window.addEventListener(
      'scroll',
      () => {
        if (!raf) raf = requestAnimationFrame(apply)
      },
      { passive: true },
    )
    apply()
  }

  /* ---- pause the loop while the hero is off-screen ---- */
  let heroVisible = true
  if (hero && 'IntersectionObserver' in window) {
    new IntersectionObserver((entries) => (heroVisible = entries[0].isIntersecting), { threshold: 0 }).observe(hero)
  }

  let stars: Star[] | null = null

  fetch(STARS_URL)
    .then((r) => r.json())
    .then((data: Star[]) => {
      stars = data
      drawStatic()
      if (!reduced) startTwinkle()
    })
    .catch(() => {
      /* no sky — the page is fine without it */
    })

  /* ---- static field ---- */
  function drawStatic() {
    if (!stars || !staticCv) return
    const d = dpr()
    staticCv.width = FIELD_W * d
    staticCv.height = FIELD_H * d
    const ctx = staticCv.getContext('2d')
    if (!ctx) return
    ctx.scale(d, d)
    for (const [x, y, l, r0, cr, cg, cb] of stars) {
      const a = Math.min(1, l / 255) * SCINTILLATE_DIM
      const R = Math.max(0.6, r0 * 0.9)
      const g = ctx.createRadialGradient(x, y, 0, x, y, R * 2.2)
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${a})`)
      g.addColorStop(0.45, `rgba(${cr},${cg},${cb},${a * 0.35})`)
      g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, R * 2.2, 0, Math.PI * 2)
      ctx.fill()
    }
    staticCv.dataset.drawn = '1'
    const transition = `opacity ${FADE_IN_S}s ${FADE_EASE}`
    staticCv.style.transition = transition
    twinkleCv!.style.transition = transition
    requestAnimationFrame(() => {
      staticCv.style.opacity = '1'
      twinkleCv!.style.opacity = '1'
    })
  }

  /* ---- twinkle ("scintillate") + shooting star loop ---- */
  function startTwinkle() {
    const cv = twinkleCv!
    const scv = staticCv!
    const ctx = cv.getContext('2d')
    if (!ctx) return

    let list: Twinkle[] = []
    let spawn = 0
    let meteor: Meteor | null = null
    let meteorNext = performance.now() + rand(METEOR_FIRST_MS[0], METEOR_FIRST_MS[1])
    let lastTs = 0
    let dirty = false

    const tick = (now: number) => {
      requestAnimationFrame(tick)
      if (now - lastTs < FRAME_MS) return
      const dt = now - lastTs
      lastTs = now

      const live = !document.hidden && heroVisible
      if (!live || !stars) {
        // Idle: show the static field again, clear the overlay, drop in-flight state.
        if (dirty) {
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.clearRect(0, 0, cv.width, cv.height)
          dirty = false
        }
        scv.style.visibility = ''
        list = []
        meteor = null
        meteorNext = Math.max(meteorNext, now + 1000)
        return
      }

      if (now >= meteorNext) {
        meteorNext = now + rand(METEOR_GAP_MS[0], METEOR_GAP_MS[1])
        const ang = ((200 + Math.random() * 40) * Math.PI) / 180 // shallow, downward
        const dir = Math.random() < 0.5 ? 1 : -1
        meteor = {
          x: FIELD_W * rand(0.1, 0.9),
          y: 40 + Math.random() * FIELD_H * 0.35,
          dx: Math.cos(ang) * dir,
          dy: -Math.sin(ang),
          t: 0,
          d: METEOR_SPEED_MS,
          len: METEOR_LEN * rand(0.7, 1.3),
          w: rand(0.9, 1.5),
        }
      }

      const d = dpr()
      if (cv.width !== FIELD_W * d || cv.height !== FIELD_H * d) {
        cv.width = FIELD_W * d
        cv.height = FIELD_H * d
      }

      spawn -= dt
      const pool = Math.min(stars.length, TWINKLE_POOL)
      while (list.length < TWINKLE_COUNT && spawn <= 0) {
        const s = stars[Math.floor(Math.random() * pool)]
        if (list.some((o) => o.s === s)) break
        list.push({ s, t: 0, d: TWINKLE_DUR_MS * rand(0.6, 1.4), k: rand(0.5, 1.5) })
        spawn = (TWINKLE_DUR_MS / TWINKLE_COUNT) * Math.random()
      }

      // Dips must erase the STATIC stars, so mirror the static canvas into this
      // layer each frame and hide the original while we do.
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, cv.width, cv.height)
      ctx.drawImage(scv, 0, 0, cv.width, cv.height)
      scv.style.visibility = 'hidden'
      ctx.setTransform(d, 0, 0, d, 0, 0)

      list = list.filter((o) => (o.t += dt) < o.d)

      if (meteor) {
        const m = meteor
        const p = Math.min(1, m.t / m.d)
        const travel = m.len * 2.4
        const hx = m.x + m.dx * travel * p
        const hy = m.y + m.dy * travel * p
        const fade = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85 // quick in, long out
        const L = m.len * Math.min(1, p * 2.5) * (0.6 + 0.4 * fade)
        const tx = hx - m.dx * L
        const ty = hy - m.dy * L
        const g = ctx.createLinearGradient(tx, ty, hx, hy)
        g.addColorStop(0, 'rgba(255,250,240,0)')
        g.addColorStop(0.7, `rgba(255,250,240,${0.35 * fade})`)
        g.addColorStop(1, `rgba(255,255,255,${0.95 * fade})`)
        ctx.strokeStyle = g
        ctx.lineWidth = m.w
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(tx, ty)
        ctx.lineTo(hx, hy)
        ctx.stroke()
        const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, 3.5)
        hg.addColorStop(0, `rgba(255,255,255,${0.9 * fade})`)
        hg.addColorStop(0.5, `rgba(220,240,230,${0.3 * fade})`)
        hg.addColorStop(1, 'rgba(220,240,230,0)')
        ctx.fillStyle = hg
        ctx.beginPath()
        ctx.arc(hx, hy, 3.5, 0, Math.PI * 2)
        ctx.fill()
        if ((m.t += dt) >= m.d) meteor = null
      }

      for (const o of list) {
        const p = o.t / o.d
        const env = Math.sin(p * Math.PI)
        const [x, y, l, r0, cr, cg, cb] = o.s
        // One smooth swell per burst: first half dips (erase), second half crests (add).
        const v = Math.sin(p * 6.283 + Math.PI) * env * TWINKLE_STRENGTH * o.k
        const base = Math.min(1, l / 255)
        const core = Math.max(0.7, r0 * 0.9)
        if (v < 0) {
          const a = Math.min(0.9, -v * 0.8)
          ctx.globalCompositeOperation = 'destination-out'
          ctx.fillStyle = `rgba(0,0,0,${a})`
          ctx.beginPath()
          ctx.arc(x, y, core * 2.2, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalCompositeOperation = 'source-over'
        } else {
          const a = Math.min(1, (0.35 + 0.65 * base) * v)
          const Rh = core * 1.5
          const g = ctx.createRadialGradient(x, y, 0, x, y, Rh)
          g.addColorStop(0, `rgba(${Math.min(255, cr + 40)},${Math.min(255, cg + 40)},255,${a * 0.6})`)
          g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(x, y, Rh, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = `rgba(255,255,255,${a})`
          ctx.beginPath()
          ctx.arc(x, y, Math.min(1, core * 0.6), 0, Math.PI * 2)
          ctx.fill()
        }
      }
      dirty = true
    }
    requestAnimationFrame(tick)
  }
}
