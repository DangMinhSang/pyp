import katex from 'katex';

export interface RenderLatexOptions {
  /** Optional resolver mapping a Polygon statement resource filename to a previewable URL */
  resolveResourceUrl?: (filename: string) => string | undefined;
}

interface TokenStore {
  inlinePrefix: string;
  blockPrefix: string;
  suffix: string;
  items: string[];
  addInline: (html: string) => string;
  addBlock: (html: string) => string;
}

function createTokenStore(): TokenStore {
  const nonce = `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
  const inlinePrefix = `\uE000PYPI_${nonce}_`;
  const blockPrefix = `\uE000PYPB_${nonce}_`;
  const suffix = '\uE001';
  const items: string[] = [];

  return {
    inlinePrefix,
    blockPrefix,
    suffix,
    items,
    addInline(html: string) {
      const idx = items.length;
      items.push(html);
      return `${inlinePrefix}${idx}${suffix}`;
    },
    addBlock(html: string) {
      const idx = items.length;
      items.push(html);
      return `${blockPrefix}${idx}${suffix}`;
    },
  };
}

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
 * Sanitizes raw URLs for \url and \href, allowing only http(s) and mailto protocols.
 */
function sanitizeRawUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return null;
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) {
    return escapeHtml(trimmed);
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
 * Reads a balanced `{...}` argument starting after optional spaces/tabs (or all whitespace if allowNewline).
 */
function readBraceArg(
  str: string,
  startIndex: number,
  allowNewline = false
): { value: string; nextIndex: number } | null {
  let idx = startIndex;
  while (idx < str.length) {
    const ch = str[idx];
    if (ch === ' ' || ch === '\t' || (allowNewline && (ch === '\n' || ch === '\r'))) {
      idx++;
    } else {
      break;
    }
  }
  if (str[idx] !== '{') return null;
  const closeIdx = findMatchingBrace(str, idx);
  if (closeIdx === -1) return null;
  return {
    value: str.slice(idx + 1, closeIdx),
    nextIndex: closeIdx + 1,
  };
}

/**
 * Matches a TeX command name starting at `index` (where `str[index] === '\\'`).
 */
function readCommandName(str: string, index: number): string {
  let j = index + 1;
  while (j < str.length && /[A-Za-z]/.test(str[j])) j++;
  return str.slice(index + 1, j);
}

/**
 * Replaces single-argument TeX macros like \bf{...}, \it{...} with balanced brace matching.
 * Replaces internal blank lines with `<br /><br />` so paragraph splitting never breaks open inline tags.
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

      const inner = result.slice(argStart + 1, closeIdx).replace(/\n\s*\n+/g, '<br /><br />');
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
 * Renders KaTeX safely (trust: false prevents KaTeX XSS primitives).
 */
export function normalizeStatementText(text: string): string {
  // Only join separated marks when both belong to one recognized Vietnamese vowel.
  return text.replace(
    /([AaEeOoUu])([\u0300\u0301\u0302\u0303\u0306\u0309\u031b\u0323])[ \t]*([\u0300\u0301\u0302\u0303\u0306\u0309\u031b\u0323])(?!\p{M})/gu,
    (match, vowel: string, first: string, second: string) => {
      const shapeFirst = /[\u0302\u0306\u031b]/.test(first);
      const shape = shapeFirst ? first : second;
      const tone = shapeFirst ? second : first;
      if (!/[\u0300\u0301\u0303\u0309\u0323]/.test(tone)) return match;
      const composed = (vowel + shape + tone).normalize('NFC');
      return composed.length === 1 ? composed : match;
    }
  ).normalize('NFC');
}

function renderMath(tex: string, displayMode: boolean): string {
  const trimmed = normalizeStatementText(tex.trim());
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
 * Renders inline formatting and typography on already HTML-escaped text (no outer `<p>` wrapping).
 */
function renderInlineHtml(escapedText: string): string {
  let text = normalizeStatementText(escapedText);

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

  // Line breaks, Polygon typographic sequences, and escaped TeX symbols
  // Note: \url, \href, \includegraphics, \t/\tt/\texttt, verbatim, and math are ALREADY tokenized,
  // so none of these replacements can ever corrupt href/src attributes or inline code!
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

  return text;
}

/**
 * Formats paragraphs within an already inline-rendered fragment, ensuring block tokens
 * (`blockPrefix...suffix`) are NEVER wrapped inside `<p>...</p>`.
 */
function wrapParagraphs(text: string, store: TokenStore, singleParaBare = false): string {
  const escapedBlockPrefix = store.blockPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedSuffix = store.suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const blockSplitRe = new RegExp(`(${escapedBlockPrefix}\\d+${escapedSuffix})`, 'g');
  const isBlockTokenRe = new RegExp(`^${escapedBlockPrefix}\\d+${escapedSuffix}$`);

  const chunks = text
    .split(/\n\s*\n+/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  if (chunks.length === 0) return '';

  const out: string[] = [];
  for (const chunk of chunks) {
    if (isBlockTokenRe.test(chunk)) {
      out.push(chunk);
      continue;
    }

    // If a chunk contains inline block tokens (e.g. text followed by $$...$$ without blank line),
    // split around the block tokens so block <div>/<pre>/<ul> NEVER end up nested inside <p>!
    const parts = chunk.split(blockSplitRe).map((p) => p.trim()).filter(Boolean);
    if (parts.length === 1) {
      const normalized = parts[0].replace(/\n/g, ' ');
      if (singleParaBare && chunks.length === 1) {
        out.push(normalized);
      } else {
        out.push(`<p>${normalized}</p>`);
      }
    } else {
      for (const part of parts) {
        if (isBlockTokenRe.test(part)) {
          out.push(part);
        } else {
          out.push(`<p>${part.replace(/\n/g, ' ')}</p>`);
        }
      }
    }
  }

  return out.join('\n');
}

/**
 * Extracts raw verbatim environments, \verb|...|, \url, \href, \includegraphics,
 * \t/\tt/\texttt, and LaTeX math segments into randomized placeholder tokens BEFORE
 * `%` comment stripping, HTML escaping, and Step 5 typographic transforms.
 */
function extractProtectedSegments(
  input: string,
  store: TokenStore,
  options: RenderLatexOptions
): string {
  const text = input;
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

    if (text.startsWith('\\begin{verbatim}', i)) {
      const start = i + '\\begin{verbatim}'.length;
      const end = text.indexOf('\\end{verbatim}', start);
      if (end !== -1) {
        const body = text.slice(start, end).replace(/^\n/, '').replace(/\n$/, '');
        out += `\n\n${store.addBlock(`<pre class="tex-verbatim">${escapeHtml(body)}</pre>`)}\n\n`;
        i = end + '\\end{verbatim}'.length;
        continue;
      }
    }

    if (text.startsWith('\\verb', i)) {
      const start = i + (text[i + 5] === '*' ? 6 : 5);
      const delimiter = text[start];
      if (delimiter && !/[A-Za-z\s]/.test(delimiter)) {
        const end = text.indexOf(delimiter, start + 1);
        if (end !== -1 && !text.slice(start + 1, end).includes('\n')) {
          out += store.addInline(`<code class="tex-tt">${escapeHtml(text.slice(start + 1, end))}</code>`);
          i = end + 1;
          continue;
        }
      }
    }

    const literalUrl = /^(?:https?:\/\/|mailto:)[^\s<>"'{}]+/i.exec(text.slice(i));
    if (literalUrl) {
      out += store.addInline(escapeHtml(literalUrl[0]));
      i += literalUrl[0].length;
      continue;
    }

    // Backslash-prefixed tokens & protected macros
    if (ch === '\\' && i + 1 < len) {
      const next = text[i + 1];

      // Display math \[ ... \]
      if (next === '[') {
        const endIdx = text.indexOf('\\]', i + 2);
        if (endIdx !== -1) {
          const mathBody = text.slice(i + 2, endIdx);
          out += store.addBlock(renderMath(mathBody, true));
          i = endIdx + 2;
          continue;
        }
      }

      // Inline math \( ... \)
      if (next === '(') {
        const endIdx = text.indexOf('\\)', i + 2);
        if (endIdx !== -1) {
          const mathBody = text.slice(i + 2, endIdx);
          out += store.addInline(renderMath(mathBody, false));
          i = endIdx + 2;
          continue;
        }
      }

      // Escaped $ or % — protect so they are not treated as delimiters/comments
      if ('$_{}#&~^%'.includes(next)) {
        out += store.addInline(escapeHtml(next));
        i += 2;
        continue;
      }

      // Inspect alphabetic TeX command names whose arguments must be protected BEFORE `%` stripping / typography
      if (/[A-Za-z]/.test(next)) {
        const cmd = readCommandName(text, i);
        const cmdEnd = i + 1 + cmd.length;

        // \url{raw_url}
        if (cmd === 'url') {
          const arg = readBraceArg(text, cmdEnd, false);
          if (arg) {
            const rawUrl = arg.value.replace(/\\([_{}#&~^%])/g, '$1');
            const safe = sanitizeRawUrl(rawUrl);
            if (!safe) {
              out += store.addInline('<span class="text-neutral-400">[unsafe-url]</span>');
            } else {
              out += store.addInline(
                `<a href="${safe}" target="_blank" rel="noopener noreferrer" class="tex-url">${safe}</a>`
              );
            }
            i = arg.nextIndex;
            continue;
          }
        }

        // \href{raw_url}{label}
        if (cmd === 'href') {
          const arg1 = readBraceArg(text, cmdEnd, true);
          if (arg1) {
            const arg2 = readBraceArg(text, arg1.nextIndex, true);
            if (arg2) {
              const rawUrl = arg1.value.replace(/\\([_{}#&~^%])/g, '$1');
              const safe = sanitizeRawUrl(rawUrl);
              // Recursively extract/render inline label safely
              const labelExtracted = extractProtectedSegments(arg2.value, store, options);
              const labelHtml = renderInlineHtml(escapeHtml(labelExtracted));
              if (!safe) {
                out += store.addInline(labelHtml);
              } else {
                out += store.addInline(
                  `<a href="${safe}" target="_blank" rel="noopener noreferrer">${labelHtml}</a>`
                );
              }
              i = arg2.nextIndex;
              continue;
            }
          }
        }

        // \includegraphics[opts]{filename}
        if (cmd === 'includegraphics') {
          const { nextIndex } = readOptionalBracket(text, cmdEnd);
          const arg = readBraceArg(text, nextIndex, false);
          if (arg) {
            const rawFilename = arg.value.trim();
            const safeAlt = escapeHtml(rawFilename);
            const resolved = options.resolveResourceUrl
              ? options.resolveResourceUrl(rawFilename)
              : undefined;
            const safeResolved =
              resolved && !/[\x00-\x20\x7f\\]/.test(resolved) && /^(https?:\/\/|\/(?!\/)|blob:|data:image\/(?:png|jpeg|gif|webp);base64,)/i.test(resolved)
                ? escapeHtml(resolved)
                : null;
            if (safeResolved) {
              out += store.addInline(
                `<img src="${safeResolved}" alt="${safeAlt}" class="tex-graphics" />`
              );
            } else {
              out += store.addInline(
                `<span class="tex-img-placeholder" title="Image resource">&#128444; ${safeAlt}</span>`
              );
            }
            i = arg.nextIndex;
            continue;
          }
        }

        // \t{...}, \tt{...}, \texttt{...} — protect code tokens from typography (--, ~, \\, quotes)
        if (cmd === 't' || cmd === 'tt' || cmd === 'texttt') {
          const arg = readBraceArg(text, cmdEnd, false);
          if (arg) {
            out += store.addInline(`<code class="tex-tt">${escapeHtml(arg.value)}</code>`);
            i = arg.nextIndex;
            continue;
          }
        }

        // Pass other alphabetic commands through intact (avoid eating second letter)
        out += '\\' + cmd;
        i = cmdEnd;
        continue;
      }

      // Other two-char backslash sequence (e.g. \\, \{, \}, \_)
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
        out += store.addBlock(renderMath(mathBody, true));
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
        out += store.addInline(renderMath(mathBody, false));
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
 * Renders list body inside itemize/enumerate into balanced `<li>` elements.
 */
function renderListItems(body: string, store: TokenStore): string {
  const parts = body.split(/\\item(?![A-Za-z])(?:\[[^\]]*\])?/);
  const items: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    const content = parts[i].trim();
    if (content) {
      const inner = wrapParagraphs(renderInlineHtml(content), store, true);
      items.push(`<li>${inner}</li>`);
    }
  }
  if (items.length === 0 && body.trim()) {
    return `<li>${wrapParagraphs(renderInlineHtml(body.trim()), store, true)}</li>`;
  }
  return items.join('');
}

/**
 * Expands `\epigraph{quote}{author}` into a block token so blank lines never break tags.
 */
function expandEpigraphs(input: string, store: TokenStore): string {
  const namePattern = /\\epigraph(?![A-Za-z])/g;
  let result = input;
  let changed = true;
  let guard = 0;

  while (changed && guard < 15) {
    changed = false;
    guard++;
    namePattern.lastIndex = 0;
    let out = '';
    let lastPos = 0;
    let match: RegExpExecArray | null;

    while ((match = namePattern.exec(result)) !== null) {
      const arg1 = readBraceArg(result, match.index + match[0].length, true);
      if (!arg1) continue;
      const arg2 = readBraceArg(result, arg1.nextIndex, true);
      if (!arg2) continue;

      const quoteHtml = wrapParagraphs(renderInlineHtml(arg1.value.trim()), store, true);
      const authorHtml = renderInlineHtml(arg2.value.trim());
      const blockHtml = `<blockquote class="tex-epigraph"><div>${quoteHtml}</div><footer class="tex-epigraph-author">${authorHtml}</footer></blockquote>`;

      out += result.slice(lastPos, match.index);
      out += `\n\n${store.addBlock(blockHtml)}\n\n`;
      lastPos = arg2.nextIndex;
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
 * Expands Polygon TeX environments (`itemize`, `enumerate`, `center`, `quote`)
 * inner-to-outer into protected block tokens so blank lines & nesting NEVER produce broken HTML.
 */
function expandEnvironments(input: string, store: TokenStore): string {
  let result = input;

  const innermostRegex =
    /\\begin\{(itemize|enumerate|center|quote)\}((?:(?!\\begin\{(?:itemize|enumerate|center|quote)\})[\s\S])*?)\\end\{\1\}/g;
  const fallbackRegex =
    /\\begin\{(itemize|enumerate|center|quote)\}([\s\S]*?)\\end\{\1\}/g;

  const buildEnvBlock = (env: string, body: string): string => {
    let html: string;
    if (env === 'itemize') {
      html = `<ul>${renderListItems(body, store)}</ul>`;
    } else if (env === 'enumerate') {
      html = `<ol>${renderListItems(body, store)}</ol>`;
    } else if (env === 'center') {
      html = `<div class="tex-center">${wrapParagraphs(renderInlineHtml(body.trim()), store, true)}</div>`;
    } else {
      html = `<blockquote class="tex-quote">${wrapParagraphs(renderInlineHtml(body.trim()), store, true)}</blockquote>`;
    }
    return `\n\n${store.addBlock(html)}\n\n`;
  };

  let prev = '';
  let guard = 0;
  while (result !== prev && guard < 15) {
    prev = result;
    guard++;
    result = result.replace(innermostRegex, (_m, env: string, body: string) =>
      buildEnvBlock(env, body)
    );
  }

  result = result.replace(fallbackRegex, (_m, env: string, body: string) =>
    buildEnvBlock(env, body)
  );

  return result;
}

/**
 * Restores all nested placeholder tokens (blocks may contain inline or nested block tokens).
 */
function restoreTokens(html: string, store: TokenStore): string {
  const escapedInline = store.inlinePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedBlock = store.blockPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedSuffix = store.suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenRegex = new RegExp(`(?:${escapedInline}|${escapedBlock})(\\d+)${escapedSuffix}`, 'g');

  let out = html;
  let guard = 0;
  while (guard < 20 && tokenRegex.test(out)) {
    guard++;
    tokenRegex.lastIndex = 0;
    out = out.replace(tokenRegex, (_m, idxStr: string) => {
      const idx = Number(idxStr);
      return store.items[idx] ?? '';
    });
  }
  return out;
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
  const store = createTokenStore();

  // Step 1: Extract verbatim, \url, \href, \includegraphics, \t/\texttt, and math into randomized tokens
  let text = extractProtectedSegments(normalized, store, options);

  // Step 2: Escape ALL remaining raw text for strict XSS safety BEFORE macro/HTML expansion
  text = escapeHtml(text);

  // Step 3: Expand block environments (itemize, enumerate, center, quote) & \epigraph into block tokens
  text = expandEnvironments(text, store);
  text = expandEpigraphs(text, store);

  // Step 4: Expand remaining inline macros & Polygon typographic sequences
  text = renderInlineHtml(text);

  // Step 5: Wrap paragraphs cleanly (never wrapping block tokens inside <p>)
  let html = wrapParagraphs(text, store, false);

  // Step 6: Recursively restore all inline & block tokens
  html = restoreTokens(html, store);

  return html;
}

/**
 * Validates that a Polygon problem name is a single line (no CR, LF, U+2028, or U+2029).
 * Matches `@pyp/core`'s `isValidStatementName` and Polygon API requirements.
 */
export function validateStatementName(
  name: string
): { valid: boolean; reason?: 'empty' | 'multiline' } {
  if (!name.trim()) {
    return { valid: false, reason: 'empty' };
  }
  if (/[\r\n\u2028\u2029]/.test(name)) {
    return { valid: false, reason: 'multiline' };
  }
  return { valid: true };
}
