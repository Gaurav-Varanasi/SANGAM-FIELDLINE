import { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, X } from 'lucide-react';
import { Dealer, HQ, Product, Route, UserProfile, Visit } from '../types';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { formatRoleBadge } from '../utils/roleHierarchy';
import { ReportDatePreset, resolveDatePreset } from '../utils/reportsEngine';
import {
  OrdersExcelChannelFilter,
  OrdersExcelStatusFilter,
  buildOrdersExcelReport,
  downloadOrdersExcelReport,
} from '../utils/ordersExcelReport';
import { formatCurrencyExact, formatShortDate } from '../utils/visitLogic';

export interface OrdersExcelExportModalProps {
  open: boolean;
  todayIso: string;
  isAdmin: boolean;
  currentUser: UserProfile;
  accessibleUsers: UserProfile[];
  allowedUserIds: string[];
  users: UserProfile[];
  hqs: HQ[];
  routes: Route[];
  dealers: Dealer[];
  products: Product[];
  visits: Visit[];
  initialDatePreset?: ReportDatePreset;
  initialDateFrom?: string;
  initialDateTo?: string;
  initialSalespersonId?: string;
  initialHqId?: string;
  initialRouteId?: string;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

const DATE_PRESETS: Array<{
  id: Exclude<ReportDatePreset, 'custom'>;
  label: string;
}> = [
  { id: 'today', label: 'Today' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'all_time', label: 'All Time' },
];

export function OrdersExcelExportModal({
  open,
  todayIso,
  isAdmin,
  currentUser,
  accessibleUsers,
  allowedUserIds,
  users,
  hqs,
  routes,
  dealers,
  products,
  visits,
  initialDatePreset = 'this_month',
  initialDateFrom,
  initialDateTo,
  initialSalespersonId = 'all',
  initialHqId = 'all',
  initialRouteId = 'all',
  onClose,
  onNotify,
}: OrdersExcelExportModalProps) {
  const defaultBounds = resolveDatePreset('this_month', todayIso);
  const [datePreset, setDatePreset] = useState<ReportDatePreset>(initialDatePreset);
  const [dateFrom, setDateFrom] = useState<string>(
    initialDateFrom ?? defaultBounds.dateFrom
  );
  const [dateTo, setDateTo] = useState<string>(
    initialDateTo ?? defaultBounds.dateTo
  );
  const [salespersonId, setSalespersonId] = useState<string>(initialSalespersonId);
  const [hqId, setHqId] = useState<string>(initialHqId);
  const [routeId, setRouteId] = useState<string>(initialRouteId);
  const [orderChannel, setOrderChannel] = useState<OrdersExcelChannelFilter>('All');
  const [statusFilter, setStatusFilter] = useState<OrdersExcelStatusFilter>('All');

  useEffect(() => {
    if (!open) return;
    const fallback = resolveDatePreset('this_month', todayIso);
    setDatePreset(initialDatePreset);
    setDateFrom(initialDateFrom ?? fallback.dateFrom);
    setDateTo(initialDateTo ?? fallback.dateTo);
    setSalespersonId(initialSalespersonId);
    setHqId(initialHqId);
    setRouteId(initialRouteId);
    setOrderChannel('All');
    setStatusFilter('All');
  }, [
    open,
    todayIso,
    initialDatePreset,
    initialDateFrom,
    initialDateTo,
    initialSalespersonId,
    initialHqId,
    initialRouteId,
  ]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const allowedUidSet = useMemo(() => {
    if (isAdmin) return null;
    return new Set([...allowedUserIds, currentUser.uid].filter(Boolean));
  }, [isAdmin, allowedUserIds, currentUser.uid]);

  const subordinateCount = useMemo(() => {
    if (isAdmin || !allowedUidSet) return 0;
    return Math.max(0, allowedUidSet.size - 1);
  }, [isAdmin, allowedUidSet]);

  const canFilterTeam = isAdmin || subordinateCount > 0;

  const teamOptions = useMemo(() => {
    const pool = isAdmin ? users : accessibleUsers;
    return [...pool]
      .map((u) => ({
        uid: u.uid,
        label: `${u.displayName || u.email || 'Salesperson'} (${formatRoleBadge(u.role)})${
          u.uid === currentUser.uid ? ' · You' : ''
        }`,
      }))
      .sort((a, b) => {
        if (a.uid === currentUser.uid) return -1;
        if (b.uid === currentUser.uid) return 1;
        return a.label.localeCompare(b.label);
      });
  }, [isAdmin, users, accessibleUsers, currentUser.uid]);

  const scopedRoutes = useMemo(() => {
    return routes
      .filter((r) => {
        if (
          allowedUidSet &&
          !allowedUidSet.has(r.assignedUserId) &&
          !allowedUidSet.has(r.ownerId)
        ) {
          return false;
        }
        if (
          canFilterTeam &&
          salespersonId !== 'all' &&
          r.assignedUserId !== salespersonId &&
          r.ownerId !== salespersonId
        ) {
          return false;
        }
        if (isAdmin && hqId !== 'all' && r.hqId !== hqId) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [routes, allowedUidSet, canFilterTeam, salespersonId, isAdmin, hqId]);

  const effectiveRouteId =
    routeId === 'all' || scopedRoutes.some((r) => r.id === routeId)
      ? routeId
      : 'all';

  const report = useMemo(
    () =>
      buildOrdersExcelReport({
        isAdmin,
        currentUserId: currentUser.uid,
        allowedUserIds: isAdmin ? undefined : allowedUserIds,
        salespersonId: canFilterTeam ? salespersonId : currentUser.uid,
        hqId: isAdmin ? hqId : 'all',
        routeId: effectiveRouteId,
        dateFrom,
        dateTo,
        orderChannel,
        statusFilter,
        visits,
        dealers,
        routes,
        hqs,
        users,
        products,
      }),
    [
      isAdmin,
      currentUser.uid,
      allowedUserIds,
      canFilterTeam,
      salespersonId,
      hqId,
      effectiveRouteId,
      dateFrom,
      dateTo,
      orderChannel,
      statusFilter,
      visits,
      dealers,
      routes,
      hqs,
      users,
      products,
    ]
  );

  if (!open) return null;

  const handleSelectPreset = (preset: Exclude<ReportDatePreset, 'custom'>) => {
    const next = resolveDatePreset(preset, todayIso);
    setDatePreset(preset);
    setDateFrom(next.dateFrom);
    setDateTo(next.dateTo);
  };

  const handleDownload = () => {
    const selectedUser =
      canFilterTeam && salespersonId !== 'all'
        ? (isAdmin ? users : accessibleUsers).find((u) => u.uid === salespersonId)
        : undefined;
    const selectedRoute =
      effectiveRouteId !== 'all'
        ? routes.find((r) => r.id === effectiveRouteId)
        : undefined;
    const hintParts = [
      selectedUser?.displayName,
      selectedRoute?.code,
      dateFrom && dateTo && dateFrom === dateTo ? dateFrom : '',
    ].filter(Boolean);

    const res = downloadOrdersExcelReport({
      report,
      companyName: COMPANY_PROFILE.name,
      companyAddress: COMPANY_PROFILE.address,
      generatedDateIso: todayIso,
      filenameHint: hintParts.join('-'),
    });
    onNotify?.(
      `Downloaded ${res.totalOrders} order${res.totalOrders === 1 ? '' : 's'} (${res.totalItemLines} item row${res.totalItemLines === 1 ? '' : 's'}) to ${res.filename}.`
    );
    onClose();
  };

  const previewRows = report.dateSalesmanRouteRows.slice(0, 8);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="orders-excel-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-3xl max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileSpreadsheet
                className="w-4 h-4 text-emerald-700 shrink-0"
                aria-hidden="true"
              />
              <h2
                id="orders-excel-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                Download Orders Excel (Date, Salesman &amp; Route Wise)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Exports a 4-sheet Excel workbook (.xlsx) with complete itemized billing,
              free qty, GST, discount, party, route, and salesman details.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download orders Excel dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Date presets */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Orders export date presets"
              className="inline-flex flex-wrap border border-slate-200 rounded-lg overflow-hidden bg-white"
            >
              {DATE_PRESETS.map((preset, idx) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    idx > 0 ? 'border-l border-slate-200' : ''
                  } ${
                    datePreset === preset.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500">{report.scopeLabel}</span>
          </div>

          {/* Filters grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="orders-xlsx-from"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                From Date
              </label>
              <input
                id="orders-xlsx-from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDatePreset('custom');
                  setDateFrom(e.target.value);
                }}
                className="w-full px-2.5 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="orders-xlsx-to"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                To Date
              </label>
              <input
                id="orders-xlsx-to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDatePreset('custom');
                  setDateTo(e.target.value);
                }}
                className="w-full px-2.5 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
            </div>

            {canFilterTeam && (
              <div>
                <label
                  htmlFor="orders-xlsx-salesman"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  Salesman
                </label>
                <select
                  id="orders-xlsx-salesman"
                  value={salespersonId}
                  onChange={(e) => setSalespersonId(e.target.value)}
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  <option value="all">
                    {isAdmin
                      ? 'All Salesmen'
                      : `My Team (Self + ${subordinateCount} Subordinate${subordinateCount === 1 ? '' : 's'})`}
                  </option>
                  {teamOptions.map((member) => (
                    <option key={member.uid} value={member.uid}>
                      {member.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="orders-xlsx-route"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Route (Beat)
              </label>
              <select
                id="orders-xlsx-route"
                value={effectiveRouteId}
                onChange={(e) => setRouteId(e.target.value)}
                className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="all">All Routes ({scopedRoutes.length})</option>
                {scopedRoutes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name}
                  </option>
                ))}
              </select>
            </div>

            {isAdmin && (
              <div>
                <label
                  htmlFor="orders-xlsx-hq"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  Headquarters (HQ)
                </label>
                <select
                  id="orders-xlsx-hq"
                  value={hqId}
                  onChange={(e) => setHqId(e.target.value)}
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  <option value="all">All HQs</option>
                  {hqs.map((hq) => (
                    <option key={hq.id} value={hq.id}>
                      {hq.code} — {hq.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="orders-xlsx-channel"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Order Channel
              </label>
              <select
                id="orders-xlsx-channel"
                value={orderChannel}
                onChange={(e) =>
                  setOrderChannel(e.target.value as OrdersExcelChannelFilter)
                }
                className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="All">All Channels (Field + Telephonic)</option>
                <option value="Field">Field Visits Only</option>
                <option value="Telephonic">Telephonic Orders Only</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="orders-xlsx-status"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Order Status
              </label>
              <select
                id="orders-xlsx-status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as OrdersExcelStatusFilter)
                }
                className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="All">All Active Orders</option>
                <option value="Completed">Completed Orders Only</option>
              </select>
            </div>
          </div>

          {/* Live Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-slate-200">
            <div className="py-3 pr-3 border-b sm:border-b-0 border-r border-slate-200">
              <p className="text-[11px] text-slate-500">Orders Matched</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {report.totalOrders}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {report.uniqueDatesCount} date{report.uniqueDatesCount === 1 ? '' : 's'} ·{' '}
                {report.uniqueRoutesCount} route{report.uniqueRoutesCount === 1 ? '' : 's'}
              </p>
            </div>
            <div className="py-3 pl-3 sm:px-3 border-b sm:border-b-0 sm:border-r border-slate-200">
              <p className="text-[11px] text-slate-500">Item Lines &amp; Qty</p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {report.totalItemLines}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {report.totalPaidQty.toLocaleString('en-IN')} paid
                {report.totalFreeQty > 0
                  ? ` + ${report.totalFreeQty.toLocaleString('en-IN')} free`
                  : ''}
              </p>
            </div>
            <div className="py-3 pr-3 sm:px-3 border-r border-slate-200">
              <p className="text-[11px] text-slate-500">Trade + GST</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatCurrencyExact(report.totalTradeValue)}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                +{formatCurrencyExact(report.totalGstAmount)} GST
                {report.totalDiscountAmount > 0
                  ? ` · −${formatCurrencyExact(report.totalDiscountAmount)}`
                  : ''}
              </p>
            </div>
            <div className="py-3 pl-3">
              <p className="text-[11px] text-slate-500">Net Order Value</p>
              <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
                {formatCurrencyExact(report.totalNetOrderValue)}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {report.uniquePartiesCount} part{report.uniquePartiesCount === 1 ? 'y' : 'ies'}
              </p>
            </div>
          </div>

          {/* Date, Salesman & Route preview */}
          {report.totalOrders === 0 ? (
            <div className="py-8 text-center border border-dashed border-slate-200 rounded-lg">
              <p className="text-sm font-medium text-slate-900">
                No orders found for these filters
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Try expanding the date range or switching salesman, route, or order channel.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-700">
                  Preview: Date &amp; Salesman Wise Breakdown (With Route)
                </p>
                {report.dateSalesmanRouteRows.length > previewRows.length && (
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    Showing {previewRows.length} of {report.dateSalesmanRouteRows.length} groups
                  </span>
                )}
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2 px-3 font-medium whitespace-nowrap">Date</th>
                      <th className="py-2 px-3 font-medium whitespace-nowrap">Salesman</th>
                      <th className="py-2 px-3 font-medium whitespace-nowrap">Route</th>
                      <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                        Orders
                      </th>
                      <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                        Qty (Free)
                      </th>
                      <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                        Net Value
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.map((row) => (
                      <tr key={row.key} className="hover:bg-slate-50/60">
                        <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap tabular-nums">
                          {formatShortDate(row.date, todayIso)}
                        </td>
                        <td className="py-2 px-3 text-slate-900 whitespace-nowrap">
                          {row.salespersonName}{' '}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({row.salespersonRole})
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                          {row.routeName}{' '}
                          <span className="font-mono text-[10px] text-slate-400">
                            {row.routeCode !== '—' ? row.routeCode : ''}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {row.orderCount}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {row.paidQty}
                          {row.freeQty > 0 ? ` (+${row.freeQty})` : ''}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatCurrencyExact(row.netOrderValue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500">
                Includes 4 Excel tabs: <strong className="font-medium text-slate-700">Order Details (Items)</strong>,{' '}
                <strong className="font-medium text-slate-700">Order Summary</strong>,{' '}
                <strong className="font-medium text-slate-700">Date &amp; Salesman Wise</strong>, and{' '}
                <strong className="font-medium text-slate-700">Salesman &amp; Route Summary</strong>.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500">
            Period: <span className="font-medium text-slate-700">{report.dateRangeLabel}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={report.totalOrders === 0}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
