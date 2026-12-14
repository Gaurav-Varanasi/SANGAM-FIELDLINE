import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Check, Route as RouteIcon, Search, X } from 'lucide-react';
import { Dealer, Route, UserProfile } from '../types';
import {
  getRecommendedDailyRoute,
  getWeekdayNameFromIso,
} from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';

interface DailyRouteModalProps {
  open: boolean;
  todayIso: string;
  salespersonName: string;
  hqName: string;
  currentUserId?: string;
  users?: UserProfile[];
  routes: Route[];
  dealers: Dealer[];
  activeRouteId: string | null;
  isFirstLoginPrompt: boolean;
  saving: boolean;
  onConfirm: (route: Route) => Promise<void> | void;
  onClear?: () => Promise<void> | void;
  onDismiss: () => void;
}

function formatReadableDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const [y, m, d] = parts;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function DailyRouteModal({
  open,
  todayIso,
  salespersonName,
  hqName,
  currentUserId,
  users = [],
  routes,
  dealers,
  activeRouteId,
  isFirstLoginPrompt,
  saving,
  onConfirm,
  onClear,
  onDismiss,
}: DailyRouteModalProps) {
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');

  useEffect(() => {
    if (!open) return;
    setSearchQuery('');
    setOwnerFilter('all');
    if (activeRouteId && routes.some((r) => r.id === activeRouteId)) {
      setSelectedRouteId(activeRouteId);
      return;
    }
    const recommended = getRecommendedDailyRoute(routes, todayIso);
    setSelectedRouteId(recommended?.id ?? routes[0]?.id ?? '');
  }, [open, activeRouteId, routes, todayIso]);

  const usersById = useMemo(
    () => new Map(users.map((u) => [u.uid, u])),
    [users]
  );

  const hasSubordinateRoutes = useMemo(
    () =>
      Boolean(
        currentUserId &&
          routes.some(
            (r) =>
              (r.assignedUserId && r.assignedUserId !== currentUserId) ||
              (r.ownerId && r.ownerId !== currentUserId)
          )
      ),
    [currentUserId, routes]
  );

  const assigneeOptions = useMemo(() => {
    const map = new Map<string, { uid: string; label: string; count: number; isSelf: boolean }>();
    for (const route of routes) {
      const uid = route.assignedUserId || route.ownerId;
      if (!uid) continue;
      const existing = map.get(uid);
      if (existing) {
        existing.count += 1;
        continue;
      }
      const user = usersById.get(uid);
      const isSelf = Boolean(currentUserId && uid === currentUserId);
      const name = user?.displayName || route.assignedUserName || 'Team Member';
      const roleTag = user ? `[${formatRoleBadge(user.role)}] ` : '';
      map.set(uid, {
        uid,
        label: isSelf ? `${roleTag}${name} (You)` : `${roleTag}${name}`,
        count: 1,
        isSelf,
      });
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
  }, [routes, usersById, currentUserId]);

  const filteredRoutes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return routes.filter((route) => {
      const routeOwnerUid = route.assignedUserId || route.ownerId;
      if (ownerFilter !== 'all' && routeOwnerUid !== ownerFilter) {
        return false;
      }
      if (!q) return true;
      return (
        route.code.toLowerCase().includes(q) ||
        route.name.toLowerCase().includes(q) ||
        route.hqName.toLowerCase().includes(q) ||
        route.assignedUserName.toLowerCase().includes(q) ||
        route.visitDay.toLowerCase().includes(q)
      );
    });
  }, [routes, ownerFilter, searchQuery]);

  if (!open) return null;

  const todayWeekday = getWeekdayNameFromIso(todayIso).toLowerCase();
  const selectedRoute = routes.find((r) => r.id === selectedRouteId) ?? null;

  const dealerCountByRoute = new Map<string, number>();
  for (const dealer of dealers) {
    if (!dealer.routeId) continue;
    dealerCountByRoute.set(
      dealer.routeId,
      (dealerCountByRoute.get(dealer.routeId) ?? 0) + 1
    );
  }

  const showFilterBar = hasSubordinateRoutes || routes.length > 5;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedRoute || saving) return;
    await onConfirm(selectedRoute);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-route-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
        onClick={saving ? undefined : onDismiss}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <RouteIcon className="w-3.5 h-3.5 text-slate-700" aria-hidden="true" />
              <span>{formatReadableDate(todayIso)}</span>
              {hqName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{hqName}</span>
                </>
              )}
            </div>
            <h2
              id="daily-route-modal-title"
              className="mt-1 text-base font-semibold text-slate-900"
            >
              {isFirstLoginPrompt
                ? `Welcome, ${salespersonName.split(' ')[0] || 'Salesperson'} — select today's route`
                : "Select Today's Visit Route"}
            </h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              {hasSubordinateRoutes ? (
                <>
                  Choose a route mapped to yourself or a reporting subordinate. Your
                  dealer list in{' '}
                  <span className="font-medium text-slate-700">Log Visit</span> will
                  automatically filter to dealers on this route.
                </>
              ) : (
                <>
                  Choose the field route you are working today. Your dealer list in{' '}
                  <span className="font-medium text-slate-700">Log Visit</span> will
                  automatically filter to dealers on this route.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onDismiss}
            aria-label="Close daily route dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-col min-h-0 flex-1"
        >
          {showFilterBar && routes.length > 0 && (
            <div className="px-6 pt-3 pb-2 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search route or member..."
                  aria-label="Search routes"
                  className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
              {assigneeOptions.length > 1 && (
                <select
                  value={ownerFilter}
                  onChange={(e) => setOwnerFilter(e.target.value)}
                  aria-label="Filter routes by team member"
                  className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  <option value="all">All Team Routes ({routes.length})</option>
                  {assigneeOptions.map((opt) => (
                    <option key={opt.uid} value={opt.uid}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="overflow-y-auto px-6 py-4 space-y-2.5">
            {routes.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No routes are assigned to your account or reporting team yet. Contact
                your Admin to assign field routes.
              </div>
            ) : filteredRoutes.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No routes match your current filter.
              </div>
            ) : (
              <div
                role="radiogroup"
                aria-label="Assigned field routes"
                className="space-y-2"
              >
                {filteredRoutes.map((route) => {
                  const isSelected = route.id === selectedRouteId;
                  const count = dealerCountByRoute.get(route.id) ?? 0;
                  const isScheduledToday =
                    todayWeekday !== '' &&
                    route.visitDay.trim().toLowerCase() === todayWeekday;
                  const routeOwnerUid = route.assignedUserId || route.ownerId;
                  const isSubordinateRoute = Boolean(
                    currentUserId && routeOwnerUid && routeOwnerUid !== currentUserId
                  );
                  const assigneeUser = routeOwnerUid
                    ? usersById.get(routeOwnerUid)
                    : undefined;
                  const assigneeLabel = assigneeUser
                    ? `${assigneeUser.displayName} (${formatRoleBadge(assigneeUser.role)})`
                    : route.assignedUserName;

                  return (
                    <button
                      key={route.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setSelectedRouteId(route.id)}
                      className={`w-full text-left px-4 py-3 rounded-lg border transition-colors flex items-start justify-between gap-3 ${
                        isSelected
                          ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900/10'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-xs font-semibold text-slate-600">
                            {route.code}
                          </span>
                          <span className="text-sm font-medium text-slate-900">
                            {route.name}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          {isSubordinateRoute && assigneeLabel && (
                            <>
                              <span className="font-medium text-slate-700">
                                {assigneeLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span className="tabular-nums">
                            {count} {count === 1 ? 'dealer' : 'dealers'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{route.visitDay}</span>
                          {route.hqName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{route.hqName}</span>
                            </>
                          )}
                          {isScheduledToday && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-emerald-700">
                                Scheduled today
                              </span>
                            </>
                          )}
                          {route.status === 'Paused' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-amber-700">Paused</span>
                            </>
                          )}
                        </div>
                      </div>

                      <span
                        aria-hidden="true"
                        className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 rounded-b-xl">
            <div>
              {activeRouteId && onClear && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void onClear()}
                  className="text-xs font-medium text-slate-500 hover:text-red-600 disabled:opacity-50 transition-colors"
                >
                  Clear Today&apos;s Route
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onDismiss}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg disabled:opacity-50"
              >
                {isFirstLoginPrompt ? 'Skip for now' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={!selectedRoute || saving}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors"
              >
                {saving
                  ? 'Saving...'
                  : isFirstLoginPrompt
                    ? "Start Today's Route"
                    : "Save Today's Route"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
