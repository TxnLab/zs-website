/* The returning-user hint script exactly as Layout.astro inlines it: the
 * source's header comment dropped, everything after it verbatim. Any change
 * here or below that comment changes the script's CSP hash (pinned in
 * app-hint-inline.test.ts). */
import source from './app-hint-inline.js?raw'

export const APP_HINT_SCRIPT = source.replace(/^\/\*[\s\S]*?\*\/\s*/, '').trim()
