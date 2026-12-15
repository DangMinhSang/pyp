import katex from 'katex';

export interface RenderLatexOptions {
  /** Optional resolver mapping a Polygon statement resource filename to a previewable URL */
  resolveResourceUrl?: (filename: string) => string | undefined;
}

const PLACEHOLDER_PREFIX = '\uE000PYPTOK_';
const PLACEHOLDER_SUFFIX = '\uE001';

/**
 * Escapes all HTML special characters to guarantee XSS safety.
 */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitizes URLs for \url and \href, allowing only safe protocols.
 */
function sanitizeUrl(raw: string): string | null {
  const unescaped = raw
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
  if (!unescaped) return null;
  if (/^(https?:\/\/|mailto:)/i.test(unescaped)) {
    return escapeHtml(unescaped);
  }
  return null;
}

/**
 * Finds the matching closing brace index starting at an opening '{'.
 * Respects escaped braces (`\{`, `\}`) and nested `{...}`.
 */
function findMatchingBrace(str: string, openIndex: number): number {
  if (str[openIndex] !== '{') return -1;
  let depth = 0;
  for (let i = openIndex; i < str.length; i++) {
    const ch = str[i];
    if (ch === '\\' && i + 1 < str.length) {
      i++;
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Skips optional whitespace and an optional [...] bracketed argument,
 * returning the bracket contents (if any) and the next index.
 */
function readOptionalBracket(
  str: string,
  startIndex: number
): { value: string | null; nextIndex: number } {
  let i = startIndex;
  while (i < str.length && (str[i] === ' ' || str[i] === '\t')) i++;
  if (str[i] !== '[') {
    return { value: null, nextIndex: startIndex };
  }
  let depth = 0;
  for (let j = i; j < str.length; j++) {
    if (str[j] === '\\' && j + 1 < str.length) {
      j++;
      continue;
    }
    if (str[j] === '[') depth++;
    else if (str[j] === ']') {
      depth--;
      if (depth === 0) {
        return { value: str.slice(i + 1, j), nextIndex: j + 1 };
      }
    }
  }
  return { value: null, nextIndex: startIndex };
}

/**
 * Replaces single-argument TeX macros like \bf{...}, \t{...} with balanced brace matching.
 */
function replaceUnaryMacro(
  input: string,
  macroNames: string[],
  transform: (arg: string, macroName: string) => string
): string {
  const namePattern = new RegExp(`\\\\(${macroNames.join('|')})(?![A-Za-z])`, 'g');
  let result = input;
  let changed = true;
  let guard = 0;

  while (changed && guard < 20) {
    changed = false;
    guard++;
    namePattern.lastIndex = 0;
    let out = '';
    let lastPos = 0;
    let match: RegExpExecArray | null;

    while ((match = namePattern.exec(result)) !== null) {
      const macroName = match[1];
      let argStart = match.index + match[0].length;
      while (argStart < result.length && (result[argStart] === ' ' || result[argStart] === '\t')) {
        argStart++;
      }
      if (result[argStart] !== '{') {
        continue;
      }
      const closeIdx = findMatchingBrace(result, argStart);
      if (closeIdx === -1) {
        continue;
      }

      const inner = result.slice(argStart + 1, closeIdx);
      out += result.slice(lastPos, match.index);
      out += transform(inner, macroName);
      lastPos = closeIdx + 1;
      namePattern.lastIndex = lastPos;
      changed = true;
    }

    if (changed) {
      out += result.slice(lastPos);
      result = out;
    }
  }

  return result;
}

/**
 * Replaces two-argument TeX macros like \href{a}{b} or \epigraph{quote}{author}.
 */
function replaceBinaryMacro(
  input: string,
  macroName: string,
  transform: (arg1: string, arg2: string) => string
): string {
  const namePattern = new RegExp(`\\\\${macroName}(?![A-Za-z])`, 'g');
  let result = input;
  let changed = true;
  let guard = 0;

  while (changed && guard < 20) {
    changed = false;
    guard++;
    namePattern.lastIndex = 0;
    let out = '';
    let lastPos = 0;
    let match: RegExpExecArray | null;

    while ((match = namePattern.exec(result)) !== null) {
      let idx = match.index + match[0].length;
      while (idx < result.length && /\s/.test(result[idx])) idx++;
      if (result[idx] !== '{') continue;
      const close1 = findMatchingBrace(result, idx);
      if (close1 === -1) continue;

      let idx2 = close1 + 1;
      while (idx2 < result.length && /\s/.test(result[idx2])) idx2++;
      if (result[idx2] !== '{') continue;
      const close2 = findMatchingBrace(result, idx2);
      if (close2 === -1) continue;

      const arg1 = result.slice(idx + 1, close1);
      const arg2 = result.slice(idx2 + 1, close2);

      out += result.slice(lastPos, match.index);
      out += transform(arg1, arg2);
      lastPos = close2 + 1;
      namePattern.lastIndex = lastPos;
      changed = true;
    }

    if (changed) {
      out += result.slice(lastPos);
      result = out;
    }
  }

  return result;
}

/**
 * Replaces \includegraphics[opts]{filename}.
 */
function replaceIncludeGraphics(
  input: string,
  resolveResourceUrl?: (filename: string) => string | undefined
): string {
  const pattern = /\\includegraphics(?![A-Za-z])/g;
  let out = '';
  let lastPos = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    const { nextIndex } = readOptionalBracket(input, match.index + match[0].length);
    let idx = nextIndex;
    while (idx < input.length && (input[idx] === ' ' || input[idx] === '\t')) idx++;
    if (input[idx] !== '{') continue;
    const closeIdx = findMatchingBrace(input, idx);
    if (closeIdx === -1) continue;

    const filename = input.slice(idx + 1, closeIdx).trim();
    const resolved = resolveResourceUrl ? resolveResourceUrl(filename) : undefined;
    const safeResolved = resolved && /^(https?:\/\/|\/|blob:|data:image\/)/i.test(resolved) ? escapeHtml(resolved) : null;

    out += input.slice(lastPos, match.index);
    if (safeResolved) {
      out += `<img src="${safeResolved}" alt="${filename}" class="max-w-full rounded-md my-2 inline-block border border-slate-200 dark:border-zinc-700" />`;
    } else {
      out += `<span class="tex-img-placeholder" title="Image resource">&#128444; ${filename}</span>`;
    }
    lastPos = closeIdx + 1;
    pattern.lastIndex = lastPos;
  }

  out += input.slice(lastPos);
  return out;
}

/**
 * Renders KaTeX safely (trust: false prevents KaTeX XSS primitives).
 */
function renderMath(tex: string, displayMode: boolean): string {
  const trimmed = tex.trim();
  if (!trimmed) return '';
  try {
    const html = katex.renderToString(trimmed, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
      output: 'htmlAndMathml',
    });
    return displayMode ? `<div class="tex-math-display">${html}</div>` : html;
  } catch {
    return `<span class="tex-math-error">${escapeHtml(tex)}</span>`;
  }
}

/**
 * Extracts raw verbatim environments, \verb|...|, and LaTeX math segments
 * into placeholder tokens before HTML escaping.
 */
function extractProtectedSegments(input: string, tokens: string[]): string {
  const addToken = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `${PLACEHOLDER_PREFIX}${idx}${PLACEHOLDER_SUFFIX}`;
  };

  // 1. \begin{verbatim} ... \end{verbatim}
  let text = input.replace(
    /\\begin\{verbatim\}([\s\S]*?)\\end\{verbatim\}/g,
    (_m, body: string) => addToken(`<pre class="tex-verbatim">${escapeHtml(body.replace(/^\n/, '').replace(/\n$/, ''))}</pre>`)
  );

  // 2. \verb<delim>...<delim>
  text = text.replace(
    /\\verb([^A-Za-z\s])([\s\S]*?)\1/g,
    (_m, _delim: string, body: string) => addToken(`<code class="tex-tt">${escapeHtml(body)}</code>`)
  );

  // 3. Scan character by character for comments, escaped $, and math delimiters:
  //    $$...$$, \[...\], \(...\), $...$
  let out = '';
  let i = 0;
  const len = text.length;

  while (i < len) {
    const ch = text[i];

    // TeX line comment: unescaped % to end of line
    if (ch === '%') {
      while (i < len && text[i] !== '\n') i++;
      continue;
    }

    // Backslash-prefixed tokens
    if (ch === '\\' && i + 1 < len) {
      const next = text[i + 1];

      // Display math \[ ... \]
      if (next === '[') {
        const endIdx = text.indexOf('\\]', i + 2);
        if (endIdx !== -1) {
          const mathBody = text.slice(i + 2, endIdx);
          out += addToken(renderMath(mathBody, true));
          i = endIdx + 2;
          continue;
        }
      }

      // Inline math \( ... \)
      if (next === '(') {
        const endIdx = text.indexOf('\\)', i + 2);
        if (endIdx !== -1) {
          const mathBody = text.slice(i + 2, endIdx);
          out += addToken(renderMath(mathBody, false));
          i = endIdx + 2;
          continue;
        }
      }

      // Escaped $ or % — protect so they are not treated as delimiters/comments
      if (next === '$') {
        out += addToken('$');
        i += 2;
        continue;
      }
      if (next === '%') {
        out += addToken('%');
        i += 2;
        continue;
      }

      // Other backslash sequence: pass through verbatim
      out += ch + next;
      i += 2;
      continue;
    }

    // Display math $$ ... $$
    if (ch === '$' && i + 1 < len && text[i + 1] === '$') {
      let j = i + 2;
      let found = -1;
      while (j < len - 1) {
        if (text[j] === '\\' && j + 1 < len) {
          j += 2;
          continue;
        }
        if (text[j] === '$' && text[j + 1] === '$') {
          found = j;
          break;
        }
        j++;
      }
      if (found !== -1) {
        const mathBody = text.slice(i + 2, found);
        out += addToken(renderMath(mathBody, true));
        i = found + 2;
        continue;
      }
    }

    // Inline math $ ... $ (does not cross blank lines)
    if (ch === '$') {
      let j = i + 1;
      let found = -1;
      while (j < len) {
        if (text[j] === '\\' && j + 1 < len) {
          j += 2;
          continue;
        }
        if (text[j] === '\n' && text[j + 1] === '\n') {
          break;
        }
        if (text[j] === '$') {
          found = j;
          break;
        }
        j++;
      }
      if (found !== -1 && found > i + 1) {
        const mathBody = text.slice(i + 1, found);
        out += addToken(renderMath(mathBody, false));
        i = found + 1;
        continue;
      }
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Renders list body inside itemize/enumerate into <li> elements.
 */
function renderListItems(body: string): string {
  const parts = body.split(/\\item(?![A-Za-z])(?:\[[^\]]*\])?/);
  const items: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    const content = parts[i].trim();
    if (content) {
      items.push(`<li>${content}</li>`);
    }
  }
  if (items.length === 0 && body.trim()) {
    return `<li>${body.trim()}</li>`;
  }
  return items.join('');
}

/**
 * Expands Polygon TeX environments (itemize, enumerate, center, quote),
 * supporting inner-to-outer nesting.
 */
function expandEnvironments(input: string): string {
  let result = input;
  const envRegex =
    /\\begin\{(itemize|enumerate|center|quote)\}([\s\S]*?)\\end\{\1\}/g;

  // Resolve innermost environments first so nested lists work cleanly
  const innermostRegex =
    /\\begin\{(itemize|enumerate|center|quote)\}((?:(?!\\begin\{(?:itemize|enumerate|center|quote)\})[\s\S])*?)\\end\{\1\}/g;

  let prev = '';
  let guard = 0;
  while (result !== prev && guard < 15) {
    prev = result;
    guard++;
    result = result.replace(innermostRegex, (_m, env: string, body: string) => {
      if (env === 'itemize') {
        return `\n\n<ul>${renderListItems(body)}</ul>\n\n`;
      }
      if (env === 'enumerate') {
        return `\n\n<ol>${renderListItems(body)}</ol>\n\n`;
      }
      if (env === 'center') {
        return `\n\n<div class="tex-center">${body.trim()}</div>\n\n`;
      }
      if (env === 'quote') {
        return `\n\n<blockquote class="border-l-2 border-slate-300 dark:border-zinc-700 pl-3 italic my-2">${body.trim()}</blockquote>\n\n`;
      }
      return body;
    });
  }

  // Fallback pass for any unmatched nested cases
  result = result.replace(envRegex, (_m, env: string, body: string) => {
    if (env === 'itemize') return `\n\n<ul>${renderListItems(body)}</ul>\n\n`;
    if (env === 'enumerate') return `\n\n<ol>${renderListItems(body)}</ol>\n\n`;
    if (env === 'center') return `\n\n<div class="tex-center">${body.trim()}</div>\n\n`;
    return `\n\n<blockquote>${body.trim()}</blockquote>\n\n`;
  });

  return result;
}

/**
 * Converts Polygon TeX (statement legend, input, output, interaction, scoring, notes, tutorial)
 * into XSS-safe HTML with KaTeX math rendering.
 */
export function renderPolygonLatex(
  source: string,
  options: RenderLatexOptions = {}
): string {
  if (!source || !source.trim()) {
    return '';
  }

  const normalized = source.replace(/\r\n?/g, '\n');
  const tokens: string[] = [];

  // Step 1: Extract verbatim and math into safe placeholder tokens
  let text = extractProtectedSegments(normalized, tokens);

  // Step 2: Escape ALL remaining raw text for strict XSS safety BEFORE macro/HTML expansion
  text = escapeHtml(text);

  // Step 3: Expand Polygon TeX environments (itemize, enumerate, center, quote)
  text = expandEnvironments(text);

  // Step 4: Expand Polygon TeX macros (balanced braces, supports nesting)
  text = replaceIncludeGraphics(text, options.resolveResourceUrl);

  text = replaceBinaryMacro(text, 'epigraph', (quote, author) => {
    return `\n\n<blockquote class="tex-epigraph"><div>${quote.trim()}</div><footer class="tex-epigraph-author">&mdash; ${author.trim()}</footer></blockquote>\n\n`;
  });

  text = replaceBinaryMacro(text, 'href', (url, label) => {
    const safe = sanitizeUrl(url);
    if (!safe) return label;
    return `<a href="${safe}" target="_blank" rel="noopener noreferrer" class="text-indigo-600 dark:text-indigo-400 underline hover:opacity-80">${label}</a>`;
  });

  text = replaceUnaryMacro(text, ['url'], (url) => {
    const safe = sanitizeUrl(url);
    if (!safe) return '<span class="text-slate-400">[unsafe-url]</span>';
    return `<a href="${safe}" target="_blank" rel="noopener noreferrer" class="text-indigo-600 dark:text-indigo-400 underline hover:opacity-80 font-mono text-[0.92em]">${safe}</a>`;
  });

  text = replaceUnaryMacro(text, ['t', 'tt', 'texttt'], (arg) => `<code class="tex-tt">${arg}</code>`);
  text = replaceUnaryMacro(text, ['bf', 'textbf'], (arg) => `<strong>${arg}</strong>`);
  text = replaceUnaryMacro(text, ['it', 'textit', 'emph'], (arg) => `<em>${arg}</em>`);
  text = replaceUnaryMacro(text, ['underline'], (arg) => `<span class="underline">${arg}</span>`);
  text = replaceUnaryMacro(text, ['sout'], (arg) => `<del>${arg}</del>`);
  text = replaceUnaryMacro(
    text,
    ['textsc'],
    (arg) => `<span class="uppercase text-[0.88em] tracking-wide">${arg}</span>`
  );
  text = replaceUnaryMacro(text, ['tiny', 'scriptsize'], (arg) => `<span class="text-xs">${arg}</span>`);
  text = replaceUnaryMacro(text, ['small', 'footnotesize'], (arg) => `<span class="text-sm">${arg}</span>`);
  text = replaceUnaryMacro(text, ['normalsize'], (arg) => `<span>${arg}</span>`);
  text = replaceUnaryMacro(text, ['large'], (arg) => `<span class="text-base">${arg}</span>`);
  text = replaceUnaryMacro(text, ['Large'], (arg) => `<span class="text-lg font-medium">${arg}</span>`);
  text = replaceUnaryMacro(text, ['LARGE'], (arg) => `<span class="text-xl font-semibold">${arg}</span>`);
  text = replaceUnaryMacro(text, ['huge', 'Huge'], (arg) => `<span class="text-2xl font-bold">${arg}</span>`);

  // Step 5: Line breaks, Polygon typographic sequences, and escaped TeX symbols
  text = text
    .replace(/\\\\(?:\[[^\]]*\])?/g, '<br />')
    .replace(/\\(?:ldots|dots)(?![A-Za-z])/g, '&hellip;')
    .replace(/\\([_{}#&~^])/g, '$1')
    .replace(/&lt;&lt;/g, '&laquo;')
    .replace(/&gt;&gt;/g, '&raquo;')
    .replace(/``/g, '&ldquo;')
    .replace(/&#39;&#39;/g, '&rdquo;')
    .replace(/---/g, '&mdash;')
    .replace(/--/g, '&ndash;')
    .replace(/~/g, '&nbsp;');

  // Step 6: Wrap paragraphs separated by blank lines
  const blockStartRe = /^\s*<(?:ul|ol|div|blockquote|pre)\b/i;
  const paragraphs = text
    .split(/\n\s*\n+/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      if (blockStartRe.test(chunk)) {
        return chunk;
      }
      return `<p>${chunk.replace(/\n/g, ' ')}</p>`;
    });

  let html = paragraphs.join('\n');

  // Step 7: Restore protected tokens (KaTeX math, verbatim, escaped $ / %)
  const tokenRegex = new RegExp(`${PLACEHOLDER_PREFIX}(\\d+)${PLACEHOLDER_SUFFIX}`, 'g');
  html = html.replace(tokenRegex, (_m, idxStr: string) => {
    const idx = Number(idxStr);
    return tokens[idx] ?? '';
  });

  return html;
}

/**
 * Validates that a Polygon problem name is a single line (no newlines).
 * Polygon API rejects multi-line statement names.
 */
export function validateStatementName(name: string): { valid: boolean; reason?: 'empty' | 'multiline' } {
  if (!name.trim()) {
    return { valid: false, reason: 'empty' };
  }
  if (/[\r\n]/.test(name)) {
    return { valid: false, reason: 'multiline' };
  }
  return { valid: true };
}
