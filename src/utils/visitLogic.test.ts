import test from 'node:test';
import assert from 'node:assert/strict';
import { TODAY_ISO, buildUserSeedData } from '../data/seedData';
import {
  AUDIT_LIMITS,
  PRODUCT_CATEGORIES,
  aggregateOrdersByItem,
  aggregateOrdersByParty,
  buildFieldChangeEntries,
  buildProductDealerMap,
  buildSalespersonLocationRows,
  calculateOrderItemsTotal,
  calculateOrderLineTotal,
  calculateTradePriceWithTax,
  calculateVisitDurationMinutes,
  computeDailyGoalProgress,
  computeOverviewMetrics,
  computeUserActivitySummaries,
  daysBetweenIso,
  emailToInviteId,
  enrichDealers,
  extractAdminOrderLines,
  filterAdminOrderLines,
  filterAuditLogs,
  filterAssignableSalespeople,
  filterDealers,
  filterDealersForVisitModal,
  filterPendingInvites,
  filterProducts,
  filterRecordsByOwner,
  filterVisits,
  formatAuditTimestamp,
  formatCurrency,
  formatCurrencyExact,
  formatGpsCoords,
  formatMonthName,
  formatOrderLinesCsv,
  formatRelativeLocationTime,
  formatShortDate,
  formatVisitsCsv,
  generateNextDealerCode,
  generateNextProductCode,
  generateNextRouteCode,
  getActiveDailyRoute,
  getDealersForSelectedPersonAndRoute,
  getDealersForTelephonicOrder,
  getInitials,
  getLocalTodayIso,
  getLocationFreshness,
  getRecommendedDailyRoute,
  getRoutesAssignedToPerson,
  getWeekdayNameFromIso,
  hasLegacySampleData,
  hasValidGpsCoords,
  isFollowUpOverdue,
  isSalesperson,
  isTelephonicOrder,
  isUserBlocked,
  mergeDealerProductIds,
  normalizeEmail,
  parseGpsCoordinatePair,
  resolveDealerProducts,
  resolveProductOrderRate,
  sanitizeLocationAccuracy,
  sanitizeProductIds,
  sanitizeProductPricing,
  sanitizeVisitOrderItems,
  shouldPromptDailyRouteSelection,
  validateDailyVisitGoal,
  validateDealerInput,
  validateFollowUpInput,
  validateHQInput,
  validateProductInput,
  validateRouteInput,
  validateUserEditInput,
  validateUserInviteInput,
  validateVisitInput,
} from './visitLogic';

const seed = buildUserSeedData('rep12345', 'Rohan Mehta');

test('daysBetweenIso computes exact calendar day delta', () => {
  assert.equal(daysBetweenIso('2026-11-12', '2026-12-04'), 22);
  assert.equal(daysBetweenIso('2026-12-04', '2026-12-04'), 0);
});

test('filterVisits filters by status, routeId, and search query', () => {
  const route1 = seed.routes[0];
  const route1Completed = filterVisits(seed.visits, seed.dealers, seed.routes, {
    search: '',
    status: 'Completed',
    routeId: route1.id,
  });
  assert.ok(route1Completed.length >= 2);
  assert.ok(route1Completed.every((v) => v.status === 'Completed' && v.routeId === route1.id));

  const byRouteName = filterVisits(seed.visits, seed.dealers, seed.routes, {
    search: 'Civil Lines',
    status: 'All',
    routeId: 'All',
  });
  assert.equal(byRouteName.length, 2);
});

test('enrichDealers calculates last visit, totals, upcoming visits, and attention flag', () => {
  const enriched = enrichDealers(seed.dealers, seed.visits, seed.followUps, TODAY_ISO);
  const assiGhat = enriched.find((d) => d.name === 'Assi Ghat Pharmacy & Co.');
  assert.ok(assiGhat);
  assert.equal(assiGhat.lastVisitDate, '2026-11-12');
  assert.equal(assiGhat.daysSinceLastVisit, 22);
  assert.equal(assiGhat.needsAttention, true);

  const sarnath = enriched.find((d) => d.name === 'Sarnath Drug House');
  assert.ok(sarnath);
  assert.equal(sarnath.hasUpcomingVisit, true);
  assert.equal(sarnath.needsAttention, false);
});

test('filterDealers filters by routeId and sorts by orderVolume descending', () => {
  const enriched = enrichDealers(seed.dealers, seed.visits, seed.followUps, TODAY_ISO);
  const route1Id = seed.routes[0].id;
  const filtered = filterDealers(enriched, {
    search: '',
    hqId: 'All',
    routeId: route1Id,
    sortBy: 'orderVolume',
  });
  assert.ok(filtered.length === 2);
  assert.ok(filtered.every((d) => d.routeId === route1Id));
  assert.ok(filtered[0].totalOrderValue >= filtered[1].totalOrderValue);
});

test('filterDealers filters by hqId alone and combined with routeId', () => {
  const enriched = enrichDealers(seed.dealers, seed.visits, seed.followUps, TODAY_ISO);
  const targetHqId = seed.hqs[0].id;
  const byHq = filterDealers(enriched, {
    search: '',
    hqId: targetHqId,
    routeId: 'All',
    sortBy: 'name',
  });
  assert.ok(byHq.length > 0);
  assert.ok(byHq.every((d) => d.hqId === targetHqId));

  const otherHqId = seed.hqs[1]?.id ?? 'hq-nonexistent';
  const mismatched = filterDealers(enriched, {
    search: '',
    hqId: otherHqId,
    routeId: seed.routes[0].id,
    sortBy: 'name',
  });
  assert.equal(mismatched.length, 0);
});

test('computeOverviewMetrics returns accurate counts and December revenue', () => {
  const metrics = computeOverviewMetrics(
    seed.visits,
    seed.dealers,
    seed.followUps,
    TODAY_ISO
  );
  assert.equal(metrics.todayTotal, 4);
  assert.equal(metrics.todayCompleted, 1);
  assert.equal(metrics.todayInProgress, 1);
  assert.equal(metrics.monthCompletedVisits, 2);
  assert.equal(metrics.monthOrderValue, 184000 + 112500);
  assert.equal(metrics.openFollowUps, 4);
  assert.equal(metrics.overdueFollowUps, 2);
  assert.equal(metrics.dealersNeedingAttention, 1);
});

test('isFollowUpOverdue detects past-due open tasks only', () => {
  assert.equal(isFollowUpOverdue(seed.followUps[0], TODAY_ISO), true);
  assert.equal(isFollowUpOverdue(seed.followUps[2], TODAY_ISO), false);
  assert.equal(isFollowUpOverdue(seed.followUps[4], TODAY_ISO), false);
});

test('calculateVisitDurationMinutes computes valid duration', () => {
  assert.equal(calculateVisitDurationMinutes('09:28', '10:15'), 47);
  assert.equal(calculateVisitDurationMinutes('10:00', '09:00'), null);
  assert.equal(calculateVisitDurationMinutes('', '10:00'), null);
});

test('validateVisitInput rejects missing fields and negative order values', () => {
  const errors = validateVisitInput({
    dealerId: '',
    date: '',
    scheduledTime: '',
    purpose: 'Order Collection',
    status: 'Scheduled',
    orderValue: '-10',
    notes: '',
    followUpTitle: 'Call back',
    followUpDueDate: '',
  });
  assert.ok(errors.dealerId);
  assert.ok(errors.date);
  assert.equal(errors.scheduledTime, undefined);
  assert.ok(errors.orderValue);
  assert.ok(errors.followUpDueDate);

  const badTimeErrors = validateVisitInput({
    dealerId: 'd1',
    date: '2026-12-14',
    scheduledTime: 'invalid',
    purpose: 'Order Collection',
    status: 'Scheduled',
    orderValue: '0',
    notes: '',
  });
  assert.ok(badTimeErrors.scheduledTime);
});

test('validateDealerInput requires routeId and valid cadence', () => {
  const errors = validateDealerInput({
    name: '',
    contactName: '',
    phone: '',
    email: 'invalid-email',
    city: '',
    address: '',
    routeId: '',
    tier: 'Gold',
    visitCadenceDays: '0',
    notes: '',
  });
  assert.ok(errors.name);
  assert.ok(errors.contactName);
  assert.ok(errors.city);
  assert.ok(errors.routeId);
  assert.ok(errors.email);
  assert.ok(errors.visitCadenceDays);

  const withoutRouteErrors = validateDealerInput(
    {
      name: 'Kashi Medical Distributors',
      contactName: 'Suresh Gupta',
      phone: '+91 98390 12345',
      email: 'kashi@dealer.in',
      city: 'Varanasi',
      address: 'Lanka, Varanasi',
      routeId: '',
      tier: 'Gold',
      visitCadenceDays: '14',
      notes: '',
    },
    { requireRoute: false }
  );
  assert.deepEqual(withoutRouteErrors, {});
});

test('validateHQInput and validateRouteInput enforce required fields', () => {
  const hqErrors = validateHQInput({
    code: 'X',
    name: '',
    city: '',
    state: '',
    address: '',
  });
  assert.ok(hqErrors.code);
  assert.ok(hqErrors.name);
  assert.ok(hqErrors.city);

  const routeErrors = validateRouteInput({
    code: '',
    name: '',
    hqId: '',
    visitDay: '',
    status: 'Active',
  });
  assert.ok(routeErrors.code);
  assert.ok(routeErrors.name);
  assert.ok(routeErrors.hqId);
  assert.ok(routeErrors.visitDay);
});

test('validateFollowUpInput catches empty title and dealer', () => {
  const errors = validateFollowUpInput({
    dealerId: '',
    title: '  ',
    dueDate: '',
    priority: 'High',
  });
  assert.ok(errors.dealerId);
  assert.ok(errors.title);
  assert.ok(errors.dueDate);
});

test('code generators and initials helper work accurately', () => {
  assert.equal(generateNextDealerCode(seed.dealers), 'DLR-1235');
  assert.equal(generateNextRouteCode(seed.routes), 'RT-203');
  assert.equal(getInitials('Gaurav Verma'), 'GV');
});

test('formatVisitsCsv outputs Route, HQ, and INR ₹ columns and escapes quotes', () => {
  const csv = formatVisitsCsv([seed.visits[0]], seed.dealers, seed.routes);
  const lines = csv.split('\n');
  assert.ok(lines[0].includes('Route,HQ'));
  assert.ok(lines[0].includes('Order Value (INR ₹)'));
  assert.ok(lines[1].includes('Lanka – BHU Loop'));
  assert.ok(lines[1].includes('Varanasi Central HQ'));
});

test('computeUserActivitySummaries aggregates metrics and sorts admins first', () => {
  const users = [
    {
      uid: 'rep12345',
      displayName: 'Rohan Mehta',
      email: 'rohan@example.com',
      hqId: seed.hqs[0].id,
      hqName: seed.hqs[0].name,
      assignedRouteIds: seed.routes.map((r) => r.id),
      role: 'rep' as const,
    },
    {
      uid: 'admin001',
      displayName: 'Gaurav Admin',
      email: 'gaurav.vns90@gmail.com',
      hqId: seed.hqs[0].id,
      hqName: seed.hqs[0].name,
      assignedRouteIds: [],
      role: 'manager' as const,
    },
  ];
  const summaries = computeUserActivitySummaries(
    users,
    seed.routes,
    seed.dealers,
    seed.visits
  );
  assert.equal(summaries[0].user.role, 'manager');
  assert.equal(summaries[1].user.uid, 'rep12345');
  assert.equal(summaries[1].routeCount, seed.routes.length);
  assert.equal(summaries[1].dealerCount, seed.dealers.length);
  assert.equal(summaries[1].visitCount, seed.visits.length);
  assert.ok(summaries[1].totalOrderValue > 0);
});

test('filterRecordsByOwner scopes records cleanly for admin view', () => {
  const mixed = [
    { id: '1', ownerId: 'u1' },
    { id: '2', ownerId: 'u2' },
    { id: '3', ownerId: 'u1' },
  ];
  assert.equal(filterRecordsByOwner(mixed, 'all').length, 3);
  assert.equal(filterRecordsByOwner(mixed, 'u1').length, 2);
  assert.equal(filterRecordsByOwner(mixed, 'u2').length, 1);
});

test('validateDailyVisitGoal enforces whole numbers within 1 to 50', () => {
  assert.equal(validateDailyVisitGoal('1'), null);
  assert.equal(validateDailyVisitGoal('8'), null);
  assert.equal(validateDailyVisitGoal('50'), null);
  assert.ok(validateDailyVisitGoal(''));
  assert.ok(validateDailyVisitGoal('0'));
  assert.ok(validateDailyVisitGoal('-3'));
  assert.ok(validateDailyVisitGoal('4.5'));
  assert.ok(validateDailyVisitGoal('51'));
  assert.ok(validateDailyVisitGoal('abc'));
});

test('computeDailyGoalProgress calculates clamped percentage, remaining visits, and goal status', () => {
  const zero = computeDailyGoalProgress(0, 5);
  assert.deepEqual(zero, {
    completed: 0,
    goal: 5,
    percent: 0,
    remaining: 5,
    isGoalMet: false,
  });

  const partial = computeDailyGoalProgress(2, 5);
  assert.deepEqual(partial, {
    completed: 2,
    goal: 5,
    percent: 40,
    remaining: 3,
    isGoalMet: false,
  });

  const exceeded = computeDailyGoalProgress(7, 5);
  assert.deepEqual(exceeded, {
    completed: 7,
    goal: 5,
    percent: 100,
    remaining: 0,
    isGoalMet: true,
  });
});

test('parseGpsCoordinatePair, formatGpsCoords, and validateDealerInput handle dealer GPS coordinates', () => {
  assert.deepEqual(parseGpsCoordinatePair('', ''), {
    latitude: null,
    longitude: null,
    errors: {},
  });

  const valid = parseGpsCoordinatePair('37.3382082', '-121.8863286');
  assert.equal(valid.latitude, 37.338208);
  assert.equal(valid.longitude, -121.886329);
  assert.deepEqual(valid.errors, {});
  assert.equal(hasValidGpsCoords(valid.latitude, valid.longitude), true);
  assert.equal(
    formatGpsCoords(valid.latitude, valid.longitude),
    '37.338208, -121.886329'
  );

  const partial = parseGpsCoordinatePair('37.3382', '');
  assert.equal(partial.latitude, null);
  assert.ok(partial.errors.longitude);

  const outOfRange = parseGpsCoordinatePair('95.5', '-200');
  assert.ok(outOfRange.errors.latitude);
  assert.ok(outOfRange.errors.longitude);

  const dealerErrors = validateDealerInput({
    name: 'Bay Equipment',
    contactName: 'Maya Lin',
    phone: '',
    email: '',
    city: 'San Jose',
    address: '100 Main St',
    latitude: '91',
    longitude: '-121.8',
    routeId: 'rt_1',
    tier: 'Gold',
    visitCadenceDays: '14',
    notes: '',
  });
  assert.ok(dealerErrors.latitude);
  assert.equal(dealerErrors.longitude, undefined);
});

test('emailToInviteId, isUserBlocked, filterPendingInvites, and validateUserInviteInput handle user management cleanly', () => {
  assert.equal(normalizeEmail('  Anita.Sharma@Sangam.com '), 'anita.sharma@sangam.com');
  const inviteId = emailToInviteId('Anita.Sharma+north@Sangam.com');
  assert.equal(inviteId, 'inv_anita_sharma_north_sangam_com');
  assert.ok(/^[a-zA-Z0-9_\-]+$/.test(inviteId));
  assert.ok(inviteId.length <= 128);

  assert.equal(isUserBlocked(null), false);
  assert.equal(isUserBlocked({ status: undefined }), false);
  assert.equal(isUserBlocked({ status: 'active' }), false);
  assert.equal(isUserBlocked({ status: 'blocked' }), true);

  const users = [
    {
      uid: 'u_1',
      displayName: 'Anita Sharma',
      email: 'Anita.Sharma@sangam.com',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      assignedRouteIds: [],
      role: 'rep' as const,
      status: 'active' as const,
    },
  ];
  const invites = [
    {
      id: emailToInviteId('anita.sharma@sangam.com'),
      email: 'anita.sharma@sangam.com',
      displayName: 'Anita Sharma',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      role: 'rep' as const,
      status: 'active' as const,
      invitedBy: 'admin_1',
    },
    {
      id: emailToInviteId('vikram@sangam.com'),
      email: 'vikram@sangam.com',
      displayName: 'Vikram Singh',
      hqId: '',
      hqName: '',
      role: 'rep' as const,
      status: 'blocked' as const,
      invitedBy: 'admin_1',
    },
  ];

  const pending = filterPendingInvites(invites, users);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].email, 'vikram@sangam.com');

  const emptyErrors = validateUserInviteInput(
    { displayName: '', email: '', role: 'rep', hqId: '' },
    users,
    invites
  );
  assert.ok(emptyErrors.displayName);
  assert.ok(emptyErrors.email);

  const dupUserErrors = validateUserInviteInput(
    { displayName: 'Anita', email: 'anita.sharma@sangam.com', role: 'rep', hqId: '' },
    users,
    invites
  );
  assert.ok(dupUserErrors.email?.includes('already registered'));

  const dupInviteErrors = validateUserInviteInput(
    { displayName: 'Vikram', email: 'VIKRAM@sangam.com', role: 'rep', hqId: '' },
    users,
    invites
  );
  assert.ok(dupInviteErrors.email?.includes('already exists'));

  const validErrors = validateUserInviteInput(
    { displayName: 'Priya Verma', email: 'priya@sangam.com', role: 'manager', hqId: 'hq_1' },
    users,
    invites
  );
  assert.deepEqual(validErrors, {});
});

test('validateUserEditInput enforces name length, role, and status', () => {
  const emptyErrors = validateUserEditInput({
    displayName: '   ',
    role: 'rep',
    hqId: '',
    status: 'active',
  });
  assert.ok(emptyErrors.displayName);

  const longErrors = validateUserEditInput({
    displayName: 'A'.repeat(105),
    role: 'manager',
    hqId: 'hq_1',
    status: 'blocked',
  });
  assert.ok(longErrors.displayName);

  const ok = validateUserEditInput({
    displayName: 'Rohan Mehta',
    role: 'rep',
    hqId: 'hq_1',
    status: 'active',
  });
  assert.deepEqual(ok, {});
});

test('buildFieldChangeEntries builds exact diffs, skips no-ops, and respects bounds', () => {
  const noOp = buildFieldChangeEntries([
    { label: 'Name', before: 'Varanasi HQ', after: ' Varanasi HQ ' },
    { label: 'City', before: 'Varanasi', after: 'Varanasi' },
  ]);
  assert.deepEqual(noOp, { changes: [], summary: '' });

  const single = buildFieldChangeEntries([
    { label: 'Visit Day', before: 'Monday', after: 'Wednesday' },
    { label: 'Status', before: 'Active', after: 'Active' },
  ]);
  assert.deepEqual(single.changes, ['Visit Day: Monday → Wednesday']);
  assert.equal(single.summary, 'Visit Day: Monday → Wednesday');

  const multi = buildFieldChangeEntries([
    { label: 'Name', before: 'Old Route', after: 'Lanka Loop' },
    { label: 'Address', before: '', after: 'Lanka, Varanasi' },
  ]);
  assert.equal(multi.changes.length, 2);
  assert.equal(multi.changes[1], 'Address: None → Lanka, Varanasi');
  assert.equal(multi.summary, 'Updated Name, Address');

  const manyDiffs = Array.from({ length: 20 }, (_, i) => ({
    label: `Field ${i + 1}`,
    before: 'A'.repeat(140),
    after: 'B'.repeat(140),
  }));
  const bounded = buildFieldChangeEntries(manyDiffs);
  assert.equal(bounded.changes.length, AUDIT_LIMITS.maxChanges);
  assert.ok(bounded.changes.every((c) => c.length <= AUDIT_LIMITS.changeItem));
  assert.ok(bounded.summary.length <= AUDIT_LIMITS.summary);
});

test('filterAuditLogs filters by category and search, and formatAuditTimestamp formats ISO dates', () => {
  const sampleLogs = [
    {
      id: 'log_1',
      entityType: 'hq' as const,
      entityId: 'hq_1',
      entityName: 'Varanasi Central HQ',
      action: 'update' as const,
      summary: 'Updated Name, City',
      changes: ['Name: Old HQ → Varanasi Central HQ'],
      actorUid: 'admin_1',
      actorName: 'Gaurav Verma',
      actorEmail: 'gaurav.vns90@gmail.com',
      occurredAtIso: '2026-12-07T10:30:00.000Z',
    },
    {
      id: 'log_2',
      entityType: 'route' as const,
      entityId: 'rt_1',
      entityName: 'Lanka Loop',
      action: 'update' as const,
      summary: 'Visit Day: Monday → Thursday',
      changes: ['Visit Day: Monday → Thursday'],
      actorUid: 'admin_1',
      actorName: 'Gaurav Verma',
      actorEmail: 'gaurav.vns90@gmail.com',
      occurredAtIso: '2026-12-07T11:00:00.000Z',
    },
    {
      id: 'log_3',
      entityType: 'user' as const,
      entityId: 'u_2',
      entityName: 'Rohan Mehta',
      action: 'block' as const,
      summary: 'Status: Active → Blocked',
      changes: ['Status: Active → Blocked'],
      actorUid: 'admin_1',
      actorName: 'Gaurav Verma',
      actorEmail: 'gaurav.vns90@gmail.com',
      occurredAtIso: '2026-12-07T11:15:00.000Z',
    },
  ];

  assert.equal(filterAuditLogs(sampleLogs, 'all', '').length, 3);
  assert.equal(filterAuditLogs(sampleLogs, 'hqs', '').length, 1);
  assert.equal(filterAuditLogs(sampleLogs, 'routes', '').length, 1);
  assert.equal(filterAuditLogs(sampleLogs, 'users', '').length, 1);
  assert.equal(filterAuditLogs(sampleLogs, 'all', 'thursday').length, 1);
  assert.equal(filterAuditLogs(sampleLogs, 'users', 'blocked').length, 1);
  assert.equal(filterAuditLogs(sampleLogs, 'routes', 'varanasi').length, 0);

  const formatted = formatAuditTimestamp('2026-12-07T10:30:00.000Z');
  assert.ok(formatted.includes('Dec'));
  assert.equal(formatAuditTimestamp('not-a-date'), 'not-a-date');
});

test('Indian currency (₹ INR), date helpers, and legacy sample detector work accurately', () => {
  assert.equal(formatCurrency(0), '₹0');
  assert.equal(formatCurrency(18400), '₹18,400');
  assert.equal(formatCurrency(125000), '₹1,25,000');
  assert.equal(formatCurrency(1250000), '₹12,50,000');

  assert.equal(formatShortDate('2026-12-04'), '4 Dec');
  assert.equal(formatMonthName('2026-12-04'), 'December');
  assert.equal(formatMonthName('2026-04-15'), 'April');
  assert.equal(getLocalTodayIso(new Date(2026, 3, 9, 10, 0, 0)), '2026-04-09');

  assert.equal(hasLegacySampleData([], [], []), false);
  assert.equal(hasLegacySampleData(seed.hqs, seed.routes, seed.dealers), false);
  assert.equal(
    hasLegacySampleData(
      [{ ...seed.hqs[0], name: 'San Jose Regional HQ' }],
      [],
      []
    ),
    true
  );
  assert.equal(
    hasLegacySampleData(
      [],
      [{ ...seed.routes[0], name: 'Silicon Valley Loop' }],
      []
    ),
    true
  );
  assert.equal(
    hasLegacySampleData(
      [],
      [],
      [{ ...seed.dealers[0], name: 'Meridian Auto & Supply' }]
    ),
    true
  );
});

test('isSalesperson, filterAssignableSalespeople, and validateRouteInput enforce salesperson-only assignment', () => {
  const adminUser = {
    uid: 'admin_1',
    displayName: 'Gaurav Admin',
    email: 'gaurav.vns90@gmail.com',
    hqId: '',
    hqName: '',
    assignedRouteIds: [],
    role: 'manager' as const,
    status: 'active' as const,
  };
  const salesUser = {
    uid: 'rep_1',
    displayName: 'Rohan Mehta',
    email: 'rohan@sangam.in',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedRouteIds: [],
    role: 'rep' as const,
    status: 'active' as const,
  };

  assert.equal(isSalesperson(adminUser), false);
  assert.equal(isSalesperson(salesUser), true);
  assert.equal(isSalesperson(null), false);

  const assignable = filterAssignableSalespeople([adminUser, salesUser]);
  assert.equal(assignable.length, 1);
  assert.equal(assignable[0].uid, 'rep_1');

  const baseRoute = {
    code: 'RT-101',
    name: 'Lanka Loop',
    hqId: 'hq_1',
    visitDay: 'Monday',
    status: 'Active' as const,
  };

  const missingAssigneeErrors = validateRouteInput(
    { ...baseRoute, assignedUserId: '' },
    assignable
  );
  assert.ok(missingAssigneeErrors.assignedUserId);

  const managerAssigneeErrors = validateRouteInput(
    { ...baseRoute, assignedUserId: adminUser.uid },
    assignable
  );
  assert.ok(managerAssigneeErrors.assignedUserId);

  const validRepErrors = validateRouteInput(
    { ...baseRoute, assignedUserId: salesUser.uid },
    assignable
  );
  assert.deepEqual(validRepErrors, {});
});

test('salesperson last-known location helpers compute freshness, relative times, and sorted roster rows', () => {
  const nowMs = Date.parse('2026-12-10T10:00:00.000Z');

  assert.equal(sanitizeLocationAccuracy(18.6), 19);
  assert.equal(sanitizeLocationAccuracy(-5), null);
  assert.equal(sanitizeLocationAccuracy(999999), 50000);

  assert.equal(
    formatRelativeLocationTime('2026-12-10T09:59:30.000Z', nowMs),
    'Just now'
  );
  assert.equal(
    formatRelativeLocationTime('2026-12-10T09:45:00.000Z', nowMs),
    '15m ago'
  );
  assert.equal(
    formatRelativeLocationTime('2026-12-10T06:00:00.000Z', nowMs),
    '4h ago'
  );
  assert.equal(
    formatRelativeLocationTime('2026-12-08T10:00:00.000Z', nowMs),
    '2d ago'
  );
  assert.equal(formatRelativeLocationTime('', nowMs), 'No GPS shared');

  assert.equal(
    getLocationFreshness('2026-12-10T09:45:00.000Z', true, nowMs),
    'live'
  );
  assert.equal(
    getLocationFreshness('2026-12-10T06:00:00.000Z', true, nowMs),
    'recent'
  );
  assert.equal(
    getLocationFreshness('2026-12-08T10:00:00.000Z', true, nowMs),
    'stale'
  );
  assert.equal(getLocationFreshness('', false, nowMs), 'none');

  const adminUser = {
    uid: 'admin_1',
    displayName: 'Gaurav Admin',
    email: 'admin@sangam.in',
    hqId: '',
    hqName: '',
    assignedRouteIds: [],
    role: 'manager' as const,
    status: 'active' as const,
    lastKnownLat: 25.28,
    lastKnownLng: 82.99,
    lastKnownUpdatedAt: '2026-12-10T09:58:00.000Z',
  };
  const repLive = {
    uid: 'rep_live',
    displayName: 'Amit Verma',
    email: 'amit@sangam.in',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedRouteIds: ['rt_1'],
    role: 'rep' as const,
    status: 'active' as const,
    lastKnownLat: 25.2812,
    lastKnownLng: 82.9985,
    lastKnownAccuracyMeters: 24.4,
    lastKnownUpdatedAt: '2026-12-10T09:50:00.000Z',
    lastKnownSource: 'checkin' as const,
    lastKnownContext: 'Checked in at Kashi Medicos',
  };
  const repNoGps = {
    uid: 'rep_none',
    displayName: 'Neha Singh',
    email: 'neha@sangam.in',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedRouteIds: [],
    role: 'rep' as const,
    status: 'active' as const,
  };
  const repOlder = {
    uid: 'rep_old',
    displayName: 'Rohan Mehta',
    email: 'rohan@sangam.in',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedRouteIds: [],
    role: 'rep' as const,
    status: 'active' as const,
    lastKnownLat: 25.3176,
    lastKnownLng: 82.9739,
    lastKnownAccuracyMeters: 40,
    lastKnownUpdatedAt: '2026-12-09T09:00:00.000Z',
    lastKnownSource: 'manual' as const,
    lastKnownContext: 'Manual GPS share',
  };

  const rows = buildSalespersonLocationRows(
    [adminUser, repNoGps, repOlder, repLive],
    [
      {
        id: 'vis_1',
        dealerId: 'dlr_1',
        routeId: 'rt_1',
        hqId: 'hq_1',
        date: '2026-12-10',
        scheduledTime: '09:30',
        purpose: 'Order Collection',
        status: 'In Progress',
        checkInTime: '09:50',
        checkOutTime: '',
        orderValue: 0,
        notes: '',
        outcome: '',
        ownerId: 'rep_live',
      },
    ],
    [
      {
        id: 'dlr_1',
        code: 'DLR-101',
        name: 'Kashi Medicos',
        contactName: 'Rakesh',
        phone: '9839011111',
        email: '',
        city: 'Varanasi',
        address: 'Lanka',
        routeId: 'rt_1',
        routeName: 'Lanka Loop',
        hqId: 'hq_1',
        hqName: 'Varanasi HQ',
        tier: 'Gold',
        creditStatus: 'Good',
        visitCadenceDays: 14,
        notes: '',
        ownerId: 'rep_live',
      },
    ],
    [
      {
        id: 'rt_1',
        code: 'RT-101',
        name: 'Lanka Loop',
        hqId: 'hq_1',
        hqName: 'Varanasi HQ',
        assignedUserId: 'rep_live',
        assignedUserName: 'Amit Verma',
        visitDay: 'Thursday',
        status: 'Active',
        ownerId: 'admin_1',
      },
    ],
    nowMs
  );

  // Admin excluded; located salespeople sorted newest first, unlocated last
  assert.equal(rows.length, 3);
  assert.equal(rows[0].user.uid, 'rep_live');
  assert.equal(rows[0].freshness, 'live');
  assert.equal(rows[0].accuracyMeters, 24);
  assert.equal(rows[0].sourceLabel, 'Visit Check-in');
  assert.equal(rows[0].lastVisitDealerName, 'Kashi Medicos');
  assert.equal(rows[0].assignedRouteCount, 1);

  assert.equal(rows[1].user.uid, 'rep_old');
  assert.equal(rows[1].freshness, 'stale');
  assert.equal(rows[1].sourceLabel, 'Manual Share');

  assert.equal(rows[2].user.uid, 'rep_none');
  assert.equal(rows[2].hasLocation, false);
  assert.equal(rows[2].freshness, 'none');
});

test('daily route helpers manage first-login-of-date prompting, weekday recommendation, and Log Visit dealer filtering', () => {
  // 2026-12-10 is a Thursday
  assert.equal(getWeekdayNameFromIso('2026-12-10'), 'Thursday');

  const routes = [
    {
      id: 'rt_mon',
      code: 'RT-101',
      name: 'Monday Loop',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      assignedUserId: 'rep_1',
      assignedUserName: 'Amit Verma',
      visitDay: 'Monday',
      status: 'Active' as const,
      ownerId: 'admin_1',
    },
    {
      id: 'rt_thu',
      code: 'RT-102',
      name: 'Thursday Beat',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      assignedUserId: 'rep_1',
      assignedUserName: 'Amit Verma',
      visitDay: 'Thursday',
      status: 'Active' as const,
      ownerId: 'admin_1',
    },
  ];

  // Recommends route matching today's weekday
  assert.equal(getRecommendedDailyRoute(routes, '2026-12-10')?.id, 'rt_thu');
  assert.equal(getRecommendedDailyRoute(routes, '2026-12-08')?.id, 'rt_mon');

  const repWithoutTodayRoute = {
    uid: 'rep_1',
    displayName: 'Amit Verma',
    email: 'amit@sangam.in',
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedRouteIds: ['rt_mon', 'rt_thu'],
    role: 'rep' as const,
    dailyRouteDate: '2026-12-09',
    dailyRouteId: 'rt_mon',
    dailyRouteName: 'Monday Loop',
  };

  // Yesterday's route is not active today -> prompts salesperson on first login today
  assert.equal(getActiveDailyRoute(repWithoutTodayRoute, routes, '2026-12-10'), null);
  assert.equal(
    shouldPromptDailyRouteSelection({
      profile: repWithoutTodayRoute,
      isAdmin: false,
      routesLoaded: true,
      routes,
      todayIso: '2026-12-10',
      dismissedForDate: null,
    }),
    true
  );

  // Admin is never prompted; dismissed date suppresses prompt; once selected for today, no prompt
  assert.equal(
    shouldPromptDailyRouteSelection({
      profile: repWithoutTodayRoute,
      isAdmin: true,
      routesLoaded: true,
      routes,
      todayIso: '2026-12-10',
      dismissedForDate: null,
    }),
    false
  );
  assert.equal(
    shouldPromptDailyRouteSelection({
      profile: repWithoutTodayRoute,
      isAdmin: false,
      routesLoaded: true,
      routes,
      todayIso: '2026-12-10',
      dismissedForDate: '2026-12-10',
    }),
    false
  );

  const repWithTodayRoute = {
    ...repWithoutTodayRoute,
    dailyRouteDate: '2026-12-10',
    dailyRouteId: 'rt_thu',
    dailyRouteName: 'Thursday Beat',
  };
  assert.equal(getActiveDailyRoute(repWithTodayRoute, routes, '2026-12-10')?.id, 'rt_thu');
  assert.equal(
    shouldPromptDailyRouteSelection({
      profile: repWithTodayRoute,
      isAdmin: false,
      routesLoaded: true,
      routes,
      todayIso: '2026-12-10',
      dismissedForDate: null,
    }),
    false
  );

  // Log Visit dealer auto-filtering
  const dealers = [
    { ...seed.dealers[0], id: 'd_mon', routeId: 'rt_mon', routeName: 'Monday Loop' },
    { ...seed.dealers[1], id: 'd_thu_1', routeId: 'rt_thu', routeName: 'Thursday Beat' },
    { ...seed.dealers[2], id: 'd_thu_2', routeId: 'rt_thu', routeName: 'Thursday Beat' },
  ];

  const autoFiltered = filterDealersForVisitModal(dealers, 'rt_thu', false);
  assert.deepEqual(
    autoFiltered.map((d) => d.id),
    ['d_thu_1', 'd_thu_2']
  );

  const allShown = filterDealersForVisitModal(dealers, 'rt_thu', true);
  assert.equal(allShown.length, 3);

  // Explicit initialDealerId from another route stays available
  const withInitial = filterDealersForVisitModal(dealers, 'rt_thu', false, 'd_mon');
  assert.deepEqual(
    withInitial.map((d) => d.id),
    ['d_mon', 'd_thu_1', 'd_thu_2']
  );
});

test('product catalog validation, sanitization, filtering, and dealer-product mapping work accurately', () => {
  const products = [
    {
      id: 'prd_1',
      code: 'PRD-101',
      name: 'Sangam Paracetamol 650',
      category: 'Tablet' as const,
      packSize: '10x10 Strip',
      mrp: 320,
      status: 'Active' as const,
      notes: 'Fever and analgesic',
      ownerId: 'admin_1',
    },
    {
      id: 'prd_2',
      code: 'PRD-102',
      name: 'Kashi Cough Syrup',
      category: 'Syrup' as const,
      packSize: '100 ml Bottle',
      mrp: 115,
      status: 'Discontinued' as const,
      notes: 'Herbal formulation',
      ownerId: 'admin_1',
    },
  ];

  assert.equal(generateNextProductCode(products), 'PRD-103');

  // Duplicate code caught on create, allowed when editing same product
  const dupErr = validateProductInput(
    {
      code: 'prd-101',
      name: 'Another Tab',
      category: 'Tablet',
      packSize: '10x10',
      mrp: '100',
      status: 'Active',
      notes: '',
    },
    products
  );
  assert.ok(dupErr.code);

  const editSelfOk = validateProductInput(
    {
      code: 'PRD-101',
      name: 'Sangam Paracetamol 650',
      category: 'Tablet',
      packSize: '10x10 Strip',
      mrp: '340',
      status: 'Active',
      notes: '',
    },
    products,
    'prd_1'
  );
  assert.equal(Object.keys(editSelfOk).length, 0);

  const negMrpErr = validateProductInput(
    {
      code: 'PRD-103',
      name: 'New Drop',
      category: 'Drops',
      packSize: '15 ml',
      mrp: '-5',
      status: 'Active',
      notes: '',
    },
    products
  );
  assert.ok(negMrpErr.mrp);

  // Sanitization deduplicates, drops invalid chars, respects allowlist
  assert.deepEqual(
    sanitizeProductIds(['prd_1', 'prd_1', 'bad id!', 'prd_unknown'], new Set(['prd_1', 'prd_2'])),
    ['prd_1']
  );

  // Filter products by category, status, and search
  assert.equal(
    filterProducts(products, { search: 'cough', category: 'Syrup', status: 'All' }).length,
    1
  );
  assert.equal(
    filterProducts(products, { search: '', category: 'All', status: 'Active' }).length,
    1
  );

  // Dealer-product reverse map & dealer filtering by productId
  const mappedDealers = [
    { ...seed.dealers[0], productIds: ['prd_1', 'prd_2'] },
    { ...seed.dealers[1], productIds: ['prd_1'] },
    { ...seed.dealers[2], productIds: [] },
  ];
  const dealerMap = buildProductDealerMap(products, mappedDealers);
  assert.equal(dealerMap.get('prd_1')?.length, 2);
  assert.equal(dealerMap.get('prd_2')?.length, 1);

  const productsById = new Map(products.map((p) => [p.id, p]));
  assert.deepEqual(
    resolveDealerProducts(mappedDealers[0], productsById).map((p) => p.code),
    ['PRD-102', 'PRD-101']
  );

  const enriched = enrichDealers(mappedDealers, seed.visits, seed.followUps, TODAY_ISO);
  const byProduct = filterDealers(enriched, {
    search: '',
    hqId: 'All',
    routeId: 'All',
    productId: 'prd_2',
    sortBy: 'name',
  });
  assert.equal(byProduct.length, 1);
  assert.equal(byProduct[0].id, mappedDealers[0].id);
});

test('Ayurvedic product categories, Trade Price + GST auto-calculation, and validation work accurately', () => {
  const requiredCategories = [
    'Aasav - Aarisht',
    'Churan',
    'Vati',
    'Awaleh',
    'Oil',
    'Kwatha',
  ] as const;

  for (const cat of requiredCategories) {
    assert.ok(
      PRODUCT_CATEGORIES.includes(cat),
      `Expected PRODUCT_CATEGORIES to contain ${cat}`
    );
    const errors = validateProductInput({
      code: 'AYU-101',
      name: `Sangam ${cat}`,
      category: cat,
      packSize: '200 ml',
      mrp: '220',
      tradePrice: '150',
      gstPercent: '12',
      status: 'Active',
      notes: '',
    });
    assert.equal(Object.keys(errors).length, 0);
  }

  // Exact Trade Price + GST % auto-calculation
  assert.equal(calculateTradePriceWithTax(120, 12), 134.4);
  assert.equal(calculateTradePriceWithTax(100, 5), 105);
  assert.equal(calculateTradePriceWithTax(199.99, 18), 235.99);
  assert.equal(calculateTradePriceWithTax(250, 0), 250);
  assert.equal(calculateTradePriceWithTax(-10, 12), 0);

  // Sanitization & exact currency formatting
  const sanitized = sanitizeProductPricing('120', '12');
  assert.deepEqual(sanitized, {
    tradePrice: 120,
    gstPercent: 12,
    tradePriceWithTax: 134.4,
  });
  assert.equal(formatCurrencyExact(134.4), '₹134.40');
  assert.equal(formatCurrencyExact(140), '₹140');

  // Validation rejects negative tradePrice or out-of-range GST %
  const badPricing = validateProductInput({
    code: 'AYU-102',
    name: 'Triphala Vati',
    category: 'Vati',
    packSize: '60 Tabs',
    mrp: '180',
    tradePrice: '-50',
    gstPercent: '120',
    status: 'Active',
    notes: '',
  });
  assert.ok(badPricing.tradePrice);
  assert.ok(badPricing.gstPercent);

  // resolveProductOrderRate prefers Trade Price w/ Tax, falling back to MRP
  assert.equal(
    resolveProductOrderRate({
      id: 'p1',
      code: 'AYU-101',
      name: 'Ashwagandharisht',
      category: 'Aasav - Aarisht',
      packSize: '450ml',
      mrp: 185,
      tradePrice: 120,
      gstPercent: 12,
      tradePriceWithTax: 134.4,
      status: 'Active',
      notes: '',
      ownerId: 'u1',
    }),
    134.4
  );
  assert.equal(
    resolveProductOrderRate({
      id: 'p2',
      code: 'PRD-101',
      name: 'Legacy Product',
      category: 'Tablet',
      packSize: '10x10',
      mrp: 320,
      status: 'Active',
      notes: '',
      ownerId: 'u1',
    }),
    320
  );
});

test('visit product order auto-calculation, sanitization, and dealer mapping merge work accurately', () => {
  // Exact line total & decimal rounding
  assert.equal(calculateOrderLineTotal(3, 145.5), 436.5);
  assert.equal(calculateOrderLineTotal(2, 99.99), 199.98);
  assert.equal(calculateOrderLineTotal(0, 500), 0);
  assert.equal(calculateOrderLineTotal(-4, 200), 0);

  // Sum of multiple product lines
  assert.equal(
    calculateOrderItemsTotal([
      { quantity: 10, unitPrice: 320 },
      { quantity: 5, unitPrice: 115.5 },
    ]),
    3777.5
  );

  // Sanitization drops 0/negative quantities, duplicates, invalid IDs, and recomputes lineTotal
  const sanitized = sanitizeVisitOrderItems([
    {
      productId: 'prd_1',
      productCode: 'PRD-101',
      productName: 'Sangam Paracetamol 650',
      packSize: '10x10 Strip',
      quantity: 4,
      unitPrice: 320,
      lineTotal: 999999, // tampered total must be recomputed
    },
    {
      productId: 'prd_2',
      productCode: 'PRD-102',
      productName: 'Kashi Cough Syrup',
      packSize: '100 ml',
      quantity: 0, // must be dropped
      unitPrice: 115,
      lineTotal: 0,
    },
    {
      productId: 'prd_1', // duplicate must be dropped
      productCode: 'PRD-101',
      productName: 'Duplicate',
      packSize: '',
      quantity: 2,
      unitPrice: 100,
      lineTotal: 200,
    },
    {
      productId: 'invalid id!',
      productCode: 'BAD',
      productName: 'Bad',
      packSize: '',
      quantity: 3,
      unitPrice: 50,
      lineTotal: 150,
    },
  ]);

  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].productId, 'prd_1');
  assert.equal(sanitized[0].lineTotal, 1280);
  assert.equal(calculateOrderItemsTotal(sanitized), 1280);

  // Merging newly mapped products into dealer productIds preserves order and deduplicates
  assert.deepEqual(
    mergeDealerProductIds(['prd_1'], ['prd_2', 'prd_1', 'prd_3'], new Set(['prd_1', 'prd_2', 'prd_3'])),
    ['prd_1', 'prd_2', 'prd_3']
  );
});

test('admin item & party-wise order reporting extracts, filters, groups, and exports CSV accurately', () => {
  const users = [
    {
      uid: 'rep_a',
      displayName: 'Amit Verma',
      email: 'amit@sangam.test',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      assignedRouteIds: [],
      role: 'rep' as const,
      status: 'active' as const,
    },
    {
      uid: 'rep_b',
      displayName: 'Priya Singh',
      email: 'priya@sangam.test',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      assignedRouteIds: [],
      role: 'rep' as const,
      status: 'active' as const,
    },
  ];
  const dealers = [
    { ...seed.dealers[0], id: 'd_1', code: 'DLR-101', name: 'Kashi Pharma', ownerId: 'rep_a' },
    { ...seed.dealers[1], id: 'd_2', code: 'DLR-102', name: 'Ganga Medicals', ownerId: 'rep_b' },
  ];
  const visits = [
    {
      ...seed.visits[0],
      id: 'v_1',
      dealerId: 'd_1',
      date: '2026-12-09',
      scheduledTime: '10:00',
      status: 'Completed' as const,
      ownerId: 'rep_a',
      orderValue: 3775,
      orderItems: [
        {
          productId: 'p_1',
          productCode: 'PRD-101',
          productName: 'Paracetamol 650',
          packSize: '10x10 Strip',
          quantity: 10,
          unitPrice: 320,
          lineTotal: 3200,
        },
        {
          productId: 'p_2',
          productCode: 'PRD-102',
          productName: 'Cough Syrup',
          packSize: '100 ml',
          quantity: 5,
          unitPrice: 115,
          lineTotal: 575,
        },
      ],
    },
    {
      ...seed.visits[1],
      id: 'v_2',
      dealerId: 'd_2',
      date: '2026-12-10',
      scheduledTime: '11:30',
      status: 'Completed' as const,
      ownerId: 'rep_b',
      orderValue: 1600,
      orderItems: [
        {
          productId: 'p_1',
          productCode: 'PRD-101',
          productName: 'Paracetamol 650',
          packSize: '10x10 Strip',
          quantity: 5,
          unitPrice: 320,
          lineTotal: 1600,
        },
      ],
    },
    {
      ...seed.visits[2],
      id: 'v_cancelled',
      dealerId: 'd_1',
      date: '2026-12-10',
      scheduledTime: '15:00',
      status: 'Cancelled' as const,
      ownerId: 'rep_a',
      orderValue: 5000,
      orderItems: [
        {
          productId: 'p_1',
          productCode: 'PRD-101',
          productName: 'Paracetamol 650',
          packSize: '10x10 Strip',
          quantity: 10,
          unitPrice: 500,
          lineTotal: 5000,
        },
      ],
    },
  ];

  // Cancelled visit excluded; sorted by most recent date first
  const lines = extractAdminOrderLines(visits, dealers, users);
  assert.equal(lines.length, 3);
  assert.equal(lines[0].dealerName, 'Ganga Medicals');
  assert.equal(lines[0].salespersonName, 'Priya Singh');

  // Filter by salesperson + date range
  const repALines = filterAdminOrderLines(lines, {
    salespersonId: 'rep_a',
    dealerId: 'all',
    productId: 'all',
    dateFrom: '2026-12-09',
    dateTo: '2026-12-09',
    search: '',
  });
  assert.equal(repALines.length, 2);

  // Party-wise summary
  const byParty = aggregateOrdersByParty(lines);
  assert.equal(byParty.length, 2);
  assert.equal(byParty[0].dealerName, 'Kashi Pharma');
  assert.equal(byParty[0].totalQuantity, 15);
  assert.equal(byParty[0].totalAmount, 3775);
  assert.equal(byParty[0].items.length, 2);

  // Item-wise summary
  const byItem = aggregateOrdersByItem(lines);
  assert.equal(byItem.length, 2);
  assert.equal(byItem[0].productName, 'Paracetamol 650');
  assert.equal(byItem[0].partyCount, 2);
  assert.equal(byItem[0].salespersonCount, 2);
  assert.equal(byItem[0].totalQuantity, 15);
  assert.equal(byItem[0].totalAmount, 4800);

  // CSV export
  const csv = formatOrderLinesCsv(lines);
  assert.ok(csv.includes('Party (Dealer)'));
  assert.ok(csv.includes('Paracetamol 650'));
  assert.ok(csv.includes('Amit Verma'));
});

test('Telephonic Order helpers identify unscheduled dealers, require order value/items, and filter visits by channel', () => {
  const dealers = [
    {
      id: 'dlr_sched',
      code: 'DLR-01',
      name: 'Alpha Medical',
      contactName: 'Ramesh',
      phone: '9876500001',
      email: '',
      city: 'Varanasi',
      address: '',
      routeId: 'rt_1',
      routeName: 'Lanka Beat',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      tier: 'Gold' as const,
      creditStatus: 'Good' as const,
      visitCadenceDays: 14,
      notes: '',
      ownerId: 'u1',
    },
    {
      id: 'dlr_unsched',
      code: 'DLR-02',
      name: 'Zeta Ayurveda',
      contactName: 'Sunita',
      phone: '9876500002',
      email: '',
      city: 'Lucknow',
      address: '',
      routeId: 'rt_2',
      routeName: 'Sigra Beat',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      tier: 'Standard' as const,
      creditStatus: 'Good' as const,
      visitCadenceDays: 30,
      notes: '',
      ownerId: 'u1',
    },
  ];
  const visits = [
    {
      id: 'vis_field',
      dealerId: 'dlr_sched',
      routeId: 'rt_1',
      hqId: 'hq_1',
      date: '2026-12-12',
      scheduledTime: '10:00',
      purpose: 'Order Collection' as const,
      status: 'Scheduled' as const,
      checkInTime: '',
      checkOutTime: '',
      orderValue: 0,
      notes: '',
      outcome: '',
      ownerId: 'u1',
    },
    {
      id: 'vis_phone',
      dealerId: 'dlr_unsched',
      routeId: 'rt_2',
      hqId: 'hq_1',
      date: '2026-12-12',
      scheduledTime: '11:30',
      purpose: 'Telephonic Order' as const,
      status: 'Completed' as const,
      checkInTime: '11:30',
      checkOutTime: '11:30',
      orderValue: 2450,
      notes: 'Called from counter',
      outcome: 'Telephonic order received',
      ownerId: 'u1',
    },
  ];

  // Unscheduled dealer sorts before scheduled dealer, bypassing daily route rt_1
  const allOptions = getDealersForTelephonicOrder(dealers, visits, '2026-12-12', 'rt_1');
  assert.equal(allOptions.length, 2);
  assert.equal(allOptions[0].dealer.id, 'dlr_unsched');
  assert.equal(allOptions[0].isScheduledToday, false);
  assert.equal(allOptions[0].isOffDailyRoute, true);
  assert.equal(allOptions[1].dealer.id, 'dlr_sched');
  assert.equal(allOptions[1].isScheduledToday, true);

  // unscheduledOnly hides dealers already scheduled for a field visit today
  const unscheduledOnly = getDealersForTelephonicOrder(dealers, visits, '2026-12-12', 'rt_1', {
    unscheduledOnly: true,
  });
  assert.deepEqual(
    unscheduledOnly.map((o) => o.dealer.id),
    ['dlr_unsched']
  );

  // Channel filtering & predicate
  assert.equal(isTelephonicOrder(visits[0]), false);
  assert.equal(isTelephonicOrder(visits[1]), true);
  assert.deepEqual(
    filterVisits(visits, dealers, [], {
      search: '',
      status: 'All',
      routeId: 'All',
      orderChannel: 'Telephonic',
    }).map((v) => v.id),
    ['vis_phone']
  );
  assert.deepEqual(
    filterVisits(visits, dealers, [], {
      search: '',
      status: 'All',
      routeId: 'All',
      orderChannel: 'Field',
    }).map((v) => v.id),
    ['vis_field']
  );

  // Telephonic Order validation requires either product items or positive order value
  const emptyPhoneOrderErr = validateVisitInput({
    dealerId: 'dlr_unsched',
    date: '2026-12-12',
    scheduledTime: '11:30',
    purpose: 'Telephonic Order',
    status: 'Completed',
    orderValue: '',
    orderItems: [],
    notes: '',
  });
  assert.ok(emptyPhoneOrderErr.orderValue);

  const validPhoneOrderErr = validateVisitInput({
    dealerId: 'dlr_unsched',
    date: '2026-12-12',
    scheduledTime: '11:30',
    purpose: 'Telephonic Order',
    status: 'Completed',
    orderValue: '1850',
    orderItems: [],
    notes: '',
  });
  assert.deepEqual(validPhoneOrderErr, {});
});

test('Log Dealer Visit filters routes assigned to selected person and filters dealers by chosen route', () => {
  const routes = [
    {
      id: 'rt_mr1_a',
      code: 'RT-01',
      name: 'Cantt Market',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      assignedUserId: 'mr_1',
      assignedUserName: 'Amit MR',
      visitDay: 'Monday',
      status: 'Active' as const,
      ownerId: 'mr_1',
    },
    {
      id: 'rt_mr1_b',
      code: 'RT-02',
      name: 'Sigra Beat',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      assignedUserId: 'mr_1',
      assignedUserName: 'Amit MR',
      visitDay: 'Tuesday',
      status: 'Active' as const,
      ownerId: 'mr_1',
    },
    {
      id: 'rt_mr2_a',
      code: 'RT-03',
      name: 'Lanka Chowk',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      assignedUserId: 'mr_2',
      assignedUserName: 'Neha MR',
      visitDay: 'Wednesday',
      status: 'Active' as const,
      ownerId: 'mr_2',
    },
  ];

  const dealers = [
    {
      id: 'd1',
      code: 'DLR-01',
      name: 'Alpha Medical',
      contactName: 'Ramesh',
      phone: '9876543210',
      email: '',
      city: 'Varanasi',
      address: '',
      routeId: 'rt_mr1_a',
      routeName: 'Cantt Market',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      tier: 'Gold' as const,
      creditStatus: 'Good' as const,
      visitCadenceDays: 7,
      notes: '',
      ownerId: 'mr_1',
    },
    {
      id: 'd2',
      code: 'DLR-02',
      name: 'Beta Pharma',
      contactName: 'Suresh',
      phone: '9876543211',
      email: '',
      city: 'Varanasi',
      address: '',
      routeId: 'rt_mr1_b',
      routeName: 'Sigra Beat',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      tier: 'Standard' as const,
      creditStatus: 'Good' as const,
      visitCadenceDays: 7,
      notes: '',
      ownerId: 'mr_1',
    },
    {
      id: 'd3',
      code: 'DLR-03',
      name: 'Gamma Chemist',
      contactName: 'Pooja',
      phone: '9876543212',
      email: '',
      city: 'Varanasi',
      address: '',
      routeId: 'rt_mr2_a',
      routeName: 'Lanka Chowk',
      hqId: 'hq_1',
      hqName: 'Varanasi HQ',
      tier: 'Platinum' as const,
      creditStatus: 'Good' as const,
      visitCadenceDays: 7,
      notes: '',
      ownerId: 'mr_2',
    },
  ];

  // 1. Selecting MR 1 returns ONLY MR 1's assigned routes
  const mr1Routes = getRoutesAssignedToPerson(routes, 'mr_1');
  assert.deepEqual(
    mr1Routes.map((r) => r.id),
    ['rt_mr1_a', 'rt_mr1_b']
  );

  // 2. Selecting MR 1 + 'all' routes returns MR 1's dealers across all assigned routes
  const mr1All = getDealersForSelectedPersonAndRoute({
    dealers,
    personRoutes: mr1Routes,
    selectedPersonId: 'mr_1',
    selectedRouteId: 'all',
  });
  assert.deepEqual(
    mr1All.filteredDealers.map((d) => d.id),
    ['d1', 'd2']
  );

  // 3. Selecting MR 1 + specific route 'rt_mr1_b' filters strictly to Sigra Beat dealers
  const mr1Sigra = getDealersForSelectedPersonAndRoute({
    dealers,
    personRoutes: mr1Routes,
    selectedPersonId: 'mr_1',
    selectedRouteId: 'rt_mr1_b',
  });
  assert.deepEqual(
    mr1Sigra.filteredDealers.map((d) => d.id),
    ['d2']
  );

  // 4. Selecting 'all' team members returns all routes & allows filtering by any route
  const allRoutes = getRoutesAssignedToPerson(routes, 'all');
  assert.equal(allRoutes.length, 3);
  const lankaOnly = getDealersForSelectedPersonAndRoute({
    dealers,
    personRoutes: allRoutes,
    selectedPersonId: 'all',
    selectedRouteId: 'rt_mr2_a',
  });
  assert.deepEqual(
    lankaOnly.filteredDealers.map((d) => d.id),
    ['d3']
  );
});






