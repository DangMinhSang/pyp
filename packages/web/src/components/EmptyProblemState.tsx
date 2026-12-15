import React, { useState } from 'react';
import { ArrowRight, FolderOpen, Hash } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';

export function EmptyProblemState() {
  const { selectProblem, setActiveTab } = useApp();
  const { t } = useI18n();
  const [inputId, setInputId] = useState('');

  const handleOpen = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(inputId.trim());
    if (Number.isInteger(n) && n > 0) {
      selectProblem(n);
    }
  };

  return (
    <div className="max-w-lg mx-auto my-12 p-8 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 text-center shadow-sm">
      <div className="w-12 h-12 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-4">
        <Hash className="w-6 h-6" />
      </div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 mb-1.5">
        {t('common.selectProblemFirst')}
      </h3>
      <p className="text-xs text-slate-500 dark:text-zinc-400 mb-5">
        {t('problems.openByIdPlaceholder')}
      </p>

      <form onSubmit={handleOpen} className="flex items-center gap-2 mb-4">
        <input
          type="number"
          min={1}
          value={inputId}
          onChange={(e) => setInputId(e.target.value)}
          placeholder={t('problems.openByIdPlaceholder')}
          className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
        >
          {t('problems.openById')}
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <button
        type="button"
        onClick={() => setActiveTab('dashboard')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
      >
        <FolderOpen className="w-3.5 h-3.5" />
        {t('problems.list')}
      </button>
    </div>
  );
}
