import {
  Dealer,
  HQ,
  Product,
  ProductCategory,
  Route,
  UserProfile,
  Visit,
  VisitPurpose,
  VisitStatus,
} from '../types';
import {
  calculateVisitDurationMinutes,
  formatCurrency,
  getLocalTodayIso,
  roundMoney,
} from './visitLogic';
import {
  formatCompactDateLabel,
  formatFullDateLabel,
  formatMonthDateRange,
  formatMonthYearLabel,
  isValidDateKey,
  isValidMonthKey,
} from './monthlySummary';
import { formatRoleBadge, getSubordinateIds } from './roleHierarchy';
import { ReportTabType } from './reportsEngine';

export type TeamScopeMode = 'all' | 'self' | 'subordinates';

export interface ReportSubMenuItem {
  id: ReportTabType;
  label: string;
  shortLabel: string;
  description: string;
}

export const REPORT_SUBMENU_ITEMS: ReportSubMenuItem[] = [
  {
    id: 'daily',
    label: 'Daily Report',
    shortLabel: 'Daily Report',
    description: 'User-wise visit detail, orders detail, and products sold',
  },
  {
    id: 'monthly',
    label: 'Monthly Summary',
    shortLabel: 'Monthly Summary',
    description: 'User-wise & subordinates monthly performance breakdown',
  },
  {
    id: 'party',
    label: 'Party Wise',
    shortLabel: 'Party Wise',
    description: 'Dealer-wise visit coverage, orders, and revenue',
  },
  {
    id: 'route',
    label: 'Route Wise',
    shortLabel: 'Route Wise',
    description: 'Beat coverage, visits, and revenue by route',
  },
  {
    id: 'product',
    label: 'Product Wise',
    shortLabel: 'Product Wise',
    description: 'Item-wise quantities sold, parties, and revenue',
  },
];

export function getReportSubMenuItem(id: ReportTabType): ReportSubMenuItem {
  return (
    REPORT_SUBMENU_ITEMS.find((item) => item.id === id) ?? REPORT_SUBMENU_ITEMS[0]
  );
}

// ============================================================================
// Shared Scope Resolution
// ============================================================================

interface ResolvedUserReportScope {
  authorizedUsers: UserProfile[];
  targetUsers: UserProfile[];
  targetUidSet: Set<string>;
  subordinateUidSet: Set<string>;
  directSubordinateUidSet: Set<string>;
  effectiveScopeMode: TeamScopeMode;
  effectiveUserId: string;
  effectiveHqId: string;
  isPersonalOnly: boolean;
  subordinateCount: number;
  scopeLabel: string;
}

function sortHierarchyUsers(
  users: UserProfile[],
  currentUserId?: string
): UserProfile[] {
  const rank = (role: UserProfile['role']): number => {
    const badge = formatRoleBadge(role);
    if (badge === 'ADMIN') return 0;
    if (badge === 'ZSM') return 1;
    if (badge === 'ASM') return 2;
    return 3;
  };
  return [...users].sort((a, b) => {
    if (a.uid === currentUserId) return -1;
    if (b.uid === currentUserId) return 1;
    const rDiff = rank(a.role) - rank(b.role);
    if (rDiff !== 0) return rDiff;
    return (a.displayName || a.email || '').localeCompare(
      b.displayName || b.email || ''
    );
  });
}

function resolveUserReportScope(params: {
  isAdmin: boolean;
  currentUserId: string;
  allowedUserIds?: string[];
  scopeMode?: TeamScopeMode;
  selectedUserId?: string;
  hqId?: string;
  users: UserProfile[];
  hqsById: Map<string, HQ>;
}): ResolvedUserReportScope {
  const {
    isAdmin,
    currentUserId,
    allowedUserIds,
    scopeMode = 'all',
    selectedUserId = 'all',
    hqId = 'all',
    users,
    hqsById,
  } = params;

  const usersById = new Map(users.map((u) => [u.uid, u]));

  let authorizedUsers: UserProfile[];
  if (isAdmin) {
    authorizedUsers = sortHierarchyUsers(users, currentUserId);
  } else {
    const allowedSet = new Set<string>(
      [
        ...(Array.isArray(allowedUserIds) ? allowedUserIds : []),
        currentUserId,
      ].filter(Boolean)
    );
    // Also add transitive subordinates from user pool if allowedUserIds wasn't passed
    if (!allowedUserIds || allowedUserIds.length === 0) {
      for (const sid of getSubordinateIds(currentUserId, users)) {
        allowedSet.add(sid);
      }
    }
    authorizedUsers = sortHierarchyUsers(
      users.filter((u) => allowedSet.has(u.uid)),
      currentUserId
    );
    // Ensure currentUserId has a fallback synthetic entry if not in users array
    if (currentUserId && !authorizedUsers.some((u) => u.uid === currentUserId)) {
      authorizedUsers.unshift({
        uid: currentUserId,
        displayName: 'You',
        email: '',
        hqId: '',
        hqName: 'Unassigned HQ',
        assignedRouteIds: [],
        role: 'MR',
      });
    }
  }

  const authorizedUidSet = new Set(authorizedUsers.map((u) => u.uid));
  const subordinateUsers = authorizedUsers.filter(
    (u) => u.uid !== currentUserId
  );
  const subordinateUidSet = new Set(subordinateUsers.map((u) => u.uid));
  const directSubordinateUidSet = new Set(
    subordinateUsers
      .filter((u) => u.managerId === currentUserId)
      .map((u) => u.uid)
  );
  const subordinateCount = subordinateUsers.length;
  const isPersonalOnly = !isAdmin && subordinateCount === 0;

  const effectiveHqId = isAdmin ? hqId : 'all';

  let effectiveScopeMode: TeamScopeMode = scopeMode;
  if (isPersonalOnly) {
    effectiveScopeMode = 'self';
  } else if (scopeMode === 'subordinates' && subordinateCount === 0) {
    effectiveScopeMode = 'all';
  }

  const effectiveUserId = isPersonalOnly
    ? currentUserId
    : selectedUserId !== 'all' && authorizedUidSet.has(selectedUserId)
      ? selectedUserId
      : 'all';

  const targetUsers = authorizedUsers.filter((u) => {
    if (effectiveUserId !== 'all' && u.uid !== effectiveUserId) return false;
    if (effectiveUserId === 'all') {
      if (effectiveScopeMode === 'self' && u.uid !== currentUserId) return false;
      if (effectiveScopeMode === 'subordinates' && u.uid === currentUserId) {
        return false;
      }
    }
    if (effectiveHqId !== 'all' && u.hqId !== effectiveHqId) return false;
    return true;
  });

  const targetUidSet = new Set(targetUsers.map((u) => u.uid));

  const resolveName = (uid: string) => {
    const u = usersById.get(uid);
    return u?.displayName || u?.email || 'Salesperson';
  };

  const scopeParts: string[] = [];
  if (effectiveUserId !== 'all') {
    const u = usersById.get(effectiveUserId);
    scopeParts.push(
      `User: ${resolveName(effectiveUserId)}${u ? ` (${formatRoleBadge(u.role)})` : ''}`
    );
    if (u?.hqName) scopeParts.push(`HQ: ${u.hqName}`);
  } else if (isPersonalOnly) {
    const self = usersById.get(currentUserId);
    scopeParts.push(`User: ${resolveName(currentUserId)}`);
    if (self?.hqName) scopeParts.push(`HQ: ${self.hqName}`);
  } else if (isAdmin) {
    if (effectiveScopeMode === 'self') {
      scopeParts.push(`Self Only (${resolveName(currentUserId)})`);
    } else if (effectiveScopeMode === 'subordinates') {
      scopeParts.push(`Field Team (${targetUsers.length} users)`);
    } else {
      scopeParts.push(`All Users (${targetUsers.length})`);
    }
    if (effectiveHqId !== 'all') {
      const hq = hqsById.get(effectiveHqId);
      scopeParts.push(`HQ: ${hq ? `${hq.name} (${hq.code})` : effectiveHqId}`);
    } else {
      scopeParts.push('All HQs');
    }
  } else {
    if (effectiveScopeMode === 'self') {
      scopeParts.push(`Self Only · ${resolveName(currentUserId)}`);
    } else if (effectiveScopeMode === 'subordinates') {
      scopeParts.push(
        `Subordinates Only (${subordinateCount} member${subordinateCount === 1 ? '' : 's'})`
      );
    } else {
      scopeParts.push(
        `Self + ${subordinateCount} Subordinate${subordinateCount === 1 ? '' : 's'}`
      );
    }
  }

  return {
    authorizedUsers,
    targetUsers,
    targetUidSet,
    subordinateUidSet,
    directSubordinateUidSet,
    effectiveScopeMode,
    effectiveUserId,
    effectiveHqId,
    isPersonalOnly,
    subordinateCount,
    scopeLabel: scopeParts.join(' · '),
  };
}

// ============================================================================
// 1. Daily Report — User Wise (Visit Detail, Orders Detail, Product Sold)
// ============================================================================

export interface DailyVisitDetailRow {
  visitId: string;
  userId: string;
  userName: string;
  userRole: string;
  dealerId: string;
  dealerCode: string;
  dealerName: string;
  city: string;
  routeName: string;
  hqName: string;
  purpose: VisitPurpose;
  status: VisitStatus;
  checkInTime: string;
  checkOutTime: string;
  durationMinutes: number | null;
  notes: string;
  outcome: string;
  itemCount: number;
  orderValue: number;
}

export interface DailyOrderDetailRow {
  visitId: string;
  userId: string;
  userName: string;
  userRole: string;
  dealerId: string;
  dealerCode: string;
  dealerName: string;
  routeName: string;
  hqName: string;
  purpose: VisitPurpose;
  status: VisitStatus;
  lineItemCount: number;
  paidUnits: number;
  freeUnits: number;
  taxableSubtotal: number;
  gstAmount: number;
  discountAmount: number;
  netOrderValue: number;
  itemsSummary: string;
}

export interface DailyProductSoldRow {
  productId: string;
  productCode: string;
  productName: string;
  category: ProductCategory | 'Other';
  packSize: string;
  partyCount: number;
  partyNames: string[];
  orderCount: number;
  paidQuantity: number;
  freeQuantity: number;
  totalQuantity: number;
  avgRate: number;
  totalValue: number;
}

export interface DailyUserSection {
  userId: string;
  displayName: string;
  employeeId: string;
  roleLabel: string;
  hqName: string;
  managerName: string;
  isSelf: boolean;
  relationship: 'Self' | 'Direct Subordinate' | 'Team Subordinate' | 'Team Member';
  dailyRouteName: string;
  totalVisits: number; // active (non-cancelled)
  completedVisits: number;
  inProgressVisits: number;
  scheduledVisits: number;
  cancelledVisits: number;
  completionRatePct: number;
  uniqueDealersVisited: number;
  orderCount: number;
  paidUnits: number;
  freeUnits: number;
  totalUnits: number;
  distinctProductsSold: number;
  completedRevenue: number;
  pendingOrderValue: number;
  combinedOrderValue: number;
  hasActivity: boolean;
  visitDetails: DailyVisitDetailRow[];
  orderDetails: DailyOrderDetailRow[];
  productsSold: DailyProductSoldRow[];
}

export interface DailyUserWiseReport {
  date: string;
  dateLabel: string;
  compactDateLabel: string;
  scopeLabel: string;
  effectiveScopeMode: TeamScopeMode;
  isPersonalOnly: boolean;
  subordinateCount: number;
  totalUsersInScope: number;
  activeUsersCount: number;
  totalVisits: number;
  completedVisits: number;
  inProgressVisits: number;
  scheduledVisits: number;
  cancelledVisits: number;
  completionRatePct: number;
  uniqueDealersVisited: number;
  totalOrders: number;
  totalPaidUnits: number;
  totalFreeUnits: number;
  totalUnits: number;
  distinctProductsSold: number;
  completedRevenue: number;
  pendingOrderValue: number;
  combinedOrderValue: number;
  userSections: DailyUserSection[];
  allVisitDetails: DailyVisitDetailRow[];
  allOrderDetails: DailyOrderDetailRow[];
  allProductsSold: DailyProductSoldRow[];
}

export interface BuildDailyUserWiseReportParams {
  date: string;
  isAdmin?: boolean;
  currentUserId: string;
  allowedUserIds?: string[];
  scopeMode?: TeamScopeMode;
  selectedUserId?: string;
  hqId?: string;
  search?: string;
  visits: Visit[];
  dealers: Dealer[];
  routes?: Route[];
  hqs: HQ[];
  users: UserProfile[];
  products: Product[];
}

function computeOrderFinancials(visit: Visit): {
  lineItemCount: number;
  paidUnits: number;
  freeUnits: number;
  taxableSubtotal: number;
  gstAmount: number;
  discountAmount: number;
  netOrderValue: number;
  itemsSummary: string;
} {
  const items = Array.isArray(visit.orderItems) ? visit.orderItems : [];
  const validItems = items.filter((l) => l.productId && l.quantity > 0);
  const netOrderValue = roundMoney(
    Number.isFinite(visit.orderValue) ? visit.orderValue : 0
  );

  let paidUnits = 0;
  let freeUnits = 0;
  let taxableSubtotal = 0;
  let gstAmount = 0;
  let grossTotal = 0;

  for (const line of validItems) {
    paidUnits += line.quantity;
    freeUnits += Number.isFinite(line.freeQuantity) ? Math.max(0, line.freeQuantity ?? 0) : 0;
    const lineTaxable = Number.isFinite(line.taxableAmount)
      ? (line.taxableAmount as number)
      : line.quantity * line.unitPrice;
    const lineGst = Number.isFinite(line.gstAmount)
      ? (line.gstAmount as number)
      : lineTaxable * ((line.gstPercent ?? 0) / 100);
    const lineTotal = Number.isFinite(line.lineTotal)
      ? line.lineTotal
      : lineTaxable + lineGst;

    taxableSubtotal += lineTaxable;
    gstAmount += lineGst;
    grossTotal += lineTotal;
  }

  let discountAmount = 0;
  if (typeof visit.discountAmount === 'number' && visit.discountAmount > 0) {
    discountAmount = roundMoney(visit.discountAmount);
  } else if (
    typeof visit.discountPercent === 'number' &&
    visit.discountPercent > 0 &&
    grossTotal > 0
  ) {
    discountAmount = roundMoney((grossTotal * visit.discountPercent) / 100);
  }

  const itemsSummary =
    validItems.length > 0
      ? validItems
          .map((item) => {
            const freeTag =
              item.freeQuantity && item.freeQuantity > 0
                ? `+${item.freeQuantity} free`
                : '';
            return `${item.productName} ×${item.quantity}${freeTag ? ` (${freeTag})` : ''}`;
          })
          .join(', ')
      : netOrderValue > 0
        ? 'Lump-sum order'
        : '—';

  return {
    lineItemCount: validItems.length,
    paidUnits,
    freeUnits,
    taxableSubtotal: roundMoney(taxableSubtotal),
    gstAmount: roundMoney(gstAmount),
    discountAmount,
    netOrderValue,
    itemsSummary,
  };
}

export function buildDailyUserWiseReport(
  params: BuildDailyUserWiseReportParams
): DailyUserWiseReport {
  const {
    date,
    isAdmin = false,
    currentUserId,
    allowedUserIds,
    scopeMode = 'all',
    selectedUserId = 'all',
    hqId = 'all',
    search = '',
    visits,
    dealers,
    routes = [],
    hqs,
    users,
    products,
  } = params;

  const fallbackToday = getLocalTodayIso();
  const resolvedDate = isValidDateKey(date) ? date : fallbackToday;

  const dealersById = new Map(dealers.map((d) => [d.id, d]));
  const routesById = new Map(routes.map((r) => [r.id, r]));
  const hqsById = new Map(hqs.map((h) => [h.id, h]));
  const productsById = new Map(products.map((p) => [p.id, p]));
  const usersById = new Map(users.map((u) => [u.uid, u]));

  const scope = resolveUserReportScope({
    isAdmin,
    currentUserId,
    allowedUserIds,
    scopeMode,
    selectedUserId,
    hqId,
    users,
    hqsById,
  });

  const q = search.trim().toLowerCase();

  // Group visits by ownerId for the target date
  const visitsByOwner = new Map<string, Visit[]>();
  for (const visit of visits) {
    if (visit.date !== resolvedDate) continue;
    if (!scope.targetUidSet.has(visit.ownerId)) continue;
    const list = visitsByOwner.get(visit.ownerId) ?? [];
    list.push(visit);
    visitsByOwner.set(visit.ownerId, list);
  }

  // Consolidated product accumulator across all matched users
  const globalProductAccum = new Map<
    string,
    {
      productId: string;
      productCode: string;
      productName: string;
      category: ProductCategory | 'Other';
      packSize: string;
      partyIds: Set<string>;
      partyNames: Set<string>;
      orderIds: Set<string>;
      paidQuantity: number;
      freeQuantity: number;
      totalValue: number;
    }
  >();

  const globalVisitedDealerIds = new Set<string>();
  const allVisitDetails: DailyVisitDetailRow[] = [];
  const allOrderDetails: DailyOrderDetailRow[] = [];

  const userSections: DailyUserSection[] = [];

  for (const user of scope.targetUsers) {
    const rawVisits = (visitsByOwner.get(user.uid) ?? []).sort((a, b) =>
      (a.checkInTime || a.scheduledTime || '').localeCompare(
        b.checkInTime || b.scheduledTime || ''
      )
    );

    const roleLabel = formatRoleBadge(user.role);
    const userHqName =
      user.hqName || hqsById.get(user.hqId)?.name || 'Unassigned HQ';
    const isSelf = user.uid === currentUserId;
    const relationship: DailyUserSection['relationship'] = isSelf
      ? 'Self'
      : scope.directSubordinateUidSet.has(user.uid)
        ? 'Direct Subordinate'
        : scope.subordinateUidSet.has(user.uid)
          ? 'Team Subordinate'
          : 'Team Member';
    const managerName =
      user.managerName ||
      (user.managerId ? usersById.get(user.managerId)?.displayName || '' : '');
    const dailyRouteName =
      user.dailyRouteDate === resolvedDate && user.dailyRouteName
        ? user.dailyRouteName
        : '';

    const visitDetails: DailyVisitDetailRow[] = [];
    const orderDetails: DailyOrderDetailRow[] = [];
    const userProductAccum = new Map<
      string,
      {
        productId: string;
        productCode: string;
        productName: string;
        category: ProductCategory | 'Other';
        packSize: string;
        partyIds: Set<string>;
        partyNames: Set<string>;
        orderIds: Set<string>;
        paidQuantity: number;
        freeQuantity: number;
        totalValue: number;
      }
    >();

    const userVisitedDealers = new Set<string>();
    let completedVisits = 0;
    let inProgressVisits = 0;
    let scheduledVisits = 0;
    let cancelledVisits = 0;
    let orderCount = 0;
    let paidUnits = 0;
    let freeUnits = 0;
    let completedRevenue = 0;
    let pendingOrderValue = 0;

    for (const visit of rawVisits) {
      const dealer = dealersById.get(visit.dealerId);
      const route = routesById.get(visit.routeId || dealer?.routeId || '');
      const dealerCode = dealer?.code || '—';
      const dealerName = dealer?.name || 'Unknown Dealer';
      const city = dealer?.city || '';
      const routeName = dealer?.routeName || route?.name || 'Unassigned Route';
      const visitHqName =
        dealer?.hqName ||
        route?.hqName ||
        hqsById.get(visit.hqId)?.name ||
        userHqName;
      const financials = computeOrderFinancials(visit);

      if (q) {
        const searchBlob = [
          user.displayName,
          user.employeeId || '',
          roleLabel,
          userHqName,
          dealerName,
          dealerCode,
          city,
          routeName,
          visit.purpose,
          visit.status,
          visit.notes,
          visit.outcome,
          financials.itemsSummary,
        ]
          .join(' ')
          .toLowerCase();
        if (!searchBlob.includes(q)) continue;
      }

      const duration = calculateVisitDurationMinutes(
        visit.checkInTime,
        visit.checkOutTime
      );

      const visitRow: DailyVisitDetailRow = {
        visitId: visit.id,
        userId: user.uid,
        userName: user.displayName || user.email || 'Salesperson',
        userRole: roleLabel,
        dealerId: visit.dealerId,
        dealerCode,
        dealerName,
        city,
        routeName,
        hqName: visitHqName,
        purpose: visit.purpose,
        status: visit.status,
        checkInTime: visit.checkInTime || '',
        checkOutTime: visit.checkOutTime || '',
        durationMinutes: duration,
        notes: visit.notes || '',
        outcome: visit.outcome || '',
        itemCount: financials.lineItemCount,
        orderValue: financials.netOrderValue,
      };
      visitDetails.push(visitRow);
      allVisitDetails.push(visitRow);

      if (visit.status === 'Cancelled') {
        cancelledVisits += 1;
        continue;
      }

      userVisitedDealers.add(visit.dealerId);
      globalVisitedDealerIds.add(visit.dealerId);

      if (visit.status === 'Completed') {
        completedVisits += 1;
        completedRevenue += financials.netOrderValue;
      } else if (visit.status === 'In Progress') {
        inProgressVisits += 1;
        pendingOrderValue += financials.netOrderValue;
      } else {
        scheduledVisits += 1;
        pendingOrderValue += financials.netOrderValue;
      }

      const hasOrder =
        financials.netOrderValue > 0 || financials.lineItemCount > 0;
      if (hasOrder) {
        orderCount += 1;
        paidUnits += financials.paidUnits;
        freeUnits += financials.freeUnits;

        const orderRow: DailyOrderDetailRow = {
          visitId: visit.id,
          userId: user.uid,
          userName: user.displayName || user.email || 'Salesperson',
          userRole: roleLabel,
          dealerId: visit.dealerId,
          dealerCode,
          dealerName,
          routeName,
          hqName: visitHqName,
          purpose: visit.purpose,
          status: visit.status,
          lineItemCount: financials.lineItemCount,
          paidUnits: financials.paidUnits,
          freeUnits: financials.freeUnits,
          taxableSubtotal: financials.taxableSubtotal,
          gstAmount: financials.gstAmount,
          discountAmount: financials.discountAmount,
          netOrderValue: financials.netOrderValue,
          itemsSummary: financials.itemsSummary,
        };
        orderDetails.push(orderRow);
        allOrderDetails.push(orderRow);
      }

      const items = Array.isArray(visit.orderItems) ? visit.orderItems : [];
      for (const line of items) {
        if (!line.productId || line.quantity <= 0) continue;
        const catalog = productsById.get(line.productId);
        const productCode = line.productCode || catalog?.code || '—';
        const productName = line.productName || catalog?.name || 'Product';
        const category: ProductCategory | 'Other' = catalog?.category || 'Other';
        const packSize = line.packSize || catalog?.packSize || '';
        const lineFree = Number.isFinite(line.freeQuantity)
          ? Math.max(0, line.freeQuantity ?? 0)
          : 0;
        const lineTotal = roundMoney(
          Number.isFinite(line.lineTotal)
            ? line.lineTotal
            : line.quantity * line.unitPrice
        );

        const accumulateInto = (targetMap: typeof userProductAccum) => {
          const existing = targetMap.get(line.productId);
          if (existing) {
            existing.partyIds.add(visit.dealerId);
            existing.partyNames.add(dealerName);
            existing.orderIds.add(visit.id);
            existing.paidQuantity += line.quantity;
            existing.freeQuantity += lineFree;
            existing.totalValue = roundMoney(existing.totalValue + lineTotal);
          } else {
            targetMap.set(line.productId, {
              productId: line.productId,
              productCode,
              productName,
              category,
              packSize,
              partyIds: new Set([visit.dealerId]),
              partyNames: new Set([dealerName]),
              orderIds: new Set([visit.id]),
              paidQuantity: line.quantity,
              freeQuantity: lineFree,
              totalValue: lineTotal,
            });
          }
        };

        accumulateInto(userProductAccum);
        accumulateInto(globalProductAccum);
      }
    }

    // If search query is active, skip users with no matching visits unless their name/role/HQ matches
    if (q && visitDetails.length === 0) {
      const userMatchesSearch = [
        user.displayName,
        user.employeeId || '',
        roleLabel,
        userHqName,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
      if (!userMatchesSearch) continue;
    }

    const totalVisits = completedVisits + inProgressVisits + scheduledVisits;
    const completionRatePct =
      totalVisits > 0 ? Math.round((completedVisits / totalVisits) * 100) : 0;

    const productsSold: DailyProductSoldRow[] = Array.from(
      userProductAccum.values()
    )
      .map((p) => {
        const totalQuantity = p.paidQuantity + p.freeQuantity;
        const avgRate =
          p.paidQuantity > 0 ? roundMoney(p.totalValue / p.paidQuantity) : 0;
        return {
          productId: p.productId,
          productCode: p.productCode,
          productName: p.productName,
          category: p.category,
          packSize: p.packSize,
          partyCount: p.partyIds.size,
          partyNames: Array.from(p.partyNames).sort((a, b) =>
            a.localeCompare(b)
          ),
          orderCount: p.orderIds.size,
          paidQuantity: p.paidQuantity,
          freeQuantity: p.freeQuantity,
          totalQuantity,
          avgRate,
          totalValue: roundMoney(p.totalValue),
        };
      })
      .sort((a, b) =>
        b.totalValue !== a.totalValue
          ? b.totalValue - a.totalValue
          : b.totalQuantity !== a.totalQuantity
            ? b.totalQuantity - a.totalQuantity
            : a.productName.localeCompare(b.productName)
      );

    const roundedCompleted = roundMoney(completedRevenue);
    const roundedPending = roundMoney(pendingOrderValue);

    userSections.push({
      userId: user.uid,
      displayName: user.displayName || user.email || 'Salesperson',
      employeeId: user.employeeId || '',
      roleLabel,
      hqName: userHqName,
      managerName,
      isSelf,
      relationship,
      dailyRouteName,
      totalVisits,
      completedVisits,
      inProgressVisits,
      scheduledVisits,
      cancelledVisits,
      completionRatePct,
      uniqueDealersVisited: userVisitedDealers.size,
      orderCount,
      paidUnits,
      freeUnits,
      totalUnits: paidUnits + freeUnits,
      distinctProductsSold: productsSold.length,
      completedRevenue: roundedCompleted,
      pendingOrderValue: roundedPending,
      combinedOrderValue: roundMoney(roundedCompleted + roundedPending),
      hasActivity: visitDetails.length > 0,
      visitDetails,
      orderDetails,
      productsSold,
    });
  }

  // Sort user sections: Self first, then users with activity (by revenue, then visits), then inactive alphabetically
  userSections.sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    if (a.hasActivity !== b.hasActivity) return a.hasActivity ? -1 : 1;
    if (b.combinedOrderValue !== a.combinedOrderValue) {
      return b.combinedOrderValue - a.combinedOrderValue;
    }
    if (b.totalVisits !== a.totalVisits) return b.totalVisits - a.totalVisits;
    return a.displayName.localeCompare(b.displayName);
  });

  const allProductsSold: DailyProductSoldRow[] = Array.from(
    globalProductAccum.values()
  )
    .map((p) => {
      const totalQuantity = p.paidQuantity + p.freeQuantity;
      const avgRate =
        p.paidQuantity > 0 ? roundMoney(p.totalValue / p.paidQuantity) : 0;
      return {
        productId: p.productId,
        productCode: p.productCode,
        productName: p.productName,
        category: p.category,
        packSize: p.packSize,
        partyCount: p.partyIds.size,
        partyNames: Array.from(p.partyNames).sort((a, b) => a.localeCompare(b)),
        orderCount: p.orderIds.size,
        paidQuantity: p.paidQuantity,
        freeQuantity: p.freeQuantity,
        totalQuantity,
        avgRate,
        totalValue: roundMoney(p.totalValue),
      };
    })
    .sort((a, b) =>
      b.totalValue !== a.totalValue
        ? b.totalValue - a.totalValue
        : b.totalQuantity !== a.totalQuantity
          ? b.totalQuantity - a.totalQuantity
          : a.productName.localeCompare(b.productName)
    );

  const totalVisits = userSections.reduce((s, u) => s + u.totalVisits, 0);
  const completedVisits = userSections.reduce((s, u) => s + u.completedVisits, 0);
  const inProgressVisits = userSections.reduce((s, u) => s + u.inProgressVisits, 0);
  const scheduledVisits = userSections.reduce((s, u) => s + u.scheduledVisits, 0);
  const cancelledVisits = userSections.reduce((s, u) => s + u.cancelledVisits, 0);
  const totalOrders = userSections.reduce((s, u) => s + u.orderCount, 0);
  const totalPaidUnits = userSections.reduce((s, u) => s + u.paidUnits, 0);
  const totalFreeUnits = userSections.reduce((s, u) => s + u.freeUnits, 0);
  const completedRevenue = roundMoney(
    userSections.reduce((s, u) => s + u.completedRevenue, 0)
  );
  const pendingOrderValue = roundMoney(
    userSections.reduce((s, u) => s + u.pendingOrderValue, 0)
  );

  return {
    date: resolvedDate,
    dateLabel: formatFullDateLabel(resolvedDate),
    compactDateLabel: formatCompactDateLabel(resolvedDate),
    scopeLabel: scope.scopeLabel,
    effectiveScopeMode: scope.effectiveScopeMode,
    isPersonalOnly: scope.isPersonalOnly,
    subordinateCount: scope.subordinateCount,
    totalUsersInScope: userSections.length,
    activeUsersCount: userSections.filter((u) => u.hasActivity).length,
    totalVisits,
    completedVisits,
    inProgressVisits,
    scheduledVisits,
    cancelledVisits,
    completionRatePct:
      totalVisits > 0 ? Math.round((completedVisits / totalVisits) * 100) : 0,
    uniqueDealersVisited: globalVisitedDealerIds.size,
    totalOrders,
    totalPaidUnits,
    totalFreeUnits,
    totalUnits: totalPaidUnits + totalFreeUnits,
    distinctProductsSold: allProductsSold.length,
    completedRevenue,
    pendingOrderValue,
    combinedOrderValue: roundMoney(completedRevenue + pendingOrderValue),
    userSections,
    allVisitDetails,
    allOrderDetails,
    allProductsSold,
  };
}

// ============================================================================
// 2. Monthly Summary — User Wise + Subordinates
// ============================================================================

export interface MonthlyRollupMetrics {
  userCount: number;
  activeUserCount: number;
  totalVisits: number;
  completedVisits: number;
  inProgressVisits: number;
  scheduledVisits: number;
  cancelledVisits: number;
  completionRatePct: number;
  uniqueDealersVisited: number;
  totalDealersInScope: number;
  dealerCoveragePct: number;
  orderCount: number;
  paidUnits: number;
  freeUnits: number;
  totalUnits: number;
  completedRevenue: number;
  pendingOrderValue: number;
  combinedOrderValue: number;
  avgOrderValue: number;
}

export interface MonthlyUserSubordinateRow {
  userId: string;
  displayName: string;
  employeeId: string;
  roleLabel: string;
  hqName: string;
  managerName: string;
  isSelf: boolean;
  relationship: 'Self' | 'Direct Subordinate' | 'Team Subordinate' | 'Team Member';
  activeDays: number;
  mappedDealers: number;
  uniqueDealersVisited: number;
  dealerCoveragePct: number;
  totalVisits: number;
  completedVisits: number;
  cancelledVisits: number;
  completionRatePct: number;
  orderCount: number;
  paidUnits: number;
  freeUnits: number;
  totalUnits: number;
  distinctProductsSold: number;
  completedRevenue: number;
  pendingOrderValue: number;
  combinedOrderValue: number;
  avgOrderValue: number;
}

export interface MonthlyPartyBreakdownRow {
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

export interface MonthlyVisitLogRow {
  visitId: string;
  date: string;
  dealerCode: string;
  dealerName: string;
  routeName: string;
  hqName: string;
  salespersonName: string;
  salespersonRole: string;
  purpose: VisitPurpose;
  status: VisitStatus;
  itemsSummary: string;
  orderValue: number;
}

export interface MonthlyUserSubordinateReport {
  monthKey: string;
  monthLabel: string;
  dateRangeLabel: string;
  scopeLabel: string;
  effectiveScopeMode: TeamScopeMode;
  isPersonalOnly: boolean;
  subordinateCount: number;
  selfSummary: MonthlyRollupMetrics | null;
  subordinatesSummary: MonthlyRollupMetrics | null;
  combinedSummary: MonthlyRollupMetrics;
  userRows: MonthlyUserSubordinateRow[];
  partyRows: MonthlyPartyBreakdownRow[];
  productRows: DailyProductSoldRow[];
  visitRows: MonthlyVisitLogRow[];
}

export interface BuildMonthlyUserSubordinateReportParams {
  month: string; // YYYY-MM
  isAdmin?: boolean;
  currentUserId: string;
  allowedUserIds?: string[];
  scopeMode?: TeamScopeMode;
  selectedUserId?: string;
  hqId?: string;
  search?: string;
  visits: Visit[];
  dealers: Dealer[];
  routes?: Route[];
  hqs: HQ[];
  users: UserProfile[];
  products: Product[];
}

function createEmptyRollup(): MonthlyRollupMetrics {
  return {
    userCount: 0,
    activeUserCount: 0,
    totalVisits: 0,
    completedVisits: 0,
    inProgressVisits: 0,
    scheduledVisits: 0,
    cancelledVisits: 0,
    completionRatePct: 0,
    uniqueDealersVisited: 0,
    totalDealersInScope: 0,
    dealerCoveragePct: 0,
    orderCount: 0,
    paidUnits: 0,
    freeUnits: 0,
    totalUnits: 0,
    completedRevenue: 0,
    pendingOrderValue: 0,
    combinedOrderValue: 0,
    avgOrderValue: 0,
  };
}

export function buildMonthlyUserSubordinateReport(
  params: BuildMonthlyUserSubordinateReportParams
): MonthlyUserSubordinateReport {
  const {
    month,
    isAdmin = false,
    currentUserId,
    allowedUserIds,
    scopeMode = 'all',
    selectedUserId = 'all',
    hqId = 'all',
    search = '',
    visits,
    dealers,
    routes = [],
    hqs,
    users,
    products,
  } = params;

  const fallbackMonth = getLocalTodayIso().slice(0, 7);
  const monthKey = isValidMonthKey(month) ? month : fallbackMonth;

  const dealersById = new Map(dealers.map((d) => [d.id, d]));
  const routesById = new Map(routes.map((r) => [r.id, r]));
  const hqsById = new Map(hqs.map((h) => [h.id, h]));
  const productsById = new Map(products.map((p) => [p.id, p]));
  const usersById = new Map(users.map((u) => [u.uid, u]));

  const scope = resolveUserReportScope({
    isAdmin,
    currentUserId,
    allowedUserIds,
    scopeMode,
    selectedUserId,
    hqId,
    users,
    hqsById,
  });

  // Mapped dealers per user
  const mappedDealersByUser = new Map<string, Set<string>>();
  for (const dealer of dealers) {
    if (!scope.targetUidSet.has(dealer.ownerId)) continue;
    if (scope.effectiveHqId !== 'all' && dealer.hqId !== scope.effectiveHqId) {
      continue;
    }
    const set = mappedDealersByUser.get(dealer.ownerId) ?? new Set<string>();
    set.add(dealer.id);
    mappedDealersByUser.set(dealer.ownerId, set);
  }

  // Filter visits for month & target users
  const monthVisits = visits
    .filter((v) => {
      if (!v.date || !v.date.startsWith(monthKey)) return false;
      if (!scope.targetUidSet.has(v.ownerId)) return false;
      return true;
    })
    .sort((a, b) =>
      a.date !== b.date
        ? b.date.localeCompare(a.date)
        : (a.checkInTime || a.scheduledTime || '').localeCompare(
            b.checkInTime || b.scheduledTime || ''
          )
    );

  // Per-user accumulators initialized for ALL target users (including 0-visit subordinates)
  const userAccum = new Map<
    string,
    {
      user: UserProfile;
      activeDays: Set<string>;
      visitedDealers: Set<string>;
      productIds: Set<string>;
      totalVisits: number;
      completedVisits: number;
      inProgressVisits: number;
      scheduledVisits: number;
      cancelledVisits: number;
      orderCount: number;
      paidUnits: number;
      freeUnits: number;
      completedRevenue: number;
      pendingOrderValue: number;
    }
  >();

  for (const user of scope.targetUsers) {
    userAccum.set(user.uid, {
      user,
      activeDays: new Set(),
      visitedDealers: new Set(),
      productIds: new Set(),
      totalVisits: 0,
      completedVisits: 0,
      inProgressVisits: 0,
      scheduledVisits: 0,
      cancelledVisits: 0,
      orderCount: 0,
      paidUnits: 0,
      freeUnits: 0,
      completedRevenue: 0,
      pendingOrderValue: 0,
    });
  }

  const partyAccum = new Map<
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

  const productAccum = new Map<
    string,
    {
      productId: string;
      productCode: string;
      productName: string;
      category: ProductCategory | 'Other';
      packSize: string;
      partyIds: Set<string>;
      partyNames: Set<string>;
      orderIds: Set<string>;
      paidQuantity: number;
      freeQuantity: number;
      totalValue: number;
    }
  >();

  const visitRows: MonthlyVisitLogRow[] = [];
  const allVisitedDealers = new Set<string>();
  const selfVisitedDealers = new Set<string>();
  const subVisitedDealers = new Set<string>();

  for (const visit of monthVisits) {
    const bucket = userAccum.get(visit.ownerId);
    if (!bucket) continue;

    const user = bucket.user;
    const roleLabel = formatRoleBadge(user.role);
    const dealer = dealersById.get(visit.dealerId);
    const route = routesById.get(visit.routeId || dealer?.routeId || '');
    const dealerCode = dealer?.code || '—';
    const dealerName = dealer?.name || 'Unknown Dealer';
    const routeName = dealer?.routeName || route?.name || 'Unassigned Route';
    const hqName =
      dealer?.hqName ||
      route?.hqName ||
      hqsById.get(visit.hqId)?.name ||
      user.hqName ||
      'Unassigned HQ';
    const salespersonName = user.displayName || user.email || 'Salesperson';
    const financials = computeOrderFinancials(visit);

    visitRows.push({
      visitId: visit.id,
      date: visit.date,
      dealerCode,
      dealerName,
      routeName,
      hqName,
      salespersonName,
      salespersonRole: roleLabel,
      purpose: visit.purpose,
      status: visit.status,
      itemsSummary: financials.itemsSummary,
      orderValue: financials.netOrderValue,
    });

    if (visit.status === 'Cancelled') {
      bucket.cancelledVisits += 1;
      continue;
    }

    bucket.totalVisits += 1;
    bucket.activeDays.add(visit.date);
    bucket.visitedDealers.add(visit.dealerId);
    allVisitedDealers.add(visit.dealerId);
    if (visit.ownerId === currentUserId) {
      selfVisitedDealers.add(visit.dealerId);
    } else {
      subVisitedDealers.add(visit.dealerId);
    }

    if (visit.status === 'Completed') {
      bucket.completedVisits += 1;
      bucket.completedRevenue += financials.netOrderValue;
    } else if (visit.status === 'In Progress') {
      bucket.inProgressVisits += 1;
      bucket.pendingOrderValue += financials.netOrderValue;
    } else {
      bucket.scheduledVisits += 1;
      bucket.pendingOrderValue += financials.netOrderValue;
    }

    if (financials.netOrderValue > 0 || financials.lineItemCount > 0) {
      bucket.orderCount += 1;
      bucket.paidUnits += financials.paidUnits;
      bucket.freeUnits += financials.freeUnits;
    }

    // Party bucket
    let party = partyAccum.get(visit.dealerId);
    if (!party) {
      party = {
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
        itemQtyByName: new Map(),
      };
      partyAccum.set(visit.dealerId, party);
    }
    party.totalVisits += 1;
    if (visit.status === 'Completed') {
      party.completedVisits += 1;
      party.completedRevenue += financials.netOrderValue;
    } else {
      party.pendingOrderValue += financials.netOrderValue;
    }
    if (financials.netOrderValue > 0 || financials.lineItemCount > 0) {
      party.orderCount += 1;
    }
    if (visit.date > party.lastVisitDate) {
      party.lastVisitDate = visit.date;
    }

    const items = Array.isArray(visit.orderItems) ? visit.orderItems : [];
    for (const line of items) {
      if (!line.productId || line.quantity <= 0) continue;
      bucket.productIds.add(line.productId);
      const catalog = productsById.get(line.productId);
      const productCode = line.productCode || catalog?.code || '—';
      const productName = line.productName || catalog?.name || 'Product';
      const category: ProductCategory | 'Other' = catalog?.category || 'Other';
      const packSize = line.packSize || catalog?.packSize || '';
      const lineFree = Number.isFinite(line.freeQuantity)
        ? Math.max(0, line.freeQuantity ?? 0)
        : 0;
      const lineTotal = roundMoney(
        Number.isFinite(line.lineTotal)
          ? line.lineTotal
          : line.quantity * line.unitPrice
      );

      party.totalUnits += line.quantity;
      party.itemQtyByName.set(
        productName,
        (party.itemQtyByName.get(productName) ?? 0) + line.quantity
      );

      const existingProd = productAccum.get(line.productId);
      if (existingProd) {
        existingProd.partyIds.add(visit.dealerId);
        existingProd.partyNames.add(dealerName);
        existingProd.orderIds.add(visit.id);
        existingProd.paidQuantity += line.quantity;
        existingProd.freeQuantity += lineFree;
        existingProd.totalValue = roundMoney(existingProd.totalValue + lineTotal);
      } else {
        productAccum.set(line.productId, {
          productId: line.productId,
          productCode,
          productName,
          category,
          packSize,
          partyIds: new Set([visit.dealerId]),
          partyNames: new Set([dealerName]),
          orderIds: new Set([visit.id]),
          paidQuantity: line.quantity,
          freeQuantity: lineFree,
          totalValue: lineTotal,
        });
      }
    }
  }

  const q = search.trim().toLowerCase();

  const allUserRows: MonthlyUserSubordinateRow[] = Array.from(
    userAccum.values()
  ).map((b) => {
    const isSelf = b.user.uid === currentUserId;
    const relationship: MonthlyUserSubordinateRow['relationship'] = isSelf
      ? 'Self'
      : scope.directSubordinateUidSet.has(b.user.uid)
        ? 'Direct Subordinate'
        : scope.subordinateUidSet.has(b.user.uid)
          ? 'Team Subordinate'
          : 'Team Member';
    const mappedDealers = mappedDealersByUser.get(b.user.uid)?.size ?? 0;
    const uniqueDealersVisited = b.visitedDealers.size;
    const dealerCoveragePct =
      mappedDealers > 0
        ? Math.min(100, Math.round((uniqueDealersVisited / mappedDealers) * 100))
        : uniqueDealersVisited > 0
          ? 100
          : 0;
    const completedRevenue = roundMoney(b.completedRevenue);
    const pendingOrderValue = roundMoney(b.pendingOrderValue);
    const combinedOrderValue = roundMoney(completedRevenue + pendingOrderValue);
    const avgOrderValue =
      b.orderCount > 0 ? roundMoney(combinedOrderValue / b.orderCount) : 0;

    return {
      userId: b.user.uid,
      displayName: b.user.displayName || b.user.email || 'Salesperson',
      employeeId: b.user.employeeId || '',
      roleLabel: formatRoleBadge(b.user.role),
      hqName: b.user.hqName || hqsById.get(b.user.hqId)?.name || 'Unassigned HQ',
      managerName:
        b.user.managerName ||
        (b.user.managerId
          ? usersById.get(b.user.managerId)?.displayName || ''
          : ''),
      isSelf,
      relationship,
      activeDays: b.activeDays.size,
      mappedDealers,
      uniqueDealersVisited,
      dealerCoveragePct,
      totalVisits: b.totalVisits,
      completedVisits: b.completedVisits,
      cancelledVisits: b.cancelledVisits,
      completionRatePct:
        b.totalVisits > 0
          ? Math.round((b.completedVisits / b.totalVisits) * 100)
          : 0,
      orderCount: b.orderCount,
      paidUnits: b.paidUnits,
      freeUnits: b.freeUnits,
      totalUnits: b.paidUnits + b.freeUnits,
      distinctProductsSold: b.productIds.size,
      completedRevenue,
      pendingOrderValue,
      combinedOrderValue,
      avgOrderValue,
    };
  });

  // Sort: Self first, then subordinates by revenue desc, visits desc, name asc
  allUserRows.sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    if (b.completedRevenue !== a.completedRevenue) {
      return b.completedRevenue - a.completedRevenue;
    }
    if (b.totalVisits !== a.totalVisits) return b.totalVisits - a.totalVisits;
    return a.displayName.localeCompare(b.displayName);
  });

  const userRows = q
    ? allUserRows.filter((r) =>
        [r.displayName, r.employeeId, r.roleLabel, r.hqName, r.managerName, r.relationship]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
    : allUserRows;

  // Build rollups from accumulators
  const buildRollup = (
    rows: MonthlyUserSubordinateRow[],
    visitedDealerSet: Set<string>
  ): MonthlyRollupMetrics => {
    if (rows.length === 0) return createEmptyRollup();
    let totalVisits = 0;
    let completedVisits = 0;
    let inProgressVisits = 0;
    let scheduledVisits = 0;
    let cancelledVisits = 0;
    let totalDealersInScope = 0;
    let orderCount = 0;
    let paidUnits = 0;
    let freeUnits = 0;
    let completedRevenue = 0;
    let pendingOrderValue = 0;
    let activeUserCount = 0;

    for (const r of rows) {
      const acc = userAccum.get(r.userId);
      if (r.totalVisits > 0 || r.cancelledVisits > 0) activeUserCount += 1;
      totalVisits += r.totalVisits;
      completedVisits += r.completedVisits;
      inProgressVisits += acc?.inProgressVisits ?? 0;
      scheduledVisits += acc?.scheduledVisits ?? 0;
      cancelledVisits += r.cancelledVisits;
      totalDealersInScope += r.mappedDealers;
      orderCount += r.orderCount;
      paidUnits += r.paidUnits;
      freeUnits += r.freeUnits;
      completedRevenue += r.completedRevenue;
      pendingOrderValue += r.pendingOrderValue;
    }

    const roundedCompleted = roundMoney(completedRevenue);
    const roundedPending = roundMoney(pendingOrderValue);
    const combinedOrderValue = roundMoney(roundedCompleted + roundedPending);
    const uniqueDealersVisited = visitedDealerSet.size;

    return {
      userCount: rows.length,
      activeUserCount,
      totalVisits,
      completedVisits,
      inProgressVisits,
      scheduledVisits,
      cancelledVisits,
      completionRatePct:
        totalVisits > 0 ? Math.round((completedVisits / totalVisits) * 100) : 0,
      uniqueDealersVisited,
      totalDealersInScope,
      dealerCoveragePct:
        totalDealersInScope > 0
          ? Math.min(100, Math.round((uniqueDealersVisited / totalDealersInScope) * 100))
          : uniqueDealersVisited > 0
            ? 100
            : 0,
      orderCount,
      paidUnits,
      freeUnits,
      totalUnits: paidUnits + freeUnits,
      completedRevenue: roundedCompleted,
      pendingOrderValue: roundedPending,
      combinedOrderValue,
      avgOrderValue:
        orderCount > 0 ? roundMoney(combinedOrderValue / orderCount) : 0,
    };
  };

  const selfRows = allUserRows.filter((r) => r.isSelf);
  const subRows = allUserRows.filter((r) => !r.isSelf);

  const selfSummary =
    selfRows.length > 0 ? buildRollup(selfRows, selfVisitedDealers) : null;
  const subordinatesSummary =
    subRows.length > 0 ? buildRollup(subRows, subVisitedDealers) : null;
  const combinedSummary = buildRollup(allUserRows, allVisitedDealers);

  const partyRows: MonthlyPartyBreakdownRow[] = Array.from(partyAccum.values())
    .map((d) => {
      const itemsEntries = Array.from(d.itemQtyByName.entries()).sort(
        (a, b) => b[1] - a[1]
      );
      const itemsSummary =
        itemsEntries.length > 0
          ? itemsEntries
              .slice(0, 3)
              .map(([name, qty]) => `${name} ×${qty}`)
              .join(', ') +
            (itemsEntries.length > 3 ? ` +${itemsEntries.length - 3}` : '')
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
    .filter((d) =>
      !q
        ? true
        : [d.dealerName, d.dealerCode, d.routeName, d.hqName, d.salespersonName]
            .join(' ')
            .toLowerCase()
            .includes(q)
    )
    .sort((a, b) =>
      b.completedRevenue !== a.completedRevenue
        ? b.completedRevenue - a.completedRevenue
        : b.totalVisits !== a.totalVisits
          ? b.totalVisits - a.totalVisits
          : a.dealerName.localeCompare(b.dealerName)
    );

  const productRows: DailyProductSoldRow[] = Array.from(productAccum.values())
    .map((p) => {
      const totalQuantity = p.paidQuantity + p.freeQuantity;
      const avgRate =
        p.paidQuantity > 0 ? roundMoney(p.totalValue / p.paidQuantity) : 0;
      return {
        productId: p.productId,
        productCode: p.productCode,
        productName: p.productName,
        category: p.category,
        packSize: p.packSize,
        partyCount: p.partyIds.size,
        partyNames: Array.from(p.partyNames).sort((a, b) => a.localeCompare(b)),
        orderCount: p.orderIds.size,
        paidQuantity: p.paidQuantity,
        freeQuantity: p.freeQuantity,
        totalQuantity,
        avgRate,
        totalValue: roundMoney(p.totalValue),
      };
    })
    .filter((p) =>
      !q
        ? true
        : [p.productCode, p.productName, p.category, p.packSize, ...p.partyNames]
            .join(' ')
            .toLowerCase()
            .includes(q)
    )
    .sort((a, b) =>
      b.totalValue !== a.totalValue
        ? b.totalValue - a.totalValue
        : b.totalQuantity !== a.totalQuantity
          ? b.totalQuantity - a.totalQuantity
          : a.productName.localeCompare(b.productName)
    );

  const filteredVisitRows = q
    ? visitRows.filter((v) =>
        [
          v.dealerName,
          v.dealerCode,
          v.routeName,
          v.hqName,
          v.salespersonName,
          v.purpose,
          v.status,
          v.itemsSummary,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
    : visitRows;

  return {
    monthKey,
    monthLabel: formatMonthYearLabel(monthKey),
    dateRangeLabel: formatMonthDateRange(monthKey),
    scopeLabel: scope.scopeLabel,
    effectiveScopeMode: scope.effectiveScopeMode,
    isPersonalOnly: scope.isPersonalOnly,
    subordinateCount: scope.subordinateCount,
    selfSummary,
    subordinatesSummary,
    combinedSummary,
    userRows,
    partyRows,
    productRows,
    visitRows: filteredVisitRows,
  };
}

// ============================================================================
// CSV Formatters
// ============================================================================

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  return `"${raw.replace(/"/g, '""')}"`;
}

function csvLine(values: Array<string | number | null | undefined>): string {
  return values.map(escapeCsvCell).join(',');
}

export function formatDailyUserWiseCsv(
  report: DailyUserWiseReport,
  companyName: string,
  companyAddress: string
): string {
  const lines: string[] = [
    csvLine([`${companyName} — Daily Report (User Wise)`]),
    csvLine(['Address', companyAddress]),
    csvLine(['Date', report.dateLabel, 'ISO Date', report.date]),
    csvLine(['Scope', report.scopeLabel]),
    '',
    csvLine(['USER-WISE DAILY SUMMARY']),
    csvLine([
      'User',
      'Role',
      'Relationship',
      'HQ',
      'Active Visits',
      'Completed',
      'Completion %',
      'Dealers Visited',
      'Orders',
      'Paid Units',
      'Free Units',
      'Products Sold',
      'Completed Revenue (INR)',
      'Pending Orders (INR)',
    ]),
  ];

  for (const u of report.userSections) {
    lines.push(
      csvLine([
        u.displayName,
        u.roleLabel,
        u.relationship,
        u.hqName,
        u.totalVisits,
        u.completedVisits,
        `${u.completionRatePct}%`,
        u.uniqueDealersVisited,
        u.orderCount,
        u.paidUnits,
        u.freeUnits,
        u.distinctProductsSold,
        u.completedRevenue,
        u.pendingOrderValue,
      ])
    );
  }
  lines.push('');

  // Section 1: Visit Detail
  lines.push(csvLine(['1. VISIT DETAIL (USER WISE)']));
  lines.push(
    csvLine([
      'User',
      'Role',
      'Dealer Code',
      'Dealer Name',
      'Route',
      'HQ',
      'Purpose',
      'Status',
      'Check-In',
      'Check-Out',
      'Duration (mins)',
      'Order Value (INR)',
      'Outcome / Notes',
    ])
  );
  for (const v of report.allVisitDetails) {
    lines.push(
      csvLine([
        v.userName,
        v.userRole,
        v.dealerCode,
        v.dealerName,
        v.routeName,
        v.hqName,
        v.purpose,
        v.status,
        v.checkInTime,
        v.checkOutTime,
        v.durationMinutes ?? '',
        v.orderValue,
        v.outcome || v.notes,
      ])
    );
  }
  lines.push('');

  // Section 2: Orders Detail
  lines.push(csvLine(['2. ORDERS DETAIL (USER WISE)']));
  lines.push(
    csvLine([
      'User',
      'Role',
      'Dealer Code',
      'Dealer Name',
      'Route',
      'Order Type',
      'Status',
      'Lines',
      'Paid Qty',
      'Free Qty',
      'Taxable (INR)',
      'GST (INR)',
      'Discount (INR)',
      'Net Order Value (INR)',
      'Items Ordered',
    ])
  );
  for (const o of report.allOrderDetails) {
    lines.push(
      csvLine([
        o.userName,
        o.userRole,
        o.dealerCode,
        o.dealerName,
        o.routeName,
        o.purpose,
        o.status,
        o.lineItemCount,
        o.paidUnits,
        o.freeUnits,
        o.taxableSubtotal,
        o.gstAmount,
        o.discountAmount,
        o.netOrderValue,
        o.itemsSummary,
      ])
    );
  }
  lines.push('');

  // Section 3: Product Sold (User Wise)
  lines.push(csvLine(['3. PRODUCT SOLD (USER WISE)']));
  lines.push(
    csvLine([
      'User',
      'Role',
      'Product Code',
      'Product Name',
      'Category',
      'Pack Size',
      'Parties',
      'Orders',
      'Paid Qty',
      'Free Qty',
      'Total Qty',
      'Avg Rate (INR)',
      'Total Value (INR)',
    ])
  );
  for (const u of report.userSections) {
    for (const p of u.productsSold) {
      lines.push(
        csvLine([
          u.displayName,
          u.roleLabel,
          p.productCode,
          p.productName,
          p.category,
          p.packSize,
          p.partyCount,
          p.orderCount,
          p.paidQuantity,
          p.freeQuantity,
          p.totalQuantity,
          p.avgRate,
          p.totalValue,
        ])
      );
    }
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function formatMonthlyUserSubordinateCsv(
  report: MonthlyUserSubordinateReport,
  companyName: string,
  companyAddress: string
): string {
  const lines: string[] = [
    csvLine([`${companyName} — Monthly Summary (User Wise + Subordinates)`]),
    csvLine(['Address', companyAddress]),
    csvLine(['Month', report.monthLabel, 'Date Range', report.dateRangeLabel]),
    csvLine(['Scope', report.scopeLabel]),
    '',
    csvLine(['SUMMARY ROLLUP']),
    csvLine([
      'Segment',
      'Users',
      'Active Visits',
      'Completed',
      'Completion %',
      'Dealers Visited',
      'Orders',
      'Paid Units',
      'Free Units',
      'Completed Revenue (INR)',
      'Pending Orders (INR)',
    ]),
  ];

  if (report.selfSummary) {
    lines.push(
      csvLine([
        'Self',
        report.selfSummary.userCount,
        report.selfSummary.totalVisits,
        report.selfSummary.completedVisits,
        `${report.selfSummary.completionRatePct}%`,
        report.selfSummary.uniqueDealersVisited,
        report.selfSummary.orderCount,
        report.selfSummary.paidUnits,
        report.selfSummary.freeUnits,
        report.selfSummary.completedRevenue,
        report.selfSummary.pendingOrderValue,
      ])
    );
  }
  if (report.subordinatesSummary) {
    lines.push(
      csvLine([
        'Subordinates',
        report.subordinatesSummary.userCount,
        report.subordinatesSummary.totalVisits,
        report.subordinatesSummary.completedVisits,
        `${report.subordinatesSummary.completionRatePct}%`,
        report.subordinatesSummary.uniqueDealersVisited,
        report.subordinatesSummary.orderCount,
        report.subordinatesSummary.paidUnits,
        report.subordinatesSummary.freeUnits,
        report.subordinatesSummary.completedRevenue,
        report.subordinatesSummary.pendingOrderValue,
      ])
    );
  }
  lines.push(
    csvLine([
      'Combined Total',
      report.combinedSummary.userCount,
      report.combinedSummary.totalVisits,
      report.combinedSummary.completedVisits,
      `${report.combinedSummary.completionRatePct}%`,
      report.combinedSummary.uniqueDealersVisited,
      report.combinedSummary.orderCount,
      report.combinedSummary.paidUnits,
      report.combinedSummary.freeUnits,
      report.combinedSummary.completedRevenue,
      report.combinedSummary.pendingOrderValue,
    ])
  );
  lines.push('');

  // User-Wise Breakdown
  lines.push(csvLine(['USER-WISE + SUBORDINATES BREAKDOWN']));
  lines.push(
    csvLine([
      'User',
      'Employee ID',
      'Role',
      'Relationship',
      'Reports To',
      'HQ',
      'Active Days',
      'Visits',
      'Completed',
      'Completion %',
      'Dealers Visited',
      'Mapped Dealers',
      'Coverage %',
      'Orders',
      'Paid Units',
      'Free Units',
      'Products Sold',
      'Completed Revenue (INR)',
      'Pending Orders (INR)',
      'Revenue Formatted',
    ])
  );
  for (const r of report.userRows) {
    lines.push(
      csvLine([
        r.displayName,
        r.employeeId,
        r.roleLabel,
        r.relationship,
        r.managerName,
        r.hqName,
        r.activeDays,
        r.totalVisits,
        r.completedVisits,
        `${r.completionRatePct}%`,
        r.uniqueDealersVisited,
        r.mappedDealers,
        `${r.dealerCoveragePct}%`,
        r.orderCount,
        r.paidUnits,
        r.freeUnits,
        r.distinctProductsSold,
        r.completedRevenue,
        r.pendingOrderValue,
        formatCurrency(r.completedRevenue),
      ])
    );
  }
  lines.push('');

  // Products Sold Summary
  lines.push(csvLine(['PRODUCTS SOLD SUMMARY']));
  lines.push(
    csvLine([
      'Product Code',
      'Product Name',
      'Category',
      'Pack Size',
      'Parties',
      'Orders',
      'Paid Qty',
      'Free Qty',
      'Total Qty',
      'Avg Rate (INR)',
      'Total Value (INR)',
    ])
  );
  for (const p of report.productRows) {
    lines.push(
      csvLine([
        p.productCode,
        p.productName,
        p.category,
        p.packSize,
        p.partyCount,
        p.orderCount,
        p.paidQuantity,
        p.freeQuantity,
        p.totalQuantity,
        p.avgRate,
        p.totalValue,
      ])
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
