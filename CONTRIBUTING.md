# Contributing

Thanks for helping. This is the marketing site for ZeroSignal; most changes are copy, layout or the live models table.

## Setup

Node 22.12 or later and pnpm 10 (`corepack enable` picks up the version in `package.json`).

```bash
pnpm install
pnpm dev
```

## Before you open a PR

Run the same gate CI runs:

```bash
pnpm test && pnpm astro check && pnpm build
```

Then check the change in a browser with `pnpm preview`: almost every change here is visible, and screenshots in the PR help review.

## Ground rules

- Keep pages static. Only the two islands in the README hydrate; new behaviour goes in `src/marketing/client.ts` unless it really needs React.
- Don't reword the legal pages in `src/legal/`. They are legal text, and `legal.test.ts` holds them to a golden.
- Changing `src/lib/app-hint-inline.js` changes its pinned hash: read the header first.
- Report security issues privately, as described in [SECURITY.md](./SECURITY.md).

By contributing, you agree that your contributions are licensed under the Apache License 2.0 (see [LICENSE](./LICENSE)).
