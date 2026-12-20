import {
  AdminAuditLog,
  Dealer,
  DealerFormInput,
  FollowUp,
  FollowUpFormInput,
  HQ,
  HQFormInput,
  Product,
  ProductCategory,
  ProductFormInput,
  ProductStatus,
  Route,
  RouteFormInput,
  UserEditFormInput,
  UserInvite,
  UserInviteFormInput,
  UserProfile,
  UserRole,
  Visit,
  VisitFormInput,
  VisitOrderItem,
  VisitStatus,
} from '../types';

import {
  getRoleRank,
  isFieldRole,
  isValidUserRole,
} from './roleHierarchy';
import { calculateOrderLineBreakdown } from './orderBilling';

export const FIELD_LIMITS = {
  code: 32,
  name: 100,
  dealerName: 120,
  contactName: 100,
  phone: 40,
  email: 160,
  inviteEmail: 120,
  city: 80,
  state: 60,
  address: 200,
  visitDay: 20,
  notes: 1000,
  visitNotes: 2000,
  outcome: 500,
  followUpTitle: 200,
  maxAssignedRoutes: 20,
} as const;

export const DEFAULT_DAILY_VISIT_GOAL = 5;

export const DAILY_VISIT_GOAL_LIMITS = {
  min: 1,
  max: 50,
} as const;

export interface DailyGoalProgress {
  completed: number;
  goal: number;
  percent: number;
  remaining: number;
  isGoalMet: boolean;
}

export interface VisitFilters {
  search: string;
  status: VisitStatus | 'All';
  routeId: string; // 'All' or route ID
  orderChannel?: 'All' | 'Telephonic' | 'Field';
}

export function isTelephonicOrder(
  visit: Pick<Visit, 'purpose'> | null | undefined
): boolean {
  return visit?.purpose === 'Telephonic Order';
}

export interface TelephonicDealerOption {
  dealer: Dealer;
  isScheduledToday: boolean;
  isOffDailyRoute: boolean;
}

/**
 * Prepares dealers for the Telephonic Order selector:
 * - Bypasses Today's Route filter so all unscheduled/off-route dealers are accessible.
 * - Flags whether each dealer already has a scheduled/in-progress visit on `dateIso`
 *   and whether they are outside the user's active daily route.
 * - Sorts unscheduled dealers first, then alphabetically by dealer name.
 */
export function getDealersForTelephonicOrder(
  dealers: Dealer[],
  visits: Visit[],
  dateIso: string,
  dailyRouteId?: string | null,
  options?: { unscheduledOnly?: boolean; search?: string }
): TelephonicDealerOption[] {
  const scheduledTodayIds = new Set(
    visits
      .filter(
        (v) =>
          v.date === dateIso &&
          v.status !== 'Cancelled' &&
          v.purpose !== 'Telephonic Order'
      )
      .map((v) => v.dealerId)
  );
  const query = (options?.search ?? '').trim().toLowerCase();

  return dealers
    .map((dealer) => ({
      dealer,
      isScheduledToday: scheduledTodayIds.has(dealer.id),
      isOffDailyRoute: Boolean(dailyRouteId && dealer.routeId !== dailyRouteId),
    }))
    .filter((entry) => {
      if (options?.unscheduledOnly && entry.isScheduledToday) return false;
      if (!query) return true;
      const d = entry.dealer;
      return (
        d.name.toLowerCase().includes(query) ||
        d.code.toLowerCase().includes(query) ||
        d.city.toLowerCase().includes(query) ||
        d.contactName.toLowerCase().includes(query) ||
        d.routeName.toLowerCase().includes(query) ||
        d.phone.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => {
      if (a.isScheduledToday !== b.isScheduledToday) {
        return a.isScheduledToday ? 1 : -1;
      }
      return a.dealer.name.localeCompare(b.dealer.name);
    });
}

export interface DealerFilters {
  search: string;
  hqId: string; // 'All' or HQ ID
  routeId: string; // 'All' or route ID
  productId?: string; // 'All' or product ID
  sortBy: 'name' | 'lastVisited' | 'orderVolume';
}

export interface ProductFilters {
  search: string;
  category: ProductCategory | 'All';
  status: ProductStatus | 'All';
}

export interface DealerWithStats extends Dealer {
  visitCount: number;
  completedVisitCount: number;
  lastVisitDate: string | null;
  totalOrderValue: number;
  openFollowUpCount: number;
  daysSinceLastVisit: number | null;
  hasUpcomingVisit: boolean;
  needsAttention: boolean;
}

export interface OverviewMetrics {
  todayTotal: number;
  todayCompleted: number;
  todayInProgress: number;
  monthCompletedVisits: number;
  monthOrderValue: number;
  totalOrderValue: number;
  openFollowUps: number;
  overdueFollowUps: number;
  dealersNeedingAttention: number;
}

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function hasValidGpsCoords(
  lat?: number | null,
  lng?: number | null
): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function formatGpsCoords(
  lat?: number | null,
  lng?: number | null,
  decimals = 6
): string | null {
  if (!hasValidGpsCoords(lat, lng)) return null;
  return `${(lat as number).toFixed(decimals)}, ${(lng as number).toFixed(decimals)}`;
}

export function parseGpsCoordinatePair(
  latRaw = '',
  lngRaw = ''
): {
  latitude: number | null;
  longitude: number | null;
  errors: Record<string, string>;
} {
  const latStr = latRaw.trim();
  const lngStr = lngRaw.trim();
  if (!latStr && !lngStr) {
    return { latitude: null, longitude: null, errors: {} };
  }

  const errors: Record<string, string> = {};
  let latNum: number | null = null;
  let lngNum: number | null = null;

  if (!latStr) {
    errors.latitude = 'Enter latitude along with longitude.';
  } else {
    const parsedLat = Number(latStr);
    if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
      errors.latitude = 'Latitude must be between -90 and 90.';
    } else {
      latNum = Math.round(parsedLat * 1e6) / 1e6;
    }
  }

  if (!lngStr) {
    errors.longitude = 'Enter longitude along with latitude.';
  } else {
    const parsedLng = Number(lngStr);
    if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
      errors.longitude = 'Longitude must be between -180 and 180.';
    } else {
      lngNum = Math.round(parsedLng * 1e6) / 1e6;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { latitude: null, longitude: null, errors };
  }

  return { latitude: latNum, longitude: lngNum, errors: {} };
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (1000 * 60 * 60 * 24));
}

export function isFollowUpOverdue(followUp: FollowUp, todayIso: string): boolean {
  if (followUp.completed) return false;
  return followUp.dueDate < todayIso;
}

export function filterVisits(
  visits: Visit[],
  dealers: Dealer[],
  routes: Route[],
  filters: VisitFilters
): Visit[] {
  const dealerMap = new Map(dealers.map((d) => [d.id, d]));
  const routeMap = new Map(routes.map((r) => [r.id, r]));
  const query = filters.search.trim().toLowerCase();

  return visits
    .filter((visit) => {
      const dealer = dealerMap.get(visit.dealerId);
      const route = routeMap.get(visit.routeId);
      if (filters.status !== 'All' && visit.status !== filters.status) {
        return false;
      }
      if (filters.routeId !== 'All' && visit.routeId !== filters.routeId) {
        return false;
      }
      if (filters.orderChannel === 'Telephonic' && !isTelephonicOrder(visit)) {
        return false;
      }
      if (filters.orderChannel === 'Field' && isTelephonicOrder(visit)) {
        return false;
      }
      if (query) {
        const haystack = [
          dealer?.name ?? '',
          dealer?.code ?? '',
          dealer?.city ?? '',
          dealer?.contactName ?? '',
          dealer?.routeName ?? '',
          route?.name ?? '',
          route?.code ?? '',
          route?.hqName ?? '',
          visit.purpose,
          visit.notes,
          visit.outcome ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.scheduledTime.localeCompare(a.scheduledTime);
    });
}

export function enrichDealers(
  dealers: Dealer[],
  visits: Visit[],
  followUps: FollowUp[],
  todayIso: string
): DealerWithStats[] {
  return dealers.map((dealer) => {
    const dealerVisits = visits.filter((v) => v.dealerId === dealer.id);
    const completed = dealerVisits.filter((v) => v.status === 'Completed');
    const sortedCompleted = [...completed].sort((a, b) => b.date.localeCompare(a.date));
    const lastVisitDate = sortedCompleted[0]?.date ?? null;
    const daysSinceLastVisit =
      lastVisitDate !== null ? daysBetweenIso(lastVisitDate, todayIso) : null;
    const totalOrderValue = completed.reduce((sum, v) => sum + (v.orderValue || 0), 0);
    const openFollowUpCount = followUps.filter(
      (f) => f.dealerId === dealer.id && !f.completed
    ).length;
    const hasUpcomingVisit = dealerVisits.some(
      (v) =>
        (v.status === 'Scheduled' || v.status === 'In Progress') && v.date >= todayIso
    );
    const needsAttention =
      !hasUpcomingVisit &&
      (daysSinceLastVisit === null || daysSinceLastVisit >= dealer.visitCadenceDays);

    return {
      ...dealer,
      visitCount: dealerVisits.length,
      completedVisitCount: completed.length,
      lastVisitDate,
      totalOrderValue,
      openFollowUpCount,
      daysSinceLastVisit,
      hasUpcomingVisit,
      needsAttention,
    };
  });
}

export function filterDealers(
  dealers: DealerWithStats[],
  filters: DealerFilters
): DealerWithStats[] {
  const query = filters.search.trim().toLowerCase();

  return dealers
    .filter((dealer) => {
      if (filters.hqId !== 'All' && dealer.hqId !== filters.hqId) {
        return false;
      }
      if (filters.routeId !== 'All' && dealer.routeId !== filters.routeId) {
        return false;
      }
      if (
        filters.productId &&
        filters.productId !== 'All' &&
        !(dealer.productIds ?? []).includes(filters.productId)
      ) {
        return false;
      }
      if (query) {
        const haystack = [
          dealer.name,
          dealer.code,
          dealer.contactName,
          dealer.city,
          dealer.routeName,
          dealer.hqName,
          dealer.tier,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (filters.sortBy === 'orderVolume') {
        return b.totalOrderValue - a.totalOrderValue;
      }
      if (filters.sortBy === 'lastVisited') {
        const aDate = a.lastVisitDate ?? '0000-00-00';
        const bDate = b.lastVisitDate ?? '0000-00-00';
        return bDate.localeCompare(aDate);
      }
      return a.name.localeCompare(b.name);
    });
}

export function computeOverviewMetrics(
  visits: Visit[],
  dealers: Dealer[],
  followUps: FollowUp[],
  todayIso: string
): OverviewMetrics {
  const monthPrefix = todayIso.slice(0, 7);
  const todayVisits = visits.filter((v) => v.date === todayIso && v.status !== 'Cancelled');
  const todayCompleted = todayVisits.filter((v) => v.status === 'Completed').length;
  const todayInProgress = todayVisits.filter((v) => v.status === 'In Progress').length;

  const monthCompleted = visits.filter(
    (v) => v.status === 'Completed' && v.date.startsWith(monthPrefix)
  );
  const monthOrderValue = monthCompleted.reduce((sum, v) => sum + (v.orderValue || 0), 0);
  const totalOrderValue = visits
    .filter((v) => v.status === 'Completed')
    .reduce((sum, v) => sum + (v.orderValue || 0), 0);

  const openFollowUpsList = followUps.filter((f) => !f.completed);
  const overdueFollowUps = openFollowUpsList.filter((f) =>
    isFollowUpOverdue(f, todayIso)
  ).length;

  const enriched = enrichDealers(dealers, visits, followUps, todayIso);
  const dealersNeedingAttention = enriched.filter((d) => d.needsAttention).length;

  return {
    todayTotal: todayVisits.length,
    todayCompleted,
    todayInProgress,
    monthCompletedVisits: monthCompleted.length,
    monthOrderValue,
    totalOrderValue,
    openFollowUps: openFollowUpsList.length,
    overdueFollowUps,
    dealersNeedingAttention,
  };
}

export function validateDailyVisitGoal(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return 'Enter a daily visit goal.';
  }
  if (!/^\d+$/.test(trimmed)) {
    return 'Goal must be a whole number.';
  }
  const parsed = Number(trimmed);
  if (
    !Number.isInteger(parsed) ||
    parsed < DAILY_VISIT_GOAL_LIMITS.min ||
    parsed > DAILY_VISIT_GOAL_LIMITS.max
  ) {
    return `Goal must be between ${DAILY_VISIT_GOAL_LIMITS.min} and ${DAILY_VISIT_GOAL_LIMITS.max} visits per day.`;
  }
  return null;
}

export function computeDailyGoalProgress(
  completedToday: number,
  dailyGoal: number
): DailyGoalProgress {
  const safeGoal =
    Number.isFinite(dailyGoal) && dailyGoal >= DAILY_VISIT_GOAL_LIMITS.min
      ? Math.min(Math.round(dailyGoal), DAILY_VISIT_GOAL_LIMITS.max)
      : DEFAULT_DAILY_VISIT_GOAL;
  const safeCompleted = Number.isFinite(completedToday)
    ? Math.max(0, Math.round(completedToday))
    : 0;
  const percent = Math.min(100, Math.round((safeCompleted / safeGoal) * 100));
  const remaining = Math.max(0, safeGoal - safeCompleted);

  return {
    completed: safeCompleted,
    goal: safeGoal,
    percent,
    remaining,
    isGoalMet: safeCompleted >= safeGoal,
  };
}

export function calculateVisitDurationMinutes(
  checkInTime?: string,
  checkOutTime?: string
): number | null {
  if (!checkInTime || !checkOutTime) return null;
  const [inH, inM] = checkInTime.split(':').map(Number);
  const [outH, outM] = checkOutTime.split(':').map(Number);
  if ([inH, inM, outH, outM].some((n) => Number.isNaN(n))) return null;
  const diff = outH * 60 + outM - (inH * 60 + inM);
  return diff >= 0 ? diff : null;
}

export function validateVisitInput(
  input: VisitFormInput,
  options?: { requireOrder?: boolean }
): Record<string, string> {
  const errors: Record<string, string> = {};
  const isTelephonic =
    Boolean(options?.requireOrder) || input.purpose === 'Telephonic Order';
  if (!input.dealerId.trim()) {
    errors.dealerId = isTelephonic
      ? 'Select a dealer for this telephonic order.'
      : 'Select a dealer for this visit.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date.trim())) {
    errors.date = 'Choose a valid visit date.';
  }
  const trimmedDispatchDate = (input.dispatchDate ?? '').trim();
  if (trimmedDispatchDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDispatchDate)) {
    errors.dispatchDate = 'Choose a valid dispatch date.';
  }
  const trimmedTime = (input.scheduledTime ?? '').trim();
  if (trimmedTime !== '' && !/^\d{2}:\d{2}$/.test(trimmedTime)) {
    errors.scheduledTime = 'Enter a valid time (HH:MM).';
  }
  if (input.orderValue.trim() !== '') {
    const parsed = Number(input.orderValue);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > 100000000) {
      errors.orderValue = 'Order value must be a valid non-negative number.';
    }
  }
  if (isTelephonic && !errors.orderValue) {
    const hasItems = Boolean(input.orderItems && input.orderItems.length > 0);
    const parsedVal = input.orderValue.trim() ? Number(input.orderValue) : 0;
    if (!hasItems && (!Number.isFinite(parsedVal) || parsedVal <= 0)) {
      errors.orderValue =
        'Add at least one product or enter a positive order value for a telephonic order.';
    }
  }
  if (input.notes.trim().length > FIELD_LIMITS.visitNotes) {
    errors.notes = `Notes must be ${FIELD_LIMITS.visitNotes} characters or fewer.`;
  }
  if (input.followUpTitle && input.followUpTitle.trim() && !input.followUpDueDate?.trim()) {
    errors.followUpDueDate = 'Provide a due date for the follow-up.';
  }
  return errors;
}

export function validateDealerInput(
  input: DealerFormInput,
  options?: { requireRoute?: boolean }
): Record<string, string> {
  const requireRoute = options?.requireRoute ?? true;
  const errors: Record<string, string> = {};
  if (!input.name.trim()) {
    errors.name = 'Dealer name is required.';
  } else if (input.name.trim().length > FIELD_LIMITS.dealerName) {
    errors.name = `Name must be ${FIELD_LIMITS.dealerName} characters or fewer.`;
  }
  if (!input.contactName.trim()) {
    errors.contactName = 'Primary contact name is required.';
  }
  if (!input.city.trim()) {
    errors.city = 'City is required.';
  }
  if (requireRoute && !input.routeId.trim()) {
    errors.routeId = 'Assign a Route for this dealer.';
  }
  if (input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.email = 'Enter a valid email address.';
  }
  const cadence = Number(input.visitCadenceDays);
  if (!input.visitCadenceDays.trim() || Number.isNaN(cadence) || cadence < 1 || cadence > 180) {
    errors.visitCadenceDays = 'Cadence must be between 1 and 180 days.';
  }
  const gpsResult = parseGpsCoordinatePair(input.latitude ?? '', input.longitude ?? '');
  if (gpsResult.errors.latitude) {
    errors.latitude = gpsResult.errors.latitude;
  }
  if (gpsResult.errors.longitude) {
    errors.longitude = gpsResult.errors.longitude;
  }
  return errors;
}

export function validateHQInput(input: HQFormInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.code.trim().length < 2 || input.code.trim().length > FIELD_LIMITS.code) {
    errors.code = 'HQ code must be 2–32 characters.';
  }
  if (!input.name.trim() || input.name.trim().length > FIELD_LIMITS.name) {
    errors.name = 'HQ name is required (max 100 chars).';
  }
  if (!input.city.trim() || input.city.trim().length > FIELD_LIMITS.city) {
    errors.city = 'City is required.';
  }
  return errors;
}

export function isSalesperson(user: { role: UserRole } | null | undefined): boolean {
  return isFieldRole(user);
}

export function filterAssignableSalespeople(users: UserProfile[]): UserProfile[] {
  return users.filter((u) => isSalesperson(u));
}

export function validateRouteInput(
  input: RouteFormInput,
  assignableSalespeople?: UserProfile[]
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.code.trim().length < 2 || input.code.trim().length > FIELD_LIMITS.code) {
    errors.code = 'Route code must be 2–32 characters.';
  }
  if (!input.name.trim() || input.name.trim().length > FIELD_LIMITS.name) {
    errors.name = 'Route name is required (max 100 chars).';
  }
  if (!input.hqId.trim()) {
    errors.hqId = 'Select a parent HQ for this route.';
  }
  if (!input.visitDay.trim()) {
    errors.visitDay = 'Choose a visit day.';
  }
  if (assignableSalespeople) {
    const targetUid = (input.assignedUserId ?? '').trim();
    if (!targetUid) {
      errors.assignedUserId = 'Assign this route to a field team member (MR / ASM / ZSM).';
    } else if (!assignableSalespeople.some((u) => u.uid === targetUid && isFieldRole(u))) {
      errors.assignedUserId = 'Routes can only be assigned to a field user (MR, ASM, or ZSM).';
    }
  }
  return errors;
}

export function validateFollowUpInput(input: FollowUpFormInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.dealerId.trim()) {
    errors.dealerId = 'Select a dealer.';
  }
  if (!input.title.trim()) {
    errors.title = 'Enter a follow-up action.';
  } else if (input.title.trim().length > FIELD_LIMITS.followUpTitle) {
    errors.title = `Title must be ${FIELD_LIMITS.followUpTitle} characters or fewer.`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate.trim())) {
    errors.dueDate = 'Choose a due date.';
  }
  return errors;
}

export function generateNextDealerCode(dealers: Dealer[]): string {
  let maxNum = 1234;
  for (const dealer of dealers) {
    const match = dealer.code.match(/DLR-(\d+)/);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `DLR-${maxNum + 1}`;
}

export function generateNextRouteCode(routes: Route[]): string {
  let maxNum = 100;
  for (const route of routes) {
    const match = route.code.match(/RT-(\d+)/);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `RT-${maxNum + 1}`;
}

export function generateNextHQCode(hqs: HQ[]): string {
  return `HQ-${String(hqs.length + 1).padStart(2, '0')}`;
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatVisitsCsv(
  visits: Visit[],
  dealers: Dealer[],
  routes: Route[]
): string {
  const dealerMap = new Map(dealers.map((d) => [d.id, d]));
  const routeMap = new Map(routes.map((r) => [r.id, r]));
  const headers = [
    'Date',
    'Time',
    'Dealer Code',
    'Dealer Name',
    'Route',
    'HQ',
    'Purpose',
    'Status',
    'Check-In',
    'Check-Out',
    'Order Value (INR ₹)',
    'Notes',
  ];

  const rows = visits.map((visit) => {
    const dealer = dealerMap.get(visit.dealerId);
    const route = routeMap.get(visit.routeId);
    return [
      visit.date,
      visit.scheduledTime,
      dealer?.code ?? '',
      dealer?.name ?? 'Unknown Dealer',
      route?.name ?? dealer?.routeName ?? '',
      route?.hqName ?? dealer?.hqName ?? '',
      visit.purpose,
      visit.status,
      visit.checkInTime || '',
      visit.checkOutTime || '',
      String(visit.orderValue || 0),
      visit.notes,
    ].map(escapeCsvCell);
  });

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatCurrencyExact(amount: number): string {
  const rounded = roundMoney(amount);
  const hasDecimals = Math.abs(rounded - Math.round(rounded)) > 1e-6;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function formatShortDate(isoDate: string, todayIso?: string): string {
  if (todayIso && isoDate === todayIso) return 'Today';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

export function formatMonthName(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  if (!y || !m) return 'Monthly';
  const date = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}

export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTime12h(time24: string): string {
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export interface UserActivitySummary {
  user: UserProfile;
  routeCount: number;
  dealerCount: number;
  visitCount: number;
  completedVisitCount: number;
  totalOrderValue: number;
}

export function computeUserActivitySummaries(
  users: UserProfile[],
  routes: Route[],
  dealers: Dealer[],
  visits: Visit[]
): UserActivitySummary[] {
  return users
    .map((user) => {
      const userRoutes = routes.filter(
        (r) => r.assignedUserId === user.uid || r.ownerId === user.uid
      );
      const userDealers = dealers.filter((d) => d.ownerId === user.uid);
      const userVisits = visits.filter((v) => v.ownerId === user.uid);
      const completed = userVisits.filter((v) => v.status === 'Completed');
      const totalOrderValue = completed.reduce(
        (sum, v) => sum + (v.orderValue || 0),
        0
      );
      return {
        user,
        routeCount: userRoutes.length,
        dealerCount: userDealers.length,
        visitCount: userVisits.length,
        completedVisitCount: completed.length,
        totalOrderValue,
      };
    })
    .sort((a, b) => {
      const rankDiff = getRoleRank(b.user.role) - getRoleRank(a.user.role);
      if (rankDiff !== 0) return rankDiff;
      return a.user.displayName.localeCompare(b.user.displayName);
    });
}

export function filterRecordsByOwner<T extends { ownerId: string }>(
  records: T[],
  ownerFilter: string
): T[] {
  if (!ownerFilter || ownerFilter === 'all') return records;
  return records.filter((r) => r.ownerId === ownerFilter);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailToInviteId(email: string): string {
  const normalized = normalizeEmail(email).slice(0, FIELD_LIMITS.inviteEmail);
  return `inv_${normalized.replace(/[^a-z0-9]/g, '_')}`;
}

export function isUserBlocked(
  user?: { status?: 'active' | 'blocked' } | null
): boolean {
  return user?.status === 'blocked';
}

export function filterPendingInvites(
  invites: UserInvite[],
  users: UserProfile[]
): UserInvite[] {
  const registeredEmails = new Set(users.map((u) => normalizeEmail(u.email)));
  return invites
    .filter((invite) => !registeredEmails.has(normalizeEmail(invite.email)))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export function validateUserInviteInput(
  input: UserInviteFormInput,
  existingUsers: UserProfile[],
  existingInvites: UserInvite[]
): Record<string, string> {
  const errors: Record<string, string> = {};
  const trimmedName = input.displayName.trim();
  const normalizedEmail = normalizeEmail(input.email);

  if (!trimmedName) {
    errors.displayName = 'Full name is required.';
  } else if (trimmedName.length > FIELD_LIMITS.name) {
    errors.displayName = `Name must be ${FIELD_LIMITS.name} characters or fewer.`;
  }

  if (!normalizedEmail) {
    errors.email = 'Google email address is required.';
  } else if (normalizedEmail.length > FIELD_LIMITS.inviteEmail) {
    errors.email = `Email must be ${FIELD_LIMITS.inviteEmail} characters or fewer.`;
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    errors.email = 'Enter a valid email address.';
  } else {
    const alreadyRegistered = existingUsers.some(
      (u) => normalizeEmail(u.email) === normalizedEmail
    );
    const alreadyInvited = existingInvites.some(
      (inv) => normalizeEmail(inv.email) === normalizedEmail
    );
    if (alreadyRegistered) {
      errors.email = 'A user with this email is already registered in the workspace.';
    } else if (alreadyInvited) {
      errors.email = 'An invite for this email already exists.';
    }
  }

  if (!isValidUserRole(input.role)) {
    errors.role = 'Choose a valid role (MR, ASM, ZSM, or ADMIN).';
  }

  return errors;
}

export const AUDIT_LIMITS = {
  entityName: 120,
  summary: 300,
  changeItem: 200,
  maxChanges: 15,
} as const;

export const VISIT_DAY_OPTIONS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Flexible',
] as const;

export type AuditCategoryFilter =
  | 'all'
  | 'users'
  | 'hqs'
  | 'routes'
  | 'records'
  | 'settings';

export interface FieldDiffInput {
  label: string;
  before: string;
  after: string;
}

export function validateUserEditInput(
  input: UserEditFormInput
): Record<string, string> {
  const errors: Record<string, string> = {};
  const trimmedName = input.displayName.trim();

  if (!trimmedName) {
    errors.displayName = 'Full name is required.';
  } else if (trimmedName.length > FIELD_LIMITS.name) {
    errors.displayName = `Name must be ${FIELD_LIMITS.name} characters or fewer.`;
  }

  if (typeof input.mobile === 'string' && input.mobile.trim().length > 0) {
    const trimmedMobile = input.mobile.trim();
    const digits = trimmedMobile.replace(/\D/g, '');
    if (trimmedMobile.length > 20 || digits.length < 10 || digits.length > 15) {
      errors.mobile =
        'Enter a valid 10-digit mobile number (or include country code like +91).';
    }
  }

  if (typeof input.contactEmail === 'string' && input.contactEmail.trim().length > 0) {
    const trimmedEmail = input.contactEmail.trim().toLowerCase();
    if (
      trimmedEmail.length > FIELD_LIMITS.email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) ||
      trimmedEmail.endsWith('@emp.sangamfieldline.app')
    ) {
      errors.contactEmail = 'Enter a valid email address (e.g., name@example.com).';
    }
  }

  if (!isValidUserRole(input.role)) {
    errors.role = 'Choose a valid role (MR, ASM, ZSM, or ADMIN).';
  }

  if (input.status !== 'active' && input.status !== 'blocked') {
    errors.status = 'Choose a valid account status.';
  }

  return errors;
}

function formatDiffValue(value: string): string {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : 'None';
}

export function buildFieldChangeEntries(
  diffs: FieldDiffInput[],
  maxChanges: number = AUDIT_LIMITS.maxChanges
): { changes: string[]; summary: string } {
  const changes: string[] = [];
  const changedLabels: string[] = [];

  for (const item of diffs) {
    const beforeNorm = item.before.trim();
    const afterNorm = item.after.trim();
    if (beforeNorm === afterNorm) continue;
    changedLabels.push(item.label);
    const entry = `${item.label}: ${formatDiffValue(beforeNorm)} → ${formatDiffValue(afterNorm)}`;
    changes.push(entry.slice(0, AUDIT_LIMITS.changeItem));
    if (changes.length >= maxChanges) break;
  }

  if (changes.length === 0) {
    return { changes: [], summary: '' };
  }

  const summaryRaw =
    changes.length === 1
      ? changes[0]
      : `Updated ${changedLabels.join(', ')}`;

  return {
    changes,
    summary: sanitizeText(summaryRaw, AUDIT_LIMITS.summary),
  };
}

export function filterAuditLogs(
  logs: AdminAuditLog[],
  category: AuditCategoryFilter,
  search: string
): AdminAuditLog[] {
  const q = search.trim().toLowerCase();

  return logs.filter((log) => {
    if (category === 'users' && log.entityType !== 'user' && log.entityType !== 'invite') {
      return false;
    }
    if (category === 'hqs' && log.entityType !== 'hq') {
      return false;
    }
    if (category === 'routes' && log.entityType !== 'route') {
      return false;
    }
    if (category === 'records' && log.entityType !== 'dealer' && log.entityType !== 'visit') {
      return false;
    }
    if (category === 'settings' && log.entityType !== 'settings') {
      return false;
    }

    if (q) {
      const haystack = [
        log.entityName,
        log.entityType,
        log.action,
        log.summary,
        log.actorName,
        log.actorEmail,
        ...log.changes,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function formatAuditTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);
}

const LEGACY_SAMPLE_HQ_NAMES = new Set([
  'San Jose Regional HQ',
  'Pacific Northwest HQ',
]);

const LEGACY_SAMPLE_ROUTE_NAMES = new Set([
  'Silicon Valley Loop',
  'East Bay Corridor',
  'Puget Sound Beat',
  'Cascade South Route',
]);

const LEGACY_SAMPLE_DEALER_NAMES = new Set([
  'Meridian Auto & Supply',
  'Harborline Hardware Co.',
  'Northstar Mobility Center',
  'Crestview Commercial Dealers',
  'Redwood Valley Equipment',
  'Sierra Basin Supply House',
]);

export function hasLegacySampleData(
  hqs: HQ[],
  routes: Route[],
  dealers: Dealer[]
): boolean {
  return (
    hqs.some((h) => LEGACY_SAMPLE_HQ_NAMES.has(h.name)) ||
    routes.some((r) => LEGACY_SAMPLE_ROUTE_NAMES.has(r.name)) ||
    dealers.some((d) => LEGACY_SAMPLE_DEALER_NAMES.has(d.name))
  );
}

export const LOCATION_LIMITS = {
  context: 140,
  updatedAt: 40,
  maxAccuracyMeters: 50000,
} as const;

export type LocationFreshness = 'live' | 'recent' | 'stale' | 'none';

export interface SalespersonLocationRow {
  user: UserProfile;
  hasLocation: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  updatedAtIso: string;
  relativeTimeLabel: string;
  freshness: LocationFreshness;
  sourceLabel: string;
  contextLabel: string;
  assignedRouteCount: number;
  lastVisitDealerName: string | null;
  lastVisitDealerCity: string | null;
  lastVisitDate: string | null;
  lastVisitTime: string | null;
  lastVisitStatus: Visit['status'] | null;
}

export function sanitizeLocationAccuracy(
  accuracy: number | null | undefined
): number | null {
  if (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy < 0) {
    return null;
  }
  return Math.min(LOCATION_LIMITS.maxAccuracyMeters, Math.round(accuracy));
}

export function getLocationFreshness(
  iso?: string,
  hasLocation = true,
  nowMs = Date.now()
): LocationFreshness {
  if (!hasLocation || !iso) return 'none';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'stale';
  const diffMinutes = Math.max(0, (nowMs - ts) / 60000);
  if (diffMinutes <= 30) return 'live';
  if (diffMinutes <= 24 * 60) return 'recent';
  return 'stale';
}

export function formatRelativeLocationTime(
  iso?: string,
  nowMs = Date.now()
): string {
  if (!iso) return 'No GPS shared';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'No GPS shared';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return formatAuditTimestamp(iso);
}

function formatLocationSourceLabel(source?: UserProfile['lastKnownSource']): string {
  if (source === 'checkin') return 'Visit Check-in';
  if (source === 'manual') return 'Manual Share';
  if (source === 'auto') return 'Session Sync';
  return 'GPS Update';
}

export function buildSalespersonLocationRows(
  users: UserProfile[],
  visits: Visit[],
  dealers: Dealer[],
  routes: Route[],
  nowMs = Date.now()
): SalespersonLocationRow[] {
  const dealersById = new Map(dealers.map((d) => [d.id, d]));

  const rows: SalespersonLocationRow[] = users
    .filter((u) => isSalesperson(u))
    .map((user) => {
      const validGps = hasValidGpsCoords(user.lastKnownLat, user.lastKnownLng);
      const updatedAtIso = validGps ? user.lastKnownUpdatedAt ?? '' : '';
      const freshness = getLocationFreshness(updatedAtIso, validGps, nowMs);

      const assignedRouteCount = routes.filter(
        (r) => r.assignedUserId === user.uid
      ).length;

      const userVisits = visits
        .filter(
          (v) =>
            v.ownerId === user.uid &&
            (v.status === 'In Progress' || v.status === 'Completed')
        )
        .sort((a, b) => {
          const aKey = `${a.date}T${a.checkInTime || a.scheduledTime}`;
          const bKey = `${b.date}T${b.checkInTime || b.scheduledTime}`;
          return bKey.localeCompare(aKey);
        });

      const latestVisit = userVisits[0] ?? null;
      const latestDealer = latestVisit
        ? dealersById.get(latestVisit.dealerId)
        : undefined;

      return {
        user,
        hasLocation: validGps,
        latitude: validGps ? (user.lastKnownLat as number) : null,
        longitude: validGps ? (user.lastKnownLng as number) : null,
        accuracyMeters: validGps
          ? sanitizeLocationAccuracy(user.lastKnownAccuracyMeters)
          : null,
        updatedAtIso,
        relativeTimeLabel: validGps
          ? formatRelativeLocationTime(updatedAtIso, nowMs)
          : 'No GPS shared',
        freshness,
        sourceLabel: validGps ? formatLocationSourceLabel(user.lastKnownSource) : '—',
        contextLabel: validGps ? user.lastKnownContext ?? '' : '',
        assignedRouteCount,
        lastVisitDealerName: latestDealer?.name ?? null,
        lastVisitDealerCity: latestDealer?.city ?? null,
        lastVisitDate: latestVisit?.date ?? null,
        lastVisitTime: latestVisit
          ? latestVisit.checkInTime || latestVisit.scheduledTime
          : null,
        lastVisitStatus: latestVisit?.status ?? null,
      };
    });

  return rows.sort((a, b) => {
    if (a.hasLocation !== b.hasLocation) return a.hasLocation ? -1 : 1;
    if (a.hasLocation && b.hasLocation) {
      const aTs = Date.parse(a.updatedAtIso) || 0;
      const bTs = Date.parse(b.updatedAtIso) || 0;
      if (aTs !== bTs) return bTs - aTs;
    }
    return a.user.displayName.localeCompare(b.user.displayName);
  });
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export function getWeekdayNameFromIso(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  const [year, month, day] = parts;
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return WEEKDAY_NAMES[utcDay] ?? '';
}

function parseWeekdayIndex(visitDay: string): number | null {
  const normalized = visitDay.trim().toLowerCase();
  if (!normalized || normalized === 'flexible' || normalized === 'daily') {
    return null;
  }
  const exactIdx = WEEKDAY_NAMES.findIndex((d) => d.toLowerCase() === normalized);
  if (exactIdx !== -1) return exactIdx;
  const prefixIdx = WEEKDAY_NAMES.findIndex(
    (d) => normalized.startsWith(d.slice(0, 3).toLowerCase())
  );
  return prefixIdx !== -1 ? prefixIdx : null;
}

/**
 * Returns the next visiting date (YYYY-MM-DD) strictly after `fromDateIso`
 * matching the route's scheduled `visitDay` (1–7 days ahead).
 * For Flexible/Daily/unassigned routes, defaults to the next calendar day.
 */
export function getNextRouteVisitDate(
  visitDay: string,
  fromDateIso: string
): string {
  const safeBase = /^\d{4}-\d{2}-\d{2}$/.test(fromDateIso.trim())
    ? fromDateIso.trim()
    : getLocalTodayIso();
  const [year, month, day] = safeBase.split('-').map(Number);
  const baseUtc = new Date(Date.UTC(year, month - 1, day));
  const baseDay = baseUtc.getUTCDay();
  const targetDay = parseWeekdayIndex(visitDay);
  const delta =
    targetDay === null ? 1 : (targetDay - baseDay + 7) % 7 || 7;
  baseUtc.setUTCDate(baseUtc.getUTCDate() + delta);
  const y = baseUtc.getUTCFullYear();
  const m = String(baseUtc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(baseUtc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface DefaultDispatchDateInfo {
  date: string;
  visitDay: string;
  routeName: string;
  isRouteScheduled: boolean;
}

/**
 * Computes the default dispatch date for a dealer's order based on the
 * next scheduled visiting day of the dealer's assigned route.
 */
export function getDefaultDispatchDateForDealer(
  dealer: Pick<Dealer, 'routeId' | 'routeName'> | undefined | null,
  routes: Route[],
  orderDateIso: string
): DefaultDispatchDateInfo {
  const route = dealer?.routeId
    ? routes.find((r) => r.id === dealer.routeId)
    : undefined;
  const visitDay = route?.visitDay?.trim() ?? '';
  const targetIdx = parseWeekdayIndex(visitDay);
  return {
    date: getNextRouteVisitDate(visitDay, orderDateIso),
    visitDay,
    routeName: route?.name || dealer?.routeName || '',
    isRouteScheduled: targetIdx !== null,
  };
}

export function getActiveDailyRoute(
  profile: UserProfile | null,
  routes: Route[],
  todayIso: string
): Route | null {
  if (!profile || !profile.dailyRouteId || profile.dailyRouteDate !== todayIso) {
    return null;
  }
  return routes.find((route) => route.id === profile.dailyRouteId) ?? null;
}

export function getRecommendedDailyRoute(
  routes: Route[],
  todayIso: string
): Route | null {
  if (routes.length === 0) return null;
  const activeRoutes = routes.filter((r) => r.status === 'Active');
  const pool = activeRoutes.length > 0 ? activeRoutes : routes;
  const weekday = getWeekdayNameFromIso(todayIso).toLowerCase();
  if (weekday) {
    const exactMatch = pool.find(
      (r) => r.visitDay.trim().toLowerCase() === weekday
    );
    if (exactMatch) return exactMatch;
  }
  return pool[0] ?? null;
}

export function shouldPromptDailyRouteSelection(params: {
  profile: UserProfile | null;
  isAdmin: boolean;
  routesLoaded: boolean;
  routes: Route[];
  todayIso: string;
  dismissedForDate: string | null;
}): boolean {
  const { profile, isAdmin, routesLoaded, routes, todayIso, dismissedForDate } = params;
  if (!profile || isAdmin || !routesLoaded || routes.length === 0) {
    return false;
  }
  if (dismissedForDate === todayIso) {
    return false;
  }
  return getActiveDailyRoute(profile, routes, todayIso) === null;
}

export function filterDealersForVisitModal(
  dealers: Dealer[],
  dailyRouteId: string | null,
  showAllDealers: boolean,
  initialDealerId?: string
): Dealer[] {
  if (!dailyRouteId || showAllDealers) {
    return dealers;
  }
  const matched = dealers.filter((dealer) => dealer.routeId === dailyRouteId);
  if (initialDealerId && !matched.some((dealer) => dealer.id === initialDealerId)) {
    const pinned = dealers.find((dealer) => dealer.id === initialDealerId);
    if (pinned) {
      return [pinned, ...matched];
    }
  }
  return matched;
}

/**
 * Returns routes assigned to a selected person (or all provided routes when
 * selectedPersonId is 'all' or empty), sorted with Active routes first and
 * then by assignee name / route code.
 */
export function getRoutesAssignedToPerson(
  routes: Route[],
  selectedPersonId?: string | null,
  selectedUser?: Pick<UserProfile, 'uid' | 'assignedRouteIds'> | null
): Route[] {
  const normalizedId = (selectedPersonId ?? '').trim();
  const isAll = !normalizedId || normalizedId === 'all';
  const extraAssignedIds = new Set(selectedUser?.assignedRouteIds ?? []);

  const matched = isAll
    ? [...routes]
    : routes.filter(
        (route) =>
          route.assignedUserId === normalizedId ||
          route.ownerId === normalizedId ||
          extraAssignedIds.has(route.id)
      );

  return matched.sort((a, b) => {
    const aPaused = a.status === 'Paused' ? 1 : 0;
    const bPaused = b.status === 'Paused' ? 1 : 0;
    if (aPaused !== bPaused) return aPaused - bPaused;
    if (isAll) {
      const assigneeDiff = (a.assignedUserName || '').localeCompare(
        b.assignedUserName || ''
      );
      if (assigneeDiff !== 0) return assigneeDiff;
    }
    return (a.code || a.name).localeCompare(b.code || b.name);
  });
}

/**
 * Filters dealers for the Log Dealer Visit modal based on:
 * 1) the selected person (includes dealers owned by them or mapped to their assigned routes), and
 * 2) the chosen route filter ('all' or a specific route ID).
 */
export function getDealersForSelectedPersonAndRoute(params: {
  dealers: Dealer[];
  personRoutes: Route[];
  selectedPersonId?: string | null;
  selectedRouteId?: string | null;
  pinnedDealerId?: string;
}): {
  personDealers: Dealer[];
  filteredDealers: Dealer[];
} {
  const {
    dealers,
    personRoutes,
    selectedPersonId,
    selectedRouteId,
    pinnedDealerId,
  } = params;

  const normalizedPersonId = (selectedPersonId ?? '').trim();
  const isAllPersons = !normalizedPersonId || normalizedPersonId === 'all';
  const personRouteIds = new Set(personRoutes.map((r) => r.id));

  const personDealers = (
    isAllPersons
      ? [...dealers]
      : dealers.filter(
          (dealer) =>
            dealer.ownerId === normalizedPersonId ||
            (Boolean(dealer.routeId) && personRouteIds.has(dealer.routeId))
        )
  ).sort((a, b) => a.name.localeCompare(b.name));

  const normalizedRouteId = (selectedRouteId ?? 'all').trim();
  if (!normalizedRouteId || normalizedRouteId === 'all') {
    return {
      personDealers,
      filteredDealers: personDealers,
    };
  }

  const routeMatched = personDealers.filter(
    (dealer) => dealer.routeId === normalizedRouteId
  );

  if (
    pinnedDealerId &&
    !routeMatched.some((d) => d.id === pinnedDealerId)
  ) {
    const pinned = personDealers.find(
      (d) => d.id === pinnedDealerId && d.routeId === normalizedRouteId
    );
    if (pinned) {
      return {
        personDealers,
        filteredDealers: [pinned, ...routeMatched],
      };
    }
  }

  return {
    personDealers,
    filteredDealers: routeMatched,
  };
}

export const PRODUCT_LIMITS = {
  maxPerDealer: 50,
  codeMin: 2,
  codeMax: 32,
  nameMax: 120,
  packSizeMax: 60,
  notesMax: 500,
  maxMrp: 10_000_000,
  maxTradePrice: 10_000_000,
  maxGstPercent: 100,
  maxTradePriceWithTax: 20_000_000,
} as const;

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Aasav - Aarisht',
  'Churan',
  'Vati',
  'Awaleh',
  'Oil',
  'Kwatha',
  'Tablet',
  'Capsule',
  'Syrup',
  'Injection',
  'Ointment',
  'Drops',
  'Powder',
  'Other',
];

export function calculateTradePriceWithTax(
  tradePrice: number,
  gstPercent: number
): number {
  const safeTrade = Number.isFinite(tradePrice)
    ? Math.max(0, Math.min(PRODUCT_LIMITS.maxTradePrice, tradePrice))
    : 0;
  const safeGst = Number.isFinite(gstPercent)
    ? Math.max(0, Math.min(PRODUCT_LIMITS.maxGstPercent, gstPercent))
    : 0;
  return roundMoney(safeTrade * (1 + safeGst / 100));
}

export function sanitizeProductPricing(
  tradePriceRaw: string | number | undefined,
  gstPercentRaw: string | number | undefined
): {
  tradePrice: number;
  gstPercent: number;
  tradePriceWithTax: number;
} {
  const parsedTrade =
    tradePriceRaw === undefined || String(tradePriceRaw).trim() === ''
      ? 0
      : Number(tradePriceRaw);
  const parsedGst =
    gstPercentRaw === undefined || String(gstPercentRaw).trim() === ''
      ? 0
      : Number(gstPercentRaw);

  const tradePrice = Number.isFinite(parsedTrade)
    ? Math.max(0, Math.min(PRODUCT_LIMITS.maxTradePrice, roundMoney(parsedTrade)))
    : 0;
  const gstPercent = Number.isFinite(parsedGst)
    ? Math.max(0, Math.min(PRODUCT_LIMITS.maxGstPercent, roundMoney(parsedGst)))
    : 0;
  const tradePriceWithTax = calculateTradePriceWithTax(tradePrice, gstPercent);

  return { tradePrice, gstPercent, tradePriceWithTax };
}

export function resolveProductOrderRate(product: Product): number {
  const tradeWithTax =
    typeof product.tradePriceWithTax === 'number' &&
    Number.isFinite(product.tradePriceWithTax) &&
    product.tradePriceWithTax > 0
      ? product.tradePriceWithTax
      : typeof product.tradePrice === 'number' &&
          Number.isFinite(product.tradePrice) &&
          product.tradePrice > 0
        ? calculateTradePriceWithTax(product.tradePrice, product.gstPercent ?? 0)
        : 0;
  if (tradeWithTax > 0) return tradeWithTax;
  return Number.isFinite(product.mrp) && product.mrp > 0 ? product.mrp : 0;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function sanitizeProductIds(
  ids: unknown,
  allowedIds?: Set<string>
): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of ids) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!id || !VALID_ID_REGEX.test(id)) continue;
    if (allowedIds && !allowedIds.has(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    clean.push(id);
    if (clean.length >= PRODUCT_LIMITS.maxPerDealer) break;
  }
  return clean;
}

export function generateNextProductCode(products: Product[]): string {
  const maxNum = products.reduce((max, product) => {
    const match = product.code.match(/(\d+)$/);
    if (!match) return max;
    const num = Number(match[1]);
    return Number.isFinite(num) ? Math.max(max, num) : max;
  }, 100);
  return `PRD-${maxNum + 1}`;
}

export function validateProductInput(
  input: ProductFormInput,
  existingProducts: Product[] = [],
  editingProductId?: string | null
): Record<string, string> {
  const errors: Record<string, string> = {};
  const code = input.code.trim();
  const name = input.name.trim();
  const packSize = input.packSize.trim();
  const mrpRaw = input.mrp.trim();
  const tradePriceRaw = (input.tradePrice ?? '').trim();
  const gstPercentRaw = (input.gstPercent ?? '').trim();

  if (code.length < PRODUCT_LIMITS.codeMin || code.length > PRODUCT_LIMITS.codeMax) {
    errors.code = `Enter a product code (${PRODUCT_LIMITS.codeMin}–${PRODUCT_LIMITS.codeMax} characters).`;
  } else {
    const duplicate = existingProducts.find(
      (p) =>
        p.id !== editingProductId &&
        p.code.trim().toLowerCase() === code.toLowerCase()
    );
    if (duplicate) {
      errors.code = `Product code ${code} is already in use.`;
    }
  }

  if (!name) {
    errors.name = 'Enter a product name.';
  } else if (name.length > PRODUCT_LIMITS.nameMax) {
    errors.name = `Product name must be ${PRODUCT_LIMITS.nameMax} characters or fewer.`;
  }

  if (!PRODUCT_CATEGORIES.includes(input.category)) {
    errors.category = 'Select a valid product category.';
  }

  if (packSize.length > PRODUCT_LIMITS.packSizeMax) {
    errors.packSize = `Pack size must be ${PRODUCT_LIMITS.packSizeMax} characters or fewer.`;
  }

  if (mrpRaw !== '') {
    const mrpVal = Number(mrpRaw);
    if (!Number.isFinite(mrpVal) || mrpVal < 0 || mrpVal > PRODUCT_LIMITS.maxMrp) {
      errors.mrp = 'Enter a valid MRP in ₹ (0 or above).';
    }
  }

  if (tradePriceRaw !== '') {
    const tradeVal = Number(tradePriceRaw);
    if (
      !Number.isFinite(tradeVal) ||
      tradeVal < 0 ||
      tradeVal > PRODUCT_LIMITS.maxTradePrice
    ) {
      errors.tradePrice = 'Enter a valid trade price in ₹ (0 or above).';
    }
  }

  if (gstPercentRaw !== '') {
    const gstVal = Number(gstPercentRaw);
    if (
      !Number.isFinite(gstVal) ||
      gstVal < 0 ||
      gstVal > PRODUCT_LIMITS.maxGstPercent
    ) {
      errors.gstPercent = 'Enter a valid GST percentage (0 to 100).';
    }
  }

  if (input.notes.trim().length > PRODUCT_LIMITS.notesMax) {
    errors.notes = `Notes must be ${PRODUCT_LIMITS.notesMax} characters or fewer.`;
  }

  return errors;
}

export function filterProducts(
  products: Product[],
  filters: ProductFilters
): Product[] {
  const query = filters.search.trim().toLowerCase();
  return products
    .filter((product) => {
      if (filters.category !== 'All' && product.category !== filters.category) {
        return false;
      }
      if (filters.status !== 'All' && product.status !== filters.status) {
        return false;
      }
      if (query) {
        const haystack = [
          product.code,
          product.name,
          product.category,
          product.packSize,
          product.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function buildProductDealerMap(
  products: Product[],
  dealers: Dealer[]
): Map<string, Dealer[]> {
  const map = new Map<string, Dealer[]>();
  for (const product of products) {
    map.set(product.id, []);
  }
  const sortedDealers = [...dealers].sort((a, b) => a.name.localeCompare(b.name));
  for (const dealer of sortedDealers) {
    for (const productId of dealer.productIds ?? []) {
      const list = map.get(productId);
      if (list) {
        list.push(dealer);
      }
    }
  }
  return map;
}

export function resolveDealerProducts(
  dealer: Dealer,
  productsById: Map<string, Product>
): Product[] {
  const resolved: Product[] = [];
  for (const id of dealer.productIds ?? []) {
    const product = productsById.get(id);
    if (product) resolved.push(product);
  }
  return resolved.sort((a, b) => a.name.localeCompare(b.name));
}

export const ORDER_ITEM_LIMITS = {
  maxItems: 50,
  maxQuantity: 100_000,
  maxFreeQuantity: 100_000,
  maxUnitPrice: 10_000_000,
  maxGstPercent: 100,
  maxTotal: 200_000_000,
} as const;

export function calculateOrderLineTotal(
  quantity: number,
  unitPrice: number,
  gstPercent = 0
): number {
  return calculateOrderLineBreakdown({
    quantity,
    unitPrice,
    gstPercent,
  }).lineTotal;
}

export function calculateOrderItemsTotal(
  items: Array<Pick<VisitOrderItem, 'quantity' | 'unitPrice' | 'gstPercent'>>
): number {
  const sum = items.reduce(
    (acc, item) =>
      acc +
      calculateOrderLineBreakdown({
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        gstPercent: item.gstPercent ?? 0,
      }).lineTotal,
    0
  );
  const rounded = Math.round(sum * 100) / 100;
  return Math.min(ORDER_ITEM_LIMITS.maxTotal, rounded);
}

export function sanitizeVisitOrderItems(items: unknown): VisitOrderItem[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const clean: VisitOrderItem[] = [];

  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    const productId = typeof rec.productId === 'string' ? rec.productId.trim() : '';
    if (!productId || !VALID_ID_REGEX.test(productId) || seen.has(productId)) continue;

    const rawQty = Number(rec.quantity);
    const quantity = Number.isFinite(rawQty) ? Math.max(0, Math.floor(rawQty)) : 0;
    const rawFreeQty = Number(rec.freeQuantity ?? 0);
    const freeQuantity = Number.isFinite(rawFreeQty)
      ? Math.max(0, Math.floor(rawFreeQty))
      : 0;
    if (quantity < 1 && freeQuantity < 1) continue;
    const boundedQty = Math.min(ORDER_ITEM_LIMITS.maxQuantity, quantity);
    const boundedFreeQty = Math.min(ORDER_ITEM_LIMITS.maxFreeQuantity, freeQuantity);

    const rawPrice = Number(rec.unitPrice);
    const unitPrice = Number.isFinite(rawPrice)
      ? Math.max(
          0,
          Math.min(ORDER_ITEM_LIMITS.maxUnitPrice, Math.round(rawPrice * 100) / 100)
        )
      : 0;

    const rawGst = Number(rec.gstPercent ?? 0);
    const gstPercent = Number.isFinite(rawGst)
      ? Math.max(
          0,
          Math.min(ORDER_ITEM_LIMITS.maxGstPercent, Math.round(rawGst * 100) / 100)
        )
      : 0;

    const productCode = sanitizeText(
      String(rec.productCode ?? 'SKU'),
      PRODUCT_LIMITS.codeMax
    );
    const productName = sanitizeText(
      String(rec.productName ?? 'Product'),
      PRODUCT_LIMITS.nameMax
    );
    const packSize = sanitizeText(
      String(rec.packSize ?? ''),
      PRODUCT_LIMITS.packSizeMax
    );
    if (!productCode || !productName) continue;

    const breakdown = calculateOrderLineBreakdown({
      quantity: boundedQty,
      freeQuantity: boundedFreeQty,
      unitPrice,
      gstPercent,
    });

    seen.add(productId);
    clean.push({
      productId,
      productCode,
      productName,
      packSize,
      quantity: breakdown.quantity,
      freeQuantity: breakdown.freeQuantity,
      unitPrice: breakdown.unitPrice,
      gstPercent: breakdown.gstPercent,
      taxableAmount: breakdown.taxableAmount,
      gstAmount: breakdown.gstAmount,
      lineTotal: breakdown.lineTotal,
    });

    if (clean.length >= ORDER_ITEM_LIMITS.maxItems) break;
  }

  return clean;
}

export function mergeDealerProductIds(
  existingIds: string[] | undefined,
  addedIds: string[] | undefined,
  allowedIds?: Set<string>
): string[] {
  return sanitizeProductIds([...(existingIds ?? []), ...(addedIds ?? [])], allowedIds);
}

export interface AdminOrderLine {
  key: string;
  visitId: string;
  date: string;
  scheduledTime: string;
  visitStatus: VisitStatus;
  salespersonId: string;
  salespersonName: string;
  dealerId: string;
  dealerCode: string;
  dealerName: string;
  hqName: string;
  routeName: string;
  productId: string;
  productCode: string;
  productName: string;
  packSize: string;
  quantity: number;
  freeQuantity: number;
  unitPrice: number;
  gstPercent: number;
  taxableAmount: number;
  gstAmount: number;
  lineTotal: number;
}

export interface AdminOrderFilters {
  salespersonId: string; // 'all' or uid
  dealerId: string; // 'all' or dealerId
  productId: string; // 'all' or productId
  dateFrom: string; // YYYY-MM-DD or ''
  dateTo: string; // YYYY-MM-DD or ''
  search: string;
}

export interface PartyOrderSummaryRow {
  dealerId: string;
  dealerCode: string;
  dealerName: string;
  hqName: string;
  routeName: string;
  salespersonName: string;
  visitCount: number;
  lineCount: number;
  totalQuantity: number;
  totalAmount: number;
  items: Array<{
    productId: string;
    productCode: string;
    productName: string;
    quantity: number;
    amount: number;
  }>;
}

export interface ItemOrderSummaryRow {
  productId: string;
  productCode: string;
  productName: string;
  packSize: string;
  partyCount: number;
  partyNames: string[];
  salespersonCount: number;
  orderCount: number;
  totalQuantity: number;
  totalAmount: number;
}

export function extractAdminOrderLines(
  visits: Visit[],
  dealers: Dealer[],
  users: UserProfile[],
  products: Product[] = []
): AdminOrderLine[] {
  const dealersById = new Map(dealers.map((d) => [d.id, d]));
  const usersById = new Map(users.map((u) => [u.uid, u]));
  const productsById = new Map(products.map((p) => [p.id, p]));

  const lines: AdminOrderLine[] = [];

  for (const visit of visits) {
    if (visit.status === 'Cancelled') continue;
    const orderItems = visit.orderItems ?? [];
    if (orderItems.length === 0) continue;

    const dealer = dealersById.get(visit.dealerId);
    const rep = usersById.get(visit.ownerId);

    for (const item of orderItems) {
      const freeQty = item.freeQuantity ?? 0;
      if (item.quantity < 1 && freeQty < 1) continue;
      const catalogProduct = productsById.get(item.productId);
      const breakdown = calculateOrderLineBreakdown({
        quantity: item.quantity,
        freeQuantity: freeQty,
        unitPrice: item.unitPrice,
        gstPercent: item.gstPercent ?? 0,
      });

      lines.push({
        key: `${visit.id}__${item.productId}`,
        visitId: visit.id,
        date: visit.date,
        scheduledTime: visit.scheduledTime,
        visitStatus: visit.status,
        salespersonId: visit.ownerId,
        salespersonName: rep?.displayName || 'Salesperson',
        dealerId: visit.dealerId,
        dealerCode: dealer?.code || '—',
        dealerName: dealer?.name || 'Unknown Dealer',
        hqName: dealer?.hqName || 'Unassigned HQ',
        routeName: dealer?.routeName || 'Unassigned Route',
        productId: item.productId,
        productCode: catalogProduct?.code || item.productCode,
        productName: catalogProduct?.name || item.productName,
        packSize: catalogProduct?.packSize || item.packSize,
        quantity: breakdown.quantity,
        freeQuantity: breakdown.freeQuantity,
        unitPrice: breakdown.unitPrice,
        gstPercent: breakdown.gstPercent,
        taxableAmount: breakdown.taxableAmount,
        gstAmount: breakdown.gstAmount,
        lineTotal: breakdown.lineTotal,
      });
    }
  }

  return lines.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.scheduledTime !== b.scheduledTime) {
      return b.scheduledTime.localeCompare(a.scheduledTime);
    }
    if (a.dealerName !== b.dealerName) return a.dealerName.localeCompare(b.dealerName);
    return a.productName.localeCompare(b.productName);
  });
}

export function filterAdminOrderLines(
  lines: AdminOrderLine[],
  filters: AdminOrderFilters
): AdminOrderLine[] {
  const q = filters.search.trim().toLowerCase();
  return lines.filter((line) => {
    if (
      filters.salespersonId !== 'all' &&
      line.salespersonId !== filters.salespersonId
    ) {
      return false;
    }
    if (filters.dealerId !== 'all' && line.dealerId !== filters.dealerId) {
      return false;
    }
    if (filters.productId !== 'all' && line.productId !== filters.productId) {
      return false;
    }
    if (filters.dateFrom && line.date < filters.dateFrom) {
      return false;
    }
    if (filters.dateTo && line.date > filters.dateTo) {
      return false;
    }
    if (q) {
      const haystack = [
        line.dealerName,
        line.dealerCode,
        line.productName,
        line.productCode,
        line.packSize,
        line.salespersonName,
        line.hqName,
        line.routeName,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function aggregateOrdersByParty(
  lines: AdminOrderLine[]
): PartyOrderSummaryRow[] {
  const groups = new Map<
    string,
    {
      row: PartyOrderSummaryRow;
      visitIds: Set<string>;
      salespeople: Set<string>;
      itemMap: Map<
        string,
        {
          productId: string;
          productCode: string;
          productName: string;
          quantity: number;
          amount: number;
        }
      >;
    }
  >();

  for (const line of lines) {
    let group = groups.get(line.dealerId);
    if (!group) {
      group = {
        row: {
          dealerId: line.dealerId,
          dealerCode: line.dealerCode,
          dealerName: line.dealerName,
          hqName: line.hqName,
          routeName: line.routeName,
          salespersonName: line.salespersonName,
          visitCount: 0,
          lineCount: 0,
          totalQuantity: 0,
          totalAmount: 0,
          items: [],
        },
        visitIds: new Set<string>(),
        salespeople: new Set<string>(),
        itemMap: new Map(),
      };
      groups.set(line.dealerId, group);
    }

    group.visitIds.add(line.visitId);
    group.salespeople.add(line.salespersonName);
    group.row.lineCount += 1;
    group.row.totalQuantity += line.quantity;
    group.row.totalAmount =
      Math.round((group.row.totalAmount + line.lineTotal) * 100) / 100;

    const existingItem = group.itemMap.get(line.productId);
    if (existingItem) {
      existingItem.quantity += line.quantity;
      existingItem.amount =
        Math.round((existingItem.amount + line.lineTotal) * 100) / 100;
    } else {
      group.itemMap.set(line.productId, {
        productId: line.productId,
        productCode: line.productCode,
        productName: line.productName,
        quantity: line.quantity,
        amount: line.lineTotal,
      });
    }
  }

  return Array.from(groups.values())
    .map((group) => ({
      ...group.row,
      salespersonName: Array.from(group.salespeople).join(', '),
      visitCount: group.visitIds.size,
      items: Array.from(group.itemMap.values()).sort((a, b) => b.amount - a.amount),
    }))
    .sort((a, b) =>
      b.totalAmount !== a.totalAmount
        ? b.totalAmount - a.totalAmount
        : a.dealerName.localeCompare(b.dealerName)
    );
}

export function aggregateOrdersByItem(
  lines: AdminOrderLine[]
): ItemOrderSummaryRow[] {
  const groups = new Map<
    string,
    {
      row: ItemOrderSummaryRow;
      partyNames: Set<string>;
      salespersonIds: Set<string>;
      visitIds: Set<string>;
    }
  >();

  for (const line of lines) {
    let group = groups.get(line.productId);
    if (!group) {
      group = {
        row: {
          productId: line.productId,
          productCode: line.productCode,
          productName: line.productName,
          packSize: line.packSize,
          partyCount: 0,
          partyNames: [],
          salespersonCount: 0,
          orderCount: 0,
          totalQuantity: 0,
          totalAmount: 0,
        },
        partyNames: new Set<string>(),
        salespersonIds: new Set<string>(),
        visitIds: new Set<string>(),
      };
      groups.set(line.productId, group);
    }

    group.partyNames.add(line.dealerName);
    group.salespersonIds.add(line.salespersonId);
    group.visitIds.add(line.visitId);
    group.row.totalQuantity += line.quantity;
    group.row.totalAmount =
      Math.round((group.row.totalAmount + line.lineTotal) * 100) / 100;
  }

  return Array.from(groups.values())
    .map((group) => {
      const sortedParties = Array.from(group.partyNames).sort((a, b) =>
        a.localeCompare(b)
      );
      return {
        ...group.row,
        partyCount: sortedParties.length,
        partyNames: sortedParties,
        salespersonCount: group.salespersonIds.size,
        orderCount: group.visitIds.size,
      };
    })
    .sort((a, b) =>
      b.totalAmount !== a.totalAmount
        ? b.totalAmount - a.totalAmount
        : a.productName.localeCompare(b.productName)
    );
}

export function formatOrderLinesCsv(lines: AdminOrderLine[]): string {
  const headers = [
    'Date',
    'Salesperson',
    'Party (Dealer)',
    'Dealer Code',
    'HQ',
    'Route',
    'Item Code',
    'Item Name',
    'Pack Size',
    'Qty',
    'Free Qty',
    'Trade Price (INR ₹)',
    'Trade Value (INR ₹)',
    'GST (%)',
    'GST Amount (INR ₹)',
    'Amount (INR ₹)',
    'Visit Status',
  ];
  const escapeCell = (val: string | number) => {
    const str = String(val);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const rows = lines.map((line) => [
    line.date,
    line.salespersonName,
    line.dealerName,
    line.dealerCode,
    line.hqName,
    line.routeName,
    line.productCode,
    line.productName,
    line.packSize,
    line.quantity,
    line.freeQuantity,
    line.unitPrice,
    line.taxableAmount,
    line.gstPercent,
    line.gstAmount,
    line.lineTotal,
    line.visitStatus,
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\n');
}




