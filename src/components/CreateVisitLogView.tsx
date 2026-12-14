import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardPlus,
  Search,
} from 'lucide-react';
import {
  Dealer,
  Route,
  UserProfile,
  Visit,
  VisitPurpose,
  VisitStatus,
} from '../types';
import {
  BulkVisitBatchItem,
  BulkVisitPerDealerOverride,
  buildBulkVisitDealerRows,
  buildBulkVisitPlan,
  getBulkVisitRouteOptions,
} from '../utils/bulkVisitLog';
import { formatRoleBadge } from '../utils/roleHierarchy';
import { FIELD_LIMITS } from '../utils/visitLogic';

interface CreateVisitLogViewProps {
  todayIso: string;
  currentUser: UserProfile;
  isAdmin: boolean;
  schedulableUsers: UserProfile[];
  routes: Route[];
  dealers: Dealer[];
  visits: Visit[];
  activeDailyRoute?: Route | null;
  onCreateBulkVisits: (items: BulkVisitBatchItem[]) => Promise<{
    createdCount: number;
  }>;
  onNavigateToVisits: () => void;
}

const BULK_PURPOSES: VisitPurpose[] = [
  'Order Collection',
  'Quarterly Review',
  'Stock Audit',
  'New Lineup Pitch',
  'Display Inspection',
  'Payment Follow-up',
];

const BULK_STATUSES: VisitStatus[] = ['Scheduled', 'In Progress', 'Completed'];

export function CreateVisitLogView({
  todayIso,
  currentUser,
  isAdmin,
  schedulableUsers,
  routes,
  dealers,
  visits,
  activeDailyRoute = null,
  onCreateBulkVisits,
  onNavigateToVisits,
}: CreateVisitLogViewProps) {
  const canAssignOthers = schedulableUsers.length > 1;
  const usersById = useMemo(
    () => new Map(schedulableUsers.map((u) => [u.uid, u])),
    [schedulableUsers]
  );
  const dealersById = useMemo(
    () => new Map(dealers.map((d) => [d.id, d])),
    [dealers]
  );

  const [date, setDate] = useState(todayIso);
  const [assigneeUid, setAssigneeUid] = useState<string>(
    currentUser.uid || schedulableUsers[0]?.uid || ''
  );
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    activeDailyRoute?.id ?? 'all'
  );
  const [defaultPurpose, setDefaultPurpose] =
    useState<VisitPurpose>('Order Collection');
  const [defaultStatus, setDefaultStatus] = useState<VisitStatus>('Scheduled');
  const [sharedNotes, setSharedNotes] = useState('');
  const [search, setSearch] = useState('');
  const [unscheduledOnly, setUnscheduledOnly] = useState(false);
  const [skipAlreadyScheduled, setSkipAlreadyScheduled] = useState(true);
  const [selectedDealerIds, setSelectedDealerIds] = useState<Set<string>>(
    () => new Set()
  );
  const [overrides, setOverrides] = useState<
    Record<string, BulkVisitPerDealerOverride>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    createdCount: number;
    skippedCount: number;
    assigneeName: string;
    date: string;
    routeLabel: string;
  } | null>(null);

  // Keep assignee valid if user roster changes
  useEffect(() => {
    if (!assigneeUid || !usersById.has(assigneeUid)) {
      setAssigneeUid(currentUser.uid || schedulableUsers[0]?.uid || '');
    }
  }, [assigneeUid, currentUser.uid, schedulableUsers, usersById]);

  const selectedAssignee = usersById.get(assigneeUid) ?? currentUser;

  const { assigneeRoutes, otherRoutes, allOptions: routeOptions } = useMemo(
    () =>
      getBulkVisitRouteOptions({
        routes,
        assigneeUid,
        assigneeProfile: selectedAssignee,
        showAllAccessibleRoutes: true,
      }),
    [routes, assigneeUid, selectedAssignee]
  );

  const assigneeRouteIdSet = useMemo(
    () => new Set(assigneeRoutes.map((r) => r.id)),
    [assigneeRoutes]
  );

  // Keep selected route valid if routes list updates
  useEffect(() => {
    if (
      selectedRouteId !== 'all' &&
      selectedRouteId !== 'unassigned' &&
      !routeOptions.some((r) => r.id === selectedRouteId)
    ) {
      setSelectedRouteId(assigneeRoutes[0]?.id ?? 'all');
    }
  }, [selectedRouteId, routeOptions, assigneeRoutes]);

  const unassignedDealerCount = useMemo(
    () => dealers.filter((d) => !d.routeId).length,
    [dealers]
  );

  const allRouteRows = useMemo(
    () =>
      buildBulkVisitDealerRows({
        dealers,
        routes,
        visits,
        date,
        assigneeUid,
        routeId: selectedRouteId,
        search: '',
        unscheduledOnly: false,
      }),
    [dealers, routes, visits, date, assigneeUid, selectedRouteId]
  );

  const visibleRows = useMemo(
    () =>
      buildBulkVisitDealerRows({
        dealers,
        routes,
        visits,
        date,
        assigneeUid,
        routeId: selectedRouteId,
        search,
        unscheduledOnly,
      }),
    [
      dealers,
      routes,
      visits,
      date,
      assigneeUid,
      selectedRouteId,
      search,
      unscheduledOnly,
    ]
  );

  const existingVisitDealerIdsOnDate = useMemo(() => {
    const set = new Set<string>();
    for (const row of allRouteRows) {
      if (row.isAlreadyScheduledOnDate) {
        set.add(row.dealer.id);
      }
    }
    return set;
  }, [allRouteRows]);

  const visibleDealerIds = useMemo(
    () => visibleRows.map((r) => r.dealer.id),
    [visibleRows]
  );

  const selectedInVisibleCount = useMemo(
    () => visibleDealerIds.filter((id) => selectedDealerIds.has(id)).length,
    [visibleDealerIds, selectedDealerIds]
  );

  const alreadyScheduledInRouteCount = useMemo(
    () => allRouteRows.filter((r) => r.isAlreadyScheduledOnDate).length,
    [allRouteRows]
  );

  const effectiveSelectedCount = useMemo(() => {
    let count = 0;
    for (const id of selectedDealerIds) {
      if (!dealersById.has(id)) continue;
      if (skipAlreadyScheduled && existingVisitDealerIdsOnDate.has(id)) continue;
      count += 1;
    }
    return count;
  }, [
    selectedDealerIds,
    dealersById,
    skipAlreadyScheduled,
    existingVisitDealerIdsOnDate,
  ]);

  const allVisibleChecked =
    visibleRows.length > 0 && selectedInVisibleCount === visibleRows.length;

  const selectedRouteObj =
    selectedRouteId !== 'all' && selectedRouteId !== 'unassigned'
      ? routes.find((r) => r.id === selectedRouteId) ?? null
      : null;

  const handleAssigneeChange = (nextUid: string) => {
    setAssigneeUid(nextUid);
    setFormError(null);
    setLastResult(null);
    const nextProfile = usersById.get(nextUid);
    const { assigneeRoutes: nextRoutes } = getBulkVisitRouteOptions({
      routes,
      assigneeUid: nextUid,
      assigneeProfile: nextProfile,
      showAllAccessibleRoutes: true,
    });
    if (nextRoutes.length > 0) {
      setSelectedRouteId(nextRoutes[0].id);
    } else {
      setSelectedRouteId('all');
    }
    setSelectedDealerIds(new Set());
  };

  const handleRouteChange = (nextRouteId: string) => {
    setSelectedRouteId(nextRouteId);
    setSelectedDealerIds(new Set());
    setFormError(null);
    setLastResult(null);
  };

  const toggleDealer = (dealerId: string) => {
    setSelectedDealerIds((prev) => {
      const next = new Set(prev);
      if (next.has(dealerId)) {
        next.delete(dealerId);
      } else {
        next.add(dealerId);
      }
      return next;
    });
    if (formError) setFormError(null);
  };

  const handleSelectAllVisible = () => {
    setSelectedDealerIds((prev) => {
      const next = new Set(prev);
      for (const row of visibleRows) {
        if (skipAlreadyScheduled && row.isAlreadyScheduledOnDate) continue;
        next.add(row.dealer.id);
      }
      return next;
    });
    if (formError) setFormError(null);
  };

  const handleSelectUnscheduled = () => {
    const next = new Set<string>();
    for (const row of visibleRows) {
      if (!row.isAlreadyScheduledOnDate) {
        next.add(row.dealer.id);
      }
    }
    setSelectedDealerIds(next);
    if (formError) setFormError(null);
  };

  const handleToggleMasterCheckbox = () => {
    if (allVisibleChecked) {
      setSelectedDealerIds((prev) => {
        const next = new Set(prev);
        for (const id of visibleDealerIds) {
          next.delete(id);
        }
        return next;
      });
    } else {
      setSelectedDealerIds((prev) => {
        const next = new Set(prev);
        for (const row of visibleRows) {
          next.add(row.dealer.id);
        }
        return next;
      });
    }
    if (formError) setFormError(null);
  };

  const updateRowOverride = (
    dealerId: string,
    patch: Partial<BulkVisitPerDealerOverride>
  ) => {
    setOverrides((prev) => ({
      ...prev,
      [dealerId]: {
        ...prev[dealerId],
        ...patch,
      },
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const plan = buildBulkVisitPlan({
      date,
      assigneeUid,
      selectedDealerIds: Array.from(selectedDealerIds),
      dealersById,
      defaultPurpose,
      defaultStatus,
      sharedNotes,
      overrides,
      skipAlreadyScheduled,
      existingVisitDealerIdsOnDate,
    });

    const firstError =
      plan.errors.date ||
      plan.errors.assigneeUid ||
      plan.errors.sharedNotes ||
      plan.errors.dealers;
    if (firstError) {
      setFormError(firstError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await onCreateBulkVisits(plan.items);
      const routeLabel = selectedRouteObj
        ? `${selectedRouteObj.code} · ${selectedRouteObj.name}`
        : selectedRouteId === 'unassigned'
          ? 'Unassigned Route'
          : 'All Routes';
      setLastResult({
        createdCount: res.createdCount,
        skippedCount: plan.skippedCount,
        assigneeName: selectedAssignee?.displayName || 'Selected team member',
        date,
        routeLabel,
      });
      setSelectedDealerIds(new Set());
      setOverrides({});
    } catch (err) {
      let friendly = 'Could not create visits. Please try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          if (parsed?.error) friendly = parsed.error;
          else if (err.message) friendly = err.message;
        } catch {
          if (err.message) friendly = err.message;
        }
      }
      setFormError(friendly);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Create Visit Log
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Assign visits to multiple dealers at once for a chosen date, route, and
            team member.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onNavigateToVisits}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            View Visits
          </button>
          <button
            type="submit"
            disabled={submitting || effectiveSelectedCount === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <ClipboardPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {submitting
                ? 'Creating Visits...'
                : effectiveSelectedCount > 0
                  ? `Create ${effectiveSelectedCount} Visit${effectiveSelectedCount === 1 ? '' : 's'}`
                  : 'Create Visits'}
            </span>
          </button>
        </div>
      </div>

      {lastResult && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-lg border border-emerald-200 bg-emerald-50/70 text-xs text-emerald-900"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium">
                Created{' '}
                <span className="font-mono tabular-nums font-semibold">
                  {lastResult.createdCount}
                </span>{' '}
                visit{lastResult.createdCount === 1 ? '' : 's'} for{' '}
                <span className="font-semibold">{lastResult.assigneeName}</span> on{' '}
                <span className="font-mono tabular-nums">{lastResult.date}</span>.
              </p>
              <p className="mt-0.5 text-emerald-800/80">
                {lastResult.routeLabel}
                {lastResult.skippedCount > 0
                  ? ` · ${lastResult.skippedCount} already scheduled dealer${lastResult.skippedCount === 1 ? '' : 's'} skipped`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateToVisits}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-950 bg-white border border-emerald-300 rounded-md hover:bg-emerald-100/70 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <span>Open Visits</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800"
        >
          <AlertCircle
            className="w-4 h-4 text-red-600 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <span>{formError}</span>
        </div>
      )}

      {/* Batch Configuration Controls */}
      <section
        aria-label="Visit batch settings"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="bulk-visit-date"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Visit Date
            </label>
            <input
              id="bulk-visit-date"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setLastResult(null);
                if (formError) setFormError(null);
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="bulk-visit-assignee"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              {canAssignOthers
                ? isAdmin
                  ? 'Assign Visits To (Self or Team)'
                  : 'Assign Visits To (Self or Subordinate)'
                : 'Assigned To'}
            </label>
            {canAssignOthers ? (
              <select
                id="bulk-visit-assignee"
                value={assigneeUid}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                {schedulableUsers.map((u) => {
                  const selfTag = u.uid === currentUser.uid ? ' (You)' : '';
                  return (
                    <option key={u.uid} value={u.uid}>
                      [{formatRoleBadge(u.role)}] {u.displayName || u.email}
                      {selfTag}
                      {u.hqName ? ` · ${u.hqName}` : ''}
                    </option>
                  );
                })}
              </select>
            ) : (
              <div
                id="bulk-visit-assignee"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg truncate"
              >
                [{formatRoleBadge(currentUser.role)}] {currentUser.displayName} (You)
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="bulk-visit-route"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Route
            </label>
            <select
              id="bulk-visit-route"
              value={selectedRouteId}
              onChange={(e) => handleRouteChange(e.target.value)}
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            >
              <option value="all">
                All Accessible Routes ({dealers.length} dealer
                {dealers.length === 1 ? '' : 's'})
              </option>
              {assigneeRoutes.length > 0 && otherRoutes.length > 0 ? (
                <>
                  <optgroup
                    label={`Routes Mapped to ${selectedAssignee.displayName}`}
                  >
                    {assigneeRoutes.map((route) => {
                      const count = dealers.filter(
                        (d) => d.routeId === route.id
                      ).length;
                      return (
                        <option key={route.id} value={route.id}>
                          {route.code} · {route.name}
                          {route.visitDay ? ` (${route.visitDay})` : ''} — {count}{' '}
                          dealer{count === 1 ? '' : 's'}
                        </option>
                      );
                    })}
                  </optgroup>
                  <optgroup label="Other Accessible Routes">
                    {otherRoutes.map((route) => {
                      const count = dealers.filter(
                        (d) => d.routeId === route.id
                      ).length;
                      return (
                        <option key={route.id} value={route.id}>
                          {route.code} · {route.name}
                          {route.assignedUserName
                            ? ` [${route.assignedUserName}]`
                            : ''}{' '}
                          — {count} dealer{count === 1 ? '' : 's'}
                        </option>
                      );
                    })}
                  </optgroup>
                </>
              ) : (
                routeOptions.map((route) => {
                  const count = dealers.filter(
                    (d) => d.routeId === route.id
                  ).length;
                  return (
                    <option key={route.id} value={route.id}>
                      {route.code} · {route.name}
                      {route.assignedUserName && !assigneeRouteIdSet.has(route.id)
                        ? ` [${route.assignedUserName}]`
                        : ''}
                      {route.visitDay ? ` (${route.visitDay})` : ''} — {count}{' '}
                      dealer{count === 1 ? '' : 's'}
                    </option>
                  );
                })
              )}
              {unassignedDealerCount > 0 && (
                <option value="unassigned">
                  Unassigned Route ({unassignedDealerCount} dealer
                  {unassignedDealerCount === 1 ? '' : 's'})
                </option>
              )}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
          <div>
            <label
              htmlFor="bulk-visit-purpose"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Default Purpose
            </label>
            <select
              id="bulk-visit-purpose"
              value={defaultPurpose}
              onChange={(e) => setDefaultPurpose(e.target.value as VisitPurpose)}
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            >
              {BULK_PURPOSES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="bulk-visit-status"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Default Status
            </label>
            <select
              id="bulk-visit-status"
              value={defaultStatus}
              onChange={(e) => setDefaultStatus(e.target.value as VisitStatus)}
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            >
              {BULK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="bulk-visit-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Shared Notes (Optional)
            </label>
            <input
              id="bulk-visit-notes"
              type="text"
              maxLength={FIELD_LIMITS.visitNotes}
              value={sharedNotes}
              onChange={(e) => setSharedNotes(e.target.value)}
              placeholder="Applied to all selected visits unless edited below"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Dealer Selection Table */}
      <section
        aria-label="Select dealers for visit log"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter dealers"
              placeholder="Search dealers by name, code, city, or phone..."
              className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={unscheduledOnly}
                onChange={(e) => setUnscheduledOnly(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
              />
              <span>Hide already logged</span>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={skipAlreadyScheduled}
                onChange={(e) => setSkipAlreadyScheduled(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
              />
              <span>Skip duplicates on date</span>
            </label>

            <span className="hidden sm:inline text-slate-300" aria-hidden="true">
              |
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectUnscheduled}
                disabled={visibleRows.every((r) => r.isAlreadyScheduledOnDate)}
                className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                Select Unlogged
              </button>
              <button
                type="button"
                onClick={handleSelectAllVisible}
                disabled={visibleRows.length === 0}
                className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                Select All
              </button>
              {selectedDealerIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDealerIds(new Set())}
                  className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Clean Unboxed Metadata Strip */}
        <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono tabular-nums font-medium text-slate-800">
              {visibleRows.length}
            </span>
            <span>
              dealer{visibleRows.length === 1 ? '' : 's'} shown
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {effectiveSelectedCount}
            </span>
            <span>ready to create</span>
            {alreadyScheduledInRouteCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-amber-700">
                  {alreadyScheduledInRouteCount} already logged on {date}
                </span>
              </>
            )}
          </div>
          <span className="text-slate-500">
            Assigning to{' '}
            <strong className="font-medium text-slate-800">
              {selectedAssignee.displayName}
            </strong>
          </span>
        </div>

        {visibleRows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              No dealers match this route and filter
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              {dealers.length === 0
                ? 'Add dealers first before creating a visit log.'
                : unscheduledOnly
                  ? `All dealers on this route already have a visit logged on ${date}. Uncheck "Hide already logged" or pick another route or date.`
                  : 'Try selecting All Accessible Routes or clearing your search filter.'}
            </p>
            {(selectedRouteId !== 'all' || search || unscheduledOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedRouteId('all');
                  setSearch('');
                  setUnscheduledOnly(false);
                }}
                className="mt-4 px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Show All Accessible Dealers
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500 bg-white">
                  <th className="py-2.5 pl-5 pr-3 w-10">
                    <input
                      type="checkbox"
                      checked={allVisibleChecked}
                      onChange={handleToggleMasterCheckbox}
                      aria-label="Select all visible dealers"
                      className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                    />
                  </th>
                  <th className="py-2.5 px-3">Dealer</th>
                  <th className="py-2.5 px-3">Route &amp; HQ</th>
                  <th className="py-2.5 px-3">Date Status</th>
                  <th className="py-2.5 px-3 w-48">Purpose</th>
                  <th className="py-2.5 pl-3 pr-5 w-60">Visit Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {visibleRows.map((row) => {
                  const { dealer, route, existingVisitOnDate, isAlreadyScheduledOnDate } =
                    row;
                  const checked = selectedDealerIds.has(dealer.id);
                  const willSkip = checked && skipAlreadyScheduled && isAlreadyScheduledOnDate;
                  const rowPurpose =
                    overrides[dealer.id]?.purpose ?? defaultPurpose;
                  const rowNotes = overrides[dealer.id]?.notes ?? '';
                  const ownerProfile = usersById.get(dealer.ownerId);

                  return (
                    <tr
                      key={dealer.id}
                      className={`transition-colors ${
                        checked
                          ? willSkip
                            ? 'bg-amber-50/40'
                            : 'bg-slate-50/90'
                          : 'hover:bg-slate-50/50'
                      }`}
                    >
                      <td className="py-3 pl-5 pr-3 align-top">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDealer(dealer.id)}
                          aria-label={`Select ${dealer.name}`}
                          className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                        />
                      </td>

                      <td className="py-3 px-3 align-top min-w-[200px]">
                        <button
                          type="button"
                          onClick={() => toggleDealer(dealer.id)}
                          className="text-left group"
                        >
                          <span className="block text-sm font-medium text-slate-900 group-hover:text-slate-700">
                            {dealer.name}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-slate-500">
                            <span className="font-mono">{dealer.code}</span>
                            {dealer.city ? ` · ${dealer.city}` : ''}
                            {dealer.contactName ? ` · ${dealer.contactName}` : ''}
                            {dealer.phone ? ` · ${dealer.phone}` : ''}
                          </span>
                        </button>
                      </td>

                      <td className="py-3 px-3 align-top min-w-[170px] text-slate-600">
                        <div className="font-medium text-slate-800">
                          {route
                            ? `${route.code} · ${route.name}`
                            : dealer.routeName || 'Unassigned Route'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {dealer.hqName || 'Unassigned HQ'}
                          {ownerProfile
                            ? ` · ${ownerProfile.displayName}`
                            : ''}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        {isAlreadyScheduledOnDate && existingVisitOnDate ? (
                          <div>
                            <span className="font-medium text-amber-800">
                              Already {existingVisitOnDate.status}
                            </span>
                            {willSkip && (
                              <span className="block text-[11px] text-amber-700/80">
                                Will be skipped
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500">Not logged</span>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <select
                          aria-label={`Purpose for ${dealer.name}`}
                          value={rowPurpose}
                          disabled={!checked || willSkip}
                          onChange={(e) =>
                            updateRowOverride(dealer.id, {
                              purpose: e.target.value as VisitPurpose,
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                        >
                          {BULK_PURPOSES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3 pl-3 pr-5 align-top">
                        <input
                          type="text"
                          aria-label={`Notes for ${dealer.name}`}
                          value={rowNotes}
                          disabled={!checked || willSkip}
                          maxLength={FIELD_LIMITS.visitNotes}
                          onChange={(e) =>
                            updateRowOverride(dealer.id, {
                              notes: e.target.value,
                            })
                          }
                          placeholder={sharedNotes || 'Optional note...'}
                          className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {visibleRows.length > 0 && (
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              {effectiveSelectedCount > 0 ? (
                <>
                  Ready to create{' '}
                  <strong className="font-mono tabular-nums font-semibold text-slate-900">
                    {effectiveSelectedCount}
                  </strong>{' '}
                  {defaultStatus.toLowerCase()} visit
                  {effectiveSelectedCount === 1 ? '' : 's'} for{' '}
                  <strong className="font-medium text-slate-900">
                    {selectedAssignee.displayName}
                  </strong>{' '}
                  on <span className="font-mono tabular-nums">{date}</span>.
                </>
              ) : (
                'Select one or more dealers above to create visits in a single batch.'
              )}
            </p>

            <button
              type="submit"
              disabled={submitting || effectiveSelectedCount === 0}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <ClipboardPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {submitting
                  ? 'Creating Visits...'
                  : effectiveSelectedCount > 0
                    ? `Create ${effectiveSelectedCount} Visit${effectiveSelectedCount === 1 ? '' : 's'}`
                    : 'Create Visits'}
              </span>
            </button>
          </div>
        )}
      </section>
    </form>
  );
}
