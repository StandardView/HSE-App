export type AppEnvironment = 'demo' | 'production';

export type UserRole =
  | 'super_admin'
  | 'hse_manager'
  | 'hse_officer'
  | 'department_manager'
  | 'employee';

export interface Organization {
  id: string;
  slug: string;
  name: string;
  is_demo: boolean;
  status: 'active' | 'inactive' | 'archived';
  max_attachment_kb: number;
  storage_quota_mb: number;
  db_quota_mb: number;
  created_at: string;
  updated_at: string;
}

export interface Department {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  manager_name: string;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  organization_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  department_id: string;
  status: 'active' | 'inactive' | 'suspended';
  created_at: string;
  updated_at: string;
}

export interface HotelLocation {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  floor_or_zone: string;
  category: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type ScheduleType = 'daily' | 'weekly' | 'monthly';

export interface InspectionItem {
  id: string;
  organization_id: string;
  template_id: string;
  sort_order: number;
  question: string;
  category: string;
  is_critical: boolean;
}

export interface InspectionTemplate {
  sync_state?: SyncState;
  id: string;
  organization_id: string;
  title: string;
  schedule_type: ScheduleType;
  department_id: string;
  status: 'active' | 'archived';
  items: InspectionItem[];
  created_at: string;
  updated_at: string;
}

export type ChecklistResult =
  | 'conforming'
  | 'non_conforming'
  | 'not_applicable'
  | 'not_inspected';

export type InspectionStatus =
  | 'draft'
  | 'pending'
  | 'in_progress'
  | 'completed'
  | 'overdue';

export interface Inspection {
  id: string;
  organization_id: string;
  code: string;
  template_id: string;
  title: string;
  schedule_type: ScheduleType;
  department_id: string;
  location_id: string;
  inspector_id: string;
  scheduled_date: string;
  completed_date: string | null;
  status: InspectionStatus;
  notes: string;
  client_op_id?: string;
  sync_state?: SyncState;
  created_at: string;
  updated_at: string;
}

export interface InspectionResponse {
  sync_state?: SyncState;
  id: string;
  organization_id: string;
  inspection_id: string;
  item_id: string;
  question: string;
  result: ChecklistResult;
  comment: string;
  photo_data_url?: string;
  photo_size_kb?: number;
  linked_finding_id?: string | null;
  created_at: string;
  updated_at: string;
}

export type FindingCategory =
  | 'unsafe_condition'
  | 'unsafe_act'
  | 'equipment_defect'
  | 'fire_safety'
  | 'environmental'
  | 'general_hse';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type FindingStatus =
  | 'open'
  | 'assigned'
  | 'in_progress'
  | 'pending_verification'
  | 'closed'
  | 'rejected'
  | 'reopened';

export interface FindingStatusChange {
  from: FindingStatus | null;
  to: FindingStatus;
  changed_by: string;
  changed_at: string;
  note: string;
}

export interface Finding {
  id: string;
  organization_id: string;
  code: string;
  category: FindingCategory;
  title: string;
  description: string;
  location_id: string;
  department_id: string;
  risk_level: RiskLevel;
  inspection_id: string | null;
  responsible_id: string;
  due_date: string;
  status: FindingStatus;
  verified_by: string | null;
  verified_at: string | null;
  status_history: FindingStatusChange[];
  photo_data_url?: string;
  photo_size_kb?: number;
  client_op_id?: string;
  sync_state?: SyncState;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface CorrectiveAction {
  sync_state?: SyncState;
  id: string;
  organization_id: string;
  code: string;
  finding_id: string | null;
  incident_id: string | null;
  department_id: string;
  assigned_to: string;
  action_type: 'corrective' | 'preventive';
  description: string;
  preventive_measure: string;
  due_date: string;
  completed_at: string | null;
  evidence_note: string;
  verification_status: 'pending' | 'verified' | 'rejected';
  status: 'open' | 'in_progress' | 'pending_verification' | 'closed' | 'overdue';
  created_at: string;
  updated_at: string;
}

export type AssetType =
  | 'fire_extinguisher'
  | 'fire_hose_reel'
  | 'fire_box'
  | 'first_aid_box'
  | 'emergency_lighting'
  | 'emergency_exit'
  | 'lifesaving_equipment'
  | 'ppe'
  | 'other_safety';

export type AssetStatus =
  | 'operational'
  | 'due_soon'
  | 'overdue'
  | 'defective'
  | 'retired';

export interface MaintenanceEntry {
  date: string;
  summary: string;
  technician: string;
}

export interface Asset {
  id: string;
  organization_id: string;
  asset_code: string;
  qr_token: string;
  name: string;
  asset_type: AssetType;
  location_id: string;
  department_id: string;
  manufacturer: string;
  model: string;
  serial_number: string;
  inspection_frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual';
  last_inspection_date: string;
  next_inspection_date: string;
  status: AssetStatus;
  maintenance_history: MaintenanceEntry[];
  created_at: string;
  updated_at: string;
}

export interface AssetInspection {
  id: string;
  organization_id: string;
  asset_id: string;
  inspector_id: string;
  inspected_at: string;
  condition_result: 'operational' | 'needs_maintenance' | 'defective';
  notes: string;
  next_due_date: string;
  created_at: string;
}

export interface RiskAssessment {
  sync_state?: SyncState;
  id: string;
  organization_id: string;
  code: string;
  activity: string;
  hazard: string;
  consequences: string;
  department_id: string;
  location_id: string;
  existing_controls: string;
  likelihood: number;
  severity: number;
  initial_score: number;
  additional_controls: string;
  responsible_id: string;
  residual_likelihood: number;
  residual_severity: number;
  residual_score: number;
  review_date: string;
  status: 'draft' | 'active' | 'under_review' | 'archived';
  created_at: string;
  updated_at: string;
}

export interface RiskBandConfig {
  lowMax: number;      // e.g. 4
  mediumMax: number;   // e.g. 9
  highMax: number;     // e.g. 16
  // > highMax => critical (17-25)
}

export type PermitType =
  | 'hot_work'
  | 'work_at_height'
  | 'electrical'
  | 'confined_space'
  | 'maintenance';

export type PermitStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'active'
  | 'completed'
  | 'suspended'
  | 'rejected'
  | 'expired';

export interface PermitToWork {
  id: string;
  organization_id: string;
  code: string;
  permit_type: PermitType;
  work_description: string;
  location_id: string;
  department_id: string;
  supervisor_id: string;
  start_time: string;
  end_time: string;
  hazards: string[];
  precautions: string[];
  ppe_required: string[];
  approved_by: string | null;
  approved_at: string | null;
  closed_at: string | null;
  closure_notes: string;
  status: PermitStatus;
  sync_state?: SyncState;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type IncidentType =
  | 'incident'
  | 'near_miss'
  | 'property_damage'
  | 'fire_event'
  | 'environmental'
  | 'work_injury';

export interface Incident {
  sync_state?: SyncState;
  id: string;
  organization_id: string;
  code: string;
  incident_type: IncidentType;
  occurred_at: string;
  location_id: string;
  department_id: string;
  title: string;
  description: string;
  immediate_action: string;
  investigation_findings: string;
  root_cause: string;
  sensitive_notes_restricted: string;
  is_confidential: boolean;
  status: 'reported' | 'investigating' | 'action_required' | 'closed';
  reported_by: string;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  sync_state?: SyncState;
  id: string;
  organization_id: string;
  user_id: string | null;
  title: string;
  message: string;
  category: 'finding' | 'action' | 'permit' | 'asset' | 'incident' | 'system';
  related_entity_type?: string;
  related_entity_id?: string;
  is_read: boolean;
  created_at: string;
}

export interface AuditEvent {
  sync_state?: SyncState;
  id: string;
  organization_id: string;
  actor_id: string;
  actor_name: string;
  actor_role: UserRole;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  created_at: string;
}

export type SyncState = 'synced' | 'pending_sync' | 'sync_failed' | 'offline_draft';

export interface SyncQueueItem {
  operation_id: string;
  organization_id: string;
  entity_type: 'inspection' | 'finding' | 'corrective_action' | 'asset_inspection' | 'incident';
  entity_id: string;
  action: 'upsert' | 'status_change';
  payload: Record<string, unknown>;
  base_updated_at: string;
  status: 'pending_sync' | 'synced' | 'sync_failed';
  error_message?: string;
  created_at: string;
}

export interface HseDatabaseSnapshot {
  organization: Organization;
  departments: Department[];
  users: UserProfile[];
  locations: HotelLocation[];
  templates: InspectionTemplate[];
  inspections: Inspection[];
  inspectionResponses: InspectionResponse[];
  findings: Finding[];
  correctiveActions: CorrectiveAction[];
  assets: Asset[];
  assetInspections: AssetInspection[];
  riskAssessments: RiskAssessment[];
  permits: PermitToWork[];
  incidents: Incident[];
  notifications: AppNotification[];
  auditEvents: AuditEvent[];
  riskConfig: RiskBandConfig;
}
