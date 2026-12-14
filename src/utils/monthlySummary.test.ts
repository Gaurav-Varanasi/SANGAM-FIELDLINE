import test from 'node:test';
import assert from 'node:assert/strict';
import { Dealer, HQ, Product, UserProfile, Visit } from '../types';
import {
  buildDailySummary,
  buildDailySummaryFilename,
  buildMonthlySummary,
  buildMonthlySummaryFilename,
  buildReportFilename,
  formatCompactDateLabel,
  formatFullDateLabel,
  formatMonthDateRange,
  formatMonthYearLabel,
  formatMonthlySummaryCsv,
  formatPdfCurrency,
  getAvailableSummaryDates,
  getAvailableSummaryMonths,
  isValidDateKey,
  shiftIsoDate,
} from './monthlySummary';

const sampleHqs: HQ[] = [
  {
    id: 'hq-vns',
    code: 'HQ-VNS-01',
    name: 'Varanasi Central',
    city: 'Varanasi',
    state: 'Uttar Pradesh',
    address: 'Lanka, Varanasi',
    ownerId: 'u-admin',
  },
  {
    id: 'hq-lko',
    code: 'HQ-LKO-01',
    name: 'Lucknow Metro',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    address: 'Hazratganj, Lucknow',
    ownerId: 'u-admin',
  },
];

const sampleUsers: UserProfile[] = [
  {
    uid: 'u-rep-1',
    email: 'ravi@sangam.in',
    displayName: 'Ravi Kumar',
    role: 'rep',
    hqId: 'hq-vns',
    hqName: 'Varanasi Central',
    assignedRouteIds: ['rt-1'],
  },
  {
    uid: 'u-rep-2',
    email: 'anita@sangam.in',
    displayName: 'Anita Sharma',
    role: 'rep',
    hqId: 'hq-lko',
    hqName: 'Lucknow Metro',
    assignedRouteIds: ['rt-2'],
  },
];

const sampleProducts: Product[] = [
  {
    id: 'prod-1',
    code: 'SP-001',
    name: 'Sangam-D3',
    category: 'Tablet',
    packSize: '10x10 Strip',
    mrp: 250,
    status: 'Active',
    notes: '',
    ownerId: 'u-admin',
  },
  {
    id: 'prod-2',
    code: 'SP-002',
    name: 'Sangam Cough Syrup',
    category: 'Syrup',
    packSize: '100ml Bottle',
    mrp: 120,
    status: 'Active',
    notes: '',
    ownerId: 'u-admin',
  },
];

const sampleDealers: Dealer[] = [
  {
    id: 'dlr-1',
    code: 'DLR-01',
    name: 'Kashi Medicos',
    tier: 'Platinum',
    creditStatus: 'Good',
    city: 'Varanasi',
    hqId: 'hq-vns',
    hqName: 'Varanasi Central',
    routeId: 'rt-1',
    routeName: 'Lanka Beat',
    address: 'Lanka Road',
    contactName: 'Suresh',
    phone: '9876543210',
    email: 'kashi@medicos.in',
    visitCadenceDays: 7,
    productIds: ['prod-1', 'prod-2'],
    notes: '',
    ownerId: 'u-rep-1',
  },
  {
    id: 'dlr-2',
    code: 'DLR-02',
    name: 'Ganga Pharma',
    tier: 'Gold',
    creditStatus: 'Good',
    city: 'Varanasi',
    hqId: 'hq-vns',
    hqName: 'Varanasi Central',
    routeId: 'rt-1',
    routeName: 'Lanka Beat',
    address: 'Assi Road',
    contactName: 'Mahesh',
    phone: '9876543211',
    email: 'ganga@pharma.in',
    visitCadenceDays: 14,
    productIds: ['prod-1'],
    notes: '',
    ownerId: 'u-rep-1',
  },
  {
    id: 'dlr-3',
    code: 'DLR-03',
    name: 'Awadh Distributors',
    tier: 'Platinum',
    creditStatus: 'Good',
    city: 'Lucknow',
    hqId: 'hq-lko',
    hqName: 'Lucknow Metro',
    routeId: 'rt-2',
    routeName: 'Hazratganj Beat',
    address: 'MG Road',
    contactName: 'Ramesh',
    phone: '9876543212',
    email: 'awadh@dist.in',
    visitCadenceDays: 7,
    productIds: ['prod-2'],
    notes: '',
    ownerId: 'u-rep-2',
  },
];

const sampleVisits: Visit[] = [
  {
    id: 'v-1',
    dealerId: 'dlr-1',
    routeId: 'rt-1',
    hqId: 'hq-vns',
    date: '2026-12-03',
    scheduledTime: '10:00',
    status: 'Completed',
    purpose: 'Order Collection',
    checkInTime: '10:05',
    checkOutTime: '10:35',
    orderValue: 3700,
    orderItems: [
      {
        productId: 'prod-1',
        productCode: 'SP-001',
        productName: 'Sangam-D3',
        packSize: '10x10 Strip',
        quantity: 10,
        unitPrice: 250,
        lineTotal: 2500,
      },
      {
        productId: 'prod-2',
        productCode: 'SP-002',
        productName: 'Sangam Cough Syrup',
        packSize: '100ml Bottle',
        quantity: 10,
        unitPrice: 120,
        lineTotal: 1200,
      },
    ],
    notes: 'Regular stock replenishment',
    outcome: 'Order confirmed',
    ownerId: 'u-rep-1',
  },
  {
    id: 'v-2',
    dealerId: 'dlr-1',
    routeId: 'rt-1',
    hqId: 'hq-vns',
    date: '2026-12-09',
    scheduledTime: '11:30',
    status: 'In Progress',
    purpose: 'Stock Audit',
    checkInTime: '11:32',
    checkOutTime: '',
    orderValue: 1250,
    orderItems: [
      {
        productId: 'prod-1',
        productCode: 'SP-001',
        productName: 'Sangam-D3',
        packSize: '10x10 Strip',
        quantity: 5,
        unitPrice: 250,
        lineTotal: 1250,
      },
    ],
    notes: 'Pending checkout',
    outcome: '',
    ownerId: 'u-rep-1',
  },
  {
    id: 'v-3',
    dealerId: 'dlr-3',
    routeId: 'rt-2',
    hqId: 'hq-lko',
    date: '2026-12-05',
    scheduledTime: '14:00',
    status: 'Completed',
    purpose: 'Order Collection',
    checkInTime: '14:00',
    checkOutTime: '14:50',
    orderValue: 2400,
    orderItems: [
      {
        productId: 'prod-2',
        productCode: 'SP-002',
        productName: 'Sangam Cough Syrup',
        packSize: '100ml Bottle',
        quantity: 20,
        unitPrice: 120,
        lineTotal: 2400,
      },
    ],
    notes: '',
    outcome: 'Order collected',
    ownerId: 'u-rep-2',
  },
  {
    id: 'v-4',
    dealerId: 'dlr-2',
    routeId: 'rt-1',
    hqId: 'hq-vns',
    date: '2026-12-06',
    scheduledTime: '16:00',
    status: 'Cancelled',
    purpose: 'Payment Follow-up',
    checkInTime: '',
    checkOutTime: '',
    orderValue: 9999, // Must be excluded from revenue & totals
    notes: 'Shop closed',
    outcome: '',
    ownerId: 'u-rep-1',
  },
  {
    id: 'v-prev-month',
    dealerId: 'dlr-2',
    routeId: 'rt-1',
    hqId: 'hq-vns',
    date: '2026-11-28',
    scheduledTime: '09:30',
    status: 'Completed',
    purpose: 'Order Collection',
    checkInTime: '09:35',
    checkOutTime: '10:00',
    orderValue: 5000,
    notes: 'Previous month',
    outcome: 'Order collected',
    ownerId: 'u-rep-1',
  },
];

test('monthly summary helpers format labels, PDF currency, filenames, and available months', () => {
  assert.equal(formatMonthYearLabel('2026-12'), 'December 2026');
  assert.equal(formatMonthDateRange('2026-02'), '01 Feb 2026 – 28 Feb 2026');
  assert.equal(formatMonthDateRange('2024-02'), '01 Feb 2024 – 29 Feb 2024');
  assert.equal(formatPdfCurrency(124500), 'Rs. 1,24,500');
  assert.equal(formatPdfCurrency(1250.5), 'Rs. 1,250.50');
  assert.equal(
    buildMonthlySummaryFilename('2026-12', 'pdf'),
    'sangam-monthly-summary-2026-12.pdf'
  );
  assert.deepEqual(getAvailableSummaryMonths(sampleVisits, '2026-12-10'), [
    '2026-12',
    '2026-11',
  ]);
});

test('buildMonthlySummary aggregates visits, orders, revenue, dealers, items, and reps accurately', () => {
  const report = buildMonthlySummary({
    month: '2026-12',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: sampleUsers,
    products: sampleProducts,
  });

  // Excludes previous month (v-prev-month) and cancelled (v-4) from active totals
  assert.equal(report.totalVisits, 3);
  assert.equal(report.completedVisits, 2);
  assert.equal(report.inProgressVisits, 1);
  assert.equal(report.scheduledVisits, 0);
  assert.equal(report.cancelledVisits, 1);
  assert.equal(report.completionRatePct, 67);

  // Dealer coverage: 2 of 3 dealers visited (dlr-1, dlr-3; dlr-2 only had cancelled visit)
  assert.equal(report.uniqueDealersVisited, 2);
  assert.equal(report.totalDealersInScope, 3);
  assert.equal(report.dealerCoveragePct, 67);

  // Revenue: completed = 3700 + 2400 = 6100; pending = 1250; combined = 7350
  assert.equal(report.completedRevenue, 6100);
  assert.equal(report.pendingOrderValue, 1250);
  assert.equal(report.combinedOrderValue, 7350);
  assert.equal(report.orderGeneratingVisits, 3);
  assert.equal(report.avgOrderValue, 2450);

  // Units: 10 + 10 + 5 + 20 = 45 units across 4 lines
  assert.equal(report.totalItemUnits, 45);
  assert.equal(report.totalOrderLines, 4);

  // Average duration: (30 + 50) / 2 = 40 mins
  assert.equal(report.avgVisitDurationMinutes, 40);

  // Salesperson rows sorted by completed revenue descending
  assert.equal(report.salespersonRows.length, 2);
  assert.equal(report.salespersonRows[0].salespersonName, 'Ravi Kumar');
  assert.equal(report.salespersonRows[0].completedRevenue, 3700);
  assert.equal(report.salespersonRows[0].pendingOrderValue, 1250);
  assert.equal(report.salespersonRows[1].salespersonName, 'Anita Sharma');
  assert.equal(report.salespersonRows[1].completedRevenue, 2400);

  // Item rows sorted by total amount descending
  assert.equal(report.itemRows.length, 2);
  assert.equal(report.itemRows[0].productName, 'Sangam-D3');
  assert.equal(report.itemRows[0].totalQuantity, 15);
  assert.equal(report.itemRows[0].totalAmount, 3750);
  assert.equal(report.itemRows[1].productName, 'Sangam Cough Syrup');
  assert.equal(report.itemRows[1].partyCount, 2);
  assert.equal(report.itemRows[1].totalQuantity, 30);
  assert.equal(report.itemRows[1].totalAmount, 3600);

  // Detailed visit rows include all 4 December visits (including cancelled for audit)
  assert.equal(report.visitRows.length, 4);
});

test('buildMonthlySummary filters cleanly by salespersonId and hqId', () => {
  const repOnly = buildMonthlySummary({
    month: '2026-12',
    salespersonId: 'u-rep-2',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: sampleUsers,
    products: sampleProducts,
  });

  assert.equal(repOnly.totalVisits, 1);
  assert.equal(repOnly.completedRevenue, 2400);
  assert.equal(repOnly.totalDealersInScope, 1);
  assert.equal(repOnly.dealerCoveragePct, 100);
  assert.equal(repOnly.salespersonRows.length, 1);

  const hqOnly = buildMonthlySummary({
    month: '2026-12',
    hqId: 'hq-vns',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: sampleUsers,
    products: sampleProducts,
  });

  assert.equal(hqOnly.totalVisits, 2);
  assert.equal(hqOnly.completedRevenue, 3700);
  assert.equal(hqOnly.totalDealersInScope, 2);
  assert.equal(hqOnly.dealerCoveragePct, 50);
});

test('formatMonthlySummaryCsv emits UTF-8 BOM and all structured sections cleanly', () => {
  const report = buildMonthlySummary({
    month: '2026-12',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: sampleUsers,
    products: sampleProducts,
  });

  const csv = formatMonthlySummaryCsv(
    report,
    'SANGAM PHARMACEUTICALS',
    'Lanka, Varanasi'
  );

  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.match(csv, /SANGAM PHARMACEUTICALS — Monthly Summary Report/);
  assert.match(csv, /EXECUTIVE SUMMARY/);
  assert.match(csv, /SALESPERSON PERFORMANCE/);
  assert.match(csv, /DEALER \(PARTY\)-WISE SUMMARY/);
  assert.match(csv, /PRODUCT \(ITEM\)-WISE ORDERS/);
  assert.match(csv, /DETAILED VISIT & ORDER LOG/);
  assert.match(csv, /"Kashi Medicos"/);
  assert.match(csv, /"Sangam-D3"/);
  assert.match(csv, /"Completed Revenue \(INR\)","6100"/);
});

test('non-admin salesperson login strictly receives only their own monthly visits, orders, and revenue', () => {
  const repReport = buildMonthlySummary({
    month: '2026-12',
    isAdmin: false,
    currentUserId: 'u-rep-1',
    // Even if someone passes 'all' or another rep's id, non-admin must stay locked to currentUserId
    salespersonId: 'all',
    hqId: 'hq-lko',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: sampleUsers,
    products: sampleProducts,
  });

  assert.equal(repReport.isPersonalSummary, true);
  assert.match(repReport.scopeLabel, /Salesperson: Ravi Kumar/);
  assert.doesNotMatch(repReport.scopeLabel, /All Salespeople/);

  // Only u-rep-1's December visits (v-1 Completed, v-2 In Progress, v-4 Cancelled) — excludes u-rep-2's v-3
  assert.equal(repReport.totalVisits, 2);
  assert.equal(repReport.completedVisits, 1);
  assert.equal(repReport.completedRevenue, 3700);
  assert.equal(repReport.pendingOrderValue, 1250);
  assert.equal(repReport.totalDealersInScope, 2);
  assert.equal(repReport.dealerRows.every((d) => d.salespersonName === 'Ravi Kumar'), true);
  assert.equal(repReport.visitRows.every((v) => v.salespersonName === 'Ravi Kumar'), true);

  const repCsv = formatMonthlySummaryCsv(
    repReport,
    'SANGAM PHARMACEUTICALS',
    'Lanka, Varanasi'
  );
  assert.doesNotMatch(repCsv, /SALESPERSON PERFORMANCE/);
  assert.doesNotMatch(repCsv, /Anita Sharma/);
  assert.doesNotMatch(repCsv, /Awadh Distributors/);
  assert.match(repCsv, /Kashi Medicos/);
});

test('daily report helpers and buildDailySummary isolate visits and orders to an exact date', () => {
  assert.equal(isValidDateKey('2026-12-03'), true);
  assert.equal(isValidDateKey('2026-02-30'), false);
  assert.equal(formatCompactDateLabel('2026-12-03'), '03 Dec 2026');
  assert.equal(formatFullDateLabel('2026-12-03'), 'Thu, 03 Dec 2026');
  assert.equal(shiftIsoDate('2026-12-01', -1), '2026-11-30');
  assert.equal(shiftIsoDate('2026-12-31', 1), '2027-01-01');
  assert.equal(
    buildDailySummaryFilename('2026-12-03', 'pdf'),
    'sangam-daily-report-2026-12-03.pdf'
  );
  assert.deepEqual(getAvailableSummaryDates(sampleVisits, '2026-12-10'), [
    '2026-12-10',
    '2026-12-09',
    '2026-12-06',
    '2026-12-05',
    '2026-12-03',
    '2026-11-28',
  ]);

  const dailyReport = buildDailySummary({
    date: '2026-12-03',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: sampleUsers,
    products: sampleProducts,
  });

  assert.equal(dailyReport.periodType, 'daily');
  assert.equal(dailyReport.periodKey, '2026-12-03');
  assert.equal(dailyReport.periodLabel, 'Thu, 03 Dec 2026');
  assert.equal(
    buildReportFilename(dailyReport, 'csv'),
    'sangam-daily-report-2026-12-03.csv'
  );

  // Only v-1 happened on 2026-12-03 (excludes v-2 on 12-08, v-3 on 12-04, v-4 on 12-06)
  assert.equal(dailyReport.totalVisits, 1);
  assert.equal(dailyReport.completedVisits, 1);
  assert.equal(dailyReport.completedRevenue, 3700);
  assert.equal(dailyReport.totalItemUnits, 20);
  assert.equal(dailyReport.visitRows.length, 1);
  assert.equal(dailyReport.visitRows[0].checkInTime, '10:05');
  assert.equal(dailyReport.visitRows[0].checkOutTime, '10:35');

  const dailyCsv = formatMonthlySummaryCsv(
    dailyReport,
    'SANGAM PHARMACEUTICALS',
    'Lanka, Varanasi'
  );
  assert.match(dailyCsv, /SANGAM PHARMACEUTICALS — Daily Visits & Orders Report/);
  assert.match(dailyCsv, /"Date","Thu, 03 Dec 2026","ISO Date","2026-12-03"/);
  assert.match(dailyCsv, /"Kashi Medicos"/);
  assert.doesNotMatch(dailyCsv, /"Awadh Distributors"/);
});

test('ASM and ZSM supervisors receive self + subordinates reports and cannot access outside users', () => {
  const asmUser: UserProfile = {
    uid: 'u-asm-1',
    email: 'asm@sangam.in',
    displayName: 'Vikram ASM',
    role: 'ASM',
    hqId: 'hq-vns',
    hqName: 'Varanasi Central',
    assignedRouteIds: [],
  };
  const zsmUser: UserProfile = {
    uid: 'u-zsm-1',
    email: 'zsm@sangam.in',
    displayName: 'Meera ZSM',
    role: 'ZSM',
    hqId: 'hq-vns',
    hqName: 'Varanasi Central',
    assignedRouteIds: [],
  };
  const hierarchyUsers = [...sampleUsers, asmUser, zsmUser];

  // ASM supervises only u-rep-1 (NOT u-rep-2)
  const asmReport = buildMonthlySummary({
    month: '2026-12',
    isAdmin: false,
    currentUserId: 'u-asm-1',
    allowedUserIds: ['u-asm-1', 'u-rep-1'],
    salespersonId: 'all',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: hierarchyUsers,
    products: sampleProducts,
  });

  assert.equal(asmReport.isPersonalSummary, false);
  assert.match(asmReport.scopeLabel, /My Team \(Self \+ 1 Subordinate\)/);
  assert.equal(asmReport.totalVisits, 2);
  assert.equal(asmReport.completedRevenue, 3700);
  assert.equal(asmReport.totalDealersInScope, 2);
  assert.equal(asmReport.salespersonRows.length, 1);
  assert.equal(asmReport.salespersonRows[0].salespersonId, 'u-rep-1');

  // Even if ASM attempts to filter to an outside rep (u-rep-2), u-rep-2 is strictly excluded
  const asmTampered = buildMonthlySummary({
    month: '2026-12',
    isAdmin: false,
    currentUserId: 'u-asm-1',
    allowedUserIds: ['u-asm-1', 'u-rep-1'],
    salespersonId: 'u-rep-2',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: hierarchyUsers,
    products: sampleProducts,
  });
  assert.equal(asmTampered.visitRows.every((v) => v.salespersonName !== 'Anita Sharma'), true);
  assert.equal(asmTampered.completedRevenue, 3700);

  // ZSM supervises ASM + both MRs (u-rep-1 and u-rep-2)
  const zsmReport = buildMonthlySummary({
    month: '2026-12',
    isAdmin: false,
    currentUserId: 'u-zsm-1',
    allowedUserIds: ['u-zsm-1', 'u-asm-1', 'u-rep-1', 'u-rep-2'],
    salespersonId: 'all',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: hierarchyUsers,
    products: sampleProducts,
  });

  assert.equal(zsmReport.isPersonalSummary, false);
  assert.match(zsmReport.scopeLabel, /My Team \(Self \+ 3 Subordinates\)/);
  assert.equal(zsmReport.totalVisits, 3);
  assert.equal(zsmReport.completedRevenue, 6100);
  assert.equal(zsmReport.salespersonRows.length, 2);

  // ZSM can also filter down to a specific subordinate in daily report
  const zsmDailySub = buildDailySummary({
    date: '2026-12-05',
    isAdmin: false,
    currentUserId: 'u-zsm-1',
    allowedUserIds: ['u-zsm-1', 'u-asm-1', 'u-rep-1', 'u-rep-2'],
    salespersonId: 'u-rep-2',
    visits: sampleVisits,
    dealers: sampleDealers,
    hqs: sampleHqs,
    users: hierarchyUsers,
    products: sampleProducts,
  });
  assert.equal(zsmDailySub.isPersonalSummary, false);
  assert.equal(zsmDailySub.totalVisits, 1);
  assert.equal(zsmDailySub.completedRevenue, 2400);
  assert.match(zsmDailySub.scopeLabel, /Salesperson: Anita Sharma/);
});

