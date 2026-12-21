import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Dealer,
  HQ,
  OrderDispatchStatus,
  Product,
  Route,
  UserProfile,
  Visit,
  VisitOrderItem,
  VisitPurpose,
  VisitStatus,
} from '../types';
import {
  OrderGstSlabSummary,
  calculateOrderLineBreakdown,
  calculateOrderSummary,
} from './orderBilling';
import {
  formatCompactDateLabel,
  formatFullDateLabel,
  formatPdfCurrency,
  isValidDateKey,
} from './monthlySummary';
import { getLocalTodayIso, roundMoney } from './visitLogic';
import { formatRoleBadge } from './roleHierarchy';

export const A5_LANDSCAPE_MM = {
  width: 210,
  height: 148,
} as const;

export type OrderChannelFilter = 'all' | 'field' | 'telephonic';
export type OrderDateBasis = 'order' | 'dispatch';
export type OrderDispatchStatusFilter = 'all' | OrderDispatchStatus;

export const ORDER_DISPATCH_STATUSES: readonly OrderDispatchStatus[] = [
  'Pending',
  'Packed',
  'Dispatched',
  'Delivered',
  'Hold',
] as const;

export const DISPATCH_STATUS_STYLES: Record<OrderDispatchStatus, string> = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Packed: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Dispatched: 'bg-sky-50 text-sky-800 border-sky-200',
  Delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Hold: 'bg-rose-50 text-rose-800 border-rose-200',
};

export function normalizeDispatchStatus(value: unknown): OrderDispatchStatus {
  if (
    typeof value === 'string' &&
    (ORDER_DISPATCH_STATUSES as readonly string[]).includes(value)
  ) {
    return value as OrderDispatchStatus;
  }
  return 'Pending';
}

export interface DateOrderLineItem {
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
  isLumpSum?: boolean;
}

export interface DateOrderRow {
  visitId: string;
  date: string;
  dispatchDate: string;
  dispatchStatus: OrderDispatchStatus;
  time: string;
  purpose: VisitPurpose;
  status: VisitStatus;
  channel: 'field' | 'telephonic';
  dealerId: string;
  dealerCode: string;
  dealerName: string;
  dealerContactName: string;
  dealerPhone: string;
  dealerAddress: string;
  dealerCity: string;
  routeId: string;
  routeName: string;
  hqId: string;
  hqName: string;
  salespersonId: string;
  salespersonName: string;
  salespersonRole: string;
  lineItemCount: number;
  paidUnits: number;
  freeUnits: number;
  tradeSubtotal: number;
  gstAmount: number;
  grossTotal: number;
  discountAmount: number;
  discountPercent: number;
  discountType: 'percent' | 'amount';
  netTotal: number;
  notes: string;
  items: DateOrderLineItem[];
}

export interface DealerOrderCopy {
  dealerId: string;
  slipRef: string;
  dateBasis: OrderDateBasis;
  date: string;
  dateLabel: string;
  orderDates: string[];
  orderDateLabel: string;
  dispatchDates: string[];
  dispatchDateLabel: string;
  dispatchStatus: OrderDispatchStatus;
  dispatchStatuses: OrderDispatchStatus[];
  hasMixedDispatchStatus: boolean;
  dealerCode: string;
  dealerName: string;
  dealerContactName: string;
  dealerPhone: string;
  dealerAddress: string;
  dealerCity: string;
  routeId: string;
  routeName: string;
  hqId: string;
  hqName: string;
  salespersonNames: string[];
  purposes: string[];
  statuses: VisitStatus[];
  orderCount: number;
  visitIds: string[];
  items: DateOrderLineItem[];
  totalPaidQty: number;
  totalFreeQty: number;
  tradeSubtotal: number;
  totalGst: number;
  grossTotal: number;
  discountAmount: number;
  netTotal: number;
  gstSlabs: OrderGstSlabSummary[];
  notes: string[];
  hasLumpSumOnly: boolean;
}

export interface DateOrdersReport {
  dateBasis: OrderDateBasis;
  date: string;
  dateLabel: string;
  compactDateLabel: string;
  scopeLabel: string;
  orders: DateOrderRow[];
  dealerCopies: DealerOrderCopy[];
  totals: {
    orderCount: number;
    dealerCount: number;
    lineItemCount: number;
    totalPaidQty: number;
    totalFreeQty: number;
    tradeSubtotal: number;
    totalGst: number;
    grossTotal: number;
    discountAmount: number;
    netTotal: number;
  };
  dispatchStatusCounts: Record<OrderDispatchStatus, number>;
}

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY: number };
}

function buildSlipRef(dateIso: string, dealerCode: string, dealerId: string): string {
  const datePart = dateIso.replace(/-/g, '').slice(2); // YYMMDD
  const codePart = (dealerCode || dealerId.slice(-6) || 'DLR')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
  return `SO-${datePart}-${codePart}`;
}

export function isVisitAnOrder(visit: Visit): boolean {
  if (visit.status === 'Cancelled') return false;
  const items = Array.isArray(visit.orderItems) ? visit.orderItems : [];
  if (items.some((i) => i && i.quantity > 0)) return true;
  return Number.isFinite(visit.orderValue) && visit.orderValue > 0;
}

export function getAvailableOrderDates(params: {
  visits: Visit[];
  todayIso: string;
  isAdmin: boolean;
  currentUserId: string;
  allowedUserIds: string[];
  dateBasis?: OrderDateBasis;
}): string[] {
  const {
    visits,
    todayIso,
    isAdmin,
    currentUserId,
    allowedUserIds,
    dateBasis = 'order',
  } = params;
  const allowedSet = isAdmin
    ? null
    : new Set([...allowedUserIds, currentUserId].filter(Boolean));
  const dateSet = new Set<string>();
  if (isValidDateKey(todayIso)) {
    dateSet.add(todayIso);
  }
  for (const v of visits) {
    const targetDate = dateBasis === 'dispatch' ? v.dispatchDate : v.date;
    if (!targetDate || !isValidDateKey(targetDate)) continue;
    if (allowedSet && !allowedSet.has(v.ownerId)) continue;
    if (!isVisitAnOrder(v)) continue;
    dateSet.add(targetDate);
  }
  return Array.from(dateSet).sort((a, b) => b.localeCompare(a));
}

function normalizeLineItems(
  visit: Visit,
  productsById: Map<string, Product>
): DateOrderLineItem[] {
  const rawItems: VisitOrderItem[] = Array.isArray(visit.orderItems)
    ? visit.orderItems
    : [];
  const lines: DateOrderLineItem[] = [];

  for (const item of rawItems) {
    if (!item || item.quantity <= 0) continue;
    const product = item.productId ? productsById.get(item.productId) : undefined;
    const b = calculateOrderLineBreakdown({
      quantity: item.quantity,
      freeQuantity: item.freeQuantity ?? 0,
      unitPrice: item.unitPrice,
      gstPercent: item.gstPercent ?? 0,
    });
    lines.push({
      productId: item.productId,
      productCode: item.productCode || product?.code || '',
      productName: item.productName || product?.name || 'Product',
      packSize: item.packSize || product?.packSize || '',
      quantity: b.quantity,
      freeQuantity: b.freeQuantity,
      unitPrice: b.unitPrice,
      gstPercent: b.gstPercent,
      taxableAmount: b.taxableAmount,
      gstAmount: b.gstAmount,
      lineTotal: b.lineTotal,
    });
  }

  if (lines.length === 0 && Number.isFinite(visit.orderValue) && visit.orderValue > 0) {
    const val = roundMoney(visit.orderValue);
    lines.push({
      productId: '',
      productCode: 'ORDER',
      productName:
        visit.purpose === 'Telephonic Order'
          ? 'Telephonic Order (Consolidated Value)'
          : 'Order Value (Consolidated)',
      packSize: '—',
      quantity: 1,
      freeQuantity: 0,
      unitPrice: val,
      gstPercent: 0,
      taxableAmount: val,
      gstAmount: 0,
      lineTotal: val,
      isLumpSum: true,
    });
  }

  return lines;
}

export function buildDateOrdersReport(params: {
  date: string;
  dateBasis?: OrderDateBasis;
  isAdmin: boolean;
  currentUserId: string;
  allowedUserIds: string[];
  salespersonId?: string;
  routeId?: string;
  hqId?: string;
  channel?: OrderChannelFilter;
  dispatchStatus?: OrderDispatchStatusFilter;
  search?: string;
  visits: Visit[];
  dealers: Dealer[];
  routes?: Route[];
  hqs: HQ[];
  users: UserProfile[];
  products: Product[];
}): DateOrdersReport {
  const {
    date,
    dateBasis = 'order',
    isAdmin,
    currentUserId,
    allowedUserIds,
    salespersonId = 'all',
    routeId = 'all',
    hqId = 'all',
    channel = 'all',
    dispatchStatus = 'all',
    search = '',
    visits,
    dealers,
    routes = [],
    hqs,
    users,
    products,
  } = params;

  const resolvedDate = isValidDateKey(date) ? date : getLocalTodayIso();
  const dateLabel = formatFullDateLabel(resolvedDate);
  const compactDateLabel = formatCompactDateLabel(resolvedDate);

  const dealersById = new Map(dealers.map((d) => [d.id, d]));
  const routesById = new Map(routes.map((r) => [r.id, r]));
  const hqsById = new Map(hqs.map((h) => [h.id, h]));
  const usersById = new Map(users.map((u) => [u.uid, u]));
  const productsById = new Map(products.map((p) => [p.id, p]));

  const allowedSet = isAdmin
    ? null
    : new Set([...allowedUserIds, currentUserId].filter(Boolean));

  const effectiveSalespersonId =
    salespersonId !== 'all' &&
    (isAdmin || (allowedSet?.has(salespersonId) ?? salespersonId === currentUserId))
      ? salespersonId
      : isAdmin
        ? 'all'
        : salespersonId !== 'all'
          ? currentUserId
          : 'all';

  const q = search.trim().toLowerCase();

  const orders: DateOrderRow[] = [];
  const dispatchStatusCounts: Record<OrderDispatchStatus, number> = {
    Pending: 0,
    Packed: 0,
    Dispatched: 0,
    Delivered: 0,
    Hold: 0,
  };

  for (const visit of visits) {
    if (dateBasis === 'dispatch') {
      if (
        !visit.dispatchDate ||
        !isValidDateKey(visit.dispatchDate) ||
        visit.dispatchDate !== resolvedDate
      ) {
        continue;
      }
    } else if (visit.date !== resolvedDate) {
      continue;
    }
    if (allowedSet && !allowedSet.has(visit.ownerId)) continue;
    if (effectiveSalespersonId !== 'all' && visit.ownerId !== effectiveSalespersonId) {
      continue;
    }
    if (!isVisitAnOrder(visit)) continue;

    const visitChannel: 'field' | 'telephonic' =
      visit.purpose === 'Telephonic Order' ? 'telephonic' : 'field';
    if (channel !== 'all' && visitChannel !== channel) continue;

    const dealer = dealersById.get(visit.dealerId);
    const resolvedRouteId = visit.routeId || dealer?.routeId || '';
    const route = resolvedRouteId ? routesById.get(resolvedRouteId) : undefined;
    const resolvedHqId = visit.hqId || route?.hqId || dealer?.hqId || '';
    const hq = resolvedHqId ? hqsById.get(resolvedHqId) : undefined;

    if (routeId !== 'all' && resolvedRouteId !== routeId) continue;
    if (isAdmin && hqId !== 'all' && resolvedHqId !== hqId) continue;

    const rep = usersById.get(visit.ownerId);
    const repName = rep?.displayName || rep?.email || 'Salesperson';
    const repRole = rep ? formatRoleBadge(rep.role) : '';

    const dealerName = dealer?.name || 'Dealer';
    const dealerCode = dealer?.code || '';
    const dealerContactName = dealer?.contactName || '';
    const dealerPhone = dealer?.phone || '';
    const dealerAddress = dealer?.address || '';
    const dealerCity = dealer?.city || '';
    const routeName = route?.name || dealer?.routeName || 'Unassigned Route';
    const hqName = hq?.name || route?.hqName || dealer?.hqName || 'Unassigned HQ';

    const items = normalizeLineItems(visit, productsById);
    const rawItems = Array.isArray(visit.orderItems) ? visit.orderItems : [];
    const summary = calculateOrderSummary(
      rawItems,
      visit.orderValue,
      visit.discountAmount || visit.discountPercent
        ? {
            discountType: visit.discountType ?? 'percent',
            discountPercent: visit.discountPercent ?? 0,
            discountAmount: visit.discountAmount ?? 0,
          }
        : undefined
    );

    if (q) {
      const hay = [
        dealerName,
        dealerCode,
        dealerContactName,
        dealerCity,
        dealerPhone,
        routeName,
        hqName,
        repName,
        visit.purpose,
        ...items.map((i) => `${i.productName} ${i.productCode}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) continue;
    }

    const resolvedDispatchStatus = normalizeDispatchStatus(visit.dispatchStatus);
    dispatchStatusCounts[resolvedDispatchStatus] += 1;

    if (dispatchStatus !== 'all' && resolvedDispatchStatus !== dispatchStatus) {
      continue;
    }

    orders.push({
      visitId: visit.id,
      date: visit.date,
      dispatchDate:
        visit.dispatchDate && isValidDateKey(visit.dispatchDate)
          ? visit.dispatchDate
          : '',
      dispatchStatus: resolvedDispatchStatus,
      time: visit.checkInTime || visit.scheduledTime || '',
      purpose: visit.purpose,
      status: visit.status,
      channel: visitChannel,
      dealerId: visit.dealerId,
      dealerCode,
      dealerName,
      dealerContactName,
      dealerPhone,
      dealerAddress,
      dealerCity,
      routeId: resolvedRouteId,
      routeName,
      hqId: resolvedHqId,
      hqName,
      salespersonId: visit.ownerId,
      salespersonName: repName,
      salespersonRole: repRole,
      lineItemCount: rawItems.filter((i) => i && i.quantity > 0).length,
      paidUnits: summary.totalPaidQty,
      freeUnits: summary.totalFreeQty,
      tradeSubtotal: summary.tradeSubtotal,
      gstAmount: summary.totalGst,
      grossTotal: summary.grossTotal,
      discountAmount: summary.discountAmount,
      discountPercent: summary.discountPercent,
      discountType: summary.discountType,
      netTotal: summary.grandTotal,
      notes: visit.notes?.trim() ?? '',
      items,
    });
  }

  orders.sort((a, b) => {
    const byDealer = a.dealerName.localeCompare(b.dealerName);
    if (byDealer !== 0) return byDealer;
    return (a.time || '').localeCompare(b.time || '');
  });

  // Group dealer-wise into printable A5 order copies
  const dealerGroups = new Map<string, DateOrderRow[]>();
  for (const row of orders) {
    const bucket = dealerGroups.get(row.dealerId) ?? [];
    bucket.push(row);
    dealerGroups.set(row.dealerId, bucket);
  }

  const dealerCopies: DealerOrderCopy[] = [];
  for (const [dealerId, group] of dealerGroups.entries()) {
    const first = group[0];
    const items: DateOrderLineItem[] = [];
    const slabMap = new Map<number, { taxable: number; gst: number }>();
    const salespersonSet = new Set<string>();
    const purposeSet = new Set<string>();
    const statusSet = new Set<VisitStatus>();
    const notes: string[] = [];

    let totalPaidQty = 0;
    let totalFreeQty = 0;
    let tradeSubtotal = 0;
    let totalGst = 0;
    let grossTotal = 0;
    let discountAmount = 0;
    let netTotal = 0;
    let hasLumpSumOnly = true;

    for (const order of group) {
      salespersonSet.add(order.salespersonName);
      purposeSet.add(order.purpose);
      statusSet.add(order.status);
      if (order.notes) {
        notes.push(order.notes);
      }

      tradeSubtotal = roundMoney(tradeSubtotal + order.tradeSubtotal);
      totalGst = roundMoney(totalGst + order.gstAmount);
      grossTotal = roundMoney(grossTotal + order.grossTotal);
      discountAmount = roundMoney(discountAmount + order.discountAmount);
      netTotal = roundMoney(netTotal + order.netTotal);
      totalPaidQty += order.paidUnits;
      totalFreeQty += order.freeUnits;

      for (const item of order.items) {
        items.push(item);
        if (!item.isLumpSum) {
          hasLumpSumOnly = false;
        }
        if (item.gstPercent > 0 && item.gstAmount > 0) {
          const prev = slabMap.get(item.gstPercent) ?? { taxable: 0, gst: 0 };
          prev.taxable = roundMoney(prev.taxable + item.taxableAmount);
          prev.gst = roundMoney(prev.gst + item.gstAmount);
          slabMap.set(item.gstPercent, prev);
        }
      }
    }

    const gstSlabs = Array.from(slabMap.entries())
      .map(([gstPercent, v]) => ({
        gstPercent,
        taxableAmount: v.taxable,
        gstAmount: v.gst,
      }))
      .sort((a, b) => a.gstPercent - b.gstPercent);

    const orderDates = Array.from(
      new Set(
        group
          .map((g) => g.date)
          .filter((d): d is string => isValidDateKey(d))
      )
    ).sort();
    const orderDateLabel = orderDates
      .map((d) => formatCompactDateLabel(d))
      .join(', ');

    const dispatchDates = Array.from(
      new Set(
        group
          .map((g) => g.dispatchDate)
          .filter((d): d is string => isValidDateKey(d))
      )
    ).sort();
    const dispatchDateLabel = dispatchDates
      .map((d) => formatCompactDateLabel(d))
      .join(', ');

    const dispatchStatusSet = new Set(group.map((g) => g.dispatchStatus));
    const dispatchStatuses = Array.from(dispatchStatusSet);
    const hasMixedDispatchStatus = dispatchStatuses.length > 1;
    const primaryDispatchStatus = dispatchStatuses[0] ?? 'Pending';

    dealerCopies.push({
      dealerId,
      slipRef: buildSlipRef(resolvedDate, first.dealerCode, dealerId),
      dateBasis,
      date: resolvedDate,
      dateLabel,
      orderDates,
      orderDateLabel,
      dispatchDates,
      dispatchDateLabel,
      dispatchStatus: primaryDispatchStatus,
      dispatchStatuses,
      hasMixedDispatchStatus,
      dealerCode: first.dealerCode,
      dealerName: first.dealerName,
      dealerContactName: first.dealerContactName,
      dealerPhone: first.dealerPhone,
      dealerAddress: first.dealerAddress,
      dealerCity: first.dealerCity,
      routeId: first.routeId,
      routeName: first.routeName,
      hqId: first.hqId,
      hqName: first.hqName,
      salespersonNames: Array.from(salespersonSet),
      purposes: Array.from(purposeSet),
      statuses: Array.from(statusSet),
      orderCount: group.length,
      visitIds: group.map((g) => g.visitId),
      items,
      totalPaidQty,
      totalFreeQty,
      tradeSubtotal,
      totalGst,
      grossTotal,
      discountAmount,
      netTotal,
      gstSlabs,
      notes: Array.from(new Set(notes)),
      hasLumpSumOnly,
    });
  }

  dealerCopies.sort((a, b) => a.dealerName.localeCompare(b.dealerName));

  const totals = orders.reduce(
    (acc, row) => ({
      orderCount: acc.orderCount + 1,
      dealerCount: dealerCopies.length,
      lineItemCount: acc.lineItemCount + row.items.length,
      totalPaidQty: acc.totalPaidQty + row.paidUnits,
      totalFreeQty: acc.totalFreeQty + row.freeUnits,
      tradeSubtotal: roundMoney(acc.tradeSubtotal + row.tradeSubtotal),
      totalGst: roundMoney(acc.totalGst + row.gstAmount),
      grossTotal: roundMoney(acc.grossTotal + row.grossTotal),
      discountAmount: roundMoney(acc.discountAmount + row.discountAmount),
      netTotal: roundMoney(acc.netTotal + row.netTotal),
    }),
    {
      orderCount: 0,
      dealerCount: dealerCopies.length,
      lineItemCount: 0,
      totalPaidQty: 0,
      totalFreeQty: 0,
      tradeSubtotal: 0,
      totalGst: 0,
      grossTotal: 0,
      discountAmount: 0,
      netTotal: 0,
    }
  );

  let scopeLabel = 'My Orders';
  if (effectiveSalespersonId !== 'all') {
    const picked = usersById.get(effectiveSalespersonId);
    scopeLabel = picked ? `${picked.displayName} (${formatRoleBadge(picked.role)})` : 'Selected User';
  } else if (isAdmin) {
    scopeLabel = hqId !== 'all' ? `${hqsById.get(hqId)?.name || 'Selected HQ'}` : 'All Organization Orders';
  } else if (allowedSet && allowedSet.size > 1) {
    scopeLabel = `Self + ${allowedSet.size - 1} Subordinate${allowedSet.size - 1 === 1 ? '' : 's'}`;
  }

  return {
    dateBasis,
    date: resolvedDate,
    dateLabel,
    compactDateLabel,
    scopeLabel,
    orders,
    dealerCopies,
    totals,
    dispatchStatusCounts,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatDateOrdersCsv(
  report: DateOrdersReport,
  companyName: string,
  companyAddress: string
): string {
  const lines: string[] = [];
  lines.push(
    [
      companyName,
      companyAddress,
      `${report.dateBasis === 'dispatch' ? 'Dispatch Order List' : 'Order List'} - ${report.dateLabel}`,
      `Scope: ${report.scopeLabel}`,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push('');

  const headers = [
    'Date',
    'Dispatch Date',
    'Dispatch Status',
    'Slip Ref',
    'Dealer Code',
    'Dealer Name',
    'Contact',
    'Phone',
    'City',
    'Route',
    'HQ',
    'Salesperson',
    'Order Type',
    'Status',
    'Product Code',
    'Product Name',
    'Pack Size',
    'Qty',
    'Free Qty',
    'Trade Rate (INR)',
    'Taxable Value (INR)',
    'GST %',
    'GST Amount (INR)',
    'Line Total (INR)',
    'Order Discount (INR)',
    'Order Net Total (INR)',
  ];
  lines.push(headers.map(escapeCsvCell).join(','));

  for (const order of report.orders) {
    const slipRef = buildSlipRef(order.date, order.dealerCode, order.dealerId);
    order.items.forEach((item, idx) => {
      lines.push(
        [
          order.date,
          order.dispatchDate,
          order.dispatchStatus,
          slipRef,
          order.dealerCode,
          order.dealerName,
          order.dealerContactName,
          order.dealerPhone,
          order.dealerCity,
          order.routeName,
          order.hqName,
          order.salespersonName,
          order.purpose,
          order.status,
          item.productCode,
          item.productName,
          item.packSize,
          String(item.quantity),
          String(item.freeQuantity),
          item.unitPrice.toFixed(2),
          item.taxableAmount.toFixed(2),
          item.gstPercent.toFixed(2),
          item.gstAmount.toFixed(2),
          item.lineTotal.toFixed(2),
          idx === 0 ? order.discountAmount.toFixed(2) : '',
          idx === 0 ? order.netTotal.toFixed(2) : '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    });
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadDateOrdersCsv(
  report: DateOrdersReport,
  companyName: string,
  companyAddress: string
): string {
  const csv = formatDateOrdersCsv(report, companyName, companyAddress);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const filename =
    report.dateBasis === 'dispatch'
      ? `sangam-dispatch-orders-${report.date}.csv`
      : `sangam-orders-${report.date}.csv`;
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}

function renderA5CopyHeader(
  doc: JsPdfWithAutoTable,
  copy: DealerOrderCopy,
  companyName: string,
  companyAddress: string,
  isContinuation = false
): number {
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const marginX = 8;
  let y = 9;

  // Company Title (Left)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(companyName, marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(companyAddress, marginX, y + 3.8);

  // Document Title (Right)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    isContinuation ? 'ORDER COPY (CONT.)' : 'DEALER ORDER COPY',
    pageWidth - marginX,
    y,
    { align: 'right' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const headerDatePrefix = copy.dateBasis === 'dispatch' ? 'Dispatch' : 'Date';
  doc.text(
    `${headerDatePrefix}: ${copy.dateLabel}  |  Ref: ${copy.slipRef}`,
    pageWidth - marginX,
    y + 3.8,
    { align: 'right' }
  );

  y += 6.2;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.line(marginX, y, pageWidth - marginX, y);

  y += 3.5;

  // Two-column Dealer & Order Metadata box
  const contentW = pageWidth - marginX * 2;
  const leftW = contentW * 0.6;
  const boxH = 15.5;

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentW, boxH, 1, 1, 'FD');
  doc.line(marginX + leftW, y, marginX + leftW, y + boxH);

  // Left: Dealer details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('PARTY / DEALER', marginX + 2.5, y + 3.4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  const titleLine = `${copy.dealerName}${copy.dealerCode ? ` (${copy.dealerCode})` : ''}`;
  doc.text(doc.splitTextToSize(titleLine, leftW - 5)[0] ?? titleLine, marginX + 2.5, y + 7.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  const contactLine = [
    copy.dealerContactName ? `Attn: ${copy.dealerContactName}` : '',
    copy.dealerPhone ? `Ph: ${copy.dealerPhone}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  const addrLine = [copy.dealerAddress, copy.dealerCity].filter(Boolean).join(', ');
  if (contactLine) {
    doc.text(doc.splitTextToSize(contactLine, leftW - 5)[0] ?? contactLine, marginX + 2.5, y + 10.6);
  }
  if (addrLine) {
    doc.text(doc.splitTextToSize(addrLine, leftW - 5)[0] ?? addrLine, marginX + 2.5, y + 13.7);
  }

  // Right: Route / Dispatch / Salesperson / Type
  const rx = marginX + leftW + 2.5;
  const rw = contentW - leftW - 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('DISPATCH & ORDER INFO', rx, y + 3.4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  const routeHqLine = `Route: ${copy.routeName}  |  HQ: ${copy.hqName}`;
  doc.text(doc.splitTextToSize(routeHqLine, rw)[0] ?? routeHqLine, rx, y + 7);
  const dispatchStatusLabel = copy.hasMixedDispatchStatus
    ? `Mixed (${copy.dispatchStatuses.join(', ')})`
    : copy.dispatchStatus;
  if (copy.dateBasis === 'dispatch') {
    doc.setFont('helvetica', 'bold');
    const ordLine = `Order Date: ${copy.orderDateLabel || copy.dateLabel}  |  ${dispatchStatusLabel}`;
    doc.text(doc.splitTextToSize(ordLine, rw)[0] ?? ordLine, rx, y + 10.2);
    doc.setFont('helvetica', 'normal');
  } else if (copy.dispatchDateLabel) {
    doc.setFont('helvetica', 'bold');
    const dispLine = `Dispatch: ${copy.dispatchDateLabel}  |  ${dispatchStatusLabel}`;
    doc.text(doc.splitTextToSize(dispLine, rw)[0] ?? dispLine, rx, y + 10.2);
    doc.setFont('helvetica', 'normal');
  } else {
    const hqOnly = `Order Date: ${copy.dateLabel}  |  ${dispatchStatusLabel}`;
    doc.text(doc.splitTextToSize(hqOnly, rw)[0] ?? hqOnly, rx, y + 10.2);
  }
  const repLine = `By: ${copy.salespersonNames.join(', ')} | ${copy.purposes.join(', ')}`;
  doc.text(doc.splitTextToSize(repLine, rw)[0] ?? repLine, rx, y + 13.4);

  return y + boxH + 3;
}

function renderA5CopyFooter(
  doc: JsPdfWithAutoTable,
  copy: DealerOrderCopy,
  startY: number
): void {
  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 148mm
  const marginX = 8;
  const contentW = pageWidth - marginX * 2;
  const summaryBlockH = 32;

  let y = startY + 2;
  if (y + summaryBlockH > pageHeight - 5) {
    doc.addPage([A5_LANDSCAPE_MM.width, A5_LANDSCAPE_MM.height], 'landscape');
    y = 12;
  }

  // Left: Qty + GST slabs + Notes
  const leftW = contentW * 0.56;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  const qtyText =
    copy.totalFreeQty > 0
      ? `Total Qty: ${copy.totalPaidQty} Paid + ${copy.totalFreeQty} Free (${copy.totalPaidQty + copy.totalFreeQty} Units)`
      : `Total Qty: ${copy.totalPaidQty} Paid Unit${copy.totalPaidQty === 1 ? '' : 's'}`;
  doc.text(qtyText, marginX, y + 3.5);

  let noteY = y + 7.5;
  if (copy.gstSlabs.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    const slabSummary = copy.gstSlabs
      .map(
        (s) =>
          `GST ${s.gstPercent}%: Taxable ${formatPdfCurrency(s.taxableAmount)} | Tax ${formatPdfCurrency(s.gstAmount)}`
      )
      .join('   •   ');
    const wrapped = doc.splitTextToSize(slabSummary, leftW - 3);
    doc.text(wrapped.slice(0, 2), marginX, noteY);
    noteY += Math.min(2, wrapped.length) * 3.2;
  }

  if (copy.notes.length > 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    const noteText = `Remarks: ${copy.notes.join(' | ')}`;
    const wrappedNotes = doc.splitTextToSize(noteText, leftW - 3);
    doc.text(wrappedNotes.slice(0, 2), marginX, noteY + 0.8);
  }

  // Right: Totals Table Box
  const rightX = marginX + leftW + 4;
  const rightW = contentW - leftW - 4;
  const rowH = 4.3;
  const rows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: 'Trade Subtotal', value: formatPdfCurrency(copy.tradeSubtotal) },
    { label: 'Total GST', value: formatPdfCurrency(copy.totalGst) },
  ];
  if (copy.discountAmount > 0) {
    rows.push({
      label: 'Discount',
      value: `-${formatPdfCurrency(copy.discountAmount)}`,
    });
  }
  rows.push({
    label: 'Net Payable',
    value: formatPdfCurrency(copy.netTotal),
    bold: true,
  });

  const totalsBoxH = rows.length * rowH + 2;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(rightX, y, rightW, totalsBoxH, 1, 1, 'FD');

  rows.forEach((r, idx) => {
    const ry = y + 3.4 + idx * rowH;
    if (r.bold) {
      doc.setDrawColor(148, 163, 184);
      doc.line(rightX + 2, ry - 2.9, rightX + rightW - 2, ry - 2.9);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(51, 65, 85);
    }
    doc.text(r.label, rightX + 2.5, ry);
    doc.text(r.value, rightX + rightW - 2.5, ry, { align: 'right' });
  });

  // Signature Strip anchored neatly at the bottom of the A5 sheet
  const sigY = pageHeight - 8;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.line(marginX, sigY - 4, marginX + 45, sigY - 4);
  doc.line(pageWidth / 2 - 22, sigY - 4, pageWidth / 2 + 23, sigY - 4);
  doc.line(pageWidth - marginX - 45, sigY - 4, pageWidth - marginX, sigY - 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(100, 116, 139);
  doc.text('Dealer Signature', marginX, sigY - 0.8);
  doc.text('Sales Representative', pageWidth / 2 - 22, sigY - 0.8);
  doc.text('For Sangam Pharmaceuticals', pageWidth - marginX, sigY - 0.8, {
    align: 'right',
  });
}

export function buildDealerOrderCopiesA5Pdf(params: {
  copies: DealerOrderCopy[];
  companyName: string;
  companyAddress: string;
}): jsPDF {
  const { copies, companyName, companyAddress } = params;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a5',
  }) as JsPdfWithAutoTable;

  copies.forEach((copy, copyIdx) => {
    if (copyIdx > 0) {
      doc.addPage([A5_LANDSCAPE_MM.width, A5_LANDSCAPE_MM.height], 'landscape');
    }

    const tableStartY = renderA5CopyHeader(
      doc,
      copy,
      companyName,
      companyAddress,
      false
    );

    const bodyRows = copy.items.map((item, idx) => [
      String(idx + 1),
      item.packSize && item.packSize !== '—'
        ? `${item.productName} (${item.packSize})`
        : item.productName,
      String(item.quantity),
      item.freeQuantity > 0 ? String(item.freeQuantity) : '-',
      item.unitPrice.toFixed(2),
      item.taxableAmount.toFixed(2),
      item.gstPercent > 0 ? `${item.gstPercent}%` : '0%',
      item.gstAmount.toFixed(2),
      item.lineTotal.toFixed(2),
    ]);

    autoTable(doc, {
      startY: tableStartY,
      margin: { left: 8, right: 8, top: 34, bottom: 26 },
      head: [
        [
          '#',
          'Product Description',
          'Qty',
          'Free',
          'Rate',
          'Taxable',
          'GST%',
          'GST Amt',
          'Total (Rs.)',
        ],
      ],
      body: bodyRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.2,
        cellPadding: { top: 1.8, right: 2, bottom: 1.8, left: 2 },
        textColor: [15, 23, 42],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 6.9,
        halign: 'left',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 'auto', halign: 'left' },
        2: { cellWidth: 12, halign: 'right' },
        3: { cellWidth: 12, halign: 'right' },
        4: { cellWidth: 20, halign: 'right' },
        5: { cellWidth: 22, halign: 'right' },
        6: { cellWidth: 14, halign: 'right' },
        7: { cellWidth: 20, halign: 'right' },
        8: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
      },
      didDrawPage: (data) => {
        if (data.pageNumber > 1) {
          // Only redraw header on continuation pages of the same dealer copy
          renderA5CopyHeader(doc, copy, companyName, companyAddress, true);
        }
      },
    });

    const finalY = doc.lastAutoTable?.finalY ?? tableStartY + 12;
    renderA5CopyFooter(doc, copy, finalY);
  });

  // Add subtle page numbering for multi-page exports
  const totalPages = doc.getNumberOfPages();
  if (totalPages > 1) {
    for (let p = 1; p <= totalPages; p += 1) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `A5 Landscape · Page ${p} of ${totalPages}`,
        A5_LANDSCAPE_MM.width / 2,
        A5_LANDSCAPE_MM.height - 2.6,
        { align: 'center' }
      );
    }
  }

  return doc;
}

export function downloadDealerOrderCopiesA5Pdf(params: {
  copies: DealerOrderCopy[];
  dateIso: string;
  dateBasis?: OrderDateBasis;
  companyName: string;
  companyAddress: string;
}): string {
  const { copies, dateIso, dateBasis = 'order', companyName, companyAddress } = params;
  const doc = buildDealerOrderCopiesA5Pdf({
    copies,
    companyName,
    companyAddress,
  });
  const slug =
    copies.length === 1
      ? `${(copies[0].dealerCode || copies[0].dealerName)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')}`
      : `${copies.length}-dealers`;
  const prefix =
    dateBasis === 'dispatch' ? 'sangam-dispatch-a5' : 'sangam-order-a5';
  const filename = `${prefix}-${dateIso}-${slug}.pdf`;
  doc.save(filename);
  return filename;
}
