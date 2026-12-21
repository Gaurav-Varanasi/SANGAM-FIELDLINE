import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Printer,
  RotateCcw,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  Dealer,
  HQ,
  OrderDispatchStatus,
  Product,
  Route,
  UserProfile,
  Visit,
} from '../types';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { formatCurrencyExact, formatTime12h } from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';
import {
  formatCompactDateLabel,
  shiftIsoDate,
} from '../utils/monthlySummary';
import {
  DISPATCH_STATUS_STYLES,
  DealerOrderCopy,
  ORDER_DISPATCH_STATUSES,
  OrderChannelFilter,
  OrderDateBasis,
  OrderDispatchStatusFilter,
  buildDateOrdersReport,
  downloadDateOrdersCsv,
  downloadDealerOrderCopiesA5Pdf,
  getAvailableOrderDates,
} from '../utils/ordersTab';
import { DealerOrderPrintSlip } from './DealerOrderPrintSlip';

interface OrdersViewProps {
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
  onSelectVisit: (visit: Visit) => void;
  onSelectDealer?: (dealerId: string) => void;
  onOpenNewVisit?: () => void;
  onUpdateDispatchStatus?: (
    visitIds: string[],
    nextStatus: OrderDispatchStatus
  ) => Promise<void> | void;
  onNotify?: (message: string) => void;
}

type OrdersSubTab = 'dealers' | 'list';

export function OrdersView({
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
  onSelectVisit,
  onSelectDealer,
  onOpenNewVisit,
  onUpdateDispatchStatus,
  onNotify,
}: OrdersViewProps) {
  const [dateBasis, setDateBasis] = useState<OrderDateBasis>('order');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [channel, setChannel] = useState<OrderChannelFilter>('all');
  const [dispatchStatusFilter, setDispatchStatusFilter] =
    useState<OrderDispatchStatusFilter>('all');
  const [salespersonId, setSalespersonId] = useState<string>('all');
  const [routeId, setRouteId] = useState<string>('all');
  const [hqId, setHqId] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [activeSubTab, setActiveSubTab] = useState<OrdersSubTab>('dealers');
  const [selectedDealerIds, setSelectedDealerIds] = useState<Set<string>>(
    () => new Set()
  );
  const [updatingVisitIds, setUpdatingVisitIds] = useState<Set<string>>(
    () => new Set()
  );

  // Preview & Print state
  const [previewCopies, setPreviewCopies] = useState<DealerOrderCopy[] | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number>(0);
  const [printCopies, setPrintCopies] = useState<DealerOrderCopy[]>([]);
  const [pendingPrintTrigger, setPendingPrintTrigger] = useState<boolean>(false);

  const canFilterTeam =
    isAdmin || accessibleUsers.length > 1 || allowedUserIds.length > 1;

  const availableDates = useMemo(
    () =>
      getAvailableOrderDates({
        visits,
        todayIso,
        isAdmin,
        currentUserId: currentUser.uid,
        allowedUserIds,
        dateBasis,
      }),
    [visits, todayIso, isAdmin, currentUser.uid, allowedUserIds, dateBasis]
  );

  const report = useMemo(
    () =>
      buildDateOrdersReport({
        date: selectedDate,
        dateBasis,
        isAdmin,
        currentUserId: currentUser.uid,
        allowedUserIds,
        salespersonId: canFilterTeam ? salespersonId : currentUser.uid,
        routeId,
        hqId: isAdmin ? hqId : 'all',
        channel,
        dispatchStatus: dispatchStatusFilter,
        search,
        visits,
        dealers,
        routes,
        hqs,
        users: isAdmin ? users : accessibleUsers,
        products,
      }),
    [
      selectedDate,
      dateBasis,
      isAdmin,
      currentUser.uid,
      allowedUserIds,
      canFilterTeam,
      salespersonId,
      routeId,
      hqId,
      channel,
      dispatchStatusFilter,
      search,
      visits,
      dealers,
      routes,
      hqs,
      users,
      accessibleUsers,
      products,
    ]
  );

  // Clear stale selections when date/filters change
  useEffect(() => {
    setSelectedDealerIds(new Set());
  }, [
    dateBasis,
    selectedDate,
    channel,
    dispatchStatusFilter,
    salespersonId,
    routeId,
    hqId,
    search,
  ]);

  // Execute window.print() once the A5 portal DOM has committed
  useEffect(() => {
    if (!pendingPrintTrigger || printCopies.length === 0) return;

    document.body.classList.add('printing-a5-orders');
    const raf = window.requestAnimationFrame(() => {
      try {
        window.print();
      } finally {
        window.setTimeout(() => {
          document.body.classList.remove('printing-a5-orders');
          setPendingPrintTrigger(false);
        }, 300);
      }
    });

    return () => {
      window.cancelAnimationFrame(raf);
      document.body.classList.remove('printing-a5-orders');
    };
  }, [pendingPrintTrigger, printCopies]);

  // Keyboard Escape for A5 preview modal
  useEffect(() => {
    if (!previewCopies) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewCopies(null);
      } else if (e.key === 'ArrowRight' && previewCopies.length > 1) {
        setPreviewIndex((i) => Math.min(previewCopies.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' && previewCopies.length > 1) {
        setPreviewIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewCopies]);

  const userOptions = useMemo(() => {
    const pool = isAdmin ? users : accessibleUsers;
    return [...pool]
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
      .map((u) => ({
        uid: u.uid,
        label: `${u.displayName || u.email} (${formatRoleBadge(u.role)})${
          u.uid === currentUser.uid ? ' · You' : ''
        }`,
      }));
  }, [isAdmin, users, accessibleUsers, currentUser.uid]);

  const selectedCopiesList = useMemo(() => {
    if (selectedDealerIds.size === 0) return report.dealerCopies;
    return report.dealerCopies.filter((c) => selectedDealerIds.has(c.dealerId));
  }, [report.dealerCopies, selectedDealerIds]);

  const allDealersSelected =
    report.dealerCopies.length > 0 &&
    selectedDealerIds.size === report.dealerCopies.length;

  const hasActiveFilters =
    channel !== 'all' ||
    dispatchStatusFilter !== 'all' ||
    salespersonId !== 'all' ||
    routeId !== 'all' ||
    hqId !== 'all' ||
    search.trim() !== '';

  const totalUnfilteredDispatchCount = useMemo(
    () =>
      Object.values(report.dispatchStatusCounts).reduce(
        (sum, count) => sum + count,
        0
      ),
    [report.dispatchStatusCounts]
  );

  const handleChangeDispatchStatus = async (
    visitIds: string[],
    nextStatus: OrderDispatchStatus
  ) => {
    if (!onUpdateDispatchStatus || visitIds.length === 0) return;
    setUpdatingVisitIds((prev) => {
      const next = new Set(prev);
      for (const id of visitIds) next.add(id);
      return next;
    });
    try {
      await onUpdateDispatchStatus(visitIds, nextStatus);
    } finally {
      setUpdatingVisitIds((prev) => {
        const next = new Set(prev);
        for (const id of visitIds) next.delete(id);
        return next;
      });
    }
  };

  const handleToggleDealer = (dealerId: string) => {
    setSelectedDealerIds((prev) => {
      const next = new Set(prev);
      if (next.has(dealerId)) {
        next.delete(dealerId);
      } else {
        next.add(dealerId);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (allDealersSelected) {
      setSelectedDealerIds(new Set());
    } else {
      setSelectedDealerIds(new Set(report.dealerCopies.map((c) => c.dealerId)));
    }
  };

  const handleResetFilters = () => {
    setChannel('all');
    setDispatchStatusFilter('all');
    setSalespersonId('all');
    setRouteId('all');
    setHqId('all');
    setSearch('');
  };

  const handlePrintCopies = (copies: DealerOrderCopy[]) => {
    if (copies.length === 0) {
      onNotify?.('No orders available to print for the selected date.');
      return;
    }
    setPrintCopies(copies);
    setPendingPrintTrigger(true);
  };

  const handleDownloadPdf = (copies: DealerOrderCopy[]) => {
    if (copies.length === 0) {
      onNotify?.('No orders available to export for the selected date.');
      return;
    }
    const file = downloadDealerOrderCopiesA5Pdf({
      copies,
      dateIso: report.date,
      dateBasis: report.dateBasis,
      companyName: COMPANY_PROFILE.name,
      companyAddress: COMPANY_PROFILE.address,
    });
    onNotify?.(
      `Downloaded A5 landscape PDF for ${copies.length} dealer${
        copies.length === 1 ? '' : 's'
      } (${file}).`
    );
  };

  const handleExportCsv = () => {
    if (report.orders.length === 0) {
      onNotify?.('No orders available to export for the selected date.');
      return;
    }
    const file = downloadDateOrdersCsv(
      report,
      COMPANY_PROFILE.name,
      COMPANY_PROFILE.address
    );
    onNotify?.(`Exported ${report.orders.length} order(s) to ${file}.`);
  };

  const openPreview = (copies: DealerOrderCopy[], startIndex = 0) => {
    if (copies.length === 0) return;
    setPreviewCopies(copies);
    setPreviewIndex(startIndex);
  };

  const visitsById = useMemo(
    () => new Map(visits.map((v) => [v.id, v])),
    [visits]
  );

  const activePreviewCopy =
    previewCopies && previewCopies[previewIndex]
      ? previewCopies[previewIndex]
      : null;

  return (
    <div data-testid="orders-view" className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            Orders
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {dateBasis === 'dispatch' ? 'Dispatch Date: ' : ''}
            {report.dateLabel} · {report.scopeLabel} · Dealer-wise A5 landscape order copies
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="orders-export-csv-btn"
            disabled={report.orders.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            data-testid="orders-download-a5-pdf-btn"
            disabled={selectedCopiesList.length === 0}
            onClick={() => handleDownloadPdf(selectedCopiesList)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {selectedDealerIds.size > 0
                ? `A5 PDF (${selectedCopiesList.length})`
                : 'All A5 PDF'}
            </span>
          </button>

          <button
            type="button"
            data-testid="orders-print-a5-btn"
            disabled={selectedCopiesList.length === 0}
            onClick={() => handlePrintCopies(selectedCopiesList)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {selectedDealerIds.size > 0
                ? `Print Selected A5 (${selectedCopiesList.length})`
                : 'Print All A5'}
            </span>
          </button>
        </div>
      </div>

      {/* Date & Filter Controls */}
      <div className="space-y-3 pb-5 border-b border-slate-200">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className="block text-[11px] font-medium text-slate-500 mb-1">
              Date Type
            </span>
            <div className="inline-flex border border-slate-200 rounded-lg p-0.5 bg-slate-50">
              {(
                [
                  { id: 'order', label: 'Order Date' },
                  { id: 'dispatch', label: 'Dispatch Date' },
                ] as Array<{ id: OrderDateBasis; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`orders-basis-${opt.id}`}
                  onClick={() => setDateBasis(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    dateBasis === opt.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="orders-date-input"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              {dateBasis === 'dispatch' ? 'Dispatch Date' : 'Order Date'}
            </label>
            <div className="inline-flex items-center border border-slate-200 rounded-lg bg-white overflow-hidden">
              <button
                type="button"
                aria-label="Previous day"
                onClick={() => setSelectedDate((prev) => shiftIsoDate(prev, -1))}
                className="px-2.5 py-2 text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <input
                id="orders-date-input"
                data-testid="orders-date-input"
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="px-2 py-2 text-xs font-mono text-slate-900 bg-white border-x border-slate-200 focus:outline-none"
              />
              <button
                type="button"
                aria-label="Next day"
                onClick={() => setSelectedDate((prev) => shiftIsoDate(prev, 1))}
                className="px-2.5 py-2 text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {selectedDate !== todayIso && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              Today
            </button>
          )}

          {availableDates.length > 1 && (
            <div className="min-w-[160px]">
              <label
                htmlFor="orders-quick-date"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                {dateBasis === 'dispatch' ? 'Dispatch Dates' : 'Dates with Orders'}
              </label>
              <select
                id="orders-quick-date"
                value={availableDates.includes(selectedDate) ? selectedDate : ''}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                {!availableDates.includes(selectedDate) && (
                  <option value="">{formatCompactDateLabel(selectedDate)}</option>
                )}
                {availableDates.map((d) => (
                  <option key={d} value={d}>
                    {formatCompactDateLabel(d)}
                    {d === todayIso ? ' (Today)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <span className="block text-[11px] font-medium text-slate-500 mb-1">
              Channel
            </span>
            <div className="inline-flex border border-slate-200 rounded-lg p-0.5 bg-slate-50">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'field', label: 'Field' },
                  { id: 'telephonic', label: 'Telephonic' },
                ] as Array<{ id: OrderChannelFilter; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChannel(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    channel === opt.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-w-[170px] max-w-[210px]">
            <label
              htmlFor="orders-dispatch-status-filter"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Dispatch Status
            </label>
            <select
              id="orders-dispatch-status-filter"
              data-testid="orders-dispatch-status-filter"
              value={dispatchStatusFilter}
              onChange={(e) =>
                setDispatchStatusFilter(e.target.value as OrderDispatchStatusFilter)
              }
              className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            >
              <option value="all">
                All Statuses
                {totalUnfilteredDispatchCount > 0
                  ? ` (${totalUnfilteredDispatchCount})`
                  : ''}
              </option>
              {ORDER_DISPATCH_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                  {report.dispatchStatusCounts[st] > 0
                    ? ` (${report.dispatchStatusCounts[st]})`
                    : ''}
                </option>
              ))}
            </select>
          </div>

          {canFilterTeam && (
            <div className="min-w-[180px] flex-1 max-w-[230px]">
              <label
                htmlFor="orders-salesperson-filter"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Salesperson
              </label>
              <select
                id="orders-salesperson-filter"
                value={salespersonId}
                onChange={(e) => setSalespersonId(e.target.value)}
                className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="all">
                  {isAdmin ? `All Salespeople (${users.length})` : `Self + Team (${userOptions.length})`}
                </option>
                {userOptions.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="min-w-[160px] flex-1 max-w-[210px]">
            <label
              htmlFor="orders-route-filter"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Route
            </label>
            <select
              id="orders-route-filter"
              value={routeId}
              onChange={(e) => setRouteId(e.target.value)}
              className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            >
              <option value="all">All Routes ({routes.length})</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.name}
                </option>
              ))}
            </select>
          </div>

          {isAdmin && hqs.length > 0 && (
            <div className="min-w-[150px] flex-1 max-w-[190px]">
              <label
                htmlFor="orders-hq-filter"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                HQ
              </label>
              <select
                id="orders-hq-filter"
                value={hqId}
                onChange={(e) => setHqId(e.target.value)}
                className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="all">All HQs ({hqs.length})</option>
                {hqs.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dealer, code, product, or rep..."
              className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset filters</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <section
        aria-label="Daily orders summary"
        className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200 pb-5"
      >
        <div className="pr-4 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Orders</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {report.totals.orderCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {report.totals.totalPaidQty} paid
            {report.totals.totalFreeQty > 0
              ? ` + ${report.totals.totalFreeQty} free`
              : ''}{' '}
            units
          </p>
        </div>
        <div className="pl-4 lg:px-5 lg:border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Dealers Ordered</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {report.totals.dealerCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {report.totals.dealerCount} printable A5 cop
            {report.totals.dealerCount === 1 ? 'y' : 'ies'}
          </p>
        </div>
        <div className="pr-4 pt-4 lg:pt-0 lg:px-5 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Trade + GST</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrencyExact(report.totals.grossTotal)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            GST: {formatCurrencyExact(report.totals.totalGst)}
          </p>
        </div>
        <div className="pl-4 pt-4 lg:pt-0 lg:pl-5">
          <p className="text-xs font-medium text-slate-500">Net Order Value</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatCurrencyExact(report.totals.netTotal)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {report.totals.discountAmount > 0
              ? `Discount: -${formatCurrencyExact(report.totals.discountAmount)}`
              : 'No discount applied'}
          </p>
        </div>
      </section>

      {/* Empty State */}
      {report.orders.length === 0 ? (
        <div className="border border-dashed border-slate-300 rounded-xl py-14 px-6 text-center bg-slate-50/40">
          <ShoppingBag
            className="w-8 h-8 text-slate-300 mx-auto mb-3"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold text-slate-900">
            {dateBasis === 'dispatch'
              ? `No orders scheduled for dispatch on ${report.dateLabel}`
              : `No orders found for ${report.dateLabel}`}
          </h2>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {hasActiveFilters
              ? 'Try clearing your search or route/salesperson filters, or choose a different date.'
              : dateBasis === 'dispatch'
                ? 'Orders whose Date of Dispatch matches this day will appear here ready for A5 landscape printing.'
                : 'Orders booked during field visits or telephonic orders on this date will appear here ready for A5 landscape printing.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:border-slate-500 transition-colors"
              >
                Clear Filters
              </button>
            )}
            {availableDates.length > 0 && availableDates[0] !== selectedDate && (
              <button
                type="button"
                onClick={() => setSelectedDate(availableDates[0])}
                className="px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:border-slate-500 transition-colors"
              >
                Jump to {formatCompactDateLabel(availableDates[0])}
              </button>
            )}
            {onOpenNewVisit && (
              <button
                type="button"
                onClick={onOpenNewVisit}
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                Log Order / Visit
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Sub-tab switcher + Bulk selection controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex border border-slate-200 rounded-lg p-0.5 bg-slate-50">
              <button
                type="button"
                data-testid="orders-subtab-dealers"
                onClick={() => setActiveSubTab('dealers')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeSubTab === 'dealers'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Dealer-Wise Copies ({report.dealerCopies.length})
              </button>
              <button
                type="button"
                data-testid="orders-subtab-list"
                onClick={() => setActiveSubTab('list')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeSubTab === 'list'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Order List ({report.orders.length})
              </button>
            </div>

            {activeSubTab === 'dealers' && (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allDealersSelected}
                    onChange={handleToggleSelectAll}
                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                  />
                  <span>
                    {selectedDealerIds.size > 0
                      ? `${selectedDealerIds.size} of ${report.dealerCopies.length} selected`
                      : 'Select dealers to batch print'}
                  </span>
                </label>
                {selectedDealerIds.size > 0 && (
                  <>
                    {onUpdateDispatchStatus && (
                      <select
                        aria-label="Set dispatch status for selected dealers"
                        data-testid="orders-batch-dispatch-status"
                        defaultValue=""
                        onChange={(e) => {
                          const val = e.target.value as OrderDispatchStatus | '';
                          if (!val) return;
                          const allVisitIds = selectedCopiesList.flatMap(
                            (c) => c.visitIds
                          );
                          void handleChangeDispatchStatus(allVisitIds, val);
                          e.target.value = '';
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md focus:border-slate-500 focus:outline-none"
                      >
                        <option value="">Set status ({selectedCopiesList.length})...</option>
                        {ORDER_DISPATCH_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            Mark {st}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => openPreview(selectedCopiesList, 0)}
                      className="inline-flex items-center gap-1 font-medium text-slate-900 hover:underline underline-offset-2"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Preview Selected ({selectedCopiesList.length})</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Dealer-Wise Order Copies Table */}
          {activeSubTab === 'dealers' && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 pl-4 pr-2 w-10">
                        <span className="sr-only">Select dealer</span>
                      </th>
                      <th className="py-3 px-3 font-medium">Dealer &amp; Ref</th>
                      <th className="py-3 px-3 font-medium">Route · HQ · Rep</th>
                      <th className="py-3 px-3 font-medium">Dispatch Status</th>
                      <th className="py-3 px-3 font-medium text-right">Orders / Items</th>
                      <th className="py-3 px-3 font-medium text-right">Units</th>
                      <th className="py-3 px-3 font-medium text-right">Net Payable</th>
                      <th className="py-3 pl-3 pr-4 font-medium text-right">
                        A5 Landscape Copy
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {report.dealerCopies.map((copy) => {
                      const isChecked = selectedDealerIds.has(copy.dealerId);
                      const isUpdating = copy.visitIds.some((id) =>
                        updatingVisitIds.has(id)
                      );
                      return (
                        <tr
                          key={copy.dealerId}
                          data-testid={`dealer-order-row-${copy.dealerId}`}
                          className={
                            isChecked ? 'bg-slate-50/90' : 'hover:bg-slate-50/60'
                          }
                        >
                          <td className="py-3 pl-4 pr-2 align-middle">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleDealer(copy.dealerId)}
                              aria-label={`Select ${copy.dealerName}`}
                              className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                            />
                          </td>
                          <td className="py-3 px-3 align-middle min-w-[200px]">
                            <button
                              type="button"
                              onClick={() =>
                                onSelectDealer
                                  ? onSelectDealer(copy.dealerId)
                                  : openPreview([copy], 0)
                              }
                              className="font-semibold text-slate-900 hover:underline underline-offset-2 text-left"
                            >
                              {copy.dealerName}
                            </button>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                              {copy.dealerCode ? `${copy.dealerCode} · ` : ''}
                              {copy.slipRef}
                              {copy.dealerPhone ? ` · ${copy.dealerPhone}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-3 align-middle min-w-[180px]">
                            <p className="text-slate-900">{copy.routeName}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {copy.hqName} · {copy.salespersonNames.join(', ')}
                            </p>
                            {dateBasis === 'dispatch'
                              ? copy.orderDateLabel && (
                                  <p className="text-[11px] font-mono tabular-nums text-slate-700 mt-0.5">
                                    Order: {copy.orderDateLabel}
                                  </p>
                                )
                              : copy.dispatchDateLabel && (
                                  <p className="text-[11px] font-mono tabular-nums text-slate-700 mt-0.5">
                                    Dispatch: {copy.dispatchDateLabel}
                                  </p>
                                )}
                          </td>
                          <td className="py-3 px-3 align-middle whitespace-nowrap">
                            {onUpdateDispatchStatus ? (
                              <select
                                aria-label={`Dispatch status for ${copy.dealerName}`}
                                data-testid={`dealer-dispatch-status-${copy.dealerId}`}
                                value={
                                  copy.hasMixedDispatchStatus
                                    ? 'MIXED'
                                    : copy.dispatchStatus
                                }
                                disabled={isUpdating}
                                onChange={(e) => {
                                  const next = e.target.value;
                                  if (next === 'MIXED') return;
                                  void handleChangeDispatchStatus(
                                    copy.visitIds,
                                    next as OrderDispatchStatus
                                  );
                                }}
                                className={`px-2 py-1 text-[11px] font-medium border rounded-md focus:outline-none focus:ring-1 focus:ring-slate-400 disabled:opacity-50 ${
                                  copy.hasMixedDispatchStatus
                                    ? 'bg-slate-50 text-slate-700 border-slate-300'
                                    : DISPATCH_STATUS_STYLES[copy.dispatchStatus]
                                }`}
                              >
                                {copy.hasMixedDispatchStatus && (
                                  <option value="MIXED">Mixed</option>
                                )}
                                {ORDER_DISPATCH_STATUSES.map((st) => (
                                  <option
                                    key={st}
                                    value={st}
                                    className="bg-white text-slate-900"
                                  >
                                    {st}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span
                                className={`inline-flex px-2 py-0.5 text-[11px] font-medium border rounded-md ${
                                  copy.hasMixedDispatchStatus
                                    ? 'bg-slate-50 text-slate-700 border-slate-300'
                                    : DISPATCH_STATUS_STYLES[copy.dispatchStatus]
                                }`}
                              >
                                {copy.hasMixedDispatchStatus
                                  ? 'Mixed'
                                  : copy.dispatchStatus}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 align-middle text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                            {copy.orderCount} order{copy.orderCount === 1 ? '' : 's'}
                            <span className="text-slate-400"> · </span>
                            {copy.items.length} item{copy.items.length === 1 ? '' : 's'}
                          </td>
                          <td className="py-3 px-3 align-middle text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                            {copy.totalPaidQty}
                            {copy.totalFreeQty > 0 ? (
                              <span className="text-slate-500">
                                {' '}
                                +{copy.totalFreeQty}F
                              </span>
                            ) : null}
                          </td>
                          <td className="py-3 px-3 align-middle text-right font-mono tabular-nums whitespace-nowrap">
                            <p className="font-semibold text-slate-900">
                              {formatCurrencyExact(copy.netTotal)}
                            </p>
                            {copy.discountAmount > 0 && (
                              <p className="text-[11px] text-slate-500">
                                Disc -{formatCurrencyExact(copy.discountAmount)}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pl-3 pr-4 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                data-testid={`preview-a5-${copy.dealerId}`}
                                onClick={() => openPreview([copy], 0)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Preview</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`print-a5-${copy.dealerId}`}
                                onClick={() => handlePrintCopies([copy])}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
                              >
                                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Print A5</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`pdf-a5-${copy.dealerId}`}
                                onClick={() => handleDownloadPdf([copy])}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                              >
                                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>PDF</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Individual Order List Table */}
          {activeSubTab === 'list' && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 pl-4 pr-3 font-medium">Time</th>
                      <th className="py-3 px-3 font-medium">Dealer</th>
                      <th className="py-3 px-3 font-medium">Type &amp; Status</th>
                      <th className="py-3 px-3 font-medium">Salesperson · Route</th>
                      <th className="py-3 px-3 font-medium">Dispatch Status</th>
                      <th className="py-3 px-3 font-medium text-right">Items / Qty</th>
                      <th className="py-3 px-3 font-medium text-right">Net Total</th>
                      <th className="py-3 pl-3 pr-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {report.orders.map((order) => {
                      const visit = visitsById.get(order.visitId);
                      const dealerCopy = report.dealerCopies.find(
                        (c) => c.dealerId === order.dealerId
                      );
                      const isUpdating = updatingVisitIds.has(order.visitId);
                      return (
                        <tr
                          key={order.visitId}
                          className="hover:bg-slate-50/60"
                        >
                          <td className="py-3 pl-4 pr-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {order.time ? formatTime12h(order.time) : '—'}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-slate-900">
                              {order.dealerName}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {order.dealerCode || order.dealerCity || '—'}
                            </p>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <p className="text-slate-900">{order.purpose}</p>
                            <p
                              className={`text-[11px] mt-0.5 ${
                                order.status === 'Completed'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {order.status}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            <p className="text-slate-900">{order.salespersonName}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {order.routeName}
                              {dateBasis === 'dispatch'
                                ? ` · Order ${formatCompactDateLabel(order.date)}`
                                : order.dispatchDate
                                  ? ` · Dispatch ${formatCompactDateLabel(order.dispatchDate)}`
                                  : ''}
                            </p>
                          </td>
                          <td className="py-3 px-3 align-middle whitespace-nowrap">
                            {onUpdateDispatchStatus ? (
                              <select
                                aria-label={`Dispatch status for ${order.dealerName}`}
                                data-testid={`order-dispatch-status-${order.visitId}`}
                                value={order.dispatchStatus}
                                disabled={isUpdating}
                                onChange={(e) =>
                                  void handleChangeDispatchStatus(
                                    [order.visitId],
                                    e.target.value as OrderDispatchStatus
                                  )
                                }
                                className={`px-2 py-1 text-[11px] font-medium border rounded-md focus:outline-none focus:ring-1 focus:ring-slate-400 disabled:opacity-50 ${DISPATCH_STATUS_STYLES[order.dispatchStatus]}`}
                              >
                                {ORDER_DISPATCH_STATUSES.map((st) => (
                                  <option
                                    key={st}
                                    value={st}
                                    className="bg-white text-slate-900"
                                  >
                                    {st}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span
                                className={`inline-flex px-2 py-0.5 text-[11px] font-medium border rounded-md ${DISPATCH_STATUS_STYLES[order.dispatchStatus]}`}
                              >
                                {order.dispatchStatus}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                            {order.items.length} item
                            {order.items.length === 1 ? '' : 's'} · {order.paidUnits}
                            {order.freeUnits > 0 ? `+${order.freeUnits}F` : ''}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap font-semibold text-slate-900">
                            {formatCurrencyExact(order.netTotal)}
                          </td>
                          <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {visit && (
                                <button
                                  type="button"
                                  onClick={() => onSelectVisit(visit)}
                                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                                >
                                  Details
                                </button>
                              )}
                              {dealerCopy && (
                                <button
                                  type="button"
                                  onClick={() => handlePrintCopies([dealerCopy])}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors"
                                >
                                  <Printer className="w-3 h-3" aria-hidden="true" />
                                  <span>A5</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* A5 Landscape Print Preview Modal */}
      {previewCopies && activePreviewCopy && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="A5 landscape order copy preview"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Toolbar */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-slate-900 truncate">
                  A5 Landscape Preview · {activePreviewCopy.dealerName}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Page size: 210mm × 148mm (A5 Landscape)
                  {previewCopies.length > 1
                    ? ` · Copy ${previewIndex + 1} of ${previewCopies.length}`
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {previewCopies.length > 1 && (
                  <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden mr-1">
                    <button
                      type="button"
                      disabled={previewIndex === 0}
                      onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                      aria-label="Previous dealer copy"
                      className="px-2 py-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="px-2.5 text-[11px] font-mono tabular-nums text-slate-700 border-x border-slate-200">
                      {previewIndex + 1}/{previewCopies.length}
                    </span>
                    <button
                      type="button"
                      disabled={previewIndex >= previewCopies.length - 1}
                      onClick={() =>
                        setPreviewIndex((i) =>
                          Math.min(previewCopies.length - 1, i + 1)
                        )
                      }
                      aria-label="Next dealer copy"
                      className="px-2 py-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleDownloadPdf(previewCopies)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Download PDF
                    {previewCopies.length > 1 ? ` (${previewCopies.length})` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handlePrintCopies(previewCopies)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Print A5
                    {previewCopies.length > 1 ? ` (${previewCopies.length})` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewCopies(null)}
                  aria-label="Close preview"
                  className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Paper Stage */}
            <div className="flex-1 overflow-auto bg-slate-100 p-4 sm:p-6 flex justify-center">
              <div className="w-[210mm] min-w-[680px] min-h-[148mm] shadow-lg bg-white">
                <DealerOrderPrintSlip
                  copy={activePreviewCopy}
                  className="min-h-[148mm] border-slate-200"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hidden A5 Landscape Print Portal rendered directly under <body> */}
      {typeof document !== 'undefined' &&
        printCopies.length > 0 &&
        createPortal(
          <div className="print-a5-portal" aria-hidden="true">
            {printCopies.map((copy) => (
              <div key={copy.dealerId} className="print-a5-page">
                <DealerOrderPrintSlip
                  copy={copy}
                  className="w-full h-full border-slate-400"
                />
              </div>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
