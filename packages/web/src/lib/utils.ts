export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimestamp(epochSeconds: number | undefined): string {
  if (!epochSeconds) return '—';
  try {
    return new Date(epochSeconds * 1000).toLocaleString();
  } catch {
    return String(epochSeconds);
  }
}

export function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      resolve();
    } catch (err) {
      reject(err);
    }
  });
}

export const STANDARD_CHECKERS: Array<{ id: string; label: string; desc: string }> = [
  { id: 'std::ncmp.cpp', label: 'std::ncmp.cpp', desc: 'Single or sequence of 64-bit signed integers' },
  { id: 'std::wcmp.cpp', label: 'std::wcmp.cpp', desc: 'Sequence of tokens (words), ignoring whitespace' },
  { id: 'std::lcmp.cpp', label: 'std::lcmp.cpp', desc: 'Lines as sequences of tokens' },
  { id: 'std::fcmp.cpp', label: 'std::fcmp.cpp', desc: 'Exact lines comparison (including whitespace)' },
  { id: 'std::hcmp.cpp', label: 'std::hcmp.cpp', desc: 'Single huge integer (arbitrary precision)' },
  { id: 'std::icmp.cpp', label: 'std::icmp.cpp', desc: 'Single 32-bit signed integer' },
  { id: 'std::nyesno.cpp', label: 'std::nyesno.cpp', desc: 'Multiple YES/NO (case-insensitive)' },
  { id: 'std::yesno.cpp', label: 'std::yesno.cpp', desc: 'Single YES/NO (case-insensitive)' },
  { id: 'std::rcmp4.cpp', label: 'std::rcmp4.cpp', desc: 'Double sequence, max abs/rel error 1e-4' },
  { id: 'std::rcmp6.cpp', label: 'std::rcmp6.cpp', desc: 'Double sequence, max abs/rel error 1e-6' },
  { id: 'std::rcmp9.cpp', label: 'std::rcmp9.cpp', desc: 'Double sequence, max abs/rel error 1e-9' },
  { id: 'std::rncmp.cpp', label: 'std::rncmp.cpp', desc: 'Double sequence, max abs error 1.5e-5' },
  { id: 'std::dcmp.cpp', label: 'std::dcmp.cpp', desc: 'Single double, max abs/rel error 1e-6' },
  { id: 'std::acmp.cpp', label: 'std::acmp.cpp', desc: 'Single double, max abs error 1.5e-6' },
  { id: 'std::pointscmp.cpp', label: 'std::pointscmp.cpp', desc: 'Compare points returned by solution' },
  { id: 'std::caseicmp.cpp', label: 'std::caseicmp.cpp', desc: 'Multi-case single integer (Case #k:)' },
  { id: 'std::casencmp.cpp', label: 'std::casencmp.cpp', desc: 'Multi-case integer sequences (Case #k:)' },
  { id: 'std::casewcmp.cpp', label: 'std::casewcmp.cpp', desc: 'Multi-case token sequences (Case #k:)' },
  { id: 'std::uncmp.cpp', label: 'std::uncmp.cpp', desc: 'Unordered sequence of 64-bit integers' },
];

export const SOLUTION_TAGS: Array<{
  tag: string;
  label: string;
  shortDesc: string;
  color: string;
}> = [
  {
    tag: 'MA',
    label: 'MAIN',
    shortDesc: 'Main correct solution',
    color: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  },
  {
    tag: 'OK',
    label: 'OK / AC',
    shortDesc: 'Accepted (Correct)',
    color: 'bg-green-500/15 text-green-700 dark:text-green-300 border-green-500/35',
  },
  {
    tag: 'RJ',
    label: 'RJ',
    shortDesc: 'Rejected (Incorrect)',
    color: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
  },
  {
    tag: 'TL',
    label: 'TLE',
    shortDesc: 'Time Limit Exceeded',
    color: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  },
  {
    tag: 'TO',
    label: 'TL/OK',
    shortDesc: 'Time Limit Exceeded or Accepted',
    color: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-300 border-yellow-500/35',
  },
  {
    tag: 'TM',
    label: 'TL/ML',
    shortDesc: 'Time Limit Exceeded or Memory Limit Exceeded',
    color: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  },
  {
    tag: 'WA',
    label: 'WA',
    shortDesc: 'Wrong Answer',
    color: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35',
  },
  {
    tag: 'PE',
    label: 'PE',
    shortDesc: 'Presentation Error',
    color: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35',
  },
  {
    tag: 'ML',
    label: 'MLE',
    shortDesc: 'Memory Limit Exceeded',
    color: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/35',
  },
  {
    tag: 'RE',
    label: 'RE',
    shortDesc: 'Runtime Error',
    color: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/35',
  },
  {
    tag: 'NR',
    label: 'NR',
    shortDesc: 'Do Not Run',
    color: 'bg-neutral-500/15 text-neutral-700 dark:text-neutral-300 border-neutral-500/35',
  },
];

/** Official tags permitted for problem.editSolutionExtraTags (excludes MA). */
export const SOLUTION_EXTRA_TAGS = SOLUTION_TAGS.filter((item) => item.tag !== 'MA');

export const COMMON_SOURCE_TYPES = [
  'cpp.gcc14-64-msys2-g++23',
  'cpp.g++17',
  'cpp.gcc11-64-winlibs-g++20',
  'cpp.ms2017',
  'python.3',
  'python.pypy3-64',
  'java21',
  'java11',
  'rust',
  'go',
  'kotlin19',
  'pas.fpc',
];

export const QUICK_STATEMENT_LANGUAGES = [
  'vietnamese',
  'english',
  'chinese',
  'japanese',
  'russian',
] as const;

export function getMethodName(spec: { method?: string; name?: string }): string {
  return spec.method || spec.name || '';
}

export function getMethodParams<T = unknown>(spec: {
  parameters?: readonly T[];
  params?: readonly T[];
}): readonly T[] {
  return spec.parameters || spec.params || [];
}

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function buildCurlCommand(
  method: string,
  params: Record<string, unknown>,
  profile?: string,
  attachment?: { fieldName: string; fileName: string }
): string {
  const origin =
    typeof window !== 'undefined' &&
    window.location?.origin &&
    /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin
      : 'http://localhost:3847';
  const encodedMethod = encodeURIComponent(method);

  if (attachment) {
    const lines = [
      `curl -X POST "${origin}/api/polygon/upload/${encodedMethod}" \\`,
      `  -F ${shellSingleQuote(`${attachment.fieldName}=@${attachment.fileName}`)} \\`,
    ];
    if (profile) {
      lines.push(`  -F ${shellSingleQuote(`profile=${profile}`)} \\`);
    }
    const entries = Object.entries(params).filter(([k]) => k !== attachment.fieldName);
    for (const [k, v] of entries) {
      if (v === undefined || v === null) continue;
      lines.push(`  -F ${shellSingleQuote(`${k}=${String(v)}`)} \\`);
    }
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = last.replace(/ \\$/, '');
    return lines.join('\n');
  }

  const payload = JSON.stringify({ ...(profile ? { profile } : {}), params }, null, 2);
  return `curl -X POST "${origin}/api/polygon/call/${encodedMethod}" \\\n  -H "Content-Type: application/json" \\\n  -d ${shellSingleQuote(payload)}`;
}
