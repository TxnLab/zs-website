// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://zerosignal.ai',
  // Slashless URLs everywhere (canonicals, sitemap), matching the app router
  // and vercel.json `trailingSlash: false`.
  trailingSlash: 'never',
  integrations: [
    react(),
    // sitemap-index.xml + sitemap-0.xml; robots.txt points at the index. The
    // /models redirect page is not a real page, so it stays out.
    sitemap({ filter: (page) => !page.startsWith('https://zerosignal.ai/models') }),
  ],

  // `/models` → `/pricing#models`. Static output can only emit a meta-refresh
  // page here; the real 301 lives in vercel.json.
  redirects: {
    '/models': '/pricing#models',
  },

  vite: {
    plugins: [tailwindcss()]
  }
});
