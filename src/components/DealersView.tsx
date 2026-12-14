import { Pencil, PhoneCall, Plus, Search } from 'lucide-react';
import { HQ, Product, Route } from '../types';
import {
  DealerFilters,
  DealerWithStats,
  formatCurrency,
  formatGpsCoords,
  formatShortDate,
  hasValidGpsCoords,
  resolveDealerProducts,
} from '../utils/visitLogic';
import { DealerContactActions } from './DealerContactActions';

interface DealersViewProps {
  todayIso: string;
  dealers: DealerWithStats[];
  totalDealerCount: number;
  hqs: HQ[];
  routes: Route[];
  products: Product[];
  filters: DealerFilters;
  onChangeFilters: (next: DealerFilters) => void;
  onSelectDealer: (dealer: DealerWithStats) => void;
  onEditDealer: (dealer: DealerWithStats) => void;
  onScheduleVisit: (dealerId: string) => void;
  onTelephonicOrder?: (dealerId: string) => void;
  onOpenNewDealer: () => void;
}

export function DealersView({
  todayIso,
  dealers,
  totalDealerCount,
  hqs,
  routes,
  products,
  filters,
  onChangeFilters,
  onSelectDealer,
  onEditDealer,
  onScheduleVisit,
  onTelephonicOrder,
  onOpenNewDealer,
}: DealersViewProps) {
  const productsById = new Map(products.map((p) => [p.id, p]));
  const visibleRoutes =
    filters.hqId === 'All'
      ? routes
      : routes.filter((route) => route.hqId === filters.hqId);

  const handleHqFilterChange = (nextHqId: string) => {
    const routeStillValid =
      filters.routeId === 'All' ||
      nextHqId === 'All' ||
      routes.some((r) => r.id === filters.routeId && r.hqId === nextHqId);
    onChangeFilters({
      ...filters,
      hqId: nextHqId,
      routeId: routeStillValid ? filters.routeId : 'All',
    });
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Dealer Directory
          </h1>
          <p className="mt-1 text-sm text-slate-500 tabular-nums">
            {dealers.length} of {totalDealerCount} active accounts across {routes.length} routes
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewDealer}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add Dealer</span>
        </button>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            aria-label="Filter dealers by HQ"
            value={filters.hqId}
            onChange={(e) => handleHqFilterChange(e.target.value)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-400 focus:outline-none"
          >
            <option value="All">All HQs</option>
            {hqs.map((hq) => (
              <option key={hq.id} value={hq.id}>
                {hq.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter dealers by route"
            value={filters.routeId}
            onChange={(e) =>
              onChangeFilters({ ...filters, routeId: e.target.value })
            }
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-400 focus:outline-none"
          >
            <option value="All">All Routes</option>
            {visibleRoutes.map((route) => (
              <option key={route.id} value={route.id}>
                {route.code} — {route.name}
              </option>
            ))}
          </select>

          {products.length > 0 && (
            <select
              aria-label="Filter dealers by product"
              value={filters.productId ?? 'All'}
              onChange={(e) =>
                onChangeFilters({ ...filters, productId: e.target.value })
              }
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-400 focus:outline-none"
            >
              <option value="All">All Products</option>
              {[...products]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.code} — {product.name}
                  </option>
                ))}
            </select>
          )}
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
              aria-label="Search dealers"
              placeholder="Search name, code, route, city..."
              className="w-full sm:w-64 pl-9 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
            />
          </div>

          <select
            aria-label="Sort dealers"
            value={filters.sortBy}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                sortBy: e.target.value as DealerFilters['sortBy'],
              })
            }
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-400 focus:outline-none"
          >
            <option value="name">Sort: Name (A–Z)</option>
            <option value="lastVisited">Sort: Recently visited</option>
            <option value="orderVolume">Sort: Order volume</option>
          </select>
        </div>
      </div>

      {dealers.length === 0 ? (
        totalDealerCount === 0 ? (
          <div className="py-16 text-center border-b border-slate-200">
            <p className="text-sm font-medium text-slate-900">No dealers added yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Add your first dealer account with contact details and optional GPS pin to start logging visits.
            </p>
            <button
              type="button"
              onClick={onOpenNewDealer}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add First Dealer</span>
            </button>
          </div>
        ) : (
          <div className="py-16 text-center border-b border-slate-200">
            <p className="text-sm font-medium text-slate-900">No dealers match your search</p>
            <p className="mt-1 text-xs text-slate-500">
              Adjust your HQ or route filter, or add a new dealer account.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangeFilters({
                    search: '',
                    hqId: 'All',
                    routeId: 'All',
                    productId: 'All',
                    sortBy: 'name',
                  })
                }
                className="px-4 py-2 text-xs font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Reset Filters
              </button>
              <button
                type="button"
                onClick={onOpenNewDealer}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Dealer</span>
              </button>
            </div>
          </div>
        )
      ) : (
        <div className="overflow-x-auto relative">
          <table
            className="w-full text-left border-separate border-spacing-0"
            data-testid="dealers-table"
          >
            <thead>
              <tr className="text-xs font-medium text-slate-500">
                <th className="sticky left-0 z-20 bg-white py-3 pr-4 font-medium border-b border-slate-200 border-r border-r-slate-100 min-w-[156px] max-w-[190px] sm:min-w-[200px] sm:max-w-[260px] shadow-[4px_0_8px_-6px_rgba(15,23,42,0.14)]">
                  Dealer
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Contact
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Route &amp; HQ
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Products
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Last Visit
                </th>
                <th className="py-3 px-4 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                  Total Orders
                </th>
                <th className="py-3 pl-4 font-medium text-right border-b border-slate-200 whitespace-nowrap">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {dealers.map((dealer) => (
                <tr key={dealer.id} className="group hover:bg-slate-50 transition-colors">
                  <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 transition-colors py-3.5 pr-4 align-middle border-b border-slate-100 border-r border-r-slate-100 min-w-[156px] max-w-[190px] sm:min-w-[200px] sm:max-w-[260px] shadow-[4px_0_8px_-6px_rgba(15,23,42,0.14)]">
                    <button
                      type="button"
                      onClick={() => onSelectDealer(dealer)}
                      className="text-left font-medium text-slate-900 hover:underline break-words"
                    >
                      {dealer.name}
                    </button>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      <span className="font-mono">{dealer.code}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{dealer.city}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{dealer.tier}</span>
                      {hasValidGpsCoords(dealer.latitude, dealer.longitude) && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span
                            className="font-mono text-emerald-700"
                            title={formatGpsCoords(dealer.latitude, dealer.longitude) ?? undefined}
                          >
                            GPS
                          </span>
                        </>
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 align-middle border-b border-slate-100 whitespace-nowrap">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-800">
                          {dealer.contactName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {dealer.phone || dealer.email || '—'}
                        </div>
                      </div>
                      <DealerContactActions
                        dealerName={dealer.name}
                        phone={dealer.phone}
                        variant="icon"
                      />
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-xs align-middle border-b border-slate-100 whitespace-nowrap">
                    {(() => {
                      const assignedRoute = routes.find((r) => r.id === dealer.routeId);
                      const routeLabel = assignedRoute
                        ? `${assignedRoute.code} — ${assignedRoute.name}`
                        : dealer.routeName || 'Unassigned Route';
                      return (
                        <>
                          <div className="font-medium text-slate-900">
                            {routeLabel}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {dealer.hqName || 'Unassigned HQ'}
                          </div>
                        </>
                      );
                    })()}
                  </td>

                  <td className="py-3.5 px-4 text-xs align-middle border-b border-slate-100 whitespace-nowrap">
                    {(() => {
                      const mapped = resolveDealerProducts(dealer, productsById);
                      if (mapped.length === 0) {
                        return <span className="text-slate-400">—</span>;
                      }
                      const preview = mapped
                        .slice(0, 2)
                        .map((p) => p.name)
                        .join(', ');
                      const extra = Math.max(0, mapped.length - 2);
                      return (
                        <button
                          type="button"
                          onClick={() => onSelectDealer(dealer)}
                          className="text-left group/prd"
                        >
                          <div className="font-medium text-slate-900 tabular-nums group-hover/prd:underline">
                            {mapped.length}{' '}
                            {mapped.length === 1 ? 'product' : 'products'}
                          </div>
                          <div className="text-slate-500 mt-0.5 max-w-[180px] truncate">
                            {preview}
                            {extra > 0 ? ` +${extra}` : ''}
                          </div>
                        </button>
                      );
                    })()}
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap align-middle border-b border-slate-100">
                    {dealer.lastVisitDate ? (
                      <div>
                        <span className="font-mono text-xs text-slate-900 tabular-nums">
                          {formatShortDate(dealer.lastVisitDate, todayIso)}
                        </span>
                        <span
                          className={`block text-xs tabular-nums mt-0.5 ${
                            dealer.needsAttention
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-400'
                          }`}
                        >
                          {dealer.daysSinceLastVisit === 0
                            ? 'Visited today'
                            : `${dealer.daysSinceLastVisit}d ago${
                                dealer.needsAttention ? ' · Due' : ''
                              }`}
                        </span>
                      </div>
                    ) : dealer.hasUpcomingVisit ? (
                      <span className="text-xs text-blue-700 font-medium">Visit scheduled</span>
                    ) : (
                      <span className="text-xs text-amber-700 font-medium">Never visited</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono text-xs font-medium tabular-nums text-slate-900 whitespace-nowrap align-middle border-b border-slate-100">
                    {dealer.totalOrderValue > 0
                      ? formatCurrency(dealer.totalOrderValue)
                      : '—'}
                  </td>

                  <td className="py-3.5 pl-4 text-right whitespace-nowrap align-middle border-b border-slate-100">
                    <div className="inline-flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => onEditDealer(dealer)}
                        aria-label={`Edit dealer ${dealer.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      {onTelephonicOrder && (
                        <button
                          type="button"
                          onClick={() => onTelephonicOrder(dealer.id)}
                          aria-label={`Add telephonic order for ${dealer.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-white border border-emerald-300 rounded-md hover:bg-emerald-50 hover:border-emerald-400 transition-colors"
                        >
                          <PhoneCall className="w-3 h-3" aria-hidden="true" />
                          <span>Phone Order</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onScheduleVisit(dealer.id)}
                        aria-label={`Schedule visit with ${dealer.name}`}
                        className="px-2.5 py-1 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                      >
                        Schedule
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectDealer(dealer)}
                        aria-label={`Inspect profile for ${dealer.name}`}
                        className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
                      >
                        View
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
