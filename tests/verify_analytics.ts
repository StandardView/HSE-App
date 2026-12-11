import assert from 'node:assert/strict';
import {
  adaptSnapshotToAnalyticsDataset,
  buildAnalyticsDemoDataset,
} from '../src/services/analyticsData.ts';
import { computeAnalytics, type AnalyticsFilters } from '../src/services/analyticsEngine.ts';
import { createEmptyProductionOrganization } from '../src/services/demoSeed.ts';

function runAnalyticsVerification() {
  console.log('Running HSE Analytics & Statistics Verification Suite...');
  const refNow = new Date('2026-12-04T10:00:00Z');
  const demo = buildAnalyticsDemoDataset(refNow);

  // 1. Volume & DEMO tagging checks
  assert.equal(demo.isDemo, true);
  assert.equal(demo.departments.length, 10);
  assert.ok(demo.locations.length >= 30);
  assert.ok(demo.incidents.length >= 120 && demo.incidents.length <= 180);
  assert.ok(demo.findings.length >= 150 && demo.findings.length <= 250);
  assert.ok(demo.correctiveActions.length >= 100 && demo.correctiveActions.length <= 180);
  assert.ok(demo.riskAssessments.length >= 50 && demo.riskAssessments.length <= 80);
  assert.ok(demo.inspections.length >= 200 && demo.inspections.length <= 300);
  assert.ok(demo.trainings.length >= 50 && demo.trainings.length <= 100);

  // 2. Referential Integrity & Mutually Exclusive CAPA Statuses
  const deptIds = new Set(demo.departments.map((d) => d.id));
  const locIds = new Set(demo.locations.map((l) => l.id));
  const findingIds = new Set(demo.findings.map((f) => f.id));

  for (const inc of demo.incidents) {
    assert.equal(inc.is_demo, true);
    assert.ok(deptIds.has(inc.department_id));
    assert.ok(locIds.has(inc.location_id));
  }

  for (const ca of demo.correctiveActions) {
    assert.ok(findingIds.has(ca.finding_id), `Action ${ca.code} missing linked finding`);
    assert.ok(deptIds.has(ca.department_id));
    if (ca.status === 'overdue') {
      assert.equal(ca.completed_at, null, 'Overdue action must never have completed_at');
      assert.ok(new Date(ca.due_date).getTime() < refNow.getTime());
    }
    if (ca.status === 'completed') {
      assert.ok(ca.completed_at !== null, 'Completed action must have completed_at');
    }
  }

  // 3. Engine KPIs & Chart Consistency
  const defaultFilters: AnalyticsFilters = {
    timePeriod: '12m',
    customStart: '',
    customEnd: '',
    departmentId: 'all',
    locationId: 'all',
    category: 'all',
  };
  const res12m = computeAnalytics(demo, defaultFilters);

  // Chronological 12-month ordering
  for (let i = 1; i < res12m.incidentTrend.length; i++) {
    assert.ok(
      res12m.incidentTrend[i].sortValue > res12m.incidentTrend[i - 1].sortValue,
      'Incident trend months must be strictly chronological'
    );
  }
  assert.ok(res12m.incidentTrend.length >= 12);

  // KPI values match underlying filtered records
  const totalIncKpi = res12m.kpis.find((k) => k.id === 'total_incidents')!;
  const nearMissKpi = res12m.kpis.find((k) => k.id === 'near_misses')!;
  assert.equal(
    totalIncKpi.value + nearMissKpi.value,
    res12m.filtered.incidents.length,
    'Incidents + Near Misses KPI must equal total filtered incident events'
  );

  // Mutually exclusive CAPA sum matches filtered actions
  const capaSum = res12m.capaByDepartment.reduce(
    (sum, r) => sum + r.open + r.inProgress + r.completed + r.overdue,
    0
  );
  assert.equal(capaSum, res12m.filtered.correctiveActions.length);

  // Radar normalization bounds (0..100)
  for (const rm of res12m.radarMetrics) {
    assert.ok(rm.inspectionCompletion >= 0 && rm.inspectionCompletion <= 100);
    assert.ok(rm.actionClosure >= 0 && rm.actionClosure <= 100);
    assert.ok(rm.checklistCompliance >= 0 && rm.checklistCompliance <= 100);
    assert.ok(rm.riskControlEffectiveness >= 0 && rm.riskControlEffectiveness <= 100);
    if (rm.trainingCompletion !== null) {
      assert.ok(rm.trainingCompletion >= 0 && rm.trainingCompletion <= 100);
    }
  }

  // 4. Filter responsiveness (30d + single department + comparison availability)
  const res30d = computeAnalytics(demo, {
    ...defaultFilters,
    timePeriod: '30d',
    departmentId: 'dept-eng',
  });
  assert.ok(res30d.filtered.incidents.every((i) => i.department_id === 'dept-eng'));
  assert.equal(res30d.kpis[0].comparisonAvailable, true, '30d window should have prior 30d comparison');

  // 5. Real Production Isolation Adapter Check
  const emptyProd = createEmptyProductionOrganization();
  const prodAdapted = adaptSnapshotToAnalyticsDataset(emptyProd, refNow);
  assert.equal(prodAdapted.isDemo, false);
  assert.equal(prodAdapted.incidents.length, 0);
  const prodRes = computeAnalytics(prodAdapted, defaultFilters);
  assert.equal(prodRes.kpis[0].value, 0);

  console.log('ALL HSE ANALYTICS VERIFICATION TESTS PASSED!');
}

runAnalyticsVerification();
