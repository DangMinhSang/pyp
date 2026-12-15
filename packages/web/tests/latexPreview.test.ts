import { describe, expect, it } from 'vitest';
import { escapeHtml, renderPolygonLatex, validateStatementName } from '../src/lib/latexPreview';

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
