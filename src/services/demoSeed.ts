import type {
  AppNotification,
  Asset,
  AssetInspection,
  AssetStatus,
  AssetType,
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
  IncidentType,
  Inspection,
  InspectionItem,
  InspectionResponse,
  InspectionStatus,
  InspectionTemplate,
  Organization,
  PermitStatus,
  PermitToWork,
  PermitType,
  RiskAssessment,
  RiskLevel,
  ScheduleType,
  UserProfile,
} from '../types/hse';

export const DEMO_ORG_ID = 'demo_hotel_araz';
export const PROD_ORG_ID = 'hotel_araz_nowshahr';

// Deterministic PRNG so Demo Reset recreates identical dataset reliably
function createRng(seed = 14052026) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function isoDaysOffset(baseDate: Date, offsetDays: number, hour = 10, minute = 0): string {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export function createEmptyProductionOrganization(name = 'هتل آراز نوشهر (محیط عملیاتی)'): HseDatabaseSnapshot {
  const now = new Date().toISOString();
  const org: Organization = {
    id: PROD_ORG_ID,
    slug: PROD_ORG_ID,
    name,
    is_demo: false,
    status: 'active',
    max_attachment_kb: 2048,
    storage_quota_mb: 1024,
    db_quota_mb: 500,
    created_at: now,
    updated_at: now,
  };

  return {
    organization: org,
    departments: [],
    users: [],
    locations: [],
    templates: [],
    inspections: [],
    inspectionResponses: [],
    findings: [],
    correctiveActions: [],
    assets: [],
    assetInspections: [],
    riskAssessments: [],
    permits: [],
    incidents: [],
    notifications: [],
    auditEvents: [],
    riskConfig: { lowMax: 4, mediumMax: 9, highMax: 16 },
  };
}

export function buildDemoDataset(referenceNow = new Date()): HseDatabaseSnapshot {
  const rng = createRng(20261203);
  const nowIso = referenceNow.toISOString();

  const organization: Organization = {
    id: DEMO_ORG_ID,
    slug: DEMO_ORG_ID,
    name: 'هتل آراز نوشهر — محیط دمو (DEMO DATA)',
    is_demo: true,
    status: 'active',
    max_attachment_kb: 2048,
    storage_quota_mb: 1024,
    db_quota_mb: 500,
    created_at: isoDaysOffset(referenceNow, -120),
    updated_at: nowIso,
  };

  // 10 Realistic Hotel Departments
  const deptDefs = [
    { id: 'dept-hse', code: 'HSE', name: 'ایمنی، بهداشت و محیط زیست (HSE)', manager: 'مهندس مریم صادقی' },
    { id: 'dept-eng', code: 'ENG', name: 'فنی و مهندسی', manager: 'مهندس رضا کریمی' },
    { id: 'dept-hsk', code: 'HSK', name: 'خانه‌داری', manager: 'زهرا محمدی' },
    { id: 'dept-fnb', code: 'FNB', name: 'غذا و نوشیدنی (F&B)', manager: 'امیرحسین رضایی' },
    { id: 'dept-kit', code: 'KIT', name: 'آشپزخانه مرکزی', manager: 'سرآشپز داود ناصری' },
    { id: 'dept-bak', code: 'BAK', name: 'نانوایی و قنادی', manager: 'محسن فرهادی' },
    { id: 'dept-lnd', code: 'LND', name: 'لاندری و رختشوی‌خانه', manager: 'فاطمه قاسمی' },
    { id: 'dept-sec', code: 'SEC', name: 'حراست و انتظامات', manager: 'علیرضا حیدری' },
    { id: 'dept-hr', code: 'HR', name: 'منابع انسانی و آموزش', manager: 'سارا موسوی' },
    { id: 'dept-pool', code: 'POL', name: 'عملیات استخر و ساحل اختصاصی', manager: 'پویا شریفی' },
  ];

  const departments: Department[] = deptDefs.map((d) => ({
    id: d.id,
    organization_id: DEMO_ORG_ID,
    code: d.code,
    name: d.name,
    manager_name: d.manager,
    status: 'active',
    created_at: isoDaysOffset(referenceNow, -120),
    updated_at: nowIso,
  }));

  // 10 Fictional Users covering all 5 roles
  const users: UserProfile[] = [
    {
      id: 'usr-01',
      organization_id: DEMO_ORG_ID,
      full_name: 'کیوان بهرامی (دمو)',
      email: 'admin@demo.hotel-araz.local',
      role: 'super_admin',
      department_id: 'dept-hr',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -120),
      updated_at: nowIso,
    },
    {
      id: 'usr-02',
      organization_id: DEMO_ORG_ID,
      full_name: 'مهندس مریم صادقی (دمو)',
      email: 'hse.manager@demo.hotel-araz.local',
      role: 'hse_manager',
      department_id: 'dept-hse',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -120),
      updated_at: nowIso,
    },
    {
      id: 'usr-03',
      organization_id: DEMO_ORG_ID,
      full_name: 'سهیل اکبری (دمو)',
      email: 'hse.officer1@demo.hotel-araz.local',
      role: 'hse_officer',
      department_id: 'dept-hse',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -110),
      updated_at: nowIso,
    },
    {
      id: 'usr-04',
      organization_id: DEMO_ORG_ID,
      full_name: 'نگار رحیمی (دمو)',
      email: 'hse.officer2@demo.hotel-araz.local',
      role: 'hse_officer',
      department_id: 'dept-hse',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -105),
      updated_at: nowIso,
    },
    {
      id: 'usr-05',
      organization_id: DEMO_ORG_ID,
      full_name: 'مهندس رضا کریمی (دمو)',
      email: 'eng.manager@demo.hotel-araz.local',
      role: 'department_manager',
      department_id: 'dept-eng',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -115),
      updated_at: nowIso,
    },
    {
      id: 'usr-06',
      organization_id: DEMO_ORG_ID,
      full_name: 'داود ناصری (دمو)',
      email: 'kitchen.manager@demo.hotel-araz.local',
      role: 'department_manager',
      department_id: 'dept-kit',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -110),
      updated_at: nowIso,
    },
    {
      id: 'usr-07',
      organization_id: DEMO_ORG_ID,
      full_name: 'زهرا محمدی (دمو)',
      email: 'hsk.manager@demo.hotel-araz.local',
      role: 'department_manager',
      department_id: 'dept-hsk',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -108),
      updated_at: nowIso,
    },
    {
      id: 'usr-08',
      organization_id: DEMO_ORG_ID,
      full_name: 'پویا شریفی (دمو)',
      email: 'pool.manager@demo.hotel-araz.local',
      role: 'department_manager',
      department_id: 'dept-pool',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -100),
      updated_at: nowIso,
    },
    {
      id: 'usr-09',
      organization_id: DEMO_ORG_ID,
      full_name: 'جواد کاظمی (دمو)',
      email: 'tech.staff@demo.hotel-araz.local',
      role: 'employee',
      department_id: 'dept-eng',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -95),
      updated_at: nowIso,
    },
    {
      id: 'usr-10',
      organization_id: DEMO_ORG_ID,
      full_name: 'الهام موسوی (دمو)',
      email: 'laundry.staff@demo.hotel-araz.local',
      role: 'employee',
      department_id: 'dept-lnd',
      status: 'active',
      created_at: isoDaysOffset(referenceNow, -90),
      updated_at: nowIso,
    },
  ];

  // 45+ Hotel Locations (including B2, B1, Lobby, Mezzanine, Floors 1-25, Engine Room, Kitchens, Pools, Helipad, etc.)
  const coreLocations: Array<{ code: string; name: string; floor: string; cat: string }> = [
    { code: 'LOC-B2', name: 'زیرزمین ۲ (B2) - تاسیسات زیربنایی', floor: 'B2', cat: 'تاسیسات' },
    { code: 'LOC-B1', name: 'زیرزمین ۱ (B1) - انبارها و پشتیبانی', floor: 'B1', cat: 'پشتیبانی' },
    { code: 'LOC-LOB', name: 'لابی اصلی و پذیرش', floor: 'همکف', cat: 'عمومی' },
    { code: 'LOC-MEZ', name: 'طبقه نیم‌طبقه (Mezzanine)', floor: 'Mezzanine', cat: 'عمومی' },
    { code: 'LOC-ENG', name: 'موتورخانه مرکزی (Engine Room)', floor: 'B2', cat: 'تاسیسات بحرانی' },
    { code: 'LOC-KIT', name: 'آشپزخانه مرکزی', floor: 'B1', cat: 'غذا و نوشیدنی' },
    { code: 'LOC-BAK', name: 'نانوایی و قنادی (شامل سردخانه)', floor: 'B1', cat: 'غذا و نوشیدنی' },
    { code: 'LOC-BUT', name: 'بخش قصابی و آماده‌سازی گوشت', floor: 'B1', cat: 'غذا و نوشیدنی' },
    { code: 'LOC-SAL', name: 'بخش آماده‌سازی سالاد و سبزیجات', floor: 'B1', cat: 'غذا و نوشیدنی' },
    { code: 'LOC-LND', name: 'لاندری و خشکشویی صنعتی', floor: 'B1', cat: 'خدمات فنی' },
    { code: 'LOC-PRK', name: 'پارکینگ سرپوشیده و رمپ', floor: 'B2', cat: 'ترافیک و ایمنی' },
    { code: 'LOC-GEN', name: 'اتاق دیزل ژنراتور', floor: 'B2', cat: 'تاسیسات برق' },
    { code: 'LOC-UPS', name: 'اتاق UPS و تابلو برق اصلی', floor: 'B2', cat: 'تاسیسات برق' },
    { code: 'LOC-MPL', name: 'استخر آقایان و سونا', floor: 'تراز ۱-', cat: 'ورزشی و تفریحی' },
    { code: 'LOC-WPL', name: 'استخر بانوان و جکوزی', floor: 'تراز ۱-', cat: 'ورزشی و تفریحی' },
    { code: 'LOC-BCH', name: 'ساحل اختصاصی و ایستگاه نجات غریق', floor: 'محوطه ساحلی', cat: 'تفریحی و نجات' },
    { code: 'LOC-HLP', name: 'هلی‌پد (باند فرود بالگرد)', floor: 'بام (طبقه ۲۶)', cat: 'اضطراری و هوانوردی' },
    { code: 'LOC-STR', name: 'راه‌پله‌های فرار و دسترسی شرقی/غربی', floor: 'کل طبقات', cat: 'خروج اضطراری' },
    { code: 'LOC-ELV', name: 'آسانسورها و چاهک آسانسور', floor: 'کل طبقات', cat: 'حمل‌ونقل عمودی' },
    { code: 'LOC-EXI', name: 'خروجی‌های اضطراری محیطی', floor: 'کل طبقات', cat: 'خروج اضطراری' },
    { code: 'LOC-OTH', name: 'سایر محوطه‌ها و فضای سبز', floor: 'محوطه', cat: 'عمومی' },
  ];

  // Add Floors 1 through 25
  for (let f = 1; f <= 25; f++) {
    coreLocations.push({
      code: `LOC-F${String(f).padStart(2, '0')}`,
      name: `طبقه ${f} (اتاق‌های اقامتی و راهرو)`,
      floor: `طبقه ${f}`,
      cat: f >= 20 ? 'طبقات مرتفع' : 'طبقات اقامتی',
    });
  }

  const locations: HotelLocation[] = coreLocations.map((l, idx) => ({
    id: `loc-${String(idx + 1).padStart(2, '0')}`,
    organization_id: DEMO_ORG_ID,
    code: l.code,
    name: l.name,
    floor_or_zone: l.floor,
    category: l.cat,
    is_active: true,
    created_at: isoDaysOffset(referenceNow, -120),
    updated_at: nowIso,
  }));

  // 12 Inspection Templates
  const templateSpecs: Array<{ title: string; sched: ScheduleType; deptId: string; questions: string[] }> = [
    {
      title: 'چک‌لیست بازرسی روزانه موتورخانه و تاسیسات',
      sched: 'daily',
      deptId: 'dept-eng',
      questions: [
        'وجود و سلامت حفاظ‌های مکانیکی فن‌ها و تسمه‌ها',
        'عدم نشتی آب، روغن یا گاز در خطوط لوله و مشعل‌ها',
        'عملکرد صحیح گیج‌های فشار و دما و تابلو کنترل',
        'وضعیت روشنایی عمومی و اضطراری موتورخانه',
        'آماده‌به‌کار بودن کپسول‌های اطفای حریق CO2 و پودری',
      ],
    },
    {
      title: 'چک‌لیست بازرسی روزانه بهداشت و ایمنی آشپزخانه مرکزی',
      sched: 'daily',
      deptId: 'dept-kit',
      questions: [
        'سلامت کف‌پوش و کاشی‌ها و نبود لغزندگی یا شکستگی',
        'عملکرد هودها، سیستم تهویه و تله چربی‌گیر',
        'کنترل دمای یخچال‌ها و سردخانه‌ها در محدوده ایمن',
        'وجود و تکمیل اقلام جعبه کمک‌های اولیه آشپزخانه',
        'رعایت تجهیزات حفاظت فردی (کفش ایمنی، دستکش برش‌ناپذیر)',
      ],
    },
    {
      title: 'چک‌لیست هفتگی ایمنی حریق و خروجی‌های اضطراری',
      sched: 'weekly',
      deptId: 'dept-hse',
      questions: [
        'باز بودن کامل مسیرهای خروج اضطراری بدون مانع',
        'عملکرد چراغ‌های اضطراری و تابلوهای EXIT در زمان تست',
        'عدم انسداد و سلامت هوزریل‌ها و جعبه آتش‌نشانی (Fire Box)',
        'فشارسنج کپسول‌های آتش‌نشانی در ناحیه سبز و پلمب سالم',
        'سلامت شستی‌های اعلام حریق و دتکتورهای دود',
      ],
    },
    {
      title: 'چک‌لیست هفتگی لاندری و مواد شیمیایی',
      sched: 'weekly',
      deptId: 'dept-lnd',
      questions: [
        'وجود برگه اطلاعات ایمنی مواد (MSDS) برای شوینده‌ها و سفیدکننده‌ها',
        'عملکرد قفل ایمنی درب خشک‌کن‌ها و پرس بخار',
        'تهویه مناسب و تخلیه بخار آب در فضای لاندری',
        'کف خشک و سلامت کف‌شوی‌ها و توری‌های فاضلاب',
        'استفاده از عینک و دستکش مقاوم شیمیایی توسط اپراتورها',
      ],
    },
    {
      title: 'چک‌لیست روزانه ایمنی استخر آقایان، بانوان و ساحل',
      sched: 'daily',
      deptId: 'dept-pool',
      questions: [
        'حضور فعال ناجی غریق دارای کارت معتبر در شیفت',
        'کنترل کلر آزاد و pH آب استخر در بازه استاندارد',
        'آماده‌به‌کار بودن تجهیزات نجات غریق (حلقه نجات، چوب نجات، کپسول اکسیژن)',
        'سلامت کف‌پوش ضدلغزش اطراف حوضچه استخر و دوش‌ها',
        'نصب تابلوهای هشدار عمق و وضعیت پرچم ساحل اختصاصی',
      ],
    },
    {
      title: 'چک‌لیست هفتگی نانوایی، قصابی و سالادساز',
      sched: 'weekly',
      deptId: 'dept-bak',
      questions: [
        'سلامت عایق و کف‌پوش سردخانه نانوایی و قصابی',
        'حفاظ تیغه اره استخوان‌بر و چرخ‌گوشت صنعتی',
        'سلامت شلنگ و شیر قطع اضطراری گاز فرهای نانوایی',
        'تفکیک تخته‌های برش رنگی و ضدعفونی سطوح سالاد',
        'نبود سیم‌کشی روکار یا اتصالات برقی آسیب‌دیده در محیط مرطوب',
      ],
    },
    {
      title: 'چک‌لیست ماهانه اتاق دیزل ژنراتور و UPS',
      sched: 'monthly',
      deptId: 'dept-eng',
      questions: [
        'نصب کفی عایق الکتریکی استاندارد مقابل تابلوهای برق اصلی',
        'تست استارت اضطراری دیزل ژنراتور و سطح سوخت/روغن',
        'نبود مواد قابل اشتعال در مجاورت باتری‌های UPS',
        'عملکرد سیستم خنک‌کننده و دمای اتاق UPS',
        'برچسب‌گذاری کامل مدارشکن‌ها و نصب علائم خطر برق‌گرفتگی',
      ],
    },
    {
      title: 'چک‌لیست هفتگی ایمنی خانه‌داری طبقات اقامتی',
      sched: 'weekly',
      deptId: 'dept-hsk',
      questions: [
        'چیدمان ایمن ترولی‌های خانه‌داری در راهرو بدون مسدود کردن مسیر فرار',
        'قفل و برچسب ایمن ظروف اسپری و مواد ضدعفونی',
        'سلامت قفل محدودکننده بازشدن پنجره‌ها در طبقات بالا',
        'گزارش‌دهی خرابی پریزها یا روشنایی اتاق‌ها به فنی',
        'استفاده از ترولی ارگونومیک برای پیشگیری از آسیب کمری',
      ],
    },
    {
      title: 'چک‌لیست ماهانه ایمنی پارکینگ و رمپ (B2)',
      sched: 'monthly',
      deptId: 'dept-sec',
      questions: [
        'عملکرد جت‌فن‌های تهویه دود و سنسور مونوکسید کربن',
        'روشنایی کافی در پیچ‌های رمپ و وجود آینه‌های محدب ترافیکی',
        'وضوح خط‌کشی مسیر عابر پیاده و علائم محدودیت سرعت',
        'آمادگی جعبه‌های آتش‌نشانی محوطه پارکینگ',
        'کنترل دوربین‌های نظارتی نقاط کور پارکینگ',
      ],
    },
    {
      title: 'چک‌لیست ماهانه ایمنی هلی‌پد و پشت‌بام',
      sched: 'monthly',
      deptId: 'dept-sec',
      questions: [
        'سلامت خط‌کشی علامت H، دایره ایمنی و تور پیرامونی هلی‌پد',
        'عملکرد چراغ‌های ناوبری محیطی و بادنمای روشن (Windsock)',
        'نبود اشیاء رهاشده یا مصالح در محدوده FATO/TLOF',
        'آماده‌به‌کار بودن سیستم فوم و کپسول‌های چرخ‌دار اطفای حریق',
        'کنترل قفل درب دسترسی بام و تابلوهای محدودیت تردد',
      ],
    },
    {
      title: 'چک‌لیست هفتگی سالن‌های غذا و نوشیدنی (F&B)',
      sched: 'weekly',
      deptId: 'dept-fnb',
      questions: [
        'باز بودن مسیرهای دسترسی به درهای خروجی سالن رستوران',
        'ایمنی شمع‌ها، گرم‌کن‌های بوفه و کابل‌های تجهیزات برقی',
        'پاکیزگی و خشکی کف سالن در ساعات سرویس‌دهی',
        'آشنایی پرسنل سالن با شماره تماس اضطراری داخلی و محل کپسول حریق',
        'چیدمان ایمن انبار ظروف و جلوگیری از بارگذاری بیش‌ازحد قفسه‌ها',
      ],
    },
    {
      title: 'چک‌لیست ماهانه ارگونومی و بهداشت محیط اداری و HR',
      sched: 'monthly',
      deptId: 'dept-hr',
      questions: [
        'وضعیت استاندارد صندلی‌ها، میزها و ارتفاع نمایشگرهای اداری',
        'تکمیل پرونده معاینات طب کار دوره‌ای کارکنان جدید و قدیمی',
        'به‌روز بودن آموزش‌های بدو استخدام و اطفای حریق پرسنل',
        'ایمنی سیم‌کشی‌های زیر میزها و عدم استفاده از سه‌راهی‌های غیراستاندارد',
        'دسترسی به جعبه کمک‌های اولیه طبقه اداری',
      ],
    },
  ];

  const templates: InspectionTemplate[] = templateSpecs.map((t, idx) => {
    const tmplId = `tmpl-${String(idx + 1).padStart(2, '0')}`;
    const items: InspectionItem[] = t.questions.map((q, qIdx) => ({
      id: `${tmplId}-item-${qIdx + 1}`,
      organization_id: DEMO_ORG_ID,
      template_id: tmplId,
      sort_order: qIdx + 1,
      question: q,
      category: 'ایمنی و بهداشت',
      is_critical: qIdx < 2,
    }));
    return {
      id: tmplId,
      organization_id: DEMO_ORG_ID,
      title: t.title,
      schedule_type: t.sched,
      department_id: t.deptId,
      status: 'active',
      items,
      created_at: isoDaysOffset(referenceNow, -120),
      updated_at: nowIso,
    };
  });

  // 80 Realistic Assets across Hotel Araz
  const assetCatalog: Array<{ type: AssetType; label: string; brand: string; freq: Asset['inspection_frequency'] }> = [
    { type: 'fire_extinguisher', label: 'کپسول آتش‌نشانی پودری ۶ کیلویی', brand: 'آریاکوپال', freq: 'monthly' },
    { type: 'fire_extinguisher', label: 'کپسول آتش‌نشانی CO2 شش کیلویی', brand: 'سپهر ایمنی', freq: 'monthly' },
    { type: 'fire_hose_reel', label: 'هوزریل آتش‌نشانی فشار قوی', brand: 'پارس ایمنی', freq: 'monthly' },
    { type: 'fire_box', label: 'جعبه آتش‌نشانی (Fire Box) دو قلو', brand: 'آذرپاد', freq: 'monthly' },
    { type: 'first_aid_box', label: 'جعبه کمک‌های اولیه استاندارد', brand: 'تجهیز طب', freq: 'weekly' },
    { type: 'emergency_lighting', label: 'چراغ روشنایی اضطراری LED', brand: 'مازی نور', freq: 'monthly' },
    { type: 'emergency_exit', label: 'تابلو و درب خروج اضطراری پانیک', brand: 'نورآوران', freq: 'weekly' },
    { type: 'lifesaving_equipment', label: 'ست تجهیزات نجات غریق و اکسیژن', brand: 'دریا ایمن', freq: 'daily' },
    { type: 'ppe', label: 'ست کامل تجهیزات حفاظت فردی برق/کار در ارتفاع', brand: '3M / ایمن‌یار', freq: 'quarterly' },
    { type: 'other_safety', label: 'دتکتور نشت گاز و شیر قطع اضطراری', brand: 'هانیول', freq: 'monthly' },
  ];

  const assets: Asset[] = [];
  for (let i = 1; i <= 80; i++) {
    const spec = assetCatalog[(i - 1) % assetCatalog.length];
    const loc = locations[(i * 3) % locations.length];
    const dept = departments[(i * 2) % departments.length];
    // Plausible status distribution: 52 operational, 12 due_soon, 10 overdue, 6 defective
    let status: AssetStatus = 'operational';
    let nextOffset = 15 + Math.floor(rng() * 25);
    let lastOffset = -15 - Math.floor(rng() * 15);
    if (i > 52 && i <= 64) {
      status = 'due_soon';
      nextOffset = 1 + Math.floor(rng() * 5);
      lastOffset = -25;
    } else if (i > 64 && i <= 74) {
      status = 'overdue';
      nextOffset = -2 - Math.floor(rng() * 18);
      lastOffset = -45;
    } else if (i > 74) {
      status = 'defective';
      nextOffset = -1;
      lastOffset = -20;
    }

    const code = `ARZ-AST-${String(i).padStart(3, '0')}`;
    const qrToken = `QR-ARAZ-${String(i).padStart(3, '0')}`;
    assets.push({
      id: `ast-${String(i).padStart(3, '0')}`,
      organization_id: DEMO_ORG_ID,
      asset_code: code,
      qr_token: qrToken,
      name: `${spec.label} #${i}`,
      asset_type: spec.type,
      location_id: loc.id,
      department_id: dept.id,
      manufacturer: spec.brand,
      model: `MK-${2023 + (i % 3)}`,
      serial_number: `SN-${140300 + i * 17}`,
      inspection_frequency: spec.freq,
      last_inspection_date: isoDaysOffset(referenceNow, lastOffset),
      next_inspection_date: isoDaysOffset(referenceNow, nextOffset),
      status,
      maintenance_history: [
        {
          date: isoDaysOffset(referenceNow, lastOffset),
          summary:
            status === 'defective'
              ? 'ثبت نقص فنی در بازرسی دوره‌ای — نیازمند تعمیر یا تعویض قطعه'
              : 'سرویس و بازرسی دوره‌ای انجام شد و وضعیت ثبت گردید',
          technician: 'سهیل اکبری (دمو)',
        },
      ],
      created_at: isoDaysOffset(referenceNow, -120),
      updated_at: nowIso,
    });
  }

  // Ensure specific realistic demo assets match finding examples
  assets[1].status = 'defective';
  assets[1].name = 'هوزریل آتش‌نشانی راهروی غربی طبقه ۲ (معیوب - دمو)';
  assets[1].location_id = locations.find((l) => l.code === 'LOC-F02')?.id || locations[0].id;
  assets[4].status = 'defective';
  assets[4].name = 'جعبه کمک‌های اولیه آشپزخانه مرکزی (خالی از اقلام - دمو)';
  assets[4].location_id = locations.find((l) => l.code === 'LOC-KIT')?.id || locations[0].id;
  assets[5].status = 'defective';
  assets[5].name = 'چراغ اضطراری راه‌پله فرار شرقی (خراب - دمو)';
  assets[5].location_id = locations.find((l) => l.code === 'LOC-STR')?.id || locations[0].id;

  // 60 Asset Inspections
  const assetInspections: AssetInspection[] = [];
  for (let i = 1; i <= 60; i++) {
    const ast = assets[i - 1];
    assetInspections.push({
      id: `ast-insp-${String(i).padStart(3, '0')}`,
      organization_id: DEMO_ORG_ID,
      asset_id: ast.id,
      inspector_id: i % 2 === 0 ? 'usr-03' : 'usr-04',
      inspected_at: ast.last_inspection_date,
      condition_result: ast.status === 'defective' ? 'defective' : ast.status === 'overdue' ? 'needs_maintenance' : 'operational',
      notes:
        ast.status === 'defective'
          ? 'دارای نقص عملکردی؛ گزارش جهت اقدام اصلاحی ثبت شد (داده دمو).'
          : 'تجهیز سالم و آماده بهره‌برداری است.',
      next_due_date: ast.next_inspection_date,
      created_at: ast.last_inspection_date,
    });
  }

  // 40 Realistic Fictional Findings (created first or linked smoothly with inspections)
  const coreFindingExamples: Array<{
    title: string;
    desc: string;
    cat: FindingCategory;
    risk: RiskLevel;
    locCode: string;
    deptId: string;
    status: FindingStatus;
    dueOffset: number;
  }> = [
    {
      title: 'نبود حفاظ فن در موتورخانه مرکزی',
      desc: 'فن هواکش بوسترپمپ شماره ۲ در موتورخانه فاقد حفاظ توری استاندارد است و خطر گیرکردن لباس یا دست وجود دارد (داده دمو).',
      cat: 'equipment_defect',
      risk: 'critical',
      locCode: 'LOC-ENG',
      deptId: 'dept-eng',
      status: 'in_progress',
      dueOffset: -3,
    },
    {
      title: 'معیوب بودن هوزریل آتش‌نشانی طبقه ۲',
      desc: 'شیر فلکه هوزریل راهروی غربی طبقه ۲ دچار نشتی و گرفتگی نازل است (داده دمو).',
      cat: 'fire_safety',
      risk: 'high',
      locCode: 'LOC-F02',
      deptId: 'dept-eng',
      status: 'assigned',
      dueOffset: 2,
    },
    {
      title: 'خالی بودن جعبه کمک‌های اولیه آشپزخانه',
      desc: 'اقلام پانسمان سوختگی، گاز استریل و سرم شستشو در جعبه کمک‌های اولیه آشپزخانه مرکزی به اتمام رسیده است (داده دمو).',
      cat: 'general_hse',
      risk: 'medium',
      locCode: 'LOC-KIT',
      deptId: 'dept-kit',
      status: 'open',
      dueOffset: -1,
    },
    {
      title: 'آسیب‌دیدگی کاشی‌های کف آشپزخانه مرکزی',
      desc: 'سه ردیف کاشی مقابل خط پخت گرم شکسته و لغزنده شده و احتمال سقوط هم‌تراز کارکنان را افزایش داده است (داده دمو).',
      cat: 'unsafe_condition',
      risk: 'high',
      locCode: 'LOC-KIT',
      deptId: 'dept-eng',
      status: 'pending_verification',
      dueOffset: 4,
    },
    {
      title: 'خرابی روشنایی اضطراری راه‌پله فرار شرقی',
      desc: 'دو عدد چراغ اضطراری بین طبقات ۴ تا ۶ در تست قطع برق روشن نشدند (داده دمو).',
      cat: 'fire_safety',
      risk: 'high',
      locCode: 'LOC-STR',
      deptId: 'dept-eng',
      status: 'in_progress',
      dueOffset: -2,
    },
    {
      title: 'مسدود بودن مسیر خروجی اضطراری انبار B1',
      desc: 'پالت‌های مواد خشک در مقابل درب خروج اضطراری ضلع شمالی B1 چیده شده‌اند (داده دمو).',
      cat: 'fire_safety',
      risk: 'critical',
      locCode: 'LOC-B1',
      deptId: 'dept-fnb',
      status: 'reopened',
      dueOffset: -4,
    },
    {
      title: 'آسیب‌دیدگی کف‌پوش سردخانه نانوایی',
      desc: 'کف‌پوش اپوکسی سردخانه قنادی پوسته‌پوسته شده و تجمع یخ و رطوبت ایجاد کرده است (داده دمو).',
      cat: 'unsafe_condition',
      risk: 'medium',
      locCode: 'LOC-BAK',
      deptId: 'dept-bak',
      status: 'assigned',
      dueOffset: 5,
    },
    {
      title: 'نشت آب در راهروی خدمات لاندری',
      desc: 'اتصال شلنگ تخلیه ماشین لباسشویی شماره ۳ دارای نشتی بوده و کف راهرو خیس است (داده دمو).',
      cat: 'unsafe_condition',
      risk: 'medium',
      locCode: 'LOC-LND',
      deptId: 'dept-lnd',
      status: 'closed',
      dueOffset: -10,
    },
    {
      title: 'عدم استفاده از دستکش برش‌ناپذیر در بخش قصابی',
      desc: 'یکی از کارکنان شیفت صبح هنگام کار با اره گوشت از دستکش توری ایمنی استفاده نمی‌کرد (داده دمو).',
      cat: 'unsafe_act',
      risk: 'high',
      locCode: 'LOC-BUT',
      deptId: 'dept-kit',
      status: 'closed',
      dueOffset: -15,
    },
    {
      title: 'نقص عایق‌بندی تابلو برق اتاق UPS',
      desc: 'کفی لاستیکی عایق جلو تابلو اصلی UPS جابجا شده و قسمتی از پوشش سیم ورودی فرسوده است (داده دمو).',
      cat: 'equipment_defect',
      risk: 'critical',
      locCode: 'LOC-UPS',
      deptId: 'dept-eng',
      status: 'open',
      dueOffset: 1,
    },
  ];

  const extraTopics = [
    'نبود تابلو هشدار سطح لغزنده در محوطه استخر',
    'کاهش فشار کپسول آتش‌نشانی راهروی طبقه ۹',
    'عدم نصب برچسب شناسایی روی گالن مواد شوینده لاندری',
    'خرابی قفل محدودکننده پنجره اتاق ۲۰۲ طبقه ۱۲',
    'گرفتگی کف‌شوی بخش آماده‌سازی سالاد',
    'نقص سنسور مونوکسید کربن پارکینگ B2',
    'فرسودگی طناب حلقه نجات ساحل اختصاصی',
    'نبود نوار ضدلغزش پله‌های سرویس‌دهی نیم‌طبقه',
    'انسداد بخشی از مسیر ترولی خانه‌داری طبقه ۶',
    'روشنایی ناکافی در راهروی دسترسی اتاق ژنراتور',
  ];

  const findings: Finding[] = [];
  const findingStatuses: FindingStatus[] = [
    'open',
    'assigned',
    'in_progress',
    'pending_verification',
    'closed',
    'reopened',
  ];
  const findingCats: FindingCategory[] = [
    'unsafe_condition',
    'unsafe_act',
    'equipment_defect',
    'fire_safety',
    'environmental',
    'general_hse',
  ];
  const risks: RiskLevel[] = ['low', 'medium', 'high', 'critical'];

  for (let i = 0; i < 40; i++) {
    const createdOffset = -Math.floor(rng() * 75) - 1;
    const createdAt = isoDaysOffset(referenceNow, createdOffset, 9 + (i % 8), 15);
    if (i < coreFindingExamples.length) {
      const ex = coreFindingExamples[i];
      const loc = locations.find((l) => l.code === ex.locCode) || locations[0];
      const respUser = users.find((u) => u.department_id === ex.deptId) || users[4];
      findings.push({
        id: `fnd-${String(i + 1).padStart(3, '0')}`,
        organization_id: DEMO_ORG_ID,
        code: `FND-1405-${String(i + 1).padStart(3, '0')}`,
        category: ex.cat,
        title: ex.title,
        description: ex.desc,
        location_id: loc.id,
        department_id: ex.deptId,
        risk_level: ex.risk,
        inspection_id: null,
        responsible_id: respUser.id,
        due_date: isoDaysOffset(referenceNow, ex.dueOffset),
        status: ex.status,
        verified_by: ex.status === 'closed' ? 'usr-02' : null,
        verified_at: ex.status === 'closed' ? isoDaysOffset(referenceNow, ex.dueOffset + 1) : null,
        status_history: [
          {
            from: null,
            to: 'open',
            changed_by: 'سهیل اکبری (دمو)',
            changed_at: createdAt,
            note: 'ثبت یافته اولیه در بازرسی دمو',
          },
          ...(ex.status !== 'open'
            ? [
                {
                  from: 'open' as FindingStatus,
                  to: ex.status,
                  changed_by: ex.status === 'closed' ? 'مهندس مریم صادقی (دمو)' : 'مهندس رضا کریمی (دمو)',
                  changed_at: isoDaysOffset(referenceNow, Math.min(0, createdOffset + 2)),
                  note: 'به‌روزرسانی وضعیت در گردش کار آزمایشی',
                },
              ]
            : []),
        ],
        created_by: 'usr-03',
        created_at: createdAt,
        updated_at: createdAt,
      });
    } else {
      const loc = locations[(i * 5) % locations.length];
      const dept = departments[(i * 3) % departments.length];
      const st = findingStatuses[i % findingStatuses.length];
      const rk = risks[i % risks.length];
      const dueOff = st === 'closed' ? -8 : i % 3 === 0 ? -3 - (i % 7) : 4 + (i % 12);
      const respUser = users.find((u) => u.department_id === dept.id) || users[4];
      const topic = extraTopics[(i - coreFindingExamples.length) % extraTopics.length];
      findings.push({
        id: `fnd-${String(i + 1).padStart(3, '0')}`,
        organization_id: DEMO_ORG_ID,
        code: `FND-1405-${String(i + 1).padStart(3, '0')}`,
        category: findingCats[i % findingCats.length],
        title: `${topic} (${loc.floor_or_zone})`,
        description: `مورد مشاهده‌شده در ${loc.name} نیازمند پیگیری واحد ${dept.name} مطابق استاندارد HSE هتل آراز است (داده آزمایشی دمو).`,
        location_id: loc.id,
        department_id: dept.id,
        risk_level: rk,
        inspection_id: null,
        responsible_id: respUser.id,
        due_date: isoDaysOffset(referenceNow, dueOff),
        status: st,
        verified_by: st === 'closed' ? 'usr-02' : null,
        verified_at: st === 'closed' ? isoDaysOffset(referenceNow, -2) : null,
        status_history: [
          {
            from: null,
            to: 'open',
            changed_by: 'نگار رحیمی (دمو)',
            changed_at: createdAt,
            note: 'ثبت در بازرسی دوره‌ای',
          },
        ],
        created_by: 'usr-04',
        created_at: createdAt,
        updated_at: createdAt,
      });
    }
  }

  // 120 Inspections across previous 90 days + 600+ Inspection Responses (linked to Findings on non-conforming items)
  const inspections: Inspection[] = [];
  const inspectionResponses: InspectionResponse[] = [];
  let findingLinkCursor = 0;

  for (let i = 1; i <= 120; i++) {
    const tmpl = templates[(i - 1) % templates.length];
    const dept = departments.find((d) => d.id === tmpl.department_id) || departments[0];
    const loc = locations[(i * 2) % locations.length];
    const dayOffset = -Math.floor(((i - 1) / 120) * 89); // Distributed smoothly across past 90 days
    const scheduled = isoDaysOffset(referenceNow, dayOffset, 8 + (i % 10), 0);

    let status: InspectionStatus = 'completed';
    if (i > 96 && i <= 108) status = 'pending';
    else if (i > 108 && i <= 114) status = 'in_progress';
    else if (i > 114) status = 'overdue';

    const inspId = `insp-${String(i).padStart(3, '0')}`;
    const completedDate = status === 'completed' ? isoDaysOffset(referenceNow, dayOffset, 11 + (i % 6), 30) : null;

    inspections.push({
      id: inspId,
      organization_id: DEMO_ORG_ID,
      code: `INS-1405-${String(i).padStart(3, '0')}`,
      template_id: tmpl.id,
      title: tmpl.title,
      schedule_type: tmpl.schedule_type,
      department_id: dept.id,
      location_id: loc.id,
      inspector_id: i % 2 === 0 ? 'usr-03' : 'usr-04',
      scheduled_date: scheduled,
      completed_date: completedDate,
      status,
      notes:
        status === 'completed'
          ? 'بازرسی طبق برنامه زمان‌بندی انجام شد و موارد عدم انطباق به واحد مسئول ارجاع گردید (داده دمو).'
          : 'در انتظار تکمیل بازرسی میدانی.',
      created_at: scheduled,
      updated_at: completedDate || scheduled,
    });

    // Generate 5 responses per inspection = 600 responses total!
    tmpl.items.forEach((item, qIdx) => {
      let result: ChecklistResult = 'conforming';
      let linkedFindingId: string | null = null;
      if (status === 'pending' || status === 'overdue' || status === 'in_progress') {
        result = status === 'in_progress' && qIdx === 0 ? 'conforming' : 'not_inspected';
      } else {
        const rVal = rng();
        if (rVal < 0.08 && findingLinkCursor < findings.length) {
          result = 'non_conforming';
          linkedFindingId = findings[findingLinkCursor].id;
          findings[findingLinkCursor].inspection_id = inspId;
          findingLinkCursor++;
        } else if (rVal < 0.14) {
          result = 'not_applicable';
        } else if (rVal < 0.17) {
          result = 'not_inspected';
        } else {
          result = 'conforming';
        }
      }

      inspectionResponses.push({
        id: `resp-${inspId}-${qIdx + 1}`,
        organization_id: DEMO_ORG_ID,
        inspection_id: inspId,
        item_id: item.id,
        question: item.question,
        result,
        comment:
          result === 'non_conforming'
            ? 'عدم انطباق مشاهده شد و یافته مرتبط ثبت گردید.'
            : result === 'not_inspected'
            ? 'در این نوبت بررسی نشد (به‌عنوان انطباق محاسبه نمی‌شود).'
            : '',
        linked_finding_id: linkedFindingId,
        created_at: scheduled,
        updated_at: completedDate || scheduled,
      });
    });
  }

  // 12 Incidents & Near Misses
  const incidentSpecs: Array<{
    type: IncidentType;
    title: string;
    desc: string;
    imm: string;
    inv: string;
    root: string;
    deptId: string;
    locCode: string;
    status: Incident['status'];
    daysAgo: number;
  }> = [
    {
      type: 'near_miss',
      title: 'شبه حادثه سقوط آچار از داربست لابی',
      desc: 'در حین سرویس روشنایی سقف لابی، یک آچار از دست تکنسین رها شد و با فاصله ایمن روی زمین افتاد (داده دمو).',
      imm: 'محصورسازی محدوده کار با نوار خطر و توقف موقت کار',
      inv: 'نبود طناب نگهدارنده ابزار (Tool Lanyard) هنگام کار در ارتفاع',
      root: 'عدم کنترل چک‌لیست پیش از شروع کار در ارتفاع',
      deptId: 'dept-eng',
      locCode: 'LOC-LOB',
      status: 'closed',
      daysAgo: 62,
    },
    {
      type: 'work_injury',
      title: 'بریدگی سطحی دست کارگر آشپزخانه (کمک‌های اولیه)',
      desc: 'هنگام جابجایی سینی استیل لبه‌تیز در بخش شستشو، بریدگی خفیف در کف دست راست رخ داد (داده دمو).',
      imm: 'شستشو، ضدعفونی و پانسمان فوری توسط تیم ایمنی و اعزام جهت بررسی سرپایی',
      inv: 'استفاده نکردن از دستکش کار مقاوم و وجود لبه تیز روی سینی قدیمی',
      root: 'فرسودگی تجهیزات پخت و عدم الزام پوشش دستکش در شستشو',
      deptId: 'dept-kit',
      locCode: 'LOC-KIT',
      status: 'action_required',
      daysAgo: 18,
    },
    {
      type: 'fire_event',
      title: 'دودگرفتگی و جرقه در تابلو فرعی لاندری',
      desc: 'به‌علت شل شدن ترمینال فاز اصلی دستگاه خشک‌کن، دود خفیف از تابلو فرعی مشاهده شد (داده دمو).',
      imm: 'قطع کلید اضطراری تابلو برق لاندری و حضور تیم حراست و HSE با کپسول CO2',
      inv: 'شل‌شدن پیچ ترمینال بر اثر لرزش مداوم خشک‌کن',
      root: 'نبود برنامه ترموگرافی و آچارکشی دوره‌ای تابلوهای برق',
      deptId: 'dept-lnd',
      locCode: 'LOC-LND',
      status: 'closed',
      daysAgo: 44,
    },
    {
      type: 'near_miss',
      title: 'لغزش بدون آسیب همکار خانه‌داری در راهروی طبقه ۷',
      desc: 'به‌دلیل جمع شدن آب حاصل از شستشوی تی، همکار خانه‌داری دچار لغزش شد اما آسیبی ندید (داده دمو).',
      imm: 'نصب تابلوی سطح لغزنده و خشک کردن فوری کف راهرو',
      inv: 'نصب نکردن علامت هشدار در زمان تی‌کشی',
      root: 'رعایت نشدن دستورالعمل تی‌کشی خشک-مرطوب',
      deptId: 'dept-hsk',
      locCode: 'LOC-F07',
      status: 'closed',
      daysAgo: 31,
    },
    {
      type: 'property_damage',
      title: 'برخورد ترولی حمل بار با در شیشه‌ای انبار B1',
      desc: 'در اثر حرکت سریع ترولی سنگین در شیب رمپ B1، لبه ترولی به چهارچوب در برخورد کرد (داده دمو).',
      imm: 'ایمن‌سازی شیشه و جمع‌آوری خرده‌شیشه‌ها با تجهیزات ایمنی',
      inv: 'خرابی ترمز چرخ ترولی حمل نوشیدنی',
      root: 'عدم بازرسی دوره‌ای چرخ‌ها و ترمز ترولی‌های انبار',
      deptId: 'dept-fnb',
      locCode: 'LOC-B1',
      status: 'investigating',
      daysAgo: 9,
    },
    {
      type: 'environmental',
      title: 'نشت جزئی شوینده کلردار در انبار استخر',
      desc: 'درپوش یکی از گالن‌های ۲۰ لیتری هیپوکلریت هنگام جابجایی ترک خورد (داده دمو).',
      imm: 'تهویه کامل انبار، استفاده از ماسک شیمیایی و خنثی‌سازی با سینی نشت‌گیر',
      inv: 'چیدمان دو ردیفه گالن‌ها بدون پالت مهار نشت',
      root: 'نبود سینی مهار نشت (Spill Containment) در انبار مواد شیمیایی استخر',
      deptId: 'dept-pool',
      locCode: 'LOC-MPL',
      status: 'action_required',
      daysAgo: 14,
    },
    {
      type: 'near_miss',
      title: 'احساس بوی گاز خفیف در خط فر نانوایی',
      desc: 'اپراتور شیفت صبح پیش از روشن کردن فر متوجه بوی گاز در اتصالات شلنگ شد (داده دمو).',
      imm: 'بستن شیر اصلی گاز نانوایی، باز کردن پنجره‌ها و تماس با تیم فنی',
      inv: 'فرسودگی واشر رگولاتور فر دوم',
      root: 'تأخیر در تعویض دوره‌ای واشرها و شلنگ‌های گاز',
      deptId: 'dept-bak',
      locCode: 'LOC-BAK',
      status: 'closed',
      daysAgo: 51,
    },
    {
      type: 'work_injury',
      title: 'کشیدگی عضله کمر هنگام جابجایی کپسول CO2',
      desc: 'تکنسین فنی هنگام بلند کردن انفرادی کپسول سنگین در موتورخانه دچار درد خفیف کمر شد (داده دمو).',
      imm: 'توقف فعالیت، استراحت و ارجاع به پزشک معتمد',
      inv: 'عدم استفاده از چرخ‌دستی حمل کپسول',
      root: 'کمبود آموزش عملی جابجایی ایمن بار (Manual Handling)',
      deptId: 'dept-eng',
      locCode: 'LOC-ENG',
      status: 'investigating',
      daysAgo: 6,
    },
    {
      type: 'near_miss',
      title: 'باز ماندن قفل در پشت‌بام نزدیک هلی‌پد در باد شدید',
      desc: 'هنگام وزش باد شدید ساحلی نوشهر، در دسترسی بام به‌طور ناگهانی بسته شد (داده دمو).',
      imm: 'نصب گوه قفل‌کن موقت و گزارش به حراست و فنی',
      inv: 'خرابی جک آرام‌بند درب سنگین بام',
      root: 'فرسودگی آرام‌بند در برابر رطوبت ساحلی',
      deptId: 'dept-sec',
      locCode: 'LOC-HLP',
      status: 'closed',
      daysAgo: 73,
    },
    {
      type: 'property_damage',
      title: 'برخورد خودروی خدماتی با ستون پارکینگ B2',
      desc: 'راننده خودروی تدارکات به‌دلیل روشنایی کم گوشه پارکینگ با ضربه‌گیر ستون تماس پیدا کرد (داده دمو).',
      imm: 'بررسی ایمنی سازه ستون و تعویض چراغ سوخته محدوده',
      inv: 'سوختگی دو لامپ پروژکتور در مسیر پارکینگ B2',
      root: 'عدم گزارش به‌موقع خرابی روشنایی پارکینگ',
      deptId: 'dept-sec',
      locCode: 'LOC-PRK',
      status: 'closed',
      daysAgo: 25,
    },
    {
      type: 'near_miss',
      title: 'پاشش قطرات آب داغ دیگ بخار آشپزخانه',
      desc: 'هنگام باز کردن سوپاپ تخلیه دیگ خورش‌پز بخار خارج شد ولی به کارگر برخورد نکرد (داده دمو).',
      imm: 'خنک‌سازی دستگاه و بررسی شیر اطمینان',
      inv: 'باز شدن شیر قبل از کاهش فشار گیج دیگ',
      root: 'نبود دستورالعمل تصویری گام‌به‌گام کنار دستگاه',
      deptId: 'dept-kit',
      locCode: 'LOC-KIT',
      status: 'reported',
      daysAgo: 2,
    },
    {
      type: 'environmental',
      title: 'سرریز موقت تله چربی‌گیر حیاط پشتی آشپزخانه',
      desc: 'در زمان شستشوی حجم بالا، تله چربی‌گیر با سرریز جزئی مواجه شد (داده دمو).',
      imm: 'تخلیه اضطراری توسط تانکر و شستشوی محیط',
      inv: 'تأخیر ۴ روزه در برنامه تخلیه دوره‌ای تله چربی',
      root: 'نبود یادآور دوره‌ای در تقویم سرویس تاسیسات',
      deptId: 'dept-eng',
      locCode: 'LOC-OTH',
      status: 'closed',
      daysAgo: 38,
    },
  ];

  const incidents: Incident[] = incidentSpecs.map((inc, idx) => {
    const loc = locations.find((l) => l.code === inc.locCode) || locations[0];
    const occurredAt = isoDaysOffset(referenceNow, -inc.daysAgo, 11, 20);
    return {
      id: `inc-${String(idx + 1).padStart(3, '0')}`,
      organization_id: DEMO_ORG_ID,
      code: `INC-1405-${String(idx + 1).padStart(3, '0')}`,
      incident_type: inc.type,
      occurred_at: occurredAt,
      location_id: loc.id,
      department_id: inc.deptId,
      title: inc.title,
      description: inc.desc,
      immediate_action: inc.imm,
      investigation_findings: inc.inv,
      root_cause: inc.root,
      sensitive_notes_restricted:
        inc.type === 'work_injury'
          ? 'پرونده پزشکی فرضی (داده دمو) — دسترسی محدود به مدیر و کارشناس HSE'
          : 'مورد خسارت جانی نداشته است (داده دمو).',
      is_confidential: inc.type === 'work_injury',
      status: inc.status,
      reported_by: 'usr-03',
      created_at: occurredAt,
      updated_at: occurredAt,
    };
  });

  // 35 Corrective & Preventive Actions linked to Findings & Incidents
  const correctiveActions: CorrectiveAction[] = [];
  for (let i = 0; i < 35; i++) {
    const linkedFinding = i < 30 ? findings[i] : null;
    const linkedIncident = i >= 30 ? incidents[(i - 30) % incidents.length] : null;
    const deptId = linkedFinding?.department_id || linkedIncident?.department_id || 'dept-eng';
    const assignedUser = users.find((u) => u.department_id === deptId) || users[4];
    const dueOffset = linkedFinding
      ? i % 5 === 0
        ? -3
        : 5 + (i % 10)
      : 6;
    let status: CorrectiveAction['status'] = 'in_progress';
    let verif: CorrectiveAction['verification_status'] = 'pending';
    if (linkedFinding?.status === 'closed' || i % 4 === 0) {
      status = 'closed';
      verif = 'verified';
    } else if (dueOffset < 0) {
      status = 'overdue';
    } else if (linkedFinding?.status === 'pending_verification') {
      status = 'pending_verification';
    } else if (i % 3 === 1) {
      status = 'open';
    }

    correctiveActions.push({
      id: `ca-${String(i + 1).padStart(3, '0')}`,
      organization_id: DEMO_ORG_ID,
      code: `CAPA-1405-${String(i + 1).padStart(3, '0')}`,
      finding_id: linkedFinding?.id || null,
      incident_id: linkedIncident?.id || null,
      department_id: deptId,
      assigned_to: assignedUser.id,
      action_type: i % 3 === 0 ? 'preventive' : 'corrective',
      description: linkedFinding
        ? `رفع کامل عدم انطباق: ${linkedFinding.title}`
        : `اقدام اصلاحی حادثه: ${linkedIncident?.title}`,
      preventive_measure: 'تدوین چک‌لیست بازبینی هفتگی و آموزش پرسنل ذی‌ربط برای پیشگیری از تکرار',
      due_date: isoDaysOffset(referenceNow, dueOffset),
      completed_at: status === 'closed' ? isoDaysOffset(referenceNow, -1) : null,
      evidence_note:
        status === 'closed' || status === 'pending_verification'
          ? 'تعمیر انجام و مستندات تصویری در پرونده دمو ثبت شد.'
          : '',
      verification_status: verif,
      status,
      created_at: isoDaysOffset(referenceNow, -20 + (i % 15)),
      updated_at: nowIso,
    });
  }

  // 20 Risk Assessments (5x5 Matrix, mathematically exact)
  const riskSpecs = [
    { act: 'کار در ارتفاع و شستشوی نمای شیشه‌ای', haz: 'سقوط از ارتفاع یا پارگی طناب کار', cons: 'جراحت شدید یا فوت', dept: 'dept-eng', loc: 'LOC-F20', l: 4, s: 5, rl: 2, rs: 4, ctrl: 'استفاده از هارنس تمام‌تنه و طناب لایف‌لاین دوبل', add: 'اخذ مجوز کار در ارتفاع و حضور ناظر ایمنی' },
    { act: 'تعمیرات تابلو برق فشار ضعیف و UPS', haz: 'برق‌گرفتگی و قوس الکتریکی', cons: 'سوختگی الکتریکی یا شوک', dept: 'dept-eng', loc: 'LOC-UPS', l: 3, s: 5, rl: 1, rs: 4, ctrl: 'قفل‌گذاری و برچسب‌گذاری (LOTO) و دستکش عایق', add: 'اندازه‌گیری عدم ولتاژ پیش از لمس باس‌بار' },
    { act: 'تردد و حمل‌ونقل در کف آشپزخانه مرکزی', haz: 'سطوح لغزنده ناشی از روغن و آب', cons: 'سقوط هم‌تراز و شکستگی استخوان', dept: 'dept-kit', loc: 'LOC-KIT', l: 4, s: 3, rl: 2, rs: 2, ctrl: 'کفش ایمنی ضدلغزش و نظافت مداوم', add: 'ترمیم کاشی‌های آسیب‌دیده و نصب کف‌پوش ضدلغزش' },
    { act: 'برش گوشت و استخوان با اره برقی صنعتی', haz: 'برخورد دست با تیغه متحرک اره', cons: 'قطع عضو یا بریدگی عمیق', dept: 'dept-kit', loc: 'LOC-BUT', l: 3, s: 5, rl: 1, rs: 4, ctrl: 'حفاظ تیغه اره و اهرم هل‌دهنده', add: 'الزام پوشیدن دستکش توری فولادی' },
    { act: 'کار با دیزل ژنراتور و موتورخانه', haz: 'تراز صدای بالا و قطعات دوار بدون حفاظ', cons: 'کاهش شنوایی یا آسیب مکانیکی', dept: 'dept-eng', loc: 'LOC-ENG', l: 4, s: 4, rl: 2, rs: 3, ctrl: 'گوشی ایمنی و حفاظ‌های تسمه/فن', add: 'سرویس ماهانه صداگیر و تکمیل حفاظ‌ها' },
    { act: 'جوشکاری و برشکاری تعمیراتی در تاسیسات', haz: 'حریق و انفجار ناشی از جرقه جوشکاری', cons: 'آتش‌سوزی گسترده در هتل', dept: 'dept-eng', loc: 'LOC-B2', l: 3, s: 5, rl: 1, rs: 4, ctrl: 'کپسول آتش‌نشانی در محل و پتو نسوز', add: 'صدور اجباری مجوز کار گرم (Hot Work) و پایش ۶۰ دقیقه‌ای پس از کار' },
    { act: 'پخت در نانوایی و سیستم گازرسانی فرها', haz: 'نشت گاز شهری و تجمع گاز در فضای بسته', cons: 'آتش‌سوزی و انفجار', dept: 'dept-bak', loc: 'LOC-BAK', l: 3, s: 5, rl: 1, rs: 5, ctrl: 'دتکتور نشت گاز و شیر برقی قطع اضطراری', add: 'کالیبراسیون شش‌ماهه دتکتور و بازرسی هفتگی شلنگ‌ها' },
    { act: 'نگهداری و کلرزنی استخر آقایان و بانوان', haz: 'غرق‌شدگی و تماس با بخار کلر', cons: 'خفگی یا مسمومیت تنفسی', dept: 'dept-pool', loc: 'LOC-MPL', l: 3, s: 5, rl: 1, rs: 4, ctrl: 'ناجی غریق تمام‌وقت و تهویه استخر', add: 'جداکردن انبار اسید و کلر و سینی نشت‌گیر' },
    { act: 'جابجایی بار سنگین و کپسول‌ها در انبار', haz: 'وضعیت بدنی نامناسب هنگام بلند کردن بار', cons: 'فتق دیسک و آسیب اسکلتی-عضلانی', dept: 'dept-fnb', loc: 'LOC-B1', l: 4, s: 3, rl: 2, rs: 2, ctrl: 'چرخ‌دستی استاندارد و کمک دونفره', add: 'برگزاری کارگاه عملی ارگونومی حمل بار' },
    { act: 'کار با سفیدکننده‌ها و اسیدشوینده در لاندری', haz: 'پاشش مواد شیمیایی خورنده به چشم و پوست', cons: 'سوختگی شیمیایی و آسیب قرنیه', dept: 'dept-lnd', loc: 'LOC-LND', l: 3, s: 4, rl: 1, rs: 3, ctrl: 'دستکش مقاوم و عینک ایمنی شیمیایی', add: 'نصب چشم‌شوی اضطراری متصل به آب شهری' },
  ];

  const riskAssessments: RiskAssessment[] = [];
  for (let i = 0; i < 20; i++) {
    const sp = riskSpecs[i % riskSpecs.length];
    const loc = locations.find((l) => l.code === sp.loc) || locations[0];
    const l = i < 10 ? sp.l : Math.max(1, ((sp.l + i) % 5) + 1);
    const s = i < 10 ? sp.s : Math.max(1, ((sp.s + i) % 5) + 1);
    const rl = Math.min(l, Math.max(1, sp.rl));
    const rs = Math.min(s, Math.max(1, sp.rs));
    riskAssessments.push({
      id: `rsk-${String(i + 1).padStart(3, '0')}`,
      organization_id: DEMO_ORG_ID,
      code: `RSK-1405-${String(i + 1).padStart(3, '0')}`,
      activity: i < 10 ? sp.act : `${sp.act} — سناریوی تکمیلی ${i + 1}`,
      hazard: sp.haz,
      consequences: sp.cons,
      department_id: sp.dept,
      location_id: loc.id,
      existing_controls: sp.ctrl,
      likelihood: l,
      severity: s,
      initial_score: l * s,
      additional_controls: sp.add,
      responsible_id: 'usr-05',
      residual_likelihood: rl,
      residual_severity: rs,
      residual_score: rl * rs,
      review_date: isoDaysOffset(referenceNow, 45 + i * 5),
      status: i % 6 === 0 ? 'under_review' : 'active',
      created_at: isoDaysOffset(referenceNow, -60 + i),
      updated_at: nowIso,
    });
  }

  // 15 Permits to Work (logically consistent statuses & valid dates!)
  const permitTypes: PermitType[] = ['hot_work', 'electrical', 'work_at_height', 'maintenance', 'confined_space'];
  const permitPlan: Array<{ status: PermitStatus; startOff: number; endOff: number; desc: string }> = [
    { status: 'active', startOff: 0, endOff: 1, desc: 'جوشکاری پایه لوله بخار در موتورخانه مرکزی' },
    { status: 'active', startOff: 0, endOff: 1, desc: 'بازرسی و تعمیر روشنایی سقف لابی اصلی (کار در ارتفاع)' },
    { status: 'approved', startOff: 1, endOff: 2, desc: 'تعویض کلید اتوماتیک تابلو توزیع اتاق UPS' },
    { status: 'under_review', startOff: 1, endOff: 2, desc: 'شستشو و لایروبی مخزن ذخیره آب زیرزمین B2 (فضای بسته)' },
    { status: 'submitted', startOff: 2, endOff: 3, desc: 'تعمیر موتور هود مرکزی آشپزخانه' },
    { status: 'draft', startOff: 3, endOff: 4, desc: 'سرویس چراغ‌های ناوبری حاشیه هلی‌پد' },
    { status: 'completed', startOff: -12, endOff: -11, desc: 'تعویض والو خط آتش‌نشانی پارکینگ B2' },
    { status: 'completed', startOff: -18, endOff: -17, desc: 'کابل‌کشی مجدد پمپ تصفیه استخر آقایان' },
    { status: 'completed', startOff: -25, endOff: -24, desc: 'رفع نشتی لوله آب گرم لاندری' },
    { status: 'expired', startOff: -7, endOff: -6, desc: 'نصب حفاظ جدید فن شماره ۱ موتورخانه (منقضی شده پیش از اجرا)' },
    { status: 'expired', startOff: -15, endOff: -14, desc: 'رنگ‌آمیزی خط‌کشی ایمنی رمپ پارکینگ (منقضی)' },
    { status: 'rejected', startOff: -5, endOff: -4, desc: 'برشکاری نزدیک انبار مواد شوینده (رد شده به‌علت نبود تهویه و اطفا)' },
    { status: 'suspended', startOff: -1, endOff: 1, desc: 'کار در ارتفاع نمای شرقی طبقه ۱۴ (تعلیق به‌علت باد شدید)' },
    { status: 'approved', startOff: 1, endOff: 2, desc: 'تعویض فیوزهای قدرت اتاق دیزل ژنراتور' },
    { status: 'completed', startOff: -30, endOff: -29, desc: 'بازبینی آسانسور باری آشپزخانه' },
  ];

  const permits: PermitToWork[] = permitPlan.map((p, idx) => {
    const pType = permitTypes[idx % permitTypes.length];
    const loc = locations[(idx * 4) % locations.length];
    const isApprovedOrAfter = ['approved', 'active', 'completed', 'suspended'].includes(p.status);
    return {
      id: `ptw-${String(idx + 1).padStart(3, '0')}`,
      organization_id: DEMO_ORG_ID,
      code: `PTW-1405-${String(idx + 1).padStart(3, '0')}`,
      permit_type: pType,
      work_description: `${p.desc} (داده دمو)`,
      location_id: loc.id,
      department_id: 'dept-eng',
      supervisor_id: 'usr-05',
      start_time: isoDaysOffset(referenceNow, p.startOff, 8, 0),
      end_time: isoDaysOffset(referenceNow, p.endOff, 17, 0),
      hazards: ['برق‌گرفتگی / اتصال کوتاه', 'آتش‌سوزی احتمالی', 'سقوط ابزار یا افراد'],
      precautions: ['استقرار کپسول اطفای حریق', 'انجام LOTO و قطع انرژی', 'حصارکشی محدوده کاری'],
      ppe_required: ['کلاه ایمنی', 'عینک ایمنی', 'دستکش عایق/کار', 'کفش ایمنی'],
      approved_by: isApprovedOrAfter ? 'usr-02' : null,
      approved_at: isApprovedOrAfter ? isoDaysOffset(referenceNow, p.startOff - 1, 16, 0) : null,
      closed_at: p.status === 'completed' ? isoDaysOffset(referenceNow, p.endOff, 17, 30) : null,
      closure_notes: p.status === 'completed' ? 'محل کار پاکسازی و تحویل ایمن شد.' : '',
      status: p.status,
      created_by: 'usr-05',
      created_at: isoDaysOffset(referenceNow, p.startOff - 2),
      updated_at: nowIso,
    };
  });

  // 30 Notifications
  const notifications: AppNotification[] = [];
  for (let i = 1; i <= 30; i++) {
    const cats: AppNotification['category'][] = ['finding', 'action', 'permit', 'asset', 'incident', 'system'];
    const cat = cats[i % cats.length];
    notifications.push({
      id: `ntf-${String(i).padStart(3, '0')}`,
      organization_id: DEMO_ORG_ID,
      user_id: i % 2 === 0 ? 'usr-02' : null,
      title:
        cat === 'finding'
          ? `یافته پرریسک ثبت شد (#${i})`
          : cat === 'action'
          ? `اقدام اصلاحی نزدیک سررسید (#${i})`
          : cat === 'permit'
          ? `مجوز کار در انتظار تایید یا بازبینی (#${i})`
          : cat === 'asset'
          ? `تجهیز ایمنی نیازمند بازرسی (#${i})`
          : `رویداد ایمنی ثبت‌شده در سامانه (#${i})`,
      message: `اعلان آزمایشی دمو مربوط به واحدهای عملیاتی هتل آراز نوشهر — شماره پیگیری ${i}`,
      category: cat,
      is_read: i > 12,
      created_at: isoDaysOffset(referenceNow, -Math.floor(i / 2), 10 + (i % 6), 0),
    });
  }

  // 100 Append-Only Audit Events
  const auditActions = [
    'ثبت بازرسی جدید',
    'تکمیل چک‌لیست بازرسی',
    'ثبت یافته ایمنی (Finding)',
    'تغییر وضعیت اقدام اصلاحی',
    'بستن و تایید نهایی یافته توسط مدیر HSE',
    'تایید مجوز کار (Permit to Work)',
    'به‌روزرسانی وضعیت تجهیز و اسکن QR',
    'تغییر امتیاز ماتریس ریسک ۵×۵',
    'ثبت گزارش حادثه / شبه حادثه',
    'خروجی گرفتن از گزارش مدیریتی',
  ];
  const auditEvents: AuditEvent[] = [];
  for (let i = 1; i <= 100; i++) {
    const actor = users[i % users.length];
    auditEvents.push({
      id: `aud-${String(i).padStart(3, '0')}`,
      organization_id: DEMO_ORG_ID,
      actor_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      action: auditActions[i % auditActions.length],
      entity_type: i % 4 === 0 ? 'finding' : i % 4 === 1 ? 'inspection' : i % 4 === 2 ? 'permit' : 'asset',
      entity_id: `rec-${i}`,
      details: `رویداد ممیزی تغییرناپذیر آزمایشی شماره ${i} — محیط دمو هتل آراز`,
      created_at: isoDaysOffset(referenceNow, -Math.floor((i - 1) / 2), 9 + (i % 9), (i * 7) % 60),
    });
  }

  return {
    organization,
    departments,
    users,
    locations,
    templates,
    inspections,
    inspectionResponses,
    findings,
    correctiveActions,
    assets,
    assetInspections,
    riskAssessments,
    permits,
    incidents,
    notifications,
    auditEvents,
    riskConfig: { lowMax: 4, mediumMax: 9, highMax: 16 },
  };
}
