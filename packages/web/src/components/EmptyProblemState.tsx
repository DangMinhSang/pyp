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
    <div className="max-w-xl mx-auto my-12 p-8 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-center shadow-sm dark:shadow-none">
      <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-5">
        <Hash className="w-7 h-7" />
      </div>
      <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-2">
        {t('common.selectProblemFirst')}
      </h3>
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
        {t('problems.openByIdPlaceholder')}
      </p>

      <form onSubmit={handleOpen} className="flex items-center gap-2.5 mb-5">
        <input
          type="number"
          min={1}
          value={inputId}
          onChange={(e) => setInputId(e.target.value)}
          placeholder={t('problems.openByIdPlaceholder')}
          className="flex-1 h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors shadow-sm"
        >
          <span>{t('problems.openById')}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <button
        type="button"
        onClick={() => setActiveTab('dashboard')}
        className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
      >
        <FolderOpen className="w-4 h-4" />
        <span>{t('problems.list')}</span>
      </button>
    </div>
  );
}
