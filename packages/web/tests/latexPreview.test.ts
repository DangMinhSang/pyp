import { describe, expect, it } from 'vitest';
import { escapeHtml, renderPolygonLatex, validateStatementName } from '../src/lib/latexPreview';

describe('literal TeX and security regressions', () => {
  it('preserves URL queries, percent encoding, tildes and double hyphens', () => {
    const url = 'https://example.org/~user/a--b?q=a%20b&next=x_y#part';
    const escaped = url.replace('&', '&amp;');
    const html = renderPolygonLatex(`\\url{${url}} then \\href{${url}}{next}`);
    expect(html.split(`href="${escaped}"`)).toHaveLength(3);
    expect(html).toContain(`>${escaped}</a>`);
    expect(html).not.toMatch(/&(?:ndash|nbsp);/);
    expect(html).not.toContain('&amp;amp;');
  });

  it('preserves bare URL percent escapes without swallowing subsequent text', () => {
    const html = renderPolygonLatex('Visit https://example.org/~me/a--b?q=50%25&x=1 after.');
    expect(html).toContain('https://example.org/~me/a--b?q=50%25&amp;x=1 after.');
  });

  it('decodes TeX-escaped URL separators once, without decoding HTML entities', () => {
    const html = renderPolygonLatex(String.raw`\url{https://example.org/a\_b?x=1\&y=50\%25}`);
    expect(html).toContain('href="https://example.org/a_b?x=1&amp;y=50%25"');
  });

  it.each(['t', 'tt', 'texttt'])('keeps literal code inside \\%s untouched', (command) => {
    const body = '-- ~ 50% & <img src=x onerror=bad()> $x$ \\bf{raw}';
    const html = renderPolygonLatex(`\\${command}{${body}} trailing`);
    expect(html).toContain(`<code class="tex-tt">${escapeHtml(body)}</code> trailing`);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('katex');
  });

  it.each(['\\verb|', '\\verb*|'])('keeps verbatim delimiter code literal: %s', (command) => {
    const body = '-- ~ 20% & <svg> $x$ \\url{javascript:bad()}';
    const html = renderPolygonLatex(`${command}${body}| trailing`);
    expect(html).toContain(`<code class="tex-tt">${escapeHtml(body)}</code> trailing`);
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('<a ');
  });

  it('does not pre-extract commands from TeX comments', () => {
    const html = renderPolygonLatex('% \\verb|hidden|\nVisible\n% \\begin{verbatim}hidden\\end{verbatim}\nEnd');
    expect(html).toContain('Visible');
    expect(html).toContain('End');
    expect(html).not.toContain('hidden');
  });

  it('does not extract verbatim syntax from inside inline code', () => {
    const source = String.raw`\t{\begin{verbatim}<script>bad()</script>\end{verbatim}}`;
    const html = renderPolygonLatex(source);
    expect(html).toContain('<code class="tex-tt">\\begin{verbatim}&lt;script&gt;bad()&lt;/script&gt;\\end{verbatim}</code>');
    expect(html).not.toContain('<pre');
  });

  it('keeps verbatim newlines and percent characters; escapes HTML once', () => {
    const html = renderPolygonLatex('\\begin{verbatim}\n50% & <script>\n-- ~ \\bf{x}\n\\end{verbatim}');
    expect(html).toContain('<pre class="tex-verbatim">50% &amp; &lt;script&gt;\n-- ~ \\bf{x}</pre>');
    expect(html).not.toContain('<p><pre');
  });

  it('distinguishes escaped percent and ampersand from comments and entities', () => {
    const html = renderPolygonLatex(String.raw`50\% \& A & B % hidden` + '\nnext');
    expect(html).toContain('50% &amp; A &amp; B');
    expect(html).toContain('next');
    expect(html).not.toContain('hidden');
    expect(html).not.toContain('&amp;amp;');
  });

  it('keeps escaped braces inside formatting and escaped tilde literal', () => {
    const html = renderPolygonLatex(String.raw`\bf{a \{b\} \& c} \~ \_ \# \^`);
    expect(html).toContain('<strong>a {b} &amp; c</strong> ~ _ # ^');
  });

  it('treats percent after a TeX line break as comment', () => {
    const html = renderPolygonLatex('first\\\\% hidden\nsecond');
    expect(html).toContain('first<br />');
    expect(html).toContain('second');
    expect(html).not.toContain('hidden');
  });

  it.each(['javascript:alert(1)', 'data:text/html,<script>bad()</script>', 'vbscript:bad()', 'ftp://example.org', 'https://exam\nple.org'])('rejects unsafe link target %s', (url) => {
    const html = renderPolygonLatex(`\\href{${url}}{\\bf{label}} \\url{${url}}`);
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('<script');
    expect(html).toContain('<strong>label</strong>');
  });

  it('escapes quotes in link attributes without creating new attributes', () => {
    const html = renderPolygonLatex('\\href{https://example.org/?q=" onmouseover="bad()}{<img src=x>}');
    expect(html).toContain('href="https://example.org/?q=&quot; onmouseover=&quot;bad()"');
    expect(html).not.toContain('" onmouseover="');
    expect(html).toContain('&lt;img src=x&gt;');
  });

  it.each(['javascript:bad()', '//example.org/image.svg', '/\\example.org/x', 'data:image/svg+xml,<svg onload="bad()"/>', '/safe\nunsafe'])('rejects unsafe image resolver URL %s', (url) => {
    const html = renderPolygonLatex('\\includegraphics{x.png}', { resolveResourceUrl: () => url });
    expect(html).toContain('tex-img-placeholder');
    expect(html).not.toContain('<img');
  });

  it('does not trust KaTeX HTML or link commands', () => {
    const html = renderPolygonLatex(String.raw`$\href{javascript:alert(1)}{x}$ $\htmlClass{evil}{x}$`);
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('class="evil"');
  });

  it('escapes malformed code and math without hanging', () => {
    const html = renderPolygonLatex('\\t{<img src=x> $unclosed and \\verb|<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;img');
  });

  it.each(['\u2028', '\u2029'])('rejects Unicode line separator in statement name', (separator) => {
    expect(validateStatementName(`Line 1${separator}Line 2`)).toEqual({ valid: false, reason: 'multiline' });
  });
});

describe('renderPolygonLatex', () => {
  it('renders inline math $a + b$ with KaTeX', () => {
    const html = renderPolygonLatex('Given $a + b \\le 10^9$, find $x$.');
    expect(html).toContain('katex');
    expect(html).toContain('Given');
    expect(html).not.toContain('$a + b');
  });

  it('renders display math $$...$$ and \\[...\\] in display mode', () => {
    const html1 = renderPolygonLatex('$$\\sum_{i=1}^{n} a_i = S$$');
    expect(html1).toContain('tex-math-display');
    expect(html1).toContain('katex-display');

    const html2 = renderPolygonLatex('\\[x^2 + y^2 = z^2\\]');
    expect(html2).toContain('tex-math-display');
    expect(html2).toContain('katex-display');
  });

  it('renders inline math \\(...\\) and preserves escaped \\$', () => {
    const html = renderPolygonLatex('Cost is \\$5 for \\(n\\) items.');
    expect(html).toContain('$5');
    expect(html).toContain('katex');
  });

  it('renders Polygon TeX macros: \\t, \\bf, \\it, \\emph, nested macros', () => {
    const html = renderPolygonLatex(
      'Print \\t{YES} if \\bf{valid}, else \\it{invalid} or \\emph{unknown}. Nested: \\bf{code \\t{abc}}.'
    );
    expect(html).toContain('<code class="tex-tt">YES</code>');
    expect(html).toContain('<strong>valid</strong>');
    expect(html).toContain('<em>invalid</em>');
    expect(html).toContain('<em>unknown</em>');
    expect(html).toContain('<strong>code <code class="tex-tt">abc</code></strong>');
  });

  it('renders itemize, enumerate, center, and epigraph environments', () => {
    const src = [
      '\\begin{itemize}',
      '\\item First $x = 1$',
      '\\item Second \\bf{bold}',
      '\\end{itemize}',
      '',
      '\\begin{enumerate}',
      '\\item Step 1',
      '\\item Step 2',
      '\\end{enumerate}',
      '',
      '\\begin{center}',
      'Centered text',
      '\\end{center}',
      '',
      '\\epigraph{To be or not to be.}{Shakespeare}',
    ].join('\n');

    const html = renderPolygonLatex(src);
    expect(html).toContain('<ul><li>First ');
    expect(html).toContain('<li>Second <strong>bold</strong></li></ul>');
    expect(html).toContain('<ol><li>Step 1</li><li>Step 2</li></ol>');
    expect(html).toContain('<div class="tex-center">Centered text</div>');
    expect(html).toContain('tex-epigraph');
    expect(html).toContain('Shakespeare');
  });

  it('renders \\includegraphics with placeholder or resolved safe URL', () => {
    const placeholderHtml = renderPolygonLatex('\\includegraphics[width=5cm]{tree.png}');
    expect(placeholderHtml).toContain('tex-img-placeholder');
    expect(placeholderHtml).toContain('tree.png');

    const imgHtml = renderPolygonLatex('\\includegraphics{graph.svg}', {
      resolveResourceUrl: (name) => `/api/polygon/download/problem.statementResources?name=${name}`,
    });
    expect(imgHtml).toContain('<img src="/api/polygon/download/problem.statementResources?name=graph.svg"');
  });

  it('renders UTF-8 Vietnamese, Chinese, Japanese, Russian text cleanly', () => {
    const src =
      'Cho mảng $a$ gồm $n$ số nguyên. 给定数组 $a$。配列 $a$ が与えられます。Дан массив $a$.';
    const html = renderPolygonLatex(src);
    expect(html).toContain('Cho mảng');
    expect(html).toContain('给定数组');
    expect(html).toContain('配列');
    expect(html).toContain('Дан массив');
    expect(html).toContain('katex');
  });

  it('composes Vietnamese accents in prose, link labels, and math', () => {
    const decomposed = 'Tie\u0302\u0301ng Vie\u0323\u0302t';
    const html = renderPolygonLatex(`${decomposed} \\href{https://example.org}{${decomposed}} $\\text{${decomposed}}$`);
    expect(html).toContain('<p>Tiếng Việt');
    expect(html).toContain('>Tiếng Việt</a>');
    expect(html).toContain('\\text{Tiếng Việt}');
    expect(html).toContain('class="katex"');
    expect(html).not.toContain('katex-error');
  });

  it('joins only compatible Vietnamese shape and tone marks across horizontal whitespace', () => {
    const source = 'Tie\u0302 \u0301ng Vie\u0323\t\u0302t, đu\u031b \u0300ng, ca\u0301  na\u0323\u0306ng';
    const html = renderPolygonLatex(source);
    expect(html).toContain('Tiếng Việt, đừng, cá  nặng');
    expect(renderPolygonLatex('e\u0306 \u0301')).toContain('\u0115 \u0301');
    expect(renderPolygonLatex('e\u0302\n\u0301')).not.toContain('ế');
  });

  it('keeps literal Vietnamese bytes in code, URLs, and resource names', () => {
    const literal = 'Vie\u0323\u0302t';
    const url = `https://example.org/${literal}`;
    const filename = `${literal}.png`;
    const resolveResourceUrl = (name: string) => name === filename ? '/resource.png' : undefined;
    const html = renderPolygonLatex(`\\t{${literal}} \\url{${url}} \\includegraphics{${filename}}`, { resolveResourceUrl });
    expect(html).toContain(`>${literal}</code>`);
    expect(html).toContain(`href="${url}"`);
    expect(html).toContain(`src="/resource.png" alt="${filename}"`);
  });

  it('prevents XSS in plain text, macros, verbatim, math, and href/url', () => {
    const payload = [
      '<script>alert("xss")</script>',
      '\\bf{<img src=x onerror=alert(1)>}',
      '\\t{<svg onload=alert(2)>}',
      '\\begin{verbatim}<script>bad()</script>\\end{verbatim}',
      '\\href{javascript:alert(3)}{Click me}',
      '\\url{javascript:alert(4)}',
      '\\includegraphics{<script>alert(5)</script>}',
    ].join('\n\n');

    const html = renderPolygonLatex(payload);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).toContain('<strong>&lt;img src=x onerror=alert(1)&gt;</strong>');
    expect(html).toContain('<code class="tex-tt">&lt;svg onload=alert(2)&gt;</code>');
    expect(html).toContain('Click me');
  });

  it('allows safe https links in \\href and \\url', () => {
    const html = renderPolygonLatex('\\href{https://codeforces.com}{CF} and \\url{https://polygon.codeforces.com}');
    expect(html).toContain('href="https://codeforces.com"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('href="https://polygon.codeforces.com"');
  });

  it('validates single-line statement names', () => {
    expect(validateStatementName('A + B Problem')).toEqual({ valid: true });
    expect(validateStatementName('Bài toán tổng hai số')).toEqual({ valid: true });
    expect(validateStatementName('   ')).toEqual({ valid: false, reason: 'empty' });
    expect(validateStatementName('Line 1\nLine 2')).toEqual({ valid: false, reason: 'multiline' });
    expect(validateStatementName('Line 1\r\nLine 2')).toEqual({ valid: false, reason: 'multiline' });
  });

  it('escapes HTML entities correctly', () => {
    expect(escapeHtml(`<a href="x">&'test'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;test&#39;&lt;/a&gt;');
  });
});
