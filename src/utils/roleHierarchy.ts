import { CanonicalRole, Route, UserProfile, UserRole, Visit } from '../types';

export const CANONICAL_ROLES: CanonicalRole[] = ['MR', 'ASM', 'ZSM', 'ADMIN'];

export const ALL_VALID_USER_ROLES: UserRole[] = [
  'MR',
  'ASM',
  'ZSM',
  'ADMIN',
  'rep',
  'manager',
];

export const MAX_SUPERVISOR_CHAIN = 5;

export interface RoleMeta {
  role: CanonicalRole;
  shortLabel: string;
  title: string;
  rank: number;
  reportsScope: string;
  visitSchedulingScope: string;
  adminAccess: string;
  territoryAccess: string;
  description: string;
}

export const ROLE_META: Record<CanonicalRole, RoleMeta> = {
  MR: {
    role: 'MR',
    shortLabel: 'MR',
    title: 'Medical Representative',
    rank: 1,
    reportsScope: 'Self only (Daily & Monthly)',
    visitSchedulingScope: 'Self only',
    adminAccess: 'No',
    territoryAccess: 'Assigned HQ & Routes',
    description:
      'Field representative handling dealer visits, orders, and follow-ups on assigned beats.',
  },
  ASM: {
    role: 'ASM',
    shortLabel: 'ASM',
    title: 'Area Sales Manager',
    rank: 2,
    reportsScope: 'Self + Reporting MRs',
    visitSchedulingScope: 'Self + Reporting MRs',
    adminAccess: 'No',
    territoryAccess: 'Own & Reporting MRs\' Routes',
    description:
      'Supervises area MRs, selects own or reporting MR routes, adds/edits subordinate orders, views subordinate live GPS locations in Field Map, monitors reports, and schedules visits for self or MRs.',
  },
  ZSM: {
    role: 'ZSM',
    shortLabel: 'ZSM',
    title: 'Zonal Sales Manager',
    rank: 3,
    reportsScope: 'Self + Reporting ASMs & MRs',
    visitSchedulingScope: 'Self + Reporting ASMs & MRs',
    adminAccess: 'No',
    territoryAccess: 'Zone Routes (Own, ASMs & MRs)',
    description:
      'Leads a zone across ASMs and MRs with selectable subordinate routes, subordinate order add/edit rights, live subordinate GPS tracking in Field Map, multi-level reporting, and visit scheduling.',
  },
  ADMIN: {
    role: 'ADMIN',
    shortLabel: 'ADMIN',
    title: 'Administrator',
    rank: 4,
    reportsScope: 'Entire Organization',
    visitSchedulingScope: 'Entire Organization',
    adminAccess: 'Full Admin Console',
    territoryAccess: 'All HQs, Routes & Users',
    description:
      'Full workspace control over roles, reporting hierarchy, live team GPS tracking in Field Map, products, HQs, routes, reports, and settings.',
  },
};

export function isValidUserRole(role: unknown): role is UserRole {
  return (
    typeof role === 'string' &&
    ALL_VALID_USER_ROLES.includes(role as UserRole)
  );
}

/**
 * Maps legacy Firestore roles ('rep', 'manager') and canonical roles
 * ('MR', 'ASM', 'ZSM', 'ADMIN') to the 4 canonical roles.
 */
export function normalizeUserRole(role?: UserRole | string | null): CanonicalRole {
  if (role === 'ADMIN' || role === 'manager') return 'ADMIN';
  if (role === 'ZSM') return 'ZSM';
  if (role === 'ASM') return 'ASM';
  return 'MR';
}

export function getRoleRank(role?: UserRole | string | null): number {
  return ROLE_META[normalizeUserRole(role)].rank;
}

export function formatRoleLabel(role?: UserRole | string | null): string {
  const canonical = normalizeUserRole(role);
  const meta = ROLE_META[canonical];
  return `${meta.shortLabel} — ${meta.title}`;
}

export function formatRoleBadge(role?: UserRole | string | null): string {
  return ROLE_META[normalizeUserRole(role)].shortLabel;
}

export function isAdminRole(
  user?: { role?: UserRole | string | null } | null
): boolean {
  return Boolean(user && normalizeUserRole(user.role) === 'ADMIN');
}

export function isFieldRole(
  user?: { role?: UserRole | string | null } | null
): boolean {
  if (!user) return false;
  return normalizeUserRole(user.role) !== 'ADMIN';
}

export function isSupervisorRole(
  user?: { role?: UserRole | string | null } | null
): boolean {
  if (!user) return false;
  const canonical = normalizeUserRole(user.role);
  return canonical === 'ASM' || canonical === 'ZSM' || canonical === 'ADMIN';
}

/**
 * Returns direct subordinates of a given manager UID.
 */
export function getDirectSubordinates(
  managerUid: string,
  users: UserProfile[]
): UserProfile[] {
  if (!managerUid) return [];
  return users
    .filter((u) => u.uid !== managerUid && u.managerId === managerUid)
    .sort((a, b) => {
      const rankDiff = getRoleRank(b.role) - getRoleRank(a.role);
      if (rankDiff !== 0) return rankDiff;
      return a.displayName.localeCompare(b.displayName);
    });
}

/**
 * Returns all direct and transitive subordinate UIDs for a manager (cycle-safe).
 * Example: ZSM -> [ASM1, ASM2, MR1, MR2, MR3].
 */
export function getSubordinateIds(
  managerUid: string,
  users: UserProfile[]
): string[] {
  if (!managerUid) return [];
  const childrenByManager = new Map<string, string[]>();
  for (const user of users) {
    if (!user.managerId || user.managerId === user.uid) continue;
    const list = childrenByManager.get(user.managerId) ?? [];
    list.push(user.uid);
    childrenByManager.set(user.managerId, list);
  }

  const visited = new Set<string>([managerUid]);
  const result: string[] = [];
  const queue: string[] = [managerUid];

  while (queue.length > 0) {
    const current = queue.shift() as string;
    const directChildren = childrenByManager.get(current) ?? [];
    for (const childUid of directChildren) {
      if (visited.has(childUid)) continue;
      visited.add(childUid);
      result.push(childUid);
      queue.push(childUid);
    }
  }

  // Also honor pre-computed supervisorIds in case an intermediate user isn't in `users`
  for (const user of users) {
    if (
      user.uid !== managerUid &&
      !visited.has(user.uid) &&
      Array.isArray(user.supervisorIds) &&
      user.supervisorIds.includes(managerUid)
    ) {
      visited.add(user.uid);
      result.push(user.uid);
    }
  }

  return result;
}

export function getSubordinateUsers(
  managerUid: string,
  users: UserProfile[]
): UserProfile[] {
  const subSet = new Set(getSubordinateIds(managerUid, users));
  return users
    .filter((u) => subSet.has(u.uid))
    .sort((a, b) => {
      const rankDiff = getRoleRank(b.role) - getRoleRank(a.role);
      if (rankDiff !== 0) return rankDiff;
      return a.displayName.localeCompare(b.displayName);
    });
}

/**
 * Returns all users whose reports/visits/dealers the current user is permitted to access.
 * - ADMIN: all users
 * - ZSM / ASM: self + all direct & transitive subordinates
 * - MR: self only
 */
export function getAccessibleUsers(
  currentUser: UserProfile | null | undefined,
  users: UserProfile[],
  isAdminOverride = false
): UserProfile[] {
  if (!currentUser) return [];
  const hasSelf = users.some((u) => u.uid === currentUser.uid);
  const pool = hasSelf ? users : [currentUser, ...users];

  if (isAdminOverride || isAdminRole(currentUser)) {
    return [...pool].sort((a, b) => {
      const rankDiff = getRoleRank(b.role) - getRoleRank(a.role);
      if (rankDiff !== 0) return rankDiff;
      return a.displayName.localeCompare(b.displayName);
    });
  }

  const subordinates = getSubordinateUsers(currentUser.uid, pool);
  return [currentUser, ...subordinates];
}

export function getAccessibleUserIds(
  currentUser: UserProfile | null | undefined,
  users: UserProfile[],
  isAdminOverride = false
): string[] {
  return getAccessibleUsers(currentUser, users, isAdminOverride).map((u) => u.uid);
}

/**
 * Computes the bounded ancestor supervisor UID chain [managerId, grandManagerId, ...]
 * for persistence on UserProfile / UserInvite so Firestore security rules and queries
 * can resolve multi-level subordinates without unbounded traversal.
 */
export function computeSupervisorIds(
  userUid: string | null,
  managerId: string | undefined,
  users: UserProfile[]
): string[] {
  const trimmedManagerId = (managerId ?? '').trim();
  if (!trimmedManagerId || trimmedManagerId === userUid) return [];

  const byUid = new Map(users.map((u) => [u.uid, u]));
  const chain: string[] = [];
  const visited = new Set<string>(userUid ? [userUid] : []);

  let cursor: string | undefined = trimmedManagerId;
  while (cursor && chain.length < MAX_SUPERVISOR_CHAIN) {
    if (visited.has(cursor)) break;
    visited.add(cursor);
    chain.push(cursor);
    const mgr = byUid.get(cursor);
    cursor = mgr?.managerId?.trim() || undefined;
  }

  return chain;
}

/**
 * Returns users eligible to be the reporting manager for a user of `targetRole`.
 * Enforces strict upward hierarchy (MR -> ASM/ZSM/ADMIN, ASM -> ZSM/ADMIN, ZSM -> ADMIN, ADMIN -> none)
 * and prevents circular reporting chains by excluding `excludeUid` and their subordinates.
 */
export function getEligibleManagers(
  users: UserProfile[],
  targetRole: UserRole,
  excludeUid?: string
): UserProfile[] {
  const targetCanonical = normalizeUserRole(targetRole);
  if (targetCanonical === 'ADMIN') return [];

  const targetRank = getRoleRank(targetCanonical);
  const disallowed = new Set<string>();
  if (excludeUid) {
    disallowed.add(excludeUid);
    for (const subId of getSubordinateIds(excludeUid, users)) {
      disallowed.add(subId);
    }
  }

  return users
    .filter((candidate) => {
      if (disallowed.has(candidate.uid)) return false;
      if (candidate.status === 'blocked') return false;
      return getRoleRank(candidate.role) > targetRank;
    })
    .sort((a, b) => {
      // Closest management tier first (e.g., for MR: ASM first, then ZSM, then ADMIN)
      const rankDiff = getRoleRank(a.role) - getRoleRank(b.role);
      if (rankDiff !== 0) return rankDiff;
      return a.displayName.localeCompare(b.displayName);
    });
}

export function canViewUserReport(
  viewer: UserProfile | null | undefined,
  targetUid: string,
  users: UserProfile[],
  isAdminOverride = false
): boolean {
  if (!viewer || !targetUid) return false;
  if (isAdminOverride || isAdminRole(viewer)) return true;
  if (viewer.uid === targetUid) return true;
  return getSubordinateIds(viewer.uid, users).includes(targetUid);
}

export function canScheduleVisitFor(
  actor: UserProfile | null | undefined,
  targetUid: string,
  users: UserProfile[],
  isAdminOverride = false
): boolean {
  return canViewUserReport(actor, targetUid, users, isAdminOverride);
}

/**
 * Checks whether `actor` can add or edit orders for `targetUid`:
 * - ADMIN: any user
 * - ZSM / ASM: self OR any direct/transitive subordinate
 * - MR: self only
 */
export function canManageSubordinateOrder(
  actor: UserProfile | null | undefined,
  targetUid: string,
  users: UserProfile[],
  isAdminOverride = false
): boolean {
  if (!actor || !targetUid) return false;
  if (isAdminOverride || isAdminRole(actor)) return true;
  if (actor.uid === targetUid) return true;
  if (!isSupervisorRole(actor)) return false;
  return getSubordinateIds(actor.uid, users).includes(targetUid);
}

/**
 * Checks whether `actor` can add or edit the product order on a specific `visit`:
 * - ADMIN: any visit (including Completed/Cancelled)
 * - ZSM / ASM: active visits (Scheduled/In Progress) for self or subordinates,
 *              PLUS Completed visits belonging to verified subordinates
 * - MR: own active visits (Scheduled/In Progress) only
 */
export function canEditVisitOrder(
  actor: UserProfile | null | undefined,
  visit: Pick<Visit, 'ownerId' | 'status'> | null | undefined,
  users: UserProfile[],
  isAdminOverride = false
): boolean {
  if (!actor || !visit) return false;
  if (isAdminOverride || isAdminRole(actor)) return true;
  if (visit.status === 'Cancelled') return false;

  const isOwn = visit.ownerId === actor.uid;
  const isSubordinate =
    !isOwn &&
    isSupervisorRole(actor) &&
    getSubordinateIds(actor.uid, users).includes(visit.ownerId);

  if (!isOwn && !isSubordinate) return false;
  if (visit.status === 'Scheduled' || visit.status === 'In Progress') {
    return true;
  }
  // Supervisors (ZSM & ASM) can also add/edit orders on subordinates' Completed visits
  return visit.status === 'Completed' && isSubordinate;
}

/**
 * Checks whether `actor` is allowed to select `route` (for daily route visits
 * or dealer route assignment):
 * - ADMIN: any route
 * - ZSM / ASM: routes mapped to self OR any direct/transitive subordinate
 * - MR: only routes mapped to self
 */
export function canSelectRoute(
  actor: UserProfile | null | undefined,
  route: Route | null | undefined,
  users: UserProfile[],
  isAdminOverride = false
): boolean {
  if (!actor || !route) return false;
  if (isAdminOverride || isAdminRole(actor)) return true;
  if (route.assignedUserId === actor.uid || route.ownerId === actor.uid) {
    return true;
  }
  if (!isSupervisorRole(actor)) return false;
  const subIds = new Set(getSubordinateIds(actor.uid, users));
  return (
    (Boolean(route.assignedUserId) && subIds.has(route.assignedUserId)) ||
    (Boolean(route.ownerId) && subIds.has(route.ownerId))
  );
}

/**
 * Returns all routes selectable by `actor`, ordered with own routes first,
 * followed by subordinate routes grouped by assignee name and route code.
 */
export function getSelectableRoutesForUser(
  actor: UserProfile | null | undefined,
  routes: Route[],
  users: UserProfile[],
  isAdminOverride = false
): Route[] {
  if (!actor) return [];
  const admin = isAdminOverride || isAdminRole(actor);
  const supervisor = isSupervisorRole(actor);
  const subIds = !admin && supervisor ? new Set(getSubordinateIds(actor.uid, users)) : null;

  const isOwn = (route: Route) =>
    route.assignedUserId === actor.uid || route.ownerId === actor.uid;

  const filtered = admin
    ? [...routes]
    : routes.filter((route) => {
        if (isOwn(route)) return true;
        if (!subIds) return false;
        return (
          (Boolean(route.assignedUserId) && subIds.has(route.assignedUserId)) ||
          (Boolean(route.ownerId) && subIds.has(route.ownerId))
        );
      });

  return filtered.sort((a, b) => {
    const aOwn = isOwn(a) ? 0 : 1;
    const bOwn = isOwn(b) ? 0 : 1;
    if (aOwn !== bOwn) return aOwn - bOwn;
    const assigneeDiff = (a.assignedUserName || '').localeCompare(
      b.assignedUserName || ''
    );
    if (assigneeDiff !== 0) return assigneeDiff;
    return (a.code || a.name).localeCompare(b.code || b.name);
  });
}

export interface HierarchyTreeNode {
  user: UserProfile;
  canonicalRole: CanonicalRole;
  directReportCount: number;
  totalSubordinateCount: number;
  children: HierarchyTreeNode[];
}

export function buildOrgHierarchyTree(users: UserProfile[]): {
  roots: HierarchyTreeNode[];
  unassignedFieldUsers: UserProfile[];
} {
  const byUid = new Map(users.map((u) => [u.uid, u]));
  const childrenMap = new Map<string, UserProfile[]>();

  for (const user of users) {
    const mgrId = user.managerId?.trim() || '';
    if (mgrId && mgrId !== user.uid && byUid.has(mgrId)) {
      const list = childrenMap.get(mgrId) ?? [];
      list.push(user);
      childrenMap.set(mgrId, list);
    }
  }

  const sortUsers = (list: UserProfile[]) =>
    [...list].sort((a, b) => {
      const rankDiff = getRoleRank(b.role) - getRoleRank(a.role);
      if (rankDiff !== 0) return rankDiff;
      return a.displayName.localeCompare(b.displayName);
    });

  const buildNode = (
    user: UserProfile,
    ancestors: Set<string>
  ): HierarchyTreeNode => {
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(user.uid);
    const direct = sortUsers(childrenMap.get(user.uid) ?? []).filter(
      (child) => !nextAncestors.has(child.uid)
    );
    const children = direct.map((child) => buildNode(child, nextAncestors));
    const totalSubordinateCount = children.reduce(
      (sum, child) => sum + 1 + child.totalSubordinateCount,
      0
    );
    return {
      user,
      canonicalRole: normalizeUserRole(user.role),
      directReportCount: children.length,
      totalSubordinateCount,
      children,
    };
  };

  const rootCandidates = sortUsers(
    users.filter((u) => {
      const mgrId = u.managerId?.trim() || '';
      return !mgrId || mgrId === u.uid || !byUid.has(mgrId);
    })
  );

  // Separate top-level leaders/managers with reports (or ADMIN/ZSM) vs unassigned MRs/ASMs with no reports
  const roots: HierarchyTreeNode[] = [];
  const unassignedFieldUsers: UserProfile[] = [];

  for (const candidate of rootCandidates) {
    const node = buildNode(candidate, new Set());
    const canonical = node.canonicalRole;
    if (
      canonical === 'ADMIN' ||
      canonical === 'ZSM' ||
      node.children.length > 0
    ) {
      roots.push(node);
    } else {
      unassignedFieldUsers.push(candidate);
    }
  }

  return { roots, unassignedFieldUsers };
}

/**
 * Computes updated supervisorIds for all users in the workspace after a user's
 * managerId or role changes. Returns only users whose supervisorIds actually changed.
 */
export function computeCascadeSupervisorUpdates(
  usersAfterChange: UserProfile[]
): Array<{ uid: string; supervisorIds: string[] }> {
  const updates: Array<{ uid: string; supervisorIds: string[] }> = [];
  for (const user of usersAfterChange) {
    const expected = computeSupervisorIds(
      user.uid,
      user.managerId,
      usersAfterChange
    );
    const current = Array.isArray(user.supervisorIds) ? user.supervisorIds : [];
    const same =
      current.length === expected.length &&
      current.every((val, idx) => val === expected[idx]);
    if (!same) {
      updates.push({ uid: user.uid, supervisorIds: expected });
    }
  }
  return updates;
}
