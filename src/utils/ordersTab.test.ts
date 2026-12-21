import test from 'node:test';
import assert from 'node:assert/strict';
import { Dealer, HQ, Product, Route, UserProfile, Visit } from '../types.ts';
import {
  A5_LANDSCAPE_MM,
  buildDateOrdersReport,
  buildDealerOrderCopiesA5Pdf,
  formatDateOrdersCsv,
  getAvailableOrderDates,
  normalizeDispatchStatus,
} from './ordersTab.ts';
import {
  getDefaultDispatchDateForDealer,
  getNextRouteVisitDate,
  validateVisitInput,
} from './visitLogic.ts';
import { formatOrderWhatsAppMessage } from './orderBilling.ts';

const hqs: HQ[] = [
  {
    id: 'hq_1',
    code: 'HQ-01',
    name: 'Varanasi HQ',
    city: 'Varanasi',
    state: 'UP',
    address: 'Sigra',
    ownerId: 'admin_1',
  },
];

const routes: Route[] = [
  {
    id: 'rt_1',
    code: 'RT-101',
    name: 'Godowlia Beat',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedUserId: 'mr_1',
    assignedUserName: 'Ravi Kumar',
    visitDay: 'Monday',
    status: 'Active',
    ownerId: 'admin_1',
  },
];

const users: UserProfile[] = [
  {
    uid: 'zsm_1',
    displayName: 'Vikram Singh',
    email: 'zsm@emp.sangamfieldline.app',
    role: 'ZSM',
    status: 'active',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedRouteIds: [],
  },
  {
    uid: 'mr_1',
    displayName: 'Ravi Kumar',
    email: 'mr1@emp.sangamfieldline.app',
    role: 'MR',
    status: 'active',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    managerId: 'zsm_1',
    assignedRouteIds: ['rt_1'],
  },
  {
    uid: 'mr_other',
    displayName: 'Outside Rep',
    email: 'mr2@emp.sangamfieldline.app',
    role: 'MR',
    status: 'active',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedRouteIds: [],
  },
];

const dealers: Dealer[] = [
  {
    id: 'dlr_1',
    code: 'DLR-101',
    name: 'Shree Ganga Medicals',
    contactName: 'Ramesh Verma',
    phone: '9839001122',
    email: '',
    city: 'Varanasi',
    address: 'Lanka Road',
    routeId: 'rt_1',
    routeName: 'Godowlia Beat',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    tier: 'Gold',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    notes: '',
    ownerId: 'mr_1',
  },
  {
    id: 'dlr_2',
    code: 'DLR-102',
    name: 'Kashi Ayurveda Store',
    contactName: 'Suresh Mishra',
    phone: '9415002233',
    email: '',
    city: 'Varanasi',
    address: 'Sigra Crossing',
    routeId: 'rt_1',
    routeName: 'Godowlia Beat',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    tier: 'Standard',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    notes: '',
    ownerId: 'mr_other',
  },
];

const products: Product[] = [
  {
    id: 'prd_1',
    code: 'SG-01',
    name: 'Sangam Liv Syrup',
    category: 'Syrup',
    packSize: '200 ml',
    mrp: 180,
    tradePrice: 120,
    gstPercent: 5,
    tradePriceWithTax: 126,
    status: 'Active',
    notes: '',
    ownerId: 'admin_1',
  },
];

const visits: Visit[] = [
  {
    id: 'v_1',
    dealerId: 'dlr_1',
    routeId: 'rt_1',
    hqId: 'hq_1',
    date: '2026-12-20',
    scheduledTime: '10:30',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '10:35',
    checkOutTime: '10:50',
    orderValue: 1260,
    orderItems: [
      {
        productId: 'prd_1',
        productCode: 'SG-01',
        productName: 'Sangam Liv Syrup',
        packSize: '200 ml',
        quantity: 10,
        freeQuantity: 1,
        unitPrice: 120,
        gstPercent: 5,
        taxableAmount: 1200,
        gstAmount: 60,
        lineTotal: 1260,
      },
    ],
    discountType: 'percent',
    discountPercent: 5,
    discountAmount: 63,
    notes: 'Urgent morning dispatch',
    outcome: 'Confirmed',
    ownerId: 'mr_1',
  },
  {
    id: 'v_2',
    dealerId: 'dlr_1',
    routeId: 'rt_1',
    hqId: 'hq_1',
    date: '2026-12-20',
    scheduledTime: '14:00',
    purpose: 'Telephonic Order',
    status: 'Completed',
    checkInTime: '14:00',
    checkOutTime: '14:05',
    orderValue: 630,
    orderItems: [
      {
        productId: 'prd_1',
        productCode: 'SG-01',
        productName: 'Sangam Liv Syrup',
        packSize: '200 ml',
        quantity: 5,
        freeQuantity: 0,
        unitPrice: 120,
        gstPercent: 5,
        taxableAmount: 600,
        gstAmount: 30,
        lineTotal: 630,
      },
    ],
    notes: 'Add to morning bill',
    outcome: 'Phone confirmed',
    ownerId: 'zsm_1',
  },
  {
    id: 'v_cancelled',
    dealerId: 'dlr_1',
    routeId: 'rt_1',
    hqId: 'hq_1',
    date: '2026-12-20',
    scheduledTime: '16:00',
    purpose: 'Order Collection',
    status: 'Cancelled',
    checkInTime: '',
    checkOutTime: '',
    orderValue: 500,
    orderItems: [],
    notes: '',
    outcome: '',
    ownerId: 'mr_1',
  },
  {
    id: 'v_zero',
    dealerId: 'dlr_1',
    routeId: 'rt_1',
    hqId: 'hq_1',
    date: '2026-12-20',
    scheduledTime: '17:00',
    purpose: 'Payment Follow-up',
    status: 'Completed',
    checkInTime: '17:00',
    checkOutTime: '17:15',
    orderValue: 0,
    orderItems: [],
    notes: '',
    outcome: 'No order',
    ownerId: 'mr_1',
  },
  {
    id: 'v_outside',
    dealerId: 'dlr_2',
    routeId: 'rt_1',
    hqId: 'hq_1',
    date: '2026-12-20',
    scheduledTime: '11:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '11:00',
    checkOutTime: '11:20',
    orderValue: 1000,
    orderItems: [],
    notes: '',
    outcome: '',
    ownerId: 'mr_other',
  },
  {
    id: 'v_prev_day',
    dealerId: 'dlr_1',
    routeId: 'rt_1',
    hqId: 'hq_1',
    date: '2026-12-19',
    scheduledTime: '10:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '10:00',
    checkOutTime: '10:15',
    orderValue: 450,
    orderItems: [],
    notes: '',
    outcome: '',
    ownerId: 'mr_1',
  },
];

test('buildDateOrdersReport groups multiple orders per dealer and enforces hierarchy scope', () => {
  const zsmReport = buildDateOrdersReport({
    date: '2026-12-20',
    isAdmin: false,
    currentUserId: 'zsm_1',
    allowedUserIds: ['zsm_1', 'mr_1'],
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });

  assert.equal(zsmReport.orders.length, 2);
  assert.equal(zsmReport.dealerCopies.length, 1);

  const copy = zsmReport.dealerCopies[0];
  assert.equal(copy.dealerId, 'dlr_1');
  assert.equal(copy.orderCount, 2);
  assert.equal(copy.totalPaidQty, 15);
  assert.equal(copy.totalFreeQty, 1);
  assert.equal(copy.tradeSubtotal, 1800);
  assert.equal(copy.totalGst, 90);
  assert.equal(copy.grossTotal, 1890);
  assert.equal(copy.discountAmount, 63);
  assert.equal(copy.netTotal, 1827);
  assert.equal(copy.gstSlabs.length, 1);
  assert.equal(copy.gstSlabs[0].gstPercent, 5);
  assert.equal(copy.gstSlabs[0].gstAmount, 90);
});

test('buildDateOrdersReport locks MR to self-only and filters telephonic orders', () => {
  const mrReport = buildDateOrdersReport({
    date: '2026-12-20',
    isAdmin: false,
    currentUserId: 'mr_1',
    allowedUserIds: ['mr_1'],
    salespersonId: 'mr_other',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(mrReport.orders.length, 1);
  assert.equal(mrReport.orders[0].visitId, 'v_1');

  const teleOnly = buildDateOrdersReport({
    date: '2026-12-20',
    isAdmin: true,
    currentUserId: 'admin_1',
    allowedUserIds: [],
    channel: 'telephonic',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(teleOnly.orders.length, 1);
  assert.equal(teleOnly.orders[0].visitId, 'v_2');
});

test('buildDealerOrderCopiesA5Pdf creates authentic A5 landscape pages and CSV includes BOM', () => {
  const report = buildDateOrdersReport({
    date: '2026-12-20',
    isAdmin: true,
    currentUserId: 'admin_1',
    allowedUserIds: [],
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(report.dealerCopies.length, 2);
  // Lump sum fallback line item exists for dlr_2
  const dlr2 = report.dealerCopies.find((c) => c.dealerId === 'dlr_2');
  assert.ok(dlr2);
  assert.equal(dlr2.hasLumpSumOnly, true);
  assert.equal(dlr2.netTotal, 1000);

  const doc = buildDealerOrderCopiesA5Pdf({
    copies: report.dealerCopies,
    companyName: 'SANGAM PHARMACEUTICALS',
    companyAddress: 'Lanka, Varanasi',
  });
  assert.equal(doc.getNumberOfPages(), 2);
  assert.ok(Math.abs(doc.internal.pageSize.getWidth() - A5_LANDSCAPE_MM.width) < 0.5);
  assert.ok(Math.abs(doc.internal.pageSize.getHeight() - A5_LANDSCAPE_MM.height) < 0.5);

  const csv = formatDateOrdersCsv(report, 'SANGAM PHARMACEUTICALS', 'Lanka, Varanasi');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Shree Ganga Medicals'));
  assert.ok(csv.includes('Kashi Ayurveda Store'));

  const dates = getAvailableOrderDates({
    visits,
    todayIso: '2026-12-20',
    isAdmin: false,
    currentUserId: 'mr_1',
    allowedUserIds: ['mr_1'],
  });
  assert.deepEqual(dates, ['2026-12-20', '2026-12-19']);
});

test('dispatch date defaults to next visiting day of route and propagates across order flows', () => {
  // 2026-12-20 is Sunday
  assert.equal(getNextRouteVisitDate('Monday', '2026-12-20'), '2026-12-21');
  // 2026-12-21 is Monday -> next Monday is 7 days later
  assert.equal(getNextRouteVisitDate('Monday', '2026-12-21'), '2026-12-28');
  // 2026-12-22 is Tuesday -> next Monday is 6 days later
  assert.equal(getNextRouteVisitDate('Monday', '2026-12-22'), '2026-12-28');
  // 2026-12-21 is Monday -> next Wednesday is 2 days later
  assert.equal(getNextRouteVisitDate('Wednesday', '2026-12-21'), '2026-12-23');
  // Flexible / empty -> next day
  assert.equal(getNextRouteVisitDate('Flexible', '2026-12-20'), '2026-12-21');
  assert.equal(getNextRouteVisitDate('', '2026-12-20'), '2026-12-21');

  const dlrInfo = getDefaultDispatchDateForDealer(dealers[0], routes, '2026-12-21');
  assert.equal(dlrInfo.date, '2026-12-28');
  assert.equal(dlrInfo.visitDay, 'Monday');
  assert.equal(dlrInfo.isRouteScheduled, true);

  const badValidation = validateVisitInput({
    dealerId: 'dlr_1',
    date: '2026-12-20',
    purpose: 'Order Collection',
    status: 'Completed',
    orderValue: '100',
    dispatchDate: '20-12-2026',
    notes: '',
  });
  assert.ok(badValidation.dispatchDate);

  const visitsWithDispatch: Visit[] = visits.map((v) =>
    v.id === 'v_1' ? { ...v, dispatchDate: '2026-12-21' } : v
  );
  const report = buildDateOrdersReport({
    date: '2026-12-20',
    isAdmin: true,
    currentUserId: 'admin_1',
    allowedUserIds: [],
    visits: visitsWithDispatch,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  const dlr1 = report.dealerCopies.find((c) => c.dealerId === 'dlr_1');
  assert.ok(dlr1);
  assert.deepEqual(dlr1.dispatchDates, ['2026-12-21']);
  assert.ok(dlr1.dispatchDateLabel.length > 0);

  const csv = formatDateOrdersCsv(report, 'SANGAM PHARMACEUTICALS', 'Lanka, Varanasi');
  assert.ok(csv.includes('Dispatch Date'));
  assert.ok(csv.includes('2026-12-21'));

  const wa = formatOrderWhatsAppMessage(
    {
      visitId: 'v_1',
      dealerId: 'dlr_1',
      dealerName: 'Shree Ganga Medicals',
      dealerCode: 'SG-D1',
      dealerPhone: '9876543210',
      dealerRouteName: 'Sigra Route',
      date: '2026-12-20',
      dispatchDate: '2026-12-21',
      purpose: 'Order Collection',
      salespersonName: 'Rahul',
      orderItems: [],
      orderValue: 1200,
    },
    'SANGAM PHARMACEUTICALS'
  );
  assert.ok(wa.includes('Dispatch Date:'));
  assert.ok(wa.includes('21 Dec 2026'));
});

test('buildDateOrdersReport and getAvailableOrderDates filter by dispatchDate when dateBasis is dispatch', () => {
  const mixedVisits: Visit[] = visits.map((v) => {
    if (v.id === 'v_1') return { ...v, dispatchDate: '2026-12-23' };
    if (v.id === 'v_prev_day') return { ...v, dispatchDate: '2026-12-23' };
    if (v.id === 'v_2') return { ...v, dispatchDate: '2026-12-28' };
    return v;
  });

  const dispatchDates = getAvailableOrderDates({
    visits: mixedVisits,
    todayIso: '2026-12-20',
    isAdmin: true,
    currentUserId: 'admin_1',
    allowedUserIds: [],
    dateBasis: 'dispatch',
  });
  assert.deepEqual(dispatchDates, ['2026-12-28', '2026-12-23', '2026-12-20']);

  const dispatchReport = buildDateOrdersReport({
    date: '2026-12-23',
    dateBasis: 'dispatch',
    isAdmin: true,
    currentUserId: 'admin_1',
    allowedUserIds: [],
    visits: mixedVisits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });

  assert.equal(dispatchReport.dateBasis, 'dispatch');
  assert.equal(dispatchReport.orders.length, 2);
  assert.deepEqual(
    dispatchReport.orders.map((o) => o.visitId).sort(),
    ['v_1', 'v_prev_day']
  );
  assert.equal(dispatchReport.dealerCopies.length, 1);
  const copy = dispatchReport.dealerCopies[0];
  assert.equal(copy.dateBasis, 'dispatch');
  assert.deepEqual(copy.orderDates, ['2026-12-19', '2026-12-20']);
  assert.ok(copy.orderDateLabel.includes(', '));

  const csv = formatDateOrdersCsv(
    dispatchReport,
    'SANGAM PHARMACEUTICALS',
    'Lanka, Varanasi'
  );
  assert.ok(csv.includes('Dispatch Order List'));
});

test('dispatchStatus defaults to Pending, detects mixed status per dealer, filters orders, and exports to CSV', () => {
  assert.equal(normalizeDispatchStatus(undefined), 'Pending');
  assert.equal(normalizeDispatchStatus('InvalidStatus'), 'Pending');
  assert.equal(normalizeDispatchStatus('Packed'), 'Packed');

  const statusVisits: Visit[] = visits.map((v) => {
    if (v.id === 'v_1') return { ...v, dispatchStatus: 'Packed' };
    if (v.id === 'v_2') return { ...v, dispatchStatus: 'Dispatched' };
    return v;
  });

  const allReport = buildDateOrdersReport({
    date: '2026-12-20',
    isAdmin: true,
    currentUserId: 'admin_1',
    allowedUserIds: [],
    visits: statusVisits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });

  assert.equal(allReport.dispatchStatusCounts.Pending, 1); // v_outside
  assert.equal(allReport.dispatchStatusCounts.Packed, 1); // v_1
  assert.equal(allReport.dispatchStatusCounts.Dispatched, 1); // v_2
  assert.equal(allReport.dispatchStatusCounts.Delivered, 0);

  const dlr1 = allReport.dealerCopies.find((c) => c.dealerId === 'dlr_1');
  assert.ok(dlr1);
  assert.equal(dlr1.hasMixedDispatchStatus, true);
  assert.deepEqual(dlr1.dispatchStatuses.sort(), ['Dispatched', 'Packed']);

  const packedOnly = buildDateOrdersReport({
    date: '2026-12-20',
    isAdmin: true,
    currentUserId: 'admin_1',
    allowedUserIds: [],
    dispatchStatus: 'Packed',
    visits: statusVisits,
    dealers,
    routes,
    hqs,
    users,
    products,
  });
  assert.equal(packedOnly.orders.length, 1);
  assert.equal(packedOnly.orders[0].visitId, 'v_1');
  assert.equal(packedOnly.dealerCopies[0].hasMixedDispatchStatus, false);
  assert.equal(packedOnly.dealerCopies[0].dispatchStatus, 'Packed');
  // Counts remain unfiltered so dropdown options stay accurate
  assert.equal(packedOnly.dispatchStatusCounts.Dispatched, 1);

  const csv = formatDateOrdersCsv(
    packedOnly,
    'SANGAM PHARMACEUTICALS',
    'Lanka, Varanasi'
  );
  assert.ok(csv.includes('Dispatch Status'));
  assert.ok(csv.includes('Packed'));
});

