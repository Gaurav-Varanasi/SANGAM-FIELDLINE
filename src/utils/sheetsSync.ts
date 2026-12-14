import {
  Dealer,
  DealerTier,
  FollowUp,
  FollowUpPriority,
  HQ,
  Product,
  ProductCategory,
  ProductStatus,
  Route,
  RouteStatus,
  UserProfile,
  Visit,
  VisitOrderItem,
  VisitPurpose,
  VisitStatus,
} from '../types';
import {
  FIELD_LIMITS,
  PRODUCT_CATEGORIES,
  PRODUCT_LIMITS,
  calculateOrderItemsTotal,
  calculateTradePriceWithTax,
  hasValidGpsCoords,
  parseGpsCoordinatePair,
  sanitizeProductIds,
  sanitizeProductPricing,
  sanitizeText,
  sanitizeVisitOrderItems,
} from './visitLogic';
import {
  calculateOrderLineBreakdown,
  calculateOrderSummary,
  sanitizeOrderDiscount,
} from './orderBilling';

export const SHEET_TAB_NAMES = {
  users: 'Users',
  hqs: 'HQs',
  routes: 'Routes',
  products: 'Products',
  dealers: 'Dealers',
  visits: 'Visits',
  orderItems: 'OrderItems',
  followUps: 'FollowUps',
} as const;

export type SheetTabName = (typeof SHEET_TAB_NAMES)[keyof typeof SHEET_TAB_NAMES];

export interface SheetTabPayload {
  tabName: SheetTabName;
  rows: string[][];
}

export interface WorkspaceSnapshot {
  isAdmin: boolean;
  users: UserProfile[];
  hqs: HQ[];
  routes: Route[];
  products: Product[];
  dealers: Dealer[];
  visits: Visit[];
  followUps: FollowUp[];
}

export interface SheetImportPreview {
  hqs: HQ[];
  routes: Route[];
  products: Product[];
  dealers: Dealer[];
  visits: Visit[];
  followUps: FollowUp[];
  counts: {
    hqsNew: number;
    hqsUpdated: number;
    routesNew: number;
    routesUpdated: number;
    productsNew: number;
    productsUpdated: number;
    dealersNew: number;
    dealersUpdated: number;
    visitsNew: number;
    visitsUpdated: number;
    orderItemsParsed: number;
    followUpsNew: number;
    followUpsUpdated: number;
    skippedRows: number;
  };
  warnings: string[];
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^\d{2}:\d{2}$/;

const VALID_TIERS: DealerTier[] = ['Platinum', 'Gold', 'Standard'];
const VALID_PRODUCT_STATUSES: ProductStatus[] = ['Active', 'Discontinued'];
const VALID_PURPOSES: VisitPurpose[] = [
  'Quarterly Review',
  'Order Collection',
  'Telephonic Order',
  'Stock Audit',
  'New Lineup Pitch',
  'Display Inspection',
  'Payment Follow-up',
];
const VALID_VISIT_STATUSES: VisitStatus[] = [
  'Scheduled',
  'In Progress',
  'Completed',
  'Cancelled',
];
const VALID_ROUTE_STATUSES: RouteStatus[] = ['Active', 'Paused'];
const VALID_PRIORITIES: FollowUpPriority[] = ['High', 'Normal'];

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,100}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function serializeWorkspaceToSheetTabs(
  snapshot: WorkspaceSnapshot
): SheetTabPayload[] {
  const tabs: SheetTabPayload[] = [];
  const dealersById = new Map(snapshot.dealers.map((d) => [d.id, d]));
  const productsById = new Map(snapshot.products.map((p) => [p.id, p]));
  const usersById = new Map(snapshot.users.map((u) => [u.uid, u]));
  const hqsById = new Map(snapshot.hqs.map((h) => [h.id, h]));

  if (snapshot.isAdmin) {
    tabs.push({
      tabName: SHEET_TAB_NAMES.users,
      rows: [
        ['UID', 'Display Name', 'Email', 'Role', 'HQ ID', 'HQ Name', 'Assigned Route IDs'],
        ...snapshot.users.map((u) => [
          u.uid,
          u.displayName,
          u.email,
          u.role,
          u.hqId,
          u.hqName,
          u.assignedRouteIds.join(', '),
        ]),
      ],
    });
  }

  tabs.push({
    tabName: SHEET_TAB_NAMES.hqs,
    rows: [
      ['ID', 'Code', 'Name', 'City', 'State', 'Address', 'Owner UID'],
      ...snapshot.hqs.map((h) => [
        h.id,
        h.code,
        h.name,
        h.city,
        h.state,
        h.address,
        h.ownerId,
      ]),
    ],
  });

  tabs.push({
    tabName: SHEET_TAB_NAMES.routes,
    rows: [
      [
        'ID',
        'Code',
        'Name',
        'HQ ID',
        'HQ Name',
        'Assigned User ID',
        'Assigned User Name',
        'Visit Day',
        'Status',
        'Owner UID',
      ],
      ...snapshot.routes.map((r) => [
        r.id,
        r.code,
        r.name,
        r.hqId,
        r.hqName,
        r.assignedUserId,
        r.assignedUserName,
        r.visitDay,
        r.status,
        r.ownerId,
      ]),
    ],
  });

  tabs.push({
    tabName: SHEET_TAB_NAMES.products,
    rows: [
      [
        'ID',
        'Code',
        'Name',
        'Category',
        'Pack Size',
        'MRP (INR ₹)',
        'Status',
        'Notes',
        'Owner UID',
        'Trade Price (INR ₹)',
        'GST (%)',
        'Trade Price with Tax (INR ₹)',
      ],
      ...snapshot.products.map((p) => {
        const pricing = sanitizeProductPricing(p.tradePrice, p.gstPercent);
        return [
          p.id,
          p.code,
          p.name,
          p.category,
          p.packSize,
          String(p.mrp),
          p.status,
          p.notes,
          p.ownerId,
          String(pricing.tradePrice),
          String(pricing.gstPercent),
          String(pricing.tradePriceWithTax),
        ];
      }),
    ],
  });

  tabs.push({
    tabName: SHEET_TAB_NAMES.dealers,
    rows: [
      [
        'ID',
        'Code',
        'Name',
        'Contact Name',
        'Phone',
        'Email',
        'City',
        'Address',
        'Route ID',
        'Route Name',
        'HQ ID',
        'HQ Name',
        'Tier',
        'Credit Status',
        'Visit Cadence Days',
        'Notes',
        'Owner UID',
        'Latitude',
        'Longitude',
        'Mapped Product IDs',
        'Mapped Products',
      ],
      ...snapshot.dealers.map((d) => {
        const mappedIds = Array.isArray(d.productIds) ? d.productIds : [];
        const mappedNames = mappedIds
          .map((pid) => productsById.get(pid)?.name || pid)
          .join(', ');
        return [
          d.id,
          d.code,
          d.name,
          d.contactName,
          d.phone,
          d.email,
          d.city,
          d.address,
          d.routeId,
          d.routeName,
          d.hqId,
          d.hqName,
          d.tier,
          d.creditStatus,
          String(d.visitCadenceDays),
          d.notes,
          d.ownerId,
          hasValidGpsCoords(d.latitude, d.longitude) ? (d.latitude as number).toFixed(6) : '',
          hasValidGpsCoords(d.latitude, d.longitude) ? (d.longitude as number).toFixed(6) : '',
          mappedIds.join(', '),
          mappedNames,
        ];
      }),
    ],
  });

  tabs.push({
    tabName: SHEET_TAB_NAMES.visits,
    rows: [
      [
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
      ],
      ...snapshot.visits.map((v) => {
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
      }),
    ],
  });

  // Dedicated Item & Party-Wise Order Lines tab (one row per ordered product item)
  const orderItemRows: string[][] = [];
  const sortedVisitsForOrders = [...snapshot.visits].sort((a, b) =>
    a.date !== b.date
      ? b.date.localeCompare(a.date)
      : b.scheduledTime.localeCompare(a.scheduledTime)
  );
  for (const v of sortedVisitsForOrders) {
    const items = Array.isArray(v.orderItems) ? v.orderItems : [];
    if (items.length === 0) continue;
    const dealer = dealersById.get(v.dealerId);
    const owner = usersById.get(v.ownerId);
    const hqName =
      dealer?.hqName ||
      owner?.hqName ||
      hqsById.get(v.hqId)?.name ||
      '';
    const salespersonName = owner?.displayName || owner?.email || 'Salesperson';

    for (const item of items) {
      const catalogProduct = productsById.get(item.productId);
      const productCode = item.productCode || catalogProduct?.code || '';
      const productName = item.productName || catalogProduct?.name || '';
      const packSize = item.packSize || catalogProduct?.packSize || '';
      const breakdown = calculateOrderLineBreakdown(item);

      orderItemRows.push([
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

  tabs.push({
    tabName: SHEET_TAB_NAMES.orderItems,
    rows: [
      [
        'Visit ID',
        'Date',
        'Visit Status',
        'Dealer ID',
        'Party (Dealer) Name',
        'Dealer Code',
        'Route',
        'HQ',
        'Salesperson UID',
        'Salesperson Name',
        'Product ID',
        'Product Code',
        'Product Name',
        'Pack Size',
        'Quantity',
        'Unit Rate (INR ₹)',
        'Line Total (INR ₹)',
        'Free Qty',
        'Trade Value (INR ₹)',
        'GST (%)',
        'GST Amount (INR ₹)',
      ],
      ...orderItemRows,
    ],
  });

  tabs.push({
    tabName: SHEET_TAB_NAMES.followUps,
    rows: [
      [
        'ID',
        'Dealer ID',
        'Visit ID',
        'Title',
        'Due Date',
        'Priority',
        'Completed',
        'Completed Date',
        'Owner UID',
      ],
      ...snapshot.followUps.map((f) => [
        f.id,
        f.dealerId,
        f.visitId,
        f.title,
        f.dueDate,
        f.priority,
        f.completed ? 'TRUE' : 'FALSE',
        f.completedDate,
        f.ownerId,
      ]),
    ],
  });

  return tabs;
}

function makeSafeId(raw: string, prefix: string, index: number): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${prefix}_sheet_${Date.now()}_${index}`;
}

function cell(row: string[], idx: number): string {
  return typeof row[idx] === 'string' ? row[idx].trim() : '';
}

export function parseSheetTabsToImportPreview(params: {
  tabData: Partial<Record<SheetTabName, string[][]>>;
  existingHqs: HQ[];
  existingRoutes: Route[];
  existingProducts?: Product[];
  existingDealers: Dealer[];
  existingVisits: Visit[];
  existingFollowUps: FollowUp[];
  currentUserId: string;
  currentUserName: string;
  isAdmin: boolean;
}): SheetImportPreview {
  const {
    tabData,
    existingHqs,
    existingRoutes,
    existingProducts = [],
    existingDealers,
    existingVisits,
    existingFollowUps,
    currentUserId,
    currentUserName,
    isAdmin,
  } = params;

  const warnings: string[] = [];
  let skippedRows = 0;

  const existingHqIds = new Set(existingHqs.map((h) => h.id));
  const existingRouteIds = new Set(existingRoutes.map((r) => r.id));
  const existingProductIds = new Set(existingProducts.map((p) => p.id));
  const existingDealerIds = new Set(existingDealers.map((d) => d.id));
  const existingVisitIds = new Set(existingVisits.map((v) => v.id));
  const existingFollowUpIds = new Set(existingFollowUps.map((f) => f.id));
  const existingDealersById = new Map(existingDealers.map((d) => [d.id, d]));
  const existingVisitsById = new Map(existingVisits.map((v) => [v.id, v]));

  const hqs: HQ[] = [];
  let hqsNew = 0;
  let hqsUpdated = 0;

  const knownHqsById = new Map<string, HQ>(existingHqs.map((h) => [h.id, h]));

  const hqRows = (tabData.HQs ?? []).slice(1);
  hqRows.forEach((row, idx) => {
    const code = sanitizeText(cell(row, 1).toUpperCase(), FIELD_LIMITS.code);
    const name = sanitizeText(cell(row, 2), FIELD_LIMITS.name);
    const city = sanitizeText(cell(row, 3), FIELD_LIMITS.city);
    if (code.length < 2 || !name || !city) {
      if (row.some((c) => c.trim())) {
        skippedRows += 1;
        warnings.push(`HQs row ${idx + 2}: missing valid Code, Name, or City.`);
      }
      return;
    }
    const id = makeSafeId(cell(row, 0), 'hq', idx);
    const rawOwner = cell(row, 6);
    const ownerId =
      isAdmin && VALID_ID_REGEX.test(rawOwner) ? rawOwner : currentUserId;
    const hq: HQ = {
      id,
      code,
      name,
      city,
      state: sanitizeText(cell(row, 4), FIELD_LIMITS.state),
      address: sanitizeText(cell(row, 5), FIELD_LIMITS.address),
      ownerId,
    };
    hqs.push(hq);
    knownHqsById.set(hq.id, hq);
    if (existingHqIds.has(id)) hqsUpdated += 1;
    else hqsNew += 1;
  });

  const routes: Route[] = [];
  let routesNew = 0;
  let routesUpdated = 0;
  const knownRoutesById = new Map<string, Route>(existingRoutes.map((r) => [r.id, r]));

  const routeRows = (tabData.Routes ?? []).slice(1);
  routeRows.forEach((row, idx) => {
    const code = sanitizeText(cell(row, 1).toUpperCase(), FIELD_LIMITS.code);
    const name = sanitizeText(cell(row, 2), FIELD_LIMITS.name);
    const hqId = cell(row, 3);
    const parentHq = knownHqsById.get(hqId);
    if (code.length < 2 || !name || !parentHq) {
      if (row.some((c) => c.trim())) {
        skippedRows += 1;
        warnings.push(
          `Routes row ${idx + 2}: missing Code, Name, or valid HQ ID (${hqId || 'empty'}).`
        );
      }
      return;
    }
    const id = makeSafeId(cell(row, 0), 'rt', idx);
    const rawAssignedId = cell(row, 5);
    const assignedUserId =
      isAdmin && VALID_ID_REGEX.test(rawAssignedId) ? rawAssignedId : currentUserId;
    const assignedUserName = sanitizeText(
      cell(row, 6) || currentUserName,
      FIELD_LIMITS.name
    );
    const rawStatus = cell(row, 8) as RouteStatus;
    const status: RouteStatus = VALID_ROUTE_STATUSES.includes(rawStatus)
      ? rawStatus
      : 'Active';
    const rawOwner = cell(row, 9);
    const ownerId =
      isAdmin && VALID_ID_REGEX.test(rawOwner) ? rawOwner : assignedUserId;
    const route: Route = {
      id,
      code,
      name,
      hqId: parentHq.id,
      hqName: sanitizeText(parentHq.name, FIELD_LIMITS.name),
      assignedUserId,
      assignedUserName,
      visitDay: sanitizeText(cell(row, 7) || 'Flexible', FIELD_LIMITS.visitDay),
      status,
      ownerId,
    };
    routes.push(route);
    knownRoutesById.set(route.id, route);
    if (existingRouteIds.has(id)) routesUpdated += 1;
    else routesNew += 1;
  });

  // Products catalog (Admin-managed)
  const products: Product[] = [];
  let productsNew = 0;
  let productsUpdated = 0;
  const knownProductsById = new Map<string, Product>(
    existingProducts.map((p) => [p.id, p])
  );

  const productHeader = tabData.Products?.[0] ?? [];
  const hasTradePricingColumns = productHeader.length >= 10;
  const productRows = (tabData.Products ?? []).slice(1);
  productRows.forEach((row, idx) => {
    const code = sanitizeText(cell(row, 1).toUpperCase(), PRODUCT_LIMITS.codeMax);
    const name = sanitizeText(cell(row, 2), PRODUCT_LIMITS.nameMax);
    const mrpNum = Number(cell(row, 5));
    if (
      code.length < PRODUCT_LIMITS.codeMin ||
      !name ||
      Number.isNaN(mrpNum) ||
      mrpNum < 0 ||
      mrpNum > PRODUCT_LIMITS.maxMrp
    ) {
      if (row.some((c) => c.trim())) {
        skippedRows += 1;
        warnings.push(
          `Products row ${idx + 2}: missing valid Code, Name, or non-negative MRP.`
        );
      }
      return;
    }

    const id = makeSafeId(cell(row, 0), 'prod', idx);
    const existingProd = knownProductsById.get(id);

    let tradePrice = existingProd?.tradePrice ?? 0;
    let gstPercent = existingProd?.gstPercent ?? 0;
    if (hasTradePricingColumns || row.length >= 10) {
      const rawTradeStr = cell(row, 9);
      const rawGstStr = cell(row, 10);
      const parsedTrade = rawTradeStr === '' ? 0 : Number(rawTradeStr);
      const parsedGst = rawGstStr === '' ? 0 : Number(rawGstStr);
      if (
        !Number.isFinite(parsedTrade) ||
        parsedTrade < 0 ||
        parsedTrade > PRODUCT_LIMITS.maxTradePrice ||
        !Number.isFinite(parsedGst) ||
        parsedGst < 0 ||
        parsedGst > PRODUCT_LIMITS.maxGstPercent
      ) {
        skippedRows += 1;
        warnings.push(
          `Products row ${idx + 2}: invalid Trade Price or GST % (must be 0–100%).`
        );
        return;
      }
      tradePrice = Math.round(parsedTrade * 100) / 100;
      gstPercent = Math.round(parsedGst * 100) / 100;
    }
    const tradePriceWithTax = calculateTradePriceWithTax(tradePrice, gstPercent);

    const rawCategory = cell(row, 3) as ProductCategory;
    const category: ProductCategory = PRODUCT_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : 'Other';
    const rawStatus = cell(row, 6) as ProductStatus;
    const status: ProductStatus = VALID_PRODUCT_STATUSES.includes(rawStatus)
      ? rawStatus
      : 'Active';
    const rawOwner = cell(row, 8);
    const ownerId =
      isAdmin && VALID_ID_REGEX.test(rawOwner) ? rawOwner : currentUserId;
    const product: Product = {
      id,
      code,
      name,
      category,
      packSize: sanitizeText(cell(row, 4), PRODUCT_LIMITS.packSizeMax),
      mrp: Math.round(mrpNum * 100) / 100,
      tradePrice,
      gstPercent,
      tradePriceWithTax,
      status,
      notes: sanitizeText(cell(row, 7), PRODUCT_LIMITS.notesMax),
      ownerId,
    };
    products.push(product);
    knownProductsById.set(product.id, product);
    if (existingProductIds.has(id)) productsUpdated += 1;
    else productsNew += 1;
  });

  const knownProductIdSet = new Set(knownProductsById.keys());

  const dealers: Dealer[] = [];
  let dealersNew = 0;
  let dealersUpdated = 0;
  const knownDealersById = new Map<string, Dealer>(existingDealers.map((d) => [d.id, d]));

  const dealerHeader = tabData.Dealers?.[0] ?? [];
  const hasMappedProductIdsColumn = dealerHeader.length >= 20;
  const dealerRows = (tabData.Dealers ?? []).slice(1);
  dealerRows.forEach((row, idx) => {
    const code = sanitizeText(cell(row, 1).toUpperCase(), FIELD_LIMITS.code);
    const name = sanitizeText(cell(row, 2), FIELD_LIMITS.dealerName);
    const contactName = sanitizeText(cell(row, 3), FIELD_LIMITS.contactName);
    const city = sanitizeText(cell(row, 6), FIELD_LIMITS.city);
    const routeId = cell(row, 8);
    const parentRoute = knownRoutesById.get(routeId);
    if (code.length < 2 || !name || !contactName || !city || !parentRoute) {
      if (row.some((c) => c.trim())) {
        skippedRows += 1;
        warnings.push(
          `Dealers row ${idx + 2}: missing required fields or valid Route ID (${routeId || 'empty'}).`
        );
      }
      return;
    }
    const id = makeSafeId(cell(row, 0), 'dlr', idx);
    const rawTier = cell(row, 12) as DealerTier;
    const tier: DealerTier = VALID_TIERS.includes(rawTier) ? rawTier : 'Standard';
    const creditStatus = cell(row, 13) === 'Review' ? 'Review' : 'Good';
    const parsedCadence = Number(cell(row, 14));
    const visitCadenceDays =
      !Number.isNaN(parsedCadence) && parsedCadence >= 1 && parsedCadence <= 180
        ? Math.round(parsedCadence)
        : 14;
    const rawOwner = cell(row, 16);
    const ownerId =
      isAdmin && VALID_ID_REGEX.test(rawOwner) ? rawOwner : parentRoute.ownerId;
    const gpsParsed = parseGpsCoordinatePair(cell(row, 17), cell(row, 18));
    if (Object.keys(gpsParsed.errors).length > 0) {
      warnings.push(
        `Dealers row ${idx + 2}: ignored invalid GPS coordinates (${cell(row, 17)}, ${cell(row, 18)}).`
      );
    }

    const existingDealer = existingDealersById.get(id);
    let productIds: string[];
    if (hasMappedProductIdsColumn) {
      const rawIds = cell(row, 19)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      productIds = sanitizeProductIds(
        rawIds,
        knownProductIdSet.size > 0 ? knownProductIdSet : undefined
      );
    } else {
      productIds = existingDealer?.productIds ?? [];
    }

    const dealer: Dealer = {
      id,
      code,
      name,
      contactName,
      phone: sanitizeText(cell(row, 4), FIELD_LIMITS.phone),
      email: sanitizeText(cell(row, 5), FIELD_LIMITS.email),
      city,
      address: sanitizeText(cell(row, 7), FIELD_LIMITS.address),
      latitude: gpsParsed.latitude,
      longitude: gpsParsed.longitude,
      routeId: parentRoute.id,
      routeName: sanitizeText(parentRoute.name, FIELD_LIMITS.name),
      hqId: parentRoute.hqId,
      hqName: sanitizeText(parentRoute.hqName, FIELD_LIMITS.name),
      tier,
      creditStatus,
      visitCadenceDays,
      productIds,
      notes: sanitizeText(cell(row, 15), FIELD_LIMITS.notes),
      ownerId,
    };
    dealers.push(dealer);
    knownDealersById.set(dealer.id, dealer);
    if (existingDealerIds.has(id)) dealersUpdated += 1;
    else dealersNew += 1;
  });

  // Parse OrderItems tab first (grouped by Visit ID) so visits receive their itemized product orders
  const hasOrderItemsTab = Array.isArray(tabData.OrderItems);
  const orderItemsByVisitId = new Map<string, VisitOrderItem[]>();
  let orderItemsParsed = 0;

  const rawOrderRows = (tabData.OrderItems ?? []).slice(1);
  rawOrderRows.forEach((row, idx) => {
    const visitId = cell(row, 0);
    const productId = cell(row, 10);
    const catalogProduct = knownProductsById.get(productId);
    const productCode = sanitizeText(
      cell(row, 11) || catalogProduct?.code || '',
      PRODUCT_LIMITS.codeMax
    );
    const productName = sanitizeText(
      cell(row, 12) || catalogProduct?.name || '',
      PRODUCT_LIMITS.nameMax
    );
    const packSize = sanitizeText(
      cell(row, 13) || catalogProduct?.packSize || '',
      PRODUCT_LIMITS.packSizeMax
    );
    const qtyNum = Number(cell(row, 14));
    const rateStr = cell(row, 15);
    const rateNum =
      rateStr !== ''
        ? Number(rateStr)
        : catalogProduct?.tradePrice ?? catalogProduct?.mrp ?? NaN;
    const freeQtyStr = cell(row, 17);
    const freeQtyNum = freeQtyStr !== '' ? Number(freeQtyStr) : 0;
    const gstStr = cell(row, 19);
    const gstNum = gstStr !== '' ? Number(gstStr) : 0;

    if (
      !VALID_ID_REGEX.test(visitId) ||
      !VALID_ID_REGEX.test(productId) ||
      !productCode ||
      !productName ||
      !Number.isFinite(qtyNum) ||
      qtyNum < 0 ||
      qtyNum > 100000 ||
      !Number.isFinite(freeQtyNum) ||
      freeQtyNum < 0 ||
      freeQtyNum > 100000 ||
      (qtyNum < 1 && freeQtyNum < 1) ||
      !Number.isFinite(rateNum) ||
      rateNum < 0 ||
      rateNum > 10000000 ||
      !Number.isFinite(gstNum) ||
      gstNum < 0 ||
      gstNum > 100
    ) {
      if (row.some((c) => c.trim())) {
        skippedRows += 1;
        warnings.push(
          `OrderItems row ${idx + 2}: invalid Visit ID, Product ID, Product Name, Quantity, Free Qty, GST %, or Unit Rate.`
        );
      }
      return;
    }

    const breakdown = calculateOrderLineBreakdown({
      quantity: Math.round(qtyNum),
      freeQuantity: Math.round(freeQtyNum),
      unitPrice: Math.round(rateNum * 100) / 100,
      gstPercent: Math.round(gstNum * 100) / 100,
    });

    const bucket = orderItemsByVisitId.get(visitId) ?? [];
    bucket.push({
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
    orderItemsByVisitId.set(visitId, bucket);
    orderItemsParsed += 1;
  });

  const visits: Visit[] = [];
  let visitsNew = 0;
  let visitsUpdated = 0;

  const visitRows = (tabData.Visits ?? []).slice(1);
  visitRows.forEach((row, idx) => {
    const dealerId = cell(row, 1);
    const dealer = knownDealersById.get(dealerId);
    const date = cell(row, 4);
    const scheduledTime = cell(row, 5);
    const rawPurpose = cell(row, 6) as VisitPurpose;
    const rawStatus = cell(row, 7) as VisitStatus;
    if (
      !dealer ||
      !ISO_DATE_REGEX.test(date) ||
      !TIME_HHMM_REGEX.test(scheduledTime) ||
      !VALID_PURPOSES.includes(rawPurpose) ||
      !VALID_VISIT_STATUSES.includes(rawStatus)
    ) {
      if (row.some((c) => c.trim())) {
        skippedRows += 1;
        warnings.push(
          `Visits row ${idx + 2}: invalid Dealer ID, YYYY-MM-DD date, HH:MM time, purpose, or status.`
        );
      }
      return;
    }
    const id = makeSafeId(cell(row, 0), 'vis', idx);
    const checkIn = cell(row, 8);
    const checkOut = cell(row, 9);
    const orderNum = Number(cell(row, 10));
    const parsedSheetOrderValue =
      !Number.isNaN(orderNum) && orderNum >= 0 && orderNum <= 100000000 ? orderNum : 0;
    const rawOwner = cell(row, 13);
    const ownerId =
      isAdmin && VALID_ID_REGEX.test(rawOwner) ? rawOwner : dealer.ownerId;

    const existingVisit = existingVisitsById.get(id);
    const sanitizedItems = hasOrderItemsTab
      ? sanitizeVisitOrderItems(orderItemsByVisitId.get(id) ?? [])
      : existingVisit?.orderItems ?? [];

    const hasSheetDiscountCols = row.length > 20;
    const rawDiscountType = cell(row, 20).toLowerCase();
    const sheetDiscountType =
      rawDiscountType === 'amount'
        ? 'amount'
        : rawDiscountType === 'percent'
          ? 'percent'
          : existingVisit?.discountType === 'amount'
            ? 'amount'
            : 'percent';
    const rawDiscountPct = cell(row, 21);
    const rawDiscountAmt = cell(row, 22);
    const parsedDiscountPct =
      hasSheetDiscountCols && rawDiscountPct !== ''
        ? Number(rawDiscountPct)
        : existingVisit?.discountPercent ?? 0;
    const parsedDiscountAmt =
      hasSheetDiscountCols && rawDiscountAmt !== ''
        ? Number(rawDiscountAmt)
        : existingVisit?.discountAmount ?? 0;

    const grossItemTotal =
      sanitizedItems.length > 0 ? calculateOrderItemsTotal(sanitizedItems) : parsedSheetOrderValue;
    const resolvedDiscount =
      sanitizedItems.length > 0
        ? sanitizeOrderDiscount(grossItemTotal, {
            discountType: sheetDiscountType,
            discountPercent: Number.isFinite(parsedDiscountPct) ? parsedDiscountPct : 0,
            discountAmount: Number.isFinite(parsedDiscountAmt) ? parsedDiscountAmt : 0,
          })
        : {
            discountType: 'percent' as const,
            discountPercent: 0,
            discountAmount: 0,
            netTotal: parsedSheetOrderValue,
          };

    const visit: Visit = {
      id,
      dealerId: dealer.id,
      routeId: dealer.routeId,
      hqId: dealer.hqId,
      date,
      scheduledTime,
      purpose: rawPurpose,
      status: rawStatus,
      checkInTime: TIME_HHMM_REGEX.test(checkIn) ? checkIn : '',
      checkOutTime: TIME_HHMM_REGEX.test(checkOut) ? checkOut : '',
      orderValue: resolvedDiscount.netTotal,
      orderItems: sanitizedItems,
      discountType: resolvedDiscount.discountType,
      discountPercent: resolvedDiscount.discountPercent,
      discountAmount: resolvedDiscount.discountAmount,
      outcome: sanitizeText(cell(row, 11), FIELD_LIMITS.outcome),
      notes: sanitizeText(cell(row, 12), FIELD_LIMITS.visitNotes),
      ownerId,
    };
    visits.push(visit);
    if (existingVisitIds.has(id)) visitsUpdated += 1;
    else visitsNew += 1;
  });

  const followUps: FollowUp[] = [];
  let followUpsNew = 0;
  let followUpsUpdated = 0;

  const fuRows = (tabData.FollowUps ?? []).slice(1);
  fuRows.forEach((row, idx) => {
    const dealerId = cell(row, 1);
    const dealer = knownDealersById.get(dealerId);
    const title = sanitizeText(cell(row, 3), FIELD_LIMITS.followUpTitle);
    const dueDate = cell(row, 4);
    if (!dealer || !title || !ISO_DATE_REGEX.test(dueDate)) {
      if (row.some((c) => c.trim())) {
        skippedRows += 1;
        warnings.push(
          `FollowUps row ${idx + 2}: missing valid Dealer ID, Title, or YYYY-MM-DD Due Date.`
        );
      }
      return;
    }
    const id = makeSafeId(cell(row, 0), 'fu', idx);
    const rawVisitId = cell(row, 2);
    const visitId = VALID_ID_REGEX.test(rawVisitId) ? rawVisitId : '';
    const rawPriority = cell(row, 5) as FollowUpPriority;
    const priority: FollowUpPriority = VALID_PRIORITIES.includes(rawPriority)
      ? rawPriority
      : 'Normal';
    const completed = cell(row, 6).toUpperCase() === 'TRUE';
    const rawCompletedDate = cell(row, 7);
    const completedDate = ISO_DATE_REGEX.test(rawCompletedDate) ? rawCompletedDate : '';
    const rawOwner = cell(row, 8);
    const ownerId =
      isAdmin && VALID_ID_REGEX.test(rawOwner) ? rawOwner : dealer.ownerId;
    const fu: FollowUp = {
      id,
      dealerId: dealer.id,
      visitId,
      title,
      dueDate,
      priority,
      completed,
      completedDate,
      ownerId,
    };
    followUps.push(fu);
    if (existingFollowUpIds.has(id)) followUpsUpdated += 1;
    else followUpsNew += 1;
  });

  return {
    hqs,
    routes,
    products,
    dealers,
    visits,
    followUps,
    counts: {
      hqsNew,
      hqsUpdated,
      routesNew,
      routesUpdated,
      productsNew,
      productsUpdated,
      dealersNew,
      dealersUpdated,
      visitsNew,
      visitsUpdated,
      orderItemsParsed,
      followUpsNew,
      followUpsUpdated,
      skippedRows,
    },
    warnings: warnings.slice(0, 12),
  };
}
