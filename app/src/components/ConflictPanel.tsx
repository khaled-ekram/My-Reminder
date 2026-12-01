import { AlertTriangle, MapPin } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CheckResult } from '../lib/conflictCheck';
import { fmtDate, fmtRange, fmtWeekdayShort } from '../lib/time';
import type { Slot } from '../lib/conflicts';

export function ConflictPanel({ result, onUseSlot, onSaveAnyway, busy }: {
  result: CheckResult; onUseSlot?: (s: Slot) => void; onSaveAnyway: () => void; busy?: boolean;
}) {
  const { t, fmt, uniName } = useApp();
  return (
    <div className="attention mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm dark:border-red-900 dark:bg-red-950/40" role="alert" data-testid="conflict-panel">
      <div className="mb-2 flex items-center gap-2 font-semibold text-red-700 dark:text-red-300">
        <AlertTriangle size={18} /> {t('conflictTitle')}
      </div>
      <ul className="space-y-2">
        {result.conflicts.map((c, i) => (
          <li key={c.event.id + i} className="rounded-lg bg-white/70 p-2 dark:bg-navy-900/60">
            <div className="text-xs text-red-700 dark:text-red-300">
              {c.kind === 'overlap' ? t('conflictOverlap') : t('conflictTravel', { gap: c.gapMin ?? 0 })}
            </div>
            <div className="font-medium text-navy-900 dark:text-white">{c.event.title}</div>
            <div className="text-xs muted">
              {fmtDate(c.event.start_at, fmt)} · {fmtRange(c.event.start_at, c.event.end_at, fmt)}
              {(c.event.university_id || c.event.organization || c.event.location) && (
                <span className="ms-1 inline-flex items-center gap-0.5"><MapPin size={11} />{uniName(c.event.university_id) || c.event.organization || c.event.location}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {onUseSlot && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs font-semibold text-navy-800 dark:text-slate-200">{t('suggested')}</div>
          {result.suggestions.length === 0 ? <div className="text-xs muted">{t('noSuggestions')}</div> : (
            <div className="flex flex-wrap gap-2">
              {result.suggestions.map((s) => (
                <button key={s.start.toISOString()} type="button" className="btn-outline btn-sm" onClick={() => onUseSlot(s)}>
                  {fmtWeekdayShort(s.start, fmt)} · {fmtRange(s.start.toISOString(), s.end.toISOString(), fmt)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-xs muted">{t('conflictNote')}</p>
      <div className="mt-3 flex justify-end">
        <button type="button" className="btn-danger btn-sm" onClick={onSaveAnyway} disabled={busy} data-testid="save-anyway">{t('saveAnyway')}</button>
      </div>
    </div>
  );
}
