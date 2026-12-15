import test from 'node:test';
import assert from 'node:assert/strict';
import { Dealer, HQ, Route, UserProfile } from '../types.ts';
import {
  buildBulkDealerTemplateWorkbook,
  formatBulkDealerCsvTemplate,
  parseBulkDealerRows,
} from './bulkDealerUpload.ts';

const hqs: HQ[] = [
  {
    id: 'hq_vns',
    code: 'HQ-01',
    name: 'Varanasi HQ',
    city: 'Varanasi',
    state: 'UP',
    address: 'Sigra, Varanasi',
    ownerId: 'admin_1',
  },
];

const routes: Route[] = [
  {
    id: 'rt_101',
    code: 'RT-101',
    name: 'Godowlia Central Beat',
    hqId: 'hq_vns',
    hqName: 'Varanasi HQ',
    visitDay: 'Monday',
    status: 'Active',
    assignedUserId: 'rep_1',
    assignedUserName: 'Anil Sharma',
    ownerId: 'admin_1',
  },
];

const users: UserProfile[] = [
  {
    uid: 'admin_1',
    displayName: 'Admin User',
    email: 'admin@sangam.in',
    role: 'ADMIN',
    status: 'active',
    hqId: '',
    hqName: '',
    assignedRouteIds: [],
  },
  {
    uid: 'rep_1',
    displayName: 'Anil Sharma',
    email: 'emp001@emp.sangamfieldline.app',
    role: 'MR',
    status: 'active',
    hqId: 'hq_vns',
    hqName: 'Varanasi HQ',
    assignedRouteIds: ['rt_101'],
  },
];

const existingDealers: Dealer[] = [
  {
    id: 'dlr_existing',
    code: 'DLR-1240',
    name: 'Existing Pharmacy',
    contactName: 'Mohan Lal',
    phone: '9999999999',
    email: '',
    city: 'Varanasi',
    address: 'Lanka',
    routeId: 'rt_101',
    routeName: 'Godowlia Central Beat',
    hqId: 'hq_vns',
    hqName: 'Varanasi HQ',
    tier: 'Gold',
    creditStatus: 'Good',
    visitCadenceDays: 14,
    notes: '',
    ownerId: 'rep_1',
  },
];

test('parseBulkDealerRows maps valid rows, resolves route/HQ/owner, and sequences auto dealer codes', () => {
  const result = parseBulkDealerRows({
    rawRows: [
      {
        'Dealer Name *': 'Shree Ayurveda Hall',
        'Contact Person *': 'Ramesh Gupta',
        'City *': 'Varanasi',
        Phone: '9839000111',
        'Route Code or Name': 'RT-101',
        Tier: 'Platinum',
        'Credit Status': 'Good',
        'Visit Cadence (Days)': '7',
        Latitude: '25.3176',
        Longitude: '82.9739',
      },
      {
        'Dealer Name *': 'Kashi Medical Store',
        'Contact Person *': 'Suresh Mishra',
        'City *': 'Varanasi',
        'HQ Code or Name': 'HQ-01',
      },
    ],
    existingDealers,
    routes,
    hqs,
    users,
    adminUid: 'admin_1',
    adminName: 'Admin User',
  });

  assert.equal(result.totalRows, 2);
  assert.equal(result.validCount, 2);
  assert.equal(result.errorCount, 0);

  const row1 = result.rows[0].payload;
  assert.equal(row1.code, 'DLR-1241');
  assert.equal(row1.routeId, 'rt_101');
  assert.equal(row1.hqId, 'hq_vns');
  assert.equal(row1.ownerId, 'rep_1');
  assert.equal(row1.ownerName, 'Anil Sharma');
  assert.equal(row1.tier, 'Platinum');
  assert.equal(row1.visitCadenceDays, 7);
  assert.equal(row1.latitude, 25.3176);
  assert.equal(row1.longitude, 82.9739);

  const row2 = result.rows[1].payload;
  assert.equal(row2.code, 'DLR-1242');
  assert.equal(row2.routeId, '');
  assert.equal(row2.hqId, 'hq_vns');
  assert.equal(row2.ownerId, 'admin_1');
  assert.equal(row2.tier, 'Standard');
  assert.equal(row2.visitCadenceDays, 14);
});

test('parseBulkDealerRows flags missing required fields, unknown routes, bad GPS, and duplicate codes/names', () => {
  const result = parseBulkDealerRows({
    rawRows: [
      {
        'Dealer Name *': '',
        'Contact Person *': 'Missing Name',
        'City *': 'Varanasi',
        'Route Code or Name': 'RT-999',
        Latitude: '25.3',
        Longitude: '',
      },
      {
        'Dealer Name *': 'Existing Pharmacy',
        'Contact Person *': 'Mohan Lal',
        'City *': 'Varanasi',
        'Dealer Code': 'DLR-1240',
      },
      {
        'Dealer Name *': 'Existing Pharmacy',
        'Contact Person *': 'Mohan Lal',
        'City *': 'Varanasi',
      },
    ],
    existingDealers,
    routes,
    hqs,
    users,
    adminUid: 'admin_1',
    adminName: 'Admin User',
  });

  assert.equal(result.totalRows, 3);
  assert.equal(result.errorCount, 2);
  assert.equal(result.warningCount, 1);
  assert.equal(result.duplicateCount, 2);

  assert.ok(result.rows[0].errors.some((e) => e.includes('Dealer Name')));
  assert.ok(result.rows[0].errors.some((e) => e.includes('RT-999')));
  assert.ok(result.rows[0].errors.some((e) => e.toLowerCase().includes('latitude') || e.toLowerCase().includes('longitude')));

  assert.equal(result.rows[1].status, 'error');
  assert.ok(result.rows[1].errors.some((e) => e.includes('DLR-1240')));

  assert.equal(result.rows[2].status, 'warning');
  assert.equal(result.rows[2].isDuplicate, true);
});

test('parseBulkDealerRows applies defaultRouteId fallback to rows without a route column value', () => {
  const result = parseBulkDealerRows({
    rawRows: [
      {
        'Dealer Name *': 'Navjeevan Chemist',
        'Contact Person *': 'Deepak Singh',
        'City *': 'Varanasi',
      },
    ],
    existingDealers,
    routes,
    hqs,
    users,
    adminUid: 'admin_1',
    adminName: 'Admin User',
    defaultRouteId: 'rt_101',
  });

  assert.equal(result.validCount, 1);
  assert.equal(result.rows[0].payload.routeId, 'rt_101');
  assert.equal(result.rows[0].payload.hqId, 'hq_vns');
  assert.equal(result.rows[0].payload.ownerId, 'rep_1');
});

test('template builders generate Excel workbook with 3 sheets and UTF-8 BOM CSV', () => {
  const wb = buildBulkDealerTemplateWorkbook({ routes, hqs, users });
  assert.deepEqual(wb.SheetNames, [
    'Dealers Template',
    'Routes & HQs Reference',
    'Instructions',
  ]);

  const csv = formatBulkDealerCsvTemplate({ routes, hqs });
  assert.ok(csv.startsWith('\uFEFFDealer Name *'));
  assert.ok(csv.includes('RT-101'));
});
