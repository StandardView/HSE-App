import React, { useEffect, useMemo, useState } from 'react';
import { Download, Plus, RotateCcw, ShieldCheck, Sliders } from 'lucide-react';
import { useHse } from '../context/HseContext';
import {
  canManageAssetsAndRisks,
  canManageLocationsAndDepts,
  classifyRiskScore,
} from '../services/permissions';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';
import { exportToCsv } from '../utils/exportUtils';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { getRiskLevelBadgeMeta, StatusBadge } from '../components/ui/StatusBadge';
import {
  UI_BTN_NAVY,
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
  UI_CARD,
  UI_FILTER_INPUT_CLASS,
  UI_INPUT_CLASS,
  UI_LABEL_CLASS,
  UI_TABLE_CONTAINER,
  UI_TABLE_ROW,
  UI_TABLE_TH,
  UI_TABLE_THEAD,
} from '../components/ui/styles';

const PAGE_SIZE = 15;

export const RiskModule: React.FC = () => {
  const { snapshot, currentUser, upsertRiskAssessment, updateRiskBands, showToast } = useHse();

  const [showNew, setShowNew] = useState(false);
  const [showBandCfg, setShowBandCfg] = useState(false);
  const [matrixFilter, setMatrixFilter] = useState<{ l: number; s: number } | null>(null);
  const [page, setPage] = useState(1);

  // Risk form
  const [activity, setActivity] = useState('');
  const [hazard, setHazard] = useState('');
  const [consequences, setConsequences] = useState('');
  const [deptId, setDeptId] = useState(snapshot.departments[0]?.id || '');
  const [locId, setLocId] = useState(snapshot.locations[0]?.id || '');
  const [existingControls, setExistingControls] = useState('');
  const [likelihood, setLikelihood] = useState(3);
  const [severity, setSeverity] = useState(4);
  const [additionalControls, setAdditionalControls] = useState('');
  const [resLikelihood, setResLikelihood] = useState(1);
  const [resSeverity, setResSeverity] = useState(3);

  // Band config
  const [lowMax, setLowMax] = useState(snapshot.riskConfig.lowMax);
  const [medMax, setMedMax] = useState(snapshot.riskConfig.mediumMax);
  const [highMax, setHighMax] = useState(snapshot.riskConfig.highMax);

  const canEdit = currentUser ? canManageAssetsAndRisks(currentUser.role) : false;
  const canCfg = currentUser ? canManageLocationsAndDepts(currentUser.role) : false;

  const filteredRisks = useMemo(() => {
    if (!matrixFilter) return snapshot.riskAssessments;
    return snapshot.riskAssessments.filter(
      (r) => r.likelihood === matrixFilter.l && r.severity === matrixFilter.s
    );
  }, [snapshot.riskAssessments, matrixFilter]);

  useEffect(() => {
    setPage(1);
  }, [matrixFilter]);

  const paginatedRisks = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRisks.slice(start, start + PAGE_SIZE);
  }, [filteredRisks, page]);

  const handleSaveRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    const review = new Date();
    review.setDate(review.getDate() + 90);
    try {
      await upsertRiskAssessment({
        activity,
        hazard,
        consequences,
        departmentId: deptId,
        locationId: locId,
        existingControls,
        likelihood,
        severity,
        additionalControls,
        responsibleId: currentUser?.id || snapshot.users[0]?.id || '',
        residualLikelihood: resLikelihood,
        residualSeverity: resSeverity,
        reviewDate: review.toISOString(),
      });
      setActivity('');
      setHazard('');
      setConsequences('');
      setExistingControls('');
      setAdditionalControls('');
      setShowNew(false);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleSaveBands = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(lowMax < medMax && medMax < highMax && highMax < 25)) {
      showToast('error', 'حدهای ریسک باید صعودی و کمتر از ۲۵ باشند.');
      return;
    }
    try {
      await updateRiskBands({ lowMax, mediumMax: medMax, highMax });
      setShowBandCfg(false);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleExport = () => {
    exportToCsv(
      'hotel-araz-risk-assessments.csv',
      ['کد', 'فعالیت', 'خطر', 'پیامد', 'احتمال اولیه', 'شدت اولیه', 'ریسک اولیه', 'ریسک باقیمانده', 'تاریخ بازنگری'],
      snapshot.riskAssessments.map((r) => [
        r.code,
        r.activity,
        r.hazard,
        r.consequences,
        r.likelihood,
        r.severity,
        r.initial_score,
        r.residual_score,
        formatJalaliDate(r.review_date),
      ]),
      snapshot.organization.is_demo
    );
  };

  const initialPreviewBand = classifyRiskScore(likelihood * severity, snapshot.riskConfig);
  const residualPreviewBand = classifyRiskScore(resLikelihood * resSeverity, snapshot.riskConfig);

  return (
    <div className="space-y-5">
      <PageHeader
        title="ارزیابی ریسک و ماتریس ۵×۵ (Risk Assessment)"
        description="شناسایی خطرات فرآیندهای هتل، محاسبه ریسک اولیه (Likelihood × Severity) و پایش ریسک باقیمانده"
        actions={
          <>
            <button type="button" onClick={handleExport} className={UI_BTN_SECONDARY}>
              <Download className="w-4 h-4" />
              <span>خروجی CSV</span>
            </button>
            {canCfg && (
              <button
                type="button"
                onClick={() => setShowBandCfg(!showBandCfg)}
                className={UI_BTN_SECONDARY}
              >
                <Sliders className="w-4 h-4" />
                <span>تنظیم بازه‌های ریسک</span>
              </button>
            )}
            {canEdit && (
              <button type="button" onClick={() => setShowNew(true)} className={UI_BTN_PRIMARY}>
                <Plus className="w-4 h-4" />
                <span>ثبت ارزیابی ریسک جدید</span>
              </button>
            )}
          </>
        }
      />

      {showBandCfg && (
        <form
          onSubmit={handleSaveBands}
          className={`${UI_CARD} p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end`}
        >
          <div>
            <label className={UI_LABEL_CLASS}>سقف ریسک کم (Low)</label>
            <input
              type="number"
              min={1}
              max={10}
              value={lowMax}
              onChange={(e) => setLowMax(Number(e.target.value))}
              className={`${UI_FILTER_INPUT_CLASS} font-mono`}
            />
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>سقف ریسک متوسط (Medium)</label>
            <input
              type="number"
              min={2}
              max={15}
              value={medMax}
              onChange={(e) => setMedMax(Number(e.target.value))}
              className={`${UI_FILTER_INPUT_CLASS} font-mono`}
            />
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>سقف ریسک بالا (High)</label>
            <input
              type="number"
              min={3}
              max={24}
              value={highMax}
              onChange={(e) => setHighMax(Number(e.target.value))}
              className={`${UI_FILTER_INPUT_CLASS} font-mono`}
            />
          </div>
          <button type="submit" className={UI_BTN_NAVY}>
            ذخیره بازه‌ها
          </button>
        </form>
      )}

      {/* Interactive 5x5 Risk Matrix */}
      <section className={`${UI_CARD} p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
              ماتریس تعاملی ریسک ۵×۵ (احتمال × شدت اولیه)
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              برای فیلتر کردن جدول ثبت ریسک، روی هر خانه ماتریس کلیک کنید
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#15803D] font-medium">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> کم
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#B45309] font-medium">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" /> متوسط
            </span>
            <span className="inline-flex items-center gap-1.5 text-orange-700 font-medium">
              <span className="w-2.5 h-2.5 rounded-xs bg-orange-500" /> بالا
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#B91C1C] font-medium">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-600" /> بحرانی
            </span>
            {matrixFilter && (
              <button
                type="button"
                onClick={() => setMatrixFilter(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>نمایش همه ({toPersianDigits(snapshot.riskAssessments.length)})</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-[10px] sm:text-xs text-center border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] dark:bg-slate-800/70">
                <th className="p-2.5 text-[#475569] dark:text-slate-300 font-semibold border border-[#E2E8F0] dark:border-slate-700">
                  احتمال \ شدت
                </th>
                {[1, 2, 3, 4, 5].map((s) => (
                  <th
                    key={s}
                    className="p-1 sm:p-2.5 font-mono text-[9px] sm:text-xs font-semibold text-[#172033] dark:text-slate-200 border border-[#E2E8F0] dark:border-slate-700"
                  >
                    شدت {toPersianDigits(s)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[5, 4, 3, 2, 1].map((l) => (
                <tr key={l}>
                  <td className="p-1 sm:p-2.5 font-mono text-[9px] sm:text-xs font-semibold text-[#172033] dark:text-slate-200 bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#E2E8F0] dark:border-slate-700">
                    احتمال {toPersianDigits(l)}
                  </td>
                  {[1, 2, 3, 4, 5].map((s) => {
                    const score = l * s;
                    const band = classifyRiskScore(score, snapshot.riskConfig);
                    const count = snapshot.riskAssessments.filter(
                      (r) => r.likelihood === l && r.severity === s
                    ).length;
                    const bg =
                      band.level === 'critical'
                        ? 'bg-red-100/90 hover:bg-red-200/80 dark:bg-red-950/60'
                        : band.level === 'high'
                        ? 'bg-orange-100/90 hover:bg-orange-200/80 dark:bg-orange-950/50'
                        : band.level === 'medium'
                        ? 'bg-amber-100/80 hover:bg-amber-200/70 dark:bg-amber-950/40'
                        : 'bg-emerald-100/80 hover:bg-emerald-200/70 dark:bg-emerald-950/40';
                    const isSelected = matrixFilter?.l === l && matrixFilter?.s === s;
                    return (
                      <td key={s} className={`border border-[#E2E8F0] dark:border-slate-700 p-1 ${bg} transition-colors`}>
                        <button
                          type="button"
                          onClick={() => setMatrixFilter(isSelected ? null : { l, s })}
                          className={`w-full min-h-[44px] sm:min-h-[56px] py-1 sm:py-2 px-0.5 rounded-md transition-all cursor-pointer ${
                            isSelected ? 'ring-2 ring-[#14243A] dark:ring-white bg-white/40 dark:bg-black/20' : ''
                          }`}
                        >
                          <div className="font-mono font-bold text-xs sm:text-sm text-[#172033] dark:text-slate-100">
                            {toPersianDigits(score)}
                          </div>
                          <div className="hidden sm:block text-[11px] font-medium text-[#475569] dark:text-slate-300 tabular-nums mt-0.5">
                            {count > 0 ? `${toPersianDigits(count)} مورد` : '—'}
                          </div>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Risk Register Table */}
      <section className={UI_TABLE_CONTAINER}>
        {filteredRisks.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="ارزیابی ریسکی در این خانه ماتریس ثبت نشده است"
            description="برای مشاهده همه ارزیابی‌ها فیلتر ماتریس را حذف کنید."
            action={
              matrixFilter ? (
                <button type="button" onClick={() => setMatrixFilter(null)} className={UI_BTN_SECONDARY}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>نمایش همه ارزیابی‌ها</span>
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[13px] text-right">
                <thead className={UI_TABLE_THEAD}>
                  <tr>
                    <th className={UI_TABLE_TH}>کد</th>
                    <th className={UI_TABLE_TH}>فعالیت و خطر</th>
                    <th className={UI_TABLE_TH}>واحد</th>
                    <th className={UI_TABLE_TH}>کنترل‌های موجود و تکمیلی</th>
                    <th className={UI_TABLE_TH}>ریسک اولیه (L×S)</th>
                    <th className={UI_TABLE_TH}>ریسک باقیمانده</th>
                    <th className={UI_TABLE_TH}>تاریخ بازنگری</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                  {paginatedRisks.map((r) => {
                    const initBand = classifyRiskScore(r.initial_score, snapshot.riskConfig);
                    const resBand = classifyRiskScore(r.residual_score, snapshot.riskConfig);
                    const initMeta = getRiskLevelBadgeMeta(initBand.level);
                    const resMeta = getRiskLevelBadgeMeta(resBand.level);
                    const dept = snapshot.departments.find((d) => d.id === r.department_id);
                    return (
                      <tr key={r.id} className={UI_TABLE_ROW}>
                        <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#14243A] dark:text-blue-300 whitespace-nowrap">
                          {r.code}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#172033] dark:text-slate-100">{r.activity}</div>
                          <div className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                            خطر: {r.hazard} · پیامد: {r.consequences}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {dept?.code}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#475569] dark:text-slate-300 space-y-1">
                          <div>موجود: {r.existing_controls}</div>
                          {r.additional_controls && (
                            <div className="text-[#2563EB] dark:text-blue-400">
                              تکمیلی: {r.additional_controls}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge
                            tone={initMeta.tone}
                            icon={initMeta.icon}
                            label={`${toPersianDigits(r.initial_score)} (${toPersianDigits(r.likelihood)}×${toPersianDigits(r.severity)})`}
                          />
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge
                            tone={resMeta.tone}
                            icon={resMeta.icon}
                            label={`${toPersianDigits(r.residual_score)} · ${resBand.label}`}
                          />
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {formatJalaliDate(r.review_date)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#EDF1F5] dark:divide-slate-800">
              {paginatedRisks.map((r) => {
                const initBand = classifyRiskScore(r.initial_score, snapshot.riskConfig);
                const resBand = classifyRiskScore(r.residual_score, snapshot.riskConfig);
                const initMeta = getRiskLevelBadgeMeta(initBand.level);
                const resMeta = getRiskLevelBadgeMeta(resBand.level);
                const dept = snapshot.departments.find((d) => d.id === r.department_id);
                return (
                  <div key={r.id} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#2563EB]">{r.code} · {dept?.code}</span>
                      <span className="font-mono text-[#64748B]">{formatJalaliDate(r.review_date)}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#172033] dark:text-slate-100">{r.activity}</div>
                    <div className="text-xs text-[#64748B]">خطر: {r.hazard} · پیامد: {r.consequences}</div>
                    <div className="flex flex-wrap gap-2">
                      <StatusBadge
                        tone={initMeta.tone}
                        icon={initMeta.icon}
                        label={`اولیه: ${toPersianDigits(r.initial_score)}`}
                      />
                      <StatusBadge
                        tone={resMeta.tone}
                        icon={resMeta.icon}
                        label={`باقیمانده: ${toPersianDigits(r.residual_score)}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              totalItems={filteredRisks.length}
              onPageChange={setPage}
            />
          </>
        )}
      </section>

      {/* New Risk Modal */}
      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        title="ثبت ارزیابی ریسک جدید (۵×۵)"
        subtitle="ارزیابی خطر، کنترل‌های موجود و ریسک باقیمانده"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveRisk} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={UI_LABEL_CLASS}>
                فعالیت / فرآیند <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>
                خطر شناسایی‌شده <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                value={hazard}
                onChange={(e) => setHazard(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>
                پیامد احتمالی <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                required
                value={consequences}
                onChange={(e) => setConsequences(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={UI_LABEL_CLASS}>واحد</label>
                <select
                  value={deptId}
                  onChange={(e) => setDeptId(e.target.value)}
                  className={UI_INPUT_CLASS}
                >
                  {snapshot.departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>موقعیت</label>
                <select
                  value={locId}
                  onChange={(e) => setLocId(e.target.value)}
                  className={UI_INPUT_CLASS}
                >
                  {snapshot.locations.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>
              کنترل‌های موجود <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              value={existingControls}
              onChange={(e) => setExistingControls(e.target.value)}
              className={UI_INPUT_CLASS}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800">
            <div>
              <label className={UI_LABEL_CLASS}>احتمال اولیه (۱-۵)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={likelihood}
                onChange={(e) => setLikelihood(Number(e.target.value))}
                className={`${UI_INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>شدت اولیه (۱-۵)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={severity}
                onChange={(e) => setSeverity(Number(e.target.value))}
                className={`${UI_INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>احتمال باقیمانده (۱-۵)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={resLikelihood}
                onChange={(e) => setResLikelihood(Number(e.target.value))}
                className={`${UI_INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>شدت باقیمانده (۱-۵)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={resSeverity}
                onChange={(e) => setResSeverity(Number(e.target.value))}
                className={`${UI_INPUT_CLASS} font-mono`}
              />
            </div>
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>کنترل‌های تکمیلی پیشنهادی</label>
            <input
              type="text"
              value={additionalControls}
              onChange={(e) => setAdditionalControls(e.target.value)}
              className={UI_INPUT_CLASS}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EDF1F5] dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <StatusBadge
                tone={getRiskLevelBadgeMeta(initialPreviewBand.level).tone}
                label={`اولیه: ${toPersianDigits(likelihood * severity)} (${initialPreviewBand.label})`}
              />
              <StatusBadge
                tone={getRiskLevelBadgeMeta(residualPreviewBand.level).tone}
                label={`باقیمانده: ${toPersianDigits(resLikelihood * resSeverity)} (${residualPreviewBand.label})`}
              />
            </div>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setShowNew(false)} className={UI_BTN_SECONDARY}>
                انصراف
              </button>
              <button type="submit" className={UI_BTN_PRIMARY}>
                ثبت ارزیابی ریسک
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};
