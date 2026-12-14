import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Building2,
  ExternalLink,
  LocateFixed,
  Maximize2,
  Navigation,
  RefreshCw,
  Route as RouteIcon,
  Search,
  Users,
  X,
} from 'lucide-react';
import { Dealer, HQ, Route, UserProfile, Visit } from '../types';
import {
  SalespersonLocationRow,
  formatAuditTimestamp,
  formatGpsCoords,
  formatShortDate,
  formatTime12h,
  getInitials,
  isUserBlocked,
} from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';
import {
  FieldMapMode,
  FieldMapStop,
  GMP_ATTRIBUTION_ID,
  LatLngPoint,
  ResolvedLocation,
  buildFieldMapStops,
  buildSubordinateMapRows,
  canAccessSubordinateLocations,
  dispatchQuotaExceeded,
  formatDistanceMeters,
  formatDurationMillis,
  haversineDistanceKm,
  isQuotaError,
  readCachedLocation,
  writeCachedLocation,
} from '../utils/mapsHelpers';
import { StatusText } from './StatusText';

interface FieldMapViewProps {
  hqs: HQ[];
  routes: Route[];
  dealers: Dealer[];
  todayVisits: Visit[];
  allVisits?: Visit[];
  todayIso?: string;
  currentUser?: UserProfile | null;
  isAdmin?: boolean;
  teamUsers?: UserProfile[];
  initialFocusStopId?: string | null;
  onClearInitialFocus?: () => void;
  onInspectDealer: (dealerId: string) => void;
  onInspectVisit: (visitId: string) => void;
  onScheduleVisit: (dealerId: string) => void;
  onInspectSubordinate?: (userId: string) => void;
}

interface ActiveRoutePlan {
  origin: string | LatLngPoint;
  destination: string | LatLngPoint;
  intermediates: Array<string | LatLngPoint>;
  label: string;
}

interface RouteSummaryData {
  distanceMeters: number;
  durationMillis: number;
  stopCount: number;
  label: string;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

const DEFAULT_CENTER: LatLngPoint = { lat: 25.2809, lng: 82.9994 };
const HAS_MAPS_KEY = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

function serializeEndpoint(ep: string | LatLngPoint): string {
  if (typeof ep === 'string') return ep.trim();
  return `${ep.lat.toFixed(6)},${ep.lng.toFixed(6)}`;
}

function resolveStopPosition(
  stop: FieldMapStop,
  locations: Record<string, ResolvedLocation>
): ResolvedLocation | undefined {
  if (stop.gpsLocation) {
    return {
      lat: stop.gpsLocation.lat,
      lng: stop.gpsLocation.lng,
      formattedAddress: stop.addressQuery,
    };
  }
  return locations[stop.addressQuery];
}

interface StopMarkerProps {
  stop: FieldMapStop;
  position: ResolvedLocation;
  isSelected: boolean;
  hasUserLocation: boolean;
  distanceFromUserKm: number | null;
  onSelect: (stopId: string) => void;
  onCloseInfo: () => void;
  onInspectDealer: (dealerId: string) => void;
  onInspectVisit: (visitId: string) => void;
  onScheduleVisit: (dealerId: string) => void;
  onDirectionsFromUser: (stop: FieldMapStop, position: ResolvedLocation) => void;
}

function StopMarker({
  stop,
  position,
  isSelected,
  hasUserLocation,
  distanceFromUserKm,
  onSelect,
  onCloseInfo,
  onInspectDealer,
  onInspectVisit,
  onScheduleVisit,
  onDirectionsFromUser,
}: StopMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const pinColors = useMemo(() => {
    if (stop.kind === 'hq') {
      return {
        background: '#0f172a',
        borderColor: '#020617',
        glyphColor: '#ffffff',
        glyphText: 'HQ',
      };
    }
    if (isSelected) {
      return {
        background: '#2563eb',
        borderColor: '#1d4ed8',
        glyphColor: '#ffffff',
        glyphText: stop.stopNumber ? String(stop.stopNumber) : undefined,
      };
    }
    if (stop.status === 'Completed') {
      return {
        background: '#059669',
        borderColor: '#047857',
        glyphColor: '#ffffff',
        glyphText: stop.stopNumber ? String(stop.stopNumber) : '✓',
      };
    }
    if (stop.status === 'In Progress') {
      return {
        background: '#2563eb',
        borderColor: '#1d4ed8',
        glyphColor: '#ffffff',
        glyphText: stop.stopNumber ? String(stop.stopNumber) : undefined,
      };
    }
    return {
      background: '#334155',
      borderColor: '#0f172a',
      glyphColor: '#ffffff',
      glyphText: stop.stopNumber ? String(stop.stopNumber) : undefined,
    };
  }, [stop.kind, stop.status, stop.stopNumber, isSelected]);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: position.lat, lng: position.lng }}
        title={stop.name}
        zIndex={isSelected ? 30 : stop.kind === 'hq' ? 20 : 10}
        onClick={() => onSelect(stop.id)}
      >
        <Pin
          background={pinColors.background}
          borderColor={pinColors.borderColor}
          glyphColor={pinColors.glyphColor}
          glyphText={pinColors.glyphText}
          scale={isSelected ? 1.15 : 1}
        />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={280}
          onCloseClick={onCloseInfo}
        >
          <div className="p-1 text-slate-900 space-y-2 font-sans">
            <div>
              <p className="text-sm font-semibold text-slate-900 leading-snug">
                {stop.name}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                <span className="font-mono">{stop.code}</span>
                <span aria-hidden="true"> · </span>
                <span>{stop.kind === 'hq' ? 'Headquarters' : stop.routeName}</span>
              </p>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {position.formattedAddress || stop.addressQuery}
            </p>

            {stop.gpsLocation && (
              <p className="text-[11px] font-mono tabular-nums text-emerald-700">
                GPS: {formatGpsCoords(stop.gpsLocation.lat, stop.gpsLocation.lng)}
              </p>
            )}

            {(stop.status || distanceFromUserKm !== null) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                {stop.scheduledTime && (
                  <span className="font-mono tabular-nums text-slate-700">
                    {formatTime12h(stop.scheduledTime)}
                  </span>
                )}
                {stop.status && (
                  <>
                    <span aria-hidden="true">·</span>
                    <StatusText status={stop.status} />
                  </>
                )}
                {distanceFromUserKm !== null && (
                  <span className="font-mono tabular-nums text-slate-600">
                    {distanceFromUserKm.toFixed(1)} km from you
                  </span>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
              {stop.visitId && (
                <button
                  type="button"
                  onClick={() => onInspectVisit(stop.visitId!)}
                  className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
                >
                  Open Visit
                </button>
              )}
              {stop.kind === 'dealer' && (
                <button
                  type="button"
                  onClick={() => onInspectDealer(stop.entityId)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                >
                  Dealer Profile
                </button>
              )}
              {stop.kind === 'dealer' && !stop.visitId && (
                <button
                  type="button"
                  onClick={() => onScheduleVisit(stop.entityId)}
                  className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
                >
                  Schedule
                </button>
              )}
              {hasUserLocation && (
                <button
                  type="button"
                  onClick={() => onDirectionsFromUser(stop, position)}
                  className="px-2.5 py-1 text-xs font-medium text-blue-700 border border-blue-200 bg-blue-50/50 rounded-md hover:bg-blue-50 transition-colors"
                >
                  Route from GPS
                </button>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface SubordinateLocationMarkerProps {
  row: SalespersonLocationRow;
  todayIso?: string;
  isSelected: boolean;
  hasUserLocation: boolean;
  distanceFromUserKm: number | null;
  onSelect: (uid: string) => void;
  onCloseInfo: () => void;
  onDirectionsFromUser: (name: string, position: LatLngPoint) => void;
  onInspectSubordinate?: (uid: string) => void;
}

function SubordinateLocationMarker({
  row,
  todayIso,
  isSelected,
  hasUserLocation,
  distanceFromUserKm,
  onSelect,
  onCloseInfo,
  onDirectionsFromUser,
  onInspectSubordinate,
}: SubordinateLocationMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  if (row.latitude === null || row.longitude === null) return null;

  const position: LatLngPoint = { lat: row.latitude, lng: row.longitude };
  const initials = getInitials(row.user.displayName);
  const roleBadge = formatRoleBadge(row.user.role);
  const blocked = isUserBlocked(row.user);
  const activeDailyRoute =
    todayIso && row.user.dailyRouteDate === todayIso && row.user.dailyRouteName
      ? row.user.dailyRouteName
      : null;

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${row.latitude.toFixed(
    6
  )},${row.longitude.toFixed(6)}`;

  const badgeToneClass = isSelected
    ? 'bg-blue-600 text-white border-white ring-2 ring-blue-300'
    : row.freshness === 'live'
      ? 'bg-emerald-600 text-white border-white ring-2 ring-emerald-200'
      : row.freshness === 'recent'
        ? 'bg-indigo-700 text-white border-white'
        : 'bg-slate-600 text-white border-white';

  const stemToneClass = isSelected
    ? 'bg-blue-600'
    : row.freshness === 'live'
      ? 'bg-emerald-600'
      : row.freshness === 'recent'
        ? 'bg-indigo-700'
        : 'bg-slate-600';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={`${row.user.displayName} (${roleBadge}) · ${row.relativeTimeLabel}`}
        zIndex={isSelected ? 60 : row.freshness === 'live' ? 45 : 35}
        onClick={() => onSelect(row.user.uid)}
      >
        <div className="flex flex-col items-center cursor-pointer select-none">
          <div
            className={`relative flex items-center gap-1 px-2 py-1 rounded-full border-2 shadow-md transition-transform ${badgeToneClass} ${
              isSelected ? 'scale-110' : 'hover:scale-105'
            }`}
          >
            {row.freshness === 'live' && (
              <span
                className="w-2 h-2 rounded-full bg-emerald-200 animate-pulse shrink-0"
                aria-hidden="true"
              />
            )}
            <span className="font-mono text-[11px] font-bold leading-none tracking-tight">
              {initials}
            </span>
            <span className="text-[9px] font-semibold opacity-90 leading-none uppercase">
              {roleBadge}
            </span>
          </div>
          <span
            aria-hidden="true"
            className={`w-2 h-2 rotate-45 -mt-1 border-r border-b border-white ${stemToneClass}`}
          />
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={300}
          onCloseClick={onCloseInfo}
        >
          <div className="p-1 text-slate-900 space-y-2 font-sans">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 leading-snug">
                  {row.user.displayName}
                  {blocked && (
                    <span className="ml-1.5 text-[11px] font-medium text-red-600">
                      Blocked
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  <span className="font-mono font-semibold text-slate-700">
                    {roleBadge}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{row.user.hqName || 'Unassigned HQ'}</span>
                  <span aria-hidden="true"> · </span>
                  <span>
                    {row.assignedRouteCount}{' '}
                    {row.assignedRouteCount === 1 ? 'route' : 'routes'}
                  </span>
                </p>
              </div>
              <span
                className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  row.freshness === 'live'
                    ? 'text-emerald-700'
                    : row.freshness === 'recent'
                      ? 'text-slate-700'
                      : 'text-slate-500'
                }`}
              >
                {row.freshness === 'live' ? 'Live' : row.relativeTimeLabel}
              </span>
            </div>

            <div className="space-y-1 text-xs text-slate-600 border-t border-slate-100 pt-2">
              <p className="font-mono text-[11px] tabular-nums text-slate-800">
                {formatGpsCoords(row.latitude, row.longitude)}
                {row.accuracyMeters !== null ? ` (±${row.accuracyMeters}m)` : ''}
              </p>
              <p>
                Updated:{' '}
                <span className="font-medium text-slate-900">
                  {row.relativeTimeLabel}
                </span>
                {row.updatedAtIso
                  ? ` · ${formatAuditTimestamp(row.updatedAtIso)}`
                  : ''}
              </p>
              <p>
                Source: <span className="text-slate-800">{row.sourceLabel}</span>
                {row.contextLabel ? ` — ${row.contextLabel}` : ''}
              </p>
              {activeDailyRoute && (
                <p>
                  Today&apos;s Beat:{' '}
                  <span className="font-medium text-slate-900">
                    {activeDailyRoute}
                  </span>
                </p>
              )}
              {row.lastVisitDealerName && (
                <p>
                  Latest Visit:{' '}
                  <span className="font-medium text-slate-900">
                    {row.lastVisitDealerName}
                  </span>
                  {row.lastVisitTime ? ` (${formatTime12h(row.lastVisitTime)})` : ''}
                </p>
              )}
              {distanceFromUserKm !== null && (
                <p className="font-mono text-[11px] tabular-nums text-slate-600">
                  {distanceFromUserKm.toFixed(1)} km from your GPS
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
              {hasUserLocation && (
                <button
                  type="button"
                  onClick={() => onDirectionsFromUser(row.user.displayName, position)}
                  className="px-2.5 py-1 text-xs font-medium text-blue-700 border border-blue-200 bg-blue-50/50 rounded-md hover:bg-blue-50 transition-colors whitespace-nowrap"
                >
                  Route from GPS
                </button>
              )}
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-800 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-950 transition-colors whitespace-nowrap"
              >
                <span>Open in Maps</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
              {onInspectSubordinate && (
                <button
                  type="button"
                  onClick={() => onInspectSubordinate(row.user.uid)}
                  className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Inspect Workspace
                </button>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface MapViewportAndRoutingProps {
  mode: FieldMapMode;
  stops: FieldMapStop[];
  locations: Record<string, ResolvedLocation>;
  selectedStopId: string | null;
  subordinateRows: SalespersonLocationRow[];
  selectedMemberUid: string | null;
  fitNonce: number;
  userLocation: LatLngPoint | null;
  activeRoutePlan: ActiveRoutePlan | null;
  onLocationsUpdate: (updates: Record<string, ResolvedLocation>) => void;
  onResolvingChange: (resolving: boolean) => void;
  onRouteSummary: (summary: RouteSummaryData | null) => void;
  onRouteLoadingChange: (loading: boolean) => void;
  onRouteError: (error: string | null) => void;
}

function MapViewportAndRouting({
  mode,
  stops,
  locations,
  selectedStopId,
  subordinateRows,
  selectedMemberUid,
  fitNonce,
  userLocation,
  activeRoutePlan,
  onLocationsUpdate,
  onResolvingChange,
  onRouteSummary,
  onRouteLoadingChange,
  onRouteError,
}: MapViewportAndRoutingProps) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastRouteKeyRef = useRef<string | null>(null);
  const inFlightRouteRef = useRef<{
    key: string;
    promise: ComputeRoutesPromise;
  } | null>(null);
  const activeRoutePlanRef = useRef(activeRoutePlan);
  const resolvedQueriesRef = useRef<Record<string, boolean>>({});
  const lastFittedKeyRef = useRef<string>('');

  const onLocationsUpdateRef = useRef(onLocationsUpdate);
  const onResolvingChangeRef = useRef(onResolvingChange);
  const onRouteSummaryRef = useRef(onRouteSummary);
  const onRouteLoadingChangeRef = useRef(onRouteLoadingChange);
  const onRouteErrorRef = useRef(onRouteError);

  useEffect(() => {
    activeRoutePlanRef.current = activeRoutePlan;
    onLocationsUpdateRef.current = onLocationsUpdate;
    onResolvingChangeRef.current = onResolvingChange;
    onRouteSummaryRef.current = onRouteSummary;
    onRouteLoadingChangeRef.current = onRouteLoadingChange;
    onRouteErrorRef.current = onRouteError;
  });

  // 1. Dynamically resolve stop addresses using modern Places API (New) Place.searchByText
  // Uses temporary sessionStorage caching + ref deduplication to conserve quota.
  const unresolvedQueriesKey = useMemo(() => {
    const queries = Array.from(
      new Set(
        stops
          .filter((s) => !s.gpsLocation)
          .map((s) => s.addressQuery.trim())
          .filter((q) => q.length > 0 && !locations[q])
      )
    );
    return queries.join('||');
  }, [stops, locations]);

  useEffect(() => {
    if (!placesLib || !unresolvedQueriesKey) return;

    const pendingQueries = unresolvedQueriesKey
      .split('||')
      .filter((q) => q && !resolvedQueriesRef.current[q]);

    if (pendingQueries.length === 0) return;

    let cancelled = false;
    onResolvingChangeRef.current(true);

    const resolveBatch = async () => {
      const updates: Record<string, ResolvedLocation> = {};
      const toQueryApi: string[] = [];

      for (const query of pendingQueries) {
        const cached = readCachedLocation(query);
        if (cached) {
          resolvedQueriesRef.current[query] = true;
          updates[query] = cached;
        } else {
          toQueryApi.push(query);
        }
      }

      if (Object.keys(updates).length > 0 && !cancelled) {
        onLocationsUpdateRef.current(updates);
      }

      for (const query of toQueryApi) {
        if (cancelled) break;
        resolvedQueriesRef.current[query] = true;
        try {
          // Modern Places API (New) Text Search replaces deprecated Geocoder
          // https://developers.google.com/maps/documentation/javascript/place-search?utm_campaign=gmp_mcp_codeassist_v1_aistudio
          const { places } = await placesLib.Place.searchByText({
            textQuery: query,
            fields: ['displayName', 'location', 'formattedAddress'],
            maxResultCount: 1,
            language: 'en-IN',
            region: 'in',
          });

          if (cancelled) break;
          const top = places?.[0];
          if (top?.location) {
            const loc: ResolvedLocation = {
              lat: top.location.lat(),
              lng: top.location.lng(),
              placeId: top.id,
              formattedAddress: top.formattedAddress ?? undefined,
            };
            writeCachedLocation(query, loc);
            onLocationsUpdateRef.current({ [query]: loc });
          }
        } catch (err: unknown) {
          if (isQuotaError(err)) {
            dispatchQuotaExceeded();
            break;
          }
          // Latch failed address so identical renders never retry automatically
        }
      }

      if (!cancelled) {
        onResolvingChangeRef.current(false);
      }
    };

    void resolveBatch();

    return () => {
      cancelled = true;
    };
  }, [placesLib, unresolvedQueriesKey]);

  // 2. Fit map bounds smoothly when visible pins settle (unless a route polyline owns viewport)
  const visibleCoordKey = useMemo(() => {
    const pts: string[] = [];
    for (const s of stops) {
      const loc = resolveStopPosition(s, locations);
      if (loc) pts.push(`${loc.lat.toFixed(4)},${loc.lng.toFixed(4)}`);
    }
    if (mode === 'team' || stops.length === 0) {
      for (const row of subordinateRows) {
        if (row.latitude !== null && row.longitude !== null) {
          pts.push(`m:${row.latitude.toFixed(4)},${row.longitude.toFixed(4)}`);
        }
      }
    }
    if (userLocation) {
      pts.push(`u:${userLocation.lat.toFixed(4)},${userLocation.lng.toFixed(4)}`);
    }
    return `${mode}|${fitNonce}|${pts.join('|')}`;
  }, [mode, fitNonce, stops, locations, subordinateRows, userLocation]);

  useEffect(() => {
    if (!map || !coreLib || activeRoutePlan) return;
    if (lastFittedKeyRef.current === visibleCoordKey) return;

    const coords: LatLngPoint[] = [];
    for (const s of stops) {
      const loc = resolveStopPosition(s, locations);
      if (loc) coords.push({ lat: loc.lat, lng: loc.lng });
    }
    if (mode === 'team' || stops.length === 0) {
      for (const row of subordinateRows) {
        if (row.latitude !== null && row.longitude !== null) {
          coords.push({ lat: row.latitude, lng: row.longitude });
        }
      }
    }
    if (userLocation) coords.push(userLocation);
    if (coords.length === 0) return;

    lastFittedKeyRef.current = visibleCoordKey;

    if (coords.length === 1) {
      map.panTo(coords[0]);
      map.setZoom(14);
    } else {
      const bounds = new coreLib.LatLngBounds();
      for (const c of coords) {
        bounds.extend(c);
      }
      map.fitBounds(bounds, 56);
    }
  }, [
    map,
    coreLib,
    visibleCoordKey,
    activeRoutePlan,
    mode,
    stops,
    locations,
    subordinateRows,
    userLocation,
  ]);

  // 3. Pan cleanly when a stop is explicitly selected from the list
  useEffect(() => {
    if (!map || !selectedStopId) return;
    const target = stops.find((s) => s.id === selectedStopId);
    if (!target) return;
    const loc = resolveStopPosition(target, locations);
    if (!loc) return;
    map.panTo({ lat: loc.lat, lng: loc.lng });
    const currentZoom = map.getZoom() ?? 10;
    if (currentZoom < 12) {
      map.setZoom(12);
    }
  }, [map, selectedStopId, stops, locations]);

  // 3b. Pan cleanly when a subordinate is explicitly selected from the roster
  const selectedMemberCoordKey = useMemo(() => {
    if (!selectedMemberUid) return '';
    const match = subordinateRows.find((r) => r.user.uid === selectedMemberUid);
    if (!match || match.latitude === null || match.longitude === null) return '';
    return `${selectedMemberUid}:${match.latitude.toFixed(5)},${match.longitude.toFixed(5)}`;
  }, [selectedMemberUid, subordinateRows]);

  useEffect(() => {
    if (!map || !selectedMemberCoordKey) return;
    const match = subordinateRows.find((r) => r.user.uid === selectedMemberUid);
    if (!match || match.latitude === null || match.longitude === null) return;
    map.panTo({ lat: match.latitude, lng: match.longitude });
    const currentZoom = map.getZoom() ?? 11;
    if (currentZoom < 14) {
      map.setZoom(14);
    }
  }, [map, selectedMemberCoordKey, selectedMemberUid, subordinateRows]);

  // 4. Compute multi-stop driving route via modern Routes API (Route.computeRoutes)
  const routeRequestKey = useMemo(() => {
    if (!activeRoutePlan) return '';
    const o = serializeEndpoint(activeRoutePlan.origin);
    const d = serializeEndpoint(activeRoutePlan.destination);
    const mid = activeRoutePlan.intermediates.map(serializeEndpoint).join('|');
    return `${o}->${mid}->${d}`;
  }, [activeRoutePlan]);

  useEffect(() => {
    if (!routeRequestKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastRouteKeyRef.current = null;
      inFlightRouteRef.current = null;
      onRouteSummaryRef.current(null);
      onRouteErrorRef.current(null);
      onRouteLoadingChangeRef.current(false);
      return;
    }

    if (!routesLib || !map) {
      return;
    }

    if (lastRouteKeyRef.current === routeRequestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    const plan = activeRoutePlanRef.current;
    if (!plan) return;

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRouteRef.current?.key === routeRequestKey) {
      activePromise = inFlightRouteRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastRouteKeyRef.current = null;

      // Modern Routes API SDK wrapper (replaces legacy DirectionsService)
      // https://developers.google.com/maps/documentation/javascript/routes?utm_campaign=gmp_mcp_codeassist_v1_aistudio
      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: plan.origin,
        destination: plan.destination,
        ...(plan.intermediates.length > 0
          ? {
              intermediates: plan.intermediates.map((location) => ({
                location,
              })),
            }
          : {}),
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRouteRef.current = { key: routeRequestKey, promise: activePromise };
    }

    onRouteLoadingChangeRef.current(true);
    onRouteErrorRef.current(null);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRouteRef.current?.key === routeRequestKey) {
          inFlightRouteRef.current = null;
        }
        lastRouteKeyRef.current = routeRequestKey;
        onRouteLoadingChangeRef.current(false);

        const primaryRoute = routes?.[0];
        if (!primaryRoute) {
          onRouteSummaryRef.current(null);
          onRouteErrorRef.current('No drivable route found between these stops.');
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#2563eb',
            strokeOpacity: 0.9,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 48);
        }

        const currentPlan = activeRoutePlanRef.current;
        onRouteSummaryRef.current({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
          stopCount: 2 + (currentPlan?.intermediates.length ?? 0),
          label: currentPlan?.label ?? 'Driving Route',
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRouteRef.current?.key === routeRequestKey) {
          inFlightRouteRef.current = null;
        }
        lastRouteKeyRef.current = routeRequestKey;
        onRouteLoadingChangeRef.current(false);
        onRouteSummaryRef.current(null);
        if (isQuotaError(err)) {
          dispatchQuotaExceeded();
          onRouteErrorRef.current(
            'Google Maps quota reached. Route calculation is temporarily unavailable.'
          );
        } else {
          onRouteErrorRef.current(
            'Unable to calculate driving route for these addresses.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, routeRequestKey]);

  // Cleanup polylines on unmount
  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

interface LiveGoogleMapCanvasProps {
  mode: FieldMapMode;
  stops: FieldMapStop[];
  locations: Record<string, ResolvedLocation>;
  selectedStopId: string | null;
  subordinateRows: SalespersonLocationRow[];
  selectedMemberUid: string | null;
  todayIso?: string;
  fitNonce: number;
  userLocation: LatLngPoint | null;
  activeRoutePlan: ActiveRoutePlan | null;
  onSelectStop: (stopId: string | null) => void;
  onSelectMember: (uid: string | null) => void;
  onLocationsUpdate: (updates: Record<string, ResolvedLocation>) => void;
  onResolvingChange: (resolving: boolean) => void;
  onRouteSummary: (summary: RouteSummaryData | null) => void;
  onRouteLoadingChange: (loading: boolean) => void;
  onRouteError: (error: string | null) => void;
  onInspectDealer: (dealerId: string) => void;
  onInspectVisit: (visitId: string) => void;
  onScheduleVisit: (dealerId: string) => void;
  onDirectionsFromUser: (stop: FieldMapStop, position: ResolvedLocation) => void;
  onDirectionsToSubordinate: (name: string, position: LatLngPoint) => void;
  onInspectSubordinate?: (uid: string) => void;
}

function LiveGoogleMapCanvas({
  mode,
  stops,
  locations,
  selectedStopId,
  subordinateRows,
  selectedMemberUid,
  todayIso,
  fitNonce,
  userLocation,
  activeRoutePlan,
  onSelectStop,
  onSelectMember,
  onLocationsUpdate,
  onResolvingChange,
  onRouteSummary,
  onRouteLoadingChange,
  onRouteError,
  onInspectDealer,
  onInspectVisit,
  onScheduleVisit,
  onDirectionsFromUser,
  onDirectionsToSubordinate,
  onInspectSubordinate,
}: LiveGoogleMapCanvasProps) {
  const apiStatus = useApiLoadingStatus();

  if (
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <p className="text-sm font-medium text-slate-900">
          Unable to load Google Maps
        </p>
        <p className="mt-1 text-xs text-slate-500 max-w-sm">
          Check your network connection or Maps API key configuration and reload the page.
        </p>
      </div>
    );
  }

  return (
    <GoogleMap
      mapId="DEMO_MAP_ID"
      defaultCenter={DEFAULT_CENTER}
      defaultZoom={10}
      gestureHandling="greedy"
      streetViewControl={false}
      mapTypeControl={false}
      fullscreenControl={true}
      internalUsageAttributionIds={[GMP_ATTRIBUTION_ID]}
      style={{ width: '100%', height: '100%' }}
      onClick={() => {
        onSelectStop(null);
        onSelectMember(null);
      }}
    >
      <MapViewportAndRouting
        mode={mode}
        stops={stops}
        locations={locations}
        selectedStopId={selectedStopId}
        subordinateRows={subordinateRows}
        selectedMemberUid={selectedMemberUid}
        fitNonce={fitNonce}
        userLocation={userLocation}
        activeRoutePlan={activeRoutePlan}
        onLocationsUpdate={onLocationsUpdate}
        onResolvingChange={onResolvingChange}
        onRouteSummary={onRouteSummary}
        onRouteLoadingChange={onRouteLoadingChange}
        onRouteError={onRouteError}
      />

      {stops.map((stop) => {
        const pos = resolveStopPosition(stop, locations);
        if (!pos) return null;
        const distKm = userLocation
          ? haversineDistanceKm(userLocation, pos)
          : null;
        return (
          <StopMarker
            key={stop.id}
            stop={stop}
            position={pos}
            isSelected={selectedStopId === stop.id}
            hasUserLocation={Boolean(userLocation)}
            distanceFromUserKm={distKm}
            onSelect={(id) => {
              onSelectMember(null);
              onSelectStop(id);
            }}
            onCloseInfo={() => onSelectStop(null)}
            onInspectDealer={onInspectDealer}
            onInspectVisit={onInspectVisit}
            onScheduleVisit={onScheduleVisit}
            onDirectionsFromUser={onDirectionsFromUser}
          />
        );
      })}

      {subordinateRows.map((row) => {
        if (row.latitude === null || row.longitude === null) return null;
        const distKm = userLocation
          ? haversineDistanceKm(userLocation, {
              lat: row.latitude,
              lng: row.longitude,
            })
          : null;
        return (
          <SubordinateLocationMarker
            key={`member:${row.user.uid}`}
            row={row}
            todayIso={todayIso}
            isSelected={selectedMemberUid === row.user.uid}
            hasUserLocation={Boolean(userLocation)}
            distanceFromUserKm={distKm}
            onSelect={(uid) => {
              onSelectStop(null);
              onSelectMember(uid);
            }}
            onCloseInfo={() => onSelectMember(null)}
            onDirectionsFromUser={onDirectionsToSubordinate}
            onInspectSubordinate={onInspectSubordinate}
          />
        );
      })}

      {userLocation && (
        <AdvancedMarker
          position={userLocation}
          title="Your current GPS location"
          zIndex={40}
        >
          <div className="w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md" />
        </AdvancedMarker>
      )}
    </GoogleMap>
  );
}

export function FieldMapView({
  hqs,
  routes,
  dealers,
  todayVisits,
  allVisits,
  todayIso,
  currentUser,
  isAdmin = false,
  teamUsers = [],
  initialFocusStopId,
  onClearInitialFocus,
  onInspectDealer,
  onInspectVisit,
  onScheduleVisit,
  onInspectSubordinate,
}: FieldMapViewProps) {
  const canTrackTeam = useMemo(
    () => canAccessSubordinateLocations(currentUser, isAdmin),
    [currentUser, isAdmin]
  );

  const [mode, setMode] = useState<FieldMapMode>('today');
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    routes[0]?.id ?? ''
  );
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedMemberUid, setSelectedMemberUid] = useState<string | null>(null);
  const [showTeamOverlay, setShowTeamOverlay] = useState<boolean>(true);
  const [teamSearch, setTeamSearch] = useState('');
  const [teamHqFilter, setTeamHqFilter] = useState<string>('all');
  const [teamGpsFilter, setTeamGpsFilter] = useState<'all' | 'located' | 'missing'>('all');
  const [fitNonce, setFitNonce] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [locations, setLocations] = useState<Record<string, ResolvedLocation>>(
    {}
  );
  const [resolvingPins, setResolvingPins] = useState(false);

  const [userLocation, setUserLocation] = useState<LatLngPoint | null>(null);
  const [locatingUser, setLocatingUser] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const [activeRoutePlan, setActiveRoutePlan] =
    useState<ActiveRoutePlan | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummaryData | null>(
    null
  );
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Refresh relative location freshness timestamps every minute for supervisors
  useEffect(() => {
    if (!canTrackTeam) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [canTrackTeam]);

  // Reset mode if user role changes away from supervisor/admin
  useEffect(() => {
    if (!canTrackTeam && mode === 'team') {
      setMode('today');
      setSelectedMemberUid(null);
    }
  }, [canTrackTeam, mode]);

  // Sync selectedRouteId if routes load asynchronously
  useEffect(() => {
    if (!selectedRouteId && routes.length > 0) {
      setSelectedRouteId(routes[0].id);
    }
  }, [routes, selectedRouteId]);

  // Honor external focus requests (e.g. "Open on Map" from Dealer/Visit/Admin Live Locations)
  useEffect(() => {
    if (!initialFocusStopId) return;
    if (initialFocusStopId.startsWith('member:')) {
      if (canTrackTeam) {
        const uid = initialFocusStopId.slice('member:'.length);
        setMode('team');
        setSelectedStopId(null);
        setSelectedMemberUid(uid);
      }
    } else if (initialFocusStopId.startsWith('visit:')) {
      const inToday = todayVisits.some(
        (v) => `visit:${v.id}` === initialFocusStopId
      );
      if (inToday) {
        setMode('today');
        setSelectedStopId(initialFocusStopId);
      } else {
        setMode('all');
        setSelectedStopId(null);
      }
      setSelectedMemberUid(null);
    } else if (initialFocusStopId.startsWith('route:')) {
      const rtId = initialFocusStopId.slice('route:'.length);
      setMode('route');
      setSelectedRouteId(rtId);
      setSelectedStopId(null);
      setSelectedMemberUid(null);
    } else if (initialFocusStopId.startsWith('dealer:')) {
      setMode('all');
      setSelectedStopId(initialFocusStopId);
      setSelectedMemberUid(null);
    }
    setActiveRoutePlan(null);
    onClearInitialFocus?.();
  }, [initialFocusStopId, todayVisits, canTrackTeam, onClearInitialFocus]);

  const stops = useMemo(
    () =>
      buildFieldMapStops(mode, {
        hqs,
        routes,
        dealers,
        todayVisits,
        selectedRouteId,
      }),
    [mode, hqs, routes, dealers, todayVisits, selectedRouteId]
  );

  const allSubordinateRows = useMemo(
    () =>
      canTrackTeam
        ? buildSubordinateMapRows({
            currentUser,
            users: teamUsers,
            visits: allVisits ?? todayVisits,
            dealers,
            routes,
            isAdminOverride: isAdmin,
            nowMs,
          })
        : [],
    [canTrackTeam, currentUser, teamUsers, allVisits, todayVisits, dealers, routes, isAdmin, nowMs]
  );

  const filteredSubordinateRows = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return allSubordinateRows.filter((row) => {
      if (teamHqFilter !== 'all' && row.user.hqId !== teamHqFilter) return false;
      if (teamGpsFilter === 'located' && !row.hasLocation) return false;
      if (teamGpsFilter === 'missing' && row.hasLocation) return false;
      if (q) {
        const haystack = [
          row.user.displayName,
          row.user.email,
          row.user.hqName,
          formatRoleBadge(row.user.role),
          row.contextLabel,
          row.lastVisitDealerName ?? '',
          row.user.dailyRouteName ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allSubordinateRows, teamHqFilter, teamGpsFilter, teamSearch]);

  const totalSubordinateLocatedCount = useMemo(
    () => allSubordinateRows.filter((r) => r.hasLocation).length,
    [allSubordinateRows]
  );
  const liveSubordinateCount = useMemo(
    () => allSubordinateRows.filter((r) => r.freshness === 'live').length,
    [allSubordinateRows]
  );

  const visibleSubordinateMarkers = useMemo(() => {
    if (!canTrackTeam) return [];
    if (mode === 'team') {
      return filteredSubordinateRows.filter((r) => r.hasLocation);
    }
    if (!showTeamOverlay) return [];
    return allSubordinateRows.filter((r) => r.hasLocation);
  }, [canTrackTeam, mode, showTeamOverlay, filteredSubordinateRows, allSubordinateRows]);

  // Hydrate any cached coordinates synchronously on stops change
  useEffect(() => {
    const hydrated: Record<string, ResolvedLocation> = {};
    for (const stop of stops) {
      if (!stop.gpsLocation && !locations[stop.addressQuery]) {
        const cached = readCachedLocation(stop.addressQuery);
        if (cached) {
          hydrated[stop.addressQuery] = cached;
        }
      }
    }
    if (Object.keys(hydrated).length > 0) {
      setLocations((prev) => ({ ...prev, ...hydrated }));
    }
  }, [stops, locations]);

  const handleLocationsUpdate = useCallback(
    (updates: Record<string, ResolvedLocation>) => {
      setLocations((prev) => ({ ...prev, ...updates }));
    },
    []
  );

  const handleModeChange = (nextMode: FieldMapMode) => {
    setMode(nextMode);
    setSelectedStopId(null);
    setSelectedMemberUid(null);
    setActiveRoutePlan(null);
    setRouteError(null);
  };

  const handleLocateUser = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable on this device.');
      return;
    }
    setLocatingUser(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocatingUser(false);
      },
      (err) => {
        setLocatingUser(false);
        setGeoError(
          err.code === 1
            ? 'Location permission was declined.'
            : 'Unable to determine current GPS position.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleCalculateActiveRoute = () => {
    setRouteError(null);
    const routableStops = stops.slice(0, 10);
    if (routableStops.length < 2) {
      setRouteError('At least two stops are required to calculate a driving route.');
      return;
    }

    const toEndpoint = (stop: FieldMapStop): string | LatLngPoint => {
      const loc = resolveStopPosition(stop, locations);
      return loc ? { lat: loc.lat, lng: loc.lng } : stop.addressQuery;
    };

    const origin = toEndpoint(routableStops[0]);
    const destination = toEndpoint(routableStops[routableStops.length - 1]);
    const intermediates = routableStops.slice(1, -1).map(toEndpoint);
    const activeRouteObj = routes.find((r) => r.id === selectedRouteId);

    setActiveRoutePlan({
      origin,
      destination,
      intermediates,
      label:
        mode === 'today'
          ? "Today's Visit Route"
          : mode === 'route' && activeRouteObj
            ? `${activeRouteObj.code} · ${activeRouteObj.name}`
            : 'Selected Accounts Route',
    });
  };

  const handleDirectionsFromUser = useCallback(
    (stop: FieldMapStop, position: ResolvedLocation) => {
      if (!userLocation) return;
      setRouteError(null);
      setActiveRoutePlan({
        origin: userLocation,
        destination: { lat: position.lat, lng: position.lng },
        intermediates: [],
        label: `GPS to ${stop.name}`,
      });
    },
    [userLocation]
  );

  const handleDirectionsToSubordinate = useCallback(
    (name: string, position: LatLngPoint) => {
      if (!userLocation) return;
      setRouteError(null);
      setActiveRoutePlan({
        origin: userLocation,
        destination: position,
        intermediates: [],
        label: `GPS to ${name}`,
      });
    },
    [userLocation]
  );

  const resolvedCount = stops.filter((s) =>
    Boolean(resolveStopPosition(s, locations))
  ).length;
  const canCalculateRoute = stops.length >= 2 && mode !== 'all' && mode !== 'team';

  const modeTabs = useMemo<Array<{ id: FieldMapMode; label: string }>>(() => {
    const base: Array<{ id: FieldMapMode; label: string }> = [
      { id: 'today', label: `Today's Stops (${todayVisits.length})` },
      { id: 'route', label: 'By Route' },
      { id: 'all', label: `All Accounts (${dealers.length + hqs.length})` },
    ];
    if (canTrackTeam) {
      base.push({
        id: 'team',
        label: `Live Team (${totalSubordinateLocatedCount}/${allSubordinateRows.length})`,
      });
    }
    return base;
  }, [
    todayVisits.length,
    dealers.length,
    hqs.length,
    canTrackTeam,
    totalSubordinateLocatedCount,
    allSubordinateRows.length,
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Field Map
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {canTrackTeam
              ? 'Interactive dealer pins, live subordinate GPS positions, and multi-stop driving routes powered by Google Maps.'
              : 'Interactive dealer pins, HQ anchors, and multi-stop driving routes powered by Google Maps.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleLocateUser}
            disabled={locatingUser}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {locatingUser
                ? 'Locating...'
                : userLocation
                  ? 'Refresh GPS'
                  : 'Use My Location'}
            </span>
          </button>

          {mode === 'team' && visibleSubordinateMarkers.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedMemberUid(null);
                setActiveRoutePlan(null);
                setFitNonce((n) => n + 1);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fit All Pins</span>
            </button>
          )}

          {canCalculateRoute && (
            <button
              type="button"
              onClick={handleCalculateActiveRoute}
              disabled={routeLoading || !HAS_MAPS_KEY}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{routeLoading ? 'Calculating...' : 'Calculate Route'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter & Route Selector Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full"
          role="tablist"
          aria-label="Field map view mode"
        >
          {modeTabs.map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`field-map-tab-${tab.id}`}
                onClick={() => handleModeChange(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.id === 'team' && (
                  <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {mode === 'route' && (
            <select
              aria-label="Select field route to map"
              value={selectedRouteId}
              onChange={(e) => {
                setSelectedRouteId(e.target.value);
                setSelectedStopId(null);
                setActiveRoutePlan(null);
                setRouteError(null);
              }}
              className="px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            >
              {routes.length === 0 && <option value="">No routes available</option>}
              {routes.map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.code} — {rt.name} ({rt.visitDay})
                </option>
              ))}
            </select>
          )}

          {canTrackTeam && mode !== 'team' && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={showTeamOverlay}
                onChange={(e) => {
                  setShowTeamOverlay(e.target.checked);
                  if (!e.target.checked) setSelectedMemberUid(null);
                }}
                data-testid="field-map-show-team-toggle"
                className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
              />
              <span>
                Show Team GPS ({totalSubordinateLocatedCount})
              </span>
            </label>
          )}

          <p className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
            {mode === 'team' ? (
              <span>
                <strong className="font-semibold text-emerald-700">
                  {liveSubordinateCount}
                </strong>{' '}
                live (&le;30m) · {totalSubordinateLocatedCount}/{allSubordinateRows.length} located
              </span>
            ) : resolvingPins ? (
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                Locating pins ({resolvedCount}/{stops.length})
              </span>
            ) : (
              `${resolvedCount} of ${stops.length} stops mapped`
            )}
          </p>
        </div>
      </div>

      {geoError && (
        <div
          role="alert"
          className="px-4 py-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between gap-3"
        >
          <span>{geoError}</span>
          <button
            type="button"
            onClick={() => setGeoError(null)}
            aria-label="Dismiss location notice"
            className="text-amber-700 hover:text-amber-950"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {routeError && (
        <div
          role="alert"
          className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-3"
        >
          <span>{routeError}</span>
          <button
            type="button"
            onClick={() => setRouteError(null)}
            aria-label="Dismiss route error"
            className="text-red-600 hover:text-red-900"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Split Workspace: Left Manifest/Team Roster + Right Interactive Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Manifest / Live Team Roster Panel */}
        <section
          aria-label={mode === 'team' ? 'Subordinate live locations list' : 'Mapped stops list'}
          className="lg:col-span-4 border border-slate-200 rounded-xl bg-white flex flex-col max-h-[540px] lg:max-h-[620px] overflow-hidden"
        >
          {routeSummary && (
            <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900 truncate flex items-center gap-1.5">
                  <RouteIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                  <span className="truncate">{routeSummary.label}</span>
                </p>
                <button
                  type="button"
                  onClick={() => setActiveRoutePlan(null)}
                  className="text-xs text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              </div>
              <dl className="grid grid-cols-3 gap-2 pt-1 text-xs">
                <div>
                  <dt className="text-slate-500">Distance</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                    {formatDistanceMeters(routeSummary.distanceMeters)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Drive Time</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                    {formatDurationMillis(routeSummary.durationMillis)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Waypoints</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                    {routeSummary.stopCount}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {mode === 'team' ? (
            <>
              <div className="px-4 py-3 border-b border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-900">
                    {isAdmin ? 'Field Team Live Locations' : 'Subordinate Live Locations'}
                  </h2>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {filteredSubordinateRows.length}
                  </span>
                </div>

                {allSubordinateRows.length > 0 && (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={teamSearch}
                        onChange={(e) => setTeamSearch(e.target.value)}
                        placeholder="Search member, role, HQ, or beat..."
                        aria-label="Search subordinate live locations"
                        className="w-full pl-8 pr-2.5 py-1.5 text-xs text-slate-900 bg-slate-50/70 border border-slate-200 rounded-lg focus:bg-white focus:border-slate-500 focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="Filter subordinates by HQ"
                        value={teamHqFilter}
                        onChange={(e) => setTeamHqFilter(e.target.value)}
                        className="px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                      >
                        <option value="all">All HQs</option>
                        {hqs.map((hq) => (
                          <option key={hq.id} value={hq.id}>
                            {hq.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Filter subordinates by GPS status"
                        value={teamGpsFilter}
                        onChange={(e) =>
                          setTeamGpsFilter(
                            e.target.value as 'all' | 'located' | 'missing'
                          )
                        }
                        className="px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                      >
                        <option value="all">All ({allSubordinateRows.length})</option>
                        <option value="located">
                          With GPS ({totalSubordinateLocatedCount})
                        </option>
                        <option value="missing">
                          Awaiting ({Math.max(0, allSubordinateRows.length - totalSubordinateLocatedCount)})
                        </option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {allSubordinateRows.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <p className="text-sm font-medium text-slate-900">
                    {isAdmin ? 'No field salespeople yet' : 'No subordinates assigned yet'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 max-w-xs">
                    {isAdmin
                      ? 'Add MRs, ASMs, or ZSMs in the Admin Console to monitor their live field GPS positions here.'
                      : 'Once reporting MRs or ASMs are mapped under you, their live GPS locations will stream here automatically.'}
                  </p>
                </div>
              ) : filteredSubordinateRows.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <p className="text-sm font-medium text-slate-900">
                    No matching team members
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Adjust your search, HQ, or GPS status filter.
                  </p>
                </div>
              ) : (
                <ul
                  className="flex-1 overflow-y-auto divide-y divide-slate-100"
                  data-testid="map-subordinates-list"
                >
                  {filteredSubordinateRows.map((row) => {
                    const isSelected = selectedMemberUid === row.user.uid;
                    const roleBadge = formatRoleBadge(row.user.role);
                    const activeDailyRoute =
                      todayIso &&
                      row.user.dailyRouteDate === todayIso &&
                      row.user.dailyRouteName
                        ? row.user.dailyRouteName
                        : null;
                    const distKm =
                      userLocation &&
                      row.latitude !== null &&
                      row.longitude !== null
                        ? haversineDistanceKm(userLocation, {
                            lat: row.latitude,
                            lng: row.longitude,
                          })
                        : null;
                    const mapsUrl =
                      row.latitude !== null && row.longitude !== null
                        ? `https://www.google.com/maps/search/?api=1&query=${row.latitude.toFixed(
                            6
                          )},${row.longitude.toFixed(6)}`
                        : null;

                    return (
                      <li key={row.user.uid}>
                        <div
                          className={`px-4 py-3.5 transition-colors ${
                            isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={!row.hasLocation}
                            onClick={() => {
                              if (!row.hasLocation) return;
                              setSelectedStopId(null);
                              setSelectedMemberUid(row.user.uid);
                            }}
                            className={`w-full text-left flex items-start gap-3 ${
                              row.hasLocation ? 'cursor-pointer' : 'cursor-default'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`w-7 h-7 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                                isSelected
                                  ? 'bg-blue-600 text-white'
                                  : row.freshness === 'live'
                                    ? 'bg-emerald-600 text-white'
                                    : row.hasLocation
                                      ? 'bg-indigo-700 text-white'
                                      : 'bg-slate-100 text-slate-400 border border-slate-200'
                              }`}
                            >
                              {getInitials(row.user.displayName)}
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-sm font-medium text-slate-900 truncate">
                                  {row.user.displayName}
                                </span>
                                <span
                                  className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                                    row.freshness === 'live'
                                      ? 'text-emerald-700'
                                      : row.freshness === 'recent'
                                        ? 'text-slate-700'
                                        : 'text-slate-400'
                                  }`}
                                >
                                  {row.relativeTimeLabel}
                                </span>
                              </div>

                              <p className="mt-0.5 text-xs text-slate-500 truncate">
                                <span className="font-mono font-semibold text-slate-700">
                                  {roleBadge}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span>{row.user.hqName || 'Unassigned HQ'}</span>
                                {activeDailyRoute && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="text-slate-700">
                                      {activeDailyRoute}
                                    </span>
                                  </>
                                )}
                              </p>

                              {row.hasLocation &&
                              row.latitude !== null &&
                              row.longitude !== null ? (
                                <div className="mt-1 space-y-0.5">
                                  <p className="font-mono text-[11px] tabular-nums text-slate-600 truncate">
                                    {formatGpsCoords(row.latitude, row.longitude)}
                                    {row.accuracyMeters !== null
                                      ? ` · ±${row.accuracyMeters}m`
                                      : ''}
                                    {distKm !== null
                                      ? ` · ${distKm.toFixed(1)} km`
                                      : ''}
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {row.sourceLabel}
                                    {row.lastVisitDealerName
                                      ? ` · Last visit: ${row.lastVisitDealerName}${
                                          row.lastVisitDate
                                            ? ` (${formatShortDate(row.lastVisitDate)})`
                                            : ''
                                        }`
                                      : ''}
                                  </p>
                                </div>
                              ) : (
                                <p className="mt-1 text-[11px] text-slate-400">
                                  No GPS shared yet — updates automatically on share or check-in
                                </p>
                              )}
                            </div>
                          </button>

                          {mapsUrl && (
                            <div className="mt-2 pl-10 flex items-center gap-3 text-[11px]">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedStopId(null);
                                  setSelectedMemberUid(row.user.uid);
                                }}
                                className="font-medium text-slate-700 hover:text-slate-950"
                              >
                                Focus Pin
                              </button>
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-900"
                              >
                                <span>Google Maps</span>
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-900">
                  {mode === 'today'
                    ? 'Chronological Stop Sequence'
                    : mode === 'route'
                      ? 'Route HQ & Dealer Stops'
                      : 'Directory Locations'}
                </h2>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {stops.length}
                </span>
              </div>

              {stops.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                  <p className="text-sm font-medium text-slate-900">
                    No stops in this view
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {mode === 'today'
                      ? 'Schedule visits for today or switch to By Route to inspect your accounts.'
                      : 'Add dealers with street addresses or cities to plot them on the map.'}
                  </p>
                </div>
              ) : (
                <ul
                  className="flex-1 overflow-y-auto divide-y divide-slate-100"
                  data-testid="map-stops-list"
                >
                  {stops.map((stop) => {
                    const isSelected = selectedStopId === stop.id;
                    const resolved = resolveStopPosition(stop, locations);
                    const distKm =
                      userLocation && resolved
                        ? haversineDistanceKm(userLocation, resolved)
                        : null;

                    return (
                      <li key={stop.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMemberUid(null);
                            setSelectedStopId(stop.id);
                          }}
                          className={`w-full px-4 py-3.5 text-left transition-colors flex items-start gap-3 ${
                            isSelected
                              ? 'bg-slate-100/90'
                              : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`w-6 h-6 rounded-md font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                              stop.kind === 'hq'
                                ? 'bg-slate-900 text-white'
                                : isSelected
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {stop.kind === 'hq' ? (
                              <Building2 className="w-3.5 h-3.5" />
                            ) : (
                              stop.stopNumber ?? '•'
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-sm font-medium text-slate-900 truncate">
                                {stop.name}
                              </span>
                              {stop.scheduledTime && (
                                <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                                  {formatTime12h(stop.scheduledTime)}
                                </span>
                              )}
                            </div>

                            <p className="mt-0.5 text-xs text-slate-500 truncate">
                              {stop.subtitle}
                            </p>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                              <span className="truncate">{stop.addressQuery}</span>
                              {stop.gpsLocation && (
                                <span className="font-mono text-emerald-700 whitespace-nowrap">
                                  · GPS
                                </span>
                              )}
                              {stop.status && (
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                  <span aria-hidden="true">·</span>
                                  <StatusText status={stop.status} />
                                </span>
                              )}
                              {distKm !== null && (
                                <span className="font-mono text-slate-600 tabular-nums whitespace-nowrap">
                                  · {distKm.toFixed(1)} km
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </section>

        {/* Right Interactive Google Map Surface */}
        <div
          data-testid="field-map-container"
          className="lg:col-span-8 border border-slate-200 rounded-xl overflow-hidden bg-slate-50 h-[540px] lg:h-[620px] flex flex-col relative"
        >
          <div className="relative flex-1 min-h-0 w-full">
            {!HAS_MAPS_KEY ? (
              <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                <p className="text-sm font-medium text-slate-900">
                  Google Maps API key not configured
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-sm">
                  Configure <span className="font-mono">VITE_GOOGLE_MAPS_API_KEY</span> to render live dealer pins and driving routes.
                </p>
              </div>
            ) : (
              <LiveGoogleMapCanvas
                mode={mode}
                stops={stops}
                locations={locations}
                selectedStopId={selectedStopId}
                subordinateRows={visibleSubordinateMarkers}
                selectedMemberUid={selectedMemberUid}
                todayIso={todayIso}
                fitNonce={fitNonce}
                userLocation={userLocation}
                activeRoutePlan={activeRoutePlan}
                onSelectStop={setSelectedStopId}
                onSelectMember={setSelectedMemberUid}
                onLocationsUpdate={handleLocationsUpdate}
                onResolvingChange={setResolvingPins}
                onRouteSummary={setRouteSummary}
                onRouteLoadingChange={setRouteLoading}
                onRouteError={setRouteError}
                onInspectDealer={onInspectDealer}
                onInspectVisit={onInspectVisit}
                onScheduleVisit={onScheduleVisit}
                onDirectionsFromUser={handleDirectionsFromUser}
                onDirectionsToSubordinate={handleDirectionsToSubordinate}
                onInspectSubordinate={onInspectSubordinate}
              />
            )}

            {mode === 'team' && HAS_MAPS_KEY && visibleSubordinateMarkers.length === 0 && (
              <div className="pointer-events-none absolute inset-x-4 bottom-4 flex justify-center">
                <div className="px-4 py-2.5 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg shadow-sm text-xs text-slate-700 text-center">
                  No subordinate GPS pins available yet. Subordinates appear live once they tap{' '}
                  <strong className="font-semibold text-slate-900">Share GPS Location</strong>{' '}
                  or check in to a dealer visit.
                </div>
              </div>
            )}
          </div>

          {canTrackTeam && (mode === 'team' || showTeamOverlay) && (
            <div className="px-4 py-2 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
                  Live (&le;30m)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-700" aria-hidden="true" />
                  Recent (&le;24h)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-600" aria-hidden="true" />
                  Older (&gt;24h)
                </span>
              </div>
              <span>Subordinate GPS updates stream live</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
