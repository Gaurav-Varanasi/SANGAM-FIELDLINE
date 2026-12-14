import test from 'node:test';
import assert from 'node:assert/strict';
import { Dealer, FollowUp, HQ, Product, Route, UserProfile, Visit } from '../types';
import {
  SHEET_TAB_NAMES,
  SheetTabName,
  parseSheetTabsToImportPreview,
  serializeWorkspaceToSheetTabs,
} from './sheetsSync';

const sampleUsers: UserProfile[] = [
  {
    uid: 'u-admin',
    displayName: 'Gaurav Admin',
    email: 'admin@sangam.in',
    role: 'manager',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedRouteIds: [],
  },
  {
    uid: 'u-rep-1',
    displayName: 'Ravi Kumar',
    email: 'ravi@sangam.in',
    role: 'rep',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedRouteIds: ['rt-1'],
  },
];

const sampleHqs: HQ[] = [
  {
    id: 'hq-vns',
    code: 'HQ-VNS',
    name: 'Varanasi HQ',
    city: 'Varanasi',
    state: 'UP',
    address: 'Lanka, Varanasi',
    ownerId: 'u-admin',
  },
];

const sampleRoutes: Route[] = [
  {
    id: 'rt-1',
    code: 'RT-LNK',
    name: 'Lanka Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    assignedUserId: 'u-rep-1',
    assignedUserName: 'Ravi Kumar',
    visitDay: 'Monday',
    status: 'Active',
    ownerId: 'u-rep-1',
  },
];

const sampleProducts: Product[] = [
  {
    id: 'prod-1',
    code: 'SGM-D3',
    name: 'Sangam-D3',
    category: 'Tablet',
    packSize: '10x10 Tabs',
    mrp: 250,
    status: 'Active',
    notes: 'Vitamin D3',
    ownerId: 'u-admin',
  },
  {
    id: 'prod-2',
    code: 'SGM-CS',
    name: 'Sangam Cough Syrup',
    category: 'Syrup',
    packSize: '100ml Bottle',
    mrp: 120,
    status: 'Active',
    notes: 'Herbal formula',
    ownerId: 'u-admin',
  },
];

const sampleDealers: Dealer[] = [
  {
    id: 'dlr-1',
    code: 'DLR-001',
    name: 'Kashi Medicos',
    contactName: 'Ramesh Gupta',
    phone: '9876543210',
    email: 'kashi@medicos.in',
    city: 'Varanasi',
    address: 'Lanka Chowk',
    latitude: 25.282,
    longitude: 83.001,
    routeId: 'rt-1',
    routeName: 'Lanka Beat',
    hqId: 'hq-vns',
    hqName: 'Varanasi HQ',
    tier: 'Platinum',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    productIds: ['prod-1', 'prod-2'],
    notes: 'Key stockist',
    ownerId: 'u-rep-1',
  },
];

const sampleVisits: Visit[] = [
  {
    id: 'vis-1',
    dealerId: 'dlr-1',
    routeId: 'rt-1',
    hqId: 'hq-vns',
    date: '2026-12-10',
    scheduledTime: '10:00',
    purpose: 'Order Collection',
    status: 'Completed',
    checkInTime: '10:05',
    checkOutTime: '10:35',
    orderValue: 3700,
    orderItems: [
      {
        productId: 'prod-1',
        productCode: 'SGM-D3',
        productName: 'Sangam-D3',
        packSize: '10x10 Tabs',
        quantity: 10,
        unitPrice: 250,
        lineTotal: 2500,
      },
      {
        productId: 'prod-2',
        productCode: 'SGM-CS',
        productName: 'Sangam Cough Syrup',
        packSize: '100ml Bottle',
        quantity: 10,
        unitPrice: 120,
        lineTotal: 1200,
      },
    ],
    outcome: 'Order confirmed',
    notes: 'Delivered samples',
    ownerId: 'u-rep-1',
  },
];

const sampleFollowUps: FollowUp[] = [];

test('serializeWorkspaceToSheetTabs exports Products, OrderItems, dealer product mappings, and visit item summaries', () => {
  const tabs = serializeWorkspaceToSheetTabs({
    isAdmin: true,
    users: sampleUsers,
    hqs: sampleHqs,
    routes: sampleRoutes,
    products: sampleProducts,
    dealers: sampleDealers,
    visits: sampleVisits,
    followUps: sampleFollowUps,
  });

  const byName = new Map(tabs.map((t) => [t.tabName, t.rows]));

  assert.equal(byName.has(SHEET_TAB_NAMES.products), true);
  assert.equal(byName.has(SHEET_TAB_NAMES.orderItems), true);

  // Products tab
  const productRows = byName.get(SHEET_TAB_NAMES.products)!;
  assert.equal(productRows.length, 3); // header + 2 products
  assert.equal(productRows[1][1], 'SGM-D3');
  assert.equal(productRows[1][5], '250');

  // Dealers tab includes Mapped Product IDs & Mapped Products
  const dealerRows = byName.get(SHEET_TAB_NAMES.dealers)!;
  assert.equal(dealerRows[0][19], 'Mapped Product IDs');
  assert.equal(dealerRows[0][20], 'Mapped Products');
  assert.equal(dealerRows[1][19], 'prod-1, prod-2');
  assert.equal(dealerRows[1][20], 'Sangam-D3, Sangam Cough Syrup');

  // Visits tab includes item summary columns
  const visitRows = byName.get(SHEET_TAB_NAMES.visits)!;
  assert.equal(visitRows[0][14], 'Dealer Name');
  assert.equal(visitRows[0][15], 'Salesperson');
  assert.equal(visitRows[0][16], 'Item Lines');
  assert.equal(visitRows[0][17], 'Total Units');
  assert.equal(visitRows[0][18], 'Items Ordered');
  assert.equal(visitRows[1][14], 'Kashi Medicos');
  assert.equal(visitRows[1][15], 'Ravi Kumar');
  assert.equal(visitRows[1][16], '2');
  assert.equal(visitRows[1][17], '20');
  assert.equal(visitRows[1][18], 'Sangam-D3 ×10, Sangam Cough Syrup ×10');

  // OrderItems tab includes one row per ordered product line with party & salesperson context
  const orderRows = byName.get(SHEET_TAB_NAMES.orderItems)!;
  assert.equal(orderRows.length, 3); // header + 2 order lines
  assert.equal(orderRows[1][0], 'vis-1');
  assert.equal(orderRows[1][4], 'Kashi Medicos');
  assert.equal(orderRows[1][9], 'Ravi Kumar');
  assert.equal(orderRows[1][11], 'SGM-D3');
  assert.equal(orderRows[1][14], '10');
  assert.equal(orderRows[1][15], '250');
  assert.equal(orderRows[1][16], '2500');
  assert.equal(orderRows[2][11], 'SGM-CS');
  assert.equal(orderRows[2][16], '1200');
});

test('parseSheetTabsToImportPreview round-trips Products, dealer productIds, and OrderItems into Visits', () => {
  const tabs = serializeWorkspaceToSheetTabs({
    isAdmin: true,
    users: sampleUsers,
    hqs: sampleHqs,
    routes: sampleRoutes,
    products: sampleProducts,
    dealers: sampleDealers,
    visits: sampleVisits,
    followUps: sampleFollowUps,
  });

  const tabData: Partial<Record<SheetTabName, string[][]>> = {};
  for (const t of tabs) {
    tabData[t.tabName] = t.rows;
  }

  // Edit quantity on first order line in the sheet from 10 to 12 (12 * 250 = 3000; total = 4200)
  tabData.OrderItems![1][14] = '12';
  // Add one malformed row to ensure validation skips it cleanly
  tabData.OrderItems!.push(['vis-1', '2026-12-10', 'Completed', 'dlr-1', 'Kashi', 'DLR-001', 'Lanka', 'VNS', 'u-rep-1', 'Ravi', 'prod-1', 'SGM-D3', 'Sangam-D3', '10x10', '0', '250', '0']);

  const preview = parseSheetTabsToImportPreview({
    tabData,
    existingHqs: [],
    existingRoutes: [],
    existingProducts: [],
    existingDealers: [],
    existingVisits: [],
    existingFollowUps: [],
    currentUserId: 'u-admin',
    currentUserName: 'Gaurav Admin',
    isAdmin: true,
  });

  assert.equal(preview.products.length, 2);
  assert.equal(preview.counts.productsNew, 2);
  assert.equal(preview.counts.orderItemsParsed, 2);
  assert.equal(preview.counts.skippedRows, 1);
  assert.deepEqual(preview.dealers[0].productIds, ['prod-1', 'prod-2']);
  assert.equal(preview.visits.length, 1);
  assert.equal(preview.visits[0].orderItems?.length, 2);
  assert.equal(preview.visits[0].orderItems?.[0].quantity, 12);
  assert.equal(preview.visits[0].orderItems?.[0].lineTotal, 3000);
  // Auto-recalculated from itemized OrderItems rows
  assert.equal(preview.visits[0].orderValue, 4200);
});

test('parseSheetTabsToImportPreview preserves existing orderItems when importing from an older sheet without OrderItems tab', () => {
  const tabs = serializeWorkspaceToSheetTabs({
    isAdmin: true,
    users: sampleUsers,
    hqs: sampleHqs,
    routes: sampleRoutes,
    products: sampleProducts,
    dealers: sampleDealers,
    visits: sampleVisits,
    followUps: sampleFollowUps,
  });

  const tabData: Partial<Record<SheetTabName, string[][]>> = {};
  for (const t of tabs) {
    if (t.tabName !== SHEET_TAB_NAMES.orderItems) {
      tabData[t.tabName] = t.rows;
    }
  }

  const preview = parseSheetTabsToImportPreview({
    tabData,
    existingHqs: sampleHqs,
    existingRoutes: sampleRoutes,
    existingProducts: sampleProducts,
    existingDealers: sampleDealers,
    existingVisits: sampleVisits,
    existingFollowUps: sampleFollowUps,
    currentUserId: 'u-admin',
    currentUserName: 'Gaurav Admin',
    isAdmin: true,
  });

  assert.equal(preview.visits.length, 1);
  assert.equal(preview.visits[0].orderItems?.length, 2);
  assert.equal(preview.visits[0].orderValue, 3700);
});

test('sheets sync exports and round-trips Ayurvedic categories and Trade Price / GST / Trade Price with Tax', () => {
  const ayurvedicProducts: Product[] = [
    {
      id: 'prod-ay-1',
      code: 'AYU-01',
      name: 'Ashwagandharisht',
      category: 'Aasav - Aarisht',
      packSize: '450ml Bottle',
      mrp: 185,
      tradePrice: 120,
      gstPercent: 12,
      tradePriceWithTax: 134.4,
      status: 'Active',
      notes: 'Classical formulation',
      ownerId: 'u-admin',
    },
    {
      id: 'prod-ay-2',
      code: 'AYU-02',
      name: 'Triphala Churan',
      category: 'Churan',
      packSize: '100g Jar',
      mrp: 95,
      tradePrice: 60,
      gstPercent: 5,
      tradePriceWithTax: 63,
      status: 'Active',
      notes: '',
      ownerId: 'u-admin',
    },
  ];

  const tabs = serializeWorkspaceToSheetTabs({
    isAdmin: true,
    users: sampleUsers,
    hqs: sampleHqs,
    routes: sampleRoutes,
    products: ayurvedicProducts,
    dealers: sampleDealers,
    visits: [],
    followUps: [],
  });

  const productsTab = tabs.find((t) => t.tabName === SHEET_TAB_NAMES.products)!;
  assert.equal(productsTab.rows[0][9], 'Trade Price (INR ₹)');
  assert.equal(productsTab.rows[0][10], 'GST (%)');
  assert.equal(productsTab.rows[0][11], 'Trade Price with Tax (INR ₹)');
  assert.equal(productsTab.rows[1][3], 'Aasav - Aarisht');
  assert.equal(productsTab.rows[1][9], '120');
  assert.equal(productsTab.rows[1][10], '12');
  assert.equal(productsTab.rows[1][11], '134.4');

  const tabData: Partial<Record<SheetTabName, string[][]>> = {};
  for (const t of tabs) {
    tabData[t.tabName] = t.rows.map((r) => [...r]);
  }
  // Edit Trade Price in sheet to 150 and GST to 18% without updating col 11 -> import must auto-recalculate to 177
  tabData.Products![1][9] = '150';
  tabData.Products![1][10] = '18';
  tabData.Products![1][11] = '999'; // stale sheet value ignored in favor of exact calculation

  const preview = parseSheetTabsToImportPreview({
    tabData,
    existingHqs: sampleHqs,
    existingRoutes: sampleRoutes,
    existingProducts: [],
    existingDealers: sampleDealers,
    existingVisits: [],
    existingFollowUps: [],
    currentUserId: 'u-admin',
    currentUserName: 'Gaurav Admin',
    isAdmin: true,
  });

  assert.equal(preview.products.length, 2);
  assert.equal(preview.products[0].category, 'Aasav - Aarisht');
  assert.equal(preview.products[0].tradePrice, 150);
  assert.equal(preview.products[0].gstPercent, 18);
  assert.equal(preview.products[0].tradePriceWithTax, 177);
  assert.equal(preview.products[1].category, 'Churan');
  assert.equal(preview.products[1].tradePriceWithTax, 63);

  // Legacy 9-column sheet (without Trade Price/GST columns) imports cleanly without clobbering existing pricing
  const legacyTabData: Partial<Record<SheetTabName, string[][]>> = {
    Products: [
      ['ID', 'Code', 'Name', 'Category', 'Pack Size', 'MRP (INR ₹)', 'Status', 'Notes', 'Owner UID'],
      ['prod-ay-1', 'AYU-01', 'Ashwagandharisht', 'Aasav - Aarisht', '450ml Bottle', '190', 'Active', '', 'u-admin'],
    ],
  };
  const legacyPreview = parseSheetTabsToImportPreview({
    tabData: legacyTabData,
    existingHqs: sampleHqs,
    existingRoutes: sampleRoutes,
    existingProducts: ayurvedicProducts,
    existingDealers: sampleDealers,
    existingVisits: [],
    existingFollowUps: [],
    currentUserId: 'u-admin',
    currentUserName: 'Gaurav Admin',
    isAdmin: true,
  });
  assert.equal(legacyPreview.products.length, 1);
  assert.equal(legacyPreview.products[0].tradePrice, 120);
  assert.equal(legacyPreview.products[0].gstPercent, 12);
  assert.equal(legacyPreview.products[0].tradePriceWithTax, 134.4);
});

test('sheets sync exports and round-trips Free Qty, Trade Value, GST %, and separate GST Amount on OrderItems', () => {
  const gstVisit: Visit = {
    ...sampleVisits[0],
    id: 'vis-gst-1',
    orderValue: 1344,
    orderItems: [
      {
        productId: 'prod-1',
        productCode: 'SGM-D3',
        productName: 'Sangam-D3',
        packSize: '10x10 Tabs',
        quantity: 10,
        freeQuantity: 2,
        unitPrice: 120,
        gstPercent: 12,
        taxableAmount: 1200,
        gstAmount: 144,
        lineTotal: 1344,
      },
    ],
  };

  const tabs = serializeWorkspaceToSheetTabs({
    isAdmin: true,
    users: sampleUsers,
    hqs: sampleHqs,
    routes: sampleRoutes,
    products: sampleProducts,
    dealers: sampleDealers,
    visits: [gstVisit],
    followUps: [],
  });

  const orderTab = tabs.find((t) => t.tabName === SHEET_TAB_NAMES.orderItems)!;
  assert.equal(orderTab.rows[0][17], 'Free Qty');
  assert.equal(orderTab.rows[0][18], 'Trade Value (INR ₹)');
  assert.equal(orderTab.rows[0][19], 'GST (%)');
  assert.equal(orderTab.rows[0][20], 'GST Amount (INR ₹)');
  assert.equal(orderTab.rows[1][14], '10');
  assert.equal(orderTab.rows[1][15], '120');
  assert.equal(orderTab.rows[1][16], '1344');
  assert.equal(orderTab.rows[1][17], '2');
  assert.equal(orderTab.rows[1][18], '1200');
  assert.equal(orderTab.rows[1][19], '12');
  assert.equal(orderTab.rows[1][20], '144');

  const visitsTab = tabs.find((t) => t.tabName === SHEET_TAB_NAMES.visits)!;
  assert.equal(visitsTab.rows[1][18], 'Sangam-D3 ×10 (+2 free)');

  const tabData: Partial<Record<SheetTabName, string[][]>> = {};
  for (const t of tabs) {
    tabData[t.tabName] = t.rows.map((r) => [...r]);
  }
  // Update Free Qty to 3 and GST to 18% -> taxable stays 1200, GST becomes 216, total becomes 1416
  tabData.OrderItems![1][17] = '3';
  tabData.OrderItems![1][19] = '18';

  const preview = parseSheetTabsToImportPreview({
    tabData,
    existingHqs: sampleHqs,
    existingRoutes: sampleRoutes,
    existingProducts: sampleProducts,
    existingDealers: sampleDealers,
    existingVisits: [],
    existingFollowUps: [],
    currentUserId: 'u-admin',
    currentUserName: 'Gaurav Admin',
    isAdmin: true,
  });

  assert.equal(preview.visits.length, 1);
  const importedItem = preview.visits[0].orderItems?.[0];
  assert.ok(importedItem);
  assert.equal(importedItem.quantity, 10);
  assert.equal(importedItem.freeQuantity, 3);
  assert.equal(importedItem.unitPrice, 120);
  assert.equal(importedItem.taxableAmount, 1200);
  assert.equal(importedItem.gstPercent, 18);
  assert.equal(importedItem.gstAmount, 216);
  assert.equal(importedItem.lineTotal, 1416);
  assert.equal(preview.visits[0].orderValue, 1416);
});

test('sheets sync exports and round-trips order-level Discount after Total on Visits tab', () => {
  const discountedVisit: Visit = {
    ...sampleVisits[0],
    id: 'vis-disc-1',
    orderValue: 1008,
    discountType: 'percent',
    discountPercent: 10,
    discountAmount: 112,
    orderItems: [
      {
        productId: 'prod-1',
        productCode: 'SGM-D3',
        productName: 'Sangam-D3',
        packSize: '10x10 Tabs',
        quantity: 10,
        freeQuantity: 1,
        unitPrice: 100,
        gstPercent: 12,
        taxableAmount: 1000,
        gstAmount: 120,
        lineTotal: 1120,
      },
    ],
  };

  const tabs = serializeWorkspaceToSheetTabs({
    isAdmin: true,
    users: sampleUsers,
    hqs: sampleHqs,
    routes: sampleRoutes,
    products: sampleProducts,
    dealers: sampleDealers,
    visits: [discountedVisit],
    followUps: [],
  });

  const visitsTab = tabs.find((t) => t.tabName === SHEET_TAB_NAMES.visits)!;
  assert.equal(visitsTab.rows[0][19], 'Gross Order Value (INR ₹)');
  assert.equal(visitsTab.rows[0][20], 'Discount Type');
  assert.equal(visitsTab.rows[0][21], 'Discount (%)');
  assert.equal(visitsTab.rows[0][22], 'Discount Amount (INR ₹)');
  assert.equal(visitsTab.rows[1][10], '1008');
  assert.equal(visitsTab.rows[1][19], '1120');
  assert.equal(visitsTab.rows[1][20], 'percent');
  assert.equal(visitsTab.rows[1][21], '10');
  assert.equal(visitsTab.rows[1][22], '112');

  const tabData: Partial<Record<SheetTabName, string[][]>> = {};
  for (const t of tabs) {
    tabData[t.tabName] = t.rows.map((r) => [...r]);
  }
  // Change discount to 5% in sheet -> 5% of 1120 = 56 -> net orderValue becomes 1064
  tabData.Visits![1][21] = '5';

  const preview = parseSheetTabsToImportPreview({
    tabData,
    existingHqs: sampleHqs,
    existingRoutes: sampleRoutes,
    existingProducts: sampleProducts,
    existingDealers: sampleDealers,
    existingVisits: [],
    existingFollowUps: [],
    currentUserId: 'u-admin',
    currentUserName: 'Gaurav Admin',
    isAdmin: true,
  });

  assert.equal(preview.visits.length, 1);
  assert.equal(preview.visits[0].discountType, 'percent');
  assert.equal(preview.visits[0].discountPercent, 5);
  assert.equal(preview.visits[0].discountAmount, 56);
  assert.equal(preview.visits[0].orderValue, 1064);
});



