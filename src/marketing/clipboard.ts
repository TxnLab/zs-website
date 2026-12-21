/* Copied from zs-client/src/chat/clipboard-text.ts — the markdown-free
 * plain/code clipboard helpers used by the Developer section's copy button. */

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function codeBlockToHtml(code: string, language?: string): string {
  const cls = language ? ` class="language-${escapeHtml(language)}"` : ''
  return `<pre><code${cls}>${escapeHtml(code)}</code></pre>`
}

export async function writeRichText(plain: string, html: string): Promise<boolean> {
  if (navigator.clipboard.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ])
      return true
    } catch {
      // Fall through to writeText below.
    }
  }
  try {
    await navigator.clipboard.writeText(plain)
    return true
  } catch {
    return false
  }
}

export async function copyCodeBlockToClipboard(code: string, language?: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return false
  if (!code) return false
  return writeRichText(code, codeBlockToHtml(code, language))
}
