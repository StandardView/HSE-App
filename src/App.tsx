import React, { Suspense, lazy } from 'react';
import { HseProvider, useHse } from './context/HseContext';
import { AuthGate } from './components/AuthGate';
import { AppShell } from './components/AppShell';
import { AppLoadingSkeleton } from './components/ui/Skeleton';
import { DashboardModule } from './modules/DashboardModule';
import { InspectionsModule } from './modules/InspectionsModule';
import { FindingsModule } from './modules/FindingsModule';
import { AssetsModule } from './modules/AssetsModule';
import { ExtinguisherInstructionsModule } from './modules/ExtinguisherInstructionsModule';
import { EquipmentLendingModule } from './modules/EquipmentLendingModule';
import { RiskModule } from './modules/RiskModule';
import { PermitsModule } from './modules/PermitsModule';
import { IncidentsModule } from './modules/IncidentsModule';
import { EmergencyDrillsModule } from './modules/EmergencyDrillsModule';
import { ReportsBackupModule } from './modules/ReportsBackupModule';
import { AdminModule } from './modules/AdminModule';

const AnalyticsModule = lazy(() =>
  import('./modules/AnalyticsModule').then((m) => ({ default: m.AnalyticsModule }))
);

const HseRouter: React.FC = () => {
  const { isLoading, currentUser, activeRoute } = useHse();

  if (isLoading) {
    return <AppLoadingSkeleton />;
  }

  if (!currentUser) {
    return <AuthGate />;
  }

  return (
    <AppShell>
      {activeRoute === 'dashboard' && <DashboardModule />}
      {activeRoute === 'analytics' && (
        <Suspense fallback={<AppLoadingSkeleton />}>
          <AnalyticsModule />
        </Suspense>
      )}
      {activeRoute === 'inspections' && <InspectionsModule />}
      {activeRoute === 'findings' && <FindingsModule />}
      {activeRoute === 'assets' && <AssetsModule />}
      {activeRoute === 'extinguisher-instructions' && <ExtinguisherInstructionsModule />}
      {activeRoute === 'equipment-lending' && <EquipmentLendingModule />}
      {activeRoute === 'risks' && <RiskModule />}
      {activeRoute === 'permits' && <PermitsModule />}
      {activeRoute === 'emergency-drills' && <EmergencyDrillsModule />}
      {activeRoute === 'incidents' && <IncidentsModule />}
      {activeRoute === 'reports' && <ReportsBackupModule />}
      {activeRoute === 'admin' && <AdminModule />}
    </AppShell>
  );
};

export default function App() {
  return (
    <HseProvider>
      <HseRouter />
    </HseProvider>
  );
}
