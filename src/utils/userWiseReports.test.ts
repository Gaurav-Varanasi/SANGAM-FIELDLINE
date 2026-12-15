import test from 'node:test';
import assert from 'node:assert/strict';
import { Dealer, HQ, Product, Route, UserProfile, Visit } from '../types';
import {
  REPORT_SUBMENU_ITEMS,
  buildDailyUserWiseReport,
  buildMonthlyUserSubordinateReport,
  formatDailyUserWiseCsv,
  formatMonthlyUserSubordinateCsv,
} from './userWiseReports';

const hqs: HQ[] = [
  {
    id: 'hq-vns',
    code: 'VNS',
    name: 'Varanasi HQ',
    city: 'Varanasi',
    state: 'UP',
    address: 'Lanka, Varanasi',
    ownerId: 'u-admin',
  },
  {
    id: 'hq-lko',
    code: 'LKO',
    name: 'Lucknow HQ',
    city: 'Lucknow',
    state: 'UP',
    address: 'Hazratganj, Lucknow',
    ownerId: 'u-admin',
  },
];

const users: UserProfile[] = [
  {
    uid: 'u-zsm',
    employeeId: 'EMP001',
    displayName: 'Meera ZSM',
    email: 'zsm@sangam.in',
    role: 'ZSM',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedRouteIds: ['rt-zsm'],
  },
  {
    uid: 'u-asm',
    employeeId: 'EMP002',
    displayName: 'Vikram ASM',
    email: 'asm@sangam.in',
    role: 'ASM',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    managerId: 'u-zsm',
    managerName: 'Meera ZSM',
    assignedRouteIds: ['rt-asm'],
  },
  {
    uid: 'u-mr1',
    employeeId: 'EMP003',
    displayName: 'Ravi MR',
    email: 'mr1@sangam.in',
    role: 'MR',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    managerId: 'u-asm',
    managerName: 'Vikram ASM',
    assignedRouteIds: ['rt-mr1'],
    dailyRouteDate: '2026-12-15',
    dailyRouteId: 'rt-mr1',
    dailyRouteName: 'Lanka Beat',
  },
  {
    uid: 'u-mr2',
    employeeId: 'EMP004',
    displayName: 'Anita MR',
    email: 'mr2@sangam.in',
    role: 'MR',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    managerId: 'u-asm',
    managerName: 'Vikram ASM',
    assignedRouteIds: ['rt-mr2'],
  },
  {
    uid: 'u-other',
    employeeId: 'EMP009',
    displayName: 'Outside MR',
    email: 'other@sangam.in',
    role: 'MR',
    hqId: 'hq-lko',
    hqName: 'Lucknow HQ',
    assignedRouteIds: ['rt-other'],
  },
];

const routes: Route[] = [
  {
    id: 'rt-zsm',
    code: 'RT-Z1',
    name: 'Zone Key Accounts',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedUserId: 'u-zsm',
    assignedUserName: 'Meera ZSM',
    visitDay: 'Monday',
    status: 'Active',
    ownerId: 'u-zsm',
  },
  {
    id: 'rt-mr1',
    code: 'RT-M1',
    name: 'Lanka Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedUserId: 'u-mr1',
    assignedUserName: 'Ravi MR',
    visitDay: 'Tuesday',
    status: 'Active',
    ownerId: 'u-mr1',
  },
  {
    id: 'rt-other',
    code: 'RT-L1',
    name: 'Lucknow Central',
    hqId: 'hq-lko',
    hqName: 'Lucknow HQ',
    assignedUserId: 'u-other',
    assignedUserName: 'Outside MR',
    visitDay: 'Tuesday',
    status: 'Active',
    ownerId: 'u-other',
  },
];

const dealers: Dealer[] = [
  {
    id: 'dlr-1',
    code: 'DLR-001',
    name: 'Kashi Medicos',
    contactName: 'Ramesh',
    phone: '9999900001',
    email: '',
    city: 'Varanasi',
    address: 'Lanka Road',
    routeId: 'rt-mr1',
    routeName: 'Lanka Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    tier: 'Gold',
    creditStatus: 'Good',
    visitCadenceDays: 7,
    notes: '',
    ownerId: 'u-mr1',
  },
  {
    id: 'dlr-2',
    code: 'DLR-002',
    name: 'Sarnath Pharma',
    contactName: 'Suresh',
    phone: '9999900002',
    email: '',
    city: 'Varanasi',
    address: 'Sarnath',
    routeId: 'rt-mr1',
    routeName: 'Lanka Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    tier: 'Standard',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    notes: '',
    ownerId: 'u-mr1',
  },
  {
    id: 'dlr-3',
    code: 'DLR-003',
    name: 'Banaras Distributors',
    contactName: 'Ajay',
    phone: '9999900003',
    email: '',
    city: 'Varanasi',
    address: 'Sigra',
    routeId: 'rt-zsm',
    routeName: 'Zone Key Accounts',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    tier: 'Platinum',
    creditStatus: 'Good',
    visitCadenceDays: 7,
    notes: '',
    ownerId: 'u-zsm',
  },
  {
    id: 'dlr-4',
    code: 'DLR-004',
    name: 'Awadh Medicals',
    contactName: 'Nikhil',
    phone: '9999900004',
    email: '',
    city: 'Lucknow',
    address: 'Hazratganj',
    routeId: 'rt-other',
    routeName: 'Lucknow Central',
    hqId: 'hq-lko',
    hqName: 'Lucknow HQ',
    tier: 'Gold',
    creditStatus: 'Good',
    visitCadenceDays: 7,
    notes: '',
    ownerId: 'u-other',
  },
];

const products: Product[] = [
  {
    id: 'p-1',
    code: 'SG-01',
    name: 'Sangam Chyawanprash',
    category: 'Awaleh',
    packSize: '500g',
    mrp: 320,
    tradePrice: 200,
    gstPercent: 5,
    tradePriceWithTax: 210,
    status: 'Active',
    notes: '',
    ownerId: 'u-admin',
  },
  {
    id: 'p-2',
    code: 'SG-02',
    name: 'Sangam Cough Syrup',
    category: 'Syrup',
    packSize: '100ml',
    mrp: 150,
    tradePrice: 100,
    gstPercent: 12,
    tradePriceWithTax: 112,
    status: 'Active',
    notes: '',
    ownerId: 'u-admin',
  },
];

const visits: Visit[] = [
  {
    id: 'v-1',
    dealerId: 'dlr-1',
    routeId: 'rt-mr1',
    hqId: 'hq-vns',
    date: '2026-12-15',
    scheduledTime: '10:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '10:05',
    checkOutTime: '10:35',
    orderValue: 3220,
    orderItems: [
      {
        productId: 'p-1',
        productCode: 'SG-01',
        productName: 'Sangam Chyawanprash',
        packSize: '500g',
        quantity: 10,
        freeQuantity: 1,
        unitPrice: 200,
        gstPercent: 5,
        taxableAmount: 2000,
        gstAmount: 100,
        lineTotal: 2100,
      },
      {
        productId: 'p-2',
        productCode: 'SG-02',
        productName: 'Sangam Cough Syrup',
        packSize: '100ml',
        quantity: 10,
        freeQuantity: 0,
        unitPrice: 100,
        gstPercent: 12,
        taxableAmount: 1000,
        gstAmount: 120,
        lineTotal: 1120,
      },
    ],
    notes: 'Regular stock replenishment',
    outcome: 'Confirmed dispatch',
    ownerId: 'u-mr1',
  },
  {
    id: 'v-2',
    dealerId: 'dlr-2',
    routeId: 'rt-mr1',
    hqId: 'hq-vns',
    date: '2026-12-15',
    scheduledTime: '12:00',
    purpose: 'Payment Follow-up',
    status: 'Completed',
    checkInTime: '12:10',
    checkOutTime: '12:25',
    orderValue: 0,
    orderItems: [],
    notes: 'Collected pending cheque',
    outcome: 'Cheque received',
    ownerId: 'u-mr1',
  },
  {
    id: 'v-3',
    dealerId: 'dlr-3',
    routeId: 'rt-zsm',
    hqId: 'hq-vns',
    date: '2026-12-15',
    scheduledTime: '14:00',
    purpose: 'Telephonic Order',
    status: 'Completed',
    checkInTime: '',
    checkOutTime: '',
    orderValue: 2000,
    discountType: 'amount',
    discountAmount: 100,
    orderItems: [
      {
        productId: 'p-1',
        productCode: 'SG-01',
        productName: 'Sangam Chyawanprash',
        packSize: '500g',
        quantity: 10,
        freeQuantity: 0,
        unitPrice: 200,
        gstPercent: 5,
        taxableAmount: 2000,
        gstAmount: 100,
        lineTotal: 2100,
      },
    ],
    notes: 'Priority telephonic order',
    outcome: 'Order placed',
    ownerId: 'u-zsm',
  },
  {
    id: 'v-4',
    dealerId: 'dlr-1',
    routeId: 'rt-mr1',
    hqId: 'hq-vns',
    date: '2026-12-10',
    scheduledTime: '11:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '11:00',
    checkOutTime: '11:20',
    orderValue: 1120,
    orderItems: [
      {
        productId: 'p-2',
        productCode: 'SG-02',
        productName: 'Sangam Cough Syrup',
        packSize: '100ml',
        quantity: 10,
        freeQuantity: 2,
        unitPrice: 100,
        gstPercent: 12,
        taxableAmount: 1000,
        gstAmount: 120,
        lineTotal: 1120,
      },
    ],
    notes: 'Earlier month visit',
    outcome: 'Booked',
    ownerId: 'u-mr1',
  },
  {
    id: 'v-other',
    dealerId: 'dlr-4',
    routeId: 'rt-other',
    hqId: 'hq-lko',
    date: '2026-12-15',
    scheduledTime: '09:30',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '09:30',
    checkOutTime: '10:00',
    orderValue: 5000,
    orderItems: [],
    notes: 'Outside Lucknow visit',
    outcome: 'Done',
    ownerId: 'u-other',
  },
];

test('REPORT_SUBMENU_ITEMS exposes Daily Report, Monthly Summary, Party Wise, Route Wise, and Product Wise', () => {
  assert.deepEqual(
    REPORT_SUBMENU_ITEMS.map((i) => i.id),
    ['daily', 'monthly', 'party', 'route', 'product']
  );
});

test('buildDailyUserWiseReport groups Visit Detail, Orders Detail, and Product Sold user-wise within ZSM hierarchy', () => {
  const report = buildDailyUserWiseReport({
    date: '2026-12-15',
    isAdmin: false,
    currentUserId: 'u-zsm',
    allowedUserIds: ['u-zsm', 'u-asm', 'u-mr1', 'u-mr2'],
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });

  // Excludes u-other (outside hierarchy)
  assert.equal(report.totalUsersInScope, 4);
  assert.equal(report.activeUsersCount, 2); // u-zsm and u-mr1
  assert.equal(report.totalVisits, 3);
  assert.equal(report.completedVisits, 3);
  assert.equal(report.totalOrders, 2); // v-1 and v-3 (v-2 has 0 order value & 0 items)
  assert.equal(report.totalPaidUnits, 30); // 10+10+10
  assert.equal(report.totalFreeUnits, 1); // 1 free on v-1
  assert.equal(report.completedRevenue, 5220); // 3220 + 2000

  // Self comes first
  assert.equal(report.userSections[0].userId, 'u-zsm');
  assert.equal(report.userSections[0].isSelf, true);
  assert.equal(report.userSections[0].visitDetails.length, 1);
  assert.equal(report.userSections[0].orderDetails.length, 1);
  assert.equal(report.userSections[0].orderDetails[0].discountAmount, 100);
  assert.equal(report.userSections[0].productsSold.length, 1);

  // Active subordinate Ravi MR comes next with 2 visits, 1 order, 2 products sold
  const ravi = report.userSections.find((s) => s.userId === 'u-mr1');
  assert.ok(ravi);
  assert.equal(ravi.visitDetails.length, 2);
  assert.equal(ravi.orderDetails.length, 1);
  assert.equal(ravi.productsSold.length, 2);
  assert.equal(ravi.dailyRouteName, 'Lanka Beat');
  assert.equal(ravi.freeUnits, 1);

  // Inactive subordinates are retained with hasActivity = false
  const anita = report.userSections.find((s) => s.userId === 'u-mr2');
  assert.ok(anita);
  assert.equal(anita.hasActivity, false);
  assert.equal(anita.visitDetails.length, 0);

  // CSV includes all 3 sections
  const csv = formatDailyUserWiseCsv(report, 'SANGAM PHARMACEUTICALS', 'Varanasi');
  assert.match(csv, /1\. VISIT DETAIL \(USER WISE\)/);
  assert.match(csv, /2\. ORDERS DETAIL \(USER WISE\)/);
  assert.match(csv, /3\. PRODUCT SOLD \(USER WISE\)/);
  assert.doesNotMatch(csv, /Outside MR/);
});

test('buildDailyUserWiseReport locks MR to self-only even if selectedUserId is tampered', () => {
  const report = buildDailyUserWiseReport({
    date: '2026-12-15',
    isAdmin: false,
    currentUserId: 'u-mr1',
    allowedUserIds: ['u-mr1'],
    selectedUserId: 'u-zsm',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });

  assert.equal(report.isPersonalOnly, true);
  assert.equal(report.totalUsersInScope, 1);
  assert.equal(report.userSections[0].userId, 'u-mr1');
  assert.equal(report.completedRevenue, 3220);
});

test('buildMonthlyUserSubordinateReport builds Self + Subordinates rollups and per-user monthly rows', () => {
  const report = buildMonthlyUserSubordinateReport({
    month: '2026-12',
    isAdmin: false,
    currentUserId: 'u-zsm',
    allowedUserIds: ['u-zsm', 'u-asm', 'u-mr1', 'u-mr2'],
    scopeMode: 'all',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });

  // Self rollup (u-zsm)
  assert.ok(report.selfSummary);
  assert.equal(report.selfSummary.totalVisits, 1);
  assert.equal(report.selfSummary.completedRevenue, 2000);

  // Subordinates rollup (u-asm + u-mr1 + u-mr2 => 3 subordinates, 1 active with 3 visits across 2 days)
  assert.ok(report.subordinatesSummary);
  assert.equal(report.subordinatesSummary.userCount, 3);
  assert.equal(report.subordinatesSummary.activeUserCount, 1);
  assert.equal(report.subordinatesSummary.totalVisits, 3); // v-1, v-2, v-4
  assert.equal(report.subordinatesSummary.completedRevenue, 4340); // 3220 + 1120
  assert.equal(report.subordinatesSummary.paidUnits, 30); // 10+10+10
  assert.equal(report.subordinatesSummary.freeUnits, 3); // 1 + 2

  // Combined rollup
  assert.equal(report.combinedSummary.userCount, 4);
  assert.equal(report.combinedSummary.totalVisits, 4);
  assert.equal(report.combinedSummary.completedRevenue, 6340);

  // Ravi MR row has 2 active days (Dec 10 and Dec 15) and 100% dealer coverage (2/2)
  const raviRow = report.userRows.find((r) => r.userId === 'u-mr1');
  assert.ok(raviRow);
  assert.equal(raviRow.activeDays, 2);
  assert.equal(raviRow.mappedDealers, 2);
  assert.equal(raviRow.uniqueDealersVisited, 2);
  assert.equal(raviRow.dealerCoveragePct, 100);
  assert.equal(raviRow.relationship, 'Team Subordinate');

  // Vikram ASM is Direct Subordinate with 0 visits (still shown!)
  const asmRow = report.userRows.find((r) => r.userId === 'u-asm');
  assert.ok(asmRow);
  assert.equal(asmRow.relationship, 'Direct Subordinate');
  assert.equal(asmRow.totalVisits, 0);

  // Subordinates-only mode filters out self
  const subsOnly = buildMonthlyUserSubordinateReport({
    month: '2026-12',
    isAdmin: false,
    currentUserId: 'u-zsm',
    allowedUserIds: ['u-zsm', 'u-asm', 'u-mr1', 'u-mr2'],
    scopeMode: 'subordinates',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(subsOnly.selfSummary, null);
  assert.equal(subsOnly.userRows.length, 3);
  assert.equal(subsOnly.combinedSummary.completedRevenue, 4340);

  // CSV contains Self, Subordinates, and Combined rows
  const csv = formatMonthlyUserSubordinateCsv(
    report,
    'SANGAM PHARMACEUTICALS',
    'Varanasi'
  );
  assert.match(csv, /Monthly Summary \(User Wise \+ Subordinates\)/);
  assert.match(csv, /"Self"/);
  assert.match(csv, /"Subordinates"/);
  assert.match(csv, /"Combined Total"/);
  assert.doesNotMatch(csv, /Outside MR/);
});
