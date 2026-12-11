import type {
  FindingCategory,
  HseDatabaseSnapshot,
  IncidentType,
  RiskBandConfig,
  RiskLevel,
} from '../types/hse';
import { classifyRiskScore } from './permissions';

export type AnalyticsCategory =
  | 'slips_trips_falls'
  | 'fire_electrical'
  | 'equipment_machinery'
  | 'chemical_exposure'
  | 'manual_handling'
  | 'food_safety'
  | 'pool_beach_safety'
  | 'other';

export interface AnalyticsCategoryMeta {
  id: AnalyticsCategory;
  label: string;
  shortLabel: string;
  color: string;
}

export const ANALYTICS_CATEGORIES: AnalyticsCategoryMeta[] = [
  { id: 'slips_trips_falls', label: 'لغزش، سُر خوردن و سقوط', shortLabel: 'لغزش و سقوط', color: '#2563EB' },
  { id: 'fire_electrical', label: 'حریق و ایمنی برق', shortLabel: 'حریق و برق', color: '#DC2626' },
  { id: 'equipment_machinery', label: 'تجهیزات و ماشین‌آلات', shortLabel: 'تجهیزات', color: '#D97706' },
  { id: 'chemical_exposure', label: 'تماس با مواد شیمیایی', shortLabel: 'مواد شیمیایی', color: '#7C3AED' },
  { id: 'manual_handling', label: 'جابجایی دستی بار و ارگونومی', shortLabel: 'جابجایی بار', color: '#0284C7' },
  { id: 'food_safety', label: 'ایمنی و بهداشت مواد غذایی', shortLabel: 'ایمنی غذا', color: '#16A34A' },
  { id: 'pool_beach_safety', label: 'ایمنی استخر و ساحل', shortLabel: 'استخر و ساحل', color: '#0D9488' },
  { id: 'other', label: 'سایر موارد HSE', shortLabel: 'سایر', color: '#64748B' },
];

export const ANALYTICS_CATEGORY_MAP: Record<AnalyticsCategory, AnalyticsCategoryMeta> =
  ANALYTICS_CATEGORIES.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<AnalyticsCategory, AnalyticsCategoryMeta>);

export interface AnalyticsDepartment {
  id: string;
  code: string;
  name: string;
  shortName: string;
}

export interface AnalyticsLocation {
  id: string;
  code: string;
  name: string;
  floor_or_zone: string;
}

export interface AnalyticsIncidentRecord {
  id: string;
  code: string;
  title: string;
  incident_type: IncidentType;
  hse_category: AnalyticsCategory;
  department_id: string;
  location_id: string;
  occurred_at: string;
  status: 'reported' | 'investigating' | 'action_required' | 'closed';
  is_demo: boolean;
}

export interface AnalyticsFindingRecord {
  id: string;
  code: string;
  title: string;
  hse_category: AnalyticsCategory;
  department_id: string;
  location_id: string;
  risk_level: RiskLevel;
  status: 'open' | 'assigned' | 'in_progress' | 'pending_verification' | 'closed' | 'rejected' | 'reopened';
  created_at: string;
  due_date: string;
  is_demo: boolean;
}

export type MutuallyExclusiveActionStatus = 'open' | 'in_progress' | 'completed' | 'overdue';

export interface AnalyticsActionRecord {
  id: string;
  code: string;
  finding_id: string;
  finding_code: string;
  description: string;
  hse_category: AnalyticsCategory;
  department_id: string;
  location_id: string;
  created_at: string;
  due_date: string;
  completed_at: string | null;
  status: MutuallyExclusiveActionStatus;
  is_demo: boolean;
}

export interface AnalyticsInspectionRecord {
  id: string;
  code: string;
  title: string;
  department_id: string;
  location_id: string;
  hse_category: AnalyticsCategory;
  scheduled_date: string;
  completed_date: string | null;
  status: 'completed' | 'missed' | 'pending' | 'in_progress';
  compliance_score: number | null; // 0-100 for completed inspections
  is_demo: boolean;
}

export interface AnalyticsRiskRecord {
  id: string;
  code: string;
  activity: string;
  hazard: string;
  hse_category: AnalyticsCategory;
  department_id: string;
  location_id: string;
  initial_score: number;
  residual_score: number;
  risk_level: RiskLevel;
  created_at: string;
  is_demo: boolean;
}

export interface AnalyticsTrainingRecord {
  id: string;
  code: string;
  course_title: string;
  department_id: string;
  hse_category: AnalyticsCategory;
  scheduled_date: string;
  completed_date: string | null;
  status: 'completed' | 'scheduled' | 'overdue';
  is_demo: boolean;
}

export interface AnalyticsDataset {
  sourceKey: 'demo_synthetic_12m' | 'live_snapshot';
  sourceLabel: string;
  isDemo: boolean;
  referenceNow: Date;
  riskConfig: RiskBandConfig;
  departments: AnalyticsDepartment[];
  locations: AnalyticsLocation[];
  incidents: AnalyticsIncidentRecord[];
  findings: AnalyticsFindingRecord[];
  correctiveActions: AnalyticsActionRecord[];
  inspections: AnalyticsInspectionRecord[];
  riskAssessments: AnalyticsRiskRecord[];
  trainings: AnalyticsTrainingRecord[];
}

function createRng(seed = 14050912) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function isoOffset(base: Date, daysAgo: number, hour: number, minute: number): string {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

const DEMO_ANALYTICS_DEPARTMENTS: AnalyticsDepartment[] = [
  { id: 'dept-eng', code: 'ENG', name: 'فنی و مهندسی', shortName: 'فنی و مهندسی' },
  { id: 'dept-kit', code: 'KIT', name: 'آشپزخانه مرکزی', shortName: 'آشپزخانه' },
  { id: 'dept-hsk', code: 'HSK', name: 'خانه‌داری', shortName: 'خانه‌داری' },
  { id: 'dept-sec', code: 'SEC', name: 'حراست و انتظامات', shortName: 'حراست' },
  { id: 'dept-fo', code: 'FOF', name: 'پذیرش و فرانت آفیس', shortName: 'فرانت آفیس' },
  { id: 'dept-lnd', code: 'LND', name: 'لاندری و رختشوی‌خانه', shortName: 'لاندری' },
  { id: 'dept-fnb', code: 'FNB', name: 'غذا و نوشیدنی (F&B)', shortName: 'غذا و نوشیدنی' },
  { id: 'dept-pool', code: 'POL', name: 'استخر و ساحل اختصاصی', shortName: 'استخر و ساحل' },
  { id: 'dept-bak', code: 'BAK', name: 'نانوایی و قنادی', shortName: 'نانوایی و قنادی' },
  { id: 'dept-hse', code: 'HSE', name: 'ایمنی، بهداشت و محیط زیست (HSE)', shortName: 'واحد HSE' },
];

function buildDemoLocations(): AnalyticsLocation[] {
  const base: Array<{ code: string; name: string; floor: string }> = [
    { code: 'LOC-B2', name: 'زیرزمین ۲ (B2) - تاسیسات زیربنایی', floor: 'B2' },
    { code: 'LOC-B1', name: 'زیرزمین ۱ (B1) - انبارها و پشتیبانی', floor: 'B1' },
    { code: 'LOC-LOB', name: 'لابی اصلی و پذیرش', floor: 'همکف' },
    { code: 'LOC-MEZ', name: 'طبقه نیم‌طبقه (Mezzanine)', floor: 'نیم‌طبقه' },
    { code: 'LOC-ENG', name: 'موتورخانه مرکزی (Engine Room)', floor: 'B2' },
    { code: 'LOC-KIT', name: 'آشپزخانه مرکزی', floor: 'B1' },
    { code: 'LOC-BAK', name: 'نانوایی و قنادی', floor: 'B1' },
    { code: 'LOC-BUT', name: 'بخش قصابی و سردخانه', floor: 'B1' },
    { code: 'LOC-LND', name: 'لاندری و خشکشویی صنعتی', floor: 'B1' },
    { code: 'LOC-PRK', name: 'پارکینگ سرپوشیده و رمپ', floor: 'B2' },
    { code: 'LOC-GEN', name: 'اتاق دیزل ژنراتور و UPS', floor: 'B2' },
    { code: 'LOC-MPL', name: 'استخر آقایان و سونا', floor: 'تراز ۱-' },
    { code: 'LOC-WPL', name: 'استخر بانوان و جکوزی', floor: 'تراز ۱-' },
    { code: 'LOC-BCH', name: 'ساحل اختصاصی و نجات غریق', floor: 'محوطه ساحلی' },
    { code: 'LOC-RST', name: 'رستوران اصلی و سالن ضیافت', floor: 'همکف' },
    { code: 'LOC-STR', name: 'راه‌پله‌های فرار شرقی/غربی', floor: 'کل طبقات' },
    { code: 'LOC-ELV', name: 'آسانسورها و چاهک آسانسور', floor: 'کل طبقات' },
    { code: 'LOC-HLP', name: 'بام و هلی‌پد', floor: 'بام' },
  ];
  for (let f = 1; f <= 20; f++) {
    base.push({
      code: `LOC-F${String(f).padStart(2, '0')}`,
      name: `طبقه ${f} (اتاق‌های اقامتی و راهرو)`,
      floor: `طبقه ${f}`,
    });
  }
  return base.map((l, idx) => ({
    id: `aloc-${String(idx + 1).padStart(2, '0')}`,
    code: l.code,
    name: l.name,
    floor_or_zone: l.floor,
  }));
}

const DEPT_CATEGORY_WEIGHTS: Record<string, AnalyticsCategory[]> = {
  'dept-eng': ['fire_electrical', 'equipment_machinery', 'manual_handling', 'slips_trips_falls'],
  'dept-kit': ['food_safety', 'slips_trips_falls', 'equipment_machinery', 'fire_electrical'],
  'dept-hsk': ['slips_trips_falls', 'chemical_exposure', 'manual_handling', 'other'],
  'dept-sec': ['fire_electrical', 'slips_trips_falls', 'other', 'equipment_machinery'],
  'dept-fo': ['slips_trips_falls', 'manual_handling', 'fire_electrical', 'other'],
  'dept-lnd': ['chemical_exposure', 'equipment_machinery', 'fire_electrical', 'slips_trips_falls'],
  'dept-fnb': ['food_safety', 'slips_trips_falls', 'manual_handling', 'fire_electrical'],
  'dept-pool': ['pool_beach_safety', 'chemical_exposure', 'slips_trips_falls', 'other'],
  'dept-bak': ['food_safety', 'equipment_machinery', 'fire_electrical', 'manual_handling'],
  'dept-hse': ['fire_electrical', 'slips_trips_falls', 'equipment_machinery', 'other'],
};

const DEPT_LOCATION_CODES: Record<string, string[]> = {
  'dept-eng': ['LOC-ENG', 'LOC-B2', 'LOC-GEN', 'LOC-ELV', 'LOC-STR'],
  'dept-kit': ['LOC-KIT', 'LOC-BUT', 'LOC-B1'],
  'dept-hsk': ['LOC-F02', 'LOC-F05', 'LOC-F08', 'LOC-F12', 'LOC-F16', 'LOC-MEZ'],
  'dept-sec': ['LOC-PRK', 'LOC-LOB', 'LOC-HLP', 'LOC-STR'],
  'dept-fo': ['LOC-LOB', 'LOC-MEZ', 'LOC-F01', 'LOC-F03'],
  'dept-lnd': ['LOC-LND', 'LOC-B1'],
  'dept-fnb': ['LOC-RST', 'LOC-MEZ', 'LOC-B1'],
  'dept-pool': ['LOC-MPL', 'LOC-WPL', 'LOC-BCH'],
  'dept-bak': ['LOC-BAK', 'LOC-B1'],
  'dept-hse': ['LOC-STR', 'LOC-B2', 'LOC-LOB', 'LOC-F04'],
};

const INCIDENT_TITLES_BY_CAT: Record<AnalyticsCategory, string[]> = {
  slips_trips_falls: [
    'لغزش در کف مرطوب راهرو هنگام شستشو',
    'سُر خوردن روی پله‌های دسترسی انبار',
    'برخورد با مانع موقت در مسیر سرویس‌دهی',
    'لغزش در حاشیه حوضچه استخر در زمان پیک تردد',
  ],
  fire_electrical: [
    'جرقه خفیف در تابلو برق فرعی و قطع فیوز',
    'داغ شدن بیش از حد کابل دستگاه صنعتی',
    'فعال شدن کاذب دتکتور دود در محدوده پخت',
    'بوی سوختگی عایق سیم در اتاق تجهیزات',
  ],
  equipment_machinery: [
    'نقص حفاظ مکانیکی فن تهویه یا پمپ',
    'گیرکردن مکانیزم پرس یا چرخ‌دنده دستگاه',
    'خرابی ترمز چرخ ترولی حمل بار سنگین',
    'توقف ناگهانی موتور خشک‌کن با لرزش غیرعادی',
  ],
  chemical_exposure: [
    'نشت جزئی محلول کلردار هنگام جابجایی گالن',
    'استنشاق بخار شوینده صنعتی در فضای کم‌تهویه',
    'پاشش تصادفی مایع جرم‌گیر روی دست اپراتور',
    'ترک‌خوردگی درپوش مخزن مواد ضدعفونی',
  ],
  manual_handling: [
    'کشیدگی خفیف عضله کمر هنگام جابجایی بسته سنگین',
    'فشار مچ دست حین تخلیه بار از ترولی',
    'سقوط بسته از قفسه بالایی انبار خشک',
    'حمل غیراصولی کپسول یا تجهیزات سنگین',
  ],
  food_safety: [
    'نوسان دمای سردخانه نگهداری مواد پروتئینی',
    'بریدگی سطحی حین آماده‌سازی در خط پخت',
    'آلودگی متقاطع جزئی روی سطح کار پیش از شستشو',
    'خرابی درزگیر یخچال خط سرو غذا',
  ],
  pool_beach_safety: [
    'گرفتگی عضلانی میهمان در استخر و مداخله ناجی',
    'نوسان موقت کلر آزاد و نیاز به تنظیم دوزینگ',
    'لغزش کنار جکوزی به‌علت جمع‌شدن آب',
    'طوفانی شدن دریا و هشدار تغییر پرچم ساحل',
  ],
  other: [
    'باز شدن ناگهانی درب سنگین بر اثر باد شدید',
    'برخورد خفیف خودروی خدماتی با ضربه‌گیر پارکینگ',
    'تجمع دود اگزوز در رمپ تخلیه بار',
    'سقوط شیء سبک از نردبان در حین تعمیرات',
  ],
};

// Realistic hotel shift hours (weighted toward morning prep, midday turnover, evening service)
const SHIFT_HOUR_WEIGHTS = [
  1, 1, 1, 1, 1, 2, // 00-05
  3, 5, 8, 10, 11, 11, // 06-11
  10, 9, 8, 7, 6, 7, // 12-17
  9, 10, 9, 6, 4, 2, // 18-23
];

function pickWeightedHour(rng: () => number): number {
  const total = SHIFT_HOUR_WEIGHTS.reduce((s, w) => s + w, 0);
  let r = rng() * total;
  for (let h = 0; h < 24; h++) {
    r -= SHIFT_HOUR_WEIGHTS[h];
    if (r <= 0) return h;
  }
  return 10;
}

export function buildAnalyticsDemoDataset(referenceNow = new Date()): AnalyticsDataset {
  const rng = createRng(20261204);
  const departments = DEMO_ANALYTICS_DEPARTMENTS;
  const locations = buildDemoLocations();
  const locByCode = new Map(locations.map((l) => [l.code, l]));

  const pickLocForDept = (deptId: string): AnalyticsLocation => {
    const codes = DEPT_LOCATION_CODES[deptId] || ['LOC-LOB'];
    const code = codes[Math.floor(rng() * codes.length)];
    return locByCode.get(code) || locations[0];
  };

  const pickCatForDept = (deptId: string): AnalyticsCategory => {
    const cats = DEPT_CATEGORY_WEIGHTS[deptId] || ['other'];
    const r = rng();
    if (r < 0.42) return cats[0];
    if (r < 0.72) return cats[1] || cats[0];
    if (r < 0.90) return cats[2] || cats[0];
    return cats[3] || 'other';
  };

  // 1. Generate 152 Synthetic Incidents & Near Misses distributed smoothly across 360 days (12 months)
  const incidents: AnalyticsIncidentRecord[] = [];
  const incidentStatuses: AnalyticsIncidentRecord['status'][] = [
    'closed',
    'closed',
    'closed',
    'action_required',
    'investigating',
    'reported',
  ];

  for (let i = 1; i <= 152; i++) {
    // Spread across 12 months (~360 days), preserving realistic seasonality (higher in summer / Nowruz peak)
    const monthIndex = Math.floor(((i - 1) / 152) * 12); // 0..11
    const baseDay = monthIndex * 30 + Math.floor(rng() * 29) + 1;
    const daysAgo = Math.min(359, Math.max(0, baseDay));
    const hour = pickWeightedHour(rng);
    const minute = Math.floor(rng() * 60);

    const dept = departments[Math.floor(rng() * departments.length)];
    const loc = pickLocForDept(dept.id);
    const cat = pickCatForDept(dept.id);

    // Type mix: ~38% Near Miss, ~26% Incident, ~14% Work Injury, ~12% Property Damage, ~6% Fire Event, ~4% Environmental
    const tRoll = rng();
    let incidentType: IncidentType = 'incident';
    if (tRoll < 0.38) incidentType = 'near_miss';
    else if (tRoll < 0.64) incidentType = 'incident';
    else if (tRoll < 0.78) incidentType = 'work_injury';
    else if (tRoll < 0.90) incidentType = 'property_damage';
    else if (tRoll < 0.96) incidentType = 'fire_event';
    else incidentType = 'environmental';

    const titleBank = INCIDENT_TITLES_BY_CAT[cat];
    const baseTitle = titleBank[Math.floor(rng() * titleBank.length)];
    const status = daysAgo > 45 ? 'closed' : incidentStatuses[Math.floor(rng() * incidentStatuses.length)];

    incidents.push({
      id: `ademo-inc-${String(i).padStart(3, '0')}`,
      code: `INC-DEMO-${String(i).padStart(3, '0')}`,
      title: `${baseTitle} — ${loc.floor_or_zone} [DEMO]`,
      incident_type: incidentType,
      hse_category: cat,
      department_id: dept.id,
      location_id: loc.id,
      occurred_at: isoOffset(referenceNow, daysAgo, hour, minute),
      status,
      is_demo: true,
    });
  }

  // 2. Generate 192 Synthetic Findings across 12 months
  const findings: AnalyticsFindingRecord[] = [];
  const findingLevels: RiskLevel[] = ['low', 'low', 'medium', 'medium', 'medium', 'high', 'high', 'critical'];

  for (let i = 1; i <= 192; i++) {
    const monthIndex = Math.floor(((i - 1) / 192) * 12);
    const daysAgo = Math.min(359, Math.max(1, monthIndex * 30 + Math.floor(rng() * 29)));
    const dept = departments[Math.floor(rng() * departments.length)];
    const loc = pickLocForDept(dept.id);
    const cat = pickCatForDept(dept.id);
    const riskLevel = findingLevels[Math.floor(rng() * findingLevels.length)];
    const titleBank = INCIDENT_TITLES_BY_CAT[cat];
    const topic = titleBank[Math.floor(rng() * titleBank.length)];

    // Older findings are mostly closed; recent ones have realistic open/in-progress distribution
    let status: AnalyticsFindingRecord['status'] = 'closed';
    if (daysAgo <= 75) {
      const sRoll = rng();
      if (sRoll < 0.24) status = 'open';
      else if (sRoll < 0.38) status = 'assigned';
      else if (sRoll < 0.56) status = 'in_progress';
      else if (sRoll < 0.68) status = 'pending_verification';
      else if (sRoll < 0.74) status = 'reopened';
      else status = 'closed';
    } else if (rng() < 0.14) {
      status = rng() < 0.5 ? 'in_progress' : 'open';
    }

    const dueOffsetFromCreated = riskLevel === 'critical' ? 3 : riskLevel === 'high' ? 7 : 14;
    const dueDaysAgo = daysAgo - dueOffsetFromCreated;

    findings.push({
      id: `ademo-fnd-${String(i).padStart(3, '0')}`,
      code: `FND-DEMO-${String(i).padStart(3, '0')}`,
      title: `یافته ایمنی: ${topic} (${loc.name}) [DEMO]`,
      hse_category: cat,
      department_id: dept.id,
      location_id: loc.id,
      risk_level: riskLevel,
      status,
      created_at: isoOffset(referenceNow, daysAgo, 9 + Math.floor(rng() * 8), 15),
      due_date: isoOffset(referenceNow, dueDaysAgo, 17, 0),
      is_demo: true,
    });
  }

  // 3. Generate 144 Synthetic Corrective Actions, strictly linked to Findings and mutually exclusive statuses
  const correctiveActions: AnalyticsActionRecord[] = [];
  for (let i = 1; i <= 144; i++) {
    const linkedFinding = findings[(i * 7) % findings.length];
    const createdDate = new Date(linkedFinding.created_at);
    const createdDaysAgo = Math.max(
      1,
      Math.round((referenceNow.getTime() - createdDate.getTime()) / (1000 * 60 * 60 * 24))
    );

    // Decide mutually exclusive target status logically
    let status: MutuallyExclusiveActionStatus;
    let dueDaysAgo: number;
    let completedAt: string | null = null;

    if (linkedFinding.status === 'closed') {
      status = 'completed';
      dueDaysAgo = Math.max(0, createdDaysAgo - 10);
      const compDaysAgo = Math.max(0, dueDaysAgo + (rng() < 0.7 ? 2 : -1));
      completedAt = isoOffset(referenceNow, compDaysAgo, 14, 30);
    } else {
      const sRoll = rng();
      if (sRoll < 0.28) {
        // Overdue: due_date strictly in the past, completed_at strictly null
        status = 'overdue';
        dueDaysAgo = Math.max(1, Math.min(createdDaysAgo - 1, 2 + Math.floor(rng() * 16)));
        completedAt = null;
      } else if (sRoll < 0.62) {
        // In progress: due_date in the future (or today)
        status = 'in_progress';
        dueDaysAgo = -(2 + Math.floor(rng() * 14));
        completedAt = null;
      } else if (sRoll < 0.85) {
        // Open: due_date in the future
        status = 'open';
        dueDaysAgo = -(3 + Math.floor(rng() * 18));
        completedAt = null;
      } else {
        // Completed CAPA awaiting finding verification or just closed
        status = 'completed';
        dueDaysAgo = Math.max(1, createdDaysAgo - 5);
        completedAt = isoOffset(referenceNow, Math.max(0, dueDaysAgo), 15, 0);
      }
    }

    correctiveActions.push({
      id: `ademo-ca-${String(i).padStart(3, '0')}`,
      code: `CAPA-DEMO-${String(i).padStart(3, '0')}`,
      finding_id: linkedFinding.id,
      finding_code: linkedFinding.code,
      description: `اقدام اصلاحی مرتبط با ${linkedFinding.code} در ${linkedFinding.title.replace(' [DEMO]', '')} [DEMO]`,
      hse_category: linkedFinding.hse_category,
      department_id: linkedFinding.department_id,
      location_id: linkedFinding.location_id,
      created_at: linkedFinding.created_at,
      due_date: isoOffset(referenceNow, dueDaysAgo, 17, 0),
      completed_at: completedAt,
      status,
      is_demo: true,
    });
  }

  // 4. Generate 64 Synthetic Risk Assessments
  const riskConfig: RiskBandConfig = { lowMax: 4, mediumMax: 9, highMax: 16 };
  const riskAssessments: AnalyticsRiskRecord[] = [];
  for (let i = 1; i <= 64; i++) {
    const monthIndex = Math.floor(((i - 1) / 64) * 12);
    const daysAgo = Math.min(355, Math.max(2, monthIndex * 30 + Math.floor(rng() * 25)));
    const dept = departments[i % departments.length];
    const loc = pickLocForDept(dept.id);
    const cat = pickCatForDept(dept.id);

    const l = 2 + Math.floor(rng() * 4); // 2..5
    const s = 2 + Math.floor(rng() * 4); // 2..5
    const initialScore = l * s;

    // Different departments have realistic control effectiveness variance
    const deptEffectivenessBias =
      dept.id === 'dept-hse' || dept.id === 'dept-eng' || dept.id === 'dept-pool'
        ? 0.65
        : dept.id === 'dept-kit' || dept.id === 'dept-lnd'
        ? 0.52
        : 0.48;

    const rl = Math.max(1, Math.min(l, Math.round(l * (1 - deptEffectivenessBias * (0.5 + rng() * 0.5)))));
    const rs = Math.max(1, Math.min(s, Math.round(s * (1 - deptEffectivenessBias * 0.45))));
    const residualScore = rl * rs;
    const band = classifyRiskScore(residualScore, riskConfig);

    riskAssessments.push({
      id: `ademo-rsk-${String(i).padStart(3, '0')}`,
      code: `RSK-DEMO-${String(i).padStart(3, '0')}`,
      activity: `ارزیابی ایمنی عملیات ${dept.shortName} در ${loc.name}`,
      hazard: INCIDENT_TITLES_BY_CAT[cat][i % INCIDENT_TITLES_BY_CAT[cat].length],
      hse_category: cat,
      department_id: dept.id,
      location_id: loc.id,
      initial_score: initialScore,
      residual_score: residualScore,
      risk_level: band.level,
      created_at: isoOffset(referenceNow, daysAgo, 11, 0),
      is_demo: true,
    });
  }

  // 5. Generate 264 Synthetic Inspections across 12 months (22 per month)
  const inspections: AnalyticsInspectionRecord[] = [];
  for (let i = 1; i <= 264; i++) {
    const monthIndex = Math.floor(((i - 1) / 264) * 12);
    const daysAgo = Math.min(359, Math.max(0, monthIndex * 30 + Math.floor(rng() * 29)));
    const dept = departments[(i - 1) % departments.length];
    const loc = pickLocForDept(dept.id);
    const cat = pickCatForDept(dept.id);

    // Department completion & compliance profile
    const deptCompProb =
      dept.id === 'dept-hse'
        ? 0.94
        : dept.id === 'dept-pool'
        ? 0.90
        : dept.id === 'dept-eng'
        ? 0.87
        : dept.id === 'dept-kit'
        ? 0.83
        : dept.id === 'dept-lnd'
        ? 0.78
        : 0.82;

    const rStatus = rng();
    let status: AnalyticsInspectionRecord['status'];
    let completedDate: string | null = null;
    let complianceScore: number | null = null;

    if (daysAgo <= 3 && rStatus > deptCompProb) {
      status = rng() < 0.6 ? 'pending' : 'in_progress';
    } else if (rStatus <= deptCompProb) {
      status = 'completed';
      completedDate = isoOffset(referenceNow, daysAgo, 10 + Math.floor(rng() * 6), 30);
      const baseCompliance = dept.id === 'dept-hse' ? 91 : dept.id === 'dept-pool' ? 88 : 80;
      complianceScore = Math.min(100, Math.max(62, Math.round(baseCompliance + (rng() - 0.35) * 18)));
    } else {
      status = 'missed';
    }

    inspections.push({
      id: `ademo-insp-${String(i).padStart(3, '0')}`,
      code: `INS-DEMO-${String(i).padStart(3, '0')}`,
      title: `بازرسی دوره‌ای ${dept.shortName} — ${loc.name} [DEMO]`,
      department_id: dept.id,
      location_id: loc.id,
      hse_category: cat,
      scheduled_date: isoOffset(referenceNow, daysAgo, 8, 30),
      completed_date: completedDate,
      status,
      compliance_score: complianceScore,
      is_demo: true,
    });
  }

  // 6. Generate 80 Synthetic Training Records across 12 months
  const trainings: AnalyticsTrainingRecord[] = [];
  const trainingCourses = [
    { title: 'اطفای حریق مقدماتی و کار با کپسول', cat: 'fire_electrical' as AnalyticsCategory },
    { title: 'جابجایی ایمن بار و پیشگیری از آسیب کمر', cat: 'manual_handling' as AnalyticsCategory },
    { title: 'ایمنی مواد شیمیایی و مطالعه MSDS', cat: 'chemical_exposure' as AnalyticsCategory },
    { title: 'بهداشت مواد غذایی و اصول HACCP', cat: 'food_safety' as AnalyticsCategory },
    { title: 'کمک‌های اولیه و نجات غریق استخر', cat: 'pool_beach_safety' as AnalyticsCategory },
    { title: 'ایمنی کار با تجهیزات و قفل‌گذاری (LOTO)', cat: 'equipment_machinery' as AnalyticsCategory },
  ];

  for (let i = 1; i <= 80; i++) {
    const monthIndex = Math.floor(((i - 1) / 80) * 12);
    const daysAgo = Math.min(355, Math.max(1, monthIndex * 30 + Math.floor(rng() * 26)));
    const dept = departments[i % departments.length];
    const course = trainingCourses[i % trainingCourses.length];

    const compProb = dept.id === 'dept-hse' ? 0.92 : dept.id === 'dept-pool' ? 0.88 : 0.76;
    const roll = rng();
    let status: AnalyticsTrainingRecord['status'] = 'completed';
    let completedDate: string | null = isoOffset(referenceNow, daysAgo, 14, 0);
    if (roll > compProb) {
      status = daysAgo > 14 ? 'overdue' : 'scheduled';
      completedDate = null;
    }

    trainings.push({
      id: `ademo-trn-${String(i).padStart(3, '0')}`,
      code: `TRN-DEMO-${String(i).padStart(3, '0')}`,
      course_title: `${course.title} (${dept.shortName}) [DEMO]`,
      department_id: dept.id,
      hse_category: course.cat,
      scheduled_date: isoOffset(referenceNow, daysAgo, 10, 0),
      completed_date: completedDate,
      status,
      is_demo: true,
    });
  }

  return {
    sourceKey: 'demo_synthetic_12m',
    sourceLabel: 'داده تحلیلی آزمایشی ۱۲ ماهه (DEMO DATA)',
    isDemo: true,
    referenceNow,
    riskConfig,
    departments,
    locations,
    incidents,
    findings,
    correctiveActions,
    inspections,
    riskAssessments,
    trainings,
  };
}

// Deterministic mapping from existing HseDatabaseSnapshot categories/text to unified AnalyticsCategory
function inferCategoryFromText(text: string, fallback: AnalyticsCategory = 'other'): AnalyticsCategory {
  const t = text.toLowerCase();
  if (t.includes('لغز') || t.includes('سقوط') || t.includes('کف') || t.includes('پله') || t.includes('داربست')) {
    return 'slips_trips_falls';
  }
  if (t.includes('حریق') || t.includes('آتش') || t.includes('برق') || t.includes('گاز') || t.includes('تابلو') || t.includes('اضطراری')) {
    return 'fire_electrical';
  }
  if (t.includes('شیمی') || t.includes('کلر') || t.includes('شوینده') || t.includes('msds') || t.includes('زیست')) {
    return 'chemical_exposure';
  }
  if (t.includes('آشپز') || t.includes('غذا') || t.includes('نان') || t.includes('قصاب') || t.includes('سردخانه') || t.includes('سالاد')) {
    return 'food_safety';
  }
  if (t.includes('استخر') || t.includes('ساحل') || t.includes('جکوزی') || t.includes('نجات')) {
    return 'pool_beach_safety';
  }
  if (t.includes('کمر') || t.includes('بار') || t.includes('ارگونومی') || t.includes('ترولی')) {
    return 'manual_handling';
  }
  if (t.includes('فن') || t.includes('هوزریل') || t.includes('موتور') || t.includes('خشک‌کن') || t.includes('تجهیز') || t.includes('اره')) {
    return 'equipment_machinery';
  }
  return fallback;
}

function mapFindingCategoryToAnalytics(cat: FindingCategory, title: string): AnalyticsCategory {
  if (cat === 'fire_safety') return 'fire_electrical';
  if (cat === 'equipment_defect') return inferCategoryFromText(title, 'equipment_machinery');
  if (cat === 'environmental') return inferCategoryFromText(title, 'chemical_exposure');
  return inferCategoryFromText(title, 'other');
}

export function adaptSnapshotToAnalyticsDataset(
  snapshot: HseDatabaseSnapshot,
  referenceNow = new Date()
): AnalyticsDataset {
  const nowMs = referenceNow.getTime();
  const isDemo = snapshot.organization.is_demo;

  const departments: AnalyticsDepartment[] = snapshot.departments.map((d) => ({
    id: d.id,
    code: d.code,
    name: d.name,
    shortName: d.name.replace(/\s*\(.*?\)\s*/g, '').trim() || d.name,
  }));

  const locations: AnalyticsLocation[] = snapshot.locations.map((l) => ({
    id: l.id,
    code: l.code,
    name: l.name,
    floor_or_zone: l.floor_or_zone,
  }));

  const findingById = new Map(snapshot.findings.map((f) => [f.id, f]));

  const incidents: AnalyticsIncidentRecord[] = snapshot.incidents.map((inc) => {
    const fallback: AnalyticsCategory =
      inc.incident_type === 'fire_event'
        ? 'fire_electrical'
        : inc.incident_type === 'environmental'
        ? 'chemical_exposure'
        : 'other';
    return {
      id: inc.id,
      code: inc.code,
      title: inc.title,
      incident_type: inc.incident_type,
      hse_category: inferCategoryFromText(`${inc.title} ${inc.description}`, fallback),
      department_id: inc.department_id,
      location_id: inc.location_id,
      occurred_at: inc.occurred_at,
      status: inc.status,
      is_demo: isDemo,
    };
  });

  const findings: AnalyticsFindingRecord[] = snapshot.findings.map((f) => ({
    id: f.id,
    code: f.code,
    title: f.title,
    hse_category: mapFindingCategoryToAnalytics(f.category, `${f.title} ${f.description}`),
    department_id: f.department_id,
    location_id: f.location_id,
    risk_level: f.risk_level,
    status: f.status,
    created_at: f.created_at,
    due_date: f.due_date,
    is_demo: isDemo,
  }));

  const correctiveActions: AnalyticsActionRecord[] = snapshot.correctiveActions.map((ca) => {
    const linked = ca.finding_id ? findingById.get(ca.finding_id) : undefined;
    let status: MutuallyExclusiveActionStatus;
    if (ca.status === 'closed') {
      status = 'completed';
    } else if (ca.status === 'overdue' || new Date(ca.due_date).getTime() < nowMs) {
      status = 'overdue';
    } else if (ca.status === 'in_progress' || ca.status === 'pending_verification') {
      status = 'in_progress';
    } else {
      status = 'open';
    }

    return {
      id: ca.id,
      code: ca.code,
      finding_id: ca.finding_id || ca.id,
      finding_code: linked?.code || '—',
      description: ca.description,
      hse_category: linked
        ? mapFindingCategoryToAnalytics(linked.category, `${linked.title} ${ca.description}`)
        : inferCategoryFromText(ca.description, 'other'),
      department_id: ca.department_id,
      location_id: linked?.location_id || snapshot.locations[0]?.id || '',
      created_at: ca.created_at,
      due_date: ca.due_date,
      completed_at: status === 'completed' ? ca.completed_at || ca.updated_at : null,
      status,
      is_demo: isDemo,
    };
  });

  const responsesByInsp = new Map<string, { conforming: number; nonConforming: number }>();
  for (const r of snapshot.inspectionResponses) {
    const cur = responsesByInsp.get(r.inspection_id) || { conforming: 0, nonConforming: 0 };
    if (r.result === 'conforming') cur.conforming += 1;
    else if (r.result === 'non_conforming') cur.nonConforming += 1;
    responsesByInsp.set(r.inspection_id, cur);
  }

  const inspections: AnalyticsInspectionRecord[] = snapshot.inspections.map((insp) => {
    const counts = responsesByInsp.get(insp.id) || { conforming: 0, nonConforming: 0 };
    const denom = counts.conforming + counts.nonConforming;
    const complianceScore =
      insp.status === 'completed' && denom > 0
        ? Math.round((counts.conforming / denom) * 100)
        : insp.status === 'completed'
        ? 100
        : null;

    const status: AnalyticsInspectionRecord['status'] =
      insp.status === 'completed'
        ? 'completed'
        : insp.status === 'overdue'
        ? 'missed'
        : insp.status === 'in_progress'
        ? 'in_progress'
        : 'pending';

    return {
      id: insp.id,
      code: insp.code,
      title: insp.title,
      department_id: insp.department_id,
      location_id: insp.location_id,
      hse_category: inferCategoryFromText(insp.title, 'other'),
      scheduled_date: insp.scheduled_date,
      completed_date: insp.completed_date,
      status,
      compliance_score: complianceScore,
      is_demo: isDemo,
    };
  });

  const riskAssessments: AnalyticsRiskRecord[] = snapshot.riskAssessments.map((r) => ({
    id: r.id,
    code: r.code,
    activity: r.activity,
    hazard: r.hazard,
    hse_category: inferCategoryFromText(`${r.activity} ${r.hazard}`, 'other'),
    department_id: r.department_id,
    location_id: r.location_id,
    initial_score: r.initial_score,
    residual_score: r.residual_score,
    risk_level: classifyRiskScore(r.residual_score, snapshot.riskConfig).level,
    created_at: r.created_at,
    is_demo: isDemo,
  }));

  return {
    sourceKey: 'live_snapshot',
    sourceLabel: isDemo ? 'رکوردهای جاری محیط دمو سامانه (DEMO)' : `${snapshot.organization.name} (داده‌های واقعی)`,
    isDemo,
    referenceNow,
    riskConfig: snapshot.riskConfig,
    departments,
    locations,
    incidents,
    findings,
    correctiveActions,
    inspections,
    riskAssessments,
    trainings: [],
  };
}
