import * as XLSX from 'xlsx';
import {
  Dealer,
  FollowUp,
  HQ,
  MonthlyArchiveConfig,
  Product,
  UserProfile,
  Visit,
} from '../types';
import {
  calculateOrderLineBreakdown,
  calculateOrderSummary,
} from './orderBilling';
import { getLocalTodayIso } from './visitLogic';

export const ARCHIVE_SHEET_TABS = {
  visits: 'Archive_Visits',
  orderItems: 'Archive_OrderItems',
  followUps: 'Archive_FollowUps',
} as const;

export type ArchiveSheetTabName =
  (typeof ARCHIVE_SHEET_TABS)[keyof typeof ARCHIVE_SHEET_TABS];

export interface ArchiveSheetTabPayload {
  tabName: ArchiveSheetTabName;
  headers: string[];
  dataRows: string[][];
  keyColumns: number[];
}

export const DEFAULT_MONTHLY_ARCHIVE_CONFIG: MonthlyArchiveConfig = {
  enabled: false,
  lastArchivedMonth: '',
  lastArchivedAt: '',
  lastArchiveSummary: '',
};

const ISO_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

export function formatMonthLabel(monthKey: string): string {
  if (!ISO_MONTH_REGEX.test(monthKey)) return monthKey;
  const [yearStr, monthStr] = monthKey.split('-');
  const idx = Number(monthStr) - 1;
  return `${SHORT_MONTH_NAMES[idx] ?? monthStr} ${yearStr}`;
}

export function sanitizeMonthlyArchiveConfig(
  raw?: Partial<MonthlyArchiveConfig> | Record<string, unknown> | null
): MonthlyArchiveConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MONTHLY_ARCHIVE_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const enabled =
    typeof obj.enabled === 'boolean'
      ? obj.enabled
      : typeof obj.monthlyArchiveEnabled === 'boolean'
        ? obj.monthlyArchiveEnabled
        : DEFAULT_MONTHLY_ARCHIVE_CONFIG.enabled;

  const rawMonth = String(
    obj.lastArchivedMonth ?? obj.monthlyArchiveLastMonth ?? ''
  ).trim();
  const lastArchivedMonth = ISO_MONTH_REGEX.test(rawMonth) ? rawMonth : '';

  const lastArchivedAt = String(
    obj.lastArchivedAt ?? obj.monthlyArchiveLastAt ?? ''
  )
    .trim()
    .slice(0, 60);

  const lastArchiveSummary = String(
    obj.lastArchiveSummary ?? obj.monthlyArchiveLastSummary ?? ''
  )
    .trim()
    .slice(0, 200);

  return {
    enabled,
    lastArchivedMonth,
    lastArchivedAt,
    lastArchiveSummary,
  };
}

export interface MonthlyArchiveBucket {
  monthKey: string;
  label: string;
  visitCount: number;
  orderItemCount: number;
  orderValue: number;
  completedFollowUpCount: number;
}

export interface MonthlyArchiveAnalysis {
  activeMonthKey: string;
  activeMonthLabel: string;
  activeMonthStartIso: string;
  activeMonthVisitCount: number;
  activeFollowUpCount: number;
  openPriorFollowUpCount: number;
  archivableVisits: Visit[];
  archivableFollowUps: FollowUp[];
  archivableOrderItemCount: number;
  archivableOrderValue: number;
  totalArchivableDocs: number;
  monthsBreakdown: MonthlyArchiveBucket[];
  latestPriorMonthKey: string;
  estimatedBytesReclaimed: number;
  estimatedKbReclaimed: number;
}

function estimateFirestoreDocBytes(docObj: unknown): number {
  try {
    // Document JSON payload + Firestore field names & index entry overhead (~256B)
    return JSON.stringify(docObj).length + 256;
  } catch {
    return 512;
  }
}

/**
 * Separates active working-month records (kept in Firestore) from completed prior-month
 * operational records (eligible for free long-term archiving to Google Sheets).
 *
 * Guarantees:
 * - Current working month visits & follow-ups are ALWAYS kept in Firestore.
 * - Incomplete (open) follow-ups are NEVER archived/removed even if overdue from a prior month.
 * - Master collections (Users, HQs, Routes, Products, Dealers) are never touched.
 */
export function analyzeMonthlyArchiveCandidates(params: {
  visits: Visit[];
  followUps: FollowUp[];
  activeDateIso: string;
}): MonthlyArchiveAnalysis {
  const safeDate = ISO_DATE_REGEX.test(params.activeDateIso)
    ? params.activeDateIso
    : getLocalTodayIso();
  const activeMonthKey = safeDate.slice(0, 7);
  const activeMonthStartIso = `${activeMonthKey}-01`;

  const archivableVisits: Visit[] = [];
  let activeMonthVisitCount = 0;
  let archivableOrderItemCount = 0;
  let archivableOrderValue = 0;

  const buckets = new Map<string, MonthlyArchiveBucket>();
  const ensureBucket = (monthKey: string): MonthlyArchiveBucket => {
    const existing = buckets.get(monthKey);
    if (existing) return existing;
    const created: MonthlyArchiveBucket = {
      monthKey,
      label: formatMonthLabel(monthKey),
      visitCount: 0,
      orderItemCount: 0,
      orderValue: 0,
      completedFollowUpCount: 0,
    };
    buckets.set(monthKey, created);
    return created;
  };

  const archivableVisitIds = new Set<string>();
  const visitMonthById = new Map<string, string>();

  for (const visit of params.visits) {
    if (ISO_DATE_REGEX.test(visit.date) && visit.date < activeMonthStartIso) {
      archivableVisits.push(visit);
      archivableVisitIds.add(visit.id);
      const mKey = visit.date.slice(0, 7);
      visitMonthById.set(visit.id, mKey);
      const itemCount = Array.isArray(visit.orderItems) ? visit.orderItems.length : 0;
      const orderVal = Number.isFinite(visit.orderValue) ? visit.orderValue : 0;
      archivableOrderItemCount += itemCount;
      archivableOrderValue += orderVal;

      const bucket = ensureBucket(mKey);
      bucket.visitCount += 1;
      bucket.orderItemCount += itemCount;
      bucket.orderValue += orderVal;
    } else {
      activeMonthVisitCount += 1;
    }
  }

  const archivableFollowUps: FollowUp[] = [];
  let activeFollowUpCount = 0;
  let openPriorFollowUpCount = 0;

  for (const fu of params.followUps) {
    const effectiveDate = ISO_DATE_REGEX.test(fu.completedDate)
      ? fu.completedDate
      : ISO_DATE_REGEX.test(fu.dueDate)
        ? fu.dueDate
        : '';
    const isPriorDate = Boolean(effectiveDate && effectiveDate < activeMonthStartIso);
    const linkedToArchivedVisit = Boolean(fu.visitId && archivableVisitIds.has(fu.visitId));

    if (fu.completed && (isPriorDate || linkedToArchivedVisit)) {
      archivableFollowUps.push(fu);
      const mKey = isPriorDate
        ? effectiveDate.slice(0, 7)
        : visitMonthById.get(fu.visitId) || activeMonthKey;
      const bucket = ensureBucket(mKey);
      bucket.completedFollowUpCount += 1;
    } else {
      activeFollowUpCount += 1;
      if (!fu.completed && isPriorDate) {
        openPriorFollowUpCount += 1;
      }
    }
  }

  archivableVisits.sort((a, b) =>
    a.date !== b.date
      ? a.date.localeCompare(b.date)
      : a.scheduledTime.localeCompare(b.scheduledTime)
  );
  archivableFollowUps.sort((a, b) =>
    (a.completedDate || a.dueDate).localeCompare(b.completedDate || b.dueDate)
  );

  const monthsBreakdown = Array.from(buckets.values()).sort((a, b) =>
    b.monthKey.localeCompare(a.monthKey)
  );

  let estimatedBytesReclaimed = 0;
  for (const v of archivableVisits) {
    estimatedBytesReclaimed += estimateFirestoreDocBytes(v);
  }
  for (const fu of archivableFollowUps) {
    estimatedBytesReclaimed += estimateFirestoreDocBytes(fu);
  }

  const totalArchivableDocs = archivableVisits.length + archivableFollowUps.length;

  return {
    activeMonthKey,
    activeMonthLabel: formatMonthLabel(activeMonthKey),
    activeMonthStartIso,
    activeMonthVisitCount,
    activeFollowUpCount,
    openPriorFollowUpCount,
    archivableVisits,
    archivableFollowUps,
    archivableOrderItemCount,
    archivableOrderValue,
    totalArchivableDocs,
    monthsBreakdown,
    latestPriorMonthKey: monthsBreakdown[0]?.monthKey ?? '',
    estimatedBytesReclaimed,
    estimatedKbReclaimed: Math.round((estimatedBytesReclaimed / 1024) * 10) / 10,
  };
}

export interface MonthlyArchiveEvaluation {
  hasPriorMonthData: boolean;
  isDueForMonthEnd: boolean;
  canArchiveToSheetsNow: boolean;
  needsLinkedSheet: boolean;
  needsSheetsAuth: boolean;
  statusTone: 'clean' | 'due' | 'paused';
  statusLabel: string;
}

export function evaluateMonthlyArchiveStatus(params: {
  config: MonthlyArchiveConfig;
  analysis: MonthlyArchiveAnalysis;
  hasLinkedSheet: boolean;
  hasSheetsToken: boolean;
}): MonthlyArchiveEvaluation {
  const { config, analysis, hasLinkedSheet, hasSheetsToken } = params;
  const hasPriorMonthData = analysis.totalArchivableDocs > 0;
  const isDueForMonthEnd = config.enabled && hasPriorMonthData;
  const needsLinkedSheet = !hasLinkedSheet;
  const needsSheetsAuth = hasLinkedSheet && !hasSheetsToken;
  const canArchiveToSheetsNow =
    hasPriorMonthData && hasLinkedSheet && hasSheetsToken;

  let statusTone: 'clean' | 'due' | 'paused' = 'paused';
  let statusLabel = 'Manual archive only';

  if (config.enabled) {
    if (!hasPriorMonthData) {
      statusTone = 'clean';
      statusLabel = `Active month only (${analysis.activeMonthLabel})`;
    } else if (needsLinkedSheet) {
      statusTone = 'due';
      statusLabel = `${analysis.totalArchivableDocs} prior-month docs · Link Google Sheet`;
    } else if (needsSheetsAuth) {
      statusTone = 'due';
      statusLabel = `${analysis.totalArchivableDocs} prior-month docs · Authorize Sheets`;
    } else {
      statusTone = 'due';
      statusLabel = `${analysis.totalArchivableDocs} prior-month docs ready to archive`;
    }
  } else if (!hasPriorMonthData) {
    statusTone = 'clean';
    statusLabel = `Firestore clean (${analysis.activeMonthLabel} only)`;
  }

  return {
    hasPriorMonthData,
    isDueForMonthEnd,
    canArchiveToSheetsNow,
    needsLinkedSheet,
    needsSheetsAuth,
    statusTone,
    statusLabel,
  };
}

export function buildMonthlyArchiveSheetTabs(params: {
  visits: Visit[];
  followUps: FollowUp[];
  users: UserProfile[];
  hqs: HQ[];
  dealers: Dealer[];
  products: Product[];
}): ArchiveSheetTabPayload[] {
  const dealersById = new Map(params.dealers.map((d) => [d.id, d]));
  const productsById = new Map(params.products.map((p) => [p.id, p]));
  const usersById = new Map(params.users.map((u) => [u.uid, u]));
  const hqsById = new Map(params.hqs.map((h) => [h.id, h]));

  const visitHeaders = [
    'Archive Month',
    'ID',
    'Dealer ID',
    'Route ID',
    'HQ ID',
    'Date',
    'Scheduled Time',
    'Purpose',
    'Status',
    'Check-In',
    'Check-Out',
    'Order Value (INR ₹)',
    'Outcome',
    'Notes',
    'Owner UID',
    'Dealer Name',
    'Salesperson',
    'Item Lines',
    'Total Units',
    'Items Ordered',
    'Gross Order Value (INR ₹)',
    'Discount Type',
    'Discount (%)',
    'Discount Amount (INR ₹)',
  ];

  const visitRows: string[][] = params.visits.map((v) => {
    const dealer = dealersById.get(v.dealerId);
    const owner = usersById.get(v.ownerId);
    const items = Array.isArray(v.orderItems) ? v.orderItems : [];
    const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
    const summary = calculateOrderSummary(items, v.orderValue, {
      discountType: v.discountType === 'amount' ? 'amount' : 'percent',
      discountPercent: v.discountPercent ?? 0,
      discountAmount: v.discountAmount ?? 0,
    });
    const itemsSummary =
      items.length > 0
        ? items
            .map((item) =>
              item.freeQuantity && item.freeQuantity > 0
                ? `${item.productName} ×${item.quantity} (+${item.freeQuantity} free)`
                : `${item.productName} ×${item.quantity}`
            )
            .join(', ')
        : v.orderValue > 0
          ? 'Lump-sum order'
          : '';
    return [
      v.date.slice(0, 7),
      v.id,
      v.dealerId,
      v.routeId,
      v.hqId,
      v.date,
      v.scheduledTime,
      v.purpose,
      v.status,
      v.checkInTime,
      v.checkOutTime,
      String(v.orderValue),
      v.outcome,
      v.notes,
      v.ownerId,
      dealer?.name || '',
      owner?.displayName || owner?.email || '',
      String(items.length),
      String(totalUnits),
      itemsSummary,
      String(items.length > 0 ? summary.grossTotal : v.orderValue),
      summary.discountType,
      String(summary.discountPercent),
      String(summary.discountAmount),
    ];
  });

  const orderItemHeaders = [
    'Archive Month',
    'Visit ID',
    'Date',
    'Status',
    'Dealer ID',
    'Dealer Name',
    'Dealer Code',
    'Route',
    'HQ',
    'Owner UID',
    'Salesperson',
    'Product ID',
    'Product Code',
    'Product Name',
    'Pack Size',
    'Quantity',
    'Trade Price (INR ₹)',
    'Line Total (INR ₹)',
    'Free Qty',
    'Trade Value (INR ₹)',
    'GST (%)',
    'GST Amount (INR ₹)',
  ];

  const orderItemRows: string[][] = [];
  for (const v of params.visits) {
    const items = Array.isArray(v.orderItems) ? v.orderItems : [];
    if (items.length === 0) continue;
    const dealer = dealersById.get(v.dealerId);
    const owner = usersById.get(v.ownerId);
    const hqName =
      dealer?.hqName || owner?.hqName || hqsById.get(v.hqId)?.name || '';
    const salespersonName = owner?.displayName || owner?.email || 'Salesperson';

    for (const item of items) {
      const catalogProduct = productsById.get(item.productId);
      const productCode = item.productCode || catalogProduct?.code || '';
      const productName = item.productName || catalogProduct?.name || '';
      const packSize = item.packSize || catalogProduct?.packSize || '';
      const breakdown = calculateOrderLineBreakdown(item);

      orderItemRows.push([
        v.date.slice(0, 7),
        v.id,
        v.date,
        v.status,
        v.dealerId,
        dealer?.name || '',
        dealer?.code || '',
        dealer?.routeName || '',
        hqName,
        v.ownerId,
        salespersonName,
        item.productId,
        productCode,
        productName,
        packSize,
        String(breakdown.quantity),
        String(breakdown.unitPrice),
        String(breakdown.lineTotal),
        String(breakdown.freeQuantity),
        String(breakdown.taxableAmount),
        String(breakdown.gstPercent),
        String(breakdown.gstAmount),
      ]);
    }
  }

  const followUpHeaders = [
    'Archive Month',
    'ID',
    'Dealer ID',
    'Dealer Name',
    'Visit ID',
    'Title',
    'Due Date',
    'Priority',
    'Completed',
    'Completed Date',
    'Owner UID',
    'Salesperson',
  ];

  const followUpRows: string[][] = params.followUps.map((f) => {
    const dealer = dealersById.get(f.dealerId);
    const owner = usersById.get(f.ownerId);
    const effectiveDate = f.completedDate || f.dueDate || '';
    return [
      effectiveDate.slice(0, 7),
      f.id,
      f.dealerId,
      dealer?.name || '',
      f.visitId,
      f.title,
      f.dueDate,
      f.priority,
      f.completed ? 'Yes' : 'No',
      f.completedDate,
      f.ownerId,
      owner?.displayName || owner?.email || '',
    ];
  });

  const tabs: ArchiveSheetTabPayload[] = [];
  if (visitRows.length > 0) {
    tabs.push({
      tabName: ARCHIVE_SHEET_TABS.visits,
      headers: visitHeaders,
      dataRows: visitRows,
      keyColumns: [1], // Visit ID
    });
  }
  if (orderItemRows.length > 0) {
    tabs.push({
      tabName: ARCHIVE_SHEET_TABS.orderItems,
      headers: orderItemHeaders,
      dataRows: orderItemRows,
      keyColumns: [1, 11], // Visit ID + Product ID
    });
  }
  if (followUpRows.length > 0) {
    tabs.push({
      tabName: ARCHIVE_SHEET_TABS.followUps,
      headers: followUpHeaders,
      dataRows: followUpRows,
      keyColumns: [1], // FollowUp ID
    });
  }

  return tabs;
}

function buildRowCompositeKey(row: string[], keyColumns: number[]): string {
  return keyColumns.map((colIdx) => String(row[colIdx] ?? '').trim()).join('::');
}

/**
 * Append-only deduplicated merger for Google Sheets archive tabs.
 * Preserves every previously archived month's rows, updates in-place if the
 * same record ID is re-archived, and appends new rows cleanly at the bottom.
 */
export function mergeArchiveSheetRows(params: {
  existingSheetValues?: string[][];
  headers: string[];
  incomingRows: string[][];
  keyColumns: number[];
}): {
  mergedMatrix: string[][];
  existingCount: number;
  appendedCount: number;
  updatedCount: number;
} {
  const { existingSheetValues, headers, incomingRows, keyColumns } = params;
  const rawExisting = Array.isArray(existingSheetValues) ? existingSheetValues : [];
  const hasExistingHeader =
    rawExisting.length > 0 &&
    String(rawExisting[0]?.[0] ?? '').trim().toLowerCase() ===
      String(headers[0] ?? '').trim().toLowerCase();

  const existingData = (hasExistingHeader ? rawExisting.slice(1) : rawExisting)
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row) => {
      const padded = headers.map((_, idx) => String(row[idx] ?? ''));
      return padded;
    });

  const resultRows: string[][] = [...existingData];
  const indexByKey = new Map<string, number>();

  resultRows.forEach((row, idx) => {
    const key = buildRowCompositeKey(row, keyColumns);
    if (key.replace(/:/g, '').trim().length > 0) {
      indexByKey.set(key, idx);
    }
  });

  let appendedCount = 0;
  let updatedCount = 0;

  for (const incoming of incomingRows) {
    const normalized = headers.map((_, idx) => String(incoming[idx] ?? ''));
    const key = buildRowCompositeKey(normalized, keyColumns);
    const existingIdx = key ? indexByKey.get(key) : undefined;
    if (existingIdx !== undefined) {
      resultRows[existingIdx] = normalized;
      updatedCount += 1;
    } else {
      indexByKey.set(key, resultRows.length);
      resultRows.push(normalized);
      appendedCount += 1;
    }
  }

  return {
    mergedMatrix: [headers, ...resultRows],
    existingCount: existingData.length,
    appendedCount,
    updatedCount,
  };
}

export function downloadMonthlyArchiveExcelWorkbook(params: {
  archiveTabs: ArchiveSheetTabPayload[];
  analysis: MonthlyArchiveAnalysis;
  companyName: string;
  generatedTimestamp: string;
}): { filename: string; totalRows: number } {
  const wb = XLSX.utils.book_new();
  const totalRows = params.archiveTabs.reduce(
    (sum, tab) => sum + tab.dataRows.length,
    0
  );

  const summaryRows: Array<Array<string | number>> = [
    ['Company', params.companyName],
    ['Archive Type', 'Month-End Free-Tier Storage Archive'],
    ['Generated On', params.generatedTimestamp],
    ['Active Working Month Kept in Firestore', params.analysis.activeMonthLabel],
    ['Archived Visits', params.analysis.archivableVisits.length],
    ['Archived Order Line Items', params.analysis.archivableOrderItemCount],
    ['Archived Completed Follow-Ups', params.analysis.archivableFollowUps.length],
    ['Estimated Firestore Freed (KB)', params.analysis.estimatedKbReclaimed],
    [],
    ['Month', 'Visits', 'Order Lines', 'Order Value (INR ₹)', 'Completed Follow-Ups'],
    ...params.analysis.monthsBreakdown.map((b) => [
      b.label,
      b.visitCount,
      b.orderItemCount,
      b.orderValue,
      b.completedFollowUpCount,
    ]),
  ];

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Archive_Summary');

  for (const tab of params.archiveTabs) {
    const ws = XLSX.utils.aoa_to_sheet([tab.headers, ...tab.dataRows]);
    XLSX.utils.book_append_sheet(wb, ws, tab.tabName.slice(0, 31));
  }

  const tag = params.analysis.latestPriorMonthKey || params.analysis.activeMonthKey;
  const filename = `sangam-fieldline-archive-through-${tag}.xlsx`;
  XLSX.writeFile(wb, filename, { compression: true });
  return { filename, totalRows };
}
