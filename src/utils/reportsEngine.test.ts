import test from 'node:test';
import assert from 'node:assert/strict';
import { Dealer, HQ, Product, Route, UserProfile, Visit } from '../types';
import {
  buildPartyWiseReport,
  buildProductWiseReport,
  buildRouteWiseReport,
  formatPartyWiseCsv,
  formatProductWiseCsv,
  formatRouteWiseCsv,
  resolveDatePreset,
} from './reportsEngine';

const hqs: HQ[] = [
  {
    id: 'hq-vns',
    code: 'HQ-VNS',
    name: 'Varanasi HQ',
    city: 'Varanasi',
    state: 'UP',
    address: 'Lanka, Varanasi',
    ownerId: 'u-admin',
  },
  {
    id: 'hq-lko',
    code: 'HQ-LKO',
    name: 'Lucknow HQ',
    city: 'Lucknow',
    state: 'UP',
    address: 'Hazratganj',
    ownerId: 'u-admin',
  },
];

const users: UserProfile[] = [
  {
    uid: 'u-admin',
    displayName: 'Gaurav Admin',
    email: 'admin@sangam.in',
    role: 'ADMIN',
    hqId: '',
    hqName: '',
    assignedRouteIds: [],
  },
  {
    uid: 'u-zsm',
    displayName: 'Vikram ZSM',
    email: 'zsm@sangam.in',
    role: 'ZSM',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedRouteIds: [],
    managerId: 'u-admin',
    supervisorIds: ['u-admin'],
  },
  {
    uid: 'u-asm',
    displayName: 'Priya ASM',
    email: 'asm@sangam.in',
    role: 'ASM',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedRouteIds: ['rt-1'],
    managerId: 'u-zsm',
    supervisorIds: ['u-zsm', 'u-admin'],
  },
  {
    uid: 'u-mr-1',
    displayName: 'Ravi MR',
    email: 'ravi@sangam.in',
    role: 'MR',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedRouteIds: ['rt-2'],
    managerId: 'u-asm',
    supervisorIds: ['u-asm', 'u-zsm', 'u-admin'],
  },
  {
    uid: 'u-mr-other',
    displayName: 'Suresh Other MR',
    email: 'suresh@sangam.in',
    role: 'MR',
    hqId: 'hq-lko',
    hqName: 'Lucknow HQ',
    assignedRouteIds: ['rt-3'],
    managerId: 'u-admin',
    supervisorIds: ['u-admin'],
  },
];

const routes: Route[] = [
  {
    id: 'rt-1',
    code: 'RT-LNK',
    name: 'Lanka Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedUserId: 'u-asm',
    assignedUserName: 'Priya ASM',
    visitDay: 'Monday',
    status: 'Active',
    ownerId: 'u-asm',
  },
  {
    id: 'rt-2',
    code: 'RT-SGR',
    name: 'Sigra Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedUserId: 'u-mr-1',
    assignedUserName: 'Ravi MR',
    visitDay: 'Tuesday',
    status: 'Active',
    ownerId: 'u-mr-1',
  },
  {
    id: 'rt-2-empty',
    code: 'RT-BHU',
    name: 'BHU Gate Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedUserId: 'u-mr-1',
    assignedUserName: 'Ravi MR',
    visitDay: 'Friday',
    status: 'Active',
    ownerId: 'u-mr-1',
  },
  {
    id: 'rt-3',
    code: 'RT-LKO',
    name: 'Lucknow Central',
    hqId: 'hq-lko',
    hqName: 'Lucknow HQ',
    assignedUserId: 'u-mr-other',
    assignedUserName: 'Suresh Other MR',
    visitDay: 'Wednesday',
    status: 'Active',
    ownerId: 'u-mr-other',
  },
];

const products: Product[] = [
  {
    id: 'p-1',
    code: 'AYU-01',
    name: 'Ashwagandharisht',
    category: 'Aasav - Aarisht',
    packSize: '450 ml',
    mrp: 185,
    tradePrice: 120,
    gstPercent: 12,
    tradePriceWithTax: 134.4,
    status: 'Active',
    notes: '',
    ownerId: 'u-admin',
  },
  {
    id: 'p-2',
    code: 'AYU-02',
    name: 'Triphala Churan',
    category: 'Churan',
    packSize: '100 g',
    mrp: 95,
    tradePrice: 60,
    gstPercent: 5,
    tradePriceWithTax: 63,
    status: 'Active',
    notes: '',
    ownerId: 'u-admin',
  },
];

const dealers: Dealer[] = [
  {
    id: 'd-1',
    code: 'DLR-01',
    name: 'Kashi Ayurvedics',
    contactName: 'Ramesh',
    phone: '9876543210',
    email: '',
    city: 'Varanasi',
    address: 'Lanka',
    routeId: 'rt-1',
    routeName: 'Lanka Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    tier: 'Platinum',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    notes: '',
    ownerId: 'u-asm',
  },
  {
    id: 'd-2',
    code: 'DLR-02',
    name: 'Sigra Pharma',
    contactName: 'Mahesh',
    phone: '9876543211',
    email: '',
    city: 'Varanasi',
    address: 'Sigra',
    routeId: 'rt-2',
    routeName: 'Sigra Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    tier: 'Gold',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    notes: '',
    ownerId: 'u-mr-1',
  },
  {
    id: 'd-3',
    code: 'DLR-03',
    name: 'Sigra Herbal Store',
    contactName: 'Dinesh',
    phone: '9876543212',
    email: '',
    city: 'Varanasi',
    address: 'Sigra',
    routeId: 'rt-2',
    routeName: 'Sigra Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    tier: 'Standard',
    creditStatus: 'Good',
    visitCadenceDays: 30,
    notes: '',
    ownerId: 'u-mr-1',
  },
  {
    id: 'd-4',
    code: 'DLR-04',
    name: 'Awadh Medicos',
    contactName: 'Alok',
    phone: '9876543213',
    email: '',
    city: 'Lucknow',
    address: 'Hazratganj',
    routeId: 'rt-3',
    routeName: 'Lucknow Central',
    hqId: 'hq-lko',
    hqName: 'Lucknow HQ',
    tier: 'Platinum',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    notes: '',
    ownerId: 'u-mr-other',
  },
];

const visits: Visit[] = [
  {
    id: 'v-1',
    dealerId: 'd-1',
    routeId: 'rt-1',
    hqId: 'hq-vns',
    date: '2026-12-10',
    scheduledTime: '10:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '10:05',
    checkOutTime: '10:35',
    orderValue: 1344,
    orderItems: [
      {
        productId: 'p-1',
        productCode: 'AYU-01',
        productName: 'Ashwagandharisht',
        packSize: '450 ml',
        quantity: 10,
        unitPrice: 134.4,
        lineTotal: 1344,
      },
    ],
    notes: '',
    outcome: 'Confirmed',
    ownerId: 'u-asm',
  },
  {
    id: 'v-2',
    dealerId: 'd-2',
    routeId: 'rt-2',
    hqId: 'hq-vns',
    date: '2026-12-11',
    scheduledTime: '11:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '11:00',
    checkOutTime: '11:30',
    orderValue: 1302,
    orderItems: [
      {
        productId: 'p-1',
        productCode: 'AYU-01',
        productName: 'Ashwagandharisht',
        packSize: '450 ml',
        quantity: 5,
        unitPrice: 134.4,
        lineTotal: 672,
      },
      {
        productId: 'p-2',
        productCode: 'AYU-02',
        productName: 'Triphala Churan',
        packSize: '100 g',
        quantity: 10,
        unitPrice: 63,
        lineTotal: 630,
      },
    ],
    notes: '',
    outcome: 'Paid',
    ownerId: 'u-mr-1',
  },
  {
    id: 'v-3',
    dealerId: 'd-2',
    routeId: 'rt-2',
    hqId: 'hq-vns',
    date: '2026-12-11',
    scheduledTime: '15:00',
    purpose: 'Stock Audit',
    status: 'Cancelled',
    checkInTime: '',
    checkOutTime: '',
    orderValue: 9999,
    notes: 'Shop closed',
    outcome: '',
    ownerId: 'u-mr-1',
  },
  {
    id: 'v-4',
    dealerId: 'd-4',
    routeId: 'rt-3',
    hqId: 'hq-lko',
    date: '2026-12-11',
    scheduledTime: '12:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '12:00',
    checkOutTime: '12:20',
    orderValue: 5000,
    notes: 'Lump sum order',
    outcome: '',
    ownerId: 'u-mr-other',
  },
];

test('resolveDatePreset returns exact date bounds for today, this_month, last_30_days, and all_time', () => {
  assert.deepEqual(resolveDatePreset('today', '2026-12-11'), {
    dateFrom: '2026-12-11',
    dateTo: '2026-12-11',
  });
  assert.deepEqual(resolveDatePreset('this_month', '2026-12-11'), {
    dateFrom: '2026-12-01',
    dateTo: '2026-12-11',
  });
  assert.deepEqual(resolveDatePreset('last_30_days', '2026-12-11'), {
    dateFrom: '2026-11-12',
    dateTo: '2026-12-11',
  });
  assert.deepEqual(resolveDatePreset('all_time', '2026-12-11'), {
    dateFrom: '',
    dateTo: '',
  });
});

test('Party-Wise report strictly enforces MR self-only, ASM self + subordinate, and Admin full-org scope', () => {
  // MR trying to inspect another rep must still be locked strictly to self
  const mrReport = buildPartyWiseReport({
    isAdmin: false,
    currentUserId: 'u-mr-1',
    allowedUserIds: ['u-mr-1'],
    salespersonId: 'u-mr-other',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(mrReport.isPersonalScope, true);
  assert.equal(mrReport.rows.length, 1);
  assert.equal(mrReport.rows[0].dealerId, 'd-2');
  assert.equal(mrReport.completedRevenue, 1302); // Cancelled v-3 excluded!
  assert.equal(mrReport.totalPartiesInScope, 2); // d-2 and d-3

  // ASM sees self + reporting MR (u-asm + u-mr-1), never u-mr-other
  const asmReport = buildPartyWiseReport({
    isAdmin: false,
    currentUserId: 'u-asm',
    allowedUserIds: ['u-asm', 'u-mr-1'],
    salespersonId: 'all',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(asmReport.isPersonalScope, false);
  assert.equal(asmReport.rows.length, 2);
  assert.equal(asmReport.completedRevenue, 2646); // 1344 + 1302
  assert.ok(asmReport.scopeLabel.includes('Self + 1 Subordinate'));

  // Admin sees all 3 active parties including Lucknow MR
  const adminReport = buildPartyWiseReport({
    isAdmin: true,
    currentUserId: 'u-admin',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(adminReport.rows.length, 3);
  assert.equal(adminReport.completedRevenue, 7646);

  const csv = formatPartyWiseCsv(asmReport, 'Sangam Pharmaceuticals', 'Varanasi');
  assert.ok(csv.includes('Party-Wise Report'));
  assert.ok(csv.includes('Kashi Ayurvedics'));
  assert.ok(!csv.includes('Awadh Medicos'));
});

test('Route-Wise report computes mapped dealer coverage, visits, revenue, and unvisited beats per hierarchy scope', () => {
  const asmRoutes = buildRouteWiseReport({
    isAdmin: false,
    currentUserId: 'u-asm',
    allowedUserIds: ['u-asm', 'u-mr-1'],
    includeUnvisitedRoutes: true,
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });

  // ASM + MR have 3 routes (rt-1, rt-2, rt-2-empty); rt-3 belongs to another MR
  assert.equal(asmRoutes.totalRoutesInScope, 3);
  assert.equal(asmRoutes.visitedRoutesCount, 2);
  assert.equal(asmRoutes.rows.length, 3);
  assert.equal(asmRoutes.completedRevenue, 2646);

  const sigra = asmRoutes.rows.find((r) => r.routeId === 'rt-2')!;
  assert.equal(sigra.mappedDealerCount, 2); // d-2, d-3
  assert.equal(sigra.uniqueDealersVisited, 1); // only d-2 visited
  assert.equal(sigra.dealerCoveragePct, 50);
  assert.equal(sigra.completedVisits, 1);
  assert.equal(sigra.cancelledVisits, 1);
  assert.equal(sigra.totalUnits, 15);

  const bhu = asmRoutes.rows.find((r) => r.routeId === 'rt-2-empty')!;
  assert.equal(bhu.totalVisits, 0);
  assert.equal(bhu.completedRevenue, 0);

  const csv = formatRouteWiseCsv(asmRoutes, 'Sangam Pharmaceuticals', 'Varanasi');
  assert.ok(csv.includes('Route-Wise Report'));
  assert.ok(csv.includes('Sigra Beat'));
  assert.ok(!csv.includes('Lucknow Central'));
});

test('Product-Wise report aggregates SKUs with Ayurvedic categories, Trade Price w/ Tax, route counts, and lump-sum note', () => {
  // ZSM sees ASM + MR1 (2 itemized orders across 2 routes)
  const zsmProducts = buildProductWiseReport({
    isAdmin: false,
    currentUserId: 'u-zsm',
    allowedUserIds: ['u-zsm', 'u-asm', 'u-mr-1'],
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });

  assert.equal(zsmProducts.distinctProducts, 2);
  assert.equal(zsmProducts.totalQuantity, 25); // 10 + 5 + 10
  assert.equal(zsmProducts.totalAmount, 2646);
  assert.equal(zsmProducts.uniqueRoutesCount, 2);
  assert.equal(zsmProducts.uniquePartiesCount, 2);
  assert.equal(zsmProducts.manualLumpSumVisitCount, 0);

  const ashwa = zsmProducts.rows[0];
  assert.equal(ashwa.productCode, 'AYU-01');
  assert.equal(ashwa.category, 'Aasav - Aarisht');
  assert.equal(ashwa.tradePriceWithTax, 134.4);
  assert.equal(ashwa.totalQuantity, 15);
  assert.equal(ashwa.totalAmount, 2016);
  assert.equal(ashwa.partyCount, 2);
  assert.equal(ashwa.routeCount, 2);

  // Filter by Churan category
  const churanOnly = buildProductWiseReport({
    isAdmin: false,
    currentUserId: 'u-zsm',
    allowedUserIds: ['u-zsm', 'u-asm', 'u-mr-1'],
    category: 'Churan',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(churanOnly.rows.length, 1);
  assert.equal(churanOnly.rows[0].productCode, 'AYU-02');

  // Admin report detects the manual lump-sum visit (v-4)
  const adminProducts = buildProductWiseReport({
    isAdmin: true,
    currentUserId: 'u-admin',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(adminProducts.manualLumpSumVisitCount, 1);
  assert.equal(adminProducts.manualLumpSumTotal, 5000);

  const csv = formatProductWiseCsv(
    zsmProducts,
    'Sangam Pharmaceuticals',
    'Varanasi'
  );
  assert.ok(csv.includes('Product-Wise Report'));
  assert.ok(csv.includes('Aasav - Aarisht'));
  assert.ok(csv.includes('Trade Price w/ Tax (INR)'));
});
