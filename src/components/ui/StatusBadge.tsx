import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileEdit,
  MinusCircle,
  ShieldAlert,
  Wrench,
  XCircle,
} from 'lucide-react';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  success:
    'bg-emerald-50 text-[#15803D] border-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
  warning:
    'bg-amber-50 text-[#B45309] border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
  danger:
    'bg-red-50 text-[#B91C1C] border-red-200/80 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70',
  info:
    'bg-blue-50 text-[#1D4ED8] border-blue-200/80 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70',
  neutral:
    'bg-slate-100 text-[#475569] border-slate-200/90 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700',
};

const TONE_ICONS: Record<BadgeTone, React.FC<{ className?: string }>> = {
  success: CheckCircle2,
  warning: Clock,
  danger: AlertTriangle,
  info: AlertCircle,
  neutral: MinusCircle,
};

export const StatusBadge: React.FC<{
  tone: BadgeTone;
  label: string;
  icon?: React.FC<{ className?: string }>;
  className?: string;
}> = ({ tone, label, icon, className = '' }) => {
  const Icon = icon || TONE_ICONS[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${TONE_CLASSES[tone]} ${className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

export function getInspectionBadgeMeta(status: string): { tone: BadgeTone; icon: React.FC<{ className?: string }> } {
  switch (status) {
    case 'completed':
      return { tone: 'success', icon: CheckCircle2 };
    case 'overdue':
      return { tone: 'danger', icon: AlertTriangle };
    case 'in_progress':
      return { tone: 'info', icon: Clock };
    case 'pending':
      return { tone: 'warning', icon: Clock };
    case 'draft':
    default:
      return { tone: 'neutral', icon: FileEdit };
  }
}

export function getFindingStatusBadgeMeta(status: string): { tone: BadgeTone; icon: React.FC<{ className?: string }> } {
  switch (status) {
    case 'closed':
      return { tone: 'success', icon: CheckCircle2 };
    case 'rejected':
    case 'reopened':
      return { tone: 'danger', icon: XCircle };
    case 'pending_verification':
      return { tone: 'warning', icon: Clock };
    case 'in_progress':
    case 'assigned':
      return { tone: 'info', icon: Wrench };
    case 'open':
    default:
      return { tone: 'info', icon: AlertCircle };
  }
}

export function getRiskLevelBadgeMeta(level: string): { tone: BadgeTone; icon: React.FC<{ className?: string }> } {
  switch (level) {
    case 'critical':
      return { tone: 'danger', icon: ShieldAlert };
    case 'high':
      return { tone: 'danger', icon: AlertTriangle };
    case 'medium':
      return { tone: 'warning', icon: AlertCircle };
    case 'low':
    default:
      return { tone: 'success', icon: CheckCircle2 };
  }
}

export function getAssetStatusBadgeMeta(status: string): { tone: BadgeTone; icon: React.FC<{ className?: string }> } {
  switch (status) {
    case 'operational':
      return { tone: 'success', icon: CheckCircle2 };
    case 'due_soon':
      return { tone: 'warning', icon: Clock };
    case 'overdue':
    case 'defective':
      return { tone: 'danger', icon: AlertTriangle };
    case 'retired':
    default:
      return { tone: 'neutral', icon: MinusCircle };
  }
}

export function getPermitStatusBadgeMeta(status: string): { tone: BadgeTone; icon: React.FC<{ className?: string }> } {
  switch (status) {
    case 'approved':
    case 'active':
    case 'completed':
      return { tone: 'success', icon: CheckCircle2 };
    case 'rejected':
    case 'expired':
    case 'suspended':
      return { tone: 'danger', icon: XCircle };
    case 'submitted':
    case 'under_review':
      return { tone: 'warning', icon: Clock };
    case 'draft':
    default:
      return { tone: 'neutral', icon: FileEdit };
  }
}

export function getIncidentStatusBadgeMeta(status: string): { tone: BadgeTone; icon: React.FC<{ className?: string }> } {
  switch (status) {
    case 'closed':
      return { tone: 'success', icon: CheckCircle2 };
    case 'action_required':
      return { tone: 'danger', icon: AlertTriangle };
    case 'investigating':
      return { tone: 'warning', icon: Clock };
    case 'reported':
    default:
      return { tone: 'info', icon: AlertCircle };
  }
}
