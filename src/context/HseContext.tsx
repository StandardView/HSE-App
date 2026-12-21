import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AppEnvironment,
  Asset,
  AssetInspection,
  AuditEvent,
  ChecklistResult,
  CorrectiveAction,
  Department,
  Finding,
  FindingCategory,
  FindingStatus,
  HotelLocation,
  HseDatabaseSnapshot,
  Incident,
  Inspection,
  InspectionResponse,
  InspectionTemplate,
  PermitStatus,
  PermitToWork,
  RiskAssessment,
  RiskBandConfig,
  RiskLevel,
  SyncQueueItem,
  UserProfile,
  UserRole,
} from '../types/hse';
import { buildDemoDataset, createEmptyProductionOrganization, DEMO_ORG_ID } from '../services/demoSeed';
import {
  clearEnvironmentData,
  clearSyncQueueForOrg,
  detectConflict,
  enqueueSyncOperation,
  loadMeta,
  loadSnapshotFromIdb,
  loadSyncQueue,
  saveMeta,
  saveSnapshotToIdb,
  updateSyncOperation,
} from '../services/indexedDb';
import {
  canTransitionPermitStatus,
  canCreateInspection,
  canManageAssetsAndRisks,
  canManageLocationsAndDepts,
  canManageSystemAdmin,
  canUpdateDepartmentAction,
  canVerifyAndCloseFinding,
} from '../services/permissions';
import { getSupabaseClient } from '../services/supabaseClient';
import { fetchAllRows, loadCloudOperationalData, removeEvidencePaths, signedEvidenceUrl, uploadEvidence, writeCloudAuditEvent } from '../services/hseCloud';
import { mergeCloudAndLocal } from '../services/cloudMerge';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export type ModuleRoute =
  | 'dashboard'
  | 'analytics'
  | 'inspections'
  | 'findings'
  | 'assets'
  | 'extinguisher-instructions'
  | 'equipment-lending'
  | 'risks'
  | 'permits'
  | 'emergency-drills'
  | 'incidents'
  | 'reports'
  | 'admin';

interface HseContextValue {
  environment: AppEnvironment;
  productionVerified: boolean;
  supabaseConfigured: boolean;
  snapshot: HseDatabaseSnapshot;
  currentUser: UserProfile | null;
  isLoading: boolean;
  isOnline: boolean;
  simulatedOffline: boolean;
  setSimulatedOffline: (v: boolean) => void;
  effectiveOnline: boolean;
  syncQueue: SyncQueueItem[];
  activeRoute: ModuleRoute;
  setActiveRoute: (r: ModuleRoute) => void;
  selectedAssetQrTarget: string | null;
  setSelectedAssetQrTarget: (token: string | null) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  toast: { type: 'success' | 'error' | 'warning'; text: string } | null;
  showToast: (type: 'success' | 'error' | 'warning', text: string) => void;
  // Auth & Env
  loginDemoUser: (userId: string) => void;
  loginProductionUser: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  switchEnvironment: (target: AppEnvironment) => Promise<void>;
  verifyProductionSetup: (orgName: string, adminEmail: string, adminName: string) => Promise<void>;
  resetDemoData: () => Promise<void>;
  // Sync
  runSyncNow: () => Promise<void>;
  // Operational mutations
  createInspectionWithResponses: (input: {
    templateId: string;
    title: string;
    departmentId: string;
    locationId: string;
    scheduledDate: string;
    notes: string;
    asDraft: boolean;
    responses: Array<{
      itemId: string;
      question: string;
      result: ChecklistResult;
      comment: string;
      photoDataUrl?: string;
      photoSizeKb?: number;
    }>;
  }) => Promise<Inspection>;
  createFinding: (input: {
    title: string;
    description: string;
    category: FindingCategory;
    riskLevel: RiskLevel;
    locationId: string;
    departmentId: string;
    responsibleId: string;
    dueDate: string;
    photoDataUrl?: string;
    photoSizeKb?: number;
  }) => Promise<Finding>;
  updateFindingStatus: (findingId: string, nextStatus: FindingStatus, note: string) => Promise<void>;
  updateCorrectiveAction: (
    actionId: string,
    patch: Partial<Pick<CorrectiveAction, 'status' | 'evidence_note' | 'verification_status'>>
  ) => Promise<void>;
  createCorrectiveAction: (input: {
    findingId: string | null;
    incidentId: string | null;
    departmentId: string;
    assignedTo: string;
    actionType: 'corrective' | 'preventive';
    description: string;
    preventiveMeasure: string;
    dueDate: string;
  }) => Promise<void>;
  registerAsset: (input: Omit<Asset, 'id' | 'organization_id' | 'created_at' | 'updated_at' | 'maintenance_history'>) => Promise<Asset>;
  updateAsset: (assetId: string, input: Pick<Asset, 'name' | 'asset_type' | 'location_id' | 'department_id' | 'manufacturer' | 'model' | 'serial_number' | 'inspection_frequency'>) => Promise<void>;
  importAssetsBulk: (items: Array<Omit<Asset, 'id' | 'organization_id' | 'created_at' | 'updated_at' | 'maintenance_history'>>) => Promise<number>;
  recordAssetInspection: (input: {
    assetId: string;
    conditionResult: AssetInspection['condition_result'];
    notes: string;
    nextDueDate: string;
  }) => Promise<void>;
  upsertRiskAssessment: (input: {
    id?: string;
    activity: string;
    hazard: string;
    consequences: string;
    departmentId: string;
    locationId: string;
    existingControls: string;
    likelihood: number;
    severity: number;
    additionalControls: string;
    responsibleId: string;
    residualLikelihood: number;
    residualSeverity: number;
    reviewDate: string;
  }) => Promise<void>;
  updateRiskBands: (cfg: RiskBandConfig) => Promise<void>;
  createPermit: (input: {
    permitType: PermitToWork['permit_type'];
    workDescription: string;
    locationId: string;
    departmentId: string;
    startTime: string;
    endTime: string;
    hazards: string[];
    precautions: string[];
    ppeRequired: string[];
    submitImmediately: boolean;
  }) => Promise<PermitToWork>;
  updatePermit: (permitId: string, expectedUpdatedAt: string, input: { permitType: PermitToWork['permit_type']; workDescription: string; locationId: string; departmentId: string; startTime: string; endTime: string; hazards: string[]; precautions: string[]; ppeRequired: string[]; changeReason: string }) => Promise<PermitToWork>;
  returnPermitForRevision: (permitId: string, reason: string) => Promise<void>;
  transitionPermitStatus: (permitId: string, nextStatus: PermitStatus, closureNotes?: string) => Promise<void>;
  syncLocalPermitToCloud: (permitId: string) => Promise<void>;
  createIncident: (input: {
    incidentType: Incident['incident_type'];
    occurredAt: string;
    locationId: string;
    departmentId: string;
    title: string;
    description: string;
    immediateAction: string;
    investigationFindings: string;
    rootCause: string;
    sensitiveNotes: string;
    isConfidential: boolean;
  }) => Promise<Incident>;
  updateIncident: (id: string, patch: Partial<Incident>) => Promise<void>;
  // Admin & Org Configuration
  addLocation: (loc: Omit<HotelLocation, 'id' | 'organization_id' | 'created_at' | 'updated_at'>) => Promise<void>;
  toggleLocationActive: (id: string) => Promise<void>;
  deleteLocation: (id: string) => Promise<void>;
  addDepartment: (dept: Omit<Department, 'id' | 'organization_id' | 'created_at' | 'updated_at'>) => Promise<void>;
  deleteDepartment: (id: string) => Promise<void>;
  addUserProfile: (u: Omit<UserProfile, 'id' | 'organization_id' | 'created_at' | 'updated_at'>) => Promise<void>;
  updateUserRoleOrStatus: (id: string, role: UserRole, status: UserProfile['status']) => Promise<void>;
  createTemplate: (input: {
    title: string;
    scheduleType: InspectionTemplate['schedule_type'];
    departmentId: string;
    questions: Array<{ question: string; category: string; isCritical: boolean }>;
  }) => Promise<void>;
  restoreFromBackupSnapshot: (restored: HseDatabaseSnapshot) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  // Storage & Quota stats
  quotaStats: {
    attachmentKb: number;
    attachmentPct: number;
    estimatedDbKb: number;
    dbPct: number;
    isWarning: boolean;
  };
}

const HseContext = createContext<HseContextValue | null>(null);

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function mapPermitRow(row: any): PermitToWork {
  return {
    id: row.id,
    organization_id: row.organization_id,
    code: row.code,
    permit_type: row.permit_type,
    work_description: row.work_description,
    location_id: row.location_id,
    department_id: row.department_id,
    supervisor_id: row.supervisor_id || '',
    start_time: row.start_time,
    end_time: row.end_time,
    hazards: Array.isArray(row.hazards) ? row.hazards : [],
    precautions: Array.isArray(row.precautions) ? row.precautions : [],
    ppe_required: Array.isArray(row.ppe_required) ? row.ppe_required : [],
    approved_by: row.approved_by || null,
    approved_at: row.approved_at || null,
    closed_at: row.closed_at || null,
    closure_notes: row.closure_notes || '',
    status: row.status,
    sync_state: 'synced',
    created_by: row.created_by || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export const HseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const browserOnline = useOnlineStatus();
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const effectiveOnline = browserOnline && !simulatedOffline;

  const [environment, setEnvironment] = useState<AppEnvironment>('demo');
  const [productionVerified, setProductionVerified] = useState(false);
  const supabaseConfigured = Boolean(getSupabaseClient());
  const [snapshot, setSnapshot] = useState<HseDatabaseSnapshot>(() => buildDemoDataset());
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    const initial = buildDemoDataset();
    return initial.users[1]; // Default active demo user: HSE Manager so dashboard & controls are immediately explorable
  });
  const [isLoading, setIsLoading] = useState(true);
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [activeRoute, setActiveRoute] = useState<ModuleRoute>('dashboard');
  const [selectedAssetQrTarget, setSelectedAssetQrTarget] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('hotel_araz_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error' | 'warning', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('hotel_araz_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  // Inspect URL for QR deep-link (?asset=QR-ARAZ-001)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const assetParam = params.get('asset');
    if (assetParam) {
      setSelectedAssetQrTarget(assetParam);
      setActiveRoute('assets');
    }
  }, []);

  // Hydrate persisted IndexedDB snapshot on boot (DEMO MODE default)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const savedEnv = (await loadMeta<AppEnvironment>('active_env')) || 'demo';
        const prodVer = (await loadMeta<boolean>('production_verified')) || false;
        const cloudConfigured = Boolean(getSupabaseClient());
        const targetEnv: AppEnvironment = savedEnv === 'production' && (prodVer || cloudConfigured) ? 'production' : 'demo';

        const stored = await loadSnapshotFromIdb(targetEnv);
        let resolved: HseDatabaseSnapshot;
        if (stored && stored.organization) {
          resolved = stored;
        } else {
          resolved = targetEnv === 'demo' ? buildDemoDataset() : createEmptyProductionOrganization();
          await saveSnapshotToIdb(targetEnv, resolved);
        }

        const queue = await loadSyncQueue(resolved.organization.id);
        const savedUserId = await loadMeta<string>(`active_user_${targetEnv}`);

        if (!active) return;
        setProductionVerified(prodVer);
        setEnvironment(targetEnv);
        setSnapshot(resolved);
        setSyncQueue(queue);

        if (targetEnv === 'demo') {
          const found = resolved.users.find((u) => u.id === savedUserId) || resolved.users[1] || null;
          setCurrentUser(found);
        } else {
          // Restore the production identity only when Supabase confirms a valid session.
          // A page reload (including a PWA auto-update) must not force an authenticated
          // user back to the login screen.
          const sb = getSupabaseClient();
          if (sb) {
            const { data: sessionData, error: sessionError } = await sb.auth.getSession();
            if (sessionError) throw sessionError;

            const authUserId = sessionData.session?.user?.id;
            if (!authUserId) {
              setCurrentUser(null);
            } else {
              const { data: cloudProfile, error: cloudProfileError } = await sb
                .from('profiles')
                .select('id, status')
                .eq('auth_user_id', authUserId)
                .eq('status', 'active')
                .maybeSingle();

              if (cloudProfileError) throw cloudProfileError;
              const found = cloudProfile
                ? resolved.users.find((u) => u.id === cloudProfile.id && u.status === 'active') || null
                : null;
              setCurrentUser(found);
            }
          } else {
            const found = resolved.users.find((u) => u.id === savedUserId) || null;
            setCurrentUser(found);
          }
        }
      } catch (error) {
        if (active) {
          showToast('error', error instanceof Error ? `بازیابی داده‌های محلی ناموفق بود: ${error.message}` : 'بازیابی داده‌های محلی ناموفق بود.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const persistSnapshot = useCallback(
    async (next: HseDatabaseSnapshot, envOverride?: AppEnvironment) => {
      const targetEnv = envOverride ?? environment;
      await saveSnapshotToIdb(targetEnv, next);
      setSnapshot(next);
    },
    [environment]
  );

  const appendAudit = useCallback(
    (
      base: HseDatabaseSnapshot,
      action: string,
      entityType: string,
      entityId: string,
      details: string
    ): AuditEvent[] => {
      const actor = currentUser;
      const evt: AuditEvent = {
        id: makeUuid(),
        organization_id: base.organization.id,
        actor_id: actor?.id ?? 'system',
        actor_name: actor?.full_name ?? 'سامانه',
        actor_role: actor?.role ?? 'super_admin',
        action,
        entity_type: entityType,
        entity_id: entityId,
        details: base.organization.is_demo ? `${details} [DEMO DATA]` : details,
        created_at: new Date().toISOString(),
      };
      return [evt, ...base.auditEvents];
    },
    [currentUser]
  );

  const requireUser = useCallback((): UserProfile => {
    if (!currentUser) {
      throw new Error('ابتدا وارد حساب کاربری خود شوید.');
    }
    return currentUser;
  }, [currentUser]);

  // Auth actions
  const loginDemoUser = useCallback(
    (userId: string) => {
      const u = snapshot.users.find((x) => x.id === userId && x.status === 'active');
      if (!u) {
        showToast('error', 'کاربر انتخاب‌شده فعال نیست.');
        return;
      }
      setCurrentUser(u);
      saveMeta(`active_user_${environment}`, u.id);
      showToast('success', `ورود آزمایشی با نقش «${u.full_name}» انجام شد.`);
    },
    [environment, showToast, snapshot.users]
  );

  const loginProductionUser = useCallback(
    async (email: string, password: string) => {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در این نسخه پیکربندی نشده است. ورود عملیاتی امکان‌پذیر نیست.');
      const { data: authData, error: authError } = await sb.auth.signInWithPassword({ email, password });
      if (authError || !authData.user) throw new Error(authError?.message || 'ایمیل یا رمز عبور نامعتبر است.');

      const { data: profile, error: profileError } = await sb.from('profiles')
        .select('*').eq('auth_user_id', authData.user.id).eq('status', 'active').maybeSingle();
      if (profileError || !profile) {
        await sb.auth.signOut();
        throw new Error(profileError?.message || 'برای این حساب، پروفایل فعال در سازمان هتل آراز ثبت نشده است.');
      }

      try {
        if (['super_admin', 'hse_manager', 'hse_officer'].includes(profile.role)) {
          const { error: expiryError } = await sb.rpc('expire_due_permits');
          if (expiryError) throw new Error(`به‌روزرسانی وضعیت مجوزهای منقضی‌شده ناموفق بود: ${expiryError.message}`);
        }
        const [orgResult, departmentsRows, locationsRows, usersRows, assetsRows, assetInspectionsRows, permitsRows, operational] =
          await Promise.all([
            sb.from('organizations').select('*').eq('id', profile.organization_id).single(),
            fetchAllRows(() => sb.from('departments').select('*').eq('organization_id', profile.organization_id).order('id', { ascending: true })),
            fetchAllRows(() => sb.from('locations').select('*').eq('organization_id', profile.organization_id).order('id', { ascending: true })),
            fetchAllRows(() => sb.from('profiles').select('*').eq('organization_id', profile.organization_id).order('id', { ascending: true })),
            fetchAllRows(() => sb.from('assets').select('*').eq('organization_id', profile.organization_id).order('created_at', { ascending: false }).order('id', { ascending: true })),
            fetchAllRows(() => sb.from('asset_inspections').select('*').eq('organization_id', profile.organization_id).order('inspected_at', { ascending: false }).order('id', { ascending: true })),
            fetchAllRows(() => sb.from('permits').select('*').eq('organization_id', profile.organization_id).order('created_at', { ascending: false }).order('id', { ascending: true })),
            loadCloudOperationalData(sb, profile.organization_id, profile.role),
          ]);
        if (orgResult.error || !orgResult.data) {
          throw new Error(orgResult.error?.message || 'دریافت اطلاعات سازمان از پایگاه داده مرکزی ناموفق بود.');
        }

        const remoteOrg = orgResult.data as any;
        const remoteConfig = (remoteOrg.config || {}) as Record<string, unknown>;
        const remoteUsers = usersRows.map((u: any): UserProfile => ({
          id: u.id, organization_id: u.organization_id, full_name: u.full_name, email: u.email,
          role: u.role, department_id: u.department_id || '', status: u.status,
          created_at: u.created_at, updated_at: u.updated_at,
        }));
        const activeProfile = remoteUsers.find((u) => u.id === profile.id);
        if (!activeProfile) throw new Error('پروفایل کاربر در سازمان قابل بازیابی نیست.');

        const remoteAssets: Asset[] = assetsRows.map((a: any) => ({
          id: a.id, organization_id: a.organization_id, asset_code: a.asset_code, qr_token: a.qr_token,
          name: a.name, asset_type: a.asset_type, location_id: a.location_id, department_id: a.department_id,
          manufacturer: a.manufacturer || '', model: a.model || '', serial_number: a.serial_number || '',
          inspection_frequency: a.inspection_frequency, last_inspection_date: a.last_inspection_date || '',
          next_inspection_date: a.next_inspection_date, status: a.status,
          maintenance_history: Array.isArray(a.maintenance_history) ? a.maintenance_history : [],
          created_at: a.created_at, updated_at: a.updated_at,
        }));
        const remoteAssetInspections: AssetInspection[] = assetInspectionsRows.map((i: any) => ({
          id: i.id, organization_id: i.organization_id, asset_id: i.asset_id,
          inspector_id: i.inspector_id || '', inspected_at: i.inspected_at,
          condition_result: i.condition_result, notes: i.notes || '',
          next_due_date: i.next_due_date, created_at: i.created_at,
        }));
        const remotePermits: PermitToWork[] = permitsRows.map(mapPermitRow);
        const remotePermitIds = new Set(remotePermits.map((permit) => permit.id));
        const localOnlyPermits = snapshot.permits
          .filter((permit) => permit.organization_id === profile.organization_id && !remotePermitIds.has(permit.id))
          .map((permit) => ({ ...permit, sync_state: 'pending_sync' as const }));

        const riskConfig = remoteConfig.risk_bands && typeof remoteConfig.risk_bands === 'object'
          ? remoteConfig.risk_bands as RiskBandConfig
          : snapshot.riskConfig;
        const remoteSnapshot: HseDatabaseSnapshot = {
          ...snapshot,
          organization: {
            id: remoteOrg.id, slug: remoteOrg.slug, name: remoteOrg.name, is_demo: Boolean(remoteOrg.is_demo),
            status: remoteOrg.status, max_attachment_kb: Number(remoteConfig.max_attachment_kb || 5120),
            storage_quota_mb: Number(remoteConfig.storage_quota_mb || 500), db_quota_mb: Number(remoteConfig.db_quota_mb || 100),
            created_at: remoteOrg.created_at, updated_at: remoteOrg.updated_at,
          },
          departments: departmentsRows.map((d: any) => ({
            id: d.id, organization_id: d.organization_id, code: d.code, name: d.name,
            manager_name: d.manager_name || '', status: d.status, created_at: d.created_at, updated_at: d.updated_at,
          })),
          locations: locationsRows.map((l: any) => ({
            id: l.id, organization_id: l.organization_id, code: l.code, name: l.name,
            floor_or_zone: l.floor_or_zone, category: l.category, is_active: l.is_active,
            created_at: l.created_at, updated_at: l.updated_at,
          })),
          users: remoteUsers, assets: remoteAssets, assetInspections: remoteAssetInspections,
          permits: [...remotePermits, ...localOnlyPermits],
          templates: mergeCloudAndLocal(operational.templates, snapshot.templates, profile.organization_id),
          inspections: mergeCloudAndLocal(operational.inspections, snapshot.inspections, profile.organization_id),
          inspectionResponses: mergeCloudAndLocal(operational.inspectionResponses, snapshot.inspectionResponses, profile.organization_id),
          findings: mergeCloudAndLocal(operational.findings, snapshot.findings, profile.organization_id),
          correctiveActions: mergeCloudAndLocal(operational.correctiveActions, snapshot.correctiveActions, profile.organization_id),
          riskAssessments: mergeCloudAndLocal(operational.riskAssessments, snapshot.riskAssessments, profile.organization_id),
          incidents: mergeCloudAndLocal(operational.incidents, snapshot.incidents, profile.organization_id),
          notifications: mergeCloudAndLocal(operational.notifications, snapshot.notifications, profile.organization_id),
          auditEvents: mergeCloudAndLocal(operational.auditEvents, snapshot.auditEvents, profile.organization_id),
        };

        await saveSnapshotToIdb('production', remoteSnapshot);
        await saveMeta('production_verified', true);
        await saveMeta('active_env', 'production');
        await saveMeta('active_user_production', activeProfile.id);
        setProductionVerified(true);
        setEnvironment('production');
        setSnapshot(remoteSnapshot);
        setSyncQueue(await loadSyncQueue(remoteSnapshot.organization.id));
        setCurrentUser(activeProfile);
        showToast('success', 'ورود موفق بود؛ سوابق عملیاتی مجاز از پایگاه داده مرکزی دریافت شد.');
      } catch (error) {
        await sb.auth.signOut();
        throw error;
      }
    },
    [showToast, snapshot]
  );

    const logout = useCallback(async () => {
    const sb = getSupabaseClient();
    const userEnvironment = environment;
    const organizationId = snapshot.organization.id;
    setCurrentUser(null);

    if (userEnvironment === 'production') {
      let authSignOutError: unknown = null;
      if (sb) {
        try {
          const { error } = await sb.auth.signOut({ scope: 'local' });
          if (error) authSignOutError = error;
        } catch (error) {
          authSignOutError = error;
        }
      }

      // Clear in-memory operational data immediately, then purge persistent browser data.
      setSnapshot(createEmptyProductionOrganization());
      setSyncQueue([]);
      // Local privacy cleanup must run even if Supabase sign-out fails.
      await clearEnvironmentData('production', organizationId);
      if (authSignOutError) {
        throw new Error(authSignOutError instanceof Error ? authSignOutError.message : 'خروج از نشست ابری با خطا مواجه شد؛ اطلاعات محلی پاک‌سازی شدند.');
      }
      return;
    }

    await saveMeta(`active_user_${userEnvironment}`, null);
  }, [environment, snapshot.organization.id]);

  const verifyProductionSetup = useCallback(
    async (orgName: string, adminEmail: string, adminName: string) => {
      const cleanProd = createEmptyProductionOrganization(orgName.trim() || 'هتل آراز نوشهر (عملیاتی)');
      const deptId = makeUuid();
      const locId = makeUuid();
      const adminId = makeUuid();
      const now = new Date().toISOString();

      cleanProd.departments = [
        {
          id: deptId,
          organization_id: cleanProd.organization.id,
          code: 'HSE',
          name: 'مدیریت ایمنی، بهداشت و محیط زیست (HSE)',
          manager_name: adminName.trim(),
          status: 'active',
          created_at: now,
          updated_at: now,
        },
      ];
      cleanProd.locations = [
        {
          id: locId,
          organization_id: cleanProd.organization.id,
          code: 'LOC-LOB',
          name: 'لابی اصلی هتل آراز',
          floor_or_zone: 'همکف',
          category: 'عمومی',
          is_active: true,
          created_at: now,
          updated_at: now,
        },
      ];
      cleanProd.users = [
        {
          id: adminId,
          organization_id: cleanProd.organization.id,
          full_name: adminName.trim(),
          email: adminEmail.trim(),
          role: 'super_admin',
          department_id: deptId,
          status: 'active',
          created_at: now,
          updated_at: now,
        },
      ];
      cleanProd.auditEvents = [
        {
          id: makeUuid(),
          organization_id: cleanProd.organization.id,
          actor_id: adminId,
          actor_name: adminName.trim(),
          actor_role: 'super_admin',
          action: 'راه‌اندازی سازمان عملیاتی پاک',
          entity_type: 'organization',
          entity_id: cleanProd.organization.id,
          details: 'سازمان عملیاتی بدون کپی‌کردن داده‌های دمو ایجاد شد.',
          created_at: now,
        },
      ];

      await saveSnapshotToIdb('production', cleanProd);
      await saveMeta('production_verified', true);
      await saveMeta('active_env', 'production');
      const cloudConfigured = Boolean(getSupabaseClient());
      await saveMeta('active_user_production', cloudConfigured ? null : adminId);
      setProductionVerified(true);
      setEnvironment('production');
      setSnapshot(cleanProd);
      // With Supabase configured, never treat a locally generated admin as authenticated.
      // The user must sign in and load their real organization profile from the cloud.
      setCurrentUser(cloudConfigured ? null : cleanProd.users[0]);
      setSyncQueue([]);
      showToast('success', cloudConfigured ? 'محیط عملیاتی فعال شد؛ برای ادامه با حساب مجاز سازمان وارد شوید.' : 'محیط عملیاتی محلی فعال شد (بدون اختلاط با داده‌های دمو).');
    },
    [showToast]
  );

  const switchEnvironment = useCallback(
    async (target: AppEnvironment) => {
      if (target === 'production' && !getSupabaseClient()) {
        showToast('warning', 'اتصال Supabase برای ورود به محیط عملیاتی پیکربندی نشده است.');
        setActiveRoute('admin');
        return;
      }
      const stored = await loadSnapshotFromIdb(target);
      const nextSnap =
        stored && stored.organization
          ? stored
          : target === 'demo'
          ? buildDemoDataset()
          : createEmptyProductionOrganization();
      if (!stored) {
        await saveSnapshotToIdb(target, nextSnap);
      }
      const queue = await loadSyncQueue(nextSnap.organization.id);
      await saveMeta('active_env', target);
      setEnvironment(target);
      setSnapshot(nextSnap);
      setSyncQueue(queue);
      setCurrentUser(
        target === 'demo'
          ? nextSnap.users[1] ?? null
          : getSupabaseClient()
          ? null
          : nextSnap.users[0] ?? null
      );
      showToast(
        'success',
        target === 'demo' ? 'محیط دمو (داده‌های آزمایشی) فعال شد.' : 'محیط عملیاتی هتل آراز فعال شد.'
      );
    },
    [productionVerified, showToast]
  );

  const resetDemoData = useCallback(async () => {
    const user = requireUser();
    if (!canManageSystemAdmin(user.role) && user.role !== 'hse_manager') {
      throw new Error('فقط مدیر ارشد سامانه یا مدیر HSE مجاز به بازنشانی داده‌های دمو است.');
    }
    const freshDemo = buildDemoDataset();
    await clearSyncQueueForOrg(DEMO_ORG_ID);
    await saveSnapshotToIdb('demo', freshDemo);
    setSyncQueue([]);
    if (environment === 'demo') {
      setSnapshot(freshDemo);
      setCurrentUser(freshDemo.users[1] ?? freshDemo.users[0]);
    }
    showToast('success', 'داده‌های محیط دمو با موفقیت بازنشانی شدند (محیط عملیاتی بدون تغییر ماند).');
  }, [environment, requireUser, showToast]);

  // Controlled Sync Queue processor
  const enqueueOfflineOp = useCallback(
    async (
      entityType: SyncQueueItem['entity_type'],
      entityId: string,
      action: SyncQueueItem['action'],
      payload: Record<string, unknown>,
      baseUpdatedAt: string,
      opId: string
    ) => {
      const item: SyncQueueItem = {
        operation_id: opId,
        organization_id: snapshot.organization.id,
        entity_type: entityType,
        entity_id: entityId,
        action,
        payload,
        base_updated_at: baseUpdatedAt,
        status: 'pending_sync',
        created_at: new Date().toISOString(),
      };
      await enqueueSyncOperation(item);
      const updated = await loadSyncQueue(snapshot.organization.id);
      setSyncQueue(updated);
    },
    [snapshot.organization.id]
  );

  const runSyncNow = useCallback(async () => {
    if (!effectiveOnline) {
      showToast('warning', 'در حال حاضر آفلاین هستید؛ همگام‌سازی پس از برقراری اینترنت انجام می‌شود.');
      return;
    }
    const pending = syncQueue.filter((q) => q.status === 'pending_sync' || q.status === 'sync_failed');
    if (pending.length === 0) {
      showToast('success', 'تمامی رکوردها همگام هستند.');
      return;
    }

    const sb = getSupabaseClient();
    let syncedCount = 0;
    let failedCount = 0;
    const successfullySyncedOperations = new Set<string>();

    for (const op of pending) {
      try {
        // Fail closed in production until this entity type has a real remote upsert handler.
        // Never report an IndexedDB-only operation as successfully synchronized.
        if (environment === 'production') {
          await updateSyncOperation({
            ...op,
            status: 'sync_failed',
            error_message: sb
              ? 'همگام‌سازی ابری این نوع رکورد هنوز پیاده‌سازی نشده است؛ داده به‌عنوان همگام‌شده علامت نخورد.'
              : 'اتصال Supabase برقرار نیست؛ عملیات فقط در حافظه محلی باقی مانده است.',
          });
          failedCount++;
          continue;
        }

        // Conflict detection against local snapshot timestamp in demo mode
        let serverUpdatedAt: string | undefined;
        if (op.entity_type === 'inspection') {
          serverUpdatedAt = snapshot.inspections.find((i) => i.id === op.entity_id)?.updated_at;
        } else if (op.entity_type === 'finding') {
          serverUpdatedAt = snapshot.findings.find((f) => f.id === op.entity_id)?.updated_at;
        }

        // Production operations are rejected above until remote upsert handlers exist.
        // In demo mode, detect conflicts against the locally available record timestamp.
        if (op.action === 'status_change' && detectConflict(op.base_updated_at, serverUpdatedAt)) {
          // Safe conflict check
          await updateSyncOperation({
            ...op,
            status: 'sync_failed',
            error_message: 'تضاد نسخه با رکورد جدیدتر شناسایی شد.',
          });
          failedCount++;
          continue;
        }

        await updateSyncOperation({ ...op, status: 'synced', error_message: undefined });
        successfullySyncedOperations.add(`${op.entity_type}:${op.entity_id}`);
        syncedCount++;
      } catch (err) {
        await updateSyncOperation({
          ...op,
          status: 'sync_failed',
          error_message: err instanceof Error ? err.message : 'خطای همگام‌سازی',
        });
        failedCount++;
      }
    }

    // Update only records whose queue operation completed successfully.
    // Production operations without a remote handler remain sync_failed and must
    // never be presented as synchronized.
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      inspections: snapshot.inspections.map((i) =>
        i.sync_state === 'pending_sync' && successfullySyncedOperations.has(`inspection:${i.id}`)
          ? { ...i, sync_state: 'synced' }
          : i
      ),
      findings: snapshot.findings.map((f) =>
        f.sync_state === 'pending_sync' &&
        (successfullySyncedOperations.has(`finding:${f.id}`) ||
          (f.inspection_id !== null && successfullySyncedOperations.has(`inspection:${f.inspection_id}`)))
          ? { ...f, sync_state: 'synced' }
          : f
      ),
      auditEvents: appendAudit(
        snapshot,
        'همگام‌سازی صف آفلاین',
        'sync_queue',
        snapshot.organization.id,
        `${syncedCount} عملیات همگام شد، ${failedCount} مورد دارای خطا/تضاد.`
      ),
    };
    await persistSnapshot(nextSnap);
    setSyncQueue(await loadSyncQueue(snapshot.organization.id));

    if (failedCount > 0) {
      showToast('warning', `${syncedCount} مورد همگام شد و ${failedCount} مورد نیازمند بررسی تضاد است.`);
    } else {
      showToast('success', `${syncedCount} عملیات آفلاین با موفقیت همگام‌سازی شد.`);
    }
  }, [appendAudit, effectiveOnline, environment, persistSnapshot, showToast, snapshot, syncQueue]);

  // Auto-sync safely when returning online
  useEffect(() => {
    if (effectiveOnline && syncQueue.some((q) => q.status === 'pending_sync')) {
      runSyncNow();
    }
  }, [effectiveOnline]); // eslint-disable-line react-hooks/exhaustive-deps

  // Module B: Create Inspection + Responses + Auto Linked Findings for Non-Conforming items
  const createInspectionWithResponses: HseContextValue['createInspectionWithResponses'] = async (input) => {
    const user = requireUser();
    if (!canCreateInspection(user.role)) throw new Error('فقط مدیر یا کارشناس HSE مجاز به ایجاد بازرسی است.');
    if (environment === 'production' && !effectiveOnline) throw new Error('ثبت بازرسی عملیاتی در حالت آفلاین مجاز نیست؛ ابتدا اتصال اینترنت را برقرار کنید.');

    const now = new Date().toISOString();
    const inspId = makeUuid();
    const opId = makeUuid();
    const code = `INS-1405-${String(snapshot.inspections.length + 1).padStart(3, '0')}`;
    const tmpl = snapshot.templates.find((t) => t.id === input.templateId);
    const newInsp: Inspection = {
      id: inspId, organization_id: snapshot.organization.id, code, template_id: input.templateId,
      title: input.title.trim() || tmpl?.title || 'بازرسی HSE', schedule_type: tmpl?.schedule_type || 'daily',
      department_id: input.departmentId, location_id: input.locationId, inspector_id: user.id,
      scheduled_date: input.scheduledDate || now, completed_date: input.asDraft ? null : now,
      status: input.asDraft ? 'draft' : 'completed', notes: input.notes, client_op_id: opId,
      sync_state: environment === 'production' || effectiveOnline ? 'synced' : 'pending_sync', created_at: now, updated_at: now,
    };

    const newFindings: Finding[] = [];
    const newResponses: InspectionResponse[] = [];
    let fSeq = snapshot.findings.length;
    for (const r of input.responses) {
      let linkedFindingId: string | null = null;
      if (r.result === 'non_conforming' && !input.asDraft) {
        fSeq += 1;
        const fId = makeUuid();
        linkedFindingId = fId;
        const respUser = snapshot.users.find((u) => u.department_id === input.departmentId && u.role === 'department_manager')
          || snapshot.users.find((u) => u.department_id === input.departmentId) || user;
        const due = new Date();
        due.setDate(due.getDate() + 5);
        newFindings.push({
          id: fId, organization_id: snapshot.organization.id, code: `FND-1405-${String(fSeq).padStart(3, '0')}`,
          category: 'unsafe_condition', title: `عدم انطباق در بازرسی: ${r.question.slice(0, 64)}`,
          description: r.comment || `عدم انطباق ثبت‌شده در بازرسی ${code}: ${r.question}`,
          location_id: input.locationId, department_id: input.departmentId, risk_level: 'high',
          inspection_id: inspId, responsible_id: respUser.id, due_date: due.toISOString(), status: 'open',
          verified_by: null, verified_at: null,
          status_history: [{ from: null, to: 'open', changed_by: user.full_name, changed_at: now, note: `ایجاد خودکار از عدم انطباق چک‌لیست ${code}` }],
          photo_data_url: r.photoDataUrl, photo_size_kb: r.photoSizeKb,
          client_op_id: `${opId}-${fSeq}`, sync_state: environment === 'production' || effectiveOnline ? 'synced' : 'pending_sync', created_by: user.id,
          created_at: now, updated_at: now,
        });
      }
      newResponses.push({
        id: makeUuid(), organization_id: snapshot.organization.id, inspection_id: inspId,
        item_id: r.itemId, question: r.question, result: r.result, comment: r.comment,
        photo_data_url: r.photoDataUrl, photo_size_kb: r.photoSizeKb,
        linked_finding_id: linkedFindingId, created_at: now, updated_at: now,
      });
    }

    let savedFindings = newFindings;
    let savedResponses = newResponses;
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase برای ثبت بازرسی عملیاتی در دسترس نیست.');
      const uploadedEvidencePaths: string[] = [];
      let findingRows: any[] = [];
      let responseRows: any[] = [];
      try {
        const findingUploadResults = await Promise.allSettled(newFindings.map(async (finding) => {
          const photoPath = await uploadEvidence(sb, snapshot.organization.id, 'finding', finding.id, finding.photo_data_url);
          if (photoPath) uploadedEvidencePaths.push(photoPath);
          return {
            id: finding.id, organization_id: finding.organization_id, code: finding.code, category: finding.category,
            title: finding.title, description: finding.description, location_id: finding.location_id,
            department_id: finding.department_id, risk_level: finding.risk_level, inspection_id: finding.inspection_id,
            responsible_id: finding.responsible_id || null, due_date: finding.due_date, status: finding.status,
            verified_by: finding.verified_by, verified_at: finding.verified_at, status_history: finding.status_history,
            photo_path: photoPath, client_op_id: finding.client_op_id, created_by: user.id, updated_by: user.id,
            created_at: finding.created_at, updated_at: finding.updated_at,
          };
        }));
        const findingUploadFailure = findingUploadResults.find((result) => result.status === 'rejected');
        if (findingUploadFailure?.status === 'rejected') throw findingUploadFailure.reason;
        findingRows = findingUploadResults.map((result) => result.status === 'fulfilled' ? result.value : null);
        const responseUploadResults = await Promise.allSettled(newResponses.map(async (response) => {
          const photoPath = await uploadEvidence(sb, snapshot.organization.id, 'inspection-response', response.id, response.photo_data_url);
          if (photoPath) uploadedEvidencePaths.push(photoPath);
          return {
            id: response.id, organization_id: response.organization_id, inspection_id: response.inspection_id,
            item_id: response.item_id || null, question: response.question, result: response.result,
            comment: response.comment || null, photo_path: photoPath, linked_finding_id: response.linked_finding_id || null,
            created_by: user.id, created_at: response.created_at, updated_at: response.updated_at,
          };
        }));
        const responseUploadFailure = responseUploadResults.find((result) => result.status === 'rejected');
        if (responseUploadFailure?.status === 'rejected') throw responseUploadFailure.reason;
        responseRows = responseUploadResults.map((result) => result.status === 'fulfilled' ? result.value : null);
        const inspectionRow = {
          id: newInsp.id, organization_id: newInsp.organization_id, code: newInsp.code,
          template_id: newInsp.template_id || null, title: newInsp.title, schedule_type: newInsp.schedule_type,
          department_id: newInsp.department_id, location_id: newInsp.location_id, inspector_id: user.id,
          scheduled_date: newInsp.scheduled_date, completed_date: newInsp.completed_date,
          status: newInsp.status, notes: newInsp.notes || null, client_op_id: opId,
          created_by: user.id, updated_by: user.id, created_at: now, updated_at: now,
        };
        const { error } = await sb.rpc('create_inspection_bundle', {
          p_inspection: inspectionRow, p_responses: responseRows, p_findings: findingRows,
        });
        if (error) throw new Error(`ثبت اتمیک بازرسی در پایگاه داده مرکزی ناموفق بود: ${error.message}. بررسی کنید Migration مرحله دوم اجرا شده باشد.`);
      } catch (error) {
        await removeEvidencePaths(sb, uploadedEvidencePaths).catch((cleanupError) =>
          showToast('warning', cleanupError instanceof Error ? cleanupError.message : 'پاک‌سازی تصاویر ناموفق بود.')
        );
        throw error;
      }

      savedFindings = await Promise.all(newFindings.map(async (finding, index) => ({
        ...finding, photo_data_url: await signedEvidenceUrl(sb, findingRows[index].photo_path),
        photo_size_kb: undefined, sync_state: 'synced' as const,
      })));
      savedResponses = await Promise.all(newResponses.map(async (response, index) => ({
        ...response, photo_data_url: await signedEvidenceUrl(sb, responseRows[index].photo_path),
        photo_size_kb: undefined,
      })));
      await writeCloudAuditEvent(sb, user, snapshot.organization.id, input.asDraft ? 'ذخیره پیش‌نویس بازرسی' : 'ثبت بازرسی تکمیل‌شده',
        'inspection', inspId, `${code} (${savedFindings.length} یافته خودکار ایجاد شد)`)
        .catch(() => showToast('warning', 'بازرسی ذخیره شد، اما ثبت رویداد ممیزی در سرور ناموفق بود.'));
    }

    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      inspections: [newInsp, ...snapshot.inspections],
      inspectionResponses: [...savedResponses, ...snapshot.inspectionResponses],
      findings: [...savedFindings, ...snapshot.findings],
      auditEvents: appendAudit(snapshot, input.asDraft ? 'ذخیره پیش‌نویس بازرسی' : 'ثبت بازرسی تکمیل‌شده',
        'inspection', inspId, `${code} (${savedFindings.length} یافته خودکار ایجاد شد)`),
    };
    await persistSnapshot(nextSnap);
    if (!effectiveOnline && environment === 'demo') {
      await enqueueOfflineOp('inspection', inspId, 'upsert', { code, findings: savedFindings.length }, now, opId);
    }
    showToast('success', `بازرسی ${code} ثبت شد${savedFindings.length > 0 ? ` و ${savedFindings.length} یافته مرتبط خودکار ایجاد گردید` : ''}.`);
    return newInsp;
  };

    // Module C: Findings & Corrective Actions
  const createFinding: HseContextValue['createFinding'] = async (input) => {
    const user = requireUser();
    if (environment === 'production' && !effectiveOnline) throw new Error('ثبت یافته عملیاتی در حالت آفلاین مجاز نیست.');
    const now = new Date().toISOString();
    const id = makeUuid();
    const opId = makeUuid();
    const code = `FND-1405-${String(snapshot.findings.length + 1).padStart(3, '0')}`;
    let newF: Finding = {
      id, organization_id: snapshot.organization.id, code, category: input.category,
      title: input.title.trim(), description: input.description.trim(), location_id: input.locationId,
      department_id: input.departmentId, risk_level: input.riskLevel, inspection_id: null,
      responsible_id: input.responsibleId, due_date: input.dueDate, status: 'open',
      verified_by: null, verified_at: null,
      status_history: [{ from: null, to: 'open', changed_by: user.full_name, changed_at: now, note: 'گزارش یافته جدید ثبت شد' }],
      photo_data_url: input.photoDataUrl, photo_size_kb: input.photoSizeKb, client_op_id: opId,
      sync_state: environment === 'production' || effectiveOnline ? 'synced' : 'pending_sync', created_by: user.id, created_at: now, updated_at: now,
    };
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const photoPath = await uploadEvidence(sb, snapshot.organization.id, 'finding', id, input.photoDataUrl);
      const { error } = await sb.from('findings').insert({
        id, organization_id: snapshot.organization.id, code, category: input.category,
        title: newF.title, description: newF.description, location_id: input.locationId,
        department_id: input.departmentId, risk_level: input.riskLevel, inspection_id: null,
        responsible_id: input.responsibleId || null, due_date: input.dueDate, status: 'open',
        verified_by: null, verified_at: null, status_history: newF.status_history, photo_path: photoPath,
        client_op_id: opId, created_by: user.id, updated_by: user.id, created_at: now, updated_at: now,
      });
      if (error) {
        await removeEvidencePaths(sb, [photoPath]).catch((cleanupError) =>
          showToast('warning', cleanupError instanceof Error ? cleanupError.message : 'پاک‌سازی تصویر ناموفق بود.')
        );
        throw new Error(`ثبت یافته در پایگاه داده مرکزی ناموفق بود: ${error.message}`);
      }
      newF = { ...newF, photo_data_url: await signedEvidenceUrl(sb, photoPath), photo_size_kb: undefined, sync_state: 'synced' };
      await writeCloudAuditEvent(sb, user, snapshot.organization.id, 'ثبت یافته ایمنی جدید', 'finding', id, `${code}: ${newF.title}`)
        .catch(() => showToast('warning', 'یافته ذخیره شد، اما ثبت رویداد ممیزی ناموفق بود.'));
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot, findings: [newF, ...snapshot.findings],
      auditEvents: appendAudit(snapshot, 'ثبت یافته ایمنی جدید', 'finding', id, `${code}: ${newF.title}`),
    };
    await persistSnapshot(nextSnap);
    if (!effectiveOnline && environment === 'demo') await enqueueOfflineOp('finding', id, 'upsert', { code }, now, opId);
    showToast('success', `یافته ${code} ثبت شد.`);
    return newF;
  };

  const updateFindingStatus: HseContextValue['updateFindingStatus'] = async (findingId, nextStatus, note) => {
    const user = requireUser();
    const target = snapshot.findings.find((f) => f.id === findingId);
    if (!target) throw new Error('یافته مورد نظر یافت نشد.');
    if (environment === 'production' && !effectiveOnline) throw new Error('تغییر وضعیت یافته عملیاتی در حالت آفلاین مجاز نیست.');
    if ((nextStatus === 'closed' || nextStatus === 'rejected') && !canVerifyAndCloseFinding(user.role, effectiveOnline)) {
      throw new Error(user.role === 'hse_manager' ? 'تایید نهایی در حالت آفلاین مجاز نیست.' : 'فقط مدیر HSE مجاز به تایید نهایی و بستن یافته است.');
    }
    if (!canUpdateDepartmentAction(user.role, user.department_id, target.department_id)) {
      throw new Error('شما مجوز تغییر وضعیت یافته‌های این واحد را ندارید.');
    }
    const now = new Date().toISOString();
    const updatedFinding: Finding = {
      ...target, status: nextStatus,
      verified_by: nextStatus === 'closed' ? user.id : target.verified_by,
      verified_at: nextStatus === 'closed' ? now : target.verified_at,
      status_history: [...target.status_history, {
        from: target.status, to: nextStatus, changed_by: user.full_name,
        changed_at: now, note: note || 'تغییر وضعیت در گردش کار',
      }],
      sync_state: environment === 'production' || effectiveOnline ? 'synced' : 'pending_sync', updated_at: now,
    };
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { data, error } = await sb.rpc('update_finding_status_with_audit', {
        p_finding_id: findingId,
        p_expected_updated_at: target.updated_at,
        p_next_status: nextStatus,
        p_note: note || 'تغییر وضعیت در گردش کار',
      });
      if (error) throw new Error(`به‌روزرسانی یافته و ثبت رویداد ممیزی ناموفق بود: ${error.message}`);
      if (!data) throw new Error('پاسخ سرور برای به‌روزرسانی یافته خالی بود؛ صفحه را تازه‌سازی کنید.');
      updatedFinding.status_history = data.status_history || updatedFinding.status_history;
      updatedFinding.verified_by = data.verified_by || null;
      updatedFinding.verified_at = data.verified_at || null;
      updatedFinding.updated_at = data.updated_at || now;
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot, findings: snapshot.findings.map((f) => (f.id === findingId ? updatedFinding : f)),
      auditEvents: appendAudit(snapshot, `تغییر وضعیت یافته به ${nextStatus}`, 'finding', findingId, `${target.code}: ${target.status} -> ${nextStatus}`),
    };
    await persistSnapshot(nextSnap);
    if (!effectiveOnline && environment === 'demo') await enqueueOfflineOp('finding', findingId, 'status_change', { nextStatus }, target.updated_at, makeUuid());
    showToast('success', `وضعیت یافته ${target.code} به‌روزرسانی شد.`);
  };

    const createCorrectiveAction: HseContextValue['createCorrectiveAction'] = async (input) => {
    const user = requireUser();
    if (environment === 'production' && !effectiveOnline) throw new Error('ثبت اقدام اصلاحی عملیاتی در حالت آفلاین مجاز نیست.');
    const now = new Date().toISOString();
    const id = makeUuid();
    const code = `CAPA-1405-${String(snapshot.correctiveActions.length + 1).padStart(3, '0')}`;
    const newCa: CorrectiveAction = {
      id, organization_id: snapshot.organization.id, code, finding_id: input.findingId || null,
      incident_id: input.incidentId || null, department_id: input.departmentId,
      assigned_to: input.assignedTo || '', action_type: input.actionType,
      description: input.description.trim(), preventive_measure: input.preventiveMeasure.trim(),
      due_date: input.dueDate, completed_at: null, evidence_note: '',
      verification_status: 'pending', status: 'open', created_at: now, updated_at: now,
    };
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { error } = await sb.from('corrective_actions').insert({
        id, organization_id: newCa.organization_id, code, finding_id: newCa.finding_id,
        incident_id: newCa.incident_id, department_id: newCa.department_id,
        assigned_to: newCa.assigned_to || null, action_type: newCa.action_type,
        description: newCa.description, preventive_measure: newCa.preventive_measure || null,
        due_date: newCa.due_date, completed_at: null, evidence_note: '', evidence_path: null,
        verification_status: 'pending', status: 'open', created_by: user.id, updated_by: user.id,
        created_at: now, updated_at: now,
      });
      if (error) throw new Error(`ثبت اقدام اصلاحی در سرور ناموفق بود: ${error.message}`);
      await writeCloudAuditEvent(sb, user, snapshot.organization.id, 'ایجاد اقدام اصلاحی/پیشگیرانه', 'corrective_action', id, code)
        .catch(() => showToast('warning', 'اقدام ذخیره شد، اما ثبت رویداد ممیزی ناموفق بود.'));
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot, correctiveActions: [newCa, ...snapshot.correctiveActions],
      auditEvents: appendAudit(snapshot, 'ایجاد اقدام اصلاحی/پیشگیرانه', 'corrective_action', id, code),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `اقدام ${code} ثبت شد.`);
  };

  const updateCorrectiveAction: HseContextValue['updateCorrectiveAction'] = async (actionId, patch) => {
    const user = requireUser();
    const ca = snapshot.correctiveActions.find((c) => c.id === actionId);
    if (!ca) throw new Error('اقدام اصلاحی یافت نشد.');
    if (environment === 'production' && !effectiveOnline) throw new Error('ویرایش اقدام اصلاحی عملیاتی در حالت آفلاین مجاز نیست.');
    if (!canUpdateDepartmentAction(user.role, user.department_id, ca.department_id)) throw new Error('دسترسی تغییر این اقدام اصلاحی را ندارید.');
    if ((patch.status === 'closed' || patch.verification_status === 'verified') && !canVerifyAndCloseFinding(user.role, effectiveOnline)) {
      throw new Error(effectiveOnline ? 'تایید نهایی اقدام اصلاحی فقط توسط مدیر HSE انجام می‌شود.' : 'تایید نهایی در حالت آفلاین مجاز نیست.');
    }
    const now = new Date().toISOString();
    const updated: CorrectiveAction = {
      ...ca, ...patch, completed_at: patch.status === 'closed' ? now : ca.completed_at, updated_at: now,
    };
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { data, error } = await sb.from('corrective_actions').update({
        status: updated.status, verification_status: updated.verification_status,
        description: updated.description, preventive_measure: updated.preventive_measure || null,
        assigned_to: updated.assigned_to || null, due_date: updated.due_date,
        completed_at: updated.completed_at, evidence_note: updated.evidence_note || null,
        updated_by: user.id, updated_at: now,
      }).eq('id', actionId).eq('organization_id', snapshot.organization.id).select('id').maybeSingle();
      if (error) throw new Error(`به‌روزرسانی اقدام اصلاحی در سرور ناموفق بود: ${error.message}`);
      if (!data) throw new Error('اقدام اصلاحی در سرور یافت نشد یا دسترسی کافی ندارید.');
      await writeCloudAuditEvent(sb, user, snapshot.organization.id, 'به‌روزرسانی اقدام اصلاحی', 'corrective_action', actionId, `${ca.code} -> ${updated.status}`)
        .catch(() => showToast('warning', 'اقدام به‌روزرسانی شد، اما ثبت رویداد ممیزی ناموفق بود.'));
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot, correctiveActions: snapshot.correctiveActions.map((c) => (c.id === actionId ? updated : c)),
      auditEvents: appendAudit(snapshot, 'به‌روزرسانی اقدام اصلاحی', 'corrective_action', actionId, `${ca.code} -> ${updated.status}`),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `اقدام ${ca.code} به‌روزرسانی شد.`);
  };

    // Module D: Assets & QR
  const registerAsset: HseContextValue['registerAsset'] = async (input) => {
    const user = requireUser();
    if (!canManageAssetsAndRisks(user.role)) {
      throw new Error('فقط مدیر یا کارشناس HSE مجاز به ثبت تجهیز ایمنی است.');
    }
    const now = new Date().toISOString();
    const id = makeUuid();
    const newAsset: Asset = {
      ...input,
      id,
      organization_id: snapshot.organization.id,
      maintenance_history: [
        {
          date: now,
          summary: 'ثبت اولیه تجهیز در سامانه HSE',
          technician: user.full_name,
        },
      ],
      created_at: now,
      updated_at: now,
    };
    const sb = environment === 'production' ? getSupabaseClient() : null;
    if (environment === 'production') {
      if (!sb) throw new Error('اتصال Supabase برای ثبت تجهیزات عملیاتی تنظیم نشده است.');
      if (!effectiveOnline) throw new Error('برای ثبت تجهیز در پایگاه داده مرکزی باید اتصال اینترنت برقرار باشد.');
      const { error } = await sb.from('assets').insert({
        ...newAsset,
        created_by: user.id,
        updated_by: user.id,
      });
      if (error) throw new Error(`ثبت تجهیز در پایگاه داده مرکزی ناموفق بود: ${error.message}`);
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      assets: [newAsset, ...snapshot.assets],
      auditEvents: appendAudit(snapshot, 'ثبت تجهیز ایمنی جدید', 'asset', id, `${newAsset.asset_code} - ${newAsset.name}`),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `تجهیز ${newAsset.asset_code} با کد QR ثبت شد.`);
    return newAsset;
  };

  const updateAsset: HseContextValue['updateAsset'] = async (assetId, input) => {
    const user = requireUser();
    if (!canManageAssetsAndRisks(user.role)) {
      throw new Error('فقط مدیر یا کارشناس HSE مجاز به ویرایش شناسنامه تجهیزات است.');
    }
    const existing = snapshot.assets.find((asset) => asset.id === assetId);
    if (!existing || existing.organization_id !== snapshot.organization.id) {
      throw new Error('تجهیز مورد نظر در سازمان جاری یافت نشد.');
    }
    if (environment === 'production' && !effectiveOnline) {
      throw new Error('برای ویرایش شناسنامه تجهیز در پایگاه داده مرکزی، اتصال اینترنت باید برقرار باشد.');
    }

    const updatedFields = {
      name: input.name.trim(),
      asset_type: input.asset_type,
      location_id: input.location_id,
      department_id: input.department_id,
      manufacturer: input.manufacturer.trim(),
      model: input.model.trim(),
      serial_number: input.serial_number.trim(),
      inspection_frequency: input.inspection_frequency,
    };
    if (!updatedFields.name) throw new Error('نام تجهیز الزامی است.');
    if (!snapshot.locations.some((location) =>
      location.id === updatedFields.location_id &&
      location.organization_id === snapshot.organization.id &&
      (location.is_active || location.id === existing.location_id)
    )) {
      throw new Error('موقعیت انتخاب‌شده معتبر یا فعال نیست.');
    }
    if (!snapshot.departments.some((department) =>
      department.id === updatedFields.department_id &&
      department.organization_id === snapshot.organization.id &&
      (department.status === 'active' || department.id === existing.department_id)
    )) {
      throw new Error('واحد بهره‌بردار انتخاب‌شده معتبر نیست.');
    }

    const changedFields = Object.fromEntries(
      Object.entries(updatedFields)
        .filter(([key, value]) => existing[key as keyof Asset] !== value)
        .map(([key, value]) => [key, { from: existing[key as keyof Asset], to: value }])
    );
    if (Object.keys(changedFields).length === 0) {
      showToast('success', 'تغییری در شناسنامه تجهیز اعمال نشد.');
      return;
    }

    const now = new Date().toISOString();
    const updatedAsset: Asset = { ...existing, ...updatedFields, updated_at: now };
    const sb = environment === 'production' ? getSupabaseClient() : null;
    let auditFailed = false;
    if (environment === 'production') {
      if (!sb) throw new Error('اتصال Supabase برای ویرایش تجهیزات عملیاتی تنظیم نشده است.');
      const { data, error } = await sb.from('assets')
        .update({ ...updatedFields, updated_by: user.id, updated_at: now })
        .eq('id', assetId)
        .eq('organization_id', snapshot.organization.id)
        .select('id')
        .maybeSingle();
      if (error) throw new Error(`ویرایش شناسنامه در پایگاه داده مرکزی ناموفق بود: ${error.message}`);
      if (!data) throw new Error('تجهیز ویرایش نشد؛ رکورد یافت نشد یا دسترسی کافی ندارید.');

      const { error: auditError } = await sb.from('audit_events').insert({
        organization_id: snapshot.organization.id,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        action: 'ویرایش شناسنامه تجهیز',
        entity_type: 'asset',
        entity_id: assetId,
        details: { asset_code: existing.asset_code, changes: changedFields },
      });
      if (auditError) auditFailed = true;
    }

    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      assets: snapshot.assets.map((asset) => asset.id === assetId ? updatedAsset : asset),
      auditEvents: appendAudit(
        snapshot,
        'ویرایش شناسنامه تجهیز',
        'asset',
        assetId,
        JSON.stringify({ asset_code: existing.asset_code, changes: changedFields })
      ),
    };
    await persistSnapshot(nextSnap);
    showToast(
      auditFailed ? 'warning' : 'success',
      auditFailed
        ? `شناسنامه تجهیز ${existing.asset_code} به‌روزرسانی شد، اما ثبت رویداد ممیزی در سرور ناموفق بود.`
        : `شناسنامه تجهیز ${existing.asset_code} به‌روزرسانی شد.`
    );
  };

  const importAssetsBulk: HseContextValue['importAssetsBulk'] = async (items) => {
    const user = requireUser();
    if (!canManageAssetsAndRisks(user.role)) {
      throw new Error('فقط مدیر یا کارشناس HSE مجاز به ورود گروهی تجهیزات است.');
    }
    const now = new Date().toISOString();
    const existingCodes = new Set(snapshot.assets.map((a) => a.asset_code));
    const added: Asset[] = [];
    for (const item of items) {
      if (existingCodes.has(item.asset_code)) continue;
      existingCodes.add(item.asset_code);
      added.push({
        ...item,
        id: makeUuid(),
        organization_id: snapshot.organization.id,
        maintenance_history: [{ date: now, summary: 'ورود گروهی از فایل CSV', technician: user.full_name }],
        created_at: now,
        updated_at: now,
      });
    }
    const sb = environment === 'production' ? getSupabaseClient() : null;
    if (environment === 'production' && added.length > 0) {
      if (!sb) throw new Error('اتصال Supabase برای ورود گروهی تجهیزات تنظیم نشده است.');
      if (!effectiveOnline) throw new Error('برای ورود گروهی تجهیزات باید اتصال اینترنت برقرار باشد.');
      const rows = added.map((asset) => ({ ...asset, created_by: user.id, updated_by: user.id }));
      const { error } = await sb.from('assets').insert(rows);
      if (error) throw new Error(`ورود گروهی به پایگاه داده مرکزی ناموفق بود: ${error.message}`);
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      assets: [...added, ...snapshot.assets],
      auditEvents: appendAudit(snapshot, 'ورود گروهی تجهیزات', 'asset', snapshot.organization.id, `${added.length} تجهیز اضافه شد`),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `${added.length} تجهیز جدید با موفقیت وارد سامانه شد.`);
    return added.length;
  };

  const recordAssetInspection: HseContextValue['recordAssetInspection'] = async (input) => {
    const user = requireUser();
    const ast = snapshot.assets.find((a) => a.id === input.assetId);
    if (!ast) throw new Error('تجهیز یافت نشد.');
    const now = new Date().toISOString();
    const insp: AssetInspection = {
      id: makeUuid(),
      organization_id: snapshot.organization.id,
      asset_id: ast.id,
      inspector_id: user.id,
      inspected_at: now,
      condition_result: input.conditionResult,
      notes: input.notes,
      next_due_date: input.nextDueDate,
      created_at: now,
    };
    const nextAssetStatus: Asset['status'] =
      input.conditionResult === 'defective'
        ? 'defective'
        : input.conditionResult === 'needs_maintenance'
        ? 'due_soon'
        : 'operational';
    const updatedAsset: Asset = {
      ...ast,
      last_inspection_date: now,
      next_inspection_date: input.nextDueDate,
      status: nextAssetStatus,
      maintenance_history: [
        { date: now, summary: input.notes || `بازرسی تجهیز (${input.conditionResult})`, technician: user.full_name },
        ...ast.maintenance_history,
      ],
      updated_at: now,
    };

    const sb = environment === 'production' ? getSupabaseClient() : null;
    if (environment === 'production') {
      if (!sb) throw new Error('اتصال Supabase برای ثبت بازرسی عملیاتی تنظیم نشده است.');
      if (!effectiveOnline) throw new Error('برای ثبت بازرسی در پایگاه داده مرکزی باید اتصال اینترنت برقرار باشد.');
      const { error: inspectionError } = await sb.rpc('record_asset_inspection_bundle', {
        p_inspection_id: insp.id,
        p_asset_id: ast.id,
        p_condition_result: input.conditionResult,
        p_notes: input.notes,
        p_next_due_date: input.nextDueDate,
      });
      if (inspectionError) throw new Error(`ثبت اتمیک بازرسی تجهیز ناموفق بود: ${inspectionError.message}`);
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      assets: snapshot.assets.map((a) => (a.id === ast.id ? updatedAsset : a)),
      assetInspections: [insp, ...snapshot.assetInspections],
      auditEvents: appendAudit(snapshot, 'ثبت بازرسی تجهیز', 'asset_inspection', insp.id, `${ast.asset_code} -> ${nextAssetStatus}`),
    };
    await persistSnapshot(nextSnap);
    if (!effectiveOnline) {
      await enqueueOfflineOp('asset_inspection', insp.id, 'upsert', { assetCode: ast.asset_code }, now, makeUuid());
    }
    showToast('success', `بازرسی تجهیز ${ast.asset_code} ثبت شد.`);
  };

  // Module E: Risk Assessments
  const upsertRiskAssessment: HseContextValue['upsertRiskAssessment'] = async (input) => {
    const user = requireUser();
    if (!canManageAssetsAndRisks(user.role)) throw new Error('فقط تیم HSE مجاز به ثبت یا ویرایش ارزیابی ریسک است.');
    if (environment === 'production' && !effectiveOnline) throw new Error('ثبت ارزیابی ریسک عملیاتی در حالت آفلاین مجاز نیست.');
    const now = new Date().toISOString();
    const initialScore = input.likelihood * input.severity;
    const residualScore = input.residualLikelihood * input.residualSeverity;
    const id = input.id || makeUuid();
    const existing = snapshot.riskAssessments.find((r) => r.id === id);
    const code = existing?.code || `RSK-1405-${String(snapshot.riskAssessments.length + 1).padStart(3, '0')}`;
    const record: RiskAssessment = {
      id, organization_id: snapshot.organization.id, code, activity: input.activity, hazard: input.hazard,
      consequences: input.consequences, department_id: input.departmentId, location_id: input.locationId,
      existing_controls: input.existingControls, likelihood: input.likelihood, severity: input.severity,
      initial_score: initialScore, additional_controls: input.additionalControls, responsible_id: input.responsibleId,
      residual_likelihood: input.residualLikelihood, residual_severity: input.residualSeverity,
      residual_score: residualScore, review_date: input.reviewDate, status: existing?.status || 'active',
      created_at: existing?.created_at || now, updated_at: now,
    };
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { error } = await sb.from('risk_assessments').upsert({
        id, organization_id: record.organization_id, code, activity: record.activity, hazard: record.hazard,
        consequences: record.consequences, department_id: record.department_id,
        location_id: record.location_id || null, existing_controls: record.existing_controls,
        likelihood: record.likelihood, severity: record.severity, additional_controls: record.additional_controls || null,
        responsible_id: record.responsible_id || null, residual_likelihood: record.residual_likelihood,
        residual_severity: record.residual_severity, review_date: record.review_date, status: record.status,
        created_by: user.id, updated_by: user.id, created_at: record.created_at, updated_at: now,
      }, { onConflict: 'id' });
      if (error) throw new Error(`ذخیره ارزیابی ریسک در سرور ناموفق بود: ${error.message}`);
      await writeCloudAuditEvent(sb, user, snapshot.organization.id, existing ? 'ویرایش ارزیابی ریسک' : 'ثبت ارزیابی ریسک',
        'risk_assessment', id, `${code} (${initialScore} -> ${residualScore})`)
        .catch(() => showToast('warning', 'ارزیابی ریسک ذخیره شد، اما ثبت رویداد ممیزی ناموفق بود.'));
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      riskAssessments: existing ? snapshot.riskAssessments.map((r) => (r.id === id ? record : r)) : [record, ...snapshot.riskAssessments],
      auditEvents: appendAudit(snapshot, existing ? 'ویرایش ارزیابی ریسک' : 'ثبت ارزیابی ریسک', 'risk_assessment', id, `${code} (${initialScore} -> ${residualScore})`),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `ارزیابی ریسک ${code} ذخیره شد.`);
  };

    const updateRiskBands: HseContextValue['updateRiskBands'] = async (cfg) => {
    const user = requireUser();
    if (!canManageLocationsAndDepts(user.role)) {
      throw new Error('فقط مدیر HSE یا مدیر ارشد سامانه مجاز به تنظیم بازه‌های ریسک است.');
    }
    if (environment === 'production') {
      if (!effectiveOnline) throw new Error('تغییر تنظیمات ریسک در حالت آفلاین مجاز نیست.');
      if (user.role !== 'super_admin') throw new Error('در محیط عملیاتی، تغییر تنظیمات سازمان فقط توسط Super Admin مجاز است.');
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { data: org, error: readError } = await sb.from('organizations').select('config')
        .eq('id', snapshot.organization.id).single();
      if (readError || !org) throw new Error(readError?.message || 'خواندن تنظیمات سازمان ناموفق بود.');
      const { error } = await sb.from('organizations').update({
        config: { ...((org.config || {}) as Record<string, unknown>), risk_bands: cfg },
        updated_at: new Date().toISOString(),
      }).eq('id', snapshot.organization.id);
      if (error) throw new Error(`ذخیره تنظیمات ماتریس ریسک در سرور ناموفق بود: ${error.message}`);
      await writeCloudAuditEvent(sb, user, snapshot.organization.id, 'تغییر آستانه‌های ماتریس ریسک ۵×۵',
        'risk_config', snapshot.organization.id, JSON.stringify(cfg))
        .catch(() => showToast('warning', 'تنظیمات ذخیره شد، اما ثبت رویداد ممیزی ناموفق بود.'));
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot, riskConfig: cfg,
      auditEvents: appendAudit(snapshot, 'تغییر آستانه‌های ماتریس ریسک ۵×۵', 'risk_config', snapshot.organization.id, JSON.stringify(cfg)),
    };
    await persistSnapshot(nextSnap);
    showToast('success', 'آستانه‌های ماتریس ریسک ۵×۵ به‌روزرسانی شد.');
  };

  // Module F: Permit to Work
  const createPermit: HseContextValue['createPermit'] = async (input) => {
    const user = requireUser();
    if (!input.workDescription.trim()) throw new Error('شرح عملیات الزامی است.');
    if (new Date(input.endTime).getTime() <= new Date(input.startTime).getTime()) {
      throw new Error('زمان پایان مجوز کار باید بعد از زمان شروع باشد.');
    }
    if (!snapshot.locations.some((location) => location.id === input.locationId && location.organization_id === snapshot.organization.id)) {
      throw new Error('موقعیت انتخاب‌شده معتبر نیست.');
    }
    if (!snapshot.departments.some((department) => department.id === input.departmentId && department.organization_id === snapshot.organization.id)) {
      throw new Error('واحد انتخاب‌شده معتبر نیست.');
    }
    const now = new Date().toISOString();
    const id = makeUuid();
    const code = `PTW-1405-${String(snapshot.permits.length + 1).padStart(3, '0')}`;
    const permit: PermitToWork = {
      id,
      organization_id: snapshot.organization.id,
      code,
      permit_type: input.permitType,
      work_description: input.workDescription.trim(),
      location_id: input.locationId,
      department_id: input.departmentId,
      supervisor_id: user.id,
      start_time: input.startTime,
      end_time: input.endTime,
      hazards: input.hazards,
      precautions: input.precautions,
      ppe_required: input.ppeRequired,
      approved_by: null,
      approved_at: null,
      closed_at: null,
      closure_notes: '',
      status: input.submitImmediately ? 'submitted' : 'draft',
      created_by: user.id,
      created_at: now,
      updated_at: now,
    };

    let savedPermit = permit;
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase برای ثبت مجوز عملیاتی تنظیم نشده است.');
      if (!effectiveOnline) throw new Error('ثبت مجوز عملیاتی در حالت آفلاین مجاز نیست.');
      const { data, error } = await sb.from('permits').insert({
        ...permit,
        created_by: user.id,
        updated_by: user.id,
      }).select('*').single();
      if (error || !data) throw new Error(`ثبت مجوز در پایگاه داده مرکزی ناموفق بود: ${error?.message || 'پاسخ خالی از سرور'}`);
      savedPermit = mapPermitRow(data);
    }

    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      permits: [savedPermit, ...snapshot.permits.filter((p) => p.id !== savedPermit.id)],
      auditEvents: appendAudit(snapshot, 'ثبت درخواست مجوز کار', 'permit', savedPermit.id, `${savedPermit.code} (${savedPermit.status})`),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `مجوز کار ${savedPermit.code} ثبت شد.`);
    return savedPermit;
  };


  const updatePermit: HseContextValue['updatePermit'] = async (permitId, expectedUpdatedAt, input) => {
    const user = requireUser();
    const permit = snapshot.permits.find((p) => p.id === permitId && p.organization_id === snapshot.organization.id);
    if (!permit) throw new Error('مجوز کار در سازمان جاری یافت نشد.');
    if (permit.updated_at !== expectedUpdatedAt) throw new Error('این مجوز توسط کاربر دیگری تغییر کرده است. صفحه را تازه‌سازی و اطلاعات جدید را بررسی کنید.');
    const isOwner = permit.created_by === user.id || permit.supervisor_id === user.id;
    const isHse = ['super_admin', 'hse_manager', 'hse_officer'].includes(user.role);
    if (permit.status === 'draft' ? !isOwner : !(isHse && ['submitted', 'under_review'].includes(permit.status))) {
      throw new Error('با توجه به وضعیت مجوز و نقش کاربری، اجازه ویرایش ندارید.');
    }
    if (environment === 'production' && permit.sync_state !== 'synced') throw new Error('ابتدا مجوز محلی را به پایگاه داده مرکزی منتقل کنید.');
    if (!effectiveOnline) throw new Error('ویرایش مجوز فقط در حالت آنلاین امکان‌پذیر است.');
    const description = input.workDescription.trim();
    if (!description) throw new Error('شرح عملیات الزامی است.');
    if (new Date(input.endTime).getTime() <= new Date(input.startTime).getTime()) throw new Error('زمان پایان مجوز باید بعد از زمان شروع باشد.');
    if (!input.changeReason.trim()) throw new Error('ثبت دلیل ویرایش الزامی است.');
    if (!snapshot.locations.some((x) => x.id === input.locationId && x.organization_id === snapshot.organization.id)
      || !snapshot.departments.some((x) => x.id === input.departmentId && x.organization_id === snapshot.organization.id)) {
      throw new Error('موقعیت یا واحد انتخاب‌شده معتبر نیست.');
    }
    let updated: PermitToWork;
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase برقرار نیست.');
      const result = await sb.rpc('update_permit', {
        p_permit_id: permitId,
        p_expected_updated_at: expectedUpdatedAt,
        p_changes: {
          permit_type: input.permitType, work_description: description,
          location_id: input.locationId, department_id: input.departmentId,
          start_time: input.startTime, end_time: input.endTime,
          hazards: input.hazards, precautions: input.precautions,
          ppe_required: input.ppeRequired, change_reason: input.changeReason.trim(),
        },
      });
      if (result.error || !result.data) throw new Error('ویرایش مجوز در سرور ناموفق بود: ' + (result.error?.message || 'پاسخ خالی از سرور'));
      updated = mapPermitRow(Array.isArray(result.data) ? result.data[0] : result.data);
    } else {
      const now = new Date().toISOString();
      const hseEdit = isHse && permit.status !== 'draft';
      updated = { ...permit, permit_type: input.permitType, work_description: description,
        location_id: input.locationId, department_id: input.departmentId,
        start_time: input.startTime, end_time: input.endTime, hazards: input.hazards,
        precautions: input.precautions, ppe_required: input.ppeRequired,
        status: hseEdit ? 'under_review' : 'draft',
        approved_by: hseEdit ? null : permit.approved_by,
        approved_at: hseEdit ? null : permit.approved_at, updated_at: now };
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      permits: snapshot.permits.map((p) => p.id === permitId ? updated : p),
      auditEvents: appendAudit(snapshot, 'ویرایش اطلاعات مجوز کار', 'permit', permitId,
        JSON.stringify({ reason: input.changeReason.trim(), status: updated.status })),
    };
    await persistSnapshot(nextSnap);
    showToast('success', 'مجوز ' + updated.code + ' به‌روزرسانی شد.');
    return updated;
  };

  const returnPermitForRevision: HseContextValue['returnPermitForRevision'] = async (permitId, reason) => {
    const user = requireUser();
    const permit = snapshot.permits.find((p) => p.id === permitId && p.organization_id === snapshot.organization.id);
    if (!permit) throw new Error('مجوز کار یافت نشد.');
    if (environment === 'production' && permit.sync_state !== 'synced') throw new Error('ابتدا مجوز محلی را به پایگاه داده مرکزی منتقل کنید.');
    if (!['super_admin', 'hse_manager', 'hse_officer'].includes(user.role)
      || !['submitted', 'under_review'].includes(permit.status)) throw new Error('فقط تیم HSE می‌تواند مجوز در حال بررسی را برای اصلاح بازگرداند.');
    if (!reason.trim()) throw new Error('دلیل بازگشت برای اصلاح الزامی است.');
    if (!effectiveOnline) throw new Error('بازگرداندن مجوز برای اصلاح فقط در حالت آنلاین امکان‌پذیر است.');
    let updated: PermitToWork;
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase برقرار نیست.');
      const result = await sb.rpc('return_permit_for_revision', { p_permit_id: permitId, p_reason: reason.trim() });
      if (result.error || !result.data) throw new Error('بازگرداندن مجوز ناموفق بود: ' + (result.error?.message || 'پاسخ خالی از سرور'));
      updated = mapPermitRow(Array.isArray(result.data) ? result.data[0] : result.data);
    } else {
      updated = { ...permit, status: 'draft', approved_by: null, approved_at: null, updated_at: new Date().toISOString() };
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      permits: snapshot.permits.map((p) => p.id === permitId ? updated : p),
      auditEvents: appendAudit(snapshot, 'بازگرداندن مجوز برای اصلاح', 'permit', permitId, reason.trim()),
    };
    await persistSnapshot(nextSnap);
    showToast('success', 'مجوز ' + permit.code + ' برای اصلاح بازگردانده شد.');
  };

  const transitionPermitStatus: HseContextValue['transitionPermitStatus'] = async (permitId, nextStatus, closureNotes) => {
    const user = requireUser();
    const permit = snapshot.permits.find((p) => p.id === permitId);
    if (!permit || permit.organization_id !== snapshot.organization.id) throw new Error('مجوز کار در سازمان جاری یافت نشد.');
    if (environment === 'production' && permit.sync_state !== 'synced') {
      throw new Error('این مجوز قبلاً فقط در حافظه مرورگر ذخیره شده است. ابتدا آن را به پایگاه داده مرکزی منتقل کنید.');
    }
    const isOwner = permit.created_by === user.id || permit.supervisor_id === user.id;
    if (!canTransitionPermitStatus(permit.status, nextStatus, user.role, effectiveOnline, isOwner)) {
      throw new Error('این تغییر وضعیت با نقش کاربر، وضعیت فعلی مجوز یا شرایط اتصال مجاز نیست.');
    }

    let updated: PermitToWork;
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase برای تغییر وضعیت مجوز عملیاتی تنظیم نشده است.');
      if (!effectiveOnline) throw new Error('تغییر وضعیت مجوز عملیاتی در حالت آفلاین مجاز نیست.');
      const { data, error } = await sb.rpc('transition_permit_status', {
        p_permit_id: permitId,
        p_next_status: nextStatus,
        p_closure_notes: closureNotes ?? null,
      });
      if (error || !data) throw new Error(`ثبت تغییر وضعیت در پایگاه داده مرکزی ناموفق بود: ${error?.message || 'پاسخ خالی از سرور'}`);
      const row = Array.isArray(data) ? data[0] : data;
      updated = mapPermitRow(row);
    } else {
      const now = new Date().toISOString();
      updated = {
        ...permit,
        status: nextStatus,
        approved_by: nextStatus === 'approved' ? user.id : permit.approved_by,
        approved_at: nextStatus === 'approved' ? now : permit.approved_at,
        closed_at: nextStatus === 'completed' ? now : permit.closed_at,
        closure_notes: closureNotes ?? permit.closure_notes,
        updated_at: now,
      };
    }

    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      permits: snapshot.permits.map((p) => (p.id === permitId ? updated : p)),
      auditEvents: appendAudit(snapshot, `تغییر وضعیت مجوز کار به ${nextStatus}`, 'permit', permitId, `${permit.code}: ${permit.status} -> ${nextStatus}`),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `وضعیت مجوز ${permit.code} به «${nextStatus}» تغییر یافت.`);
  };

  const syncLocalPermitToCloud: HseContextValue['syncLocalPermitToCloud'] = async (permitId) => {
    const user = requireUser();
    if (environment !== 'production') throw new Error('انتقال مجوز محلی فقط در محیط عملیاتی کاربرد دارد.');
    if (!effectiveOnline) throw new Error('برای انتقال مجوز به پایگاه داده مرکزی اتصال اینترنت لازم است.');
    const permit = snapshot.permits.find((item) => item.id === permitId && item.organization_id === snapshot.organization.id);
    if (!permit) throw new Error('مجوز محلی در سازمان جاری یافت نشد.');
    if (permit.sync_state === 'synced') return;
    if (permit.created_by !== user.id || permit.supervisor_id !== user.id) {
      throw new Error('برای انتقال این مجوز، باید با همان حسابی وارد شوید که درخواست را ثبت کرده است.');
    }
    const sb = getSupabaseClient();
    if (!sb) throw new Error('اتصال Supabase برای انتقال مجوز تنظیم نشده است.');
    const { data, error } = await sb.rpc('import_legacy_permit', { p_permit: permit });
    if (error || !data) throw new Error(`انتقال مجوز به پایگاه داده مرکزی ناموفق بود: ${error?.message || 'پاسخ خالی از سرور'}`);
    const row = Array.isArray(data) ? data[0] : data;
    const savedPermit = mapPermitRow(row);
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      permits: snapshot.permits.map((item) => item.id === permitId ? savedPermit : item),
      auditEvents: appendAudit(snapshot, 'انتقال مجوز محلی به پایگاه داده مرکزی', 'permit', permitId, permit.code),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `مجوز ${permit.code} به پایگاه داده مرکزی منتقل شد.`);
  };

  // Module G: Incidents
  const createIncident: HseContextValue['createIncident'] = async (input) => {
    const user = requireUser();
    if (environment === 'production' && !effectiveOnline) throw new Error('ثبت حادثه عملیاتی در حالت آفلاین مجاز نیست.');
    const now = new Date().toISOString();
    const id = makeUuid();
    const code = `INC-1405-${String(snapshot.incidents.length + 1).padStart(3, '0')}`;
    const inc: Incident = {
      id, organization_id: snapshot.organization.id, code, incident_type: input.incidentType,
      occurred_at: input.occurredAt, location_id: input.locationId, department_id: input.departmentId,
      title: input.title.trim(), description: input.description.trim(), immediate_action: input.immediateAction.trim(),
      investigation_findings: input.investigationFindings.trim(), root_cause: input.rootCause.trim(),
      sensitive_notes_restricted: input.sensitiveNotes.trim(), is_confidential: input.isConfidential,
      status: 'reported', reported_by: user.id, created_at: now, updated_at: now,
    };
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { data: savedIncident, error } = await sb.rpc('create_incident_with_sensitive_notes', {
        p_incident_id: id,
        p_code: code,
        p_incident_type: inc.incident_type,
        p_occurred_at: inc.occurred_at,
        p_location_id: inc.location_id,
        p_department_id: inc.department_id,
        p_title: inc.title,
        p_description: inc.description,
        p_immediate_action: inc.immediate_action,
        p_investigation_findings: inc.investigation_findings || '',
        p_root_cause: inc.root_cause || '',
        p_is_confidential: inc.is_confidential,
        p_medical_notes: inc.sensitive_notes_restricted || '',
      });
      if (error || !savedIncident) throw new Error(`ثبت حادثه در پایگاه داده مرکزی ناموفق بود: ${error?.message || 'پاسخ خالی سرور'}`);
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot, incidents: [inc, ...snapshot.incidents],
      auditEvents: appendAudit(snapshot, 'ثبت گزارش حادثه / شبه حادثه', 'incident', id, `${code}: ${inc.title}`),
    };
    await persistSnapshot(nextSnap);
    if (!effectiveOnline && environment === 'demo') await enqueueOfflineOp('incident', id, 'upsert', { code }, now, makeUuid());
    showToast('success', `گزارش حادثه ${code} ثبت شد.`);
    return inc;
  };

  const updateIncident: HseContextValue['updateIncident'] = async (id, patch) => {
    const user = requireUser();
    if (!canManageAssetsAndRisks(user.role)) throw new Error('فقط تیم HSE مجاز به ویرایش پرونده بررسی حادثه است.');
    const existing = snapshot.incidents.find((i) => i.id === id);
    if (!existing) throw new Error('حادثه یافت نشد.');
    if (environment === 'production' && !effectiveOnline) throw new Error('ویرایش حادثه عملیاتی در حالت آفلاین مجاز نیست.');
    const now = new Date().toISOString();
    const updated: Incident = { ...existing, ...patch, updated_at: now };
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { data, error } = await sb.rpc('update_incident_with_sensitive_notes', {
        p_incident_id: id,
        p_status: updated.status,
        p_investigation_findings: updated.investigation_findings || '',
        p_root_cause: updated.root_cause || '',
        p_immediate_action: updated.immediate_action,
        p_medical_notes: updated.sensitive_notes_restricted || '',
      });
      if (error || !data) throw new Error(`به‌روزرسانی حادثه در سرور ناموفق بود: ${error?.message || 'پاسخ خالی سرور'}`);
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot, incidents: snapshot.incidents.map((i) => (i.id === id ? updated : i)),
      auditEvents: appendAudit(snapshot, 'به‌روزرسانی بررسی حادثه', 'incident', id, `${existing.code} -> ${updated.status}`),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `پرونده ${existing.code} به‌روزرسانی شد.`);
  };

    // Admin & Config Actions
  const addLocation: HseContextValue['addLocation'] = async (loc) => {
    const user = requireUser();
    if (!canManageLocationsAndDepts(user.role)) {
      throw new Error('فقط مدیر ارشد یا مدیر HSE مجاز به افزودن موقعیت مکانی است.');
    }
    const now = new Date().toISOString();
    const sb = environment === 'production' ? getSupabaseClient() : null;
    if (environment === 'production' && !sb) {
      throw new Error('اتصال Supabase برقرار نیست؛ موقعیت مکانی در محیط عملیاتی ذخیره نشد.');
    }

    let newLoc: HotelLocation = {
      ...loc,
      id: makeUuid(),
      organization_id: snapshot.organization.id,
      created_at: now,
      updated_at: now,
    };
    if (sb) {
      const { data, error } = await sb.from('locations').insert({
        organization_id: snapshot.organization.id,
        code: loc.code,
        name: loc.name,
        floor_or_zone: loc.floor_or_zone,
        category: loc.category,
        is_active: loc.is_active,
      }).select('*').single();
      if (error || !data) throw new Error(error?.message || 'ذخیره موقعیت مکانی در پایگاه داده مرکزی ناموفق بود.');
      newLoc = {
        id: data.id, organization_id: data.organization_id, code: data.code,
        name: data.name, floor_or_zone: data.floor_or_zone, category: data.category,
        is_active: data.is_active, created_at: data.created_at, updated_at: data.updated_at,
      };
    }

    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      locations: [newLoc, ...snapshot.locations],
      auditEvents: appendAudit(snapshot, 'افزودن موقعیت مکانی جدید', 'location', newLoc.id, newLoc.name),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `موقعیت «${newLoc.name}» در ${sb ? 'پایگاه داده مرکزی' : 'محیط دمو'} ذخیره شد.`);
  };

  const toggleLocationActive: HseContextValue['toggleLocationActive'] = async (id) => {
    const user = requireUser();
    if (!canManageLocationsAndDepts(user.role)) {
      throw new Error('عدم دسترسی برای تغییر وضعیت موقعیت.');
    }
    const existing = snapshot.locations.find((l) => l.id === id);
    if (!existing) throw new Error('موقعیت مکانی یافت نشد.');
    const now = new Date().toISOString();
    const nextActive = !existing.is_active;
    const sb = environment === 'production' ? getSupabaseClient() : null;
    if (environment === 'production' && !sb) {
      throw new Error('اتصال Supabase برقرار نیست؛ وضعیت موقعیت تغییر نکرد.');
    }
    if (sb) {
      const { error } = await sb.from('locations')
        .update({ is_active: nextActive, updated_at: now })
        .eq('id', id).eq('organization_id', snapshot.organization.id);
      if (error) throw new Error(error.message || 'به‌روزرسانی موقعیت در پایگاه داده مرکزی ناموفق بود.');
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      locations: snapshot.locations.map((l) => (l.id === id ? { ...l, is_active: nextActive, updated_at: now } : l)),
      auditEvents: appendAudit(snapshot, 'تغییر وضعیت فعال/غیرفعال موقعیت', 'location', id, 'تغییر وضعیت مکانی'),
    };
    await persistSnapshot(nextSnap);
    showToast('success', 'وضعیت موقعیت مکانی به‌روزرسانی شد.');
  };

  const deleteLocation: HseContextValue['deleteLocation'] = async (id) => {
    const user = requireUser();
    if (!canManageLocationsAndDepts(user.role)) throw new Error('فقط مدیر ارشد یا مدیر HSE مجاز به حذف موقعیت است.');
    const existing = snapshot.locations.find((l) => l.id === id);
    if (!existing) throw new Error('موقعیت مکانی یافت نشد.');

    const referenced =
      snapshot.assets.some((x) => x.location_id === id) ||
      snapshot.inspections.some((x) => x.location_id === id) ||
      snapshot.findings.some((x) => x.location_id === id) ||
      snapshot.incidents.some((x) => x.location_id === id) ||
      snapshot.permits.some((x) => x.location_id === id) ||
      snapshot.riskAssessments.some((x) => x.location_id === id);
    if (referenced) throw new Error('این موقعیت به یک یا چند رکورد عملیاتی متصل است؛ ابتدا وابستگی‌ها را اصلاح کنید.');

    const sb = environment === 'production' ? getSupabaseClient() : null;
    if (environment === 'production' && !sb) throw new Error('اتصال Supabase برقرار نیست؛ موقعیت حذف نشد.');
    if (sb) {
      const { data, error } = await sb.from('locations').delete()
        .eq('id', id).eq('organization_id', snapshot.organization.id).select('id').maybeSingle();
      if (error) {
        if (error.code === '23503') throw new Error('حذف ممکن نیست؛ این موقعیت در یک یا چند رکورد دیگر استفاده شده است.');
        throw new Error(error.message || 'حذف موقعیت از پایگاه داده مرکزی ناموفق بود.');
      }
      if (!data) throw new Error('موقعیت حذف نشد؛ رکورد یافت نشد یا دسترسی کافی ندارید.');
      const { error: auditError } = await sb.from('audit_events').insert({
        organization_id: snapshot.organization.id,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        action: 'حذف موقعیت مکانی',
        entity_type: 'location',
        entity_id: id,
        details: existing.name,
      });
      if (auditError) showToast('warning', 'موقعیت حذف شد، اما ثبت رویداد ممیزی در سرور ناموفق بود.');
    }

    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      locations: snapshot.locations.filter((l) => l.id !== id),
      auditEvents: appendAudit(snapshot, 'حذف موقعیت مکانی', 'location', id, existing.name),
    };
    await persistSnapshot(nextSnap);
    if (!sb) showToast('success', 'موقعیت از محیط دمو حذف شد.');
    else showToast('success', 'موقعیت از پایگاه داده مرکزی حذف شد.');
  };

  const addDepartment: HseContextValue['addDepartment'] = async (dept) => {
    const user = requireUser();
    if (!canManageLocationsAndDepts(user.role)) {
      throw new Error('فقط مدیر ارشد یا مدیر HSE مجاز به تعریف واحد است.');
    }
    const now = new Date().toISOString();
    const sb = environment === 'production' ? getSupabaseClient() : null;
    if (environment === 'production' && !sb) {
      throw new Error('اتصال Supabase برقرار نیست؛ واحد در محیط عملیاتی ذخیره نشد.');
    }

    let newDept: Department = {
      ...dept,
      id: makeUuid(),
      organization_id: snapshot.organization.id,
      created_at: now,
      updated_at: now,
    };
    if (sb) {
      const { data, error } = await sb.from('departments').insert({
        organization_id: snapshot.organization.id,
        code: dept.code,
        name: dept.name,
        manager_name: dept.manager_name,
        status: dept.status,
      }).select('*').single();
      if (error || !data) throw new Error(error?.message || 'ذخیره واحد در پایگاه داده مرکزی ناموفق بود.');
      newDept = {
        id: data.id, organization_id: data.organization_id, code: data.code,
        name: data.name, manager_name: data.manager_name || '', status: data.status,
        created_at: data.created_at, updated_at: data.updated_at,
      };
    }

    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      departments: [...snapshot.departments, newDept],
      auditEvents: appendAudit(snapshot, 'افزودن واحد جدید', 'department', newDept.id, newDept.name),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `واحد «${newDept.name}» در ${sb ? 'پایگاه داده مرکزی' : 'محیط دمو'} ذخیره شد.`);
  };

  const deleteDepartment: HseContextValue['deleteDepartment'] = async (id) => {
    const user = requireUser();
    if (!canManageLocationsAndDepts(user.role)) throw new Error('فقط مدیر ارشد یا مدیر HSE مجاز به حذف واحد است.');
    const existing = snapshot.departments.find((d) => d.id === id);
    if (!existing) throw new Error('واحد سازمانی یافت نشد.');

    const referenced =
      snapshot.users.some((x) => x.department_id === id) ||
      snapshot.templates.some((x) => x.department_id === id) ||
      snapshot.inspections.some((x) => x.department_id === id) ||
      snapshot.findings.some((x) => x.department_id === id) ||
      snapshot.correctiveActions.some((x) => x.department_id === id) ||
      snapshot.assets.some((x) => x.department_id === id) ||
      snapshot.riskAssessments.some((x) => x.department_id === id) ||
      snapshot.permits.some((x) => x.department_id === id) ||
      snapshot.incidents.some((x) => x.department_id === id);
    if (referenced) throw new Error('این واحد به کاربران یا رکوردهای عملیاتی متصل است؛ ابتدا وابستگی‌ها را اصلاح کنید.');

    const sb = environment === 'production' ? getSupabaseClient() : null;
    if (environment === 'production' && !sb) throw new Error('اتصال Supabase برقرار نیست؛ واحد حذف نشد.');
    if (sb) {
      const [profilesResult, templatesResult] = await Promise.all([
        sb.from('profiles').select('id', { count: 'exact', head: true })
          .eq('organization_id', snapshot.organization.id).eq('department_id', id),
        sb.from('inspection_templates').select('id', { count: 'exact', head: true })
          .eq('organization_id', snapshot.organization.id).eq('department_id', id),
      ]);
      if (profilesResult.error || templatesResult.error) {
        throw new Error((profilesResult.error || templatesResult.error)?.message || 'بررسی وابستگی‌های واحد ناموفق بود.');
      }
      if ((profilesResult.count || 0) > 0 || (templatesResult.count || 0) > 0) {
        throw new Error('این واحد به کاربران یا قالب‌های بازرسی متصل است؛ ابتدا وابستگی‌ها را اصلاح کنید.');
      }

      const { data, error } = await sb.from('departments').delete()
        .eq('id', id).eq('organization_id', snapshot.organization.id).select('id').maybeSingle();
      if (error) {
        if (error.code === '23503') throw new Error('حذف ممکن نیست؛ این واحد در یک یا چند رکورد دیگر استفاده شده است.');
        throw new Error(error.message || 'حذف واحد از پایگاه داده مرکزی ناموفق بود.');
      }
      if (!data) throw new Error('واحد حذف نشد؛ رکورد یافت نشد یا دسترسی کافی ندارید.');
      const { error: auditError } = await sb.from('audit_events').insert({
        organization_id: snapshot.organization.id,
        actor_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        action: 'حذف واحد سازمانی',
        entity_type: 'department',
        entity_id: id,
        details: existing.name,
      });
      if (auditError) showToast('warning', 'واحد حذف شد، اما ثبت رویداد ممیزی در سرور ناموفق بود.');
    }

    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      departments: snapshot.departments.filter((d) => d.id !== id),
      auditEvents: appendAudit(snapshot, 'حذف واحد سازمانی', 'department', id, existing.name),
    };
    await persistSnapshot(nextSnap);
    if (!sb) showToast('success', 'واحد از محیط دمو حذف شد.');
    else showToast('success', 'واحد از پایگاه داده مرکزی حذف شد.');
  };

  const addUserProfile: HseContextValue['addUserProfile'] = async (u) => {
    const user = requireUser();
    if (!canManageSystemAdmin(user.role)) {
      throw new Error('ایجاد کاربر فقط توسط مدیر ارشد سامانه (Super Admin) مجاز است.');
    }
    const now = new Date().toISOString();
    let profile: UserProfile = {
      ...u,
      id: makeUuid(),
      organization_id: snapshot.organization.id,
      created_at: now,
      updated_at: now,
    };

    if (environment === 'production') {
      if (!effectiveOnline) throw new Error('برای دعوت کاربر جدید باید اتصال اینترنت برقرار باشد.');
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { data, error } = await sb.functions.invoke('manage-user', {
        body: { action: 'create', full_name: u.full_name, email: u.email, role: u.role, department_id: u.department_id || null },
      });
      if (error || !data?.profile) throw new Error(error?.message || data?.error || 'ایجاد کاربر در Supabase ناموفق بود.');
      const p = data.profile;
      profile = {
        id: p.id, organization_id: p.organization_id, full_name: p.full_name, email: p.email,
        role: p.role, department_id: p.department_id || '', status: p.status,
        created_at: p.created_at, updated_at: p.updated_at,
      };
    }

    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      users: [...snapshot.users.filter((existing) => existing.id !== profile.id), profile],
      auditEvents: appendAudit(snapshot, 'ایجاد کاربر جدید', 'profile', profile.id, `${profile.email} (${profile.role})`),
    };
    await persistSnapshot(nextSnap);
    showToast('success', environment === 'production'
      ? `دعوت‌نامه ورود برای «${profile.email}» ارسال شد.`
      : `کاربر «${profile.full_name}» در محیط دمو اضافه شد.`);
  };

  const updateUserRoleOrStatus: HseContextValue['updateUserRoleOrStatus'] = async (id, role, status) => {
    const user = requireUser();
    if (!canManageSystemAdmin(user.role)) {
      throw new Error('تغییر نقش کاربری فقط توسط مدیر ارشد سامانه مجاز است.');
    }
    if (environment === 'production') {
      if (!effectiveOnline) throw new Error('برای تغییر دسترسی کاربران باید اتصال اینترنت برقرار باشد.');
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { data, error } = await sb.functions.invoke('manage-user', {
        body: { action: 'update', user_id: id, role, status },
      });
      if (error || !data?.profile) throw new Error(error?.message || data?.error || 'به‌روزرسانی کاربر در Supabase ناموفق بود.');
    }
    const now = new Date().toISOString();
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot,
      users: snapshot.users.map((u) => (u.id === id ? { ...u, role, status, updated_at: now } : u)),
      auditEvents: appendAudit(snapshot, 'تغییر نقش/وضعیت کاربر', 'profile', id, `${role} / ${status}`),
    };
    await persistSnapshot(nextSnap);
    showToast('success', environment === 'production'
      ? 'نقش و وضعیت کاربر در Supabase و Auth به‌روزرسانی شد.'
      : 'اطلاعات دسترسی کاربر در محیط دمو به‌روزرسانی شد.');
  };

  const createTemplate: HseContextValue['createTemplate'] = async (input) => {
    const user = requireUser();
    if (!canCreateInspection(user.role)) throw new Error('فقط تیم HSE مجاز به ایجاد قالب چک‌لیست است.');
    if (environment === 'production' && !effectiveOnline) throw new Error('ایجاد قالب عملیاتی در حالت آفلاین مجاز نیست.');
    const now = new Date().toISOString();
    const tmplId = makeUuid();
    const tmpl: InspectionTemplate = {
      id: tmplId, organization_id: snapshot.organization.id, title: input.title.trim(),
      schedule_type: input.scheduleType, department_id: input.departmentId, status: 'active',
      items: input.questions.map((q, idx) => ({
        id: makeUuid(), organization_id: snapshot.organization.id, template_id: tmplId,
        sort_order: idx + 1, question: q.question.trim(), category: q.category || 'عمومی HSE',
        is_critical: q.isCritical,
      })),
      created_at: now, updated_at: now,
    };
    if (environment === 'production') {
      const sb = getSupabaseClient();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { error } = await sb.rpc('create_inspection_template_bundle', {
        p_template: {
          id: tmpl.id, organization_id: tmpl.organization_id, title: tmpl.title,
          schedule_type: tmpl.schedule_type, department_id: tmpl.department_id || null,
          status: tmpl.status, created_by: user.id, updated_by: user.id, created_at: now, updated_at: now,
        },
        p_items: tmpl.items.map((item) => ({
          id: item.id, organization_id: item.organization_id, template_id: item.template_id,
          sort_order: item.sort_order, question: item.question, category: item.category,
          is_critical: item.is_critical, created_at: now, updated_at: now,
        })),
      });
      if (error) throw new Error(`ذخیره اتمیک قالب چک‌لیست ناموفق بود: ${error.message}. بررسی کنید Migration مرحله دوم اجرا شده باشد.`);
      await writeCloudAuditEvent(sb, user, snapshot.organization.id, 'ایجاد قالب چک‌لیست بازرسی', 'inspection_template', tmplId, tmpl.title)
        .catch(() => showToast('warning', 'قالب ذخیره شد، اما ثبت رویداد ممیزی ناموفق بود.'));
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot, templates: [tmpl, ...snapshot.templates],
      auditEvents: appendAudit(snapshot, 'ایجاد قالب چک‌لیست بازرسی', 'inspection_template', tmplId, tmpl.title),
    };
    await persistSnapshot(nextSnap);
    showToast('success', `قالب «${tmpl.title}» ذخیره شد.`);
  };

    const restoreFromBackupSnapshot: HseContextValue['restoreFromBackupSnapshot'] = async (restored) => {
    const user = requireUser();
    if (!canManageSystemAdmin(user.role) && user.role !== 'hse_manager') {
      throw new Error('بازیابی نسخه پشتیبان فقط توسط مدیر ارشد یا مدیر HSE مجاز است.');
    }
    if (!snapshot.organization.is_demo || !restored.organization.is_demo) {
      throw new Error('بازیابی بکاپ در Production غیرفعال است؛ بازیابی محلی نمی‌تواند داده‌های Supabase را تغییر دهد. برای جلوگیری از نمایش موفقیت کاذب، این عملیات متوقف شد.');
    }
    const stamped: HseDatabaseSnapshot = {
      ...restored,
      auditEvents: appendAudit(restored, 'بازیابی از فایل پشتیبان JSON', 'organization', restored.organization.id, 'بازگردانی نسخه پشتیبان دستی'),
    };
    await persistSnapshot(stamped);
    showToast('success', 'اطلاعات دمو از فایل پشتیبان بازیابی شد.');
  };

  const markNotificationRead: HseContextValue['markNotificationRead'] = async (id) => {
    if (environment === 'production') {
      if (!effectiveOnline) throw new Error('تغییر وضعیت اعلان در حالت آفلاین امکان‌پذیر نیست.');
      const sb = getSupabaseClient();
      const user = requireUser();
      if (!sb) throw new Error('اتصال Supabase در دسترس نیست.');
      const { data, error } = await sb.from('notifications').update({ is_read: true })
        .eq('id', id).eq('organization_id', snapshot.organization.id)
        .eq('user_id', user.id).select('id').maybeSingle();
      if (error) throw new Error(`به‌روزرسانی اعلان در سرور ناموفق بود: ${error.message}`);
      if (!data) throw new Error('اعلان در سرور یافت نشد یا متعلق به این کاربر نیست.');
    }
    const nextSnap: HseDatabaseSnapshot = {
      ...snapshot, notifications: snapshot.notifications.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
    };
    await persistSnapshot(nextSnap);
  };

    // Free-tier quota monitoring
  const quotaStats = useMemo(() => {
    const respKb = snapshot.inspectionResponses.reduce((acc, r) => acc + (r.photo_size_kb || 0), 0);
    const findKb = snapshot.findings.reduce((acc, f) => acc + (f.photo_size_kb || 0), 0);
    const attachmentKb = respKb + findKb;
    const attachmentQuotaKb = (snapshot.organization.storage_quota_mb || 1024) * 1024;
    const attachmentPct = Math.min(100, Number(((attachmentKb / attachmentQuotaKb) * 100).toFixed(2)));

    const approxJsonBytes = JSON.stringify(snapshot).length;
    const estimatedDbKb = Math.round(approxJsonBytes / 1024);
    const dbQuotaKb = (snapshot.organization.db_quota_mb || 500) * 1024;
    const dbPct = Math.min(100, Number(((estimatedDbKb / dbQuotaKb) * 100).toFixed(2)));

    return {
      attachmentKb,
      attachmentPct,
      estimatedDbKb,
      dbPct,
      isWarning: attachmentPct >= 80 || dbPct >= 80,
    };
  }, [snapshot]);

  const value: HseContextValue = {
    environment,
    productionVerified,
    supabaseConfigured,
    snapshot,
    currentUser,
    isLoading,
    isOnline: browserOnline,
    simulatedOffline,
    setSimulatedOffline,
    effectiveOnline,
    syncQueue,
    activeRoute,
    setActiveRoute,
    selectedAssetQrTarget,
    setSelectedAssetQrTarget,
    theme,
    toggleTheme,
    toast,
    showToast,
    loginDemoUser,
    loginProductionUser,
    logout,
    switchEnvironment,
    verifyProductionSetup,
    resetDemoData,
    runSyncNow,
    createInspectionWithResponses,
    createFinding,
    updateFindingStatus,
    updateCorrectiveAction,
    createCorrectiveAction,
    registerAsset,
    updateAsset,
    importAssetsBulk,
    recordAssetInspection,
    upsertRiskAssessment,
    updateRiskBands,
    createPermit,
    updatePermit,
    returnPermitForRevision,
    transitionPermitStatus,
    syncLocalPermitToCloud,
    createIncident,
    updateIncident,
    addLocation,
    toggleLocationActive,
    deleteLocation,
    addDepartment,
    deleteDepartment,
    addUserProfile,
    updateUserRoleOrStatus,
    createTemplate,
    restoreFromBackupSnapshot,
    markNotificationRead,
    quotaStats,
  };

  return <HseContext.Provider value={value}>{children}</HseContext.Provider>;
};

export function useHse(): HseContextValue {
  const ctx = useContext(HseContext);
  if (!ctx) throw new Error('useHse must be used inside HseProvider');
  return ctx;
}
