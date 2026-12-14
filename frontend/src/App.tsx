import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './hooks/useAppContext';
import { AppShell } from './layouts/AppShell';
import { LoadingState } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { AnalystDashboardPage } from './pages/AnalystDashboardPage';
import { ManagerDashboardPage } from './pages/ManagerDashboardPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ProblemsPage } from './pages/ProblemsPage';
import { PrioritizationPage } from './pages/PrioritizationPage';
import { DecisionDetailPage, DecisionsPage } from './pages/DecisionsPage';
import { ExperimentsPage } from './pages/ExperimentsPage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { SettingsPage } from './pages/SettingsPage';

function AppRoutes() {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] p-6">
        <div className="w-full max-w-md">
          <LoadingState message="Restoring secure session..." />
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const roleHome = user.role === 'PRODUCT_MANAGER' ? '/manager' : '/analyst';

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Navigate to={roleHome} replace />} />
        <Route
          path="/analyst"
          element={user.role === 'ANALYST' ? <AnalystDashboardPage /> : <Navigate to="/manager" replace />}
        />
        <Route
          path="/manager"
          element={user.role === 'PRODUCT_MANAGER' ? <ManagerDashboardPage /> : <Navigate to="/analyst" replace />}
        />
        <Route path="/recommendations" element={<RecommendationsPage />} />
        <Route path="/feedback" element={<FeedbackPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/problems" element={<ProblemsPage />} />
        <Route path="/prioritization" element={<PrioritizationPage />} />
        <Route path="/decisions" element={<DecisionsPage />} />
        <Route path="/decisions/:id" element={<DecisionDetailPage />} />
        <Route path="/experiments" element={<ExperimentsPage />} />
        <Route path="/data-sources" element={<DataSourcesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to={roleHome} replace />} />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppRoutes />
      </AppProvider>
    </BrowserRouter>
  );
}
