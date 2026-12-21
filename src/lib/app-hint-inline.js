/* Returning-user hint reader: the marketing side of the `zs:app` contract
 * with the app (zs-client).
 *
 * The app (proxied on this origin) writes localStorage "zs:app" =
 * {"v":1,"state":"session"|"signed-out"}; absent means a new visitor. This
 * script runs inline in every page's <head>, before any other script, and:
 *   1. sets <html data-zs-app="new|signed-out|session">, which global.css
 *      uses to show the matching CTA variant before first paint;
 *   2. on every page, captures the arrival tag on links ZeroSignal posts
 *      (`#src=x`, `?src=x` as a fallback): a recognised value is stashed in
 *      sessionStorage "hayai:arrival-src", where the app's /login reads it to
 *      warn in-app-browser visitors before they try a passkey, and any `src`
 *      is stripped from the URL so "Open in browser", Copy link and share
 *      never carry it. This is the marketing half of zs-client's
 *      src/lib/arrival-source.ts: the key (still the old `hayai:` prefix),
 *      the allowlist and the strip rules must match it;
 *   3. on "/" only, sends a "session" visitor to /chat on an ENTRY navigation
 *      (typed address, bookmark, external link). In-site clicks (same-origin
 *      referrer), Back/Forward, reload and ?home stay on the home page.
 *
 * Rules: ES5 syntax only, everything inside try/catch, and any error leaves
 * the page as a new visitor with no bounce. Never open the app's IndexedDB
 * databases (that creates empty ones), never connect to its SharedWorker, and
 * never send the hint anywhere (no analytics dimension, no query param).
 *
 * This header comment is stripped (app-hint.ts); everything after it ships
 * byte for byte, so any edit below changes the script's hash:
 *   - A CSP must allow this script by its sha256 hash, which
 *     app-hint-inline.test.ts pins: update both together.
 *   - The entry-only rule depends on the default referrer policy
 *     (strict-origin-when-cross-origin) sending same-origin referrers. Never
 *     ship Referrer-Policy: no-referrer, or in-site links to "/" will bounce.
 *
 * `decide` and `arrival` are pure; app-hint-inline.test.ts runs the shipped
 * script against a mocked window. */
;(function () {
  try {
    var i = {
      hint: localStorage.getItem('zs:app'),
      path: location.pathname,
      search: location.search,
      hash: location.hash,
      navType: '',
      referrer: document.referrer,
      origin: location.origin,
      home: null,
      bounced: null,
      now: Date.now(),
    }
    // The attribute goes on first, so nothing below can cost the CTA.
    document.documentElement.dataset.zsApp = decide(i).attr

    // The tag is stripped on its own, before anything on "/" can throw, so
    // blocked storage never leaves it in the address.
    var a = arrival(i.search, i.hash)
    if (a.src) {
      try {
        sessionStorage.setItem('hayai:arrival-src', a.src)
      } catch (e) {}
    }
    if (a.changed) {
      i.search = a.search
      i.hash = a.hash
      history.replaceState(history.state, '', i.path + i.search + i.hash)
    }
    if (i.path !== '/') return

    var ss = sessionStorage
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0]
    i.navType = nav ? nav.type : ''
    i.home = ss.getItem('zs:home')
    i.bounced = ss.getItem('zs:bounced')
    var d = decide(i)
    if (d.url) {
      ss.setItem('zs:home', '1')
      history.replaceState(history.state, '', d.url)
    }
    if (d.redirect) {
      // A prerender (e.g. Chrome's omnibox for a typed URL) bounces on activation.
      if (document.prerendering) document.addEventListener('prerenderingchange', go)
      else go()
    }
  } catch (e) {}

  // Stamp first: if the loop guard can't be written, don't bounce.
  function go() {
    try {
      sessionStorage.setItem('zs:bounced', String(Date.now()))
      location.replace('/chat')
    } catch (e) {}
  }

  // -> { attr, url: clean URL when ?home must be stripped, else '', redirect }
  function decide(i) {
    var attr = 'new'
    var h = null
    try {
      h = JSON.parse(i.hint)
    } catch (e) {}
    if (h && h.v === 1 && (h.state === 'session' || h.state === 'signed-out')) attr = h.state
    var r = { attr: attr, url: '', redirect: false }
    if (i.path !== '/') return r

    var q = String(i.search || '').replace(/^\?/, '')
    var kept = []
    var home = false
    var parts = q ? q.split('&') : []
    for (var n = 0; n < parts.length; n++) {
      if (parts[n].split('=')[0] === 'home') home = true
      else kept.push(parts[n])
    }
    if (home) {
      r.url = i.path + (kept.length ? '?' + kept.join('&') : '') + (i.hash || '')
      return r
    }

    var ref = String(i.referrer || '')
    var sameOrigin = ref === i.origin || ref.indexOf(i.origin + '/') === 0
    var entry = !i.navType || i.navType === 'navigate' || i.navType === 'prerender'
    var age = i.now - parseFloat(i.bounced)
    var recent = age >= 0 && age < 10000
    r.redirect = attr === 'session' && entry && !sameOrigin && !i.home && !recent
    return r
  }

  // -> { src: allowlisted tag or '', search, hash: each without its `src`
  // segments, changed }. The fragment wins over the query. Both are split on
  // "&" and rejoined, never re-encoded, so every other segment stays byte for
  // byte (a plain anchor has no "=" and is left alone).
  function arrival(search, hash) {
    var h = cut(hash, '#')
    var q = cut(search, '?')
    var tag = h.hit ? h.tag : q.tag
    return {
      src: tag === 'x' ? tag : '',
      search: q.rest,
      hash: h.rest,
      changed: h.hit || q.hit,
    }
  }

  function cut(part, mark) {
    part = String(part || '')
    var body = part.charAt(0) === mark ? part.slice(1) : part
    var parts = body ? body.split('&') : []
    var kept = []
    var hit = false
    var tag = null
    for (var n = 0; n < parts.length; n++) {
      var eq = parts[n].indexOf('=')
      if ((eq === -1 ? parts[n] : parts[n].slice(0, eq)) !== 'src') {
        kept.push(parts[n])
        continue
      }
      if (!hit && eq !== -1) {
        try {
          tag = decodeURIComponent(parts[n].slice(eq + 1))
        } catch (e) {}
      }
      hit = true
    }
    // Test the joined result, not the count: `src=x&` leaves an empty segment.
    var rest = kept.join('&')
    return { hit: hit, tag: tag, rest: hit ? (rest ? mark + rest : '') : part }
  }
})()
