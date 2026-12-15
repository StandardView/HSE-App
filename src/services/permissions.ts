import type {
  AssetStatus,
  AssetType,
  ChecklistResult,
  FindingCategory,
  FindingStatus,
  IncidentType,
  InspectionStatus,
  PermitStatus,
  PermitType,
  RiskBandConfig,
  RiskLevel,
  ScheduleType,
  UserRole,
} from '../types/hse';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'مدیر ارشد سامانه (Super Admin)',
  hse_manager: 'مدیر HSE',
  hse_officer: 'کارشناس HSE',
  department_manager: 'مدیر / سرپرست واحد',
  employee: 'کارکنان',
};

export function canCreateInspection(role: UserRole): boolean {
  return role === 'hse_manager' || role === 'hse_officer';
}

export function canVerifyAndCloseFinding(role: UserRole, isOnline: boolean): boolean {
  // Rule: Only HSE Manager can verify/close findings, and NEVER offline
  return role === 'hse_manager' && isOnline;
}

export function canApprovePermit(role: UserRole, isOnline: boolean): boolean {
  // Permit approval is an HSE authority; super_admin is included explicitly.
  return (role === 'super_admin' || role === 'hse_manager' || role === 'hse_officer') && isOnline;
}

export function canEditPermit(status: PermitStatus, role: UserRole, isOwner: boolean): boolean {
  const isHse = role === 'super_admin' || role === 'hse_manager' || role === 'hse_officer';
  if (status === 'draft') return isOwner;
  return isHse && (status === 'submitted' || status === 'under_review');
}

export function canReturnPermitForRevision(status: PermitStatus, role: UserRole): boolean {
  return (role === 'super_admin' || role === 'hse_manager' || role === 'hse_officer') && (status === 'submitted' || status === 'under_review');
}

export function canTransitionPermitStatus(
  current: PermitStatus,
  next: PermitStatus,
  role: UserRole,
  isOnline: boolean,
  isOwner: boolean
): boolean {
  const isHse = role === 'super_admin' || role === 'hse_manager' || role === 'hse_officer';
  if (current === 'draft' && next === 'submitted') return isOwner || isHse;
  if (current === 'submitted' && next === 'under_review') return isHse && isOnline;
  if (current === 'under_review' && (next === 'approved' || next === 'rejected')) return canApprovePermit(role, isOnline);
  if (current === 'approved' && next === 'active') return canApprovePermit(role, isOnline);
  if (current === 'active' && next === 'suspended') return canApprovePermit(role, isOnline);
  if (current === 'suspended' && next === 'active') return canApprovePermit(role, isOnline);
  if ((current === 'active' || current === 'suspended') && next === 'completed') return isOnline && (isOwner || isHse);
  return false;
}

export function canManageSystemAdmin(role: UserRole): boolean {
  return role === 'super_admin';
}

export function canManageLocationsAndDepts(role: UserRole): boolean {
  return role === 'super_admin' || role === 'hse_manager';
}

export function canManageAssetsAndRisks(role: UserRole): boolean {
  return role === 'super_admin' || role === 'hse_manager' || role === 'hse_officer';
}

export function canViewConfidentialIncidents(role: UserRole): boolean {
  return role === 'hse_manager' || role === 'hse_officer';
}

export function canUpdateDepartmentAction(role: UserRole, userDeptId: string, actionDeptId: string): boolean {
  if (role === 'hse_manager' || role === 'hse_officer') return true;
  if (role === 'department_manager') return userDeptId === actionDeptId;
  return false;
}

export const SCHEDULE_LABELS: Record<ScheduleType, string> = {
  daily: 'روزانه',
  weekly: 'هفتگی',
  monthly: 'ماهانه',
};

export const INSPECTION_STATUS_LABELS: Record<InspectionStatus, string> = {
  draft: 'پیش‌نویس',
  pending: 'در انتظار انجام',
  in_progress: 'در حال انجام',
  completed: 'تکمیل شده',
  overdue: 'دارای تاخیر',
};

export const CHECKLIST_RESULT_LABELS: Record<ChecklistResult, string> = {
  conforming: 'منطبق (Conforming)',
  non_conforming: 'عدم انطباق (Non-conforming)',
  not_applicable: 'غیرمرتبط (N/A)',
  not_inspected: 'بازرسی نشده (Not Inspected)',
};

export const FINDING_CATEGORY_LABELS: Record<FindingCategory, string> = {
  unsafe_condition: 'شرایط ناایمن',
  unsafe_act: 'عمل ناایمن',
  equipment_defect: 'نقص تجهیز',
  fire_safety: 'نقص ایمنی حریق',
  environmental: 'خطر زیست‌محیطی',
  general_hse: 'مشاهده عمومی HSE',
};

export const RISK_LEVEL_LABELS: Record<RiskLevel, string> = {
  low: 'کم (Low)',
  medium: 'متوسط (Medium)',
  high: 'بالا (High)',
  critical: 'بحرانی (Critical)',
};

export const FINDING_STATUS_LABELS: Record<FindingStatus, string> = {
  open: 'باز (Open)',
  assigned: 'تخصیص یافته',
  in_progress: 'در حال اقدام',
  pending_verification: 'در انتظار تایید HSE',
  closed: 'بسته شده (تایید نهایی)',
  rejected: 'رد شده',
  reopened: 'بازگشایی مجدد',
};

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  fire_extinguisher: 'کپسول آتش‌نشانی',
  fire_hose_reel: 'قرقره شلنگ آتش‌نشانی (Hose Reel)',
  fire_box: 'جعبه آتش‌نشانی (Fire Box)',
  first_aid_box: 'جعبه کمک‌های اولیه',
  emergency_lighting: 'روشنایی اضطراری',
  emergency_exit: 'خروجی اضطراری',
  lifesaving_equipment: 'تجهیزات نجات غریق',
  ppe: 'تجهیزات حفاظت فردی (PPE)',
  other_safety: 'سایر تجهیزات ایمنی',
};

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  operational: 'عملیاتی و سالم',
  due_soon: 'نزدیک سررسید بازرسی',
  overdue: 'تاخیر در بازرسی',
  defective: 'معیوب / خارج از سرویس',
  retired: 'اسقاط / بازنشسته',
};

export const PERMIT_TYPE_LABELS: Record<PermitType, string> = {
  hot_work: 'کار گرم (Hot Work)',
  work_at_height: 'کار در ارتفاع',
  electrical: 'کار برقی (Electrical)',
  confined_space: 'ورود به فضای بسته',
  maintenance: 'تعمیرات عمومی',
};

export const PERMIT_STATUS_LABELS: Record<PermitStatus, string> = {
  draft: 'پیش‌نویس',
  submitted: 'ارسال شده',
  under_review: 'در حال بررسی HSE',
  approved: 'تایید شده',
  active: 'فعال (در حال اجرا)',
  completed: 'تکمیل و بسته شده',
  suspended: 'تعلیق شده',
  rejected: 'رد شده',
  expired: 'منقضی شده',
};

export const INCIDENT_TYPE_LABELS: Record<IncidentType, string> = {
  incident: 'حادثه (Incident)',
  near_miss: 'شبه حادثه (Near Miss)',
  property_damage: 'خسارت مالی / تجهیزاتی',
  fire_event: 'رویداد مرتبط با حریق',
  environmental: 'حادثه زیست‌محیطی',
  work_injury: 'آسیب / جراحت شغلی',
};

export function classifyRiskScore(score: number, cfg: RiskBandConfig): {
  level: RiskLevel;
  label: string;
  colorClass: string;
} {
  if (score <= cfg.lowMax) {
    return {
      level: 'low',
      label: 'کم (قابل قبول)',
      colorClass: 'text-emerald-700 dark:text-emerald-400',
    };
  }
  if (score <= cfg.mediumMax) {
    return {
      level: 'medium',
      label: 'متوسط (نیازمند کنترل)',
      colorClass: 'text-amber-700 dark:text-amber-400',
    };
  }
  if (score <= cfg.highMax) {
    return {
      level: 'high',
      label: 'بالا (اقدام فوری)',
      colorClass: 'text-orange-700 dark:text-orange-400',
    };
  }
  return {
    level: 'critical',
    label: 'بحرانی (توقف کار)',
    colorClass: 'text-red-700 dark:text-red-400',
  };
}
