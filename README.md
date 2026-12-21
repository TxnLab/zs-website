# zs-website

The marketing site for [ZeroSignal](https://zerosignal.ai), private AI chat that you pay for per message from a balance only you hold, served by independent operators. This repo is the static site at zerosignal.ai: the home, pricing, privacy and FAQ pages, plus the two legal documents. The chat app itself is [`zs-client`](https://github.com/TxnLab/zs-client).

## Quick start

Needs Node 22.12 or later and pnpm 10.

```bash
pnpm install
pnpm dev        # http://localhost:4321/
```

App routes such as `/login` and `/chat` are proxied to the app only on Vercel, so they 404 under `pnpm dev`.

## Routes

A dark-only, full-width, fluid site with four pages, plus the two legal documents.

| Route | Page |
|---|---|
| `/` | Home — canvas starfield over a mountain-landscape band, four feature cards, privacy, supported tools, three setup steps |
| `/pricing` | Pricing — the receipt card hero, the **live models table** (`#models`), how the rates work, the subscription math |
| `/privacy` | Privacy — the dealt-cards hero, never collected, who sees what, compared |
| `/faq` | FAQ — every answer open, sticky index with scroll-spy (`#faq-<slug>` per question) |
| `/terms` | Terms of Service, ported verbatim from the app (`src/legal/`); static HTML, no JS |
| `/privacy-policy` | Privacy Policy, same treatment; not the `/privacy` threat-model page |
| `/models` | 301 → `/pricing#models` (`vercel.json`; Astro also emits a meta-refresh page for local preview) |
| `/developers` | 301 → docs `/using-the-proxy/overview` (`vercel.json`; the retired app page) |
| `/how-it-works` | 301 → docs `/concepts/life-of-a-request` (`vercel.json`; the retired app page) |
| `/404` | Page not found (`noindex`, out of the sitemap) — every path nobody claims |

App routes (`/login`, `/chat/*`, `/cli`, `/sync`, `/recover`, `/migrate`, `/dev/*`, `/connectors/callback`, `/connect`, plus `/_serverFn/*`, `/assets/*`, `/images/*`, `/version.json`) are proxied to the app (`zs-client`) by the rewrite allowlist in `vercel.json`, so both share the `zerosignal.ai` origin and its passkeys. Every rewrite targets `https://app-origin.zerosignal.ai`, a stable hostname for the app's deployment. The legal pages used to be served by the app, which now 301s its old `/terms` and `/privacy-policy` to them, so their rewrites must never come back (`vercel-config.test.ts` guards it). This project also owns the root files: favicons, `site.webmanifest`, `og-image.jpg`, `robots.txt`, the sitemap and the `/install.sh` redirect.

Every link resolves: docs pages by their docs-site slugs (`DOCS` in `src/site.ts`), the operator dashboard, the TxnLab GitHub org, the two legal pages, and the connect guides per tool (`guideUrl`). The two FAQ answers without a docs page ("About the team", "Our open-source record") go to txnlab.dev and the GitHub org.

## Stack

Astro 7 (static output) · React 19 islands (`@astrojs/react`) · Tailwind v4 (`@tailwindcss/vite`) · self-hosted Figtree Variable. Package manager: pnpm. Hosted on Vercel.

```bash
pnpm build      # → dist/ (static)
pnpm preview    # serves dist/ at http://localhost:4321/
pnpm test       # Vitest logic tests (src/**/*.test.ts)
pnpm astro check
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a PR.

## Islands discipline

Everything renders as static HTML with zero client JS except two islands:

| Component | Directive | Why it hydrates |
|---|---|---|
| `ConnectModal` (`src/marketing/connect-modal.tsx`, in `Layout.astro`) | `client:idle` | tabs, per-step copy, Escape/backdrop close, focus handling |
| `ModelsTable` (`src/marketing/models-table.tsx`, on `/pricing`) | `client:load` | loads the live catalog, filters / family / search, "Show all N models" |

Page-level behavior is plain TypeScript loaded from `Layout.astro`, not an island — every init no-ops when its elements aren't on the page:

- `src/marketing/client.ts` — nav blur/border after 40px + mobile auto-hide (<768), mobile menu sheet, same-page smooth scroll (cross-page `/pricing#models` navigates), FAQ scroll-spy, install-block OS toggle + Copy, the model-catalog "lit" tile (2.4s beat), `[data-open-modal]` → `zs:open-modal` for the island.
- `src/marketing/sky.ts` — the home starfield: static canvas from `public/stars-wide.json` (3840×1100 field), ≤30fps twinkle + shooting-star loop, pauses off-screen / hidden tab, static-only under reduced motion. Parallax (0.35 × scroll over the first 2400px) is a CSS scroll-driven animation in `global.css`; `sky.ts` only supplies the JS fallback.

## The live models table

There is no hosted endpoint that returns the ZeroSignal catalog in one call (zs-proxy's aggregate is loopback-only), so `/pricing` aggregates in the browser exactly as the app's model picker and its own signed-out `/pricing` page do — `src/marketing/catalog.ts`, no dependencies:

1. protocol fee bps ← the escrow app's `protocolFeeBps` global (one algod GET)
2. node registry ← the escrow app's `operators` + `nodes` box maps (bulk algod GET, fixed-offset ARC-4 decode; ACTIVE operators, ACTIVE non-staging nodes, public `https:` URLs only)
3. per node ← `GET {baseUrl}/v1/zs/details` (public, CORS `*`, 4 s timeout, `allSettled`)
4. payer-net gross-up (`rate × (1 + feeBps/10 000)`), dedupe per model id to the cheapest operator, cheapest-first

The island server-renders the design's 12 illustrative rows (`src/data/models.ts`), swaps in the live rows on mount, and refreshes every 5 minutes while the tab is visible. Any failure keeps the illustrative rows and switches the header line to "Illustrative rates · live catalog unavailable". Capability chips use the app's allowlist (Vision · Generation · Edit · Image tools · Reasoning · Tools + `code`/`medical`/`x-ray`/`nsfw`/`uncensored` tags); unknown operator tags are never rendered. Rows link to the Hugging Face model card when the model is `hf:`-sourced. MainNet by default — override with `PUBLIC_ZS_ESCROW_APP_ID` / `PUBLIC_ALGOD_ENDPOINT`. Do **not** add a `connect-src 'self'` CSP: operator hosts are arbitrary `https:` origins.

## Styling

`src/styles/global.css`: Tailwind v4 + the Zinc/Cyan theme tokens (same oklch values as the design system) + the `.zs` layer — brand variables (`--zs-accent*`, `--zs-glow*`, `--zs-line*`, `--zs-ease`), button/card/chip/tile classes, the nav + mobile-menu mechanics, the sky + landscape band, the sub-page grids (pricing hero + models table columns + math cards, privacy hero + dealt cards + who-sees-what + compared, FAQ grid + sticky index) and the breakpoint switches (1240 · 1200 · 1024 · 768 · 640 · 480). One-off values in the markup are Tailwind arbitrary utilities using the exact `clamp()` expressions from the design.

**Dealt cards** (`src/components/DealtCard.astro`) use two container units: the stage (`.zs-stage` / `.zs-ms`) positions and sizes the cards in stage-cqw so the composition can switch per breakpoint (fan → row), and each card's positioner is its own container so every internal length is in cqw of the 208px reference card (1px = 0.4808cqw). Don't convert these to px steps.

## Content

- `src/site.ts` — URLs, nav/menu/footer links.
- `src/data/privacy.ts` — dealt cards, never collected, who-sees-what, compared. Competitor cells are the vendors' published defaults; the sources and the date last verified are in the file.
- `src/data/faq.ts` — groups → questions; ids are `faq-` + the first four words, kebab-case.
- `src/data/models.ts` — row shape, formatters, family/logo map, illustrative fallback rows.

## Assets (`public/`)

- `logos/*.svg|png` — tool and model marks (metadata stripped). `hermes.png` is black line art and only ever sits on a `#fafafa` tile. `claude-color.svg` / `gemini-color.svg` are the Compared table's colour marks (Gemini keeps its explicit `<path>`s). `linear-icon.svg`, `notion-icon.svg` and `google-drive-icon.png` are the home connectors strip's vendor marks, copied unmodified from zs-client's `src/connectors/ui/marks/`.
- `zerosignal-mark.svg` — the glyph used in the nav, footer, step 3 and the Compared table.
- `stars-wide.json` — 1328 stars `[x, y, lum, radius, r, g, b]`; do not regenerate.
- `snowy-mtns.jpg` — the landscape band (3840×1098, sky is pure `#0b0b0d`, which is also the `<html>` background).

## Project structure

```
src/
  layouts/Layout.astro          # per-page <head>; #top root; Nav + MobileMenu + Footer + ConnectModal
  pages/{index,pricing,privacy,faq,terms,privacy-policy,404}.astro
  site.ts                       # URLs + link tables
  data/{privacy,faq,models}.ts  # page content
  legal/                        # Terms + Privacy Policy components, goldens, test
  lib/                          # inline returning-user hint script, utils
  components/
    Nav.astro MobileMenu.astro Footer.astro ClosingBand.astro
    SubpageHero.astro SplitSection.astro HairlineRows.astro DealtCard.astro
    zerosignal-logo.tsx ui/{button,badge}.tsx
  marketing/
    client.ts                   # page-level behavior (vanilla)
    sky.ts                      # home starfield canvas (vanilla)
    catalog.ts                  # live model catalog loader (vanilla, no deps)
    models-table.tsx            # island: the pricing models table
    connect-modal.tsx           # island: connect your tools
    clipboard.ts
  styles/global.css
public/                         # logos, mark, stars, landscape, favicons, og-image, manifest, robots
vercel.json                     # redirects, the preview-host noindex header, the app's rewrite allowlist
```

## Verification

```bash
pnpm test && pnpm build && pnpm astro check
grep -o '<astro-island' dist/index.html | wc -l          # 1
grep -o '<astro-island' dist/pricing/index.html | wc -l  # 2
grep -o 'id="faq-[a-z-]*"' dist/faq/index.html | sort -u # the 7 question ids
```

## License

The code is licensed under the [Apache License 2.0](./LICENSE). The ZeroSignal marks, third-party logos and legal text are not; see [NOTICE](./NOTICE).
