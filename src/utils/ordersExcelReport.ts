import * as XLSX from 'xlsx';
import {
  Dealer,
  HQ,
  OrderDiscountType,
  Product,
  ProductCategory,
  Route,
  UserProfile,
  Visit,
  VisitStatus,
} from '../types';
import {
  calculateOrderLineBreakdown,
  calculateOrderSummary,
} from './orderBilling';
import { formatRoleBadge } from './roleHierarchy';
import { formatDateRangeSubtitle } from './reportsEngine';
import { formatTime12h, isTelephonicOrder, roundMoney } from './visitLogic';

export type OrdersExcelChannelFilter = 'All' | 'Field' | 'Telephonic';
export type OrdersExcelStatusFilter = 'All' | 'Completed';

export interface OrdersExcelReportParams {
  isAdmin?: boolean;
  currentUserId?: string;
  allowedUserIds?: string[];
  salespersonId?: string;
  hqId?: string;
  routeId?: string;
  dateFrom?: string;
  dateTo?: string;
  orderChannel?: OrdersExcelChannelFilter;
  statusFilter?: OrdersExcelStatusFilter;
  search?: string;
  visits: Visit[];
  dealers: Dealer[];
  routes: Route[];
  hqs: HQ[];
  users: UserProfile[];
  products: Product[];
}

export interface OrderSummaryExcelRow {
  visitId: string;
  date: string;
  time: string;
  orderChannel: 'Field Visit' | 'Telephonic Order';
  purpose: string;
  status: VisitStatus;
  salespersonId: string;
  salespersonName: string;
  salespersonRole: string;
  hqId: string;
  hqName: string;
  routeId: string;
  routeCode: string;
  routeName: string;
  visitDay: string;
  dealerId: string;
  dealerCode: string;
  dealerName: string;
  contactName: string;
  phone: string;
  city: string;
  tier: string;
  itemLinesCount: number;
  paidQty: number;
  freeQty: number;
  totalUnits: number;
  tradeValue: number;
  gstAmount: number;
  grossTotal: number;
  discountType: OrderDiscountType | 'none';
  discountPercent: number;
  discountAmount: number;
  netOrderValue: number;
  productsSummary: string;
  outcome: string;
  notes: string;
}

export interface OrderItemExcelRow {
  visitId: string;
  date: string;
  time: string;
  orderChannel: 'Field Visit' | 'Telephonic Order';
  status: VisitStatus;
  salespersonId: string;
  salespersonName: string;
  salespersonRole: string;
  hqName: string;
  routeCode: string;
  routeName: string;
  dealerCode: string;
  dealerName: string;
  contactName: string;
  phone: string;
  city: string;
  productCode: string;
  productName: string;
  category: ProductCategory | 'Other' | 'Manual Order';
  packSize: string;
  mrp: number;
  tradePrice: number;
  paidQty: number;
  freeQty: number;
  totalQty: number;
  tradeValue: number;
  gstPercent: number;
  gstAmount: number;
  lineTotal: number;
  orderDiscountAmount: number;
  orderNetValue: number;
  notes: string;
  isLumpSum: boolean;
}

export interface DateSalesmanRouteRow {
  key: string;
  date: string;
  salespersonId: string;
  salespersonName: string;
  salespersonRole: string;
  hqName: string;
  routeId: string;
  routeCode: string;
  routeName: string;
  orderCount: number;
  partyCount: number;
  fieldOrderCount: number;
  telephonicOrderCount: number;
  itemLinesCount: number;
  paidQty: number;
  freeQty: number;
  totalUnits: number;
  tradeValue: number;
  gstAmount: number;
  grossTotal: number;
  discountAmount: number;
  netOrderValue: number;
}

export interface SalesmanRouteSummaryRow {
  key: string;
  salespersonId: string;
  salespersonName: string;
  salespersonRole: string;
  hqName: string;
  routeId: string;
  routeCode: string;
  routeName: string;
  activeDatesCount: number;
  orderCount: number;
  partyCount: number;
  fieldOrderCount: number;
  telephonicOrderCount: number;
  paidQty: number;
  freeQty: number;
  totalUnits: number;
  tradeValue: number;
  gstAmount: number;
  grossTotal: number;
  discountAmount: number;
  netOrderValue: number;
}

export interface OrdersExcelReport {
  scopeLabel: string;
  dateRangeLabel: string;
  filterSummary: string;
  isPersonalScope: boolean;
  totalOrders: number;
  totalItemLines: number;
  totalPaidQty: number;
  totalFreeQty: number;
  totalUnits: number;
  totalTradeValue: number;
  totalGstAmount: number;
  totalGrossValue: number;
  totalDiscountAmount: number;
  totalNetOrderValue: number;
  uniqueDatesCount: number;
  uniqueSalespeopleCount: number;
  uniqueRoutesCount: number;
  uniquePartiesCount: number;
  orderRows: OrderSummaryExcelRow[];
  itemRows: OrderItemExcelRow[];
  dateSalesmanRouteRows: DateSalesmanRouteRow[];
  salesmanRouteRows: SalesmanRouteSummaryRow[];
}

function matchesDateRange(date: string, dateFrom?: string, dateTo?: string): boolean {
  const from = (dateFrom ?? '').trim();
  const to = (dateTo ?? '').trim();
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function sanitizeFileSegment(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function computeAutoColumnWidths(
  rows: Array<Array<string | number>>
): Array<{ wch: number }> {
  const maxLengths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      if ((maxLengths[idx] ?? 0) < len) {
        maxLengths[idx] = len;
      }
    });
  }
  return maxLengths.map((len) => ({
    wch: Math.min(42, Math.max(10, len + 3)),
  }));
}

export function buildOrdersExcelReport(
  params: OrdersExcelReportParams
): OrdersExcelReport {
  const {
    isAdmin = true,
    currentUserId,
    allowedUserIds,
    salespersonId = 'all',
    hqId = 'all',
    routeId = 'all',
    dateFrom = '',
    dateTo = '',
    orderChannel = 'All',
    statusFilter = 'All',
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

  // Enforce strict hierarchy scope: MR = self, ASM/ZSM = self + subordinates, Admin = all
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

  const resolveRep = (uid: string) => {
    const u = usersById.get(uid);
    return {
      name: u?.displayName || u?.email || 'Salesperson',
      role: u ? formatRoleBadge(u.role) : 'MR',
      hqId: u?.hqId || '',
      hqName: u?.hqName || '',
    };
  };

  const scopeParts: string[] = [];
  if (isPersonalScope) {
    const rep = resolveRep(effectiveSalespersonId);
    scopeParts.push(`Salesman: ${rep.name}`);
    if (rep.hqName) scopeParts.push(`HQ: ${rep.hqName}`);
  } else if (hasTeamScope) {
    if (effectiveSalespersonId !== 'all') {
      scopeParts.push(`Salesman: ${resolveRep(effectiveSalespersonId).name}`);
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
  } else {
    scopeParts.push(
      effectiveSalespersonId !== 'all'
        ? `Salesman: ${resolveRep(effectiveSalespersonId).name}`
        : 'All Salesmen'
    );
    if (effectiveHqId !== 'all') {
      const hq = hqsById.get(effectiveHqId);
      scopeParts.push(`HQ: ${hq ? `${hq.name} (${hq.code})` : effectiveHqId}`);
    }
  }

  const filterParts: string[] = [];
  if (routeId !== 'all') {
    const rt = routesById.get(routeId);
    filterParts.push(`Route: ${rt ? `${rt.code} — ${rt.name}` : routeId}`);
  } else {
    filterParts.push('Route: All Routes');
  }
  if (orderChannel !== 'All') {
    filterParts.push(
      `Channel: ${orderChannel === 'Telephonic' ? 'Telephonic Orders' : 'Field Visits'}`
    );
  }
  if (statusFilter === 'Completed') {
    filterParts.push('Status: Completed Only');
  }
  if (search.trim()) {
    filterParts.push(`Search: "${search.trim()}"`);
  }

  const q = search.trim().toLowerCase();
  const orderRows: OrderSummaryExcelRow[] = [];
  const itemRows: OrderItemExcelRow[] = [];

  for (const visit of visits) {
    if (visit.status === 'Cancelled') continue;
    if (statusFilter === 'Completed' && visit.status !== 'Completed') continue;
    if (!matchesDateRange(visit.date, dateFrom, dateTo)) continue;
    if (allowedUidSet && !allowedUidSet.has(visit.ownerId)) continue;
    if (
      effectiveSalespersonId !== 'all' &&
      visit.ownerId !== effectiveSalespersonId
    ) {
      continue;
    }

    const telephonic = isTelephonicOrder(visit);
    if (orderChannel === 'Telephonic' && !telephonic) continue;
    if (orderChannel === 'Field' && telephonic) continue;

    const validItems = (Array.isArray(visit.orderItems) ? visit.orderItems : []).filter(
      (line) => line.productId && (line.quantity > 0 || (line.freeQuantity ?? 0) > 0)
    );
    const hasOrderValue = Number.isFinite(visit.orderValue) && visit.orderValue > 0;
    if (validItems.length === 0 && !hasOrderValue) continue;

    const dealer = dealersById.get(visit.dealerId);
    const resolvedRouteId = visit.routeId || dealer?.routeId || '';
    if (routeId !== 'all' && resolvedRouteId !== routeId) continue;

    const route = resolvedRouteId ? routesById.get(resolvedRouteId) : undefined;
    const rep = resolveRep(visit.ownerId);
    const resolvedHqId = visit.hqId || dealer?.hqId || route?.hqId || rep.hqId || '';
    if (effectiveHqId !== 'all' && resolvedHqId !== effectiveHqId) continue;

    const hqName =
      dealer?.hqName ||
      route?.hqName ||
      hqsById.get(resolvedHqId)?.name ||
      rep.hqName ||
      'Unassigned HQ';
    const routeCode = route?.code || '—';
    const routeName = route?.name || dealer?.routeName || 'Unassigned Route';
    const visitDay = route?.visitDay || '—';
    const dealerCode = dealer?.code || '—';
    const dealerName = dealer?.name || 'Unknown Dealer';
    const contactName = dealer?.contactName || '';
    const phone = dealer?.phone || '';
    const city = dealer?.city || '';
    const tier = dealer?.tier || 'Standard';

    if (q) {
      const productHaystack = validItems
        .map((line) => `${line.productCode} ${line.productName}`)
        .join(' ');
      const haystack = [
        visit.date,
        visit.id,
        rep.name,
        rep.role,
        hqName,
        routeCode,
        routeName,
        dealerCode,
        dealerName,
        city,
        phone,
        visit.purpose,
        productHaystack,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) continue;
    }

    const hasDiscount =
      (visit.discountAmount ?? 0) > 0 || (visit.discountPercent ?? 0) > 0;
    const summary = calculateOrderSummary(
      validItems,
      hasOrderValue ? visit.orderValue : 0,
      hasDiscount
        ? {
            discountType: visit.discountType === 'amount' ? 'amount' : 'percent',
            discountPercent: visit.discountPercent ?? 0,
            discountAmount: visit.discountAmount ?? 0,
          }
        : undefined
    );

    const channelLabel: 'Field Visit' | 'Telephonic Order' = telephonic
      ? 'Telephonic Order'
      : 'Field Visit';
    const formattedTime = visit.scheduledTime
      ? formatTime12h(visit.scheduledTime)
      : '—';

    const productsSummary =
      validItems.length > 0
        ? validItems
            .map((line) => {
              const name =
                line.productName ||
                productsById.get(line.productId)?.name ||
                'Product';
              const freePart =
                (line.freeQuantity ?? 0) > 0 ? `+${line.freeQuantity}F` : '';
              return `${name} ×${line.quantity}${freePart}`;
            })
            .join(', ')
        : 'Lump-sum order (no product lines)';

    orderRows.push({
      visitId: visit.id,
      date: visit.date,
      time: formattedTime,
      orderChannel: channelLabel,
      purpose: visit.purpose,
      status: visit.status,
      salespersonId: visit.ownerId,
      salespersonName: rep.name,
      salespersonRole: rep.role,
      hqId: resolvedHqId,
      hqName,
      routeId: resolvedRouteId || '__unassigned__',
      routeCode,
      routeName,
      visitDay,
      dealerId: visit.dealerId,
      dealerCode,
      dealerName,
      contactName,
      phone,
      city,
      tier,
      itemLinesCount: validItems.length,
      paidQty: summary.totalPaidQty,
      freeQty: summary.totalFreeQty,
      totalUnits: summary.totalUnits,
      tradeValue: summary.tradeSubtotal,
      gstAmount: summary.totalGst,
      grossTotal: summary.grossTotal,
      discountType: summary.discountAmount > 0 ? summary.discountType : 'none',
      discountPercent: summary.discountAmount > 0 ? summary.discountPercent : 0,
      discountAmount: summary.discountAmount,
      netOrderValue: summary.grandTotal,
      productsSummary,
      outcome: visit.outcome || '',
      notes: visit.notes || '',
    });

    if (validItems.length > 0) {
      for (const line of validItems) {
        const catalog = productsById.get(line.productId);
        const breakdown = calculateOrderLineBreakdown({
          quantity: line.quantity,
          freeQuantity: line.freeQuantity ?? 0,
          unitPrice: line.unitPrice,
          gstPercent: line.gstPercent ?? catalog?.gstPercent ?? 0,
        });
        itemRows.push({
          visitId: visit.id,
          date: visit.date,
          time: formattedTime,
          orderChannel: channelLabel,
          status: visit.status,
          salespersonId: visit.ownerId,
          salespersonName: rep.name,
          salespersonRole: rep.role,
          hqName,
          routeCode,
          routeName,
          dealerCode,
          dealerName,
          contactName,
          phone,
          city,
          productCode: line.productCode || catalog?.code || '—',
          productName: line.productName || catalog?.name || 'Product',
          category: catalog?.category || 'Other',
          packSize: line.packSize || catalog?.packSize || '',
          mrp: catalog?.mrp ?? 0,
          tradePrice: breakdown.unitPrice,
          paidQty: breakdown.quantity,
          freeQty: breakdown.freeQuantity,
          totalQty: breakdown.quantity + breakdown.freeQuantity,
          tradeValue: breakdown.taxableAmount,
          gstPercent: breakdown.gstPercent,
          gstAmount: breakdown.gstAmount,
          lineTotal: breakdown.lineTotal,
          orderDiscountAmount: summary.discountAmount,
          orderNetValue: summary.grandTotal,
          notes: visit.notes || '',
          isLumpSum: false,
        });
      }
    } else {
      // Preserve manual lump-sum order on the item detail sheet so totals match
      itemRows.push({
        visitId: visit.id,
        date: visit.date,
        time: formattedTime,
        orderChannel: channelLabel,
        status: visit.status,
        salespersonId: visit.ownerId,
        salespersonName: rep.name,
        salespersonRole: rep.role,
        hqName,
        routeCode,
        routeName,
        dealerCode,
        dealerName,
        contactName,
        phone,
        city,
        productCode: 'LUMP-SUM',
        productName: 'Manual Order Value (No itemized SKUs)',
        category: 'Manual Order',
        packSize: '',
        mrp: 0,
        tradePrice: summary.tradeSubtotal,
        paidQty: 0,
        freeQty: 0,
        totalQty: 0,
        tradeValue: summary.tradeSubtotal,
        gstPercent: 0,
        gstAmount: 0,
        lineTotal: summary.grossTotal,
        orderDiscountAmount: summary.discountAmount,
        orderNetValue: summary.grandTotal,
        notes: visit.notes || '',
        isLumpSum: true,
      });
    }
  }

  // Sort deterministically: Date (asc) -> Salesman -> Route -> Dealer -> Order ID
  const compareBase = (
    a: {
      date: string;
      salespersonName: string;
      routeName: string;
      dealerName: string;
      visitId: string;
    },
    b: {
      date: string;
      salespersonName: string;
      routeName: string;
      dealerName: string;
      visitId: string;
    }
  ) =>
    a.date.localeCompare(b.date) ||
    a.salespersonName.localeCompare(b.salespersonName) ||
    a.routeName.localeCompare(b.routeName) ||
    a.dealerName.localeCompare(b.dealerName) ||
    a.visitId.localeCompare(b.visitId);

  orderRows.sort(compareBase);
  itemRows.sort(
    (a, b) => compareBase(a, b) || a.productName.localeCompare(b.productName)
  );

  // Build Date × Salesman × Route breakdown
  const dsrMap = new Map<
    string,
    DateSalesmanRouteRow & { partyIds: Set<string> }
  >();
  // Build Salesman × Route summary
  const srMap = new Map<
    string,
    SalesmanRouteSummaryRow & { partyIds: Set<string>; dates: Set<string> }
  >();

  const uniqueDates = new Set<string>();
  const uniqueSalespeople = new Set<string>();
  const uniqueRoutes = new Set<string>();
  const uniqueParties = new Set<string>();

  for (const row of orderRows) {
    uniqueDates.add(row.date);
    uniqueSalespeople.add(row.salespersonId);
    uniqueRoutes.add(row.routeId);
    uniqueParties.add(row.dealerId);

    const dsrKey = `${row.date}::${row.salespersonId}::${row.routeId}`;
    const existingDsr = dsrMap.get(dsrKey);
    if (existingDsr) {
      existingDsr.orderCount += 1;
      existingDsr.partyIds.add(row.dealerId);
      if (row.orderChannel === 'Telephonic Order') {
        existingDsr.telephonicOrderCount += 1;
      } else {
        existingDsr.fieldOrderCount += 1;
      }
      existingDsr.itemLinesCount += row.itemLinesCount;
      existingDsr.paidQty += row.paidQty;
      existingDsr.freeQty += row.freeQty;
      existingDsr.totalUnits += row.totalUnits;
      existingDsr.tradeValue = roundMoney(existingDsr.tradeValue + row.tradeValue);
      existingDsr.gstAmount = roundMoney(existingDsr.gstAmount + row.gstAmount);
      existingDsr.grossTotal = roundMoney(existingDsr.grossTotal + row.grossTotal);
      existingDsr.discountAmount = roundMoney(
        existingDsr.discountAmount + row.discountAmount
      );
      existingDsr.netOrderValue = roundMoney(
        existingDsr.netOrderValue + row.netOrderValue
      );
    } else {
      dsrMap.set(dsrKey, {
        key: dsrKey,
        date: row.date,
        salespersonId: row.salespersonId,
        salespersonName: row.salespersonName,
        salespersonRole: row.salespersonRole,
        hqName: row.hqName,
        routeId: row.routeId,
        routeCode: row.routeCode,
        routeName: row.routeName,
        orderCount: 1,
        partyCount: 1,
        partyIds: new Set([row.dealerId]),
        fieldOrderCount: row.orderChannel === 'Field Visit' ? 1 : 0,
        telephonicOrderCount: row.orderChannel === 'Telephonic Order' ? 1 : 0,
        itemLinesCount: row.itemLinesCount,
        paidQty: row.paidQty,
        freeQty: row.freeQty,
        totalUnits: row.totalUnits,
        tradeValue: row.tradeValue,
        gstAmount: row.gstAmount,
        grossTotal: row.grossTotal,
        discountAmount: row.discountAmount,
        netOrderValue: row.netOrderValue,
      });
    }

    const srKey = `${row.salespersonId}::${row.routeId}`;
    const existingSr = srMap.get(srKey);
    if (existingSr) {
      existingSr.dates.add(row.date);
      existingSr.orderCount += 1;
      existingSr.partyIds.add(row.dealerId);
      if (row.orderChannel === 'Telephonic Order') {
        existingSr.telephonicOrderCount += 1;
      } else {
        existingSr.fieldOrderCount += 1;
      }
      existingSr.paidQty += row.paidQty;
      existingSr.freeQty += row.freeQty;
      existingSr.totalUnits += row.totalUnits;
      existingSr.tradeValue = roundMoney(existingSr.tradeValue + row.tradeValue);
      existingSr.gstAmount = roundMoney(existingSr.gstAmount + row.gstAmount);
      existingSr.grossTotal = roundMoney(existingSr.grossTotal + row.grossTotal);
      existingSr.discountAmount = roundMoney(
        existingSr.discountAmount + row.discountAmount
      );
      existingSr.netOrderValue = roundMoney(
        existingSr.netOrderValue + row.netOrderValue
      );
    } else {
      srMap.set(srKey, {
        key: srKey,
        salespersonId: row.salespersonId,
        salespersonName: row.salespersonName,
        salespersonRole: row.salespersonRole,
        hqName: row.hqName,
        routeId: row.routeId,
        routeCode: row.routeCode,
        routeName: row.routeName,
        activeDatesCount: 1,
        dates: new Set([row.date]),
        orderCount: 1,
        partyCount: 1,
        partyIds: new Set([row.dealerId]),
        fieldOrderCount: row.orderChannel === 'Field Visit' ? 1 : 0,
        telephonicOrderCount: row.orderChannel === 'Telephonic Order' ? 1 : 0,
        paidQty: row.paidQty,
        freeQty: row.freeQty,
        totalUnits: row.totalUnits,
        tradeValue: row.tradeValue,
        gstAmount: row.gstAmount,
        grossTotal: row.grossTotal,
        discountAmount: row.discountAmount,
        netOrderValue: row.netOrderValue,
      });
    }
  }

  const dateSalesmanRouteRows: DateSalesmanRouteRow[] = Array.from(dsrMap.values())
    .map(({ partyIds, ...rest }) => ({
      ...rest,
      partyCount: partyIds.size,
    }))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.salespersonName.localeCompare(b.salespersonName) ||
        a.routeName.localeCompare(b.routeName)
    );

  const salesmanRouteRows: SalesmanRouteSummaryRow[] = Array.from(srMap.values())
    .map(({ partyIds, dates, ...rest }) => ({
      ...rest,
      partyCount: partyIds.size,
      activeDatesCount: dates.size,
    }))
    .sort(
      (a, b) =>
        a.salespersonName.localeCompare(b.salespersonName) ||
        b.netOrderValue - a.netOrderValue ||
        a.routeName.localeCompare(b.routeName)
    );

  const totalPaidQty = orderRows.reduce((s, r) => s + r.paidQty, 0);
  const totalFreeQty = orderRows.reduce((s, r) => s + r.freeQty, 0);
  const totalTradeValue = roundMoney(
    orderRows.reduce((s, r) => s + r.tradeValue, 0)
  );
  const totalGstAmount = roundMoney(
    orderRows.reduce((s, r) => s + r.gstAmount, 0)
  );
  const totalGrossValue = roundMoney(
    orderRows.reduce((s, r) => s + r.grossTotal, 0)
  );
  const totalDiscountAmount = roundMoney(
    orderRows.reduce((s, r) => s + r.discountAmount, 0)
  );
  const totalNetOrderValue = roundMoney(
    orderRows.reduce((s, r) => s + r.netOrderValue, 0)
  );

  return {
    scopeLabel: scopeParts.join(' · '),
    dateRangeLabel: formatDateRangeSubtitle(dateFrom, dateTo),
    filterSummary: filterParts.join(' · '),
    isPersonalScope,
    totalOrders: orderRows.length,
    totalItemLines: itemRows.length,
    totalPaidQty,
    totalFreeQty,
    totalUnits: totalPaidQty + totalFreeQty,
    totalTradeValue,
    totalGstAmount,
    totalGrossValue,
    totalDiscountAmount,
    totalNetOrderValue,
    uniqueDatesCount: uniqueDates.size,
    uniqueSalespeopleCount: uniqueSalespeople.size,
    uniqueRoutesCount: uniqueRoutes.size,
    uniquePartiesCount: uniqueParties.size,
    orderRows,
    itemRows,
    dateSalesmanRouteRows,
    salesmanRouteRows,
  };
}

export interface BuiltOrdersExcelWorkbook {
  workbook: XLSX.WorkBook;
  filename: string;
  sheetNames: string[];
  totalOrders: number;
  totalItemLines: number;
}

export function buildOrdersExcelWorkbook(params: {
  report: OrdersExcelReport;
  companyName: string;
  companyAddress: string;
  generatedDateIso: string;
  filenameHint?: string;
}): BuiltOrdersExcelWorkbook {
  const { report, companyName, companyAddress, generatedDateIso, filenameHint } =
    params;

  const workbook = XLSX.utils.book_new();
  const metaHeader = (title: string): Array<Array<string | number>> => [
    [`${companyName} — ${title}`],
    ['Address', companyAddress],
    ['Period', report.dateRangeLabel],
    ['Scope', report.scopeLabel],
    ['Filters', report.filterSummary],
    ['Generated On', generatedDateIso],
    [],
  ];

  // Sheet 1: Order Details (Items) — complete item-wise order register sorted Date -> Salesman -> Route
  const itemHeaders = [
    'Date',
    'Time',
    'Order ID',
    'Channel',
    'Status',
    'Salesman',
    'Role',
    'HQ',
    'Route Code',
    'Route Name',
    'Dealer Code',
    'Party (Dealer) Name',
    'Contact Person',
    'Phone',
    'City',
    'Product Code',
    'Product Name',
    'Category',
    'Pack Size',
    'MRP (INR)',
    'Trade Price (INR)',
    'Paid Qty',
    'Free Qty',
    'Total Qty',
    'Trade Value (INR)',
    'GST (%)',
    'GST Amount (INR)',
    'Line Total (INR)',
    'Order Discount (INR)',
    'Order Net Value (INR)',
    'Notes',
  ];
  const itemBody: Array<Array<string | number>> = report.itemRows.map((r) => [
    r.date,
    r.time,
    r.visitId,
    r.orderChannel,
    r.status,
    r.salespersonName,
    r.salespersonRole,
    r.hqName,
    r.routeCode,
    r.routeName,
    r.dealerCode,
    r.dealerName,
    r.contactName,
    r.phone,
    r.city,
    r.productCode,
    r.productName,
    r.category,
    r.packSize,
    r.mrp,
    r.tradePrice,
    r.paidQty,
    r.freeQty,
    r.totalQty,
    r.tradeValue,
    r.gstPercent,
    r.gstAmount,
    r.lineTotal,
    r.orderDiscountAmount,
    r.orderNetValue,
    r.notes,
  ]);
  const itemMatrix: Array<Array<string | number>> = [
    ...metaHeader('Order Details (Date, Salesman & Route Wise)'),
    itemHeaders,
    ...itemBody,
    ...(itemBody.length > 0
      ? [
          [
            'TOTAL',
            '',
            `${report.totalOrders} Orders`,
            '',
            '',
            `${report.uniqueSalespeopleCount} Salesman`,
            '',
            '',
            '',
            `${report.uniqueRoutesCount} Routes`,
            '',
            `${report.uniquePartiesCount} Parties`,
            '',
            '',
            '',
            '',
            `${report.totalItemLines} Line Items`,
            '',
            '',
            '',
            '',
            report.totalPaidQty,
            report.totalFreeQty,
            report.totalUnits,
            report.totalTradeValue,
            '',
            report.totalGstAmount,
            report.totalGrossValue,
            report.totalDiscountAmount,
            report.totalNetOrderValue,
            '',
          ],
        ]
      : [['No orders found for the selected date, salesman, and route filters.']]),
  ];
  const wsItems = XLSX.utils.aoa_to_sheet(itemMatrix);
  wsItems['!cols'] = computeAutoColumnWidths(itemMatrix);
  XLSX.utils.book_append_sheet(workbook, wsItems, 'Order Details (Items)');

  // Sheet 2: Order Summary — 1 row per order with full trade/GST/discount/net totals
  const orderHeaders = [
    'Date',
    'Time',
    'Order ID',
    'Channel',
    'Purpose',
    'Status',
    'Salesman',
    'Role',
    'HQ',
    'Route Code',
    'Route Name',
    'Visit Day',
    'Dealer Code',
    'Party (Dealer) Name',
    'Contact Person',
    'Phone',
    'City',
    'Dealer Tier',
    'Product Lines',
    'Paid Qty',
    'Free Qty',
    'Total Units',
    'Trade Value (INR)',
    'GST Amount (INR)',
    'Gross Total (INR)',
    'Discount (%)',
    'Discount Amount (INR)',
    'Net Order Value (INR)',
    'Products Ordered',
    'Outcome',
    'Notes',
  ];
  const orderBody: Array<Array<string | number>> = report.orderRows.map((r) => [
    r.date,
    r.time,
    r.visitId,
    r.orderChannel,
    r.purpose,
    r.status,
    r.salespersonName,
    r.salespersonRole,
    r.hqName,
    r.routeCode,
    r.routeName,
    r.visitDay,
    r.dealerCode,
    r.dealerName,
    r.contactName,
    r.phone,
    r.city,
    r.tier,
    r.itemLinesCount,
    r.paidQty,
    r.freeQty,
    r.totalUnits,
    r.tradeValue,
    r.gstAmount,
    r.grossTotal,
    r.discountPercent,
    r.discountAmount,
    r.netOrderValue,
    r.productsSummary,
    r.outcome,
    r.notes,
  ]);
  const orderMatrix: Array<Array<string | number>> = [
    ...metaHeader('Order Summary (Order-Wise Register)'),
    orderHeaders,
    ...orderBody,
    ...(orderBody.length > 0
      ? [
          [
            'TOTAL',
            '',
            `${report.totalOrders} Orders`,
            '',
            '',
            '',
            `${report.uniqueSalespeopleCount} Salesman`,
            '',
            '',
            '',
            `${report.uniqueRoutesCount} Routes`,
            '',
            '',
            `${report.uniquePartiesCount} Parties`,
            '',
            '',
            '',
            '',
            report.orderRows.reduce((s, r) => s + r.itemLinesCount, 0),
            report.totalPaidQty,
            report.totalFreeQty,
            report.totalUnits,
            report.totalTradeValue,
            report.totalGstAmount,
            report.totalGrossValue,
            '',
            report.totalDiscountAmount,
            report.totalNetOrderValue,
            '',
            '',
            '',
          ],
        ]
      : [['No orders found for the selected filters.']]),
  ];
  const wsOrders = XLSX.utils.aoa_to_sheet(orderMatrix);
  wsOrders['!cols'] = computeAutoColumnWidths(orderMatrix);
  XLSX.utils.book_append_sheet(workbook, wsOrders, 'Order Summary');

  // Sheet 3: Date & Salesman Wise (with Route)
  const dsrHeaders = [
    'Date',
    'Salesman',
    'Role',
    'HQ',
    'Route Code',
    'Route Name',
    'Orders',
    'Parties',
    'Field Orders',
    'Telephonic Orders',
    'Product Lines',
    'Paid Qty',
    'Free Qty',
    'Total Units',
    'Trade Value (INR)',
    'GST Amount (INR)',
    'Gross Total (INR)',
    'Discount Amount (INR)',
    'Net Order Value (INR)',
  ];
  const dsrBody: Array<Array<string | number>> = report.dateSalesmanRouteRows.map(
    (r) => [
      r.date,
      r.salespersonName,
      r.salespersonRole,
      r.hqName,
      r.routeCode,
      r.routeName,
      r.orderCount,
      r.partyCount,
      r.fieldOrderCount,
      r.telephonicOrderCount,
      r.itemLinesCount,
      r.paidQty,
      r.freeQty,
      r.totalUnits,
      r.tradeValue,
      r.gstAmount,
      r.grossTotal,
      r.discountAmount,
      r.netOrderValue,
    ]
  );
  const dsrMatrix: Array<Array<string | number>> = [
    ...metaHeader('Date & Salesman Wise Summary (With Route)'),
    dsrHeaders,
    ...dsrBody,
    ...(dsrBody.length > 0
      ? [
          [
            'GRAND TOTAL',
            `${report.uniqueSalespeopleCount} Salesman`,
            '',
            '',
            '',
            `${report.uniqueRoutesCount} Routes`,
            report.totalOrders,
            report.uniquePartiesCount,
            report.dateSalesmanRouteRows.reduce((s, r) => s + r.fieldOrderCount, 0),
            report.dateSalesmanRouteRows.reduce(
              (s, r) => s + r.telephonicOrderCount,
              0
            ),
            report.dateSalesmanRouteRows.reduce((s, r) => s + r.itemLinesCount, 0),
            report.totalPaidQty,
            report.totalFreeQty,
            report.totalUnits,
            report.totalTradeValue,
            report.totalGstAmount,
            report.totalGrossValue,
            report.totalDiscountAmount,
            report.totalNetOrderValue,
          ],
        ]
      : [['No orders found for the selected filters.']]),
  ];
  const wsDsr = XLSX.utils.aoa_to_sheet(dsrMatrix);
  wsDsr['!cols'] = computeAutoColumnWidths(dsrMatrix);
  XLSX.utils.book_append_sheet(workbook, wsDsr, 'Date & Salesman Wise');

  // Sheet 4: Salesman & Route Summary
  const srHeaders = [
    'Salesman',
    'Role',
    'HQ',
    'Route Code',
    'Route Name',
    'Active Dates',
    'Orders',
    'Parties',
    'Field Orders',
    'Telephonic Orders',
    'Paid Qty',
    'Free Qty',
    'Total Units',
    'Trade Value (INR)',
    'GST Amount (INR)',
    'Gross Total (INR)',
    'Discount Amount (INR)',
    'Net Order Value (INR)',
  ];
  const srBody: Array<Array<string | number>> = report.salesmanRouteRows.map(
    (r) => [
      r.salespersonName,
      r.salespersonRole,
      r.hqName,
      r.routeCode,
      r.routeName,
      r.activeDatesCount,
      r.orderCount,
      r.partyCount,
      r.fieldOrderCount,
      r.telephonicOrderCount,
      r.paidQty,
      r.freeQty,
      r.totalUnits,
      r.tradeValue,
      r.gstAmount,
      r.grossTotal,
      r.discountAmount,
      r.netOrderValue,
    ]
  );
  const srMatrix: Array<Array<string | number>> = [
    ...metaHeader('Salesman & Route Summary'),
    srHeaders,
    ...srBody,
    ...(srBody.length > 0
      ? [
          [
            'GRAND TOTAL',
            '',
            '',
            '',
            `${report.uniqueRoutesCount} Routes`,
            report.uniqueDatesCount,
            report.totalOrders,
            report.uniquePartiesCount,
            report.salesmanRouteRows.reduce((s, r) => s + r.fieldOrderCount, 0),
            report.salesmanRouteRows.reduce(
              (s, r) => s + r.telephonicOrderCount,
              0
            ),
            report.totalPaidQty,
            report.totalFreeQty,
            report.totalUnits,
            report.totalTradeValue,
            report.totalGstAmount,
            report.totalGrossValue,
            report.totalDiscountAmount,
            report.totalNetOrderValue,
          ],
        ]
      : [['No orders found for the selected filters.']]),
  ];
  const wsSr = XLSX.utils.aoa_to_sheet(srMatrix);
  wsSr['!cols'] = computeAutoColumnWidths(srMatrix);
  XLSX.utils.book_append_sheet(workbook, wsSr, 'Salesman & Route Summary');

  const safeHint = filenameHint ? `-${sanitizeFileSegment(filenameHint)}` : '';
  const filename = `sangam-orders-date-salesman-route${safeHint}-${generatedDateIso}.xlsx`;

  return {
    workbook,
    filename,
    sheetNames: workbook.SheetNames,
    totalOrders: report.totalOrders,
    totalItemLines: report.totalItemLines,
  };
}

export function downloadOrdersExcelReport(params: {
  report: OrdersExcelReport;
  companyName: string;
  companyAddress: string;
  generatedDateIso: string;
  filenameHint?: string;
}): { filename: string; totalOrders: number; totalItemLines: number } {
  const built = buildOrdersExcelWorkbook(params);
  XLSX.writeFile(built.workbook, built.filename, { compression: true });
  return {
    filename: built.filename,
    totalOrders: built.totalOrders,
    totalItemLines: built.totalItemLines,
  };
}
