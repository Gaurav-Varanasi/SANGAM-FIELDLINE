import test from 'node:test';
import assert from 'node:assert/strict';
import { Dealer, FollowUp, HQ, Product, UserProfile, Visit } from '../types';
import {
  ARCHIVE_SHEET_TABS,
  DEFAULT_MONTHLY_ARCHIVE_CONFIG,
  analyzeMonthlyArchiveCandidates,
  buildMonthlyArchiveSheetTabs,
  evaluateMonthlyArchiveStatus,
  formatMonthLabel,
  mergeArchiveSheetRows,
  sanitizeMonthlyArchiveConfig,
} from './monthlyArchive';

const sampleUsers: UserProfile[] = [
  {
    uid: 'mr-1',
    displayName: 'Amit Verma',
    email: 'amit@sangam.in',
    hqId: 'hq-1',
    hqName: 'Varanasi HQ',
    assignedRouteIds: ['rt-1'],
    role: 'MR',
  },
];

const sampleHqs: HQ[] = [
  {
    id: 'hq-1',
    code: 'HQ-VNS',
    name: 'Varanasi HQ',
    city: 'Varanasi',
    state: 'UP',
    address: 'Lanka',
    ownerId: 'mr-1',
  },
];

const sampleDealers: Dealer[] = [
  {
    id: 'dlr-1',
    code: 'DLR-01',
    name: 'Kashi Ayurved Store',
    contactName: 'Ramesh',
    phone: '9876543210',
    email: 'kashi@example.com',
    city: 'Varanasi',
    address: 'Lanka Road',
    routeId: 'rt-1',
    routeName: 'Lanka Beat',
    hqId: 'hq-1',
    hqName: 'Varanasi HQ',
    tier: 'Gold',
    creditStatus: 'Good',
    visitCadenceDays: 7,
    notes: '',
    ownerId: 'mr-1',
  },
];

const sampleProducts: Product[] = [
  {
    id: 'prd-1',
    code: 'PRD-01',
    name: 'Ashwagandha Churan',
    category: 'Churan',
    packSize: '100g',
    mrp: 220,
    tradePrice: 150,
    gstPercent: 12,
    tradePriceWithTax: 168,
    status: 'Active',
    notes: '',
    ownerId: 'admin-1',
  },
];

test('sanitizeMonthlyArchiveConfig handles valid, malformed, and Firestore-prefixed payloads', () => {
  const fromFirestore = sanitizeMonthlyArchiveConfig({
    monthlyArchiveEnabled: true,
    monthlyArchiveLastMonth: '2026-11',
    monthlyArchiveLastAt: '2026-12-01 · 10:00 AM',
    monthlyArchiveLastSummary: 'Archived 42 visits to Google Sheets',
  });
  assert.equal(fromFirestore.enabled, true);
  assert.equal(fromFirestore.lastArchivedMonth, '2026-11');
  assert.equal(fromFirestore.lastArchivedAt, '2026-12-01 · 10:00 AM');

  const malformed = sanitizeMonthlyArchiveConfig({
    monthlyArchiveEnabled: 'yes',
    monthlyArchiveLastMonth: '2026-13',
  });
  assert.deepEqual(malformed, DEFAULT_MONTHLY_ARCHIVE_CONFIG);
  assert.equal(formatMonthLabel('2026-11'), 'Nov 2026');
  assert.equal(formatMonthLabel('2026-01'), 'Jan 2026');
});

test('analyzeMonthlyArchiveCandidates isolates prior months while keeping active month and open follow-ups in Firestore', () => {
  const visits: Visit[] = [
    {
      id: 'vis-oct',
      dealerId: 'dlr-1',
      routeId: 'rt-1',
      hqId: 'hq-1',
      date: '2026-10-18',
      scheduledTime: '10:00',
      purpose: 'Order Collection',
      status: 'Completed',
      checkInTime: '10:05',
      checkOutTime: '10:30',
      orderValue: 1680,
      orderItems: [
        {
          productId: 'prd-1',
          productCode: 'PRD-01',
          productName: 'Ashwagandha Churan',
          packSize: '100g',
          quantity: 10,
          freeQuantity: 1,
          unitPrice: 150,
          gstPercent: 12,
          taxableAmount: 1500,
          gstAmount: 180,
          lineTotal: 1680,
        },
      ],
      notes: 'Oct order',
      outcome: 'Ordered',
      ownerId: 'mr-1',
    },
    {
      id: 'vis-nov',
      dealerId: 'dlr-1',
      routeId: 'rt-1',
      hqId: 'hq-1',
      date: '2026-11-28',
      scheduledTime: '14:00',
      purpose: 'Telephonic Order',
      status: 'Completed',
      checkInTime: '14:00',
      checkOutTime: '14:05',
      orderValue: 840,
      orderItems: [
        {
          productId: 'prd-1',
          productCode: 'PRD-01',
          productName: 'Ashwagandha Churan',
          packSize: '100g',
          quantity: 5,
          unitPrice: 150,
          gstPercent: 12,
          taxableAmount: 750,
          gstAmount: 90,
          lineTotal: 840,
        },
      ],
      notes: 'Nov phone order',
      outcome: 'Confirmed',
      ownerId: 'mr-1',
    },
    {
      id: 'vis-dec-active',
      dealerId: 'dlr-1',
      routeId: 'rt-1',
      hqId: 'hq-1',
      date: '2026-12-01',
      scheduledTime: '11:00',
      purpose: 'Order Collection',
      status: 'Completed',
      checkInTime: '11:05',
      checkOutTime: '11:25',
      orderValue: 500,
      notes: 'Current working month visit',
      outcome: 'Done',
      ownerId: 'mr-1',
    },
  ];

  const followUps: FollowUp[] = [
    {
      id: 'fu-nov-done',
      dealerId: 'dlr-1',
      visitId: 'vis-nov',
      title: 'Collect payment',
      dueDate: '2026-11-29',
      priority: 'High',
      completed: true,
      completedDate: '2026-11-30',
      ownerId: 'mr-1',
    },
    {
      id: 'fu-nov-open',
      dealerId: 'dlr-1',
      visitId: 'vis-nov',
      title: 'Pending dispatch confirmation',
      dueDate: '2026-11-29',
      priority: 'High',
      completed: false,
      completedDate: '',
      ownerId: 'mr-1',
    },
    {
      id: 'fu-dec-done',
      dealerId: 'dlr-1',
      visitId: 'vis-dec-active',
      title: 'Dec call',
      dueDate: '2026-12-05',
      priority: 'Normal',
      completed: true,
      completedDate: '2026-12-05',
      ownerId: 'mr-1',
    },
  ];

  const analysis = analyzeMonthlyArchiveCandidates({
    visits,
    followUps,
    activeDateIso: '2026-12-13',
  });

  assert.equal(analysis.activeMonthKey, '2026-12');
  assert.equal(analysis.activeMonthLabel, 'Dec 2026');
  assert.equal(analysis.activeMonthVisitCount, 1);
  assert.deepEqual(
    analysis.archivableVisits.map((v) => v.id),
    ['vis-oct', 'vis-nov']
  );
  // Open prior follow-up MUST remain in Firestore!
  assert.deepEqual(
    analysis.archivableFollowUps.map((f) => f.id),
    ['fu-nov-done']
  );
  assert.equal(analysis.activeFollowUpCount, 2);
  assert.equal(analysis.openPriorFollowUpCount, 1);
  assert.equal(analysis.archivableOrderItemCount, 2);
  assert.equal(analysis.archivableOrderValue, 2520);
  assert.equal(analysis.totalArchivableDocs, 3);
  assert.equal(analysis.latestPriorMonthKey, '2026-11');
  assert.equal(analysis.monthsBreakdown.length, 2);
  assert.equal(analysis.monthsBreakdown[0].monthKey, '2026-11');
  assert.equal(analysis.monthsBreakdown[0].completedFollowUpCount, 1);
  assert.equal(analysis.monthsBreakdown[1].monthKey, '2026-10');
  assert.ok(analysis.estimatedBytesReclaimed > 0);
});

test('buildMonthlyArchiveSheetTabs and mergeArchiveSheetRows append cleanly without losing prior archived months or duplicating IDs', () => {
  const novVisits: Visit[] = [
    {
      id: 'vis-nov-1',
      dealerId: 'dlr-1',
      routeId: 'rt-1',
      hqId: 'hq-1',
      date: '2026-11-15',
      scheduledTime: '09:30',
      purpose: 'Order Collection',
      status: 'Completed',
      checkInTime: '09:35',
      checkOutTime: '10:00',
      orderValue: 1680,
      orderItems: [
        {
          productId: 'prd-1',
          productCode: 'PRD-01',
          productName: 'Ashwagandha Churan',
          packSize: '100g',
          quantity: 10,
          freeQuantity: 1,
          unitPrice: 150,
          gstPercent: 12,
          taxableAmount: 1500,
          gstAmount: 180,
          lineTotal: 1680,
        },
      ],
      notes: 'Steady demand',
      outcome: 'Ordered',
      ownerId: 'mr-1',
    },
  ];
  const novFollowUps: FollowUp[] = [
    {
      id: 'fu-nov-1',
      dealerId: 'dlr-1',
      visitId: 'vis-nov-1',
      title: 'Send invoice',
      dueDate: '2026-11-16',
      priority: 'Normal',
      completed: true,
      completedDate: '2026-11-16',
      ownerId: 'mr-1',
    },
  ];

  const tabs = buildMonthlyArchiveSheetTabs({
    visits: novVisits,
    followUps: novFollowUps,
    users: sampleUsers,
    hqs: sampleHqs,
    dealers: sampleDealers,
    products: sampleProducts,
  });

  assert.deepEqual(
    tabs.map((t) => t.tabName),
    [
      ARCHIVE_SHEET_TABS.visits,
      ARCHIVE_SHEET_TABS.orderItems,
      ARCHIVE_SHEET_TABS.followUps,
    ]
  );

  const visitsTab = tabs[0];
  assert.equal(visitsTab.dataRows[0][0], '2026-11');
  assert.equal(visitsTab.dataRows[0][1], 'vis-nov-1');

  // Simulate an existing Archive_Visits sheet that already holds an October visit + an older version of vis-nov-1
  const existingSheetValues: string[][] = [
    visitsTab.headers,
    [
      '2026-10',
      'vis-oct-old',
      'dlr-1',
      'rt-1',
      'hq-1',
      '2026-10-05',
      '10:00',
      'Order Collection',
      'Completed',
      '10:05',
      '10:20',
      '500',
      'Done',
      'Old Oct row',
      'mr-1',
      'Kashi Ayurved Store',
      'Amit Verma',
      '0',
      '0',
      'Lump-sum order',
      '500',
      'percent',
      '0',
      '0',
    ],
  ];

  const firstMerge = mergeArchiveSheetRows({
    existingSheetValues,
    headers: visitsTab.headers,
    incomingRows: visitsTab.dataRows,
    keyColumns: visitsTab.keyColumns,
  });

  assert.equal(firstMerge.existingCount, 1);
  assert.equal(firstMerge.appendedCount, 1);
  assert.equal(firstMerge.updatedCount, 0);
  assert.equal(firstMerge.mergedMatrix.length, 3); // header + oct + nov
  assert.equal(firstMerge.mergedMatrix[1][1], 'vis-oct-old');
  assert.equal(firstMerge.mergedMatrix[2][1], 'vis-nov-1');

  // Re-running with the same November row must update in-place instead of duplicating
  const secondMerge = mergeArchiveSheetRows({
    existingSheetValues: firstMerge.mergedMatrix,
    headers: visitsTab.headers,
    incomingRows: visitsTab.dataRows,
    keyColumns: visitsTab.keyColumns,
  });

  assert.equal(secondMerge.mergedMatrix.length, 3);
  assert.equal(secondMerge.appendedCount, 0);
  assert.equal(secondMerge.updatedCount, 1);
});

test('evaluateMonthlyArchiveStatus reflects policy enabled, sheet link, and auth states accurately', () => {
  const analysisWithPrior = analyzeMonthlyArchiveCandidates({
    visits: [
      {
        id: 'v-1',
        dealerId: 'dlr-1',
        routeId: 'rt-1',
        hqId: 'hq-1',
        date: '2026-11-20',
        scheduledTime: '11:00',
        purpose: 'Order Collection',
        status: 'Completed',
        checkInTime: '11:00',
        checkOutTime: '11:20',
        orderValue: 1000,
        notes: '',
        outcome: '',
        ownerId: 'mr-1',
      },
    ],
    followUps: [],
    activeDateIso: '2026-12-13',
  });

  const dueReady = evaluateMonthlyArchiveStatus({
    config: { ...DEFAULT_MONTHLY_ARCHIVE_CONFIG, enabled: true },
    analysis: analysisWithPrior,
    hasLinkedSheet: true,
    hasSheetsToken: true,
  });
  assert.equal(dueReady.isDueForMonthEnd, true);
  assert.equal(dueReady.canArchiveToSheetsNow, true);
  assert.equal(dueReady.statusTone, 'due');

  const dueNoAuth = evaluateMonthlyArchiveStatus({
    config: { ...DEFAULT_MONTHLY_ARCHIVE_CONFIG, enabled: true },
    analysis: analysisWithPrior,
    hasLinkedSheet: true,
    hasSheetsToken: false,
  });
  assert.equal(dueNoAuth.isDueForMonthEnd, true);
  assert.equal(dueNoAuth.needsSheetsAuth, true);
  assert.equal(dueNoAuth.canArchiveToSheetsNow, false);

  const cleanActiveOnly = evaluateMonthlyArchiveStatus({
    config: { ...DEFAULT_MONTHLY_ARCHIVE_CONFIG, enabled: true },
    analysis: analyzeMonthlyArchiveCandidates({
      visits: [],
      followUps: [],
      activeDateIso: '2026-12-13',
    }),
    hasLinkedSheet: true,
    hasSheetsToken: true,
  });
  assert.equal(cleanActiveOnly.isDueForMonthEnd, false);
  assert.equal(cleanActiveOnly.statusTone, 'clean');
});
