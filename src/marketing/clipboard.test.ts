import { expect, test } from 'vitest'
import { codeBlockToHtml } from './clipboard'

test('codeBlockToHtml escapes the code and the language', () => {
  expect(codeBlockToHtml('a<b<c>d>e&&f')).toBe('<pre><code>a&lt;b&lt;c&gt;d&gt;e&amp;&amp;f</code></pre>')
  expect(codeBlockToHtml('a < b && c > "d"')).toBe('<pre><code>a &lt; b &amp;&amp; c &gt; &quot;d&quot;</code></pre>')
  expect(codeBlockToHtml('x', 'sh"><img src=x>')).toBe(
    '<pre><code class="language-sh&quot;&gt;&lt;img src=x&gt;">x</code></pre>',
  )
})
