import { Navigate, Route, Routes } from 'react-router-dom';
import { api as defaultApi } from './api';
import type { AgriApi } from './api/types';
import { Layout } from './components/Layout';
import { ApiProvider } from './context/ApiProvider';
import { StatusProvider } from './context/StatusProvider';
import { AlertsPage } from './pages/AlertsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DevicesPage } from './pages/DevicesPage';
import { FieldDetailPage } from './pages/FieldDetailPage';
import { FieldsPage } from './pages/FieldsPage';
import { IrrigationPage } from './pages/IrrigationPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { SettingsPage } from './pages/SettingsPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/fields" element={<FieldsPage />} />
        <Route path="/fields/:fieldId" element={<FieldDetailPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/irrigation" element={<IrrigationPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/recommendations" element={<RecommendationsPage />} />
        <Route path="/devices" element={<DevicesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App({ apiClient = defaultApi }: { apiClient?: AgriApi }) {
  return (
    <ApiProvider api={apiClient}>
      <StatusProvider>
        <AppRoutes />
      </StatusProvider>
    </ApiProvider>
  );
}
