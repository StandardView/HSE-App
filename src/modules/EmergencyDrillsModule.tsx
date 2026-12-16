import React, { useEffect, useMemo, useState } from 'react';
import { Activity, CalendarDays, CheckCircle2, ClipboardList, Clock3, Plus, RefreshCw, ShieldAlert, Search, Play } from 'lucide-react';
import { useHse } from '../context/HseContext';
import { getSupabaseClient } from '../services/supabaseClient';
import { PageHeader } from '../components/ui/PageHeader';
import { Modal } from '../components/ui/Modal';
import { UI_BTN_PRIMARY, UI_BTN_SECONDARY, UI_CARD, UI_INPUT_CLASS, UI_LABEL_CLASS } from '../components/ui/styles';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';

type DrillType = 'fire' | 'evacuation' | 'earthquake' | 'medical' | 'chemical' | 'other';
type DrillStatus = 'planned' | 'in_progress' | 'completed' | 'cancelled';
type DrillRow = {
  id: string; organization_id: string; code: string; title: string; drill_type: DrillType;
  scenario: string; objectives: string; location_id: string | null; department_id: string | null;
  lead_name: string; planned_at: string; status: DrillStatus; started_at: string | null;
  evacuation_started_at: string | null; all_clear_at: string | null; ended_at: string | null;
  participants_count: number; accounted_count: number; unaccounted_count: number;
  evacuation_duration_seconds: number | null; evaluation: string; lessons_learned: string;
  created_by: string; created_at: string; updated_at: string;
};
type ObservationRow = {
  id: string; drill_id: string; description: string; severity: 'low' | 'medium' | 'high' | 'critical';
  immediate_action: string; assigned_to: string | null; due_date: string | null;
  corrective_action_id: string | null; created_at: string;
};
type DrillDraft = {
  title: string; drill_type: DrillType; scenario: string; objectives: string;
  location_id: string; department_id: string; lead_name: string; planned_at: string;
};
const TYPE_LABEL: Record<DrillType, string> = {
  fire: 'آتش‌سوزی', evacuation: 'تخلیه اضطراری', earthquake: 'زلزله',
  medical: 'امداد و کمک‌های اولیه', chemical: 'نشت مواد شیمیایی', other: 'سایر',
};
const STATUS_LABEL: Record<DrillStatus, string> = {
  planned: 'برنامه‌ریزی‌شده', in_progress: 'در حال اجرا', completed: 'تکمیل‌شده', cancelled: 'لغوشده',
};
const SEVERITY_LABEL = { low: 'کم', medium: 'متوسط', high: 'زیاد', critical: 'بحرانی' } as const;
const emptyDraft = (): DrillDraft => ({
  title: '', drill_type: 'fire', scenario: '', objectives: '', location_id: '', department_id: '',
  lead_name: '', planned_at: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16),
});
const newId = () => crypto.randomUUID();
const localKey = (orgId: string) => `araz_hse_emergency_drills_${orgId}`;
const durationLabel = (seconds: number | null) => {
  if (seconds === null || !Number.isFinite(seconds)) return '—';
  const min = Math.floor(seconds / 60), sec = seconds % 60;
  return min ? `${toPersianDigits(min)} دقیقه و ${toPersianDigits(sec)} ثانیه` : `${toPersianDigits(sec)} ثانیه`;
};
const fieldClass = UI_INPUT_CLASS;

export const EmergencyDrillsModule: React.FC = () => {
  const { snapshot, currentUser, environment, effectiveOnline, showToast } = useHse();
  const [drills, setDrills] = useState<DrillRow[]>([]);
  const [observations, setObservations] = useState<ObservationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DrillStatus>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<DrillRow | null>(null);
  const [showExecution, setShowExecution] = useState(false);
  const [showObservation, setShowObservation] = useState(false);
  const [draft, setDraft] = useState<DrillDraft>(emptyDraft);
  const [execution, setExecution] = useState({
    participants_count: '0', accounted_count: '0', unaccounted_count: '0',
    started_at: '', evacuation_started_at: '', all_clear_at: '', ended_at: '',
    evaluation: '', lessons_learned: '',
  });
  const [observationDraft, setObservationDraft] = useState({
    description: '', severity: 'medium' as ObservationRow['severity'], immediate_action: '',
    assigned_to: '', due_date: '',
  });

  const canManage = ['super_admin', 'hse_manager', 'hse_officer'].includes(currentUser?.role || '');
  const locationName = (id: string | null) => snapshot.locations.find((x) => x.id === id)?.name || '—';
  const departmentName = (id: string | null) => snapshot.departments.find((x) => x.id === id)?.name || '—';

  const load = async () => {
    setLoading(true);
    try {
      if (environment === 'production') {
        const sb = getSupabaseClient();
        if (!sb || !effectiveOnline) throw new Error('برای دریافت مانورها، اتصال آنلاین Supabase لازم است.');
        const [d, o] = await Promise.all([
          sb.from('emergency_drills').select('*').eq('organization_id', snapshot.organization.id).order('planned_at', { ascending: false }),
          sb.from('emergency_drill_observations').select('*').eq('organization_id', snapshot.organization.id).order('created_at', { ascending: false }),
        ]);
        if (d.error) throw d.error;
        if (o.error) throw o.error;
        setDrills((d.data || []) as DrillRow[]);
        setObservations((o.data || []) as ObservationRow[]);
      } else {
        const saved = localStorage.getItem(localKey(snapshot.organization.id));
        const parsed = saved ? JSON.parse(saved) : { drills: [], observations: [] };
        setDrills(Array.isArray(parsed.drills) ? parsed.drills : []);
        setObservations(Array.isArray(parsed.observations) ? parsed.observations : []);
      }
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'بارگذاری مانورها ناموفق بود.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [environment, snapshot.organization.id, effectiveOnline]);

  const persistDemo = (nextDrills: DrillRow[], nextObservations = observations) => {
    setDrills(nextDrills); setObservations(nextObservations);
    localStorage.setItem(localKey(snapshot.organization.id), JSON.stringify({ drills: nextDrills, observations: nextObservations }));
  };

  const createDrill = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage || !draft.title.trim() || !draft.planned_at) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const record = {
        organization_id: snapshot.organization.id,
        code: `DR-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        title: draft.title.trim(), drill_type: draft.drill_type, scenario: draft.scenario.trim(),
        objectives: draft.objectives.trim(), location_id: draft.location_id || null,
        department_id: draft.department_id || null, lead_name: draft.lead_name.trim(),
        planned_at: new Date(draft.planned_at).toISOString(), status: 'planned' as DrillStatus,
        created_by: currentUser!.id, updated_by: currentUser!.id, created_at: now, updated_at: now,
        started_at: null, evacuation_started_at: null, all_clear_at: null, ended_at: null,
        participants_count: 0, accounted_count: 0, unaccounted_count: 0,
        evacuation_duration_seconds: null, evaluation: '', lessons_learned: '',
      };
      let created: DrillRow;
      if (environment === 'production') {
        const sb = getSupabaseClient();
        if (!sb || !effectiveOnline) throw new Error('ثبت مانور در حالت آفلاین مجاز نیست.');
        const { data, error } = await sb.from('emergency_drills').insert(record).select('*').single();
        if (error) throw error;
        created = data as DrillRow;
      } else {
        created = { ...record, id: newId() };
        persistDemo([created, ...drills]);
      }
      if (environment === 'production') setDrills((prev) => [created, ...prev]);
      setShowCreate(false); setDraft(emptyDraft());
      showToast('success', `مانور ${created.code} ثبت شد.`);
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'ثبت مانور ناموفق بود.');
    } finally { setSaving(false); }
  };

  const openExecution = (drill: DrillRow) => {
    setSelected(drill);
    setExecution({
      participants_count: String(drill.participants_count), accounted_count: String(drill.accounted_count),
      unaccounted_count: String(drill.unaccounted_count),
      started_at: drill.started_at ? drill.started_at.slice(0, 16) : '',
      evacuation_started_at: drill.evacuation_started_at ? drill.evacuation_started_at.slice(0, 16) : '',
      all_clear_at: drill.all_clear_at ? drill.all_clear_at.slice(0, 16) : '',
      ended_at: drill.ended_at ? drill.ended_at.slice(0, 16) : '',
      evaluation: drill.evaluation || '', lessons_learned: drill.lessons_learned || '',
    });
    setShowExecution(true);
  };

  const saveExecution = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !canManage) return;
    const participants = Number(execution.participants_count);
    const accounted = Number(execution.accounted_count);
    const unaccounted = Number(execution.unaccounted_count);
    if ([participants, accounted, unaccounted].some((n) => !Number.isInteger(n) || n < 0) ||
        accounted + unaccounted > participants || (execution.ended_at.trim() && accounted + unaccounted !== participants)) {
      showToast('error', 'برای پایان مانور، مجموع افراد تعیین‌تکلیف‌شده و مفقود باید دقیقاً با تعداد افراد حاضر برابر باشد.');
      return;
    }
    const dateValue = (v: string) => v ? new Date(v).toISOString() : null;
    const evacStart = dateValue(execution.evacuation_started_at);
    const allClear = dateValue(execution.all_clear_at);
    if (evacStart && allClear && new Date(allClear).getTime() < new Date(evacStart).getTime()) {
      showToast('error', 'زمان اعلام وضعیت ایمن نمی‌تواند قبل از شروع تخلیه باشد.');
      return;
    }
    const duration = evacStart && allClear ? Math.round((new Date(allClear).getTime() - new Date(evacStart).getTime()) / 1000) : null;
    setSaving(true);
    try {
      const patch = {
        participants_count: participants, accounted_count: accounted, unaccounted_count: unaccounted,
        started_at: dateValue(execution.started_at), evacuation_started_at: evacStart,
        all_clear_at: allClear, ended_at: dateValue(execution.ended_at),
        evacuation_duration_seconds: duration, evaluation: execution.evaluation.trim(),
        lessons_learned: execution.lessons_learned.trim(), status: 'completed' as DrillStatus,
        updated_by: currentUser!.id, updated_at: new Date().toISOString(),
      };
      if (environment === 'production') {
        const sb = getSupabaseClient();
        if (!sb || !effectiveOnline) throw new Error('ثبت نتیجه مانور در حالت آفلاین مجاز نیست.');
        const { data, error } = await sb.from('emergency_drills').update(patch)
          .eq('id', selected.id).eq('organization_id', snapshot.organization.id).select('*').single();
        if (error) throw error;
        setDrills((prev) => prev.map((d) => d.id === selected.id ? data as DrillRow : d));
      } else {
        const updated = { ...selected, ...patch };
        persistDemo(drills.map((d) => d.id === selected.id ? updated : d));
      }
      setShowExecution(false); setSelected(null);
      showToast('success', 'نتایج مانور ثبت شد.');
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'ثبت نتیجه ناموفق بود.');
    } finally { setSaving(false); }
  };

  const addObservation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected || !canManage || !observationDraft.description.trim()) return;
    setSaving(true);
    try {
      const record = {
        organization_id: snapshot.organization.id, drill_id: selected.id,
        description: observationDraft.description.trim(), severity: observationDraft.severity,
        immediate_action: observationDraft.immediate_action.trim(),
        assigned_to: observationDraft.assigned_to || null,
        due_date: observationDraft.due_date ? new Date(observationDraft.due_date).toISOString() : null,
        created_by: currentUser!.id,
      };
      if (environment === 'production') {
        const sb = getSupabaseClient();
        if (!sb || !effectiveOnline) throw new Error('ثبت ایراد در حالت آفلاین مجاز نیست.');
        const { data, error } = await sb.from('emergency_drill_observations').insert(record).select('*').single();
        if (error) throw error;
        setObservations((prev) => [data as ObservationRow, ...prev]);
      } else {
        const created: ObservationRow = { ...record, id: newId(), created_at: new Date().toISOString(), corrective_action_id: null };
        persistDemo(drills, [created, ...observations]);
      }
      setObservationDraft({ description: '', severity: 'medium', immediate_action: '', assigned_to: '', due_date: '' });
      setShowObservation(false);
      showToast('success', 'ایراد مانور ثبت شد؛ می‌توانید برای آن اقدام اصلاحی تعریف کنید.');
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'ثبت ایراد ناموفق بود.');
    } finally { setSaving(false); }
  };


  const startDrill = async (drill: DrillRow) => {
    if (!canManage || drill.status !== 'planned') return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const patch = { status: 'in_progress' as DrillStatus, started_at: drill.started_at || now, updated_by: currentUser!.id, updated_at: now };
      let updated: DrillRow;
      if (environment === 'production') {
        const sb = getSupabaseClient();
        if (!sb || !effectiveOnline) throw new Error('شروع مانور در حالت آفلاین مجاز نیست.');
        const { data, error } = await sb.from('emergency_drills').update(patch).eq('id', drill.id).eq('organization_id', snapshot.organization.id).select('*').single();
        if (error) throw error;
        updated = data as DrillRow;
        setDrills((prev) => prev.map((item) => item.id === drill.id ? updated : item));
      } else {
        updated = { ...drill, ...patch };
        persistDemo(drills.map((item) => item.id === drill.id ? updated : item));
      }
      setSelected(updated);
      showToast('success', 'مانور آغاز شد و زمان شروع ثبت شد.');
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'شروع مانور ناموفق بود.');
    } finally { setSaving(false); }
  };

  const createLinkedAction = async (observation: ObservationRow) => {
    if (!canManage || !selected) return;
    const drill = drills.find((d) => d.id === observation.drill_id);
    if (!drill?.department_id) {
      showToast('warning', 'برای ایجاد اقدام اصلاحی، ابتدا واحد مسئول مانور را مشخص کنید.');
      return;
    }
    const dueDate = observation.due_date || new Date(Date.now() + 7 * 86400000).toISOString();
    const actionCode = `CA-DR-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    try {
      if (environment === 'production') {
        const sb = getSupabaseClient();
        if (!sb || !effectiveOnline) throw new Error('ایجاد اقدام اصلاحی در حالت آفلاین مجاز نیست.');
        const { data: action, error: actionError } = await sb.from('corrective_actions').insert({
          organization_id: snapshot.organization.id, code: actionCode,
          finding_id: null, incident_id: null, department_id: drill.department_id,
          assigned_to: observation.assigned_to, action_type: 'corrective',
          description: observation.description, preventive_measure: observation.immediate_action,
          due_date: dueDate, completed_at: null, evidence_note: '', evidence_path: null,
          verification_status: 'pending', status: 'open', created_by: currentUser!.id, updated_by: currentUser!.id,
        }).select('id').single();
        if (actionError) throw actionError;
        const { error } = await sb.from('emergency_drill_observations').update({ corrective_action_id: action.id })
          .eq('id', observation.id).eq('organization_id', snapshot.organization.id);
        if (error) throw error;
        setObservations((prev) => prev.map((o) => o.id === observation.id ? { ...o, corrective_action_id: action.id } : o));
      } else {
        setObservations((prev) => {
          const next = prev.map((o) => o.id === observation.id ? { ...o, corrective_action_id: actionCode } : o);
          localStorage.setItem(localKey(snapshot.organization.id), JSON.stringify({ drills, observations: next }));
          return next;
        });
      }
      showToast('success', 'اقدام اصلاحی مرتبط ایجاد و به ایراد مانور متصل شد.');
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : 'ایجاد اقدام اصلاحی ناموفق بود.');
    }
  };

  const selectedObservations = useMemo(() => selected ? observations.filter((o) => o.drill_id === selected.id) : [], [selected, observations]);
  const stats = useMemo(() => ({
    total: drills.length, planned: drills.filter((d) => d.status === 'planned').length,
    completed: drills.filter((d) => d.status === 'completed').length,
    openIssues: observations.filter((o) => !o.corrective_action_id).length,
  }), [drills, observations]);


  const upcoming = drills.filter((d) => d.status === 'planned' && new Date(d.planned_at).getTime() >= Date.now()).sort((a,b) => new Date(a.planned_at).getTime() - new Date(b.planned_at).getTime()).slice(0,4);
  const overdue = drills.filter((d) => d.status === 'planned' && new Date(d.planned_at).getTime() < Date.now()).length;
  const criticalIssues = observations.filter((o) => !o.corrective_action_id && (o.severity === 'high' || o.severity === 'critical')).length;
  const filteredDrills = drills.filter((d) => {
    const haystack = [d.code,d.title,d.lead_name,TYPE_LABEL[d.drill_type],locationName(d.location_id)].join(' ').toLowerCase();
    return (!searchTerm.trim() || haystack.includes(searchTerm.trim().toLowerCase())) && (statusFilter === 'all' || d.status === statusFilter);
  });
  return (
    <div className="space-y-5" dir="rtl">
      <PageHeader title="تمرین‌ها و مانورهای اضطراری"
        description="برنامه‌ریزی مانورها، ثبت اجرای واقعی، سنجش زمان تخلیه، شمارش افراد و پیگیری ایرادات"
        actions={<>
          <button type="button" onClick={() => void load()} className={UI_BTN_SECONDARY}><RefreshCw className="w-4 h-4" />بروزرسانی</button>
          {canManage && <button type="button" onClick={() => setShowCreate(true)} className={UI_BTN_PRIMARY}><Plus className="w-4 h-4" />برنامه‌ریزی مانور</button>}
        </>} />
      <section className={UI_CARD + ' p-4'}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><div><h2 className="font-semibold">وضعیت عملیاتی مانورها</h2><p className="text-xs text-slate-500 mt-1">برنامه‌های پیش‌رو و موارد نیازمند پیگیری</p></div><span className={'text-xs rounded-full px-3 py-1 ' + (environment === 'production' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')}>{environment === 'production' ? 'Production' : 'DEMO'}</span></div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3"><div className="text-xs text-slate-500">مانورهای پیش‌رو</div><div className="text-xl font-bold mt-1">{toPersianDigits(upcoming.length)}</div></div>
          <div className="rounded-lg bg-rose-50 dark:bg-rose-950/20 p-3"><div className="text-xs text-rose-700 dark:text-rose-300">مانورهای عقب‌افتاده</div><div className="text-xl font-bold mt-1 text-rose-700 dark:text-rose-300">{toPersianDigits(overdue)}</div></div>
          <div className="rounded-lg bg-blue-50 dark:bg-blue-950/20 p-3"><div className="text-xs text-blue-700 dark:text-blue-300">در حال اجرا</div><div className="text-xl font-bold mt-1 text-blue-700 dark:text-blue-300">{toPersianDigits(drills.filter(d => d.status === 'in_progress').length)}</div></div>
          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/20 p-3"><div className="text-xs text-amber-700 dark:text-amber-300">ایراد شدید/بحرانی باز</div><div className="text-xl font-bold mt-1 text-amber-700 dark:text-amber-300">{toPersianDigits(criticalIssues)}</div></div>
        </div>
        {upcoming.length > 0 && <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800"><div className="text-xs font-semibold mb-2">برنامه‌های بعدی</div><div className="grid sm:grid-cols-2 gap-2">{upcoming.map(d => <button key={d.id} onClick={() => setSelected(d)} className="text-right rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 hover:border-blue-300"><div className="text-sm font-medium">{d.title}</div><div className="text-xs text-slate-500 mt-1">{d.code} · {formatJalaliDate(d.planned_at,true)} · {locationName(d.location_id)}</div></button>)}</div></div>}
      </section>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className={`${UI_CARD} p-4`}><div className="text-xs text-slate-500 flex items-center gap-2"><CalendarDays className="w-4 h-4" />کل مانورها</div><div className="text-2xl font-bold mt-2">{toPersianDigits(stats.total)}</div></div>
        <div className={`${UI_CARD} p-4`}><div className="text-xs text-slate-500 flex items-center gap-2"><Clock3 className="w-4 h-4" />برنامه‌ریزی‌شده</div><div className="text-2xl font-bold mt-2">{toPersianDigits(stats.planned)}</div></div>
        <div className={UI_CARD}><div className="text-xs text-slate-500 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />تکمیل‌شده</div><div className="text-2xl font-bold mt-2">{toPersianDigits(stats.completed)}</div></div>
        <div className={UI_CARD}><div className="text-xs text-slate-500 flex items-center gap-2"><ShieldAlert className="w-4 h-4" />ایرادات بدون اقدام</div><div className="text-2xl font-bold mt-2">{toPersianDigits(stats.openIssues)}</div></div>
      </div>
      <section className={UI_CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3"><h2 className="font-semibold">فهرست مانورها</h2><span className="text-xs text-slate-500">{loading ? 'در حال دریافت…' : `${toPersianDigits(filteredDrills.length)} رکورد`}</span></div><div className="grid sm:grid-cols-[1fr_180px] gap-2 mb-4"><div className="relative"><Search className="absolute right-3 top-3 w-4 h-4 text-slate-400"/><input value={searchTerm} onChange={e=>setSearchTerm(e.target.value)} placeholder="جست‌وجوی کد، عنوان، مسئول یا محل..." className={fieldClass + " pr-10"}/></div><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value as typeof statusFilter)} className={fieldClass}><option value="all">همه وضعیت‌ها</option>{Object.entries(STATUS_LABEL).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
        {filteredDrills.length === 0 ? <div className="py-10 text-center text-sm text-slate-500"><ClipboardList className="w-8 h-8 mx-auto mb-2 opacity-50" />هنوز مانوری ثبت نشده است.</div> :
          <div className="overflow-x-auto"><table className="w-full text-sm text-right min-w-[780px]"><thead><tr className="text-xs text-slate-500 border-b"><th className="p-3">کد / عنوان</th><th className="p-3">نوع</th><th className="p-3">تاریخ برنامه</th><th className="p-3">محل / واحد</th><th className="p-3">وضعیت</th><th className="p-3">زمان تخلیه</th><th className="p-3">عملیات</th></tr></thead>
            <tbody>{filteredDrills.map((d) => <tr key={d.id} className="border-b last:border-0 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
              <td className="p-3"><div className="font-semibold">{d.code}</div><div>{d.title}</div></td><td className="p-3">{TYPE_LABEL[d.drill_type]}</td>
              <td className="p-3 whitespace-nowrap">{formatJalaliDate(d.planned_at, true)}</td><td className="p-3">{locationName(d.location_id)}<div className="text-xs text-slate-500">{departmentName(d.department_id)}</div></td>
              <td className="p-3"><span className={`inline-flex rounded-full px-2 py-1 text-xs ${d.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : d.status === 'cancelled' ? 'bg-slate-100 text-slate-600' : d.status === 'in_progress' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-800'}`}>{STATUS_LABEL[d.status]}</span></td>
              <td className="p-3 whitespace-nowrap">{durationLabel(d.evacuation_duration_seconds)}</td><td className="p-3"><div className="flex gap-2">
                <button className={UI_BTN_SECONDARY} onClick={() => { setSelected(d); setShowObservation(true); }} disabled={!canManage}>ثبت ایراد</button>
                {canManage && d.status === 'planned' && <button className={UI_BTN_PRIMARY} onClick={() => void startDrill(d)} disabled={saving}><Play className="w-4 h-4"/>شروع مانور</button>}
                <button className={UI_BTN_PRIMARY} onClick={() => openExecution(d)} disabled={!canManage || d.status === 'cancelled'}>ثبت نتیجه</button>
              </div></td>
            </tr>)}</tbody></table></div>}
      </section>
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="برنامه‌ریزی مانور اضطراری" subtitle="برنامه و سناریو را ثبت کنید؛ نتیجه اجرا در مرحله جداگانه ثبت می‌شود." maxWidthClass="max-w-2xl">
        <form onSubmit={createDrill} className="space-y-3">
          <div><label className={UI_LABEL_CLASS}>عنوان مانور *</label><input required value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})} className={fieldClass} /></div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={UI_LABEL_CLASS}>نوع مانور</label><select value={draft.drill_type} onChange={e=>setDraft({...draft,drill_type:e.target.value as DrillType})} className={fieldClass}>{Object.entries(TYPE_LABEL).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className={UI_LABEL_CLASS}>تاریخ و ساعت برنامه</label><input required type="datetime-local" value={draft.planned_at} onChange={e=>setDraft({...draft,planned_at:e.target.value})} className={fieldClass}/></div>
            <div><label className={UI_LABEL_CLASS}>محل اجرا</label><select value={draft.location_id} onChange={e=>setDraft({...draft,location_id:e.target.value})} className={fieldClass}><option value="">انتخاب محل</option>{snapshot.locations.filter(l=>l.is_active).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
            <div><label className={UI_LABEL_CLASS}>واحد مسئول</label><select value={draft.department_id} onChange={e=>setDraft({...draft,department_id:e.target.value})} className={fieldClass}><option value="">انتخاب واحد</option>{snapshot.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
            <div><label className={UI_LABEL_CLASS}>مسئول اجرای مانور</label><input value={draft.lead_name} onChange={e=>setDraft({...draft,lead_name:e.target.value})} className={fieldClass}/></div>
          </div>
          <div><label className={UI_LABEL_CLASS}>سناریو</label><textarea rows={3} value={draft.scenario} onChange={e=>setDraft({...draft,scenario:e.target.value})} className={fieldClass}/></div>
          <div><label className={UI_LABEL_CLASS}>اهداف مانور</label><textarea rows={2} value={draft.objectives} onChange={e=>setDraft({...draft,objectives:e.target.value})} className={fieldClass}/></div>
          <div className="flex justify-end gap-2 pt-3 border-t"><button type="button" onClick={()=>setShowCreate(false)} className={UI_BTN_SECONDARY}>انصراف</button><button disabled={saving} className={UI_BTN_PRIMARY}>ثبت برنامه</button></div>
        </form>
      </Modal>
      <Modal open={showExecution} onClose={()=>setShowExecution(false)} title="ثبت نتیجه اجرای مانور" subtitle={selected?.code || ''} maxWidthClass="max-w-2xl">
        <form onSubmit={saveExecution} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            {([['started_at','شروع مانور'],['evacuation_started_at','شروع تخلیه'],['all_clear_at','اعلام وضعیت ایمن'],['ended_at','پایان مانور']] as const).map(([key,label])=><div key={key}><label className={UI_LABEL_CLASS}>{label}</label><input type="datetime-local" value={execution[key]} onChange={e=>setExecution({...execution,[key]:e.target.value})} className={fieldClass}/></div>)}
            {([['participants_count','تعداد افراد حاضر'],['accounted_count','تعداد افراد تعیین‌تکلیف‌شده'],['unaccounted_count','تعداد افراد مفقود/تعیین‌تکلیف‌نشده']] as const).map(([key,label])=><div key={key}><label className={UI_LABEL_CLASS}>{label}</label><input type="number" min="0" step="1" value={execution[key]} onChange={e=>setExecution({...execution,[key]:e.target.value})} className={fieldClass}/></div>)}
          </div>
          <div className="text-xs text-slate-500">زمان تخلیه از اختلاف «شروع تخلیه» تا «اعلام وضعیت ایمن» به‌صورت خودکار محاسبه می‌شود.</div>
          <div><label className={UI_LABEL_CLASS}>ارزیابی عملکرد</label><textarea rows={3} value={execution.evaluation} onChange={e=>setExecution({...execution,evaluation:e.target.value})} className={fieldClass}/></div>
          <div><label className={UI_LABEL_CLASS}>درس‌آموخته‌ها و پیشنهادها</label><textarea rows={3} value={execution.lessons_learned} onChange={e=>setExecution({...execution,lessons_learned:e.target.value})} className={fieldClass}/></div>
          <div className="flex justify-end gap-2 pt-3 border-t"><button type="button" onClick={()=>setShowExecution(false)} className={UI_BTN_SECONDARY}>انصراف</button><button disabled={saving} className={UI_BTN_PRIMARY}>ذخیره نتیجه</button></div>
        </form>
      </Modal>
      <Modal open={showObservation} onClose={()=>setShowObservation(false)} title="ثبت ایراد مشاهده‌شده در مانور" subtitle={selected?.code || ''} maxWidthClass="max-w-lg">
        <form onSubmit={addObservation} className="space-y-3">
          <div><label className={UI_LABEL_CLASS}>شرح ایراد *</label><textarea required rows={3} value={observationDraft.description} onChange={e=>setObservationDraft({...observationDraft,description:e.target.value})} className={fieldClass}/></div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={UI_LABEL_CLASS}>شدت</label><select value={observationDraft.severity} onChange={e=>setObservationDraft({...observationDraft,severity:e.target.value as ObservationRow['severity']})} className={fieldClass}>{Object.entries(SEVERITY_LABEL).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className={UI_LABEL_CLASS}>مسئول پیگیری</label><select value={observationDraft.assigned_to} onChange={e=>setObservationDraft({...observationDraft,assigned_to:e.target.value})} className={fieldClass}><option value="">تعیین نشده</option>{snapshot.users.filter(u=>u.status==='active').map(u=><option key={u.id} value={u.id}>{u.full_name}</option>)}</select></div>
            <div><label className={UI_LABEL_CLASS}>مهلت رفع</label><input type="date" value={observationDraft.due_date} onChange={e=>setObservationDraft({...observationDraft,due_date:e.target.value})} className={fieldClass}/></div>
          </div>
          <div><label className={UI_LABEL_CLASS}>اقدام فوری انجام‌شده</label><textarea rows={2} value={observationDraft.immediate_action} onChange={e=>setObservationDraft({...observationDraft,immediate_action:e.target.value})} className={fieldClass}/></div>
          <div className="flex justify-end gap-2 pt-3 border-t"><button type="button" onClick={()=>setShowObservation(false)} className={UI_BTN_SECONDARY}>انصراف</button><button disabled={saving} className={UI_BTN_PRIMARY}>ثبت ایراد</button></div>
        </form>
      </Modal>
      {selected && !showExecution && !showObservation && <section className={UI_CARD}><h3 className="font-semibold mb-3">ایرادات مانور {selected.code}</h3>{selectedObservations.length===0?<p className="text-sm text-slate-500">ایرادی ثبت نشده است.</p>:selectedObservations.map(o=><div key={o.id} className="border-b py-3 flex flex-wrap justify-between gap-2"><div><div className="font-medium">{o.description}</div><div className="text-xs text-slate-500 mt-1">شدت: {SEVERITY_LABEL[o.severity]} · اقدام فوری: {o.immediate_action || '—'}</div></div>{o.corrective_action_id?<span className="text-xs text-emerald-700">اقدام اصلاحی متصل است</span>:<button className={UI_BTN_SECONDARY} onClick={()=>void createLinkedAction(o)}>ایجاد اقدام اصلاحی</button>}</div>)}</section>}
      <div className="text-xs text-slate-500 flex items-center gap-2"><Activity className="w-4 h-4"/> معیارهای ثبت نتیجه شامل زمان تخلیه، شمارش افراد، ارزیابی عملکرد و درس‌آموخته‌هاست؛ صرف زمان تخلیه معیار کافی برای موفقیت مانور نیست.</div>
    </div>
  );
};
