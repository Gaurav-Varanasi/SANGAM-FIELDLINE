import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Dealer, FollowUp, Route, UserProfile, Visit } from '../types';
import {
  buildTodayDashboardData,
  clampDashboardSelectedDate,
  filterAndSortTeamMemberRows,
  filterTodayDashboardVisits,
  formatDashboardFullDate,
  getSelectableDashboardDates,
  getSelectableLast7Days,
  resolveDashboardTargetUids,
  shiftIsoDate,
} from './dashboardAnalytics';

const TODAY = '2026-12-13';
const YESTERDAY = '2026-12-12';
const NOW_MS = Date.parse('2026-12-13T10:30:00.000Z');

function makeUser(overrides: Partial<UserProfile> & { uid: string; displayName: string }): UserProfile {
  return {
    email: `${overrides.uid}@sangam.in`,
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedRouteIds: [],
    role: 'MR',
    status: 'active',
    ...overrides,
  };
}

function makeVisit(overrides: Partial<Visit> & { id: string; ownerId: string; dealerId: string }): Visit {
  return {
    routeId: 'r-1',
    hqId: 'hq-vns',
    date: TODAY,
    scheduledTime: '10:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '10:05',
    checkOutTime: '10:35',
    orderValue: 0,
    discountAmount: 0,
    notes: '',
    outcome: '',
    ...overrides,
  };
}

function makeDealer(overrides: Partial<Dealer> & { id: string; name: string; ownerId: string }): Dealer {
  return {
    code: overrides.id.toUpperCase(),
    contactName: 'Ramesh',
    phone: '9876543210',
    email: '',
    city: 'Varanasi',
    address: 'Main Road',
    routeId: 'r-1',
    routeName: 'Cantt Market',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    tier: 'Gold',
    creditStatus: 'Good',
    visitCadenceDays: 7,
    notes: '',
    ...overrides,
  };
}

function makeFollowUp(overrides: Partial<FollowUp> & { id: string; ownerId: string; dealerId: string }): FollowUp {
  return {
    visitId: 'v-1',
    title: 'Collect payment',
    dueDate: TODAY,
    priority: 'Normal',
    completed: false,
    completedDate: '',
    ...overrides,
  };
}

const ROUTES: Route[] = [
  {
    id: 'r-1',
    code: 'RT-01',
    name: 'Cantt Market',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedUserId: 'mr-1',
    assignedUserName: 'Amit MR',
    visitDay: 'Monday',
    status: 'Active',
    ownerId: 'mr-1',
  },
  {
    id: 'r-2',
    code: 'RT-02',
    name: 'Lanka Chowk',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedUserId: 'mr-2',
    assignedUserName: 'Neha MR',
    visitDay: 'Tuesday',
    status: 'Active',
    ownerId: 'mr-2',
  },
];

const USERS: UserProfile[] = [
  makeUser({ uid: 'admin-1', displayName: 'Gaurav Admin', role: 'ADMIN' }),
  makeUser({
    uid: 'zsm-1',
    displayName: 'Rajesh ZSM',
    role: 'ZSM',
    managerId: 'admin-1',
    supervisorIds: ['admin-1'],
    dailyRouteDate: TODAY,
    dailyRouteId: 'r-1',
    dailyRouteName: 'RT-01 · Cantt Market',
  }),
  makeUser({
    uid: 'asm-1',
    displayName: 'Priya ASM',
    role: 'ASM',
    managerId: 'zsm-1',
    supervisorIds: ['zsm-1', 'admin-1'],
    lastKnownLat: 25.3176,
    lastKnownLng: 82.9739,
    lastKnownUpdatedAt: '2026-12-13T10:20:00.000Z',
  }),
  makeUser({
    uid: 'mr-1',
    displayName: 'Amit MR',
    role: 'MR',
    managerId: 'asm-1',
    supervisorIds: ['asm-1', 'zsm-1', 'admin-1'],
    dailyRouteDate: TODAY,
    dailyRouteId: 'r-1',
    dailyRouteName: 'RT-01 · Cantt Market',
    lastKnownLat: 25.32,
    lastKnownLng: 82.98,
    lastKnownUpdatedAt: '2026-12-13T10:25:00.000Z',
  }),
  makeUser({
    uid: 'mr-2',
    displayName: 'Neha MR',
    role: 'MR',
    managerId: 'asm-1',
    supervisorIds: ['asm-1', 'zsm-1', 'admin-1'],
    dailyRouteDate: YESTERDAY, // Yesterday's route should NOT count as active today
    dailyRouteId: 'r-2',
    dailyRouteName: 'RT-02 · Lanka Chowk',
  }),
  makeUser({
    uid: 'mr-other',
    displayName: 'Vikram Other MR',
    role: 'MR',
    managerId: 'zsm-other',
    supervisorIds: ['zsm-other'],
  }),
];

const DEALERS: Dealer[] = [
  makeDealer({ id: 'd-1', name: 'Kashi Pharma', ownerId: 'mr-1', routeId: 'r-1', routeName: 'Cantt Market' }),
  makeDealer({ id: 'd-2', name: 'Ganga Medical', ownerId: 'mr-2', routeId: 'r-2', routeName: 'Lanka Chowk' }),
  makeDealer({ id: 'd-3', name: 'Varanasi Distributors', ownerId: 'asm-1', routeId: 'r-1', routeName: 'Cantt Market' }),
  makeDealer({ id: 'd-other', name: 'Outside Zone Chemist', ownerId: 'mr-other', routeId: 'r-2', routeName: 'Lanka Chowk' }),
];

const VISITS: Visit[] = [
  // Today visits
  makeVisit({
    id: 'v-today-1',
    ownerId: 'mr-1',
    dealerId: 'd-1',
    routeId: 'r-1',
    date: TODAY,
    scheduledTime: '09:30',
    status: 'Completed',
    purpose: 'Order Collection',
    orderValue: 12500,
    discountAmount: 500,
  }),
  makeVisit({
    id: 'v-today-2',
    ownerId: 'mr-1',
    dealerId: 'd-1',
    routeId: 'r-1',
    date: TODAY,
    scheduledTime: '11:00',
    status: 'Completed',
    purpose: 'Telephonic Order',
    orderValue: 4500,
    discountAmount: 150,
  }),
  makeVisit({
    id: 'v-today-3',
    ownerId: 'mr-2',
    dealerId: 'd-2',
    routeId: 'r-2',
    date: TODAY,
    scheduledTime: '10:15',
    status: 'In Progress',
    purpose: 'Stock Audit',
    orderValue: 0,
  }),
  makeVisit({
    id: 'v-today-4',
    ownerId: 'asm-1',
    dealerId: 'd-3',
    routeId: 'r-1',
    date: TODAY,
    scheduledTime: '14:00',
    status: 'Scheduled',
    purpose: 'Quarterly Review',
    orderValue: 0,
  }),
  // Cancelled visit today must be excluded
  makeVisit({
    id: 'v-today-cancelled',
    ownerId: 'mr-1',
    dealerId: 'd-1',
    routeId: 'r-1',
    date: TODAY,
    scheduledTime: '15:00',
    status: 'Cancelled',
    orderValue: 9999,
  }),
  // Yesterday visit (counts in monthOrderValue, NOT in today metrics)
  makeVisit({
    id: 'v-yesterday',
    ownerId: 'mr-1',
    dealerId: 'd-1',
    routeId: 'r-1',
    date: YESTERDAY,
    scheduledTime: '12:00',
    status: 'Completed',
    orderValue: 20000,
  }),
  // Outside hierarchy visit (must never leak to ASM/ZSM/MR)
  makeVisit({
    id: 'v-other-zone',
    ownerId: 'mr-other',
    dealerId: 'd-other',
    routeId: 'r-2',
    date: TODAY,
    scheduledTime: '09:00',
    status: 'Completed',
    orderValue: 50000,
  }),
];

const FOLLOW_UPS: FollowUp[] = [
  makeFollowUp({ id: 'f-1', ownerId: 'mr-1', dealerId: 'd-1', dueDate: YESTERDAY }), // overdue
  makeFollowUp({ id: 'f-2', ownerId: 'mr-2', dealerId: 'd-2', dueDate: TODAY }), // open on schedule
  makeFollowUp({ id: 'f-3', ownerId: 'mr-1', dealerId: 'd-1', dueDate: YESTERDAY, completed: true }), // closed
  makeFollowUp({ id: 'f-other', ownerId: 'mr-other', dealerId: 'd-other', dueDate: YESTERDAY }), // outside hierarchy
];

describe('dashboardAnalytics', () => {
  it('formats ISO date in a timezone-safe human format', () => {
    assert.equal(formatDashboardFullDate('2026-12-13'), 'Sun, 13 Dec 2026');
  });

  it('restricts MR to strictly self data and excludes other users', () => {
    const mr = USERS.find((u) => u.uid === 'mr-1')!;
    const data = buildTodayDashboardData({
      todayIso: TODAY,
      currentUser: mr,
      isAdmin: false,
      accessibleUsers: USERS, // even if full pool passed, hierarchy enforces self only
      visits: VISITS,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });

    assert.equal(data.canViewSubordinates, false);
    assert.equal(data.subordinateCount, 0);
    assert.deepEqual(data.targetUids, ['mr-1']);
    assert.equal(data.summary.todayTotalVisits, 2);
    assert.equal(data.summary.todayCompletedVisits, 2);
    assert.equal(data.summary.todayFieldVisits, 1);
    assert.equal(data.summary.todayTelephonicVisits, 1);
    assert.equal(data.summary.todayOrderCount, 2);
    assert.equal(data.summary.todayOrderValue, 17000);
    assert.equal(data.summary.todayFieldOrderValue, 12500);
    assert.equal(data.summary.todayTelephonicOrderValue, 4500);
    assert.equal(data.summary.todayDiscountTotal, 650);
    assert.equal(data.summary.monthOrderValue, 37000); // 17000 today + 20000 yesterday
    assert.equal(data.summary.openFollowUps, 1);
    assert.equal(data.summary.overdueFollowUps, 1);
    assert.equal(data.summary.goalTarget, 5);
    assert.equal(data.summary.goalPercent, 40);
  });

  it('aggregates ASM self + reporting MRs and supports all/self/subordinates/member drilldown', () => {
    const asm = USERS.find((u) => u.uid === 'asm-1')!;

    // 1. All team (ASM + MR-1 + MR-2; excludes ZSM, Admin, MR-Other)
    const allTeam = buildTodayDashboardData({
      todayIso: TODAY,
      currentUser: asm,
      isAdmin: false,
      accessibleUsers: USERS,
      visits: VISITS,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });

    assert.equal(allTeam.canViewSubordinates, true);
    assert.equal(allTeam.subordinateCount, 2);
    assert.equal(allTeam.summary.totalTeamCount, 3);
    assert.equal(allTeam.summary.todayTotalVisits, 4); // 2 (mr-1) + 1 (mr-2) + 1 (asm-1)
    assert.equal(allTeam.summary.todayCompletedVisits, 2);
    assert.equal(allTeam.summary.todayInProgressVisits, 1);
    assert.equal(allTeam.summary.todayScheduledVisits, 1);
    assert.equal(allTeam.summary.todayOrderValue, 17000); // mr-other's 50000 excluded
    assert.equal(allTeam.summary.goalTarget, 15); // 3 field users * 5
    assert.equal(allTeam.summary.activeTeamCount, 3); // asm-1 (visit+GPS), mr-1 (visits+route+GPS), mr-2 (in-progress visit)
    assert.equal(allTeam.summary.locatedTeamCount, 2); // asm-1 and mr-1 have live GPS
    assert.equal(allTeam.summary.onRouteTeamCount, 1); // only mr-1 has route for TODAY (mr-2 was YESTERDAY)

    // 2. Subordinates only (MR-1 + MR-2)
    const subsOnly = buildTodayDashboardData({
      todayIso: TODAY,
      currentUser: asm,
      isAdmin: false,
      accessibleUsers: USERS,
      visits: VISITS,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'subordinates',
      nowMs: NOW_MS,
    });
    assert.equal(subsOnly.summary.totalTeamCount, 2);
    assert.equal(subsOnly.summary.todayTotalVisits, 3);
    assert.equal(subsOnly.summary.todayScheduledVisits, 0);

    // 3. Focused subordinate drilldown (MR-2 only)
    const focused = buildTodayDashboardData({
      todayIso: TODAY,
      currentUser: asm,
      isAdmin: false,
      accessibleUsers: USERS,
      visits: VISITS,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      focusedMemberUid: 'mr-2',
      nowMs: NOW_MS,
    });
    assert.equal(focused.focusedMember?.uid, 'mr-2');
    assert.equal(focused.summary.todayTotalVisits, 1);
    assert.equal(focused.summary.todayInProgressVisits, 1);
    assert.equal(focused.summary.todayOrderValue, 0);
    assert.equal(focused.summary.goalTarget, 5);

    // 4. Attempting to focus an unauthorized user outside hierarchy is ignored
    const unauthorizedFocus = resolveDashboardTargetUids({
      currentUser: asm,
      isAdmin: false,
      accessibleUsers: USERS,
      scopeMode: 'all',
      focusedMemberUid: 'mr-other',
    });
    assert.equal(unauthorizedFocus.focusedMember, null);
    assert.equal(unauthorizedFocus.targetUids.includes('mr-other'), false);
  });

  it('aggregates ZSM across ASMs and transitive MRs, and Admin across the entire organization', () => {
    const zsm = USERS.find((u) => u.uid === 'zsm-1')!;
    const zsmData = buildTodayDashboardData({
      todayIso: TODAY,
      currentUser: zsm,
      isAdmin: false,
      accessibleUsers: USERS,
      visits: VISITS,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });
    assert.equal(zsmData.subordinateCount, 3); // asm-1, mr-1, mr-2
    assert.equal(zsmData.summary.todayOrderValue, 17000);

    const admin = USERS.find((u) => u.uid === 'admin-1')!;
    const adminData = buildTodayDashboardData({
      todayIso: TODAY,
      currentUser: admin,
      isAdmin: true,
      accessibleUsers: USERS,
      visits: VISITS,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });
    assert.equal(adminData.subordinateCount, 5);
    assert.equal(adminData.summary.todayOrderValue, 67000); // 17000 + 50000 from mr-other
    assert.equal(adminData.summary.todayTotalVisits, 5);
  });

  it('filters today visits by status, channel, route, and search query, and sorts team rows', () => {
    const admin = USERS.find((u) => u.uid === 'admin-1')!;
    const data = buildTodayDashboardData({
      todayIso: TODAY,
      currentUser: admin,
      isAdmin: true,
      accessibleUsers: USERS,
      visits: VISITS,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });

    const dealersById = new Map(DEALERS.map((d) => [d.id, d]));
    const usersById = new Map(USERS.map((u) => [u.uid, u]));

    const telephonicOnly = filterTodayDashboardVisits(data.todayVisits, {
      statusFilter: 'All',
      channelFilter: 'Telephonic',
      dealersById,
      usersById,
    });
    assert.equal(telephonicOnly.length, 1);
    assert.equal(telephonicOnly[0].id, 'v-today-2');

    const inProgressOnly = filterTodayDashboardVisits(data.todayVisits, {
      statusFilter: 'In Progress',
      channelFilter: 'All',
      dealersById,
      usersById,
    });
    assert.equal(inProgressOnly.length, 1);
    assert.equal(inProgressOnly[0].id, 'v-today-3');

    const searchBySalesperson = filterTodayDashboardVisits(data.todayVisits, {
      statusFilter: 'All',
      channelFilter: 'All',
      searchQuery: 'priya',
      dealersById,
      usersById,
    });
    assert.equal(searchBySalesperson.length, 1);
    assert.equal(searchBySalesperson[0].ownerId, 'asm-1');

    const sortedByOrder = filterAndSortTeamMemberRows(data.teamRows, {
      scopeMode: 'subordinates',
      sortBy: 'orderValue',
    });
    assert.equal(sortedByOrder.some((r) => r.isSelf), false);
    assert.equal(sortedByOrder[0].user.uid, 'mr-other'); // 50000
    assert.equal(sortedByOrder[1].user.uid, 'mr-1'); // 17000

    const sortedByCompleted = filterAndSortTeamMemberRows(data.teamRows, {
      scopeMode: 'all',
      roleFilter: 'MR',
      sortBy: 'completedVisits',
    });
    assert.equal(sortedByCompleted.every((r) => r.canonicalRole === 'MR'), true);
    assert.equal(sortedByCompleted[0].user.uid, 'mr-1'); // 2 completed visits
  });

  it('generates 14 selectable dates (past 6 days, today, next 7 days) and clamps out-of-range dates', () => {
    assert.equal(shiftIsoDate('2026-01-03', -6), '2025-12-28');
    assert.equal(shiftIsoDate('2026-12-28', 7), '2027-01-04');

    const crossYearLast7 = getSelectableLast7Days('2026-01-03');
    assert.equal(crossYearLast7.length, 7);
    assert.equal(crossYearLast7[0].dateIso, '2025-12-28');
    assert.equal(crossYearLast7[5].isYesterday, true);
    assert.equal(crossYearLast7[6].dateIso, '2026-01-03');
    assert.equal(crossYearLast7[6].isToday, true);

    const crossYearWindow = getSelectableDashboardDates('2026-12-28');
    assert.equal(crossYearWindow.length, 14);
    assert.equal(crossYearWindow[0].dateIso, '2026-12-22');
    assert.equal(crossYearWindow[5].isYesterday, true);
    assert.equal(crossYearWindow[6].dateIso, '2026-12-28');
    assert.equal(crossYearWindow[6].isToday, true);
    assert.equal(crossYearWindow[6].isFuture, false);
    assert.equal(crossYearWindow[7].dateIso, '2026-12-29');
    assert.equal(crossYearWindow[7].isTomorrow, true);
    assert.equal(crossYearWindow[7].isFuture, true);
    assert.equal(crossYearWindow[7].shortTabLabel, 'Tomorrow');
    assert.equal(crossYearWindow[13].dateIso, '2027-01-04');
    assert.equal(crossYearWindow[13].isFuture, true);

    assert.equal(clampDashboardSelectedDate('2026-12-07', TODAY), '2026-12-07'); // today - 6
    assert.equal(clampDashboardSelectedDate('2026-12-12', TODAY), '2026-12-12'); // yesterday
    assert.equal(clampDashboardSelectedDate('2026-12-14', TODAY), '2026-12-14'); // tomorrow (+1)
    assert.equal(clampDashboardSelectedDate('2026-12-20', TODAY), '2026-12-20'); // today + 7
    assert.equal(clampDashboardSelectedDate('2026-12-06', TODAY), TODAY); // older than -6 -> clamped to today
    assert.equal(clampDashboardSelectedDate('2026-12-21', TODAY), TODAY); // beyond +7 -> clamped to today
    assert.equal(clampDashboardSelectedDate('invalid', TODAY), TODAY);
  });

  it('switches the entire dashboard to any selected date from the last 7 days with per-day overview counts', () => {
    const asm = USERS.find((u) => u.uid === 'asm-1')!;
    const visitsWithHistory: Visit[] = [
      ...VISITS,
      makeVisit({
        id: 'v-day-minus-6',
        ownerId: 'mr-2',
        dealerId: 'd-2',
        routeId: 'r-2',
        date: '2026-12-07',
        scheduledTime: '11:00',
        status: 'Completed',
        orderValue: 8000,
      }),
      makeVisit({
        id: 'v-day-minus-7',
        ownerId: 'mr-1',
        dealerId: 'd-1',
        routeId: 'r-1',
        date: '2026-12-06',
        scheduledTime: '10:00',
        status: 'Completed',
        orderValue: 99000,
      }),
    ];

    // Select Yesterday (2026-12-12)
    const yesterdayData = buildTodayDashboardData({
      todayIso: TODAY,
      selectedDateIso: YESTERDAY,
      currentUser: asm,
      isAdmin: false,
      accessibleUsers: USERS,
      visits: visitsWithHistory,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });

    assert.equal(yesterdayData.selectedDateIso, YESTERDAY);
    assert.equal(yesterdayData.isTodaySelected, false);
    assert.equal(yesterdayData.selectedDateShortLabel, 'Yesterday');
    // Only yesterday's visit for mr-1 (20000) should populate KPIs & visits list
    assert.equal(yesterdayData.summary.todayTotalVisits, 1);
    assert.equal(yesterdayData.summary.todayCompletedVisits, 1);
    assert.equal(yesterdayData.summary.todayOrderValue, 20000);
    assert.equal(yesterdayData.summary.goalTarget, 15); // single-day goal for 3 field members
    assert.equal(yesterdayData.todayVisits.length, 1);
    assert.equal(yesterdayData.todayVisits[0].id, 'v-yesterday');

    // Per-day overview covers all 7 selectable dates cleanly
    assert.equal(yesterdayData.last7DaysOverview.length, 7);
    assert.equal(
      yesterdayData.last7DaysOverview.find((d) => d.dateIso === '2026-12-07')?.orderValue,
      8000
    );
    assert.equal(
      yesterdayData.last7DaysOverview.find((d) => d.dateIso === YESTERDAY)?.orderValue,
      20000
    );
    assert.equal(
      yesterdayData.last7DaysOverview.find((d) => d.dateIso === TODAY)?.orderValue,
      17000
    );

    // Selecting 6 days ago (2026-12-07) shows only that date's visit (mr-2, 8000)
    const oldestAllowed = buildTodayDashboardData({
      todayIso: TODAY,
      selectedDateIso: '2026-12-07',
      currentUser: asm,
      isAdmin: false,
      accessibleUsers: USERS,
      visits: visitsWithHistory,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });
    assert.equal(oldestAllowed.selectedDateIso, '2026-12-07');
    assert.equal(oldestAllowed.summary.todayTotalVisits, 1);
    assert.equal(oldestAllowed.summary.todayOrderValue, 8000);
    // Team member row for mr-2 infers route from logged visit on 2026-12-07
    const mr2Row = oldestAllowed.teamRows.find((r) => r.user.uid === 'mr-2')!;
    assert.equal(mr2Row.todayOrderValue, 8000);
    assert.equal(mr2Row.activeTodayRouteName, 'RT-02 · Lanka Chowk');
  });

  it('allows selecting dates in the next 7 days to inspect assigned visit plans for self and subordinates', () => {
    const tomorrow = shiftIsoDate(TODAY, 1); // 2026-12-14
    const dayPlus7 = shiftIsoDate(TODAY, 7); // 2026-12-20
    const dayPlus8 = shiftIsoDate(TODAY, 8); // 2026-12-21 (outside window)

    const visitsWithFuturePlans: Visit[] = [
      ...VISITS,
      makeVisit({
        id: 'v-tomorrow-mr1',
        ownerId: 'mr-1',
        dealerId: 'd-1',
        routeId: 'r-1',
        date: tomorrow,
        scheduledTime: '09:30',
        status: 'Scheduled',
        purpose: 'Order Collection',
        orderValue: 0,
      }),
      makeVisit({
        id: 'v-tomorrow-mr2',
        ownerId: 'mr-2',
        dealerId: 'd-2',
        routeId: 'r-2',
        date: tomorrow,
        scheduledTime: '11:00',
        status: 'Scheduled',
        purpose: 'New Lineup Pitch',
        orderValue: 0,
      }),
      makeVisit({
        id: 'v-day7-mr1',
        ownerId: 'mr-1',
        dealerId: 'd-1',
        routeId: 'r-1',
        date: dayPlus7,
        scheduledTime: '10:00',
        status: 'Scheduled',
        purpose: 'Payment Follow-up',
        orderValue: 0,
      }),
      makeVisit({
        id: 'v-day8-mr1',
        ownerId: 'mr-1',
        dealerId: 'd-1',
        routeId: 'r-1',
        date: dayPlus8,
        scheduledTime: '10:00',
        status: 'Scheduled',
        purpose: 'Stock Audit',
        orderValue: 0,
      }),
      makeVisit({
        id: 'v-tomorrow-cancelled',
        ownerId: 'mr-1',
        dealerId: 'd-1',
        routeId: 'r-1',
        date: tomorrow,
        scheduledTime: '16:00',
        status: 'Cancelled',
        orderValue: 0,
      }),
    ];

    // 1. MR viewing Tomorrow sees strictly their own assigned plan
    const mr1 = USERS.find((u) => u.uid === 'mr-1')!;
    const mrTomorrow = buildTodayDashboardData({
      todayIso: TODAY,
      selectedDateIso: tomorrow,
      currentUser: mr1,
      isAdmin: false,
      accessibleUsers: USERS,
      visits: visitsWithFuturePlans,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });

    assert.equal(mrTomorrow.selectedDateIso, tomorrow);
    assert.equal(mrTomorrow.isTodaySelected, false);
    assert.equal(mrTomorrow.isFutureDateSelected, true);
    assert.equal(mrTomorrow.selectedDateShortLabel, 'Tomorrow');
    assert.equal(mrTomorrow.summary.todayTotalVisits, 1);
    assert.equal(mrTomorrow.summary.todayScheduledVisits, 1);
    assert.equal(mrTomorrow.summary.todayCompletedVisits, 0);
    assert.equal(mrTomorrow.todayVisits.length, 1);
    assert.equal(mrTomorrow.todayVisits[0].id, 'v-tomorrow-mr1');

    // Overview includes all 14 dates with planned visit counts for future dates (excluding cancelled & +8)
    assert.equal(mrTomorrow.selectableDatesOverview.length, 14);
    assert.equal(
      mrTomorrow.selectableDatesOverview.find((d) => d.dateIso === tomorrow)?.visitCount,
      1
    );
    assert.equal(
      mrTomorrow.selectableDatesOverview.find((d) => d.dateIso === tomorrow)?.scheduledCount,
      1
    );
    assert.equal(
      mrTomorrow.selectableDatesOverview.find((d) => d.dateIso === dayPlus7)?.visitCount,
      1
    );
    assert.equal(
      mrTomorrow.selectableDatesOverview.some((d) => d.dateIso === dayPlus8),
      false
    );

    // 2. ASM viewing Tomorrow sees both reporting MRs' planned visits and inferred planned routes
    const asm = USERS.find((u) => u.uid === 'asm-1')!;
    const asmTomorrow = buildTodayDashboardData({
      todayIso: TODAY,
      selectedDateIso: tomorrow,
      currentUser: asm,
      isAdmin: false,
      accessibleUsers: USERS,
      visits: visitsWithFuturePlans,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });

    assert.equal(asmTomorrow.isFutureDateSelected, true);
    assert.equal(asmTomorrow.summary.todayTotalVisits, 2);
    assert.equal(asmTomorrow.summary.todayScheduledVisits, 2);
    assert.equal(asmTomorrow.summary.activeTeamCount, 2);
    const asmMr2Row = asmTomorrow.teamRows.find((r) => r.user.uid === 'mr-2')!;
    assert.equal(asmMr2Row.todayScheduledVisits, 1);
    assert.equal(asmMr2Row.activeTodayRouteName, 'RT-02 · Lanka Chowk');

    // 3. Selecting Today + 7 days shows the 7th day plan cleanly
    const mrDay7 = buildTodayDashboardData({
      todayIso: TODAY,
      selectedDateIso: dayPlus7,
      currentUser: mr1,
      isAdmin: false,
      accessibleUsers: USERS,
      visits: visitsWithFuturePlans,
      dealers: DEALERS,
      routes: ROUTES,
      followUps: FOLLOW_UPS,
      dailyVisitGoal: 5,
      scopeMode: 'all',
      nowMs: NOW_MS,
    });
    assert.equal(mrDay7.selectedDateIso, dayPlus7);
    assert.equal(mrDay7.isFutureDateSelected, true);
    assert.equal(mrDay7.selectedDateShortLabel, '20 Dec');
    assert.equal(mrDay7.todayVisits.length, 1);
    assert.equal(mrDay7.todayVisits[0].id, 'v-day7-mr1');
  });
});

