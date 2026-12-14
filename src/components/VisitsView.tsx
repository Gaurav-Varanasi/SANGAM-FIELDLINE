import { Download, FileBarChart2, PhoneCall, Search } from 'lucide-react';
import { Dealer, Route, UserProfile, Visit, VisitStatus } from '../types';
import {
  VisitFilters,
  formatCurrency,
  formatShortDate,
  formatTime12h,
  isTelephonicOrder,
} from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';
import { StatusText } from './StatusText';

interface VisitsViewProps {
  todayIso: string;
  visits: Visit[];
  totalVisitCount: number;
  dealersById: Map<string, Dealer>;
  routes: Route[];
  currentUserId?: string;
  usersById?: Map<string, UserProfile>;
  canEditOrderForVisit?: (visit: Visit) => boolean;
  filters: VisitFilters;
  onChangeFilters: (next: VisitFilters) => void;
  onCheckIn: (visitId: string) => void;
  onStartComplete: (visit: Visit) => void;
  onSelectVisit: (visit: Visit) => void;
  onEditVisitOrder?: (visit: Visit) => void;
  onExportCsv: () => void;
  onOpenMonthlySummary?: () => void;
  onOpenNewVisit: () => void;
  onOpenTelephonicOrder?: () => void;
}

const STATUS_OPTIONS: Array<VisitStatus | 'All'> = [
  'All',
  'Scheduled',
  'In Progress',
  'Completed',
  'Cancelled',
];

export function VisitsView({
  todayIso,
  visits,
  totalVisitCount,
  dealersById,
  routes,
  currentUserId,
  usersById,
  canEditOrderForVisit,
  filters,
  onChangeFilters,
  onCheckIn,
  onStartComplete,
  onSelectVisit,
  onEditVisitOrder,
  onExportCsv,
  onOpenMonthlySummary,
  onOpenNewVisit,
  onOpenTelephonicOrder,
}: VisitsViewProps) {
  const hasActiveFilters =
    filters.search.trim() !== '' ||
    filters.status !== 'All' ||
    filters.routeId !== 'All' ||
    (filters.orderChannel ?? 'All') !== 'All';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Visit Log
          </h1>
          <p className="mt-1 text-sm text-slate-500 tabular-nums">
            Showing {visits.length} of {totalVisitCount} recorded dealer visits
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenMonthlySummary && (
            <button
              type="button"
              onClick={onOpenMonthlySummary}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FileBarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Monthly Summary (CSV / PDF)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExportCsv}
            disabled={visits.length === 0}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Filtered CSV</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {STATUS_OPTIONS.map((status) => {
            const active = filters.status === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => onChangeFilters({ ...filters, status })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
              aria-label="Search visits"
              placeholder="Search dealer, route, purpose..."
              className="w-full sm:w-64 pl-9 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by order type"
            value={filters.orderChannel ?? 'All'}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                orderChannel: e.target.value as 'All' | 'Telephonic' | 'Field',
              })
            }
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-400 focus:outline-none"
          >
            <option value="All">All types</option>
            <option value="Field">Field visits</option>
            <option value="Telephonic">Telephonic orders</option>
          </select>

          <select
            aria-label="Filter by route"
            value={filters.routeId}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                routeId: e.target.value,
              })
            }
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-400 focus:outline-none"
          >
            <option value="All">All routes</option>
            {routes.map((route) => (
              <option key={route.id} value={route.id}>
                {route.code} · {route.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {visits.length === 0 ? (
        <div className="py-16 text-center border-b border-slate-200">
          <p className="text-sm font-medium text-slate-900">No matching visits found</p>
          <p className="mt-1 text-xs text-slate-500">
            {hasActiveFilters
              ? 'Try clearing your search, type, or route filter.'
              : 'Log your first dealer visit or telephonic order to track field activity.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() =>
                  onChangeFilters({
                    search: '',
                    status: 'All',
                    routeId: 'All',
                    orderChannel: 'All',
                  })
                }
                className="px-4 py-2 text-xs font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Clear Filters
              </button>
            ) : (
              <>
                {onOpenTelephonicOrder && (
                  <button
                    type="button"
                    onClick={onOpenTelephonicOrder}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Telephonic Order</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenNewVisit}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  Log Visit
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse" data-testid="visits-table">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pr-4 font-medium">Date &amp; Time</th>
                <th className="py-3 px-4 font-medium">Dealer &amp; Route</th>
                <th className="py-3 px-4 font-medium">Purpose</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Order Value</th>
                <th className="py-3 pl-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {visits.map((visit) => {
                const dealer = dealersById.get(visit.dealerId);
                const owner =
                  visit.ownerId && visit.ownerId !== currentUserId
                    ? usersById?.get(visit.ownerId)
                    : undefined;
                const canEditOrder = Boolean(
                  onEditVisitOrder && canEditOrderForVisit?.(visit)
                );
                const hasExistingOrder =
                  visit.orderValue > 0 || (visit.orderItems?.length ?? 0) > 0;
                return (
                  <tr
                    key={visit.id}
                    className="hover:bg-slate-50/80 transition-colors group"
                  >
                    <td className="py-3.5 pr-4 whitespace-nowrap align-middle">
                      <div className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                        {formatShortDate(visit.date, todayIso)}
                      </div>
                      <div className="font-mono text-xs text-slate-400 tabular-nums">
                        {formatTime12h(visit.scheduledTime)}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-middle">
                      <button
                        type="button"
                        onClick={() => onSelectVisit(visit)}
                        className="text-left font-medium text-slate-900 hover:underline"
                      >
                        {dealer?.name ?? 'Unknown Dealer'}
                      </button>
                      <div className="text-xs text-slate-500 mt-0.5">
                        <span className="font-mono">{dealer?.code ?? '—'}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{dealer?.routeName ?? '—'}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{dealer?.hqName ?? '—'}</span>
                        {owner && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-slate-700 font-medium">
                              {owner.displayName} ({formatRoleBadge(owner.role)})
                            </span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap align-middle">
                      {isTelephonicOrder(visit) ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                          <PhoneCall className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{visit.purpose}</span>
                        </span>
                      ) : (
                        visit.purpose
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                      <StatusText status={visit.status} />
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap align-middle">
                      <div>
                        {visit.orderValue > 0 ? formatCurrency(visit.orderValue) : '—'}
                      </div>
                      {visit.orderItems && visit.orderItems.length > 0 && (
                        <div className="font-sans text-[11px] text-slate-400">
                          {visit.orderItems.length} product
                          {visit.orderItems.length === 1 ? '' : 's'}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 pl-4 text-right whitespace-nowrap align-middle">
                      <div className="inline-flex items-center justify-end gap-2">
                        {visit.status === 'Scheduled' && (
                          <button
                            type="button"
                            onClick={() => onCheckIn(visit.id)}
                            aria-label={`Check in at ${dealer?.name ?? 'dealer'}`}
                            className="px-2.5 py-1 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                          >
                            Check In
                          </button>
                        )}
                        {visit.status === 'In Progress' && (
                          <button
                            type="button"
                            onClick={() => onStartComplete(visit)}
                            aria-label={`Complete visit at ${dealer?.name ?? 'dealer'}`}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
                          >
                            Complete
                          </button>
                        )}
                        {visit.status === 'Completed' && canEditOrder && (
                          <button
                            type="button"
                            onClick={() => onEditVisitOrder?.(visit)}
                            aria-label={`${hasExistingOrder ? 'Edit' : 'Add'} order for ${dealer?.name ?? 'dealer'}`}
                            className="px-2.5 py-1 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                          >
                            {hasExistingOrder ? 'Edit Order' : 'Add Order'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectVisit(visit)}
                          aria-label={`Open visit details for ${dealer?.name ?? 'dealer'}`}
                          className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
                        >
                          View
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
