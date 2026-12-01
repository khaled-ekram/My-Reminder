import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, HashRouter, Route, Routes, Navigate } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { EditorProvider } from './context/EditorContext';
import { Layout } from './components/Layout';
import { Spinner, Toasts } from './components/ui';
import { AuthPage } from './pages/Auth';
import { Dashboard } from './pages/Dashboard';
import { registerSW } from './lib/push';

const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const AcademicPage = lazy(() => import('./pages/Academic').then((m) => ({ default: m.AcademicPage })));
const UniversitiesPage = lazy(() => import('./pages/Universities').then((m) => ({ default: m.UniversitiesPage })));
const WorkPage = lazy(() => import('./pages/WorkPersonal').then((m) => ({ default: m.WorkPage })));
const PersonalPage = lazy(() => import('./pages/WorkPersonal').then((m) => ({ default: m.PersonalPage })));
const TasksPage = lazy(() => import('./pages/Tasks').then((m) => ({ default: m.TasksPage })));
const NotificationsPage = lazy(() => import('./pages/Notifications').then((m) => ({ default: m.NotificationsPage })));
const ReportsPage = lazy(() => import('./pages/Reports').then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })));
const SearchPage = lazy(() => import('./pages/Search').then((m) => ({ default: m.SearchPage })));

function Shell() {
  const { session, authReady, profile } = useApp();
  useEffect(() => { registerSW(); }, []);
  const recovery = new URLSearchParams(window.location.search).has('recovery') || window.location.hash.includes('type=recovery');
  if (!authReady) return <Spinner />;
  if (!session) return <><AuthPage /><Toasts /></>;
  if (recovery) return <AuthPage recovery />;
  if (!profile) return <Spinner />;
  return (
    <EditorProvider>
      <Layout>
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/academic" element={<AcademicPage />} />
            <Route path="/universities" element={<UniversitiesPage />} />
            <Route path="/work" element={<WorkPage />} />
            <Route path="/personal" element={<PersonalPage />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
    </EditorProvider>
  );
}

// Opened as a local file (single-file export) there is no server to route paths, so use #/ URLs.
const Router = window.location.protocol === 'file:' ? HashRouter : BrowserRouter;

export default function App() {
  return (
    <Router>
      <AppProvider><Shell /></AppProvider>
    </Router>
  );
}
