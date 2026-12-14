import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  DEFAULT_EOD_AUTO_SYNC_CONFIG,
  buildWorkspaceExcelWorkbook,
  evaluateEodSyncState,
  sanitizeEodAutoSyncConfig,
} from './excelAutoSync';
import { WorkspaceSnapshot } from './sheetsSync';

test('sanitizeEodAutoSyncConfig validates time, target, and date bounds with safe defaults', () => {
  const fallback = sanitizeEodAutoSyncConfig(null);
  assert.deepEqual(fallback, DEFAULT_EOD_AUTO_SYNC_CONFIG);

  const cleaned = sanitizeEodAutoSyncConfig({
    eodAutoSyncEnabled: true,
    eodAutoSyncTime: '21:30',
    eodAutoSyncTarget: 'excel',
    eodLastSyncedDate: '2026-12-12',
    eodLastSyncedAt: '2026-12-12 · 9:30 PM',
    eodLastSyncSummary: 'Synced 48 records',
  });
  assert.equal(cleaned.enabled, true);
  assert.equal(cleaned.time, '21:30');
  assert.equal(cleaned.target, 'excel');
  assert.equal(cleaned.lastSyncedDate, '2026-12-12');

  const invalid = sanitizeEodAutoSyncConfig({
    enabled: true,
    time: '99:99',
    target: 'invalid' as 'excel',
    lastSyncedDate: 'not-a-date',
  });
  assert.equal(invalid.time, '20:00');
  assert.equal(invalid.target, 'both');
  assert.equal(invalid.lastSyncedDate, '');
});

test('evaluateEodSyncState triggers strictly at or after EOD time once per calendar day', () => {
  const config = {
    ...DEFAULT_EOD_AUTO_SYNC_CONFIG,
    enabled: true,
    time: '20:00',
    target: 'both' as const,
    lastSyncedDate: '2026-12-11',
  };

  // Before 20:00 (7:45 PM) -> not due yet
  const before = evaluateEodSyncState(
    config,
    new Date(2026, 11, 12, 19, 45, 0),
    true,
    true
  );
  assert.equal(before.isDueNow, false);
  assert.equal(before.alreadySyncedToday, false);
  assert.match(before.nextRunLabel, /Today at 8:00 PM/);

  // At 20:00 (8:00 PM) with linked sheet & token -> due now
  const atEod = evaluateEodSyncState(
    config,
    new Date(2026, 11, 12, 20, 0, 0),
    true,
    true
  );
  assert.equal(atEod.isDueNow, true);
  assert.equal(atEod.canRunSheetsNow, true);
  assert.equal(atEod.needsSheetsAuthForToday, false);

  // At 20:15 without Sheets OAuth token -> flags reconnect needed
  const noToken = evaluateEodSyncState(
    config,
    new Date(2026, 11, 12, 20, 15, 0),
    true,
    false
  );
  assert.equal(noToken.isDueNow, true);
  assert.equal(noToken.needsSheetsAuthForToday, true);
  assert.match(noToken.nextRunLabel, /Reconnect Sheets/);

  // After syncing today -> will not fire again today
  const afterSynced = evaluateEodSyncState(
    { ...config, lastSyncedDate: '2026-12-12' },
    new Date(2026, 11, 12, 21, 0, 0),
    true,
    true
  );
  assert.equal(afterSynced.isDueNow, false);
  assert.equal(afterSynced.alreadySyncedToday, true);
  assert.match(afterSynced.nextRunLabel, /Tomorrow at 8:00 PM/);

  // Disabled -> paused
  const disabled = evaluateEodSyncState(
    { ...config, enabled: false },
    new Date(2026, 11, 12, 22, 0, 0),
    true,
    true
  );
  assert.equal(disabled.isDueNow, false);
  assert.equal(disabled.nextRunLabel, 'Paused');
});

test('buildWorkspaceExcelWorkbook creates Summary + all 8 tabs with numeric pricing & preserved phone text', () => {
  const snapshot: WorkspaceSnapshot = {
    isAdmin: true,
    users: [
      {
        uid: 'u1',
        displayName: 'Amit Sharma',
        email: 'amit@sangam.in',
        hqId: 'hq1',
        hqName: 'Varanasi HQ',
        assignedRouteIds: ['r1'],
        role: 'MR',
      },
    ],
    hqs: [
      {
        id: 'hq1',
        code: 'HQ-VNS',
        name: 'Varanasi HQ',
        city: 'Varanasi',
        state: 'UP',
        address: 'Lanka',
        ownerId: 'admin_1',
      },
    ],
    routes: [
      {
        id: 'r1',
        code: 'RT-01',
        name: 'Lanka Market',
        hqId: 'hq1',
        hqName: 'Varanasi HQ',
        assignedUserId: 'u1',
        assignedUserName: 'Amit Sharma',
        visitDay: 'Monday',
        status: 'Active',
        ownerId: 'u1',
      },
    ],
    products: [
      {
        id: 'p1',
        code: 'AAS-01',
        name: 'Ashokarishta',
        category: 'Aasav - Aarisht',
        packSize: '450 ml',
        mrp: 220,
        tradePrice: 140,
        gstPercent: 12,
        tradePriceWithTax: 156.8,
        status: 'Active',
        notes: 'Classical tonic',
        ownerId: 'admin_1',
      },
    ],
    dealers: [
      {
        id: 'd1',
        code: 'DLR-001',
        name: 'Kashi Medical',
        contactName: 'Ramesh Gupta',
        phone: '09876543210',
        email: 'kashi@example.com',
        city: 'Varanasi',
        address: 'Assi Ghat',
        routeId: 'r1',
        routeName: 'Lanka Market',
        hqId: 'hq1',
        hqName: 'Varanasi HQ',
        tier: 'Gold',
        creditStatus: 'Good',
        visitCadenceDays: 14,
        productIds: ['p1'],
        notes: '',
        ownerId: 'u1',
      },
    ],
    visits: [
      {
        id: 'v1',
        dealerId: 'd1',
        routeId: 'r1',
        hqId: 'hq1',
        date: '2026-12-12',
        scheduledTime: '11:00',
        purpose: 'Order Collection',
        status: 'Completed',
        checkInTime: '11:05',
        checkOutTime: '11:30',
        orderValue: 1568,
        orderItems: [
          {
            productId: 'p1',
            productCode: 'AAS-01',
            productName: 'Ashokarishta',
            packSize: '450 ml',
            quantity: 10,
            unitPrice: 156.8,
            lineTotal: 1568,
          },
        ],
        notes: 'Restock order',
        outcome: 'Order placed',
        ownerId: 'u1',
      },
    ],
    followUps: [
      {
        id: 'f1',
        dealerId: 'd1',
        visitId: 'v1',
        title: 'Confirm dispatch',
        dueDate: '2026-12-15',
        priority: 'Normal',
        completed: false,
        completedDate: '',
        ownerId: 'u1',
      },
    ],
  };

  const built = buildWorkspaceExcelWorkbook({
    snapshot,
    companyName: 'SANGAM PHARMACEUTICALS',
    companyAddress: 'Lanka, Varanasi',
    generatedDateIso: '2026-12-12',
    generatedTimestamp: '2026-12-12 · 8:00 PM',
    mode: 'eod',
  });

  assert.equal(built.filename, 'sangam-fieldline-eod-2026-12-12.xlsx');
  assert.deepEqual(built.workbook.SheetNames, [
    'Summary',
    'Users',
    'HQs',
    'Routes',
    'Products',
    'Dealers',
    'Visits',
    'OrderItems',
    'FollowUps',
  ]);
  assert.equal(built.totalRows, 8);

  // Verify Products numeric pricing cells are true numbers in Excel
  const productsSheet = built.workbook.Sheets['Products'];
  const productRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(productsSheet);
  assert.equal(productRows.length, 1);
  assert.equal(productRows[0]['Category'], 'Aasav - Aarisht');
  assert.equal(productRows[0]['Trade Price (INR ₹)'], 140);
  assert.equal(productRows[0]['GST (%)'], 12);
  assert.equal(productRows[0]['Trade Price with Tax (INR ₹)'], 156.8);

  // Verify Dealer phone preserves leading zero as string
  const dealersSheet = built.workbook.Sheets['Dealers'];
  const dealerRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(dealersSheet);
  assert.equal(dealerRows[0]['Phone'], '09876543210');

  // Verify OrderItems sheet populated with true numeric cells
  const orderItemsSheet = built.workbook.Sheets['OrderItems'];
  const orderItemRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(orderItemsSheet);
  assert.equal(orderItemRows.length, 1);
  assert.equal(orderItemRows[0]['Quantity'], 10);
  assert.equal(orderItemRows[0]['Unit Rate (INR ₹)'], 156.8);
  assert.equal(orderItemRows[0]['Line Total (INR ₹)'], 1568);
});
