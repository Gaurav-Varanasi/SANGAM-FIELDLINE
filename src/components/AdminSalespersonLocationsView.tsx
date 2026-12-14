import { useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  ExternalLink,
  LocateFixed,
  MapPin,
  Maximize2,
  Search,
} from 'lucide-react';
import { Dealer, HQ, Route, UserProfile, Visit } from '../types';
import {
  SalespersonLocationRow,
  buildSalespersonLocationRows,
  formatAuditTimestamp,
  formatGpsCoords,
  formatShortDate,
  formatTime12h,
  getInitials,
  isUserBlocked,
} from '../utils/visitLogic';
import { GMP_ATTRIBUTION_ID, LatLngPoint } from '../utils/mapsHelpers';

interface AdminSalespersonLocationsViewProps {
  users: UserProfile[];
  hqs: HQ[];
  routes: Route[];
  dealers: Dealer[];
  visits: Visit[];
  onInspectUserWorkspace: (userId: string) => void;
  onOpenOnFieldMap?: (userId: string) => void;
}

const DEFAULT_CENTER: LatLngPoint = { lat: 25.2809, lng: 82.9994 };
const HAS_MAPS_KEY = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
const ADMIN_LOCATIONS_MAP_ID = 'admin-salesperson-locations-map';

interface SalespersonMarkerProps {
  row: SalespersonLocationRow;
  isSelected: boolean;
  onSelect: (uid: string) => void;
  onCloseInfo: () => void;
  onInspectUserWorkspace: (uid: string) => void;
  onOpenOnFieldMap?: (uid: string) => void;
}

function SalespersonMarker({
  row,
  isSelected,
  onSelect,
  onCloseInfo,
  onInspectUserWorkspace,
  onOpenOnFieldMap,
}: SalespersonMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const pinStyle = useMemo(() => {
    const initials = getInitials(row.user.displayName);
    if (isSelected) {
      return {
        background: '#2563eb',
        borderColor: '#1d4ed8',
        glyphColor: '#ffffff',
        glyphText: initials,
      };
    }
    if (row.freshness === 'live') {
      return {
        background: '#059669',
        borderColor: '#047857',
        glyphColor: '#ffffff',
        glyphText: initials,
      };
    }
    if (row.freshness === 'recent') {
      return {
        background: '#0f172a',
        borderColor: '#020617',
        glyphColor: '#ffffff',
        glyphText: initials,
      };
    }
    return {
      background: '#64748b',
      borderColor: '#475569',
      glyphColor: '#ffffff',
      glyphText: initials,
    };
  }, [isSelected, row.freshness, row.user.displayName]);

  if (row.latitude === null || row.longitude === null) return null;

  const position: LatLngPoint = { lat: row.latitude, lng: row.longitude };
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${row.latitude.toFixed(
    6
  )},${row.longitude.toFixed(6)}`;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={`${row.user.displayName} (${row.relativeTimeLabel})`}
        zIndex={isSelected ? 50 : row.freshness === 'live' ? 30 : 10}
        onClick={() => onSelect(row.user.uid)}
      >
        <Pin
          background={pinStyle.background}
          borderColor={pinStyle.borderColor}
          glyphColor={pinStyle.glyphColor}
          glyphText={pinStyle.glyphText}
          scale={isSelected ? 1.15 : 1}
        />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseInfo} maxWidth={280}>
          <div className="p-1 text-slate-900 space-y-2">
            <div>
              <p className="text-sm font-semibold text-slate-900 leading-snug">
                {row.user.displayName}
              </p>
              <p className="text-xs text-slate-500">
                {row.user.hqName || 'Unassigned HQ'} · {row.assignedRouteCount}{' '}
                {row.assignedRouteCount === 1 ? 'route' : 'routes'}
              </p>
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
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-100">
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-900 hover:text-blue-700 underline underline-offset-2"
              >
                <span>Open in Maps</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
              {onOpenOnFieldMap && (
                <button
                  type="button"
                  onClick={() => onOpenOnFieldMap(row.user.uid)}
                  className="text-xs font-medium text-slate-700 hover:text-slate-950"
                >
                  Field Map
                </button>
              )}
              <button
                type="button"
                onClick={() => onInspectUserWorkspace(row.user.uid)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Inspect Workspace
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface MapViewportControllerProps {
  pointsKey: string;
  selectedPointKey: string;
  fitNonce: number;
  points: LatLngPoint[];
  selectedPoint: LatLngPoint | null;
}

function MapViewportController({
  pointsKey,
  selectedPointKey,
  fitNonce,
  points,
  selectedPoint,
}: MapViewportControllerProps) {
  const map = useMap(ADMIN_LOCATIONS_MAP_ID);
  const pointsRef = useRef<LatLngPoint[]>(points);
  const selectedRef = useRef<LatLngPoint | null>(selectedPoint);
  const lastFitRef = useRef<string>('');

  pointsRef.current = points;
  selectedRef.current = selectedPoint;

  useEffect(() => {
    if (!map || !selectedPointKey || !selectedRef.current) return;
    map.panTo(selectedRef.current);
    const currentZoom = map.getZoom() ?? 11;
    if (currentZoom < 14) {
      map.setZoom(14);
    }
  }, [map, selectedPointKey]);

  useEffect(() => {
    if (!map) return;
    const key = `${pointsKey}|${fitNonce}`;
    if (lastFitRef.current === key) return;
    lastFitRef.current = key;

    const currentPoints = pointsRef.current;
    if (currentPoints.length === 0) return;

    if (currentPoints.length === 1) {
      map.panTo(currentPoints[0]);
      map.setZoom(14);
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    for (const pt of currentPoints) {
      bounds.extend(pt);
    }
    map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
  }, [map, pointsKey, fitNonce]);

  return null;
}

export function AdminSalespersonLocationsView({
  users,
  hqs,
  routes,
  dealers,
  visits,
  onInspectUserWorkspace,
  onOpenOnFieldMap,
}: AdminSalespersonLocationsViewProps) {
  const apiStatus = useApiLoadingStatus();
  const [search, setSearch] = useState('');
  const [hqFilter, setHqFilter] = useState<string>('all');
  const [gpsFilter, setGpsFilter] = useState<'all' | 'located' | 'missing'>('all');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [fitNonce, setFitNonce] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const allRows = useMemo(
    () => buildSalespersonLocationRows(users, visits, dealers, routes, nowMs),
    [users, visits, dealers, routes, nowMs]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (hqFilter !== 'all' && row.user.hqId !== hqFilter) return false;
      if (gpsFilter === 'located' && !row.hasLocation) return false;
      if (gpsFilter === 'missing' && row.hasLocation) return false;
      if (q) {
        const haystack = [
          row.user.displayName,
          row.user.email,
          row.user.hqName,
          row.contextLabel,
          row.lastVisitDealerName ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, hqFilter, gpsFilter, search]);

  const locatedRows = useMemo(
    () => filteredRows.filter((r) => r.hasLocation),
    [filteredRows]
  );

  const totalLocatedCount = useMemo(
    () => allRows.filter((r) => r.hasLocation).length,
    [allRows]
  );
  const liveCount = useMemo(
    () => allRows.filter((r) => r.freshness === 'live').length,
    [allRows]
  );

  const selectedRow = useMemo(
    () => locatedRows.find((r) => r.user.uid === selectedUid) ?? null,
    [locatedRows, selectedUid]
  );

  const mapPoints = useMemo<LatLngPoint[]>(
    () =>
      locatedRows
        .filter((r) => r.latitude !== null && r.longitude !== null)
        .map((r) => ({ lat: r.latitude as number, lng: r.longitude as number })),
    [locatedRows]
  );

  const pointsKey = useMemo(
    () =>
      mapPoints
        .map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`)
        .join(';'),
    [mapPoints]
  );

  const selectedPoint = useMemo<LatLngPoint | null>(
    () =>
      selectedRow &&
      selectedRow.latitude !== null &&
      selectedRow.longitude !== null
        ? { lat: selectedRow.latitude, lng: selectedRow.longitude }
        : null,
    [selectedRow]
  );

  const selectedPointKey = selectedPoint
    ? `${selectedUid}:${selectedPoint.lat.toFixed(5)},${selectedPoint.lng.toFixed(5)}`
    : '';

  const mapsReady =
    HAS_MAPS_KEY && apiStatus !== APILoadingStatus.FAILED && apiStatus !== APILoadingStatus.AUTH_FAILURE;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-900">
            Salesperson Last Known Locations
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Live GPS coordinates shared by salespeople from the field or during visit check-ins.
            Updates stream automatically from Firestore.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums shrink-0">
          <span>
            <strong className="font-mono font-semibold text-slate-900">
              {totalLocatedCount}
            </strong>{' '}
            / {allRows.length} located
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span>
            <strong className="font-mono font-semibold text-emerald-700">
              {liveCount}
            </strong>{' '}
            within 30m
          </span>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search salesperson, email, HQ, or dealer check-in..."
            aria-label="Search salesperson locations"
            className="w-full pl-9 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Filter salespeople by HQ"
            value={hqFilter}
            onChange={(e) => setHqFilter(e.target.value)}
            className="px-3 py-2 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
          >
            <option value="all">All HQs</option>
            {hqs.map((hq) => (
              <option key={hq.id} value={hq.id}>
                {hq.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter salespeople by GPS status"
            value={gpsFilter}
            onChange={(e) =>
              setGpsFilter(e.target.value as 'all' | 'located' | 'missing')
            }
            className="px-3 py-2 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
          >
            <option value="all">All Salespeople ({allRows.length})</option>
            <option value="located">With GPS ({totalLocatedCount})</option>
            <option value="missing">
              Awaiting GPS ({Math.max(0, allRows.length - totalLocatedCount)})
            </option>
          </select>

          {locatedRows.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedUid(null);
                setFitNonce((n) => n + 1);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 transition-colors whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fit All Pins</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Google Map */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
        {mapsReady ? (
          <div className="relative h-[400px] lg:h-[440px] w-full">
            <GoogleMap
              id={ADMIN_LOCATIONS_MAP_ID}
              mapId="DEMO_MAP_ID"
              defaultCenter={mapPoints[0] ?? DEFAULT_CENTER}
              defaultZoom={mapPoints.length > 0 ? 12 : 11}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={[GMP_ATTRIBUTION_ID]}
              onClick={() => setSelectedUid(null)}
              className="w-full h-full"
            >
              <MapViewportController
                pointsKey={pointsKey}
                selectedPointKey={selectedPointKey}
                fitNonce={fitNonce}
                points={mapPoints}
                selectedPoint={selectedPoint}
              />
              {locatedRows.map((row) => (
                <SalespersonMarker
                  key={row.user.uid}
                  row={row}
                  isSelected={selectedUid === row.user.uid}
                  onSelect={(uid) => setSelectedUid(uid)}
                  onCloseInfo={() => setSelectedUid(null)}
                  onInspectUserWorkspace={onInspectUserWorkspace}
                  onOpenOnFieldMap={onOpenOnFieldMap}
                />
              ))}
            </GoogleMap>

            {locatedRows.length === 0 && (
              <div className="pointer-events-none absolute inset-x-4 bottom-4 flex justify-center">
                <div className="px-4 py-2.5 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg shadow-sm text-xs text-slate-700">
                  No salespeople have shared a GPS pin yet. Salespeople can tap{' '}
                  <strong className="font-semibold text-slate-900">Share GPS Location</strong>{' '}
                  in their sidebar or check in to a dealer visit.
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="h-[240px] flex flex-col items-center justify-center p-6 text-center">
            <MapPin className="w-5 h-5 text-slate-400 mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-800">
              Interactive map preview unavailable
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md">
              You can still view exact GPS coordinates and open each salesperson&apos;s last
              known position directly in Google Maps from the table below.
            </p>
          </div>
        )}

        <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
              Active (&le; 30m)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-900" aria-hidden="true" />
              Recent (&le; 24h)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-500" aria-hidden="true" />
              Older (&gt; 24h)
            </span>
          </div>
          <span>Click any pin or table row to focus and inspect coordinates.</span>
        </div>
      </div>

      {/* Salesperson Roster Table */}
      {filteredRows.length === 0 ? (
        <div className="py-12 text-center border border-slate-200 rounded-xl">
          <p className="text-sm font-medium text-slate-700">
            No salespeople match the current filter.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Add salespeople in the Users &amp; Roles tab or clear your search filter.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table
            className="w-full text-left border-collapse"
            data-testid="admin-salesperson-locations-table"
          >
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pr-4 font-medium">Salesperson</th>
                <th className="py-3 px-4 font-medium">Last Known GPS</th>
                <th className="py-3 px-4 font-medium">Last Updated</th>
                <th className="py-3 px-4 font-medium">Latest Field Visit</th>
                <th className="py-3 pl-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => {
                const blocked = isUserBlocked(row.user);
                const isSelected = selectedUid === row.user.uid;
                const mapsUrl =
                  row.latitude !== null && row.longitude !== null
                    ? `https://www.google.com/maps/search/?api=1&query=${row.latitude.toFixed(
                        6
                      )},${row.longitude.toFixed(6)}`
                    : null;

                return (
                  <tr
                    key={row.user.uid}
                    onClick={() => {
                      if (row.hasLocation) {
                        setSelectedUid(row.user.uid);
                      }
                    }}
                    className={`transition-colors ${
                      row.hasLocation ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'bg-blue-50/50'
                        : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3.5 pr-4 align-top">
                      <div className="flex items-start gap-2.5">
                        <div
                          aria-hidden="true"
                          className={`w-7 h-7 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                            row.freshness === 'live'
                              ? 'bg-emerald-600 text-white'
                              : row.hasLocation
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {getInitials(row.user.displayName)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {row.user.displayName}
                            {blocked && (
                              <span className="ml-2 text-xs font-medium text-red-600">
                                Blocked
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {row.user.hqName || 'Unassigned HQ'} · {row.assignedRouteCount}{' '}
                            {row.assignedRouteCount === 1 ? 'route' : 'routes'}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      {row.hasLocation &&
                      row.latitude !== null &&
                      row.longitude !== null ? (
                        <div>
                          <p className="font-mono text-xs tabular-nums text-slate-900">
                            {formatGpsCoords(row.latitude, row.longitude)}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {row.sourceLabel}
                            {row.accuracyMeters !== null
                              ? ` · ±${row.accuracyMeters}m`
                              : ''}
                          </p>
                          {row.contextLabel && (
                            <p className="mt-0.5 text-xs text-slate-600 line-clamp-1">
                              {row.contextLabel}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">
                          No GPS shared yet
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <p
                        className={`text-xs font-medium ${
                          row.freshness === 'live'
                            ? 'text-emerald-700'
                            : row.freshness === 'recent'
                              ? 'text-slate-900'
                              : 'text-slate-500'
                        }`}
                      >
                        {row.relativeTimeLabel}
                      </p>
                      {row.updatedAtIso && (
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {formatAuditTimestamp(row.updatedAtIso)}
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      {row.lastVisitDealerName ? (
                        <div>
                          <p className="text-xs font-medium text-slate-900">
                            {row.lastVisitDealerName}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            {row.lastVisitDealerCity ? `${row.lastVisitDealerCity} · ` : ''}
                            {row.lastVisitDate ? formatShortDate(row.lastVisitDate) : ''}
                            {row.lastVisitTime ? `, ${formatTime12h(row.lastVisitTime)}` : ''}
                            {row.lastVisitStatus ? ` (${row.lastVisitStatus})` : ''}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">No field visits logged</p>
                      )}
                    </td>

                    <td
                      className="py-3.5 pl-4 align-top text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-3">
                        {row.hasLocation && (
                          <button
                            type="button"
                            onClick={() => setSelectedUid(row.user.uid)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-900 hover:text-blue-700 transition-colors"
                          >
                            <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Focus</span>
                          </button>
                        )}
                        {mapsUrl && (
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
                          >
                            <span>Maps</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                        {row.hasLocation && onOpenOnFieldMap && (
                          <button
                            type="button"
                            onClick={() => onOpenOnFieldMap(row.user.uid)}
                            className="text-xs font-medium text-slate-700 hover:text-slate-950 transition-colors"
                          >
                            Field Map
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onInspectUserWorkspace(row.user.uid)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
                        >
                          Inspect
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
