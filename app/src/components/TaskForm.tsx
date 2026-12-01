import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { useApp } from '../context/AppContext';
import { Field } from './ui';
import { supabase, errMsg } from '../lib/supabase';
import type { Priority, Task } from '../lib/types';

const schema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000),
  due_date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
});

export function TaskForm({ task, defaultDate, onDone, onCancel }: { task?: Task | null; defaultDate?: string; onDone: () => void; onCancel: () => void }) {
  const app = useApp();
  const { t } = app;
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [due, setDue] = useState(task?.due_date ?? defaultDate ?? '');
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'normal');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = schema.safeParse({ title, description, due_date: due });
    if (!r.success) { setErr(t('errTitle')); return; }
    setBusy(true); setErr(null);
    const row = { title: title.trim(), description: description.trim() || null, due_date: due || null, priority };
    const { error } = task ? await supabase.from('tasks').update(row).eq('id', task.id) : await supabase.from('tasks').insert(row);
    setBusy(false);
    if (error) { setErr(errMsg(error, t('errorGeneric'))); return; }
    app.toast(t('saved')); app.bump(); onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate data-testid="task-form">
      <Field label={t('f_title')}><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus name="task-title" /></Field>
      <Field label={t('f_description')}><textarea className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('t_due')}><input type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <Field label={t('f_priority')}>
          <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            {(['low', 'normal', 'high', 'urgent'] as const).map((p) => <option key={p} value={p}>{t(`pr_${p}`)}</option>)}
          </select>
        </Field>
      </div>
      {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>{t('cancel')}</button>
        <button type="submit" className="btn-primary" disabled={busy} data-testid="save-task">{busy ? t('saving') : t('save')}</button>
      </div>
    </form>
  );
}
