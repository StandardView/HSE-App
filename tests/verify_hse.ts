import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import { buildDemoDataset, createEmptyProductionOrganization, DEMO_ORG_ID } from '../src/services/demoSeed.ts';
import {
  canApprovePermit,
  canEditPermit,
  canReturnPermitForRevision,
  canTransitionPermitStatus,
  canCreateInspection,
  canManageSystemAdmin,
  canVerifyAndCloseFinding,
  canViewConfidentialIncidents,
  classifyRiskScore,
} from '../src/services/permissions.ts';
import { detectConflict } from '../src/services/indexedDb.ts';
import { formatJalaliDate, gregorianToJalali } from '../src/utils/jalali.ts';
import { parseBackupJson, parseCsvText } from '../src/utils/exportUtils.ts';

async function runTests() {
  console.log('Running Hotel Araz HSE Automated Verification Suite...');

  // 1. Demo Data Volume & Referential Integrity
  const demo = buildDemoDataset(new Date('2026-12-03T10:00:00Z'));
  assert.equal(demo.organization.id, DEMO_ORG_ID);
  assert.equal(demo.organization.is_demo, true);
  assert.equal(demo.users.length, 10, 'Expected 10 demo users');
  assert.equal(demo.departments.length, 10, 'Expected 10 demo departments');
  assert.ok(demo.locations.length >= 30, 'Expected >= 30 hotel locations');
  assert.equal(demo.assets.length, 80, 'Expected 80 demo assets');
  assert.equal(demo.templates.length, 12, 'Expected 12 inspection templates');
  assert.equal(demo.inspections.length, 120, 'Expected 120 inspections');
  assert.equal(demo.inspectionResponses.length, 600, 'Expected 600 inspection responses');
  assert.equal(demo.findings.length, 40, 'Expected 40 findings');
  assert.equal(demo.correctiveActions.length, 35, 'Expected 35 corrective actions');
  assert.equal(demo.riskAssessments.length, 20, 'Expected 20 risk assessments');
  assert.equal(demo.permits.length, 15, 'Expected 15 permits');
  assert.equal(demo.incidents.length, 12, 'Expected 12 incidents');
  assert.equal(demo.assetInspections.length, 60, 'Expected 60 asset inspections');
  assert.equal(demo.notifications.length, 30, 'Expected 30 notifications');
  assert.equal(demo.auditEvents.length, 100, 'Expected 100 audit events');

  // Verify foreign keys on inspections, findings, assets
  const deptIds = new Set(demo.departments.map((d) => d.id));
  const locIds = new Set(demo.locations.map((l) => l.id));
  for (const insp of demo.inspections) {
    assert.ok(deptIds.has(insp.department_id), `Invalid dept on ${insp.code}`);
    assert.ok(locIds.has(insp.location_id), `Invalid loc on ${insp.code}`);
  }
  for (const f of demo.findings) {
    assert.ok(deptIds.has(f.department_id), `Invalid dept on ${f.code}`);
    assert.ok(locIds.has(f.location_id), `Invalid loc on ${f.code}`);
  }

  // 2. Production Isolation Check
  const prod = createEmptyProductionOrganization();
  assert.equal(prod.organization.is_demo, false);
  assert.notEqual(prod.organization.id, demo.organization.id);
  assert.equal(prod.inspections.length, 0);
  assert.equal(prod.findings.length, 0);

  // 3. Role Permissions & Offline Restrictions
  assert.equal(canManageSystemAdmin('super_admin'), true);
  assert.equal(canManageSystemAdmin('hse_manager'), false);
  assert.equal(canVerifyAndCloseFinding('hse_manager', true), true);
  assert.equal(canVerifyAndCloseFinding('hse_manager', false), false, 'Must block closing findings offline');
  assert.equal(canVerifyAndCloseFinding('super_admin', true), false, 'Super admin has no automatic HSE approval authority');
  assert.equal(canApprovePermit('hse_officer', true), true);
  assert.equal(canApprovePermit('super_admin', true), true, 'Super admin must be able to approve permits online');
  assert.equal(canApprovePermit('hse_officer', false), false, 'Must block permit approval offline');
  assert.equal(canApprovePermit('super_admin', false), false, 'Super admin approval must also be blocked offline');
  assert.equal(canApprovePermit('employee', true), false);
  assert.equal(canEditPermit('draft', 'employee', true), true);
  assert.equal(canEditPermit('draft', 'employee', false), false);
  assert.equal(canEditPermit('submitted', 'hse_officer', false), true);
  assert.equal(canEditPermit('under_review', 'hse_manager', false), true);
  assert.equal(canEditPermit('approved', 'hse_manager', false), false);
  assert.equal(canReturnPermitForRevision('submitted', 'hse_officer'), true);
  assert.equal(canReturnPermitForRevision('under_review', 'hse_manager'), true);
  assert.equal(canReturnPermitForRevision('approved', 'hse_manager'), false);
  assert.equal(canReturnPermitForRevision('submitted', 'employee'), false);
  assert.equal(canTransitionPermitStatus('draft', 'submitted', 'employee', true, true), true);
  assert.equal(canTransitionPermitStatus('draft', 'submitted', 'employee', true, false), false);
  assert.equal(canTransitionPermitStatus('submitted', 'under_review', 'hse_officer', true, false), true);
  assert.equal(canTransitionPermitStatus('submitted', 'under_review', 'employee', true, true), false);
  assert.equal(canTransitionPermitStatus('under_review', 'approved', 'super_admin', true, false), true);
  assert.equal(canTransitionPermitStatus('under_review', 'approved', 'super_admin', false, false), false);
  assert.equal(canTransitionPermitStatus('active', 'completed', 'employee', true, true), true);
  assert.equal(canTransitionPermitStatus('completed', 'active', 'super_admin', true, false), false);
  assert.equal(canCreateInspection('hse_officer'), true);
  assert.equal(canCreateInspection('employee'), false);
  assert.equal(canViewConfidentialIncidents('employee'), false);
  assert.equal(canViewConfidentialIncidents('hse_manager'), true);

  // 4. Risk Matrix Math Verification
  for (const r of demo.riskAssessments) {
    assert.equal(r.initial_score, r.likelihood * r.severity);
    assert.equal(r.residual_score, r.residual_likelihood * r.residual_severity);
  }
  assert.equal(classifyRiskScore(4, demo.riskConfig).level, 'low');
  assert.equal(classifyRiskScore(9, demo.riskConfig).level, 'medium');
  assert.equal(classifyRiskScore(16, demo.riskConfig).level, 'high');
  assert.equal(classifyRiskScore(20, demo.riskConfig).level, 'critical');

  // 5. Permit Logical Consistency (Expired never Active)
  for (const p of demo.permits) {
    assert.ok(new Date(p.end_time).getTime() > new Date(p.start_time).getTime());
    if (p.status === 'active') {
      assert.ok(new Date(p.end_time).getTime() >= new Date('2026-12-03T10:00:00Z').getTime());
    }
  }

  // 6. Local QR Generation
  const qrPngUrl = await QRCode.toDataURL(`https://example.pages.dev/?asset=${demo.assets[0].qr_token}`);
  assert.ok(qrPngUrl.startsWith('data:image/png;base64,'));

  // 7. Jalali Calendar Conversion
  const [jy, jm, jd] = gregorianToJalali(2026, 3, 21);
  assert.deepEqual([jy, jm, jd], [1405, 1, 1]);
  assert.ok(formatJalaliDate('2026-03-21T10:00:00Z').includes('۱۴۰۵/۰۱/۰۱'));

  // 8. Conflict Detection & Backup Roundtrip
  assert.equal(detectConflict('2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z'), true);
  assert.equal(detectConflict('2026-12-02T10:00:00Z', '2026-12-01T10:00:00Z'), false);

  const restored = parseBackupJson(JSON.stringify({ data: demo }));
  assert.equal(restored.assets.length, 80);

  const parsedCsv = parseCsvText('\uFEFF"A","B"\r\n"1","2"');
  assert.deepEqual(parsedCsv, [['A', 'B'], ['1', '2']]);

  console.log('ALL 8 AUTOMATED VERIFICATION SUITES PASSED!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
