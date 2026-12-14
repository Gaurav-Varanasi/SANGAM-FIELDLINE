import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { Dealer, HQ, Product, Route, UserProfile, Visit } from '../types';
import {
  buildOrdersExcelReport,
  buildOrdersExcelWorkbook,
} from './ordersExcelReport';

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
    uid: 'u-asm',
    displayName: 'Priya ASM',
    email: 'asm@sangam.in',
    role: 'ASM',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedRouteIds: ['rt-1'],
    managerId: 'u-admin',
    supervisorIds: ['u-admin'],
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
    supervisorIds: ['u-asm', 'u-admin'],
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
    id: 'vis-1',
    dealerId: 'd-1',
    routeId: 'rt-1',
    hqId: 'hq-vns',
    date: '2026-12-10',
    scheduledTime: '10:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '10:05',
    checkOutTime: '10:30',
    orderValue: 1209.6,
    discountType: 'percent',
    discountPercent: 10,
    discountAmount: 134.4,
    orderItems: [
      {
        productId: 'p-1',
        productCode: 'AYU-01',
        productName: 'Ashwagandharisht',
        packSize: '450 ml',
        quantity: 10,
        freeQuantity: 2,
        unitPrice: 120,
        gstPercent: 12,
        taxableAmount: 1200,
        gstAmount: 144,
        lineTotal: 1344,
      },
    ],
    notes: 'Urgent dispatch',
    outcome: 'Confirmed',
    ownerId: 'u-asm',
  },
  {
    id: 'vis-2',
    dealerId: 'd-2',
    routeId: 'rt-2',
    hqId: 'hq-vns',
    date: '2026-12-11',
    scheduledTime: '14:15',
    purpose: 'Telephonic Order',
    status: 'Completed',
    checkInTime: '14:15',
    checkOutTime: '14:15',
    orderValue: 1302,
    orderItems: [
      {
        productId: 'p-1',
        productCode: 'AYU-01',
        productName: 'Ashwagandharisht',
        packSize: '450 ml',
        quantity: 5,
        freeQuantity: 1,
        unitPrice: 120,
        gstPercent: 12,
        taxableAmount: 600,
        gstAmount: 72,
        lineTotal: 672,
      },
      {
        productId: 'p-2',
        productCode: 'AYU-02',
        productName: 'Triphala Churan',
        packSize: '100 g',
        quantity: 10,
        freeQuantity: 0,
        unitPrice: 60,
        gstPercent: 5,
        taxableAmount: 600,
        gstAmount: 30,
        lineTotal: 630,
      },
    ],
    notes: 'Phone order by Mahesh',
    outcome: 'Telephonic order received',
    ownerId: 'u-mr-1',
  },
  {
    id: 'vis-zero',
    dealerId: 'd-2',
    routeId: 'rt-2',
    hqId: 'hq-vns',
    date: '2026-12-11',
    scheduledTime: '16:00',
    purpose: 'Stock Audit',
    status: 'Completed',
    checkInTime: '16:00',
    checkOutTime: '16:20',
    orderValue: 0,
    notes: 'No order placed',
    outcome: 'Checked stock',
    ownerId: 'u-mr-1',
  },
  {
    id: 'vis-cancelled',
    dealerId: 'd-2',
    routeId: 'rt-2',
    hqId: 'hq-vns',
    date: '2026-12-11',
    scheduledTime: '17:00',
    purpose: 'Order Collection',
    status: 'Cancelled',
    checkInTime: '',
    checkOutTime: '',
    orderValue: 5000,
    notes: 'Cancelled',
    outcome: '',
    ownerId: 'u-mr-1',
  },
  {
    id: 'vis-lump',
    dealerId: 'd-4',
    routeId: 'rt-3',
    hqId: 'hq-lko',
    date: '2026-12-12',
    scheduledTime: '11:30',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '11:30',
    checkOutTime: '11:50',
    orderValue: 2500,
    notes: 'Manual lump sum',
    outcome: 'Booked',
    ownerId: 'u-mr-other',
  },
];

test('buildOrdersExcelReport enforces MR/ASM/Admin scopes and excludes zero-order & cancelled visits', () => {
  // MR cannot spy on other reps
  const mrReport = buildOrdersExcelReport({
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
  assert.equal(mrReport.totalOrders, 1);
  assert.equal(mrReport.totalItemLines, 2);
  assert.equal(mrReport.orderRows[0].visitId, 'vis-2');
  assert.equal(mrReport.orderRows[0].routeCode, 'RT-SGR');
  assert.equal(mrReport.orderRows[0].routeName, 'Sigra Beat');
  assert.equal(mrReport.orderRows[0].orderChannel, 'Telephonic Order');
  assert.equal(mrReport.totalPaidQty, 15);
  assert.equal(mrReport.totalFreeQty, 1);
  assert.equal(mrReport.totalTradeValue, 1200);
  assert.equal(mrReport.totalGstAmount, 102);
  assert.equal(mrReport.totalNetOrderValue, 1302);

  // ASM sees self + subordinate (vis-1 + vis-2), excludes Lucknow MR
  const asmReport = buildOrdersExcelReport({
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
  assert.equal(asmReport.totalOrders, 2);
  assert.equal(asmReport.totalItemLines, 3);
  assert.equal(asmReport.totalPaidQty, 25);
  assert.equal(asmReport.totalFreeQty, 3);
  assert.equal(asmReport.totalTradeValue, 2400);
  assert.equal(asmReport.totalGstAmount, 246);
  assert.equal(asmReport.totalDiscountAmount, 134.4);
  assert.equal(asmReport.totalNetOrderValue, 2511.6);
  assert.equal(asmReport.dateSalesmanRouteRows.length, 2);
  assert.equal(asmReport.salesmanRouteRows.length, 2);
  // Sorted date ascending: 2026-12-10 first, then 2026-12-11
  assert.equal(asmReport.dateSalesmanRouteRows[0].date, '2026-12-10');
  assert.equal(asmReport.dateSalesmanRouteRows[0].salespersonName, 'Priya ASM');
  assert.equal(asmReport.dateSalesmanRouteRows[0].routeName, 'Lanka Beat');
  assert.equal(asmReport.dateSalesmanRouteRows[1].date, '2026-12-11');
  assert.equal(asmReport.dateSalesmanRouteRows[1].salespersonName, 'Ravi MR');
  assert.equal(asmReport.dateSalesmanRouteRows[1].routeName, 'Sigra Beat');

  // Route + Date + Channel filters
  const filteredTelephonic = buildOrdersExcelReport({
    isAdmin: true,
    currentUserId: 'u-admin',
    dateFrom: '2026-12-11',
    dateTo: '2026-12-11',
    routeId: 'rt-2',
    orderChannel: 'Telephonic',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(filteredTelephonic.totalOrders, 1);
  assert.equal(filteredTelephonic.orderRows[0].visitId, 'vis-2');
});

test('buildOrdersExcelWorkbook generates 4 formatted Excel sheets with all order details, lump-sum fallback, and numeric totals', () => {
  const adminReport = buildOrdersExcelReport({
    isAdmin: true,
    currentUserId: 'u-admin',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });

  // Includes vis-1, vis-2, and vis-lump (3 orders; 4 item rows including lump-sum row)
  assert.equal(adminReport.totalOrders, 3);
  assert.equal(adminReport.totalItemLines, 4);
  assert.equal(adminReport.totalNetOrderValue, 5011.6);

  const built = buildOrdersExcelWorkbook({
    report: adminReport,
    companyName: 'Sangam Pharmaceuticals',
    companyAddress: 'Lanka, Varanasi',
    generatedDateIso: '2026-12-12',
    filenameHint: 'dec-2026',
  });

  assert.deepEqual(built.sheetNames, [
    'Order Details (Items)',
    'Order Summary',
    'Date & Salesman Wise',
    'Salesman & Route Summary',
  ]);
  assert.equal(
    built.filename,
    'sangam-orders-date-salesman-route-dec-2026-2026-12-12.xlsx'
  );

  // Round-trip write & read via XLSX buffer to verify real Excel file integrity
  const buffer = XLSX.write(built.workbook, { type: 'buffer', bookType: 'xlsx' });
  const parsed = XLSX.read(buffer, { type: 'buffer' });
  assert.deepEqual(parsed.SheetNames, built.sheetNames);

  const itemsAoA = XLSX.utils.sheet_to_json<Array<string | number>>(
    parsed.Sheets['Order Details (Items)'],
    { header: 1 }
  );
  // Row 7 (0-indexed) is the header row after the 7-row meta header
  assert.equal(itemsAoA[7][0], 'Date');
  assert.equal(itemsAoA[7][5], 'Salesman');
  assert.equal(itemsAoA[7][8], 'Route Code');
  assert.equal(itemsAoA[7][9], 'Route Name');
  assert.equal(itemsAoA[7][17], 'Category');
  assert.equal(itemsAoA[7][22], 'Free Qty');
  assert.equal(itemsAoA[7][26], 'GST Amount (INR)');
  assert.equal(itemsAoA[7][28], 'Order Discount (INR)');
  assert.equal(itemsAoA[7][29], 'Order Net Value (INR)');

  // First item row (vis-1)
  assert.equal(itemsAoA[8][0], '2026-12-10');
  assert.equal(itemsAoA[8][5], 'Priya ASM');
  assert.equal(itemsAoA[8][9], 'Lanka Beat');
  assert.equal(itemsAoA[8][16], 'Ashwagandharisht');
  assert.equal(itemsAoA[8][21], 10);
  assert.equal(itemsAoA[8][22], 2);
  assert.equal(itemsAoA[8][24], 1200);
  assert.equal(itemsAoA[8][26], 144);
  assert.equal(itemsAoA[8][28], 134.4);
  assert.equal(itemsAoA[8][29], 1209.6);

  // Lump-sum order row preserved
  const lumpRow = itemsAoA.find((row) => row[15] === 'LUMP-SUM');
  assert.ok(lumpRow);
  assert.equal(lumpRow[5], 'Suresh Other MR');
  assert.equal(lumpRow[9], 'Lucknow Central');
  assert.equal(lumpRow[29], 2500);

  // Date & Salesman Wise sheet includes grand total matching totalNetOrderValue
  const dsrAoA = XLSX.utils.sheet_to_json<Array<string | number>>(
    parsed.Sheets['Date & Salesman Wise'],
    { header: 1 }
  );
  const grandTotalRow = dsrAoA[dsrAoA.length - 1];
  assert.equal(grandTotalRow[0], 'GRAND TOTAL');
  assert.equal(grandTotalRow[6], 3); // 3 orders
  assert.equal(grandTotalRow[18], 5011.6); // net order value
});
