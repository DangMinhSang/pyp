import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';

export function EmptyProblemState() {
  const { selectProblem, setActiveTab } = useApp();
  const { t } = useI18n();
  const [inputId, setInputId] = useState('');

  const handleOpen = (event: React.FormEvent) => {
    event.preventDefault();
    const problemId = Number(inputId.trim());
    if (Number.isSafeInteger(problemId) && problemId > 0) selectProblem(problemId);
  };

  return (
    <section className="mx-auto max-w-md py-16">
      <h2 className="text-base font-semibold">{t('common.selectProblemFirst')}</h2>
      <p className="text-muted mb-5 mt-2 text-sm">{t('problems.openByIdPlaceholder')}</p>
      <form onSubmit={handleOpen} className="flex items-center gap-2">
        <input type="number" min={1} step={1} required value={inputId} onChange={(event) => setInputId(event.target.value)}
          aria-label={t('problems.problemId')} placeholder={t('problems.openByIdPlaceholder')} className="input font-mono" />
        <button type="submit" className="btn btn-primary" aria-label={t('problems.openProblem')}>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
      <button type="button" onClick={() => setActiveTab('dashboard')} className="text-accent mt-4 text-sm hover:underline">
        {t('problems.list')}
      </button>
    </section>
  );
}
