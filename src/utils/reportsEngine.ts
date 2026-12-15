import {
  Dealer,
  DealerTier,
  HQ,
  Product,
  ProductCategory,
  Route,
  RouteStatus,
  UserProfile,
  Visit,
} from '../types';
import {
  calculateTradePriceWithTax,
  getLocalTodayIso,
  roundMoney,
} from './visitLogic';
import {
  formatCompactDateLabel,
  isValidDateKey,
  shiftIsoDate,
} from './monthlySummary';

export type ReportTabType = 'daily' | 'monthly' | 'party' | 'route' | 'product';

export type ReportDatePreset =
  | 'this_month'
  | 'today'
  | 'last_30_days'
  | 'all_time'
  | 'custom';

export interface BaseReportParams {
  isAdmin?: boolean;
  currentUserId?: string;
  allowedUserIds?: string[];
  salespersonId?: string;
  hqId?: string;
  routeId?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  visits: Visit[];
  dealers: Dealer[];
  routes: Route[];
  hqs: HQ[];
  users: UserProfile[];
  products: Product[];
}

export interface PartyWiseReportParams extends BaseReportParams {
  includeZeroActivityParties?: boolean;
}

export interface RouteWiseReportParams extends BaseReportParams {
  includeUnvisitedRoutes?: boolean;
}

export interface ProductWiseReportParams extends BaseReportParams {
  category?: ProductCategory | 'All';
}

export interface PartyWiseRow {
  dealerId: string;
  dealerCode: string;
  dealerName: string;
  city: string;
  tier: DealerTier;
  routeId: string;
  routeName: string;
  hqName: string;
  salespersonId: string;
  salespersonName: string;
  totalVisits: number;
  completedVisits: number;
  cancelledVisits: number;
  orderCount: number;
  totalUnits: number;
  completedRevenue: number;
  pendingOrderValue: number;
  combinedRevenue: number;
  lastVisitDate: string;
  itemsSummary: string;
}

export interface PartyWiseReport {
  scopeLabel: string;
  dateRangeLabel: string;
  isPersonalScope: boolean;
  totalPartiesInScope: number;
  activeParties: number;
  totalVisits: number;
  completedVisits: number;
  totalOrders: number;
  totalUnits: number;
  completedRevenue: number;
  pendingOrderValue: number;
  combinedRevenue: number;
  rows: PartyWiseRow[];
}

export interface RouteWiseRow {
  routeId: string;
  routeCode: string;
  routeName: string;
  visitDay: string;
  status: RouteStatus | 'Unassigned';
  hqId: string;
  hqName: string;
  assignedUserId: string;
  assignedUserName: string;
  mappedDealerCount: number;
  uniqueDealersVisited: number;
  dealerCoveragePct: number;
  totalVisits: number;
  completedVisits: number;
  cancelledVisits: number;
  completionRatePct: number;
  orderCount: number;
  totalUnits: number;
  completedRevenue: number;
  pendingOrderValue: number;
  combinedRevenue: number;
  lastVisitDate: string;
}

export interface RouteWiseReport {
  scopeLabel: string;
  dateRangeLabel: string;
  isPersonalScope: boolean;
  totalRoutesInScope: number;
  visitedRoutesCount: number;
  totalMappedDealers: number;
  uniqueDealersVisited: number;
  dealerCoveragePct: number;
  totalVisits: number;
  completedVisits: number;
  totalOrders: number;
  totalUnits: number;
  completedRevenue: number;
  pendingOrderValue: number;
  combinedRevenue: number;
  rows: RouteWiseRow[];
}

export interface ProductWiseRow {
  productId: string;
  productCode: string;
  productName: string;
  category: ProductCategory | 'Other';
  packSize: string;
  mrp: number;
  tradePrice: number;
  gstPercent: number;
  tradePriceWithTax: number;
  partyCount: number;
  partyNames: string[];
  routeCount: number;
  salespersonCount: number;
  orderCount: number;
  totalQuantity: number;
  avgUnitPrice: number;
  totalAmount: number;
}

export interface ProductWiseReport {
  scopeLabel: string;
  dateRangeLabel: string;
  isPersonalScope: boolean;
  distinctProducts: number;
  totalOrders: number;
  totalQuantity: number;
  totalAmount: number;
  uniquePartiesCount: number;
  uniqueRoutesCount: number;
  manualLumpSumVisitCount: number;
  manualLumpSumTotal: number;
  rows: ProductWiseRow[];
}

export function resolveDatePreset(
  preset: Exclude<ReportDatePreset, 'custom'>,
  todayIso: string
): { dateFrom: string; dateTo: string } {
  const safeToday = isValidDateKey(todayIso)
    ? todayIso
    : getLocalTodayIso();
  if (preset === 'today') {
    return { dateFrom: safeToday, dateTo: safeToday };
  }
  if (preset === 'this_month') {
    return { dateFrom: `${safeToday.slice(0, 7)}-01`, dateTo: safeToday };
  }
  if (preset === 'last_30_days') {
    return { dateFrom: shiftIsoDate(safeToday, -29), dateTo: safeToday };
  }
  return { dateFrom: '', dateTo: '' };
}

export function formatDateRangeSubtitle(
  dateFrom?: string,
  dateTo?: string
): string {
  const from = (dateFrom ?? '').trim();
  const to = (dateTo ?? '').trim();
  if (from && to) {
    if (from === to) return formatCompactDateLabel(from);
    return `${formatCompactDateLabel(from)} – ${formatCompactDateLabel(to)}`;
  }
  if (from) return `From ${formatCompactDateLabel(from)}`;
  if (to) return `Up to ${formatCompactDateLabel(to)}`;
  return 'All Dates';
}

interface ResolvedScope {
  allowedUidSet: Set<string> | null;
  effectiveSalespersonId: string;
  effectiveHqId: string;
  isPersonalScope: boolean;
  scopeLabel: string;
}

function resolveReportScope(params: {
  isAdmin: boolean;
  currentUserId?: string;
  allowedUserIds?: string[];
  salespersonId: string;
  hqId: string;
  usersById: Map<string, UserProfile>;
  hqsById: Map<string, HQ>;
}): ResolvedScope {
  const {
    isAdmin,
    currentUserId,
    allowedUserIds,
    salespersonId,
    hqId,
    usersById,
    hqsById,
  } = params;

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
  const isPersonalScope = !isAdmin && !hasTeamScope;
  const allowedUidSet = !isAdmin
    ? new Set(
        normalizedAllowedIds.length > 0
          ? normalizedAllowedIds
          : [currentUserId || '__unassigned_salesperson__']
      )
    : null;

  const effectiveSalespersonId = isPersonalScope
    ? currentUserId || '__unassigned_salesperson__'
    : hasTeamScope
      ? salespersonId !== 'all' && allowedUidSet?.has(salespersonId)
        ? salespersonId
        : 'all'
      : salespersonId;

  const effectiveHqId = isPersonalScope ? 'all' : hqId;

  const resolveName = (uid: string) => {
    const u = usersById.get(uid);
    return u?.displayName || u?.email || 'Salesperson';
  };

  const scopeParts: string[] = [];
  if (isPersonalScope) {
    const self = currentUserId ? usersById.get(currentUserId) : undefined;
    scopeParts.push(`Salesperson: ${resolveName(effectiveSalespersonId)}`);
    if (self?.hqName) scopeParts.push(`HQ: ${self.hqName}`);
  } else if (hasTeamScope) {
    if (effectiveSalespersonId !== 'all') {
      scopeParts.push(`Salesperson: ${resolveName(effectiveSalespersonId)}`);
    } else {
      const subCount = Math.max(
        1,
        normalizedAllowedIds.length -
          (currentUserId && allowedUidSet?.has(currentUserId) ? 1 : 0)
      );
      scopeParts.push(
        `My Team (Self + ${subCount} Subordinate${subCount === 1 ? '' : 's'})`
      );
    }
    if (effectiveHqId !== 'all') {
      const hq = hqsById.get(effectiveHqId);
      scopeParts.push(`HQ: ${hq ? `${hq.name} (${hq.code})` : effectiveHqId}`);
    }
  } else {
    scopeParts.push(
      effectiveSalespersonId !== 'all'
        ? `Salesperson: ${resolveName(effectiveSalespersonId)}`
        : 'All Salespeople'
    );
    if (effectiveHqId !== 'all') {
      const hq = hqsById.get(effectiveHqId);
      scopeParts.push(`HQ: ${hq ? `${hq.name} (${hq.code})` : effectiveHqId}`);
    } else {
      scopeParts.push('All HQs');
    }
  }

  return {
    allowedUidSet,
    effectiveSalespersonId,
    effectiveHqId,
    isPersonalScope,
    scopeLabel: scopeParts.join(' · '),
  };
}

function matchesDateRange(date: string, dateFrom?: string, dateTo?: string): boolean {
  const from = (dateFrom ?? '').trim();
  const to = (dateTo ?? '').trim();
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function resolveVisitRouteId(visit: Visit, dealer?: Dealer): string {
  return visit.routeId || dealer?.routeId || '';
}

function resolveVisitHqId(
  visit: Visit,
  dealer: Dealer | undefined,
  route: Route | undefined,
  owner: UserProfile | undefined
): string {
  return visit.hqId || dealer?.hqId || route?.hqId || owner?.hqId || '';
}

export function buildPartyWiseReport(
  params: PartyWiseReportParams
): PartyWiseReport {
  const {
    isAdmin = true,
    currentUserId,
    allowedUserIds,
    salespersonId = 'all',
    hqId = 'all',
    routeId = 'all',
    dateFrom = '',
    dateTo = '',
    search = '',
    includeZeroActivityParties = false,
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  } = params;

  const usersById = new Map(users.map((u) => [u.uid, u]));
  const hqsById = new Map(hqs.map((h) => [h.id, h]));
  const routesById = new Map(routes.map((r) => [r.id, r]));
  const dealersById = new Map(dealers.map((d) => [d.id, d]));
  const productsById = new Map(products.map((p) => [p.id, p]));

  const scope = resolveReportScope({
    isAdmin,
    currentUserId,
    allowedUserIds,
    salespersonId,
    hqId,
    usersById,
    hqsById,
  });

  const resolveRepName = (uid: string) => {
    const u = usersById.get(uid);
    return u?.displayName || u?.email || 'Salesperson';
  };

  const scopedDealers = dealers.filter((dealer) => {
    if (scope.allowedUidSet && !scope.allowedUidSet.has(dealer.ownerId)) return false;
    if (
      scope.effectiveSalespersonId !== 'all' &&
      dealer.ownerId !== scope.effectiveSalespersonId
    ) {
      return false;
    }
    if (scope.effectiveHqId !== 'all' && dealer.hqId !== scope.effectiveHqId) {
      return false;
    }
    if (routeId !== 'all' && dealer.routeId !== routeId) return false;
    return true;
  });

  const accum = new Map<
    string,
    {
      dealerId: string;
      dealerCode: string;
      dealerName: string;
      city: string;
      tier: DealerTier;
      routeId: string;
      routeName: string;
      hqName: string;
      salespersonId: string;
      salespersonName: string;
      totalVisits: number;
      completedVisits: number;
      cancelledVisits: number;
      orderCount: number;
      totalUnits: number;
      completedRevenue: number;
      pendingOrderValue: number;
      lastVisitDate: string;
      itemQtyByName: Map<string, number>;
    }
  >();

  if (includeZeroActivityParties) {
    for (const d of scopedDealers) {
      const route = routesById.get(d.routeId);
      const hq = hqsById.get(d.hqId);
      accum.set(d.id, {
        dealerId: d.id,
        dealerCode: d.code || '—',
        dealerName: d.name,
        city: d.city || '',
        tier: d.tier,
        routeId: d.routeId,
        routeName: d.routeName || route?.name || 'Unassigned Route',
        hqName: d.hqName || hq?.name || 'Unassigned HQ',
        salespersonId: d.ownerId,
        salespersonName: resolveRepName(d.ownerId),
        totalVisits: 0,
        completedVisits: 0,
        cancelledVisits: 0,
        orderCount: 0,
        totalUnits: 0,
        completedRevenue: 0,
        pendingOrderValue: 0,
        lastVisitDate: '',
        itemQtyByName: new Map(),
      });
    }
  }

  for (const visit of visits) {
    if (!matchesDateRange(visit.date, dateFrom, dateTo)) continue;
    if (scope.allowedUidSet && !scope.allowedUidSet.has(visit.ownerId)) continue;
    if (
      scope.effectiveSalespersonId !== 'all' &&
      visit.ownerId !== scope.effectiveSalespersonId
    ) {
      continue;
    }
    const dealer = dealersById.get(visit.dealerId);
    const resolvedRouteId = resolveVisitRouteId(visit, dealer);
    if (routeId !== 'all' && resolvedRouteId !== routeId) continue;

    const route = routesById.get(resolvedRouteId);
    const owner = usersById.get(visit.ownerId);
    const resolvedHqId = resolveVisitHqId(visit, dealer, route, owner);
    if (scope.effectiveHqId !== 'all' && resolvedHqId !== scope.effectiveHqId) {
      continue;
    }

    const hqName =
      dealer?.hqName ||
      route?.hqName ||
      hqsById.get(resolvedHqId)?.name ||
      owner?.hqName ||
      'Unassigned HQ';
    const routeName = dealer?.routeName || route?.name || 'Unassigned Route';

    let bucket = accum.get(visit.dealerId);
    if (!bucket) {
      bucket = {
        dealerId: visit.dealerId,
        dealerCode: dealer?.code || '—',
        dealerName: dealer?.name || 'Unknown Dealer',
        city: dealer?.city || '',
        tier: dealer?.tier || 'Standard',
        routeId: resolvedRouteId,
        routeName,
        hqName,
        salespersonId: visit.ownerId,
        salespersonName: resolveRepName(visit.ownerId),
        totalVisits: 0,
        completedVisits: 0,
        cancelledVisits: 0,
        orderCount: 0,
        totalUnits: 0,
        completedRevenue: 0,
        pendingOrderValue: 0,
        lastVisitDate: '',
        itemQtyByName: new Map(),
      };
      accum.set(visit.dealerId, bucket);
    }

    if (visit.status === 'Cancelled') {
      bucket.cancelledVisits += 1;
      continue;
    }

    bucket.totalVisits += 1;
    const orderVal = Number.isFinite(visit.orderValue) ? visit.orderValue : 0;
    if (visit.status === 'Completed') {
      bucket.completedVisits += 1;
      bucket.completedRevenue += orderVal;
    } else {
      bucket.pendingOrderValue += orderVal;
    }
    if (orderVal > 0) {
      bucket.orderCount += 1;
    }
    if (!bucket.lastVisitDate || visit.date > bucket.lastVisitDate) {
      bucket.lastVisitDate = visit.date;
    }

    const items = Array.isArray(visit.orderItems) ? visit.orderItems : [];
    for (const line of items) {
      if (!line.productId || line.quantity <= 0) continue;
      bucket.totalUnits += line.quantity;
      const productName =
        line.productName || productsById.get(line.productId)?.name || 'Product';
      bucket.itemQtyByName.set(
        productName,
        (bucket.itemQtyByName.get(productName) ?? 0) + line.quantity
      );
    }
  }

  const q = search.trim().toLowerCase();
  const rows: PartyWiseRow[] = Array.from(accum.values())
    .filter((b) => includeZeroActivityParties || b.totalVisits > 0)
    .filter((b) => {
      if (!q) return true;
      return [
        b.dealerName,
        b.dealerCode,
        b.city,
        b.routeName,
        b.hqName,
        b.salespersonName,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    })
    .map((b) => {
      const completedRevenue = roundMoney(b.completedRevenue);
      const pendingOrderValue = roundMoney(b.pendingOrderValue);
      const combinedRevenue = roundMoney(completedRevenue + pendingOrderValue);
      const itemsEntries = Array.from(b.itemQtyByName.entries()).sort(
        (a, c) => c[1] - a[1]
      );
      const itemsSummary =
        itemsEntries.length > 0
          ? itemsEntries
              .slice(0, 3)
              .map(([name, qty]) => `${name} ×${qty}`)
              .join(', ') +
            (itemsEntries.length > 3 ? ` +${itemsEntries.length - 3}` : '')
          : combinedRevenue > 0
            ? 'Lump-sum order'
            : '—';

      return {
        dealerId: b.dealerId,
        dealerCode: b.dealerCode,
        dealerName: b.dealerName,
        city: b.city,
        tier: b.tier,
        routeId: b.routeId,
        routeName: b.routeName,
        hqName: b.hqName,
        salespersonId: b.salespersonId,
        salespersonName: b.salespersonName,
        totalVisits: b.totalVisits,
        completedVisits: b.completedVisits,
        cancelledVisits: b.cancelledVisits,
        orderCount: b.orderCount,
        totalUnits: b.totalUnits,
        completedRevenue,
        pendingOrderValue,
        combinedRevenue,
        lastVisitDate: b.lastVisitDate,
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

  const activeParties = rows.filter((r) => r.totalVisits > 0).length;
  const totalVisits = rows.reduce((s, r) => s + r.totalVisits, 0);
  const completedVisits = rows.reduce((s, r) => s + r.completedVisits, 0);
  const totalOrders = rows.reduce((s, r) => s + r.orderCount, 0);
  const totalUnits = rows.reduce((s, r) => s + r.totalUnits, 0);
  const completedRevenue = roundMoney(
    rows.reduce((s, r) => s + r.completedRevenue, 0)
  );
  const pendingOrderValue = roundMoney(
    rows.reduce((s, r) => s + r.pendingOrderValue, 0)
  );

  return {
    scopeLabel: scope.scopeLabel,
    dateRangeLabel: formatDateRangeSubtitle(dateFrom, dateTo),
    isPersonalScope: scope.isPersonalScope,
    totalPartiesInScope: scopedDealers.length,
    activeParties,
    totalVisits,
    completedVisits,
    totalOrders,
    totalUnits,
    completedRevenue,
    pendingOrderValue,
    combinedRevenue: roundMoney(completedRevenue + pendingOrderValue),
    rows,
  };
}

export function buildRouteWiseReport(
  params: RouteWiseReportParams
): RouteWiseReport {
  const {
    isAdmin = true,
    currentUserId,
    allowedUserIds,
    salespersonId = 'all',
    hqId = 'all',
    dateFrom = '',
    dateTo = '',
    search = '',
    includeUnvisitedRoutes = true,
    visits,
    dealers,
    routes,
    hqs,
    users,
  } = params;

  const usersById = new Map(users.map((u) => [u.uid, u]));
  const hqsById = new Map(hqs.map((h) => [h.id, h]));
  const routesById = new Map(routes.map((r) => [r.id, r]));
  const dealersById = new Map(dealers.map((d) => [d.id, d]));

  const scope = resolveReportScope({
    isAdmin,
    currentUserId,
    allowedUserIds,
    salespersonId,
    hqId,
    usersById,
    hqsById,
  });

  const resolveRepName = (uid: string, fallback = 'Unassigned') => {
    if (!uid) return fallback;
    const u = usersById.get(uid);
    return u?.displayName || u?.email || fallback;
  };

  const scopedRoutes = routes.filter((route) => {
    const routeRepId = route.assignedUserId || route.ownerId;
    if (
      scope.allowedUidSet &&
      !scope.allowedUidSet.has(route.assignedUserId) &&
      !scope.allowedUidSet.has(route.ownerId)
    ) {
      return false;
    }
    if (
      scope.effectiveSalespersonId !== 'all' &&
      routeRepId !== scope.effectiveSalespersonId &&
      route.ownerId !== scope.effectiveSalespersonId
    ) {
      return false;
    }
    if (scope.effectiveHqId !== 'all' && route.hqId !== scope.effectiveHqId) {
      return false;
    }
    return true;
  });

  const scopedDealers = dealers.filter((dealer) => {
    if (scope.allowedUidSet && !scope.allowedUidSet.has(dealer.ownerId)) return false;
    if (
      scope.effectiveSalespersonId !== 'all' &&
      dealer.ownerId !== scope.effectiveSalespersonId
    ) {
      return false;
    }
    if (scope.effectiveHqId !== 'all' && dealer.hqId !== scope.effectiveHqId) {
      return false;
    }
    return true;
  });

  const mappedDealersByRoute = new Map<string, Set<string>>();
  for (const dealer of scopedDealers) {
    const rKey = dealer.routeId || '__unassigned__';
    const set = mappedDealersByRoute.get(rKey) ?? new Set<string>();
    set.add(dealer.id);
    mappedDealersByRoute.set(rKey, set);
  }

  const accum = new Map<
    string,
    {
      routeId: string;
      routeCode: string;
      routeName: string;
      visitDay: string;
      status: RouteStatus | 'Unassigned';
      hqId: string;
      hqName: string;
      assignedUserId: string;
      assignedUserName: string;
      visitedDealerIds: Set<string>;
      totalVisits: number;
      completedVisits: number;
      cancelledVisits: number;
      orderCount: number;
      totalUnits: number;
      completedRevenue: number;
      pendingOrderValue: number;
      lastVisitDate: string;
    }
  >();

  for (const route of scopedRoutes) {
    const repId = route.assignedUserId || route.ownerId;
    accum.set(route.id, {
      routeId: route.id,
      routeCode: route.code || '—',
      routeName: route.name,
      visitDay: route.visitDay || 'Flexible',
      status: route.status,
      hqId: route.hqId,
      hqName: route.hqName || hqsById.get(route.hqId)?.name || 'Unassigned HQ',
      assignedUserId: repId,
      assignedUserName:
        route.assignedUserName || resolveRepName(repId, 'Unassigned'),
      visitedDealerIds: new Set(),
      totalVisits: 0,
      completedVisits: 0,
      cancelledVisits: 0,
      orderCount: 0,
      totalUnits: 0,
      completedRevenue: 0,
      pendingOrderValue: 0,
      lastVisitDate: '',
    });
  }

  const allVisitedDealerIds = new Set<string>();

  for (const visit of visits) {
    if (!matchesDateRange(visit.date, dateFrom, dateTo)) continue;
    if (scope.allowedUidSet && !scope.allowedUidSet.has(visit.ownerId)) continue;
    if (
      scope.effectiveSalespersonId !== 'all' &&
      visit.ownerId !== scope.effectiveSalespersonId
    ) {
      continue;
    }

    const dealer = dealersById.get(visit.dealerId);
    const resolvedRouteId = resolveVisitRouteId(visit, dealer) || '__unassigned__';
    const route =
      resolvedRouteId !== '__unassigned__'
        ? routesById.get(resolvedRouteId)
        : undefined;
    const owner = usersById.get(visit.ownerId);
    const resolvedHqId = resolveVisitHqId(visit, dealer, route, owner);
    if (scope.effectiveHqId !== 'all' && resolvedHqId !== scope.effectiveHqId) {
      continue;
    }

    let bucket = accum.get(resolvedRouteId);
    if (!bucket) {
      bucket = {
        routeId: resolvedRouteId,
        routeCode: route?.code || '—',
        routeName:
          route?.name ||
          dealer?.routeName ||
          (resolvedRouteId === '__unassigned__'
            ? 'Unassigned Route'
            : resolvedRouteId),
        visitDay: route?.visitDay || '—',
        status: route ? route.status : 'Unassigned',
        hqId: resolvedHqId,
        hqName:
          route?.hqName ||
          dealer?.hqName ||
          hqsById.get(resolvedHqId)?.name ||
          owner?.hqName ||
          'Unassigned HQ',
        assignedUserId: route?.assignedUserId || visit.ownerId,
        assignedUserName:
          route?.assignedUserName || resolveRepName(visit.ownerId),
        visitedDealerIds: new Set(),
        totalVisits: 0,
        completedVisits: 0,
        cancelledVisits: 0,
        orderCount: 0,
        totalUnits: 0,
        completedRevenue: 0,
        pendingOrderValue: 0,
        lastVisitDate: '',
      };
      accum.set(resolvedRouteId, bucket);
    }

    if (visit.status === 'Cancelled') {
      bucket.cancelledVisits += 1;
      continue;
    }

    bucket.totalVisits += 1;
    bucket.visitedDealerIds.add(visit.dealerId);
    allVisitedDealerIds.add(visit.dealerId);

    const orderVal = Number.isFinite(visit.orderValue) ? visit.orderValue : 0;
    if (visit.status === 'Completed') {
      bucket.completedVisits += 1;
      bucket.completedRevenue += orderVal;
    } else {
      bucket.pendingOrderValue += orderVal;
    }
    if (orderVal > 0) {
      bucket.orderCount += 1;
    }
    if (!bucket.lastVisitDate || visit.date > bucket.lastVisitDate) {
      bucket.lastVisitDate = visit.date;
    }

    const items = Array.isArray(visit.orderItems) ? visit.orderItems : [];
    for (const line of items) {
      if (line.quantity > 0) bucket.totalUnits += line.quantity;
    }
  }

  const q = search.trim().toLowerCase();
  const rows: RouteWiseRow[] = Array.from(accum.values())
    .filter((b) => includeUnvisitedRoutes || b.totalVisits > 0)
    .filter((b) => {
      if (!q) return true;
      return [
        b.routeCode,
        b.routeName,
        b.hqName,
        b.assignedUserName,
        b.visitDay,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    })
    .map((b) => {
      const mappedCount = mappedDealersByRoute.get(b.routeId)?.size ?? 0;
      const visitedCount = b.visitedDealerIds.size;
      const dealerCoveragePct =
        mappedCount > 0
          ? Math.min(100, Math.round((visitedCount / mappedCount) * 100))
          : visitedCount > 0
            ? 100
            : 0;
      const completionRatePct =
        b.totalVisits > 0
          ? Math.round((b.completedVisits / b.totalVisits) * 100)
          : 0;
      const completedRevenue = roundMoney(b.completedRevenue);
      const pendingOrderValue = roundMoney(b.pendingOrderValue);

      return {
        routeId: b.routeId,
        routeCode: b.routeCode,
        routeName: b.routeName,
        visitDay: b.visitDay,
        status: b.status,
        hqId: b.hqId,
        hqName: b.hqName,
        assignedUserId: b.assignedUserId,
        assignedUserName: b.assignedUserName,
        mappedDealerCount: mappedCount,
        uniqueDealersVisited: visitedCount,
        dealerCoveragePct,
        totalVisits: b.totalVisits,
        completedVisits: b.completedVisits,
        cancelledVisits: b.cancelledVisits,
        completionRatePct,
        orderCount: b.orderCount,
        totalUnits: b.totalUnits,
        completedRevenue,
        pendingOrderValue,
        combinedRevenue: roundMoney(completedRevenue + pendingOrderValue),
        lastVisitDate: b.lastVisitDate,
      };
    })
    .sort((a, b) =>
      b.completedRevenue !== a.completedRevenue
        ? b.completedRevenue - a.completedRevenue
        : b.totalVisits !== a.totalVisits
          ? b.totalVisits - a.totalVisits
          : a.routeName.localeCompare(b.routeName)
    );

  const visitedRoutesCount = rows.filter((r) => r.totalVisits > 0).length;
  const totalVisits = rows.reduce((s, r) => s + r.totalVisits, 0);
  const completedVisits = rows.reduce((s, r) => s + r.completedVisits, 0);
  const totalOrders = rows.reduce((s, r) => s + r.orderCount, 0);
  const totalUnits = rows.reduce((s, r) => s + r.totalUnits, 0);
  const completedRevenue = roundMoney(
    rows.reduce((s, r) => s + r.completedRevenue, 0)
  );
  const pendingOrderValue = roundMoney(
    rows.reduce((s, r) => s + r.pendingOrderValue, 0)
  );
  const totalMappedDealers = scopedDealers.length;
  const dealerCoveragePct =
    totalMappedDealers > 0
      ? Math.min(
          100,
          Math.round((allVisitedDealerIds.size / totalMappedDealers) * 100)
        )
      : 0;

  return {
    scopeLabel: scope.scopeLabel,
    dateRangeLabel: formatDateRangeSubtitle(dateFrom, dateTo),
    isPersonalScope: scope.isPersonalScope,
    totalRoutesInScope: scopedRoutes.length,
    visitedRoutesCount,
    totalMappedDealers,
    uniqueDealersVisited: allVisitedDealerIds.size,
    dealerCoveragePct,
    totalVisits,
    completedVisits,
    totalOrders,
    totalUnits,
    completedRevenue,
    pendingOrderValue,
    combinedRevenue: roundMoney(completedRevenue + pendingOrderValue),
    rows,
  };
}

export function buildProductWiseReport(
  params: ProductWiseReportParams
): ProductWiseReport {
  const {
    isAdmin = true,
    currentUserId,
    allowedUserIds,
    salespersonId = 'all',
    hqId = 'all',
    routeId = 'all',
    category = 'All',
    dateFrom = '',
    dateTo = '',
    search = '',
    visits,
    dealers,
    routes,
    hqs,
    users,
    products,
  } = params;

  const usersById = new Map(users.map((u) => [u.uid, u]));
  const hqsById = new Map(hqs.map((h) => [h.id, h]));
  const routesById = new Map(routes.map((r) => [r.id, r]));
  const dealersById = new Map(dealers.map((d) => [d.id, d]));
  const productsById = new Map(products.map((p) => [p.id, p]));

  const scope = resolveReportScope({
    isAdmin,
    currentUserId,
    allowedUserIds,
    salespersonId,
    hqId,
    usersById,
    hqsById,
  });

  const accum = new Map<
    string,
    {
      productId: string;
      productCode: string;
      productName: string;
      category: ProductCategory | 'Other';
      packSize: string;
      mrp: number;
      tradePrice: number;
      gstPercent: number;
      tradePriceWithTax: number;
      partyIds: Set<string>;
      partyNames: Set<string>;
      routeIds: Set<string>;
      salespersonIds: Set<string>;
      visitIds: Set<string>;
      totalQuantity: number;
      totalAmount: number;
    }
  >();

  let manualLumpSumVisitCount = 0;
  let manualLumpSumTotal = 0;

  for (const visit of visits) {
    if (visit.status === 'Cancelled') continue;
    if (!matchesDateRange(visit.date, dateFrom, dateTo)) continue;
    if (scope.allowedUidSet && !scope.allowedUidSet.has(visit.ownerId)) continue;
    if (
      scope.effectiveSalespersonId !== 'all' &&
      visit.ownerId !== scope.effectiveSalespersonId
    ) {
      continue;
    }

    const dealer = dealersById.get(visit.dealerId);
    const resolvedRouteId = resolveVisitRouteId(visit, dealer);
    if (routeId !== 'all' && resolvedRouteId !== routeId) continue;

    const route = routesById.get(resolvedRouteId);
    const owner = usersById.get(visit.ownerId);
    const resolvedHqId = resolveVisitHqId(visit, dealer, route, owner);
    if (scope.effectiveHqId !== 'all' && resolvedHqId !== scope.effectiveHqId) {
      continue;
    }

    const items = Array.isArray(visit.orderItems) ? visit.orderItems : [];
    const validItems = items.filter((line) => line.productId && line.quantity > 0);

    if (validItems.length === 0) {
      if (visit.orderValue > 0) {
        manualLumpSumVisitCount += 1;
        manualLumpSumTotal += visit.orderValue;
      }
      continue;
    }

    const partyName = dealer?.name || 'Unknown Dealer';
    for (const line of validItems) {
      const catalog = productsById.get(line.productId);
      const prodCategory: ProductCategory | 'Other' = catalog?.category || 'Other';
      if (category !== 'All' && prodCategory !== category) continue;

      const productCode = line.productCode || catalog?.code || '—';
      const productName = line.productName || catalog?.name || 'Product';
      const packSize = line.packSize || catalog?.packSize || '';
      const mrp = catalog?.mrp ?? 0;
      const tradePrice = catalog?.tradePrice ?? 0;
      const gstPercent = catalog?.gstPercent ?? 0;
      const tradePriceWithTax =
        typeof catalog?.tradePriceWithTax === 'number' &&
        catalog.tradePriceWithTax > 0
          ? catalog.tradePriceWithTax
          : tradePrice > 0
            ? calculateTradePriceWithTax(tradePrice, gstPercent)
            : 0;

      const lineTotal = roundMoney(
        Number.isFinite(line.lineTotal)
          ? line.lineTotal
          : line.quantity * line.unitPrice
      );

      const existing = accum.get(line.productId);
      if (existing) {
        existing.partyIds.add(visit.dealerId);
        existing.partyNames.add(partyName);
        if (resolvedRouteId) existing.routeIds.add(resolvedRouteId);
        existing.salespersonIds.add(visit.ownerId);
        existing.visitIds.add(visit.id);
        existing.totalQuantity += line.quantity;
        existing.totalAmount = roundMoney(existing.totalAmount + lineTotal);
      } else {
        accum.set(line.productId, {
          productId: line.productId,
          productCode,
          productName,
          category: prodCategory,
          packSize,
          mrp,
          tradePrice,
          gstPercent,
          tradePriceWithTax,
          partyIds: new Set([visit.dealerId]),
          partyNames: new Set([partyName]),
          routeIds: new Set(resolvedRouteId ? [resolvedRouteId] : []),
          salespersonIds: new Set([visit.ownerId]),
          visitIds: new Set([visit.id]),
          totalQuantity: line.quantity,
          totalAmount: lineTotal,
        });
      }
    }
  }

  const q = search.trim().toLowerCase();
  const uniqueParties = new Set<string>();
  const uniqueRoutes = new Set<string>();
  const uniqueOrderVisits = new Set<string>();

  const rows: ProductWiseRow[] = Array.from(accum.values())
    .filter((b) => {
      if (!q) return true;
      return [
        b.productCode,
        b.productName,
        b.category,
        b.packSize,
        ...Array.from(b.partyNames),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    })
    .map((b) => {
      for (const pid of b.partyIds) uniqueParties.add(pid);
      for (const rid of b.routeIds) uniqueRoutes.add(rid);
      for (const vid of b.visitIds) uniqueOrderVisits.add(vid);
      const avgUnitPrice =
        b.totalQuantity > 0 ? roundMoney(b.totalAmount / b.totalQuantity) : 0;
      return {
        productId: b.productId,
        productCode: b.productCode,
        productName: b.productName,
        category: b.category,
        packSize: b.packSize,
        mrp: b.mrp,
        tradePrice: b.tradePrice,
        gstPercent: b.gstPercent,
        tradePriceWithTax: b.tradePriceWithTax,
        partyCount: b.partyIds.size,
        partyNames: Array.from(b.partyNames).sort((a, c) => a.localeCompare(c)),
        routeCount: b.routeIds.size,
        salespersonCount: b.salespersonIds.size,
        orderCount: b.visitIds.size,
        totalQuantity: b.totalQuantity,
        avgUnitPrice,
        totalAmount: roundMoney(b.totalAmount),
      };
    })
    .sort((a, b) =>
      b.totalAmount !== a.totalAmount
        ? b.totalAmount - a.totalAmount
        : b.totalQuantity !== a.totalQuantity
          ? b.totalQuantity - a.totalQuantity
          : a.productName.localeCompare(b.productName)
    );

  const totalQuantity = rows.reduce((s, r) => s + r.totalQuantity, 0);
  const totalAmount = roundMoney(rows.reduce((s, r) => s + r.totalAmount, 0));

  return {
    scopeLabel: scope.scopeLabel,
    dateRangeLabel: formatDateRangeSubtitle(dateFrom, dateTo),
    isPersonalScope: scope.isPersonalScope,
    distinctProducts: rows.length,
    totalOrders: uniqueOrderVisits.size,
    totalQuantity,
    totalAmount,
    uniquePartiesCount: uniqueParties.size,
    uniqueRoutesCount: uniqueRoutes.size,
    manualLumpSumVisitCount,
    manualLumpSumTotal: roundMoney(manualLumpSumTotal),
    rows,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  return `"${raw.replace(/"/g, '""')}"`;
}

function csvLine(values: Array<string | number | null | undefined>): string {
  return values.map(escapeCsvCell).join(',');
}

export function formatPartyWiseCsv(
  report: PartyWiseReport,
  companyName: string,
  companyAddress: string
): string {
  const lines: string[] = [
    csvLine([`${companyName} — Party-Wise Report`]),
    csvLine(['Address', companyAddress]),
    csvLine(['Period', report.dateRangeLabel]),
    csvLine(['Scope', report.scopeLabel]),
    '',
    csvLine(
      report.isPersonalScope
        ? [
            'Dealer Code',
            'Party (Dealer) Name',
            'City',
            'Tier',
            'Route',
            'HQ',
            'Visits',
            'Completed',
            'Orders',
            'Units',
            'Completed Revenue (INR)',
            'Pending Orders (INR)',
            'Last Visit',
            'Products Ordered',
          ]
        : [
            'Dealer Code',
            'Party (Dealer) Name',
            'City',
            'Tier',
            'Route',
            'HQ',
            'Salesperson',
            'Visits',
            'Completed',
            'Orders',
            'Units',
            'Completed Revenue (INR)',
            'Pending Orders (INR)',
            'Last Visit',
            'Products Ordered',
          ]
    ),
  ];

  for (const r of report.rows) {
    lines.push(
      csvLine(
        report.isPersonalScope
          ? [
              r.dealerCode,
              r.dealerName,
              r.city,
              r.tier,
              r.routeName,
              r.hqName,
              r.totalVisits,
              r.completedVisits,
              r.orderCount,
              r.totalUnits,
              r.completedRevenue,
              r.pendingOrderValue,
              r.lastVisitDate,
              r.itemsSummary,
            ]
          : [
              r.dealerCode,
              r.dealerName,
              r.city,
              r.tier,
              r.routeName,
              r.hqName,
              r.salespersonName,
              r.totalVisits,
              r.completedVisits,
              r.orderCount,
              r.totalUnits,
              r.completedRevenue,
              r.pendingOrderValue,
              r.lastVisitDate,
              r.itemsSummary,
            ]
      )
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function formatRouteWiseCsv(
  report: RouteWiseReport,
  companyName: string,
  companyAddress: string
): string {
  const lines: string[] = [
    csvLine([`${companyName} — Route-Wise Report`]),
    csvLine(['Address', companyAddress]),
    csvLine(['Period', report.dateRangeLabel]),
    csvLine(['Scope', report.scopeLabel]),
    '',
    csvLine(
      report.isPersonalScope
        ? [
            'Route Code',
            'Route Name',
            'Visit Day',
            'HQ',
            'Mapped Dealers',
            'Dealers Visited',
            'Coverage %',
            'Visits',
            'Completed',
            'Completion %',
            'Orders',
            'Units',
            'Completed Revenue (INR)',
            'Pending Orders (INR)',
            'Last Visit',
          ]
        : [
            'Route Code',
            'Route Name',
            'Visit Day',
            'HQ',
            'Assigned Rep',
            'Mapped Dealers',
            'Dealers Visited',
            'Coverage %',
            'Visits',
            'Completed',
            'Completion %',
            'Orders',
            'Units',
            'Completed Revenue (INR)',
            'Pending Orders (INR)',
            'Last Visit',
          ]
    ),
  ];

  for (const r of report.rows) {
    lines.push(
      csvLine(
        report.isPersonalScope
          ? [
              r.routeCode,
              r.routeName,
              r.visitDay,
              r.hqName,
              r.mappedDealerCount,
              r.uniqueDealersVisited,
              `${r.dealerCoveragePct}%`,
              r.totalVisits,
              r.completedVisits,
              `${r.completionRatePct}%`,
              r.orderCount,
              r.totalUnits,
              r.completedRevenue,
              r.pendingOrderValue,
              r.lastVisitDate,
            ]
          : [
              r.routeCode,
              r.routeName,
              r.visitDay,
              r.hqName,
              r.assignedUserName,
              r.mappedDealerCount,
              r.uniqueDealersVisited,
              `${r.dealerCoveragePct}%`,
              r.totalVisits,
              r.completedVisits,
              `${r.completionRatePct}%`,
              r.orderCount,
              r.totalUnits,
              r.completedRevenue,
              r.pendingOrderValue,
              r.lastVisitDate,
            ]
      )
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function formatProductWiseCsv(
  report: ProductWiseReport,
  companyName: string,
  companyAddress: string
): string {
  const lines: string[] = [
    csvLine([`${companyName} — Product-Wise Report`]),
    csvLine(['Address', companyAddress]),
    csvLine(['Period', report.dateRangeLabel]),
    csvLine(['Scope', report.scopeLabel]),
    '',
    csvLine([
      'Product Code',
      'Product Name',
      'Category',
      'Pack Size',
      'MRP (INR)',
      'Trade Price (INR)',
      'GST %',
      'Trade Price w/ Tax (INR)',
      'Parties Ordering',
      'Routes',
      'Orders',
      'Total Qty',
      'Avg Rate (INR)',
      'Total Value (INR)',
    ]),
  ];

  for (const r of report.rows) {
    lines.push(
      csvLine([
        r.productCode,
        r.productName,
        r.category,
        r.packSize,
        r.mrp,
        r.tradePrice,
        r.gstPercent,
        r.tradePriceWithTax,
        r.partyCount,
        r.routeCount,
        r.orderCount,
        r.totalQuantity,
        r.avgUnitPrice,
        r.totalAmount,
      ])
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
