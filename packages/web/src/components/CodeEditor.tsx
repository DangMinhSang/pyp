import React, { useMemo, useRef } from 'react';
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
  id?: string;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
  onFocus?: () => void;
}

export function CodeEditor({
  value,
  onChange,
  readOnly = false,
  placeholder,
  minHeight = '280px',
  label,
  className,
  id,
  textareaRef,
  onFocus,
}: CodeEditorProps) {
  const [copied, setCopied] = React.useState(false);
  const gutterRef = useRef<HTMLDivElement>(null);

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
  const lineNumbers = useMemo(() => {
    const count = Math.min(lineCount, 5000);
    return Array.from({ length: count }, (_, i) => i + 1).join('\n');
  }, [lineCount]);

  return (
    <div
      className={cn(
        'rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden flex flex-col',
        className
      )}
    >
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-mono font-medium truncate">{label || 'Code'}</span>
          <span className="text-slate-400 dark:text-slate-500 font-mono shrink-0">
            {lineCount} lines
          </span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium transition-colors"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      <div className="flex flex-1 min-h-0 relative" style={{ minHeight }}>
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-[3.25rem] select-none overflow-hidden py-3 pr-3 pl-2 text-right font-mono text-sm leading-6 text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900/70 border-r border-slate-200 dark:border-slate-800 whitespace-pre"
        >
          {lineNumbers}
        </div>
        <textarea
          id={id}
          ref={textareaRef}
          aria-label={label || 'Code'}
          onFocus={onFocus}
          wrap="off"
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          onKeyDown={handleKeyDown}
          onScroll={(e) => {
            if (gutterRef.current) {
              gutterRef.current.scrollTop = e.currentTarget.scrollTop;
            }
          }}
          readOnly={readOnly}
          spellCheck={false}
          placeholder={placeholder}
          style={{ minHeight }}
          className="ml-[3.25rem] min-w-0 w-full flex-1 overflow-auto py-3 px-3.5 font-mono text-sm leading-6 bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-y"
        />
      </div>
    </div>
  );
}
