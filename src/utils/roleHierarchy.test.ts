import test from 'node:test';
import assert from 'node:assert/strict';
import { Route, UserProfile } from '../types';
import {
  buildOrgHierarchyTree,
  canEditVisitOrder,
  canManageDealer,
  canManageSubordinateOrder,
  canScheduleVisitFor,
  canSelectRoute,
  canViewUserReport,
  computeCascadeSupervisorUpdates,
  computeSupervisorIds,
  getAccessibleUserIds,
  getDealerAssignableRoutes,
  getEligibleManagers,
  getSelectableRoutesForUser,
  getSubordinateIds,
  isAdminRole,
  isFieldRole,
  normalizeUserRole,
  resolveDealerOwnerForRoute,
} from './roleHierarchy';

function makeUser(
  overrides: Partial<UserProfile> & Pick<UserProfile, 'uid' | 'displayName' | 'role'>
): UserProfile {
  return {
    uid: overrides.uid,
    displayName: overrides.displayName,
    email: overrides.email ?? `${overrides.uid}@sangam.in`,
    hqId: overrides.hqId ?? 'hq_1',
    hqName: overrides.hqName ?? 'Varanasi HQ',
    assignedRouteIds: overrides.assignedRouteIds ?? [],
    role: overrides.role,
    status: overrides.status ?? 'active',
    managerId: overrides.managerId ?? '',
    managerName: overrides.managerName ?? '',
    supervisorIds: overrides.supervisorIds ?? [],
  };
}

const adminUser = makeUser({ uid: 'u_admin', displayName: 'Gaurav Admin', role: 'ADMIN', hqId: '', hqName: '' });
const legacyManager = makeUser({ uid: 'u_legacy_mgr', displayName: 'Legacy Manager', role: 'manager', hqId: '', hqName: '' });
const zsmNorth = makeUser({ uid: 'u_zsm_1', displayName: 'Vikram ZSM', role: 'ZSM', managerId: 'u_admin' });
const asmEast = makeUser({ uid: 'u_asm_1', displayName: 'Priya ASM', role: 'ASM', managerId: 'u_zsm_1', supervisorIds: ['u_zsm_1', 'u_admin'] });
const asmWest = makeUser({ uid: 'u_asm_2', displayName: 'Rohit ASM', role: 'ASM', managerId: 'u_zsm_1', supervisorIds: ['u_zsm_1', 'u_admin'] });
const mr1 = makeUser({ uid: 'u_mr_1', displayName: 'Amit MR', role: 'MR', managerId: 'u_asm_1', supervisorIds: ['u_asm_1', 'u_zsm_1', 'u_admin'] });
const mr2 = makeUser({ uid: 'u_mr_2', displayName: 'Neha MR', role: 'rep', managerId: 'u_asm_1', supervisorIds: ['u_asm_1', 'u_zsm_1', 'u_admin'] });
const mr3 = makeUser({ uid: 'u_mr_3', displayName: 'Suresh MR', role: 'MR', managerId: 'u_asm_2', supervisorIds: ['u_asm_2', 'u_zsm_1', 'u_admin'] });
const mrUnassigned = makeUser({ uid: 'u_mr_4', displayName: 'Kiran MR', role: 'MR' });

const orgUsers: UserProfile[] = [
  adminUser,
  legacyManager,
  zsmNorth,
  asmEast,
  asmWest,
  mr1,
  mr2,
  mr3,
  mrUnassigned,
];

test('normalizeUserRole preserves backward compatibility for legacy rep and manager roles', () => {
  assert.equal(normalizeUserRole('MR'), 'MR');
  assert.equal(normalizeUserRole('rep'), 'MR');
  assert.equal(normalizeUserRole('ASM'), 'ASM');
  assert.equal(normalizeUserRole('ZSM'), 'ZSM');
  assert.equal(normalizeUserRole('ADMIN'), 'ADMIN');
  assert.equal(normalizeUserRole('manager'), 'ADMIN');
  assert.equal(isAdminRole(adminUser), true);
  assert.equal(isAdminRole(legacyManager), true);
  assert.equal(isAdminRole(zsmNorth), false);
  assert.equal(isFieldRole(mr1), true);
  assert.equal(isFieldRole(mr2), true);
  assert.equal(isFieldRole(asmEast), true);
  assert.equal(isFieldRole(zsmNorth), true);
  assert.equal(isFieldRole(adminUser), false);
});

test('getSubordinateIds resolves direct and transitive subordinates across ZSM -> ASM -> MR', () => {
  const zsmSubs = getSubordinateIds(zsmNorth.uid, orgUsers);
  assert.deepEqual(
    new Set(zsmSubs),
    new Set(['u_asm_1', 'u_asm_2', 'u_mr_1', 'u_mr_2', 'u_mr_3'])
  );

  const asmEastSubs = getSubordinateIds(asmEast.uid, orgUsers);
  assert.deepEqual(new Set(asmEastSubs), new Set(['u_mr_1', 'u_mr_2']));

  const mrSubs = getSubordinateIds(mr1.uid, orgUsers);
  assert.deepEqual(mrSubs, []);
});

test('getAccessibleUserIds enforces MR self-only, ASM/ZSM self+subordinates, and ADMIN all-org', () => {
  assert.deepEqual(getAccessibleUserIds(mr1, orgUsers), ['u_mr_1']);

  assert.deepEqual(
    new Set(getAccessibleUserIds(asmEast, orgUsers)),
    new Set(['u_asm_1', 'u_mr_1', 'u_mr_2'])
  );

  assert.deepEqual(
    new Set(getAccessibleUserIds(zsmNorth, orgUsers)),
    new Set(['u_zsm_1', 'u_asm_1', 'u_asm_2', 'u_mr_1', 'u_mr_2', 'u_mr_3'])
  );

  assert.equal(getAccessibleUserIds(adminUser, orgUsers).length, orgUsers.length);
});

test('canViewUserReport and canScheduleVisitFor enforce self + subordinate boundaries', () => {
  // MR: self only
  assert.equal(canViewUserReport(mr1, mr1.uid, orgUsers), true);
  assert.equal(canViewUserReport(mr1, mr2.uid, orgUsers), false);
  assert.equal(canScheduleVisitFor(mr1, asmEast.uid, orgUsers), false);

  // ASM East: self + MR1 + MR2, NOT MR3 (under ASM West) or ZSM
  assert.equal(canViewUserReport(asmEast, asmEast.uid, orgUsers), true);
  assert.equal(canViewUserReport(asmEast, mr1.uid, orgUsers), true);
  assert.equal(canScheduleVisitFor(asmEast, mr2.uid, orgUsers), true);
  assert.equal(canViewUserReport(asmEast, mr3.uid, orgUsers), false);
  assert.equal(canScheduleVisitFor(asmEast, zsmNorth.uid, orgUsers), false);

  // ZSM North: self + both ASMs + all 3 MRs under them, NOT unassigned MR
  assert.equal(canViewUserReport(zsmNorth, asmEast.uid, orgUsers), true);
  assert.equal(canScheduleVisitFor(zsmNorth, mr3.uid, orgUsers), true);
  assert.equal(canViewUserReport(zsmNorth, mrUnassigned.uid, orgUsers), false);

  // ADMIN: everyone
  assert.equal(canViewUserReport(adminUser, mrUnassigned.uid, orgUsers), true);
  assert.equal(canScheduleVisitFor(adminUser, mr3.uid, orgUsers), true);
});

test('getEligibleManagers enforces upward hierarchy and blocks cycles or blocked managers', () => {
  const blockedAsm = makeUser({ uid: 'u_asm_blocked', displayName: 'Blocked ASM', role: 'ASM', status: 'blocked' });
  const usersWithBlocked = [...orgUsers, blockedAsm];

  const mrManagers = getEligibleManagers(usersWithBlocked, 'MR', mr1.uid);
  assert.ok(mrManagers.some((u) => u.uid === asmEast.uid));
  assert.ok(mrManagers.some((u) => u.uid === zsmNorth.uid));
  assert.ok(mrManagers.some((u) => u.uid === adminUser.uid));
  assert.ok(!mrManagers.some((u) => u.uid === mr2.uid), 'MR cannot report to MR');
  assert.ok(!mrManagers.some((u) => u.uid === blockedAsm.uid), 'Blocked manager excluded');

  const asmManagers = getEligibleManagers(usersWithBlocked, 'ASM', asmEast.uid);
  assert.ok(asmManagers.some((u) => u.uid === zsmNorth.uid));
  assert.ok(asmManagers.some((u) => u.uid === adminUser.uid));
  assert.ok(!asmManagers.some((u) => u.uid === asmWest.uid), 'ASM cannot report to ASM');
  assert.ok(!asmManagers.some((u) => u.uid === mr1.uid), 'ASM cannot report to subordinate MR');

  const zsmManagers = getEligibleManagers(usersWithBlocked, 'ZSM', zsmNorth.uid);
  assert.ok(zsmManagers.every((u) => normalizeUserRole(u.role) === 'ADMIN'));

  const adminManagers = getEligibleManagers(usersWithBlocked, 'ADMIN', adminUser.uid);
  assert.equal(adminManagers.length, 0);
});

test('computeSupervisorIds builds cycle-safe ancestor chain and cascade updates descendants', () => {
  const chain = computeSupervisorIds(mr1.uid, asmEast.uid, orgUsers);
  assert.deepEqual(chain, ['u_asm_1', 'u_zsm_1', 'u_admin']);

  // Cycle guard
  const cyclicA = makeUser({ uid: 'cyc_a', displayName: 'A', role: 'ZSM', managerId: 'cyc_b' });
  const cyclicB = makeUser({ uid: 'cyc_b', displayName: 'B', role: 'ASM', managerId: 'cyc_a' });
  assert.deepEqual(computeSupervisorIds('cyc_a', 'cyc_b', [cyclicA, cyclicB]), ['cyc_b']);

  // Cascade update when ASM East moves to report directly to Admin instead of ZSM North
  const updatedList = orgUsers.map((u) =>
    u.uid === asmEast.uid ? { ...u, managerId: adminUser.uid } : u
  );
  const cascade = computeCascadeSupervisorUpdates(updatedList);
  const asmPatch = cascade.find((c) => c.uid === asmEast.uid);
  const mr1Patch = cascade.find((c) => c.uid === mr1.uid);
  const mr2Patch = cascade.find((c) => c.uid === mr2.uid);
  assert.deepEqual(asmPatch?.supervisorIds, ['u_admin']);
  assert.deepEqual(mr1Patch?.supervisorIds, ['u_asm_1', 'u_admin']);
  assert.deepEqual(mr2Patch?.supervisorIds, ['u_asm_1', 'u_admin']);
});

test('buildOrgHierarchyTree nests ZSM -> ASM -> MR and separates unassigned field users', () => {
  const { roots, unassignedFieldUsers } = buildOrgHierarchyTree(orgUsers);
  const adminNode = roots.find((r) => r.user.uid === adminUser.uid);
  assert.ok(adminNode);
  assert.equal(adminNode.totalSubordinateCount, 6); // ZSM + 2 ASMs + 3 MRs
  assert.equal(unassignedFieldUsers.length, 1);
  assert.equal(unassignedFieldUsers[0].uid, mrUnassigned.uid);
});

function makeRoute(
  overrides: Partial<Route> & Pick<Route, 'id' | 'code' | 'name' | 'assignedUserId' | 'assignedUserName'>
): Route {
  return {
    id: overrides.id,
    code: overrides.code,
    name: overrides.name,
    hqId: overrides.hqId ?? 'hq_1',
    hqName: overrides.hqName ?? 'Varanasi HQ',
    assignedUserId: overrides.assignedUserId,
    assignedUserName: overrides.assignedUserName,
    visitDay: overrides.visitDay ?? 'Monday',
    status: overrides.status ?? 'Active',
    ownerId: overrides.ownerId ?? overrides.assignedUserId,
  };
}

test('canSelectRoute and getSelectableRoutesForUser grant ZSM and ASM access to subordinate routes while isolating MRs', () => {
  const rtZsm = makeRoute({ id: 'rt_zsm', code: 'RT-01', name: 'Zone HQ Beat', assignedUserId: zsmNorth.uid, assignedUserName: zsmNorth.displayName });
  const rtAsm1 = makeRoute({ id: 'rt_asm1', code: 'RT-02', name: 'East Area Beat', assignedUserId: asmEast.uid, assignedUserName: asmEast.displayName });
  const rtMr1 = makeRoute({ id: 'rt_mr1', code: 'RT-03', name: 'Lanka Market', assignedUserId: mr1.uid, assignedUserName: mr1.displayName });
  const rtMr2 = makeRoute({ id: 'rt_mr2', code: 'RT-04', name: 'Sigra Beat', assignedUserId: mr2.uid, assignedUserName: mr2.displayName });
  const rtMr3 = makeRoute({ id: 'rt_mr3', code: 'RT-05', name: 'West Chowk', assignedUserId: mr3.uid, assignedUserName: mr3.displayName });
  const rtUnassigned = makeRoute({ id: 'rt_mr4', code: 'RT-06', name: 'Outer Beat', assignedUserId: mrUnassigned.uid, assignedUserName: mrUnassigned.displayName });
  const allRoutes = [rtUnassigned, rtMr3, rtMr2, rtMr1, rtAsm1, rtZsm];

  // MR: own routes only
  assert.equal(canSelectRoute(mr1, rtMr1, orgUsers), true);
  assert.equal(canSelectRoute(mr1, rtMr2, orgUsers), false);
  assert.equal(canSelectRoute(mr1, rtAsm1, orgUsers), false);
  assert.deepEqual(
    getSelectableRoutesForUser(mr1, allRoutes, orgUsers).map((r) => r.id),
    ['rt_mr1']
  );

  // ASM East: own route first, then reporting MRs (MR1 & MR2); NOT MR3 (under ASM West), ZSM, or unassigned MR
  assert.equal(canSelectRoute(asmEast, rtAsm1, orgUsers), true);
  assert.equal(canSelectRoute(asmEast, rtMr1, orgUsers), true);
  assert.equal(canSelectRoute(asmEast, rtMr2, orgUsers), true);
  assert.equal(canSelectRoute(asmEast, rtMr3, orgUsers), false);
  assert.equal(canSelectRoute(asmEast, rtZsm, orgUsers), false);
  assert.equal(canSelectRoute(asmEast, rtUnassigned, orgUsers), false);
  const asmSelectable = getSelectableRoutesForUser(asmEast, allRoutes, orgUsers);
  assert.equal(asmSelectable[0].id, 'rt_asm1', 'Own route should sort first');
  assert.deepEqual(
    new Set(asmSelectable.map((r) => r.id)),
    new Set(['rt_asm1', 'rt_mr1', 'rt_mr2'])
  );

  // ZSM North: own route first, then reporting ASM + all transitive MRs (MR1, MR2, MR3); NOT unassigned MR
  assert.equal(canSelectRoute(zsmNorth, rtZsm, orgUsers), true);
  assert.equal(canSelectRoute(zsmNorth, rtAsm1, orgUsers), true);
  assert.equal(canSelectRoute(zsmNorth, rtMr1, orgUsers), true);
  assert.equal(canSelectRoute(zsmNorth, rtMr3, orgUsers), true);
  assert.equal(canSelectRoute(zsmNorth, rtUnassigned, orgUsers), false);
  const zsmSelectable = getSelectableRoutesForUser(zsmNorth, allRoutes, orgUsers);
  assert.equal(zsmSelectable[0].id, 'rt_zsm', 'Own route should sort first');
  assert.deepEqual(
    new Set(zsmSelectable.map((r) => r.id)),
    new Set(['rt_zsm', 'rt_asm1', 'rt_mr1', 'rt_mr2', 'rt_mr3'])
  );

  // ADMIN: all routes
  assert.equal(canSelectRoute(adminUser, rtUnassigned, orgUsers), true);
  assert.equal(getSelectableRoutesForUser(adminUser, allRoutes, orgUsers).length, allRoutes.length);
});

test('canManageSubordinateOrder and canEditVisitOrder allow ZSM and ASM to add/edit subordinate orders including Completed visits', () => {
  const mr1Scheduled = { ownerId: mr1.uid, status: 'Scheduled' as const };
  const mr1Completed = { ownerId: mr1.uid, status: 'Completed' as const };
  const mr1Cancelled = { ownerId: mr1.uid, status: 'Cancelled' as const };
  const mr3Completed = { ownerId: mr3.uid, status: 'Completed' as const };
  const asm1Completed = { ownerId: asmEast.uid, status: 'Completed' as const };
  const unassignedCompleted = { ownerId: mrUnassigned.uid, status: 'Completed' as const };

  // MR: own active visit only, cannot edit completed visits or other MRs
  assert.equal(canManageSubordinateOrder(mr1, mr1.uid, orgUsers), true);
  assert.equal(canManageSubordinateOrder(mr1, mr2.uid, orgUsers), false);
  assert.equal(canEditVisitOrder(mr1, mr1Scheduled, orgUsers), true);
  assert.equal(canEditVisitOrder(mr1, mr1Completed, orgUsers), false);
  assert.equal(canEditVisitOrder(mr1, mr3Completed, orgUsers), false);

  // ASM East: can add/edit orders for MR1 (even Completed), NOT MR3 (under ASM West) or cancelled visits
  assert.equal(canManageSubordinateOrder(asmEast, mr1.uid, orgUsers), true);
  assert.equal(canManageSubordinateOrder(asmEast, mr3.uid, orgUsers), false);
  assert.equal(canEditVisitOrder(asmEast, mr1Scheduled, orgUsers), true);
  assert.equal(canEditVisitOrder(asmEast, mr1Completed, orgUsers), true);
  assert.equal(canEditVisitOrder(asmEast, mr1Cancelled, orgUsers), false);
  assert.equal(canEditVisitOrder(asmEast, mr3Completed, orgUsers), false);
  assert.equal(canEditVisitOrder(asmEast, asm1Completed, orgUsers), false);

  // ZSM North: can add/edit orders for reporting ASM and all transitive MRs (MR1 & MR3) even when Completed; NOT unassigned MR
  assert.equal(canManageSubordinateOrder(zsmNorth, asmEast.uid, orgUsers), true);
  assert.equal(canManageSubordinateOrder(zsmNorth, mr3.uid, orgUsers), true);
  assert.equal(canEditVisitOrder(zsmNorth, asm1Completed, orgUsers), true);
  assert.equal(canEditVisitOrder(zsmNorth, mr1Completed, orgUsers), true);
  assert.equal(canEditVisitOrder(zsmNorth, mr3Completed, orgUsers), true);
  assert.equal(canEditVisitOrder(zsmNorth, mr1Cancelled, orgUsers), false);
  assert.equal(canEditVisitOrder(zsmNorth, unassignedCompleted, orgUsers), false);

  // ADMIN: can edit any visit
  assert.equal(canEditVisitOrder(adminUser, unassignedCompleted, orgUsers), true);
  assert.equal(canEditVisitOrder(adminUser, mr1Cancelled, orgUsers), true);
});

test('Admin, ZSM, and ASM can add and edit dealers on own and subordinate routes regardless of beat day, status, or prior ownerId', () => {
  const rtZsmPaused = makeRoute({
    id: 'rt_zsm_sun',
    code: 'RT-11',
    name: 'Sunday Zone Beat',
    visitDay: 'Sunday',
    status: 'Paused',
    assignedUserId: zsmNorth.uid,
    assignedUserName: zsmNorth.displayName,
  });
  const rtAsmTue = makeRoute({
    id: 'rt_asm_tue',
    code: 'RT-12',
    name: 'Tuesday Area Beat',
    visitDay: 'Tuesday',
    status: 'Active',
    assignedUserId: asmEast.uid,
    assignedUserName: asmEast.displayName,
  });
  const rtMr1SatPaused = makeRoute({
    id: 'rt_mr1_sat',
    code: 'RT-13',
    name: 'Saturday MR1 Beat',
    visitDay: 'Saturday',
    status: 'Paused',
    assignedUserId: mr1.uid,
    assignedUserName: mr1.displayName,
  });
  const rtMr3Wed = makeRoute({
    id: 'rt_mr3_wed',
    code: 'RT-14',
    name: 'Wednesday MR3 Beat',
    visitDay: 'Wednesday',
    status: 'Active',
    assignedUserId: mr3.uid,
    assignedUserName: mr3.displayName,
  });
  const rtUnassigned = makeRoute({
    id: 'rt_unassigned',
    code: 'RT-15',
    name: 'Other Zone Beat',
    visitDay: 'Friday',
    status: 'Active',
    assignedUserId: mrUnassigned.uid,
    assignedUserName: mrUnassigned.displayName,
  });
  const allRoutes = [rtUnassigned, rtMr3Wed, rtMr1SatPaused, rtAsmTue, rtZsmPaused];

  // No beat-day or paused-status restriction for Admin, ZSM, or ASM
  assert.deepEqual(
    new Set(getDealerAssignableRoutes(adminUser, allRoutes, orgUsers).map((r) => r.id)),
    new Set(['rt_zsm_sun', 'rt_asm_tue', 'rt_mr1_sat', 'rt_mr3_wed', 'rt_unassigned'])
  );
  assert.deepEqual(
    new Set(getDealerAssignableRoutes(zsmNorth, allRoutes, orgUsers).map((r) => r.id)),
    new Set(['rt_zsm_sun', 'rt_asm_tue', 'rt_mr1_sat', 'rt_mr3_wed'])
  );
  assert.deepEqual(
    new Set(getDealerAssignableRoutes(asmEast, allRoutes, orgUsers).map((r) => r.id)),
    new Set(['rt_asm_tue', 'rt_mr1_sat'])
  );

  // Dealers on subordinate routes can be edited by ZSM/ASM even if dealer.ownerId was originally Admin
  const adminOwnedOnMr1Route = { ownerId: adminUser.uid, routeId: rtMr1SatPaused.id };
  const mr3OwnedOnMr3Route = { ownerId: mr3.uid, routeId: rtMr3Wed.id };
  const outsideDealer = { ownerId: mrUnassigned.uid, routeId: rtUnassigned.id };

  assert.equal(canManageDealer(adminUser, outsideDealer, allRoutes, orgUsers), true);
  assert.equal(canManageDealer(asmEast, adminOwnedOnMr1Route, allRoutes, orgUsers), true);
  assert.equal(canManageDealer(zsmNorth, adminOwnedOnMr1Route, allRoutes, orgUsers), true);
  assert.equal(canManageDealer(zsmNorth, mr3OwnedOnMr3Route, allRoutes, orgUsers), true);
  assert.equal(canManageDealer(asmEast, mr3OwnedOnMr3Route, allRoutes, orgUsers), false);
  assert.equal(canManageDealer(zsmNorth, outsideDealer, allRoutes, orgUsers), false);

  // Owner resolution keeps route assignee for Admin, ZSM, and ASM (and fixes stale Admin ownerId on subordinate route)
  const asmAccessible = new Set([asmEast.uid, mr1.uid, mr2.uid]);
  assert.equal(
    resolveDealerOwnerForRoute({
      actorUid: asmEast.uid,
      route: rtMr1SatPaused,
      existingOwnerId: adminUser.uid,
      accessibleUidSet: asmAccessible,
      isAdmin: false,
    }),
    mr1.uid
  );
  assert.equal(
    resolveDealerOwnerForRoute({
      actorUid: asmEast.uid,
      route: null,
      existingOwnerId: adminUser.uid,
      accessibleUidSet: asmAccessible,
      isAdmin: false,
    }),
    asmEast.uid
  );
  assert.equal(
    resolveDealerOwnerForRoute({
      actorUid: adminUser.uid,
      route: rtMr3Wed,
      existingOwnerId: adminUser.uid,
      accessibleUidSet: new Set(orgUsers.map((u) => u.uid)),
      isAdmin: true,
    }),
    mr3.uid
  );

  // ZSM creating/editing a dealer on an indirect subordinate (MR under ASM) resolves to the MR
  const zsmAccessible = new Set([zsmNorth.uid, asmEast.uid, asmWest.uid, mr1.uid, mr2.uid, mr3.uid]);
  assert.equal(
    resolveDealerOwnerForRoute({
      actorUid: zsmNorth.uid,
      route: rtMr1SatPaused,
      existingOwnerId: adminUser.uid,
      accessibleUidSet: zsmAccessible,
      isAdmin: false,
    }),
    mr1.uid
  );

  // If a route has a stale/admin assignedUserId but a subordinate ownerId, fall back to subordinate ownerId
  assert.equal(
    resolveDealerOwnerForRoute({
      actorUid: zsmNorth.uid,
      route: { assignedUserId: 'stale_uid', ownerId: asmEast.uid },
      existingOwnerId: adminUser.uid,
      accessibleUidSet: zsmAccessible,
      isAdmin: false,
    }),
    asmEast.uid
  );
});



