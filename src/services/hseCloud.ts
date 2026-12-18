import type {
  AuditEvent,
  CorrectiveAction,
  Finding,
  Incident,
  Inspection,
  InspectionResponse,
  InspectionTemplate,
  RiskAssessment,
  UserRole,
} from '../types/hse';

type SupabaseLike = any;

function unwrap<T>(result: { data: T | null; error: { message?: string } | null }, label: string): T {
  if (result.error) throw new Error(`${label}: ${result.error.message || 'خطای نامشخص سرور'}`);
  if (result.data === null) throw new Error(`${label}: پاسخ خالی از سرور`);
  return result.data;
}

export async function signedEvidenceUrl(sb: SupabaseLike, path?: string | null): Promise<string | undefined> {
  if (!path) return undefined;
  const { data, error } = await sb.storage.from('hse-evidence').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) return undefined;
  return data.signedUrl;
}

export async function removeEvidencePaths(sb: SupabaseLike, paths: Array<string | null | undefined>): Promise<void> {
  const uniquePaths = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  if (uniquePaths.length === 0) return;
  const { error } = await sb.storage.from('hse-evidence').remove(uniquePaths);
  if (error) throw new Error(`پاک‌سازی فایل‌های پیوست بلااستفاده ناموفق بود: ${error.message}`);
}

export async function uploadEvidence(
  sb: SupabaseLike,
  organizationId: string,
  entityType: 'inspection-response' | 'finding',
  entityId: string,
  dataUrl?: string
): Promise<string | null> {
  if (!dataUrl) return null;
  if (!dataUrl.startsWith('data:image/')) {
    throw new Error('فایل پیوست باید تصویر معتبر باشد.');
  }

  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error('فرمت تصویر پشتیبانی نمی‌شود؛ فقط JPEG، PNG و WebP مجاز است.');

  const mimeType = match[1];
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  if (bytes.byteLength > 5 * 1024 * 1024) {
    throw new Error('حجم تصویر بیش از محدودیت ۵ مگابایتی فضای ذخیره‌سازی است.');
  }

  const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType.split('/')[1];
  const objectPath = `${organizationId}/${entityType}/${entityId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await sb.storage.from('hse-evidence').upload(objectPath, new Blob([bytes], { type: mimeType }), {
    contentType: mimeType,
    upsert: false,
  });
  if (error) throw new Error(`بارگذاری تصویر در فضای امن ناموفق بود: ${error.message}`);
  return objectPath;
}

export interface CloudOperationalData {
  templates: InspectionTemplate[];
  inspections: Inspection[];
  inspectionResponses: InspectionResponse[];
  findings: Finding[];
  correctiveActions: CorrectiveAction[];
  riskAssessments: RiskAssessment[];
  incidents: Incident[];
  notifications: any[];
  auditEvents: AuditEvent[];
}

export async function fetchAllRows(
  buildQuery: () => any,
  maxRows = Number.POSITIVE_INFINITY,
  pageSize = 1000
): Promise<any[]> {
  const rows: any[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const end = Math.min(offset + pageSize - 1, maxRows - 1);
    const { data, error } = await buildQuery().range(offset, end);
    if (error) throw new Error(`دریافت اطلاعات از پایگاه داده مرکزی ناموفق بود: ${error.message || 'خطای نامشخص سرور'}`);
    const page = Array.isArray(data) ? data : [];
    rows.push(...page);
    if (page.length < pageSize || rows.length >= maxRows) break;
  }
  return rows;
}

export async function loadCloudOperationalData(
  sb: SupabaseLike,
  organizationId: string,
  role: UserRole
): Promise<CloudOperationalData> {
  const [
    templatesRows,
    itemsRows,
    inspectionsRows,
    responsesRows,
    findingsRows,
    actionsRows,
    risksRows,
    incidentsRows,
    notificationsRows,
    auditRows,
  ] = await Promise.all([
    fetchAllRows(() => sb.from('inspection_templates').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }).order('id', { ascending: true })),
    fetchAllRows(() => sb.from('inspection_items').select('*').eq('organization_id', organizationId).order('sort_order', { ascending: true }).order('id', { ascending: true })),
    fetchAllRows(() => sb.from('inspections').select('*').eq('organization_id', organizationId).order('scheduled_date', { ascending: false }).order('id', { ascending: true })),
    fetchAllRows(() => sb.from('inspection_responses').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }).order('id', { ascending: true })),
    fetchAllRows(() => sb.from('findings').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }).order('id', { ascending: true })),
    fetchAllRows(() => sb.from('corrective_actions').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }).order('id', { ascending: true })),
    fetchAllRows(() => sb.from('risk_assessments').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }).order('id', { ascending: true })),
    fetchAllRows(() => sb.from('incidents').select('*').eq('organization_id', organizationId).order('occurred_at', { ascending: false }).order('id', { ascending: true })),
    fetchAllRows(() => sb.from('notifications').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }).order('id', { ascending: true })),
    ['super_admin', 'hse_manager', 'hse_officer'].includes(role)
      ? fetchAllRows(() => sb.from('audit_events').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false }).order('id', { ascending: true }), 500)
      : Promise.resolve([]),
  ]);

  const sensitiveNotesRows = ['super_admin', 'hse_manager', 'hse_officer'].includes(role)
    ? await fetchAllRows(() => sb.from('incident_sensitive_notes').select('incident_id,medical_notes').eq('organization_id', organizationId).order('incident_id', { ascending: true }).order('incident_id', { ascending: true }))
    : [];
  const medicalNotesByIncident = new Map<string, string>(
    (sensitiveNotesRows as any[]).map((row) => [row.incident_id, row.medical_notes || ''])
  );

  const itemsByTemplate = new Map<string, any[]>();
  for (const item of itemsRows as any[]) {
    const current = itemsByTemplate.get(item.template_id) || [];
    current.push(item);
    itemsByTemplate.set(item.template_id, current);
  }

  const templates: InspectionTemplate[] = (templatesRows as any[]).map((row) => ({
    id: row.id,
    sync_state: 'synced',
    organization_id: row.organization_id,
    title: row.title,
    schedule_type: row.schedule_type,
    department_id: row.department_id || '',
    status: row.status,
    items: (itemsByTemplate.get(row.id) || []).map((item) => ({
      id: item.id,
      organization_id: item.organization_id,
      template_id: item.template_id,
      sort_order: item.sort_order,
      question: item.question,
      category: item.category,
      is_critical: item.is_critical,
    })),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));

  const responsePaths = (responsesRows as any[]).filter((row) => row.photo_path);
  const findingPaths = (findingsRows as any[]).filter((row) => row.photo_path);
  const signedUrls = await Promise.all([
    ...responsePaths.map((row) => signedEvidenceUrl(sb, row.photo_path)),
    ...findingPaths.map((row) => signedEvidenceUrl(sb, row.photo_path)),
  ]);
  const responseUrlById = new Map<string, string>();
  const findingUrlById = new Map<string, string>();
  responsePaths.forEach((row, index) => {
    if (signedUrls[index]) responseUrlById.set(row.id, signedUrls[index]!);
  });
  findingPaths.forEach((row, index) => {
    const signedIndex = responsePaths.length + index;
    if (signedUrls[signedIndex]) findingUrlById.set(row.id, signedUrls[signedIndex]!);
  });

  const inspections: Inspection[] = (inspectionsRows as any[]).map((row) => ({
    id: row.id, organization_id: row.organization_id, code: row.code,
    template_id: row.template_id || '', title: row.title, schedule_type: row.schedule_type,
    department_id: row.department_id, location_id: row.location_id,
    inspector_id: row.inspector_id || '', scheduled_date: row.scheduled_date,
    completed_date: row.completed_date, status: row.status, notes: row.notes || '',
    client_op_id: row.client_op_id || undefined, sync_state: 'synced',
    created_at: row.created_at, updated_at: row.updated_at,
  }));

  const inspectionResponses: InspectionResponse[] = (responsesRows as any[]).map((row) => ({
    id: row.id, sync_state: 'synced', organization_id: row.organization_id, inspection_id: row.inspection_id,
    item_id: row.item_id || '', question: row.question, result: row.result,
    comment: row.comment || '', photo_data_url: responseUrlById.get(row.id),
    linked_finding_id: row.linked_finding_id, created_at: row.created_at, updated_at: row.updated_at,
  }));

  const findings: Finding[] = (findingsRows as any[]).map((row) => ({
    id: row.id, organization_id: row.organization_id, code: row.code, category: row.category,
    title: row.title, description: row.description, location_id: row.location_id,
    department_id: row.department_id, risk_level: row.risk_level, inspection_id: row.inspection_id,
    responsible_id: row.responsible_id || '', due_date: row.due_date, status: row.status,
    verified_by: row.verified_by, verified_at: row.verified_at,
    status_history: Array.isArray(row.status_history) ? row.status_history : [],
    photo_data_url: findingUrlById.get(row.id), client_op_id: row.client_op_id || undefined,
    sync_state: 'synced', created_by: row.created_by || '', created_at: row.created_at, updated_at: row.updated_at,
  }));

  const correctiveActions: CorrectiveAction[] = (actionsRows as any[]).map((row) => ({
    id: row.id, sync_state: 'synced', organization_id: row.organization_id, code: row.code,
    finding_id: row.finding_id, incident_id: row.incident_id,
    department_id: row.department_id, assigned_to: row.assigned_to || '',
    action_type: row.action_type, description: row.description,
    preventive_measure: row.preventive_measure || '', due_date: row.due_date,
    completed_at: row.completed_at, evidence_note: row.evidence_note || '',
    verification_status: row.verification_status, status: row.status,
    created_at: row.created_at, updated_at: row.updated_at,
  }));

  const riskAssessments: RiskAssessment[] = (risksRows as any[]).map((row) => ({
    id: row.id, sync_state: 'synced', organization_id: row.organization_id, code: row.code,
    activity: row.activity, hazard: row.hazard, consequences: row.consequences,
    department_id: row.department_id, location_id: row.location_id || '',
    existing_controls: row.existing_controls, likelihood: row.likelihood, severity: row.severity,
    initial_score: row.initial_score, additional_controls: row.additional_controls || '',
    responsible_id: row.responsible_id || '', residual_likelihood: row.residual_likelihood,
    residual_severity: row.residual_severity, residual_score: row.residual_score,
    review_date: row.review_date, status: row.status, created_at: row.created_at, updated_at: row.updated_at,
  }));

  const incidents: Incident[] = (incidentsRows as any[]).map((row) => ({
    id: row.id, sync_state: 'synced', organization_id: row.organization_id, code: row.code,
    incident_type: row.incident_type, occurred_at: row.occurred_at,
    location_id: row.location_id, department_id: row.department_id,
    title: row.title, description: row.description, immediate_action: row.immediate_action,
    investigation_findings: row.investigation_findings || '', root_cause: row.root_cause || '',
    sensitive_notes_restricted: medicalNotesByIncident.get(row.id) || '',
    is_confidential: row.is_confidential, status: row.status,
    reported_by: row.reported_by || '', created_at: row.created_at, updated_at: row.updated_at,
  }));

  const auditEvents: AuditEvent[] = (auditRows as any[]).map((row) => ({
    id: row.id, sync_state: 'synced', organization_id: row.organization_id, actor_id: row.actor_id || '',
    actor_name: row.actor_name, actor_role: row.actor_role, action: row.action,
    entity_type: row.entity_type, entity_id: row.entity_id || '',
    details: typeof row.details === 'string' ? row.details : JSON.stringify(row.details || {}),
    created_at: row.created_at,
  }));

  return {
    templates, inspections, inspectionResponses, findings, correctiveActions,
    riskAssessments, incidents, notifications: (notificationsRows as any[]).map((row) => ({ ...row, sync_state: 'synced' })), auditEvents,
  };
}

export async function writeCloudAuditEvent(
  sb: SupabaseLike,
  actor: { id: string; full_name: string; role: UserRole },
  organizationId: string,
  action: string,
  entityType: string,
  entityId: string,
  details: string
): Promise<void> {
  const { error } = await sb.from('audit_events').insert({
    organization_id: organizationId,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details: { message: details },
  });
  if (error) throw new Error(`ثبت رویداد ممیزی ناموفق بود: ${error.message}`);
}
