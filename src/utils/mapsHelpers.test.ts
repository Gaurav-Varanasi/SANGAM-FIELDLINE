import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAddressQuery,
  buildFieldMapStops,
  buildSubordinateMapRows,
  canAccessSubordinateLocations,
  formatDistanceMeters,
  formatDurationMillis,
  getTrackableSubordinatesForMap,
  haversineDistanceKm,
  isQuotaError,
  parseAddressComponents,
} from './mapsHelpers';
import { buildUserSeedData } from '../data/seedData';
import { UserProfile } from '../types';

test('isQuotaError detects quota exhaustion without false positives', () => {
  assert.equal(isQuotaError({ status: 429 }), true);
  assert.equal(isQuotaError({ status: 'RESOURCE_EXHAUSTED' }), true);
  assert.equal(isQuotaError({ status: 'OVER_QUERY_LIMIT' }), true);
  assert.equal(isQuotaError(new Error('OverQuotaMapError on tiles')), true);
  assert.equal(isQuotaError(new Error('QuotaExceededError: limit hit')), true);
  assert.equal(isQuotaError(new Error('HTTP 429 Too Many Requests')), true);

  // Must not trigger on normal empty results or unrelated errors
  assert.equal(isQuotaError(null), false);
  assert.equal(isQuotaError(new Error('No route found')), false);
  assert.equal(isQuotaError(new Error('ZERO_RESULTS')), false);
  assert.equal(isQuotaError({ status: 404 }), false);
});

test('buildAddressQuery joins non-empty trimmed address components', () => {
  assert.equal(
    buildAddressQuery(' 1420 Coleman Ave ', 'San Jose', 'California'),
    '1420 Coleman Ave, San Jose, California'
  );
  assert.equal(buildAddressQuery('', 'Oakland', ''), 'Oakland');
  assert.equal(buildAddressQuery('   ', '   '), '');
});

test('formatDistanceMeters and formatDurationMillis format cleanly', () => {
  assert.equal(formatDistanceMeters(420), '420 m');
  assert.equal(formatDistanceMeters(14260), '14.3 km');
  assert.equal(formatDistanceMeters(185400), '185 km');
  assert.equal(formatDistanceMeters(0), '0 m');

  assert.equal(formatDurationMillis(15 * 60000), '15 min');
  assert.equal(formatDurationMillis(60 * 60000), '1 hr');
  assert.equal(formatDurationMillis(95 * 60000), '1 hr 35 min');
});

test('haversineDistanceKm calculates realistic distance between San Jose and Oakland', () => {
  const sanJose = { lat: 37.3382, lng: -121.8863 };
  const oakland = { lat: 37.8044, lng: -122.2712 };
  const dist = haversineDistanceKm(sanJose, oakland);
  assert.ok(dist > 55 && dist < 70, `Expected ~62 km, got ${dist}`);
  assert.equal(haversineDistanceKm(sanJose, sanJose), 0);
});

test('parseAddressComponents extracts street, city, and state from Places API (New) format', () => {
  const parsed = parseAddressComponents([
    { longText: '1420', shortText: '1420', types: ['street_number'] },
    { longText: 'Coleman Ave', shortText: 'Coleman Ave', types: ['route'] },
    { longText: '110', shortText: '110', types: ['subpremise'] },
    { longText: 'San Jose', shortText: 'San Jose', types: ['locality'] },
    {
      longText: 'California',
      shortText: 'CA',
      types: ['administrative_area_level_1'],
    },
  ]);

  assert.equal(parsed.streetAddress, '1420 Coleman Ave, #110');
  assert.equal(parsed.city, 'San Jose');
  assert.equal(parsed.state, 'California');

  const fallback = parseAddressComponents([], '890 Embarcadero West, Oakland, CA');
  assert.equal(fallback.streetAddress, '890 Embarcadero West');
  assert.equal(fallback.city, '');
});

test('buildFieldMapStops orders stops accurately across today, route, all, and team modes', () => {
  const seed = buildUserSeedData('rep_1', 'Alex Rivera');
  const todayVisits = seed.visits.filter((v) => v.date === '2026-12-04');

  const todayStops = buildFieldMapStops('today', {
    hqs: seed.hqs,
    routes: seed.routes,
    dealers: seed.dealers,
    todayVisits,
    selectedRouteId: seed.routes[0].id,
  });

  assert.equal(todayStops.length, 4);
  assert.equal(todayStops[0].stopNumber, 1);
  assert.equal(todayStops[0].scheduledTime, '09:30');
  assert.equal(todayStops[3].stopNumber, 4);
  assert.equal(todayStops[3].scheduledTime, '16:15');

  const routeStops = buildFieldMapStops('route', {
    hqs: seed.hqs,
    routes: seed.routes,
    dealers: seed.dealers,
    todayVisits,
    selectedRouteId: seed.routes[0].id,
  });

  // 1 parent HQ + 2 dealers on RT-101
  assert.equal(routeStops.length, 3);
  assert.equal(routeStops[0].kind, 'hq');
  assert.equal(routeStops[1].kind, 'dealer');
  assert.equal(routeStops[1].stopNumber, 1);
  assert.equal(routeStops[2].stopNumber, 2);

  const allStops = buildFieldMapStops('all', {
    hqs: seed.hqs,
    routes: seed.routes,
    dealers: seed.dealers,
    todayVisits,
    selectedRouteId: seed.routes[0].id,
  });

  // 2 HQs + 6 dealers
  assert.equal(allStops.length, 8);

  const teamStops = buildFieldMapStops('team', {
    hqs: seed.hqs,
    routes: seed.routes,
    dealers: seed.dealers,
    todayVisits,
    selectedRouteId: seed.routes[0].id,
  });
  assert.equal(teamStops.length, 0);
});

test('buildFieldMapStops attaches saved dealer GPS coordinates across modes', () => {
  const seed = buildUserSeedData('rep_1', 'Alex Rivera');
  const gpsDealers = seed.dealers.map((d, idx) =>
    idx === 0
      ? { ...d, address: '', city: '', latitude: 37.338208, longitude: -121.886329 }
      : d
  );

  const allStops = buildFieldMapStops('all', {
    hqs: seed.hqs,
    routes: seed.routes,
    dealers: gpsDealers,
    todayVisits: [],
    selectedRouteId: seed.routes[0].id,
  });

  const tagged = allStops.find((s) => s.entityId === gpsDealers[0].id);
  assert.ok(tagged);
  assert.deepEqual(tagged.gpsLocation, { lat: 37.338208, lng: -121.886329 });
  assert.equal(tagged.addressQuery, '37.338208, -121.886329');

  const untagged = allStops.find((s) => s.entityId === gpsDealers[1].id);
  assert.ok(untagged);
  assert.equal(untagged.gpsLocation, null);
});

function makeUser(overrides: Partial<UserProfile> & { uid: string; role: UserProfile['role']; displayName: string }): UserProfile {
  return {
    email: `${overrides.uid}@example.com`,
    hqId: 'hq_1',
    hqName: 'Varanasi HQ',
    assignedRouteIds: [],
    status: 'active',
    ...overrides,
  };
}

test('subordinate Field Map location access enforces Admin, ZSM, ASM, and MR hierarchy boundaries', () => {
  const admin = makeUser({ uid: 'admin_1', role: 'ADMIN', displayName: 'Primary Admin' });
  const zsm1 = makeUser({
    uid: 'zsm_1',
    role: 'ZSM',
    displayName: 'Zone Manager A',
    managerId: 'admin_1',
    supervisorIds: ['admin_1'],
    lastKnownLat: 25.3176,
    lastKnownLng: 82.9739,
    lastKnownUpdatedAt: '2026-12-12T04:10:00.000Z',
    lastKnownSource: 'manual',
  });
  const asm1 = makeUser({
    uid: 'asm_1',
    role: 'ASM',
    displayName: 'Area Manager 1',
    managerId: 'zsm_1',
    supervisorIds: ['zsm_1', 'admin_1'],
    lastKnownLat: 25.2809,
    lastKnownLng: 82.9994,
    lastKnownUpdatedAt: '2026-12-12T04:15:00.000Z',
    lastKnownAccuracyMeters: 15,
    lastKnownSource: 'checkin',
  });
  const mr1 = makeUser({
    uid: 'mr_1',
    role: 'MR',
    displayName: 'MR Under ASM1',
    managerId: 'asm_1',
    supervisorIds: ['asm_1', 'zsm_1', 'admin_1'],
    lastKnownLat: 25.2912,
    lastKnownLng: 83.0051,
    lastKnownUpdatedAt: '2026-12-12T04:18:00.000Z',
    lastKnownAccuracyMeters: 12,
    lastKnownSource: 'manual',
  });
  const mr2Unshared = makeUser({
    uid: 'mr_2',
    role: 'MR',
    displayName: 'MR Unshared GPS',
    managerId: 'asm_1',
    supervisorIds: ['asm_1', 'zsm_1', 'admin_1'],
  });
  const otherMr = makeUser({
    uid: 'mr_other',
    role: 'MR',
    displayName: 'Other Zone MR',
    managerId: 'zsm_2',
    supervisorIds: ['zsm_2', 'admin_1'],
    lastKnownLat: 26.8467,
    lastKnownLng: 80.9462,
    lastKnownUpdatedAt: '2026-12-12T04:19:00.000Z',
  });

  const allUsers = [admin, zsm1, asm1, mr1, mr2Unshared, otherMr];
  const nowMs = Date.parse('2026-12-12T04:20:00.000Z');

  // Role eligibility
  assert.equal(canAccessSubordinateLocations(admin, true), true);
  assert.equal(canAccessSubordinateLocations(zsm1), true);
  assert.equal(canAccessSubordinateLocations(asm1), true);
  assert.equal(canAccessSubordinateLocations(mr1), false);
  assert.equal(canAccessSubordinateLocations(null), false);

  // Admin sees all field salespeople (excluding self)
  const adminSubs = getTrackableSubordinatesForMap({
    currentUser: admin,
    users: allUsers,
    isAdminOverride: true,
  });
  assert.deepEqual(
    adminSubs.map((u) => u.uid).sort(),
    ['asm_1', 'mr_1', 'mr_2', 'mr_other', 'zsm_1']
  );

  // ZSM sees direct ASM + transitive MRs under that ASM (excludes self, admin, and other zone MR)
  const zsmSubs = getTrackableSubordinatesForMap({
    currentUser: zsm1,
    users: allUsers,
  });
  assert.deepEqual(
    zsmSubs.map((u) => u.uid).sort(),
    ['asm_1', 'mr_1', 'mr_2']
  );

  // ASM sees only direct MRs
  const asmSubs = getTrackableSubordinatesForMap({
    currentUser: asm1,
    users: allUsers,
  });
  assert.deepEqual(
    asmSubs.map((u) => u.uid).sort(),
    ['mr_1', 'mr_2']
  );

  // MR sees nobody
  const mrSubs = getTrackableSubordinatesForMap({
    currentUser: mr1,
    users: allUsers,
  });
  assert.deepEqual(mrSubs, []);

  // buildSubordinateMapRows sorts located & most recently updated first, unshared last
  const zsmRows = buildSubordinateMapRows({
    currentUser: zsm1,
    users: allUsers,
    visits: [],
    dealers: [],
    routes: [],
    nowMs,
  });
  assert.equal(zsmRows.length, 3);
  assert.equal(zsmRows[0].user.uid, 'mr_1');
  assert.equal(zsmRows[0].freshness, 'live');
  assert.equal(zsmRows[0].relativeTimeLabel, '2m ago');
  assert.equal(zsmRows[1].user.uid, 'asm_1');
  assert.equal(zsmRows[1].freshness, 'live');
  assert.equal(zsmRows[1].relativeTimeLabel, '5m ago');
  assert.equal(zsmRows[2].user.uid, 'mr_2');
  assert.equal(zsmRows[2].hasLocation, false);
  assert.equal(zsmRows[2].freshness, 'none');
});

