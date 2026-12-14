import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { Dealer, Product, UserProfile, Visit } from '../types';
import {
  AdminOrderFilters,
  aggregateOrdersByItem,
  aggregateOrdersByParty,
  extractAdminOrderLines,
  filterAdminOrderLines,
  formatCurrency,
  formatCurrencyExact,
  formatOrderLinesCsv,
  formatShortDate,
} from '../utils/visitLogic';
import { StatusText } from './StatusText';

interface AdminOrdersReportViewProps {
  todayIso: string;
  users: UserProfile[];
  dealers: Dealer[];
  products: Product[];
  visits: Visit[];
  onSelectVisit: (visit: Visit) => void;
  onNotify?: (message: string) => void;
}

type OrderViewMode = 'ledger' | 'party' | 'item';

export function AdminOrdersReportView({
  todayIso,
  users,
  dealers,
  products,
  visits,
  onSelectVisit,
  onNotify,
}: AdminOrdersReportViewProps) {
  const [viewMode, setViewMode] = useState<OrderViewMode>('ledger');
  const [filters, setFilters] = useState<AdminOrderFilters>({
    salespersonId: 'all',
    dealerId: 'all',
    productId: 'all',
    dateFrom: '',
    dateTo: '',
    search: '',
  });

  const visitsById = useMemo(
    () => new Map(visits.map((v) => [v.id, v])),
    [visits]
  );

  const allOrderLines = useMemo(
    () => extractAdminOrderLines(visits, dealers, users, products),
    [visits, dealers, users, products]
  );

  const filteredLines = useMemo(
    () => filterAdminOrderLines(allOrderLines, filters),
    [allOrderLines, filters]
  );

  const partySummaries = useMemo(
    () => aggregateOrdersByParty(filteredLines),
    [filteredLines]
  );

  const itemSummaries = useMemo(
    () => aggregateOrdersByItem(filteredLines),
    [filteredLines]
  );

  const salespersonOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users) {
      map.set(u.uid, u.displayName || u.email || 'Salesperson');
    }
    for (const line of allOrderLines) {
      if (!map.has(line.salespersonId)) {
        map.set(line.salespersonId, line.salespersonName);
      }
    }
    return Array.from(map.entries())
      .map(([uid, name]) => ({ uid, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users, allOrderLines]);

  const partyOptions = useMemo(() => {
    const source =
      filters.salespersonId === 'all'
        ? dealers
        : dealers.filter((d) => d.ownerId === filters.salespersonId);
    const map = new Map<string, { id: string; name: string; code: string }>();
    for (const d of source) {
      map.set(d.id, { id: d.id, name: d.name, code: d.code });
    }
    for (const line of allOrderLines) {
      if (
        filters.salespersonId !== 'all' &&
        line.salespersonId !== filters.salespersonId
      ) {
        continue;
      }
      if (!map.has(line.dealerId)) {
        map.set(line.dealerId, {
          id: line.dealerId,
          name: line.dealerName,
          code: line.dealerCode,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [dealers, allOrderLines, filters.salespersonId]);

  const productOptions = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const p of products) {
      map.set(p.id, { id: p.id, code: p.code, name: p.name });
    }
    for (const line of allOrderLines) {
      if (!map.has(line.productId)) {
        map.set(line.productId, {
          id: line.productId,
          code: line.productCode,
          name: line.productName,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [products, allOrderLines]);

  const totals = useMemo(() => {
    let totalAmount = 0;
    let totalTaxableAmount = 0;
    let totalGstAmount = 0;
    let totalQuantity = 0;
    let totalFreeQuantity = 0;
    const parties = new Set<string>();
    const items = new Set<string>();
    for (const line of filteredLines) {
      totalAmount += line.lineTotal;
      totalTaxableAmount += line.taxableAmount;
      totalGstAmount += line.gstAmount;
      totalQuantity += line.quantity;
      totalFreeQuantity += line.freeQuantity;
      parties.add(line.dealerId);
      items.add(line.productId);
    }
    return {
      totalAmount: Math.round(totalAmount * 100) / 100,
      totalTaxableAmount: Math.round(totalTaxableAmount * 100) / 100,
      totalGstAmount: Math.round(totalGstAmount * 100) / 100,
      totalQuantity,
      totalFreeQuantity,
      partyCount: parties.size,
      itemCount: items.size,
    };
  }, [filteredLines]);

  const manualOnlyStats = useMemo(() => {
    const matched = visits.filter((v) => {
      if (v.status === 'Cancelled') return false;
      if (v.orderValue <= 0) return false;
      if (v.orderItems && v.orderItems.length > 0) return false;
      if (
        filters.salespersonId !== 'all' &&
        v.ownerId !== filters.salespersonId
      ) {
        return false;
      }
      if (filters.dealerId !== 'all' && v.dealerId !== filters.dealerId) {
        return false;
      }
      if (filters.dateFrom && v.date < filters.dateFrom) return false;
      if (filters.dateTo && v.date > filters.dateTo) return false;
      return true;
    });
    return {
      count: matched.length,
      total: matched.reduce((sum, v) => sum + v.orderValue, 0),
    };
  }, [visits, filters.salespersonId, filters.dealerId, filters.dateFrom, filters.dateTo]);

  const hasActiveFilters =
    filters.salespersonId !== 'all' ||
    filters.dealerId !== 'all' ||
    filters.productId !== 'all' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.search.trim() !== '';

  const handleResetFilters = () => {
    setFilters({
      salespersonId: 'all',
      dealerId: 'all',
      productId: 'all',
      dateFrom: '',
      dateTo: '',
      search: '',
    });
  };

  const handleExportCsv = () => {
    const csv = formatOrderLinesCsv(filteredLines);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `item-party-orders-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.(
      `Exported ${filteredLines.length} order line${filteredLines.length === 1 ? '' : 's'} to CSV.`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Item &amp; Party-Wise Orders
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Track product-level orders generated by salespeople across dealers (parties), grouped by line, party, or item.
          </p>
        </div>

        <button
          type="button"
          disabled={filteredLines.length === 0}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 disabled:opacity-40 transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Export Item &amp; Party CSV</span>
        </button>
      </div>

      {/* Filtered Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200">
        <div className="py-4 pr-5 border-b lg:border-b-0 border-r border-slate-200">
          <p className="text-xs text-slate-500">Filtered Order Value</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatCurrencyExact(totals.totalAmount)}
          </p>
          {totals.totalGstAmount > 0 && (
            <p className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
              Trade {formatCurrencyExact(totals.totalTaxableAmount)} + GST{' '}
              {formatCurrencyExact(totals.totalGstAmount)}
            </p>
          )}
        </div>
        <div className="py-4 pl-5 lg:px-5 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs text-slate-500">Total Qty / Free</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {totals.totalQuantity.toLocaleString('en-IN')}{' '}
            {totals.totalFreeQuantity > 0 && (
              <span className="text-sm font-medium text-emerald-700">
                +{totals.totalFreeQuantity.toLocaleString('en-IN')} free
              </span>
            )}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">
              ({filteredLines.length} lines)
            </span>
          </p>
        </div>
        <div className="py-4 pr-5 lg:px-5 border-r border-slate-200">
          <p className="text-xs text-slate-500">Parties (Dealers)</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {totals.partyCount}
          </p>
        </div>
        <div className="py-4 pl-5">
          <p className="text-xs text-slate-500">Distinct Items</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {totals.itemCount}
          </p>
        </div>
      </div>

      {/* View Mode Switcher & Filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Order report view mode"
            className="inline-flex border border-slate-200 rounded-lg overflow-hidden bg-white"
          >
            {(
              [
                { id: 'ledger', label: `Party & Item Ledger (${filteredLines.length})` },
                { id: 'party', label: `Party-Wise (${partySummaries.length})` },
                { id: 'item', label: `Item-Wise (${itemSummaries.length})` },
              ] as Array<{ id: OrderViewMode; label: string }>
            ).map((mode, idx) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  idx > 0 ? 'border-l border-slate-200' : ''
                } ${
                  viewMode === mode.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900"
            >
              Reset filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search orders by party, item, or salesperson"
              value={filters.search}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, search: e.target.value }))
              }
              placeholder="Search..."
              className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter orders by salesperson"
            value={filters.salespersonId}
            onChange={(e) => {
              const nextSalesperson = e.target.value;
              setFilters((prev) => ({
                ...prev,
                salespersonId: nextSalesperson,
                dealerId: 'all',
              }));
            }}
            className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
          >
            <option value="all">All Salespeople</option>
            {salespersonOptions.map((sp) => (
              <option key={sp.uid} value={sp.uid}>
                {sp.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter orders by party"
            value={filters.dealerId}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, dealerId: e.target.value }))
            }
            className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
          >
            <option value="all">All Parties (Dealers)</option>
            {partyOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter orders by item"
            value={filters.productId}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, productId: e.target.value }))
            }
            className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
          >
            <option value="all">All Items (Products)</option>
            {productOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.code})
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Orders from date"
            value={filters.dateFrom}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
            }
            className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
          />

          <input
            type="date"
            aria-label="Orders to date"
            value={filters.dateTo}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, dateTo: e.target.value }))
            }
            className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Report Tables */}
      {filteredLines.length === 0 ? (
        <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
          <p className="text-sm font-medium text-slate-900">
            {allOrderLines.length === 0
              ? 'No itemized product orders recorded yet'
              : 'No orders match these filters'}
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {allOrderLines.length === 0
              ? 'When salespeople enter product quantities during Log Visit or Complete Visit, itemized party and product orders appear here automatically.'
              : 'Adjust the salesperson, party, item, or date filters to view orders.'}
          </p>
        </div>
      ) : viewMode === 'ledger' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-separate border-spacing-0">
            <thead>
              <tr className="text-xs font-medium text-slate-500">
                <th className="sticky left-0 z-20 bg-white py-3 pr-4 font-medium border-b border-slate-200">
                  Party (Dealer)
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Date
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 whitespace-nowrap">
                  Salesperson
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200">
                  Item (Product)
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 text-right whitespace-nowrap">
                  Qty
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 text-right whitespace-nowrap">
                  Free
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 text-right whitespace-nowrap">
                  Trade Rate (₹)
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 text-right whitespace-nowrap">
                  GST
                </th>
                <th className="py-3 px-4 font-medium border-b border-slate-200 text-right whitespace-nowrap">
                  Total (₹)
                </th>
                <th className="py-3 pl-4 font-medium border-b border-slate-200 text-right whitespace-nowrap">
                  Visit
                </th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {filteredLines.map((line) => {
                const visit = visitsById.get(line.visitId);
                return (
                  <tr
                    key={line.key}
                    className="group hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 py-3 pr-4 border-b border-slate-100 align-top">
                      <p className="font-medium text-slate-900 whitespace-nowrap">
                        {line.dealerName}
                      </p>
                      <p className="text-xs text-slate-500 whitespace-nowrap">
                        <span className="font-mono">{line.dealerCode}</span> ·{' '}
                        {line.routeName}
                      </p>
                    </td>
                    <td className="py-3 px-4 border-b border-slate-100 align-top whitespace-nowrap">
                      <p className="font-mono text-xs text-slate-900 tabular-nums">
                        {formatShortDate(line.date, todayIso)}
                      </p>
                      <div className="mt-0.5 text-[11px]">
                        <StatusText status={line.visitStatus} />
                      </div>
                    </td>
                    <td className="py-3 px-4 border-b border-slate-100 align-top text-xs text-slate-800 whitespace-nowrap">
                      {line.salespersonName}
                      <p className="text-[11px] text-slate-400">{line.hqName}</p>
                    </td>
                    <td className="py-3 px-4 border-b border-slate-100 align-top">
                      <p className="text-xs font-medium text-slate-900 whitespace-nowrap">
                        {line.productName}
                      </p>
                      <p className="text-[11px] text-slate-500 whitespace-nowrap">
                        <span className="font-mono">{line.productCode}</span>
                        {line.packSize ? ` · ${line.packSize}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 border-b border-slate-100 align-top text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                      {line.quantity.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 border-b border-slate-100 align-top text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      {line.freeQuantity > 0 ? (
                        <span className="text-emerald-700 font-medium">
                          +{line.freeQuantity.toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 border-b border-slate-100 align-top text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      <p>{formatCurrencyExact(line.unitPrice)}</p>
                      <p className="text-[11px] text-slate-400">
                        {formatCurrencyExact(line.taxableAmount)}
                      </p>
                    </td>
                    <td className="py-3 px-4 border-b border-slate-100 align-top text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {line.gstPercent > 0 ? (
                        <>
                          <p>{formatCurrencyExact(line.gstAmount)}</p>
                          <p className="text-[11px] text-slate-400">
                            {line.gstPercent}%
                          </p>
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 border-b border-slate-100 align-top text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCurrencyExact(line.lineTotal)}
                    </td>
                    <td className="py-3 pl-4 border-b border-slate-100 align-top text-right whitespace-nowrap">
                      {visit && (
                        <button
                          type="button"
                          onClick={() => onSelectVisit(visit)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2"
                        >
                          View
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50/90 text-xs font-semibold text-slate-900">
                <td
                  colSpan={4}
                  className="py-3 pr-4 pl-2 border-t border-slate-200"
                >
                  Total ({filteredLines.length} order line
                  {filteredLines.length === 1 ? '' : 's'})
                </td>
                <td className="py-3 px-4 border-t border-slate-200 text-right font-mono tabular-nums">
                  {totals.totalQuantity.toLocaleString('en-IN')}
                </td>
                <td className="py-3 px-4 border-t border-slate-200 text-right font-mono tabular-nums text-emerald-700">
                  {totals.totalFreeQuantity > 0
                    ? `+${totals.totalFreeQuantity.toLocaleString('en-IN')}`
                    : '—'}
                </td>
                <td className="py-3 px-4 border-t border-slate-200 text-right font-mono tabular-nums text-slate-600">
                  {formatCurrencyExact(totals.totalTaxableAmount)}
                </td>
                <td className="py-3 px-4 border-t border-slate-200 text-right font-mono tabular-nums text-slate-600">
                  {formatCurrencyExact(totals.totalGstAmount)}
                </td>
                <td className="py-3 px-4 border-t border-slate-200 text-right font-mono tabular-nums">
                  {formatCurrencyExact(totals.totalAmount)}
                </td>
                <td className="py-3 pl-4 border-t border-slate-200" />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : viewMode === 'party' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pr-4 font-medium">Party (Dealer)</th>
                <th className="py-3 px-4 font-medium">Salesperson</th>
                <th className="py-3 px-4 font-medium">Items Ordered</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                  Orders
                </th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                  Total Qty
                </th>
                <th className="py-3 pl-4 font-medium text-right whitespace-nowrap">
                  Total Value (₹)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {partySummaries.map((party) => (
                <tr key={party.dealerId} className="hover:bg-slate-50/80">
                  <td className="py-3.5 pr-4 align-top">
                    <p className="font-medium text-slate-900">{party.dealerName}</p>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{party.dealerCode}</span> ·{' '}
                      {party.routeName} · {party.hqName}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 align-top text-xs text-slate-800 whitespace-nowrap">
                    {party.salespersonName}
                  </td>
                  <td className="py-3.5 px-4 align-top">
                    <div className="space-y-1">
                      {party.items.map((item) => (
                        <div
                          key={item.productId}
                          className="flex items-center justify-between gap-4 text-xs"
                        >
                          <span className="text-slate-700 truncate">
                            {item.productName}{' '}
                            <span className="font-mono text-[11px] text-slate-400">
                              ({item.productCode})
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap shrink-0">
                            {item.quantity} × · {formatCurrency(item.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 align-top text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                    {party.visitCount}
                  </td>
                  <td className="py-3.5 px-4 align-top text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                    {party.totalQuantity.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 pl-4 align-top text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatCurrency(party.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50/90 border-t border-slate-200 text-xs font-semibold text-slate-900">
                <td colSpan={4} className="py-3 pr-4 pl-2">
                  Total ({partySummaries.length} part
                  {partySummaries.length === 1 ? 'y' : 'ies'})
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {totals.totalQuantity.toLocaleString('en-IN')}
                </td>
                <td className="py-3 pl-4 text-right font-mono tabular-nums">
                  {formatCurrency(totals.totalAmount)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pr-4 font-medium">Item (Product)</th>
                <th className="py-3 px-4 font-medium">Parties Ordering</th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                  Salespeople
                </th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                  Orders
                </th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                  Total Qty
                </th>
                <th className="py-3 pl-4 font-medium text-right whitespace-nowrap">
                  Total Value (₹)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {itemSummaries.map((item) => (
                <tr key={item.productId} className="hover:bg-slate-50/80">
                  <td className="py-3.5 pr-4 align-top">
                    <p className="font-medium text-slate-900">{item.productName}</p>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{item.productCode}</span>
                      {item.packSize ? ` · ${item.packSize}` : ''}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 align-top text-xs text-slate-700">
                    <p className="font-medium text-slate-900">
                      {item.partyCount} part{item.partyCount === 1 ? 'y' : 'ies'}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {item.partyNames.slice(0, 4).join(', ')}
                      {item.partyNames.length > 4
                        ? ` +${item.partyNames.length - 4} more`
                        : ''}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 align-top text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                    {item.salespersonCount}
                  </td>
                  <td className="py-3.5 px-4 align-top text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                    {item.orderCount}
                  </td>
                  <td className="py-3.5 px-4 align-top text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                    {item.totalQuantity.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 pl-4 align-top text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatCurrency(item.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50/90 border-t border-slate-200 text-xs font-semibold text-slate-900">
                <td colSpan={4} className="py-3 pr-4 pl-2">
                  Total ({itemSummaries.length} item
                  {itemSummaries.length === 1 ? '' : 's'})
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">
                  {totals.totalQuantity.toLocaleString('en-IN')}
                </td>
                <td className="py-3 pl-4 text-right font-mono tabular-nums">
                  {formatCurrency(totals.totalAmount)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {manualOnlyStats.count > 0 && filters.productId === 'all' && !filters.search.trim() && (
        <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
          Note: {manualOnlyStats.count} visit
          {manualOnlyStats.count === 1 ? ' was' : 's were'} logged with a manual lump-sum
          order value totaling{' '}
          <span className="font-mono font-medium text-slate-700">
            {formatCurrency(manualOnlyStats.total)}
          </span>{' '}
          without itemized product lines.
        </p>
      )}
    </div>
  );
}
