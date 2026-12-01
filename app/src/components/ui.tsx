import { useEffect, type ReactNode } from 'react';
import { X, Loader2, AlertTriangle, Inbox } from 'lucide-react';
import clsx from 'clsx';
import { useApp } from '../context/AppContext';
import type { Category, EventRow, Priority, Status } from '../lib/types';

export const CAT_COLOR: Record<Category, string> = {
  lecture: '#2563eb', academic: '#7c3aed', meeting: '#ea580c', personal: '#16a34a',
};
export const URGENT_COLOR = '#dc2626';
export function eventColor(e: Pick<EventRow, 'category' | 'priority'>) {
  return e.priority === 'urgent' || e.priority === 'high' ? URGENT_COLOR : CAT_COLOR[e.category];
}

export function Modal({ open, onClose, title, children, wide, footer }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode;
}) {
  const { t } = useApp();
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop fixed inset-0 z-50 flex items-end justify-center bg-navy-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={clsx('modal-panel flex max-h-[94vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl dark:bg-navy-900', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-navy-700">
          <h2 className="text-base font-semibold text-navy-900 dark:text-white">{title}</h2>
          <button className="btn-ghost btn-sm !p-1.5" onClick={onClose} aria-label={t('close')}><X size={18} /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-navy-700">{footer}</div>}
      </div>
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  const { t } = useApp();
  return (
    <div className="space-y-3 py-4" role="status" aria-live="polite">
      <span className="sr-only">{label ?? t('loading')}</span>
      <div className="skeleton h-16" />
      <div className="skeleton h-16 opacity-80" />
      <div className="skeleton h-16 opacity-60" />
      <div className="flex items-center justify-center gap-2 pt-1 text-xs muted" style={{ animation: 'fade-in .2s ease-out .6s both' }}>
        <Loader2 className="animate-spin" size={14} /> {label ?? t('loading')}
      </div>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { t } = useApp();
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-red-600" role="alert">
      <AlertTriangle size={22} />
      <p>{message ?? t('errorGeneric')}</p>
      {onRetry && <button className="btn-outline btn-sm" onClick={onRetry}>{t('retry')}</button>}
    </div>
  );
}

export function EmptyState({ text, action }: { text?: string; action?: ReactNode }) {
  const { t } = useApp();
  return (
    <div className="page-enter flex flex-col items-center gap-3 py-10 text-center text-sm muted">
      <Inbox size={26} className="text-slate-300 dark:text-navy-600" />
      <p>{text ?? t('empty')}</p>
      {action}
    </div>
  );
}

export function Field({ label, children, className, hint }: { label: string; children: ReactNode; className?: string; hint?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] muted">{hint}</span>}
    </label>
  );
}

export function CategoryBadge({ category }: { category: Category | 'task' }) {
  const { t } = useApp();
  const color = category === 'task' ? '#64748b' : CAT_COLOR[category];
  return <span className="chip" style={{ background: color + '1a', color }}>{t(`cat_${category}` as never)}</span>;
}

const STATUS_STYLE: Record<Status, string> = {
  scheduled: 'bg-navy-50 text-navy-700 dark:bg-navy-800 dark:text-navy-100',
  completed: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  postponed: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  cancelled: 'bg-slate-100 text-slate-500 line-through dark:bg-navy-800 dark:text-slate-400',
};
export function StatusBadge({ status }: { status: Status }) {
  const { t } = useApp();
  return <span className={clsx('chip', STATUS_STYLE[status])}>{t(`st_${status}` as never)}</span>;
}

const PR_STYLE: Record<Priority, string> = {
  low: 'bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-slate-300',
  normal: 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  high: 'bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300',
  urgent: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300',
};
export function PriorityBadge({ priority }: { priority: Priority }) {
  const { t } = useApp();
  return <span className={clsx('chip', PR_STYLE[priority])}>{t(`pr_${priority}` as never)}</span>;
}

export function SampleBadge() {
  const { t } = useApp();
  return <span className="chip bg-gold-300/30 text-gold-600">{t('sample')}</span>;
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
      {toasts.map((x) => (
        <div key={x.id} className={clsx('toast-enter pointer-events-auto rounded-xl px-4 py-2.5 text-sm shadow-lg',
          x.kind === 'error' ? 'bg-red-600 text-white' : x.kind === 'info' ? 'bg-navy-800 text-white' : 'bg-emerald-600 text-white')}>
          {x.text}
        </div>
      ))}
    </div>
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="page-title">{title}</h1>
        {sub && <p className="mt-1 text-sm muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div className="mb-4 inline-flex rounded-xl bg-slate-100 p-1 dark:bg-navy-800" role="tablist">
      {items.map((i) => (
        <button key={i.value} role="tab" aria-selected={value === i.value} onClick={() => onChange(i.value)}
          className={clsx('rounded-lg px-3 py-1.5 text-sm font-medium transition-all duration-200 ease-out', value === i.value ? 'bg-white text-navy-900 shadow-sm dark:bg-navy-600 dark:text-white' : 'text-slate-500 hover:text-navy-800 dark:text-slate-400')}>
          {i.label}
        </button>
      ))}
    </div>
  );
}
