import { Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEditor } from '../context/EditorContext';
import { EventList } from '../components/EventList';
import { PageHeader } from '../components/ui';

export function WorkPage() {
  const { t } = useApp();
  const ed = useEditor();
  const add = <button className="btn-primary" onClick={() => ed.newEvent('meeting')}><Plus size={16} />{t('newWork')}</button>;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t('workTitle')} sub={t('workSub')} actions={add} />
      <EventList categories={['meeting', 'academic']} showUniversity emptyAction={add} />
    </div>
  );
}

export function PersonalPage() {
  const { t } = useApp();
  const ed = useEditor();
  const add = <button className="btn-primary !bg-cat-personal hover:!opacity-90" onClick={() => ed.newEvent('personal')}><Plus size={16} />{t('newPersonal')}</button>;
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 rounded-2xl border-s-4 border-cat-personal bg-emerald-50/60 p-4 dark:bg-emerald-950/20">
        <PageHeader title={t('personalTitle')} sub={t('personalSub')} actions={add} />
      </div>
      <EventList categories={['personal']} emptyAction={add} />
    </div>
  );
}
