import { Dealer, HQ, Route, UserProfile, Visit, VisitStatus } from '../types';
import {
  SalespersonLocationRow,
  buildSalespersonLocationRows,
  hasValidGpsCoords,
} from './visitLogic';
import {
  getSubordinateUsers,
  isAdminRole,
  isFieldRole,
  isSupervisorRole,
} from './roleHierarchy';

export const GMP_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
export const GMP_QUOTA_EVENT = 'gmp-quota-exceeded';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface ResolvedLocation {
  lat: number;
  lng: number;
  placeId?: string;
  formattedAddress?: string;
}

export type FieldMapMode = 'today' | 'route' | 'all' | 'team';

export interface FieldMapStop {
  id: string;
  kind: 'hq' | 'dealer';
  entityId: string;
  visitId?: string;
  stopNumber?: number;
  name: string;
  code: string;
  subtitle: string;
  addressQuery: string;
  city: string;
  routeName: string;
  hqName: string;
  status?: VisitStatus;
  scheduledTime?: string;
  phone?: string;
  gpsLocation?: LatLngPoint | null;
}

export interface PlacesAddressComponentLike {
  longText?: string | null;
  shortText?: string | null;
  types: string[];
}

export interface ParsedPlaceAddress {
  streetAddress: string;
  city: string;
  state: string;
}

export function isQuotaError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const record = err as Record<string, unknown>;
    if (record.status === 429 || record.code === 429) return true;
    if (
      record.status === 'RESOURCE_EXHAUSTED' ||
      record.status === 'OVER_QUERY_LIMIT' ||
      record.code === 'RESOURCE_EXHAUSTED' ||
      record.code === 'OVER_QUERY_LIMIT'
    ) {
      return true;
    }
  }
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
        ? err
        : JSON.stringify(err);
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    /\b429\b/.test(msg)
  );
}

export function dispatchQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GMP_QUOTA_EVENT));
  }
}

export function buildAddressQuery(
  address: string,
  city: string,
  state?: string
): string {
  const parts = [address, city, state ?? '']
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.join(', ');
}

export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const km = meters / 1000;
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}

export function formatDurationMillis(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 min';
  const totalMinutes = Math.max(1, Math.round(ms / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours} hr` : `${hours} hr ${mins} min`;
}

export function haversineDistanceKm(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function parseAddressComponents(
  components: PlacesAddressComponentLike[] | null | undefined,
  fallbackFormattedAddress = ''
): ParsedPlaceAddress {
  const list = components ?? [];
  const findByType = (type: string) =>
    list.find((c) => Array.isArray(c.types) && c.types.includes(type));

  const streetNumber = findByType('street_number')?.longText?.trim() ?? '';
  const route = findByType('route')?.longText?.trim() ?? '';
  const subpremise = findByType('subpremise')?.longText?.trim() ?? '';
  const premise = findByType('premise')?.longText?.trim() ?? '';

  const city =
    findByType('locality')?.longText?.trim() ||
    findByType('postal_town')?.longText?.trim() ||
    findByType('sublocality_level_1')?.longText?.trim() ||
    findByType('administrative_area_level_2')?.longText?.trim() ||
    '';

  const state =
    findByType('administrative_area_level_1')?.longText?.trim() || '';

  let streetAddress = [streetNumber, route].filter(Boolean).join(' ');
  if (subpremise && streetAddress) {
    streetAddress = `${streetAddress}, #${subpremise}`;
  } else if (!streetAddress && premise) {
    streetAddress = premise;
  } else if (!streetAddress && fallbackFormattedAddress) {
    streetAddress = fallbackFormattedAddress.split(',')[0]?.trim() ?? '';
  }

  return { streetAddress, city, state };
}

function extractDealerGps(dealer: Dealer): LatLngPoint | null {
  if (!hasValidGpsCoords(dealer.latitude, dealer.longitude)) return null;
  return { lat: dealer.latitude as number, lng: dealer.longitude as number };
}

export function buildFieldMapStops(
  mode: FieldMapMode,
  input: {
    hqs: HQ[];
    routes: Route[];
    dealers: Dealer[];
    todayVisits: Visit[];
    selectedRouteId: string;
  }
): FieldMapStop[] {
  const { hqs, routes, dealers, todayVisits, selectedRouteId } = input;
  const dealersById: Record<string, Dealer> = {};
  for (const d of dealers) {
    dealersById[d.id] = d;
  }
  const hqsById: Record<string, HQ> = {};
  for (const h of hqs) {
    hqsById[h.id] = h;
  }

  if (mode === 'today') {
    const ordered = [...todayVisits]
      .filter((v) => v.status !== 'Cancelled')
      .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

    const stops: FieldMapStop[] = [];
    ordered.forEach((visit, index) => {
      const dealer = dealersById[visit.dealerId];
      if (!dealer) return;
      const gpsLocation = extractDealerGps(dealer);
      const addressQuery =
        buildAddressQuery(dealer.address, dealer.city) ||
        (gpsLocation ? `${gpsLocation.lat.toFixed(6)}, ${gpsLocation.lng.toFixed(6)}` : '');
      if (!addressQuery && !gpsLocation) return;
      stops.push({
        id: `visit:${visit.id}`,
        kind: 'dealer',
        entityId: dealer.id,
        visitId: visit.id,
        stopNumber: index + 1,
        name: dealer.name,
        code: dealer.code,
        subtitle: `${visit.purpose} · ${dealer.routeName}`,
        addressQuery,
        city: dealer.city,
        routeName: dealer.routeName,
        hqName: dealer.hqName,
        status: visit.status,
        scheduledTime: visit.scheduledTime,
        phone: dealer.phone,
        gpsLocation,
      });
    });
    return stops;
  }

  if (mode === 'route') {
    const targetRoute =
      routes.find((r) => r.id === selectedRouteId) ?? routes[0];
    if (!targetRoute) return [];

    const stops: FieldMapStop[] = [];
    const parentHq = hqsById[targetRoute.hqId];
    if (parentHq) {
      const hqAddress = buildAddressQuery(
        parentHq.address,
        parentHq.city,
        parentHq.state
      );
      if (hqAddress) {
        stops.push({
          id: `hq:${parentHq.id}`,
          kind: 'hq',
          entityId: parentHq.id,
          name: parentHq.name,
          code: parentHq.code,
          subtitle: `Base HQ · ${targetRoute.visitDay} Beat`,
          addressQuery: hqAddress,
          city: parentHq.city,
          routeName: targetRoute.name,
          hqName: parentHq.name,
        });
      }
    }

    const routeDealers = dealers
      .filter((d) => d.routeId === targetRoute.id)
      .sort((a, b) => a.name.localeCompare(b.name));

    routeDealers.forEach((dealer, idx) => {
      const gpsLocation = extractDealerGps(dealer);
      const addressQuery =
        buildAddressQuery(dealer.address, dealer.city) ||
        (gpsLocation ? `${gpsLocation.lat.toFixed(6)}, ${gpsLocation.lng.toFixed(6)}` : '');
      if (!addressQuery && !gpsLocation) return;
      stops.push({
        id: `dealer:${dealer.id}`,
        kind: 'dealer',
        entityId: dealer.id,
        stopNumber: idx + 1,
        name: dealer.name,
        code: dealer.code,
        subtitle: `${dealer.tier} · ${dealer.contactName}`,
        addressQuery,
        city: dealer.city,
        routeName: dealer.routeName,
        hqName: dealer.hqName,
        phone: dealer.phone,
        gpsLocation,
      });
    });

    return stops;
  }

  if (mode === 'team') {
    return [];
  }

  // mode === 'all'
  const stops: FieldMapStop[] = [];
  for (const hq of hqs) {
    const hqAddress = buildAddressQuery(hq.address, hq.city, hq.state);
    if (!hqAddress) continue;
    stops.push({
      id: `hq:${hq.id}`,
      kind: 'hq',
      entityId: hq.id,
      name: hq.name,
      code: hq.code,
      subtitle: `Headquarters · ${hq.city}`,
      addressQuery: hqAddress,
      city: hq.city,
      routeName: 'Headquarters',
      hqName: hq.name,
    });
  }

  const sortedDealers = [...dealers].sort((a, b) => a.name.localeCompare(b.name));
  for (const dealer of sortedDealers) {
    const gpsLocation = extractDealerGps(dealer);
    const addressQuery =
      buildAddressQuery(dealer.address, dealer.city) ||
      (gpsLocation ? `${gpsLocation.lat.toFixed(6)}, ${gpsLocation.lng.toFixed(6)}` : '');
    if (!addressQuery && !gpsLocation) continue;
    stops.push({
      id: `dealer:${dealer.id}`,
      kind: 'dealer',
      entityId: dealer.id,
      name: dealer.name,
      code: dealer.code,
      subtitle: `${dealer.routeName} · ${dealer.tier}`,
      addressQuery,
      city: dealer.city,
      routeName: dealer.routeName,
      hqName: dealer.hqName,
      phone: dealer.phone,
      gpsLocation,
    });
  }

  return stops;
}

/**
 * Returns true if the current user can view subordinate live GPS locations on the Field Map:
 * - ADMIN, ZSM, and ASM: allowed
 * - MR: not allowed
 */
export function canAccessSubordinateLocations(
  currentUser: UserProfile | null | undefined,
  isAdminOverride = false
): boolean {
  if (!currentUser) return false;
  return isAdminOverride || isSupervisorRole(currentUser);
}

/**
 * Returns the subordinate field users whose live GPS locations the viewer may track on Field Map:
 * - ADMIN: all field salespeople (ZSM, ASM, MR) excluding self
 * - ZSM: all direct & transitive subordinates (reporting ASMs and their MRs) excluding self
 * - ASM: all reporting subordinates (MRs) excluding self
 * - MR: empty array
 */
export function getTrackableSubordinatesForMap(input: {
  currentUser: UserProfile | null | undefined;
  users: UserProfile[];
  isAdminOverride?: boolean;
}): UserProfile[] {
  const { currentUser, users, isAdminOverride = false } = input;
  if (!canAccessSubordinateLocations(currentUser, isAdminOverride) || !currentUser) {
    return [];
  }

  if (isAdminOverride || isAdminRole(currentUser)) {
    return users
      .filter((u) => u.uid !== currentUser.uid && isFieldRole(u))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  return getSubordinateUsers(currentUser.uid, users).filter(
    (u) => u.uid !== currentUser.uid && isFieldRole(u)
  );
}

/**
 * Builds enriched subordinate live-location rows (coordinates, freshness, relative time,
 * latest field visit, assigned route count) strictly scoped to the viewer's hierarchy.
 */
export function buildSubordinateMapRows(input: {
  currentUser: UserProfile | null | undefined;
  users: UserProfile[];
  visits: Visit[];
  dealers: Dealer[];
  routes: Route[];
  isAdminOverride?: boolean;
  nowMs?: number;
}): SalespersonLocationRow[] {
  const {
    currentUser,
    users,
    visits,
    dealers,
    routes,
    isAdminOverride = false,
    nowMs = Date.now(),
  } = input;

  const trackable = getTrackableSubordinatesForMap({
    currentUser,
    users,
    isAdminOverride,
  });
  if (trackable.length === 0) return [];

  return buildSalespersonLocationRows(trackable, visits, dealers, routes, nowMs);
}

const SESSION_CACHE_PREFIX = 'fieldline_gmp_loc_v1:';

export function readCachedLocation(addressQuery: string): ResolvedLocation | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(
      `${SESSION_CACHE_PREFIX}${addressQuery.toLowerCase()}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ResolvedLocation;
    if (
      typeof parsed?.lat === 'number' &&
      typeof parsed?.lng === 'number' &&
      Number.isFinite(parsed.lat) &&
      Number.isFinite(parsed.lng)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeCachedLocation(
  addressQuery: string,
  loc: ResolvedLocation
): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      `${SESSION_CACHE_PREFIX}${addressQuery.toLowerCase()}`,
      JSON.stringify(loc)
    );
  } catch {
    // Ignore sessionStorage quota issues
  }
}
