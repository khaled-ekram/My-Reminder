import type React from 'react';
import { useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, MapPin, Phone, Mail, Globe, User, Building2, X } from 'lucide-react';
import { z } from 'zod';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { useAsync } from '../lib/useAsync';
import { supabase, errMsg } from '../lib/supabase';
import { PageHeader, EmptyState, Modal, Field, SampleBadge } from '../components/ui';
import type { University } from '../lib/types';

const schema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().max(200).refine((v) => !v || /^\S+@\S+\.\S+$/.test(v)),
  website: z.string().trim().max(300).refine((v) => !v || /^https?:\/\/\S+$/i.test(v)),
});

export function UniversitiesPage() {
  const app = useApp();
  const { t, universities, faculties, departments, version } = app;
  const ed = useEditor();
  const [edit, setEdit] = useState<Partial<University> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newFac, setNewFac] = useState<Record<string, string>>({});
  const [newDep, setNewDep] = useState<Record<string, string>>({});

  const { data: counts } = useAsync(async () => {
    const { data } = await supabase.from('events').select('university_id').eq('category', 'lecture').gte('start_at', new Date().toISOString()).neq('status', 'cancelled').not('university_id', 'is', null);
    const m: Record<string, number> = {};
    for (const r of data ?? []) m[r.university_id!] = (m[r.university_id!] ?? 0) + 1;
    return m;
  }, [version, universities.length]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const r = schema.safeParse({ name: edit?.name ?? '', email: edit?.email ?? '', website: edit?.website ?? '' });
    if (!r.success) { setErr(r.error.issues[0].path[0] === 'name' ? t('required') : r.error.issues[0].path[0] === 'email' ? t('u_email') + ' ✗' : t('errLink')); return; }
    setBusy(true); setErr(null);
    const clean = (v?: string | null) => (v?.trim() ? v.trim() : null);
    const row = { name: edit!.name!.trim(), campus: clean(edit!.campus), address: clean(edit!.address), phone: clean(edit!.phone), email: clean(edit!.email), website: clean(edit!.website), contact_person: clean(edit!.contact_person), notes: clean(edit!.notes) };
    const { error } = edit!.id ? await supabase.from('universities').update(row).eq('id', edit!.id) : await supabase.from('universities').insert(row);
    setBusy(false);
    if (error) { setErr(errMsg(error, t('errorGeneric'))); return; }
    app.toast(t('saved')); await app.reloadAcademic(); app.bump(); setEdit(null);
  }

  async function run(p: PromiseLike<{ error: unknown }>) {
    const { error } = await p;
    if (error) app.toast(errMsg(error, t('errorGeneric')), 'error');
    else { await app.reloadAcademic(); }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t('universities')} actions={<button className="btn-primary" onClick={() => setEdit({})} data-testid="add-university"><Plus size={16} />{t('addUniversity')}</button>} />
      {universities.length === 0 ? <EmptyState text={t('noUniversitiesYet')} action={<button className="btn-outline btn-sm" onClick={() => setEdit({})}>{t('addUniversity')}</button>} /> : (
        <div className="stagger grid gap-4 md:grid-cols-2">
          {universities.map((u, i) => (
            <div key={u.id} style={{ '--i': i } as React.CSSProperties} className="card p-5" data-testid="university-card">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-gold-400"><Building2 size={20} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-navy-900 dark:text-white">{u.name}</h3>{u.is_sample && <SampleBadge />}</div>
                  {u.campus && <div className="text-sm muted">{u.campus}</div>}
                  <div className="mt-1 text-xs font-medium text-cat-lecture">{t('lecturesCount', { n: counts?.[u.id] ?? 0 })}</div>
                </div>
                <button className="btn-ghost !p-1.5" onClick={() => setEdit(u)} aria-label={t('edit')}><Pencil size={15} /></button>
                <button className="btn-ghost !p-1.5 !text-red-600" aria-label={t('delete')} onClick={async () => {
                  if (await ed.confirm(t('confirmDeleteUni'), true)) { await run(supabase.from('universities').delete().eq('id', u.id)); app.toast(t('deleted')); app.bump(); }
                }}><Trash2 size={15} /></button>
              </div>
              <div className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                {u.address && <div className="flex gap-2"><MapPin size={14} className="mt-0.5 shrink-0" />{u.address}</div>}
                {u.phone && <div className="flex gap-2"><Phone size={14} className="mt-0.5" /><a href={`tel:${u.phone}`} dir="ltr">{u.phone}</a></div>}
                {u.email && <div className="flex gap-2"><Mail size={14} className="mt-0.5" /><a href={`mailto:${u.email}`} dir="ltr">{u.email}</a></div>}
                {u.website && <div className="flex gap-2"><Globe size={14} className="mt-0.5" /><a href={u.website} target="_blank" rel="noopener noreferrer" dir="ltr" className="truncate underline">{u.website}</a></div>}
                {u.contact_person && <div className="flex gap-2"><User size={14} className="mt-0.5" />{u.contact_person}</div>}
                {u.notes && <p className="whitespace-pre-wrap text-xs muted">{u.notes}</p>}
              </div>
              {/* faculties & departments */}
              <div className="mt-4 border-t border-slate-100 pt-3 dark:border-navy-800">
                <div className="label">{t('faculties')} / {t('departments')}</div>
                <ul className="space-y-2">
                  {faculties.filter((f) => f.university_id === u.id).map((f) => (
                    <li key={f.id} className="rounded-lg bg-slate-50 p-2 dark:bg-navy-950/50">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <span className="flex-1">{f.name}</span>
                        <button className="text-slate-400 hover:text-red-600" aria-label={t('delete')} onClick={async () => { if (await ed.confirm(t('confirmDelete'), true)) run(supabase.from('faculties').delete().eq('id', f.id)); }}><X size={14} /></button>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {departments.filter((d) => d.faculty_id === f.id).map((d) => (
                          <span key={d.id} className="chip bg-white text-slate-600 dark:bg-navy-800 dark:text-slate-300">{d.name}
                            <button aria-label={t('delete')} onClick={async () => { if (await ed.confirm(t('confirmDelete'), true)) run(supabase.from('departments').delete().eq('id', d.id)); }}><X size={11} /></button>
                          </span>
                        ))}
                        <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); const n = newDep[f.id]?.trim(); if (n) { run(supabase.from('departments').insert({ faculty_id: f.id, name: n.slice(0, 200) })); setNewDep({ ...newDep, [f.id]: '' }); } }}>
                          <input className="input !w-32 !px-2 !py-0.5 !text-xs" placeholder={t('addDepartment')} value={newDep[f.id] ?? ''} onChange={(e) => setNewDep({ ...newDep, [f.id]: e.target.value })} />
                        </form>
                      </div>
                    </li>
                  ))}
                </ul>
                <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = newFac[u.id]?.trim(); if (n) { run(supabase.from('faculties').insert({ university_id: u.id, name: n.slice(0, 200) })); setNewFac({ ...newFac, [u.id]: '' }); } }}>
                  <input className="input !py-1.5" placeholder={t('addFaculty')} value={newFac[u.id] ?? ''} onChange={(e) => setNewFac({ ...newFac, [u.id]: e.target.value })} data-testid="faculty-input" />
                  <button className="btn-outline btn-sm" type="submit"><Plus size={14} /></button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('editUniversity') : t('addUniversity')}>
        {edit && (
          <form onSubmit={save} className="space-y-3" noValidate data-testid="university-form">
            <Field label={t('u_name')}><input className="input" value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={200} autoFocus name="uni-name" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('u_campus')}><input className="input" value={edit.campus ?? ''} onChange={(e) => setEdit({ ...edit, campus: e.target.value })} maxLength={200} /></Field>
              <Field label={t('u_contact')}><input className="input" value={edit.contact_person ?? ''} onChange={(e) => setEdit({ ...edit, contact_person: e.target.value })} maxLength={200} /></Field>
              <Field label={t('u_phone')}><input className="input" dir="ltr" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} maxLength={60} /></Field>
              <Field label={t('u_email')}><input className="input" dir="ltr" type="email" value={edit.email ?? ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} maxLength={200} /></Field>
            </div>
            <Field label={t('u_address')}><input className="input" value={edit.address ?? ''} onChange={(e) => setEdit({ ...edit, address: e.target.value })} maxLength={500} /></Field>
            <Field label={t('u_website')}><input className="input" dir="ltr" placeholder="https://" value={edit.website ?? ''} onChange={(e) => setEdit({ ...edit, website: e.target.value })} maxLength={300} /></Field>
            <Field label={t('f_notes')}><textarea className="input min-h-16" value={edit.notes ?? ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} maxLength={4000} /></Field>
            {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
            <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>{t('cancel')}</button><button className="btn-primary" disabled={busy} data-testid="save-university">{busy ? t('saving') : t('save')}</button></div>
          </form>
        )}
      </Modal>
    </div>
  );
}
