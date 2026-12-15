import React from 'react';
import { Check, Copy } from 'lucide-react';
import { cn, copyToClipboard } from '../lib/utils';

interface CodeEditorProps {
  value: string;
  onChange?: (next: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  minHeight?: string;
  label?: string;
  className?: string;
}

export function CodeEditor({
  value,
  onChange,
  readOnly = false,
  placeholder,
  minHeight = '260px',
  label,
  className,
}: CodeEditorProps) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await copyToClipboard(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly || !onChange) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(updated);
      window.requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const lineCount = Math.max(1, value.split('\n').length);

  return (
    <div
      className={cn(
        'rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 overflow-hidden flex flex-col',
        className
      )}
    >
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-100/80 dark:bg-zinc-900/90 text-[11px] text-slate-500 dark:text-zinc-400">
        <span className="font-mono truncate">{label || `${lineCount} lines`}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        onKeyDown={handleKeyDown}
        readOnly={readOnly}
        spellCheck={false}
        placeholder={placeholder}
        style={{ minHeight }}
        className="w-full flex-1 p-3 font-mono text-xs leading-5 bg-transparent text-slate-900 dark:text-zinc-100 focus:outline-none resize-y"
      />
    </div>
  );
}
