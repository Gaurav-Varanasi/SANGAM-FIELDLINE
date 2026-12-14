import {
  CanonicalRole,
  Dealer,
  FollowUp,
  Route,
  UserProfile,
  Visit,
  VisitStatus,
} from '../types';
import {
  DealerWithStats,
  LocationFreshness,
  computeDailyGoalProgress,
  enrichDealers,
  formatRelativeLocationTime,
  getLocationFreshness,
  hasValidGpsCoords,
  isFollowUpOverdue,
  isTelephonicOrder,
} from './visitLogic';
import {
  formatRoleBadge,
  getAccessibleUsers,
  isFieldRole,
  normalizeUserRole,
} from './roleHierarchy';

export type DashboardScopeMode = 'all' | 'self' | 'subordinates';

export type DashboardVisitStatusFilter =
  | 'All'
  | 'Completed'
  | 'In Progress'
  | 'Scheduled';

export type DashboardChannelFilter = 'All' | 'Field' | 'Telephonic';

export type DashboardTeamSortBy =
  | 'orderValue'
  | 'completedVisits'
  | 'totalVisits'
  | 'name';

export interface DashboardSelectableDate {
  dateIso: string;
  weekdayShort: string;
  dayMonthShort: string;
  fullLabel: string;
  shortTabLabel: string;
  isToday: boolean;
  isYesterday: boolean;
  isTomorrow: boolean;
  isFuture: boolean;
}

export interface DashboardDayOverviewPoint extends DashboardSelectableDate {
  visitCount: number;
  completedCount: number;
  scheduledCount: number;
  orderCount: number;
  orderValue: number;
}

export interface DashboardTeamMemberRow {
  user: UserProfile;
  isSelf: boolean;
  canonicalRole: CanonicalRole;
  roleBadge: string;
  activeTodayRouteName: string | null;
  hasLiveGps: boolean;
  gpsFreshness: LocationFreshness;
  gpsRelativeTime: string;
  todayTotalVisits: number;
  todayCompletedVisits: number;
  todayInProgressVisits: number;
  todayScheduledVisits: number;
  todayFieldVisits: number;
  todayTelephonicVisits: number;
  todayOrderCount: number;
  todayOrderValue: number;
  todayDiscountTotal: number;
  goalTarget: number;
  goalPercent: number;
  isGoalMet: boolean;
  openFollowUps: number;
  overdueFollowUps: number;
  isActiveToday: boolean;
  lastActivityTime: string;
}

export interface DashboardRouteBreakdownRow {
  routeId: string;
  routeName: string;
  routeCode: string;
  visitCount: number;
  completedCount: number;
  orderValue: number;
}

export interface DashboardTodaySummary {
  todayTotalVisits: number;
  todayCompletedVisits: number;
  todayInProgressVisits: number;
  todayScheduledVisits: number;
  todayFieldVisits: number;
  todayTelephonicVisits: number;
  todayOrderCount: number;
  todayOrderValue: number;
  todayFieldOrderValue: number;
  todayTelephonicOrderValue: number;
  todayFieldOrderCount: number;
  todayTelephonicOrderCount: number;
  todayDiscountTotal: number;
  monthOrderValue: number;
  monthCompletedVisits: number;
  openFollowUps: number;
  overdueFollowUps: number;
  dealersNeedingAttention: number;
  activeTeamCount: number;
  totalTeamCount: number;
  locatedTeamCount: number;
  onRouteTeamCount: number;
  goalCompleted: number;
  goalTarget: number;
  goalPercent: number;
  goalRemaining: number;
  isGoalMet: boolean;
}

export interface BuildTodayDashboardInput {
  todayIso: string;
  selectedDateIso?: string;
  currentUser: UserProfile;
  isAdmin: boolean;
  accessibleUsers: UserProfile[];
  visits: Visit[];
  dealers: Dealer[];
  routes: Route[];
  followUps: FollowUp[];
  dailyVisitGoal: number;
  scopeMode: DashboardScopeMode;
  focusedMemberUid?: string | null;
  nowMs?: number;
}

export interface TodayDashboardData {
  selectedDateIso: string;
  selectedDateLabel: string;
  selectedDateShortLabel: string;
  isTodaySelected: boolean;
  isFutureDateSelected: boolean;
  selectableDatesOverview: DashboardDayOverviewPoint[];
  last7DaysOverview: DashboardDayOverviewPoint[];
  accessibleUsers: UserProfile[];
  subordinateCount: number;
  canViewSubordinates: boolean;
  effectiveScopeMode: DashboardScopeMode;
  focusedMember: UserProfile | null;
  targetUids: string[];
  summary: DashboardTodaySummary;
  teamRows: DashboardTeamMemberRow[];
  todayVisits: Visit[];
  openFollowUps: FollowUp[];
  attentionDealers: DealerWithStats[];
  routeBreakdown: DashboardRouteBreakdownRow[];
}

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Timezone-safe date shift on YYYY-MM-DD strings.
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  if (Number.isNaN(dt.getTime())) return isoDate;
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Timezone-safe formatter for YYYY-MM-DD -> "Sun, 13 Dec 2026".
 */
export function formatDashboardFullDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return isoDate;
  return `${WEEKDAYS_SHORT[dt.getUTCDay()]}, ${dt.getUTCDate()} ${MONTHS_SHORT[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

function formatDayMonth(isoDate: string): { weekdayShort: string; dayMonthShort: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekdayShort: WEEKDAYS_SHORT[dt.getUTCDay()] ?? '',
    dayMonthShort: `${dt.getUTCDate()} ${MONTHS_SHORT[dt.getUTCMonth()] ?? ''}`,
  };
}

export const DASHBOARD_PAST_DAYS = 6;
export const DASHBOARD_FUTURE_DAYS = 7;

function buildSelectableDate(todayIso: string, offset: number): DashboardSelectableDate {
  const dateIso = shiftIsoDate(todayIso, offset);
  const { weekdayShort, dayMonthShort } = formatDayMonth(dateIso);
  const isToday = offset === 0;
  const isYesterday = offset === -1;
  const isTomorrow = offset === 1;
  const isFuture = offset > 0;
  return {
    dateIso,
    weekdayShort,
    dayMonthShort,
    fullLabel: formatDashboardFullDate(dateIso),
    shortTabLabel: isToday
      ? 'Today'
      : isYesterday
        ? 'Yesterday'
        : isTomorrow
          ? 'Tomorrow'
          : weekdayShort,
    isToday,
    isYesterday,
    isTomorrow,
    isFuture,
  };
}

/**
 * Returns the 14 selectable calendar dates from (today - 6 days) through
 * (today + 7 days), ordered chronologically so users can review both the last
 * 7 days of activity and the next 7 days of assigned visit plans.
 */
export function getSelectableDashboardDates(todayIso: string): DashboardSelectableDate[] {
  const dates: DashboardSelectableDate[] = [];
  for (let offset = -DASHBOARD_PAST_DAYS; offset <= DASHBOARD_FUTURE_DAYS; offset += 1) {
    dates.push(buildSelectableDate(todayIso, offset));
  }
  return dates;
}

/**
 * Returns the 7 selectable calendar dates from (today - 6 days) through today,
 * ordered chronologically left-to-right ending with Today.
 */
export function getSelectableLast7Days(todayIso: string): DashboardSelectableDate[] {
  const dates: DashboardSelectableDate[] = [];
  for (let offset = -DASHBOARD_PAST_DAYS; offset <= 0; offset += 1) {
    dates.push(buildSelectableDate(todayIso, offset));
  }
  return dates;
}

/**
 * Ensures any selected date stays strictly inside the dashboard window
 * [today - 6 days, today + 7 days], defaulting to todayIso if omitted or out of range.
 */
export function clampDashboardSelectedDate(
  selectedDateIso: string | undefined,
  todayIso: string
): string {
  const trimmed = (selectedDateIso ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return todayIso;
  const minIso = shiftIsoDate(todayIso, -DASHBOARD_PAST_DAYS);
  const maxIso = shiftIsoDate(todayIso, DASHBOARD_FUTURE_DAYS);
  if (trimmed < minIso || trimmed > maxIso) return todayIso;
  return trimmed;
}

/**
 * Resolves the target user IDs for the dashboard strictly within the viewer's
 * hierarchy boundary (MR: self only; ASM/ZSM: self + subordinates; Admin: all).
 */
export function resolveDashboardTargetUids(params: {
  currentUser: UserProfile;
  isAdmin: boolean;
  accessibleUsers: UserProfile[];
  scopeMode: DashboardScopeMode;
  focusedMemberUid?: string | null;
}): {
  authorizedUsers: UserProfile[];
  targetUids: string[];
  focusedMember: UserProfile | null;
  effectiveScopeMode: DashboardScopeMode;
} {
  const { currentUser, isAdmin, accessibleUsers, scopeMode, focusedMemberUid } = params;
  const authorizedUsers = getAccessibleUsers(currentUser, accessibleUsers, isAdmin);
  const byUid = new Map(authorizedUsers.map((u) => [u.uid, u]));
  const subordinateUids = authorizedUsers
    .filter((u) => u.uid !== currentUser.uid)
    .map((u) => u.uid);

  const normalizedFocus = (focusedMemberUid ?? '').trim();
  if (normalizedFocus && byUid.has(normalizedFocus)) {
    return {
      authorizedUsers,
      targetUids: [normalizedFocus],
      focusedMember: byUid.get(normalizedFocus) ?? null,
      effectiveScopeMode: scopeMode,
    };
  }

  if (subordinateUids.length === 0) {
    return {
      authorizedUsers,
      targetUids: [currentUser.uid],
      focusedMember: null,
      effectiveScopeMode: 'self',
    };
  }

  if (scopeMode === 'self') {
    return {
      authorizedUsers,
      targetUids: [currentUser.uid],
      focusedMember: null,
      effectiveScopeMode: 'self',
    };
  }

  if (scopeMode === 'subordinates') {
    return {
      authorizedUsers,
      targetUids: subordinateUids,
      focusedMember: null,
      effectiveScopeMode: 'subordinates',
    };
  }

  return {
    authorizedUsers,
    targetUids: authorizedUsers.map((u) => u.uid),
    focusedMember: null,
    effectiveScopeMode: 'all',
  };
}

function getLatestVisitTime(visits: Visit[]): string {
  let latest = '';
  for (const visit of visits) {
    const candidate = visit.checkOutTime || visit.checkInTime || visit.scheduledTime || '';
    if (candidate > latest) {
      latest = candidate;
    }
  }
  return latest;
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function buildTodayDashboardData(
  input: BuildTodayDashboardInput
): TodayDashboardData {
  const {
    todayIso,
    selectedDateIso: rawSelectedDateIso,
    currentUser,
    isAdmin,
    accessibleUsers,
    visits,
    dealers,
    routes,
    followUps,
    dailyVisitGoal,
    scopeMode,
    focusedMemberUid,
    nowMs = Date.now(),
  } = input;

  const selectedDateIso = clampDashboardSelectedDate(rawSelectedDateIso, todayIso);
  const isTodaySelected = selectedDateIso === todayIso;
  const isFutureDateSelected = selectedDateIso > todayIso;
  const selectableDates = getSelectableDashboardDates(todayIso);
  const selectedDateMeta =
    selectableDates.find((d) => d.dateIso === selectedDateIso) ??
    selectableDates.find((d) => d.isToday) ??
    selectableDates[0];

  const {
    authorizedUsers,
    targetUids,
    focusedMember,
    effectiveScopeMode,
  } = resolveDashboardTargetUids({
    currentUser,
    isAdmin,
    accessibleUsers,
    scopeMode,
    focusedMemberUid,
  });

  const authorizedUidSet = new Set(authorizedUsers.map((u) => u.uid));
  const targetUidSet = new Set(targetUids);
  const routesById = new Map(routes.map((r) => [r.id, r]));
  const dealersById = new Map(dealers.map((d) => [d.id, d]));

  // Keep only records within authorized hierarchy boundary
  const authorizedVisits = visits.filter((v) => authorizedUidSet.has(v.ownerId));
  const authorizedFollowUps = followUps.filter((f) => authorizedUidSet.has(f.ownerId));

  // Build per-member breakdown for the selected date across all authorized users
  const visitsSelectedDayByOwner = new Map<string, Visit[]>();
  for (const visit of authorizedVisits) {
    if (visit.date !== selectedDateIso || visit.status === 'Cancelled') continue;
    const list = visitsSelectedDayByOwner.get(visit.ownerId) ?? [];
    list.push(visit);
    visitsSelectedDayByOwner.set(visit.ownerId, list);
  }

  const openFollowUpsByOwner = new Map<string, FollowUp[]>();
  for (const fu of authorizedFollowUps) {
    if (fu.completed) continue;
    const list = openFollowUpsByOwner.get(fu.ownerId) ?? [];
    list.push(fu);
    openFollowUpsByOwner.set(fu.ownerId, list);
  }

  const teamRows: DashboardTeamMemberRow[] = authorizedUsers.map((user) => {
    const memberDayVisits = visitsSelectedDayByOwner.get(user.uid) ?? [];
    const memberOpenFollowUps = openFollowUpsByOwner.get(user.uid) ?? [];
    const overdueCount = memberOpenFollowUps.filter((f) =>
      isFollowUpOverdue(f, todayIso)
    ).length;

    let completed = 0;
    let inProgress = 0;
    let scheduled = 0;
    let fieldVisits = 0;
    let telephonicVisits = 0;
    let orderCount = 0;
    let orderValue = 0;
    let discountTotal = 0;

    for (const v of memberDayVisits) {
      if (v.status === 'Completed') completed += 1;
      else if (v.status === 'In Progress') inProgress += 1;
      else if (v.status === 'Scheduled') scheduled += 1;

      if (isTelephonicOrder(v)) {
        telephonicVisits += 1;
      } else {
        fieldVisits += 1;
      }

      const val = Number(v.orderValue) || 0;
      if (val > 0) {
        orderCount += 1;
        orderValue += val;
      }
      discountTotal += Number(v.discountAmount) || 0;
    }

    const goalProgress = computeDailyGoalProgress(completed, dailyVisitGoal);
    const hasLiveGps = hasValidGpsCoords(user.lastKnownLat, user.lastKnownLng);
    const gpsFreshness = getLocationFreshness(
      user.lastKnownUpdatedAt,
      hasLiveGps,
      nowMs
    );
    const gpsRelativeTime = hasLiveGps
      ? formatRelativeLocationTime(user.lastKnownUpdatedAt, nowMs)
      : 'No GPS shared';

    let activeTodayRouteName: string | null = null;
    if (user.dailyRouteDate === selectedDateIso) {
      if (user.dailyRouteName && user.dailyRouteName.trim()) {
        activeTodayRouteName = user.dailyRouteName.trim();
      } else if (user.dailyRouteId && routesById.has(user.dailyRouteId)) {
        const r = routesById.get(user.dailyRouteId);
        activeTodayRouteName = r ? `${r.code} · ${r.name}` : null;
      }
    } else if (!isTodaySelected && memberDayVisits.length > 0) {
      // For historical dates within the last 7 days, infer route worked from logged visits
      const firstRouteVisit = memberDayVisits.find((v) => v.routeId);
      if (firstRouteVisit && routesById.has(firstRouteVisit.routeId)) {
        const r = routesById.get(firstRouteVisit.routeId);
        activeTodayRouteName = r ? `${r.code} · ${r.name}` : null;
      } else {
        const dealer = dealersById.get(memberDayVisits[0].dealerId);
        if (dealer?.routeName) {
          activeTodayRouteName = dealer.routeName;
        }
      }
    }

    const isActiveToday = isTodaySelected
      ? memberDayVisits.length > 0 ||
        Boolean(activeTodayRouteName) ||
        gpsFreshness === 'live'
      : memberDayVisits.length > 0 || Boolean(activeTodayRouteName);

    return {
      user,
      isSelf: user.uid === currentUser.uid,
      canonicalRole: normalizeUserRole(user.role),
      roleBadge: formatRoleBadge(user.role),
      activeTodayRouteName,
      hasLiveGps,
      gpsFreshness,
      gpsRelativeTime,
      todayTotalVisits: memberDayVisits.length,
      todayCompletedVisits: completed,
      todayInProgressVisits: inProgress,
      todayScheduledVisits: scheduled,
      todayFieldVisits: fieldVisits,
      todayTelephonicVisits: telephonicVisits,
      todayOrderCount: orderCount,
      todayOrderValue: roundCurrency(orderValue),
      todayDiscountTotal: roundCurrency(discountTotal),
      goalTarget: goalProgress.goal,
      goalPercent: goalProgress.percent,
      isGoalMet: goalProgress.isGoalMet,
      openFollowUps: memberOpenFollowUps.length,
      overdueFollowUps: overdueCount,
      isActiveToday,
      lastActivityTime: getLatestVisitTime(memberDayVisits),
    };
  });

  // Scoped datasets for the currently selected scope / focused member
  const scopedVisits = authorizedVisits.filter((v) => targetUidSet.has(v.ownerId));
  const selectedDayVisits = scopedVisits
    .filter((v) => v.date === selectedDateIso && v.status !== 'Cancelled')
    .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

  // Build quick per-day summary across all selectable dates (past 6 days, today, next 7 days)
  const minWindowIso = selectableDates[0].dateIso;
  const maxWindowIso = selectableDates[selectableDates.length - 1].dateIso;
  const overviewMap = new Map<string, DashboardDayOverviewPoint>();
  for (const dayMeta of selectableDates) {
    overviewMap.set(dayMeta.dateIso, {
      ...dayMeta,
      visitCount: 0,
      completedCount: 0,
      scheduledCount: 0,
      orderCount: 0,
      orderValue: 0,
    });
  }
  for (const visit of scopedVisits) {
    if (
      visit.status === 'Cancelled' ||
      visit.date < minWindowIso ||
      visit.date > maxWindowIso
    ) {
      continue;
    }
    const bucket = overviewMap.get(visit.date);
    if (!bucket) continue;
    bucket.visitCount += 1;
    if (visit.status === 'Completed') bucket.completedCount += 1;
    if (visit.status === 'Scheduled') bucket.scheduledCount += 1;
    const val = Number(visit.orderValue) || 0;
    if (val > 0) {
      bucket.orderCount += 1;
      bucket.orderValue = roundCurrency(bucket.orderValue + val);
    }
  }
  const selectableDatesOverview = selectableDates
    .map((d) => overviewMap.get(d.dateIso))
    .filter((pt): pt is DashboardDayOverviewPoint => Boolean(pt));
  const last7DaysOverview = selectableDatesOverview.filter((pt) => !pt.isFuture);

  const scopedDealers = dealers.filter((d) => targetUidSet.has(d.ownerId));
  const scopedFollowUps = authorizedFollowUps.filter((f) => targetUidSet.has(f.ownerId));
  const openFollowUps = scopedFollowUps
    .filter((f) => !f.completed)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const overdueFollowUps = openFollowUps.filter((f) =>
    isFollowUpOverdue(f, todayIso)
  ).length;

  const enrichedDealers = enrichDealers(
    scopedDealers,
    scopedVisits,
    scopedFollowUps,
    todayIso
  );
  const attentionDealers = enrichedDealers
    .filter((d) => d.needsAttention)
    .sort((a, b) => (b.daysSinceLastVisit ?? 9999) - (a.daysSinceLastVisit ?? 9999));

  let todayCompletedVisits = 0;
  let todayInProgressVisits = 0;
  let todayScheduledVisits = 0;
  let todayFieldVisits = 0;
  let todayTelephonicVisits = 0;
  let todayOrderCount = 0;
  let todayOrderValue = 0;
  let todayFieldOrderValue = 0;
  let todayTelephonicOrderValue = 0;
  let todayFieldOrderCount = 0;
  let todayTelephonicOrderCount = 0;
  let todayDiscountTotal = 0;

  const routeMap = new Map<string, DashboardRouteBreakdownRow>();

  for (const visit of selectedDayVisits) {
    if (visit.status === 'Completed') todayCompletedVisits += 1;
    else if (visit.status === 'In Progress') todayInProgressVisits += 1;
    else if (visit.status === 'Scheduled') todayScheduledVisits += 1;

    const telephonic = isTelephonicOrder(visit);
    if (telephonic) todayTelephonicVisits += 1;
    else todayFieldVisits += 1;

    const val = Number(visit.orderValue) || 0;
    if (val > 0) {
      todayOrderCount += 1;
      todayOrderValue += val;
      if (telephonic) {
        todayTelephonicOrderCount += 1;
        todayTelephonicOrderValue += val;
      } else {
        todayFieldOrderCount += 1;
        todayFieldOrderValue += val;
      }
    }
    todayDiscountTotal += Number(visit.discountAmount) || 0;

    const dealer = dealersById.get(visit.dealerId);
    const rId = visit.routeId || dealer?.routeId || 'unassigned';
    const routeDoc = routesById.get(rId);
    const routeName =
      routeDoc?.name ||
      dealer?.routeName ||
      (telephonic ? 'Off-Route / Telephonic' : 'Unassigned Route');
    const routeCode = routeDoc?.code || '';

    const existing = routeMap.get(rId) ?? {
      routeId: rId,
      routeName,
      routeCode,
      visitCount: 0,
      completedCount: 0,
      orderValue: 0,
    };
    existing.visitCount += 1;
    if (visit.status === 'Completed') existing.completedCount += 1;
    existing.orderValue = roundCurrency(existing.orderValue + val);
    routeMap.set(rId, existing);
  }

  const routeBreakdown = Array.from(routeMap.values()).sort((a, b) => {
    if (b.orderValue !== a.orderValue) return b.orderValue - a.orderValue;
    if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;
    return a.routeName.localeCompare(b.routeName);
  });

  const monthPrefix = selectedDateIso.slice(0, 7);
  const monthCompleted = scopedVisits.filter(
    (v) => v.status === 'Completed' && v.date.startsWith(monthPrefix)
  );
  const monthOrderValue = roundCurrency(
    monthCompleted.reduce((sum, v) => sum + (Number(v.orderValue) || 0), 0)
  );

  // Team activity stats within current target scope
  const targetTeamRows = teamRows.filter((row) => targetUidSet.has(row.user.uid));
  const activeTeamCount = targetTeamRows.filter((row) => row.isActiveToday).length;
  const locatedTeamCount = targetTeamRows.filter(
    (row) => row.hasLiveGps && (row.gpsFreshness === 'live' || row.gpsFreshness === 'recent')
  ).length;
  const onRouteTeamCount = targetTeamRows.filter((row) =>
    Boolean(row.activeTodayRouteName)
  ).length;

  // Single-day goal target scaled by target field members
  const fieldTargetCount = targetTeamRows.filter((row) => isFieldRole(row.user)).length;
  const goalMultiplier = Math.max(
    1,
    fieldTargetCount > 0 ? fieldTargetCount : targetTeamRows.length
  );
  const singleGoal = computeDailyGoalProgress(0, dailyVisitGoal).goal;
  const scaledGoalTarget = singleGoal * goalMultiplier;
  const goalPercent =
    scaledGoalTarget > 0
      ? Math.min(100, Math.round((todayCompletedVisits / scaledGoalTarget) * 100))
      : 0;
  const goalRemaining = Math.max(0, scaledGoalTarget - todayCompletedVisits);

  const subordinateCount = authorizedUsers.filter(
    (u) => u.uid !== currentUser.uid
  ).length;

  return {
    selectedDateIso,
    selectedDateLabel: selectedDateMeta.fullLabel,
    selectedDateShortLabel: selectedDateMeta.isToday
      ? 'Today'
      : selectedDateMeta.isYesterday
        ? 'Yesterday'
        : selectedDateMeta.isTomorrow
          ? 'Tomorrow'
          : selectedDateMeta.dayMonthShort,
    isTodaySelected,
    isFutureDateSelected,
    selectableDatesOverview,
    last7DaysOverview,
    accessibleUsers: authorizedUsers,
    subordinateCount,
    canViewSubordinates: subordinateCount > 0,
    effectiveScopeMode,
    focusedMember,
    targetUids,
    summary: {
      todayTotalVisits: selectedDayVisits.length,
      todayCompletedVisits,
      todayInProgressVisits,
      todayScheduledVisits,
      todayFieldVisits,
      todayTelephonicVisits,
      todayOrderCount,
      todayOrderValue: roundCurrency(todayOrderValue),
      todayFieldOrderValue: roundCurrency(todayFieldOrderValue),
      todayTelephonicOrderValue: roundCurrency(todayTelephonicOrderValue),
      todayFieldOrderCount,
      todayTelephonicOrderCount,
      todayDiscountTotal: roundCurrency(todayDiscountTotal),
      monthOrderValue,
      monthCompletedVisits: monthCompleted.length,
      openFollowUps: openFollowUps.length,
      overdueFollowUps,
      dealersNeedingAttention: attentionDealers.length,
      activeTeamCount,
      totalTeamCount: targetTeamRows.length,
      locatedTeamCount,
      onRouteTeamCount,
      goalCompleted: todayCompletedVisits,
      goalTarget: scaledGoalTarget,
      goalPercent,
      goalRemaining,
      isGoalMet: todayCompletedVisits >= scaledGoalTarget,
    },
    teamRows,
    todayVisits: selectedDayVisits,
    openFollowUps,
    attentionDealers,
    routeBreakdown,
  };
}

export function filterTodayDashboardVisits(
  visits: Visit[],
  options: {
    statusFilter: DashboardVisitStatusFilter;
    channelFilter: DashboardChannelFilter;
    routeIdFilter?: string;
    searchQuery?: string;
    dealersById: Map<string, Dealer>;
    usersById: Map<string, UserProfile>;
  }
): Visit[] {
  const {
    statusFilter,
    channelFilter,
    routeIdFilter = 'All',
    searchQuery = '',
    dealersById,
    usersById,
  } = options;
  const query = searchQuery.trim().toLowerCase();

  return visits.filter((visit) => {
    if (statusFilter !== 'All' && visit.status !== (statusFilter as VisitStatus)) {
      return false;
    }
    if (channelFilter === 'Telephonic' && !isTelephonicOrder(visit)) {
      return false;
    }
    if (channelFilter === 'Field' && isTelephonicOrder(visit)) {
      return false;
    }
    const dealer = dealersById.get(visit.dealerId);
    const effectiveRouteId = visit.routeId || dealer?.routeId || 'unassigned';
    if (routeIdFilter !== 'All' && effectiveRouteId !== routeIdFilter) {
      return false;
    }
    if (query) {
      const owner = usersById.get(visit.ownerId);
      const haystack = [
        dealer?.name ?? '',
        dealer?.code ?? '',
        dealer?.city ?? '',
        dealer?.routeName ?? '',
        owner?.displayName ?? '',
        owner?.hqName ?? '',
        visit.purpose,
        visit.notes,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function filterAndSortTeamMemberRows(
  rows: DashboardTeamMemberRow[],
  options: {
    scopeMode: DashboardScopeMode;
    searchQuery?: string;
    roleFilter?: CanonicalRole | 'All';
    sortBy: DashboardTeamSortBy;
  }
): DashboardTeamMemberRow[] {
  const { scopeMode, searchQuery = '', roleFilter = 'All', sortBy } = options;
  const query = searchQuery.trim().toLowerCase();

  return rows
    .filter((row) => {
      if (scopeMode === 'subordinates' && row.isSelf) return false;
      if (roleFilter !== 'All' && row.canonicalRole !== roleFilter) return false;
      if (query) {
        const haystack = [
          row.user.displayName,
          row.user.email,
          row.user.hqName,
          row.roleBadge,
          row.activeTodayRouteName ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'name') {
        return a.user.displayName.localeCompare(b.user.displayName);
      }
      if (sortBy === 'completedVisits') {
        if (b.todayCompletedVisits !== a.todayCompletedVisits) {
          return b.todayCompletedVisits - a.todayCompletedVisits;
        }
        if (b.todayOrderValue !== a.todayOrderValue) {
          return b.todayOrderValue - a.todayOrderValue;
        }
        return a.user.displayName.localeCompare(b.user.displayName);
      }
      if (sortBy === 'totalVisits') {
        if (b.todayTotalVisits !== a.todayTotalVisits) {
          return b.todayTotalVisits - a.todayTotalVisits;
        }
        if (b.todayOrderValue !== a.todayOrderValue) {
          return b.todayOrderValue - a.todayOrderValue;
        }
        return a.user.displayName.localeCompare(b.user.displayName);
      }
      // Default: 'orderValue'
      if (b.todayOrderValue !== a.todayOrderValue) {
        return b.todayOrderValue - a.todayOrderValue;
      }
      if (b.todayCompletedVisits !== a.todayCompletedVisits) {
        return b.todayCompletedVisits - a.todayCompletedVisits;
      }
      if (b.todayTotalVisits !== a.todayTotalVisits) {
        return b.todayTotalVisits - a.todayTotalVisits;
      }
      return a.user.displayName.localeCompare(b.user.displayName);
    });
}
