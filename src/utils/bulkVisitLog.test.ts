import test from 'node:test';
import assert from 'node:assert/strict';
import { Dealer, Route, UserProfile, Visit } from '../types';
import {
  buildBulkVisitDealerRows,
  buildBulkVisitPlan,
  getBulkVisitRouteOptions,
} from './bulkVisitLog';

const sampleRoutes: Route[] = [
  {
    id: 'rt_1',
    code: 'RT-VNS-01',
    name: 'Lanka – Assi Beat',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedUserId: 'mr_1',
    assignedUserName: 'Ravi Verma',
    visitDay: 'Monday',
    status: 'Active',
    ownerId: 'mr_1',
  },
  {
    id: 'rt_2',
    code: 'RT-VNS-02',
    name: 'Sigra – Cantt Beat',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedUserId: 'zsm_1',
    assignedUserName: 'Gaurav ZSM',
    visitDay: 'Tuesday',
    status: 'Active',
    ownerId: 'zsm_1',
  },
];

const sampleDealers: Dealer[] = [
  {
    id: 'd_1',
    code: 'DLR-001',
    name: 'Kashi Medical',
    contactName: 'Ramesh',
    phone: '9839000001',
    email: '',
    city: 'Varanasi',
    address: 'Lanka',
    routeId: 'rt_1',
    routeName: 'Lanka – Assi Beat',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    tier: 'Gold',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    notes: '',
    ownerId: 'mr_1',
  },
  {
    id: 'd_2',
    code: 'DLR-002',
    name: 'Ganga Pharma',
    contactName: 'Suresh',
    phone: '9839000002',
    email: '',
    city: 'Varanasi',
    address: 'Assi',
    routeId: 'rt_1',
    routeName: 'Lanka – Assi Beat',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    tier: 'Standard',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    notes: '',
    ownerId: 'mr_1',
  },
  {
    id: 'd_3',
    code: 'DLR-003',
    name: 'Cantt Distributors',
    contactName: 'Mahesh',
    phone: '9839000003',
    email: '',
    city: 'Varanasi',
    address: 'Cantt',
    routeId: 'rt_2',
    routeName: 'Sigra – Cantt Beat',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    tier: 'Platinum',
    creditStatus: 'Good',
    visitCadenceDays: 7,
    notes: '',
    ownerId: 'zsm_1',
  },
];

const sampleVisits: Visit[] = [
  {
    id: 'v_1',
    dealerId: 'd_1',
    routeId: 'rt_1',
    hqId: 'hq_1',
    date: '2026-12-14',
    scheduledTime: '10:00',
    purpose: 'Order Collection',
    status: 'Scheduled',
    checkInTime: '',
    checkOutTime: '',
    orderValue: 0,
    notes: '',
    outcome: '',
    ownerId: 'mr_1',
  },
  {
    id: 'v_cancelled',
    dealerId: 'd_2',
    routeId: 'rt_1',
    hqId: 'hq_1',
    date: '2026-12-14',
    scheduledTime: '11:00',
    purpose: 'Order Collection',
    status: 'Cancelled',
    checkInTime: '',
    checkOutTime: '',
    orderValue: 0,
    notes: '',
    outcome: '',
    ownerId: 'mr_1',
  },
];

test('getBulkVisitRouteOptions prioritizes assignee routes and retains other accessible routes', () => {
  const assignee: Pick<UserProfile, 'uid' | 'assignedRouteIds'> = {
    uid: 'mr_1',
    assignedRouteIds: ['rt_1'],
  };
  const { assigneeRoutes, otherRoutes, allOptions } = getBulkVisitRouteOptions({
    routes: sampleRoutes,
    assigneeUid: 'mr_1',
    assigneeProfile: assignee,
    showAllAccessibleRoutes: true,
  });
  assert.deepEqual(
    assigneeRoutes.map((r) => r.id),
    ['rt_1']
  );
  assert.deepEqual(
    otherRoutes.map((r) => r.id),
    ['rt_2']
  );
  assert.equal(allOptions.length, 2);
});

test('buildBulkVisitDealerRows filters by route, flags existing visits, and ignores cancelled visits', () => {
  const rows = buildBulkVisitDealerRows({
    dealers: sampleDealers,
    routes: sampleRoutes,
    visits: sampleVisits,
    date: '2026-12-14',
    assigneeUid: 'mr_1',
    routeId: 'rt_1',
  });
  assert.equal(rows.length, 2);
  // Unscheduled dealer comes first
  assert.equal(rows[0].dealer.id, 'd_2');
  assert.equal(rows[0].isAlreadyScheduledOnDate, false);
  // Already scheduled dealer is flagged and sorted after unscheduled
  assert.equal(rows[1].dealer.id, 'd_1');
  assert.equal(rows[1].isAlreadyScheduledOnDate, true);

  const unscheduledOnly = buildBulkVisitDealerRows({
    dealers: sampleDealers,
    routes: sampleRoutes,
    visits: sampleVisits,
    date: '2026-12-14',
    assigneeUid: 'mr_1',
    routeId: 'rt_1',
    unscheduledOnly: true,
  });
  assert.deepEqual(
    unscheduledOnly.map((r) => r.dealer.id),
    ['d_2']
  );
});

test('buildBulkVisitPlan builds multi-dealer payloads with per-dealer overrides and duplicate skipping', () => {
  const dealersById = new Map(sampleDealers.map((d) => [d.id, d]));
  const result = buildBulkVisitPlan({
    date: '2026-12-14',
    assigneeUid: 'mr_1',
    selectedDealerIds: ['d_1', 'd_2', 'd_3'],
    dealersById,
    defaultPurpose: 'Order Collection',
    defaultStatus: 'Scheduled',
    sharedNotes: 'Monthly stock check',
    overrides: {
      d_3: { purpose: 'Payment Follow-up', notes: 'Collect invoice balance' },
    },
    skipAlreadyScheduled: true,
    existingVisitDealerIdsOnDate: new Set(['d_1']),
  });

  assert.deepEqual(result.errors, {});
  assert.equal(result.skippedCount, 1);
  assert.equal(result.items.length, 2);

  assert.equal(result.items[0].dealerId, 'd_2');
  assert.equal(result.items[0].ownerId, 'mr_1');
  assert.equal(result.items[0].purpose, 'Order Collection');
  assert.equal(result.items[0].notes, 'Monthly stock check');

  assert.equal(result.items[1].dealerId, 'd_3');
  assert.equal(result.items[1].ownerId, 'mr_1');
  assert.equal(result.items[1].purpose, 'Payment Follow-up');
  assert.equal(result.items[1].notes, 'Collect invoice balance');
});

test('buildBulkVisitPlan validates date, assignee, and non-empty selection', () => {
  const dealersById = new Map(sampleDealers.map((d) => [d.id, d]));
  const invalid = buildBulkVisitPlan({
    date: 'not-a-date',
    assigneeUid: '',
    selectedDealerIds: [],
    dealersById,
    defaultPurpose: 'Order Collection',
    defaultStatus: 'Scheduled',
    sharedNotes: '',
  });
  assert.ok(invalid.errors.date);
  assert.ok(invalid.errors.assigneeUid);
  assert.ok(invalid.errors.dealers);
  assert.equal(invalid.items.length, 0);
});
