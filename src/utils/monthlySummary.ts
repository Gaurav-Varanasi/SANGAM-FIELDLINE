import { Dealer, HQ, Product, UserProfile, Visit, VisitStatus } from '../types';
import {
  calculateVisitDurationMinutes,
  formatCurrency,
  formatTime12h,
  getLocalTodayIso,
} from './visitLogic';

export interface MonthlySummaryFilter {
  month: string; // YYYY-MM
  salespersonId: string; // 'all' or user uid
  hqId: string; // 'all' or hq id
}

export interface MonthlySalespersonRow {
  salespersonId: string;
  salespersonName: string;
  hqName: string;
  totalVisits: number;
  completedVisits: number;
  cancelledVisits: number;
  uniqueDealersVisited: number;
  orderCount: number;
  totalUnits: number;
  completedRevenue: number;
  pendingOrderValue: number;
  completionRatePct: number;
}

export interface MonthlyDealerRow {
  dealerId: string;
  dealerCode: string;
  dealerName: string;
  routeName: string;
  hqName: string;
  salespersonName: string;
  totalVisits: number;
  completedVisits: number;
  orderCount: number;
  totalUnits: number;
  completedRevenue: number;
  pendingOrderValue: number;
  lastVisitDate: string;
  itemsSummary: string;
}

export interface MonthlyItemRow {
  productId: string;
  productCode: string;
  productName: string;
  packSize: string;
  partyCount: number;
  orderCount: number;
  totalQuantity: number;
  totalAmount: number;
}

export type ReportPeriodType = 'daily' | 'monthly';

export interface MonthlyVisitRow {
  visitId: string;
  date: string;
  scheduledTime: string;
  checkInTime: string;
  checkOutTime: string;
  dealerCode: string;
  dealerName: string;
  routeName: string;
  hqName: string;
  salespersonName: string;
  status: VisitStatus;
  purpose: string;
  durationMinutes: number | null;
  itemsSummary: string;
  orderValue: number;
}

export interface MonthlySummaryReport {
  periodType: ReportPeriodType;
  periodKey: string; // YYYY-MM-DD for daily, YYYY-MM for monthly
  periodLabel: string; // e.g., "Thu, 10 Dec 2026" or "December 2026"
  monthKey: string;
  monthLabel: string;
  dateRangeLabel: string;
  scopeLabel: string;
  isPersonalSummary: boolean;
  totalVisits: number; // active (non-cancelled) visits
  completedVisits: number;
  inProgressVisits: number;
  scheduledVisits: number;
  cancelledVisits: number;
  completionRatePct: number;
  uniqueDealersVisited: number;
  totalDealersInScope: number;
  dealerCoveragePct: number;
  orderGeneratingVisits: number;
  completedRevenue: number;
  pendingOrderValue: number;
  combinedOrderValue: number;
  avgOrderValue: number;
  totalItemUnits: number;
  totalOrderLines: number;
  avgVisitDurationMinutes: number | null;
  salespersonRows: MonthlySalespersonRow[];
  dealerRows: MonthlyDealerRow[];
  itemRows: MonthlyItemRow[];
  visitRows: MonthlyVisitRow[];
}

export interface BuildMonthlySummaryParams {
  month: string;
  isAdmin?: boolean;
  currentUserId?: string;
  allowedUserIds?: string[];
  salespersonId?: string;
  hqId?: string;
  visits: Visit[];
  dealers: Dealer[];
  hqs: HQ[];
  users: UserProfile[];
  products: Product[];
}

export interface BuildDailySummaryParams {
  date: string; // YYYY-MM-DD
  isAdmin?: boolean;
  currentUserId?: string;
  allowedUserIds?: string[];
  salespersonId?: string;
  hqId?: string;
  visits: Visit[];
  dealers: Dealer[];
  hqs: HQ[];
  users: UserProfile[];
  products: Product[];
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTH_NAMES = [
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

const SHORT_WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function isValidMonthKey(monthKey: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return false;
  const monthNum = Number(monthKey.slice(5, 7));
  return monthNum >= 1 && monthNum <= 12;
}

export function isValidDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const year = Number(dateKey.slice(0, 4));
  const monthNum = Number(dateKey.slice(5, 7));
  const dayNum = Number(dateKey.slice(8, 10));
  if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return false;
  const d = new Date(Date.UTC(year, monthNum - 1, dayNum));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === monthNum - 1 &&
    d.getUTCDate() === dayNum
  );
}

export function formatMonthYearLabel(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const year = Number(monthKey.slice(0, 4));
  const monthIdx = Number(monthKey.slice(5, 7)) - 1;
  return `${MONTH_NAMES[monthIdx]} ${year}`;
}

export function formatMonthDateRange(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const year = Number(monthKey.slice(0, 4));
  const monthIdx = Number(monthKey.slice(5, 7)) - 1;
  const lastDay = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  const shortMonth = SHORT_MONTH_NAMES[monthIdx];
  return `01 ${shortMonth} ${year} – ${String(lastDay).padStart(2, '0')} ${shortMonth} ${year}`;
}

export function formatFullDateLabel(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const year = Number(dateKey.slice(0, 4));
  const monthIdx = Number(dateKey.slice(5, 7)) - 1;
  const dayNum = Number(dateKey.slice(8, 10));
  const utc = new Date(Date.UTC(year, monthIdx, dayNum));
  const weekday = SHORT_WEEKDAY_NAMES[utc.getUTCDay()];
  return `${weekday}, ${String(dayNum).padStart(2, '0')} ${SHORT_MONTH_NAMES[monthIdx]} ${year}`;
}

export function formatCompactDateLabel(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const year = Number(dateKey.slice(0, 4));
  const monthIdx = Number(dateKey.slice(5, 7)) - 1;
  const dayNum = Number(dateKey.slice(8, 10));
  return `${String(dayNum).padStart(2, '0')} ${SHORT_MONTH_NAMES[monthIdx]} ${year}`;
}

export function shiftIsoDate(dateKey: string, deltaDays: number): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const year = Number(dateKey.slice(0, 4));
  const monthIdx = Number(dateKey.slice(5, 7)) - 1;
  const dayNum = Number(dateKey.slice(8, 10));
  const utc = new Date(Date.UTC(year, monthIdx, dayNum + deltaDays));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getAvailableSummaryMonths(
  visits: Visit[],
  todayIso: string
): string[] {
  const set = new Set<string>();
  const currentMonth = todayIso.slice(0, 7);
  if (isValidMonthKey(currentMonth)) {
    set.add(currentMonth);
  }
  for (const v of visits) {
    const key = v.date?.slice(0, 7) ?? '';
    if (isValidMonthKey(key)) {
      set.add(key);
    }
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function getAvailableSummaryDates(
  visits: Visit[],
  todayIso: string
): string[] {
  const set = new Set<string>();
  if (isValidDateKey(todayIso)) {
    set.add(todayIso);
  }
  for (const v of visits) {
    const key = v.date ?? '';
    if (isValidDateKey(key)) {
      set.add(key);
    }
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

/**
 * Formats INR currency using ASCII "Rs." prefix with Indian en-IN grouping.
 * Built-in PDF fonts (Helvetica) lack the Unicode Rupee glyph (U+20B9),
 * so PDF output uses Rs. to guarantee clean rendering without broken glyphs.
 */
export function formatPdfCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasFraction = Math.abs(safe % 1) > 0.001;
  const formatted = safe.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `Rs. ${formatted}`;
}

export function buildMonthlySummaryFilename(
  monthKey: string,
  ext: 'csv' | 'pdf'
): string {
  const cleanMonth = isValidMonthKey(monthKey) ? monthKey : 'summary';
  return `sangam-monthly-summary-${cleanMonth}.${ext}`;
}

export function buildDailySummaryFilename(
  dateKey: string,
  ext: 'csv' | 'pdf'
): string {
  const cleanDate = isValidDateKey(dateKey) ? dateKey : 'daily';
  return `sangam-daily-report-${cleanDate}.${ext}`;
}

export function buildReportFilename(
  report: MonthlySummaryReport,
  ext: 'csv' | 'pdf'
): string {
  return report.periodType === 'daily'
    ? buildDailySummaryFilename(report.periodKey, ext)
    : buildMonthlySummaryFilename(report.monthKey, ext);
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

interface InternalPeriodSummaryParams {
  periodType: ReportPeriodType;
  periodKey: string;
  isAdmin?: boolean;
  currentUserId?: string;
  allowedUserIds?: string[];
  salespersonId?: string;
  hqId?: string;
  visits: Visit[];
  dealers: Dealer[];
  hqs: HQ[];
  users: UserProfile[];
  products: Product[];
}

function buildPeriodSummary({
  periodType,
  periodKey,
  isAdmin = true,
  currentUserId,
  allowedUserIds,
  salespersonId = 'all',
  hqId = 'all',
  visits,
  dealers,
  hqs,
  users,
  products,
}: InternalPeriodSummaryParams): MonthlySummaryReport {
  const fallbackToday = getLocalTodayIso();
  const resolvedPeriodKey =
    periodType === 'daily'
      ? isValidDateKey(periodKey)
        ? periodKey
        : fallbackToday
      : isValidMonthKey(periodKey)
        ? periodKey
        : fallbackToday.slice(0, 7);
  const monthKey = resolvedPeriodKey.slice(0, 7);
  const periodLabel =
    periodType === 'daily'
      ? formatFullDateLabel(resolvedPeriodKey)
      : formatMonthYearLabel(monthKey);
  const dateRangeLabel =
    periodType === 'daily'
      ? formatCompactDateLabel(resolvedPeriodKey)
      : formatMonthDateRange(monthKey);

  // Determine hierarchical scope for non-admins:
  // - MR (or manager without subordinates): strictly locked to currentUserId (personal summary)
  // - ASM / ZSM with subordinates: locked to [self, ...subordinates] (team summary)
  const normalizedAllowedIds = !isAdmin
    ? Array.from(
        new Set(
          [
            ...(Array.isArray(allowedUserIds) ? allowedUserIds : []),
            ...(currentUserId ? [currentUserId] : []),
          ].filter(Boolean)
        )
      )
    : [];
  const hasTeamScope = !isAdmin && normalizedAllowedIds.length > 1;
  const isPersonalSummary = !isAdmin && !hasTeamScope;
  const allowedUidSet = !isAdmin
    ? new Set(
        normalizedAllowedIds.length > 0
          ? normalizedAllowedIds
          : [currentUserId || '__unassigned_salesperson__']
      )
    : null;

  const effectiveSalespersonId = isPersonalSummary
    ? currentUserId || '__unassigned_salesperson__'
    : hasTeamScope
      ? salespersonId !== 'all' && allowedUidSet?.has(salespersonId)
        ? salespersonId
        : 'all'
      : salespersonId;
  const effectiveHqId = isPersonalSummary ? 'all' : hqId;

  const dealersById = new Map(dealers.map((d) => [d.id, d]));
  const usersById = new Map(users.map((u) => [u.uid, u]));
  const hqsById = new Map(hqs.map((h) => [h.id, h]));
  const productsById = new Map(products.map((p) => [p.id, p]));

  const resolveVisitHqId = (visit: Visit): string => {
    const dealer = dealersById.get(visit.dealerId);
    if (dealer?.hqId) return dealer.hqId;
    const owner = usersById.get(visit.ownerId);
    return owner?.hqId ?? '';
  };

  const resolveVisitHqName = (visit: Visit): string => {
    const dealer = dealersById.get(visit.dealerId);
    if (dealer?.hqName) return dealer.hqName;
    const owner = usersById.get(visit.ownerId);
    if (owner?.hqName) return owner.hqName;
    const hq = hqsById.get(resolveVisitHqId(visit));
    return hq?.name || 'Unassigned HQ';
  };

  const resolveSalespersonName = (ownerId: string): string => {
    const user = usersById.get(ownerId);
    return user?.displayName || user?.email || 'Salesperson';
  };

  // Scope dealers for coverage calculation
  const scopedDealers = dealers.filter((dealer) => {
    if (allowedUidSet && !allowedUidSet.has(dealer.ownerId)) {
      return false;
    }
    if (effectiveSalespersonId !== 'all' && dealer.ownerId !== effectiveSalespersonId) {
      return false;
    }
    if (effectiveHqId !== 'all' && dealer.hqId !== effectiveHqId) return false;
    return true;
  });

  // Filter visits for the target period (exact date for daily, YYYY-MM prefix for monthly) & scope
  const monthVisits = visits
    .filter((visit) => {
      const matchesPeriod =
        periodType === 'daily'
          ? visit.date === resolvedPeriodKey
          : visit.date.startsWith(monthKey);
      if (!matchesPeriod) return false;
      if (allowedUidSet && !allowedUidSet.has(visit.ownerId)) {
        return false;
      }
      if (effectiveSalespersonId !== 'all' && visit.ownerId !== effectiveSalespersonId) {
        return false;
      }
      if (effectiveHqId !== 'all' && resolveVisitHqId(visit) !== effectiveHqId) {
        return false;
      }
      return true;
    })
    .sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : a.scheduledTime.localeCompare(b.scheduledTime)
    );

  // Scope label for report headers
  const scopeParts: string[] = [];
  if (isPersonalSummary) {
    const selfProfile = currentUserId ? usersById.get(currentUserId) : undefined;
    scopeParts.push(`Salesperson: ${resolveSalespersonName(effectiveSalespersonId)}`);
    if (selfProfile?.hqName) {
      scopeParts.push(`HQ: ${selfProfile.hqName}`);
    }
  } else if (hasTeamScope) {
    if (effectiveSalespersonId !== 'all') {
      scopeParts.push(`Salesperson: ${resolveSalespersonName(effectiveSalespersonId)}`);
    } else {
      const subordinateCount = Math.max(
        1,
        normalizedAllowedIds.length -
          (currentUserId && allowedUidSet?.has(currentUserId) ? 1 : 0)
      );
      scopeParts.push(
        `My Team (Self + ${subordinateCount} Subordinate${subordinateCount === 1 ? '' : 's'})`
      );
    }
    if (effectiveHqId !== 'all') {
      const hq = hqsById.get(effectiveHqId);
      scopeParts.push(`HQ: ${hq ? `${hq.name} (${hq.code})` : effectiveHqId}`);
    }
  } else {
    if (effectiveSalespersonId !== 'all') {
      scopeParts.push(`Salesperson: ${resolveSalespersonName(effectiveSalespersonId)}`);
    } else {
      scopeParts.push('All Salespeople');
    }
    if (effectiveHqId !== 'all') {
      const hq = hqsById.get(effectiveHqId);
      scopeParts.push(`HQ: ${hq ? `${hq.name} (${hq.code})` : effectiveHqId}`);
    } else {
      scopeParts.push('All HQs');
    }
  }

  let completedVisits = 0;
  let inProgressVisits = 0;
  let scheduledVisits = 0;
  let cancelledVisits = 0;
  let completedRevenue = 0;
  let pendingOrderValue = 0;
  let orderGeneratingVisits = 0;
  let totalItemUnits = 0;
  let totalOrderLines = 0;
  let durationSum = 0;
  let durationCount = 0;

  const visitedDealerIds = new Set<string>();

  const repAccum = new Map<
    string,
    {
      salespersonId: string;
      salespersonName: string;
      hqName: string;
      totalVisits: number;
      completedVisits: number;
      cancelledVisits: number;
      dealerIds: Set<string>;
      orderCount: number;
      totalUnits: number;
      completedRevenue: number;
      pendingOrderValue: number;
    }
  >();

  const dealerAccum = new Map<
    string,
    {
      dealerId: string;
      dealerCode: string;
      dealerName: string;
      routeName: string;
      hqName: string;
      salespersonName: string;
      totalVisits: number;
      completedVisits: number;
      orderCount: number;
      totalUnits: number;
      completedRevenue: number;
      pendingOrderValue: number;
      lastVisitDate: string;
      itemQtyByName: Map<string, number>;
    }
  >();

  const itemAccum = new Map<
    string,
    {
      productId: string;
      productCode: string;
      productName: string;
      packSize: string;
      partyIds: Set<string>;
      visitIds: Set<string>;
      totalQuantity: number;
      totalAmount: number;
    }
  >();

  const visitRows: MonthlyVisitRow[] = [];

  for (const visit of monthVisits) {
    const dealer = dealersById.get(visit.dealerId);
    const dealerCode = dealer?.code || '—';
    const dealerName = dealer?.name || 'Unknown Dealer';
    const routeName = dealer?.routeName || 'Unassigned Route';
    const hqName = resolveVisitHqName(visit);
    const salespersonName = resolveSalespersonName(visit.ownerId);
    const orderVal = Number.isFinite(visit.orderValue) ? visit.orderValue : 0;
    const duration = calculateVisitDurationMinutes(visit.checkInTime, visit.checkOutTime);
    const orderItems = Array.isArray(visit.orderItems) ? visit.orderItems : [];

    const itemsSummary =
      orderItems.length > 0
        ? orderItems
            .map((item) => `${item.productName} ×${item.quantity}`)
            .join(', ')
        : orderVal > 0
          ? 'Lump-sum order'
          : '—';

    visitRows.push({
      visitId: visit.id,
      date: visit.date,
      scheduledTime: visit.scheduledTime,
      checkInTime: visit.checkInTime || '',
      checkOutTime: visit.checkOutTime || '',
      dealerCode,
      dealerName,
      routeName,
      hqName,
      salespersonName,
      status: visit.status,
      purpose: visit.purpose,
      durationMinutes: duration,
      itemsSummary,
      orderValue: roundMoney(orderVal),
    });

    // Salesperson bucket
    const existingRep = repAccum.get(visit.ownerId);
    const repBucket =
      existingRep ??
      {
        salespersonId: visit.ownerId,
        salespersonName,
        hqName: usersById.get(visit.ownerId)?.hqName || hqName,
        totalVisits: 0,
        completedVisits: 0,
        cancelledVisits: 0,
        dealerIds: new Set<string>(),
        orderCount: 0,
        totalUnits: 0,
        completedRevenue: 0,
        pendingOrderValue: 0,
      };
    if (!existingRep) {
      repAccum.set(visit.ownerId, repBucket);
    }

    if (visit.status === 'Cancelled') {
      cancelledVisits += 1;
      repBucket.cancelledVisits += 1;
      continue;
    }

    // Active (non-cancelled) visit metrics
    visitedDealerIds.add(visit.dealerId);
    repBucket.totalVisits += 1;
    repBucket.dealerIds.add(visit.dealerId);

    if (visit.status === 'Completed') {
      completedVisits += 1;
      completedRevenue += orderVal;
      repBucket.completedVisits += 1;
      repBucket.completedRevenue += orderVal;
    } else if (visit.status === 'In Progress') {
      inProgressVisits += 1;
      pendingOrderValue += orderVal;
      repBucket.pendingOrderValue += orderVal;
    } else {
      scheduledVisits += 1;
      pendingOrderValue += orderVal;
      repBucket.pendingOrderValue += orderVal;
    }

    if (orderVal > 0) {
      orderGeneratingVisits += 1;
      repBucket.orderCount += 1;
    }

    if (duration !== null) {
      durationSum += duration;
      durationCount += 1;
    }

    // Dealer bucket
    const existingDealer = dealerAccum.get(visit.dealerId);
    const dealerBucket =
      existingDealer ??
      {
        dealerId: visit.dealerId,
        dealerCode,
        dealerName,
        routeName,
        hqName,
        salespersonName,
        totalVisits: 0,
        completedVisits: 0,
        orderCount: 0,
        totalUnits: 0,
        completedRevenue: 0,
        pendingOrderValue: 0,
        lastVisitDate: visit.date,
        itemQtyByName: new Map<string, number>(),
      };
    if (!existingDealer) {
      dealerAccum.set(visit.dealerId, dealerBucket);
    }

    dealerBucket.totalVisits += 1;
    if (visit.status === 'Completed') {
      dealerBucket.completedVisits += 1;
      dealerBucket.completedRevenue += orderVal;
    } else {
      dealerBucket.pendingOrderValue += orderVal;
    }
    if (orderVal > 0) {
      dealerBucket.orderCount += 1;
    }
    if (visit.date > dealerBucket.lastVisitDate) {
      dealerBucket.lastVisitDate = visit.date;
    }

    // Itemized product lines
    for (const line of orderItems) {
      if (!line.productId || line.quantity <= 0) continue;
      const catalogProduct = productsById.get(line.productId);
      const productCode = line.productCode || catalogProduct?.code || '—';
      const productName = line.productName || catalogProduct?.name || 'Product';
      const packSize = line.packSize || catalogProduct?.packSize || '';
      const lineTotal = roundMoney(
        Number.isFinite(line.lineTotal) ? line.lineTotal : line.quantity * line.unitPrice
      );

      totalItemUnits += line.quantity;
      totalOrderLines += 1;
      repBucket.totalUnits += line.quantity;
      dealerBucket.totalUnits += line.quantity;

      dealerBucket.itemQtyByName.set(
        productName,
        (dealerBucket.itemQtyByName.get(productName) ?? 0) + line.quantity
      );

      const existingItem = itemAccum.get(line.productId);
      if (existingItem) {
        existingItem.partyIds.add(visit.dealerId);
        existingItem.visitIds.add(visit.id);
        existingItem.totalQuantity += line.quantity;
        existingItem.totalAmount = roundMoney(existingItem.totalAmount + lineTotal);
      } else {
        itemAccum.set(line.productId, {
          productId: line.productId,
          productCode,
          productName,
          packSize,
          partyIds: new Set([visit.dealerId]),
          visitIds: new Set([visit.id]),
          totalQuantity: line.quantity,
          totalAmount: lineTotal,
        });
      }
    }
  }

  const totalVisits = completedVisits + inProgressVisits + scheduledVisits;
  const completionRatePct =
    totalVisits > 0 ? Math.round((completedVisits / totalVisits) * 100) : 0;
  const totalDealersInScope = scopedDealers.length;
  const dealerCoveragePct =
    totalDealersInScope > 0
      ? Math.min(100, Math.round((visitedDealerIds.size / totalDealersInScope) * 100))
      : 0;
  const roundedCompletedRevenue = roundMoney(completedRevenue);
  const roundedPendingOrderValue = roundMoney(pendingOrderValue);
  const combinedOrderValue = roundMoney(roundedCompletedRevenue + roundedPendingOrderValue);
  const avgOrderValue =
    orderGeneratingVisits > 0
      ? roundMoney(combinedOrderValue / orderGeneratingVisits)
      : 0;
  const avgVisitDurationMinutes =
    durationCount > 0 ? Math.round(durationSum / durationCount) : null;

  const salespersonRows: MonthlySalespersonRow[] = Array.from(repAccum.values())
    .map((r) => ({
      salespersonId: r.salespersonId,
      salespersonName: r.salespersonName,
      hqName: r.hqName,
      totalVisits: r.totalVisits,
      completedVisits: r.completedVisits,
      cancelledVisits: r.cancelledVisits,
      uniqueDealersVisited: r.dealerIds.size,
      orderCount: r.orderCount,
      totalUnits: r.totalUnits,
      completedRevenue: roundMoney(r.completedRevenue),
      pendingOrderValue: roundMoney(r.pendingOrderValue),
      completionRatePct:
        r.totalVisits > 0 ? Math.round((r.completedVisits / r.totalVisits) * 100) : 0,
    }))
    .sort((a, b) =>
      b.completedRevenue !== a.completedRevenue
        ? b.completedRevenue - a.completedRevenue
        : b.completedVisits !== a.completedVisits
          ? b.completedVisits - a.completedVisits
          : a.salespersonName.localeCompare(b.salespersonName)
    );

  const dealerRows: MonthlyDealerRow[] = Array.from(dealerAccum.values())
    .map((d) => {
      const itemsEntries = Array.from(d.itemQtyByName.entries()).sort(
        (a, b) => b[1] - a[1]
      );
      const itemsSummary =
        itemsEntries.length > 0
          ? itemsEntries.map(([name, qty]) => `${name} ×${qty}`).join(', ')
          : d.completedRevenue + d.pendingOrderValue > 0
            ? 'Lump-sum order'
            : '—';

      return {
        dealerId: d.dealerId,
        dealerCode: d.dealerCode,
        dealerName: d.dealerName,
        routeName: d.routeName,
        hqName: d.hqName,
        salespersonName: d.salespersonName,
        totalVisits: d.totalVisits,
        completedVisits: d.completedVisits,
        orderCount: d.orderCount,
        totalUnits: d.totalUnits,
        completedRevenue: roundMoney(d.completedRevenue),
        pendingOrderValue: roundMoney(d.pendingOrderValue),
        lastVisitDate: d.lastVisitDate,
        itemsSummary,
      };
    })
    .sort((a, b) =>
      b.completedRevenue !== a.completedRevenue
        ? b.completedRevenue - a.completedRevenue
        : b.totalVisits !== a.totalVisits
          ? b.totalVisits - a.totalVisits
          : a.dealerName.localeCompare(b.dealerName)
    );

  const itemRows: MonthlyItemRow[] = Array.from(itemAccum.values())
    .map((item) => ({
      productId: item.productId,
      productCode: item.productCode,
      productName: item.productName,
      packSize: item.packSize,
      partyCount: item.partyIds.size,
      orderCount: item.visitIds.size,
      totalQuantity: item.totalQuantity,
      totalAmount: roundMoney(item.totalAmount),
    }))
    .sort((a, b) =>
      b.totalAmount !== a.totalAmount
        ? b.totalAmount - a.totalAmount
        : b.totalQuantity !== a.totalQuantity
          ? b.totalQuantity - a.totalQuantity
          : a.productName.localeCompare(b.productName)
    );

  return {
    periodType,
    periodKey: resolvedPeriodKey,
    periodLabel,
    monthKey,
    monthLabel: periodType === 'daily' ? periodLabel : formatMonthYearLabel(monthKey),
    dateRangeLabel,
    scopeLabel: scopeParts.join(' · '),
    isPersonalSummary,
    totalVisits,
    completedVisits,
    inProgressVisits,
    scheduledVisits,
    cancelledVisits,
    completionRatePct,
    uniqueDealersVisited: visitedDealerIds.size,
    totalDealersInScope,
    dealerCoveragePct,
    orderGeneratingVisits,
    completedRevenue: roundedCompletedRevenue,
    pendingOrderValue: roundedPendingOrderValue,
    combinedOrderValue,
    avgOrderValue,
    totalItemUnits,
    totalOrderLines,
    avgVisitDurationMinutes,
    salespersonRows,
    dealerRows,
    itemRows,
    visitRows,
  };
}

export function buildMonthlySummary(
  params: BuildMonthlySummaryParams
): MonthlySummaryReport {
  return buildPeriodSummary({
    periodType: 'monthly',
    periodKey: params.month,
    isAdmin: params.isAdmin,
    currentUserId: params.currentUserId,
    allowedUserIds: params.allowedUserIds,
    salespersonId: params.salespersonId,
    hqId: params.hqId,
    visits: params.visits,
    dealers: params.dealers,
    hqs: params.hqs,
    users: params.users,
    products: params.products,
  });
}

export function buildDailySummary(
  params: BuildDailySummaryParams
): MonthlySummaryReport {
  return buildPeriodSummary({
    periodType: 'daily',
    periodKey: params.date,
    isAdmin: params.isAdmin,
    currentUserId: params.currentUserId,
    allowedUserIds: params.allowedUserIds,
    salespersonId: params.salespersonId,
    hqId: params.hqId,
    visits: params.visits,
    dealers: params.dealers,
    hqs: params.hqs,
    users: params.users,
    products: params.products,
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  return `"${raw.replace(/"/g, '""')}"`;
}

function csvLine(values: Array<string | number | null | undefined>): string {
  return values.map(escapeCsvCell).join(',');
}

export function formatMonthlySummaryCsv(
  report: MonthlySummaryReport,
  companyName: string,
  companyAddress: string
): string {
  const lines: string[] = [];
  const isDaily = report.periodType === 'daily';

  lines.push(
    csvLine([
      isDaily
        ? `${companyName} — Daily Visits & Orders Report`
        : `${companyName} — Monthly Summary Report`,
    ])
  );
  lines.push(csvLine(['Address', companyAddress]));
  lines.push(
    isDaily
      ? csvLine(['Date', report.periodLabel, 'ISO Date', report.periodKey])
      : csvLine(['Month', report.monthLabel, 'Date Range', report.dateRangeLabel])
  );
  lines.push(csvLine(['Scope', report.scopeLabel]));
  lines.push('');

  // Section 1: KPI Summary
  lines.push(csvLine(['EXECUTIVE SUMMARY']));
  lines.push(csvLine(['Metric', 'Value']));
  lines.push(csvLine(['Active Visits (Excl. Cancelled)', report.totalVisits]));
  lines.push(csvLine(['Completed Visits', report.completedVisits]));
  lines.push(csvLine(['In Progress Visits', report.inProgressVisits]));
  lines.push(csvLine(['Scheduled Visits', report.scheduledVisits]));
  lines.push(csvLine(['Cancelled Visits', report.cancelledVisits]));
  lines.push(csvLine(['Completion Rate', `${report.completionRatePct}%`]));
  lines.push(
    csvLine([
      'Unique Dealers Visited',
      `${report.uniqueDealersVisited} / ${report.totalDealersInScope} (${report.dealerCoveragePct}%)`,
    ])
  );
  lines.push(csvLine(['Orders Recorded (Visits with Orders)', report.orderGeneratingVisits]));
  lines.push(csvLine(['Itemized Units Ordered', report.totalItemUnits]));
  lines.push(csvLine(['Completed Revenue (INR)', report.completedRevenue]));
  lines.push(csvLine(['Completed Revenue Formatted', formatCurrency(report.completedRevenue)]));
  if (report.pendingOrderValue > 0) {
    lines.push(csvLine(['Pending / In-Progress Order Value (INR)', report.pendingOrderValue]));
    lines.push(csvLine(['Combined Order Value (INR)', report.combinedOrderValue]));
  }
  lines.push(csvLine(['Average Order Value (INR)', report.avgOrderValue]));
  if (report.avgVisitDurationMinutes !== null) {
    lines.push(csvLine(['Average Visit Duration (mins)', report.avgVisitDurationMinutes]));
  }
  lines.push('');

  // Section 2: Salesperson Breakdown (Admin team reports only)
  if (!report.isPersonalSummary) {
    lines.push(csvLine(['SALESPERSON PERFORMANCE']));
    lines.push(
      csvLine([
        'Salesperson',
        'HQ',
        'Active Visits',
        'Completed Visits',
        'Completion %',
        'Dealers Visited',
        'Orders',
        'Units Sold',
        'Completed Revenue (INR)',
        'Pending Orders (INR)',
      ])
    );
    for (const rep of report.salespersonRows) {
      lines.push(
        csvLine([
          rep.salespersonName,
          rep.hqName,
          rep.totalVisits,
          rep.completedVisits,
          `${rep.completionRatePct}%`,
          rep.uniqueDealersVisited,
          rep.orderCount,
          rep.totalUnits,
          rep.completedRevenue,
          rep.pendingOrderValue,
        ])
      );
    }
    lines.push('');
  }

  // Section 3: Dealer (Party)-Wise Summary
  lines.push(csvLine(['DEALER (PARTY)-WISE SUMMARY']));
  lines.push(
    csvLine(
      report.isPersonalSummary
        ? [
            'Dealer Code',
            'Dealer Name',
            'Route',
            'HQ',
            'Visits',
            'Completed',
            'Orders',
            'Units',
            'Completed Revenue (INR)',
            'Pending Orders (INR)',
            'Last Visit Date',
            'Items Ordered',
          ]
        : [
            'Dealer Code',
            'Dealer Name',
            'Route',
            'HQ',
            'Salesperson',
            'Visits',
            'Completed',
            'Orders',
            'Units',
            'Completed Revenue (INR)',
            'Pending Orders (INR)',
            'Last Visit Date',
            'Items Ordered',
          ]
    )
  );
  for (const d of report.dealerRows) {
    lines.push(
      csvLine(
        report.isPersonalSummary
          ? [
              d.dealerCode,
              d.dealerName,
              d.routeName,
              d.hqName,
              d.totalVisits,
              d.completedVisits,
              d.orderCount,
              d.totalUnits,
              d.completedRevenue,
              d.pendingOrderValue,
              d.lastVisitDate,
              d.itemsSummary,
            ]
          : [
              d.dealerCode,
              d.dealerName,
              d.routeName,
              d.hqName,
              d.salespersonName,
              d.totalVisits,
              d.completedVisits,
              d.orderCount,
              d.totalUnits,
              d.completedRevenue,
              d.pendingOrderValue,
              d.lastVisitDate,
              d.itemsSummary,
            ]
      )
    );
  }
  lines.push('');

  // Section 4: Product (Item)-Wise Summary
  lines.push(csvLine(['PRODUCT (ITEM)-WISE ORDERS']));
  lines.push(
    csvLine([
      'Product Code',
      'Product Name',
      'Pack Size',
      'Parties Ordering',
      'Orders',
      'Total Qty',
      'Total Value (INR)',
    ])
  );
  for (const item of report.itemRows) {
    lines.push(
      csvLine([
        item.productCode,
        item.productName,
        item.packSize,
        item.partyCount,
        item.orderCount,
        item.totalQuantity,
        item.totalAmount,
      ])
    );
  }
  lines.push('');

  // Section 5: Detailed Visit & Order Ledger
  lines.push(csvLine(['DETAILED VISIT & ORDER LOG']));
  lines.push(
    csvLine(
      report.isPersonalSummary
        ? [
            'Date',
            'Scheduled Time',
            'Dealer Code',
            'Dealer Name',
            'Route',
            'HQ',
            'Status',
            'Purpose',
            'Duration (mins)',
            'Items',
            'Order Value (INR)',
          ]
        : [
            'Date',
            'Scheduled Time',
            'Dealer Code',
            'Dealer Name',
            'Route',
            'HQ',
            'Salesperson',
            'Status',
            'Purpose',
            'Duration (mins)',
            'Items',
            'Order Value (INR)',
          ]
    )
  );
  for (const v of report.visitRows) {
    lines.push(
      csvLine(
        report.isPersonalSummary
          ? [
              v.date,
              formatTime12h(v.scheduledTime),
              v.dealerCode,
              v.dealerName,
              v.routeName,
              v.hqName,
              v.status,
              v.purpose,
              v.durationMinutes ?? '',
              v.itemsSummary,
              v.orderValue,
            ]
          : [
              v.date,
              formatTime12h(v.scheduledTime),
              v.dealerCode,
              v.dealerName,
              v.routeName,
              v.hqName,
              v.salespersonName,
              v.status,
              v.purpose,
              v.durationMinutes ?? '',
              v.itemsSummary,
              v.orderValue,
            ]
      )
    );
  }

  // Prepend UTF-8 BOM so Excel parses Unicode characters cleanly
  return `\uFEFF${lines.join('\r\n')}`;
}
