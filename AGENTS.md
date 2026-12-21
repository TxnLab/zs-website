# AGENTS.md

Guidance for humans and AI agents working on `zs-website`.

## Project overview

`zs-website` is the ZeroSignal marketing site at [zerosignal.ai](https://zerosignal.ai): Astro static output with React islands, Tailwind v4 and pnpm, hosted on Vercel.

It shares the `zerosignal.ai` origin with the ZeroSignal web app ([`zs-client`](https://github.com/TxnLab/zs-client)), so both use the same passkeys. This project serves the marketing routes and proxies the app's routes to the app through the rewrite allowlist in `vercel.json`. The allowlist is maintained by hand: when the app adds a public route, add its rewrite line here, or that path is a 404. `vercel-config.test.ts` checks the allowlist's shape.

[README.md](./README.md) covers routes, islands and structure.

## Commands

```bash
pnpm dev          # dev server
pnpm build        # static build to dist/
pnpm preview      # serve dist/ locally
pnpm astro check  # type-check .astro, .ts and .tsx
pnpm test         # Vitest, once (src/**/*.test.ts, next to the code they cover)
pnpm test:watch   # Vitest in watch mode
```

There is no lint or format script yet. `pnpm test && pnpm astro check && pnpm build` is the pre-PR gate. CI (`.github/workflows/ci.yml`) runs the same three on every PR and every push to `main`.

## Conventions

- **Static first.** Everything renders as static HTML. Only the two islands in the README hydrate; page behaviour is plain TypeScript in `src/marketing/client.ts`.
- **Legal pages** (`src/legal/`) are legal text ported verbatim from the app. Don't reword them; `legal.test.ts` compares the rendered text to a golden.
- **The inline hint script** (`src/lib/app-hint-inline.js`) ships byte for byte. Read its header before editing it.
- **Human test.** This is a visual site, so almost every non-trivial change is user-visible. After the gate passes, check the change in a browser (`pnpm preview`) before calling it done.
