import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Search,
} from 'lucide-react';
import { Dealer, HQ, Product, Route, UserProfile, Visit } from '../types';
import {
  formatCompactDateLabel,
  getAvailableSummaryDates,
  shiftIsoDate,
} from '../utils/monthlySummary';
import {
  DailyUserSection,
  TeamScopeMode,
  buildDailyUserWiseReport,
} from '../utils/userWiseReports';
import {
  downloadDailyUserWiseCsv,
  downloadDailyUserWisePdf,
} from '../utils/userWiseReportsExport';
import {
  buildOrdersExcelReport,
  downloadOrdersExcelReport,
} from '../utils/ordersExcelReport';
import {
  formatCurrency,
  formatCurrencyExact,
  formatTime12h,
} from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { StatusText } from './StatusText';

type DailyDetailTab = 'all' | 'visits' | 'orders' | 'products';

export interface DailyUserReportViewProps {
  todayIso: string;
  isAdmin: boolean;
  currentUser: UserProfile;
  accessibleUsers: UserProfile[];
  allowedUserIds: string[];
  dailyVisitGoal: number;
  users: UserProfile[];
  hqs: HQ[];
  routes: Route[];
  dealers: Dealer[];
  products: Product[];
  visits: Visit[];
  onSelectVisit?: (visit: Visit) => void;
  onSelectDealer?: (dealerId: string) => void;
  onNotify?: (message: string) => void;
}

export function DailyUserReportView({
  todayIso,
  isAdmin,
  currentUser,
  accessibleUsers,
  allowedUserIds,
  dailyVisitGoal,
  users,
  hqs,
  routes,
  dealers,
  products,
  visits,
  onSelectVisit,
  onSelectDealer,
  onNotify,
}: DailyUserReportViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [scopeMode, setScopeMode] = useState<TeamScopeMode>('all');
  const [selectedUserId, setSelectedUserId] = useState<string>('all');
  const [hqId, setHqId] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [detailTab, setDetailTab] = useState<DailyDetailTab>('all');
  const [showInactiveUsers, setShowInactiveUsers] = useState<boolean>(false);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);

  const allowedUidSet = useMemo(() => {
    if (isAdmin) return null;
    return new Set([...allowedUserIds, currentUser.uid].filter(Boolean));
  }, [isAdmin, allowedUserIds, currentUser.uid]);

  const subordinateCount = useMemo(() => {
    if (isAdmin) {
      return Math.max(0, users.filter((u) => u.uid !== currentUser.uid).length);
    }
    return Math.max(0, (allowedUidSet?.size ?? 1) - 1);
  }, [isAdmin, users, currentUser.uid, allowedUidSet]);

  const canFilterTeam = isAdmin || subordinateCount > 0;

  const scopedVisitsPool = useMemo(
    () =>
      isAdmin
        ? visits
        : visits.filter(
            (v) => allowedUidSet?.has(v.ownerId) ?? v.ownerId === currentUser.uid
          ),
    [isAdmin, visits, allowedUidSet, currentUser.uid]
  );

  const visitsById = useMemo(
    () => new Map(scopedVisitsPool.map((v) => [v.id, v])),
    [scopedVisitsPool]
  );

  const availableDates = useMemo(
    () => getAvailableSummaryDates(scopedVisitsPool, todayIso),
    [scopedVisitsPool, todayIso]
  );

  const userOptions = useMemo(() => {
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

  const report = useMemo(
    () =>
      buildDailyUserWiseReport({
        date: selectedDate,
        isAdmin,
        currentUserId: currentUser.uid,
        allowedUserIds: isAdmin ? undefined : allowedUserIds,
        scopeMode,
        selectedUserId: canFilterTeam ? selectedUserId : currentUser.uid,
        hqId: isAdmin ? hqId : 'all',
        search,
        visits: scopedVisitsPool,
        dealers,
        routes,
        hqs,
        users: isAdmin ? users : accessibleUsers,
        products,
      }),
    [
      selectedDate,
      isAdmin,
      currentUser.uid,
      allowedUserIds,
      scopeMode,
      canFilterTeam,
      selectedUserId,
      hqId,
      search,
      scopedVisitsPool,
      dealers,
      routes,
      hqs,
      users,
      accessibleUsers,
      products,
    ]
  );

  const displayedSections = useMemo(() => {
    if (selectedUserId !== 'all' || report.userSections.length <= 1) {
      return report.userSections;
    }
    if (showInactiveUsers) return report.userSections;
    return report.userSections.filter((s) => s.hasActivity);
  }, [report.userSections, selectedUserId, showInactiveUsers]);

  const inactiveUsersCount = useMemo(
    () => report.userSections.filter((s) => !s.hasActivity).length,
    [report.userSections]
  );

  const handleExportCsv = () => {
    const file = downloadDailyUserWiseCsv(
      report,
      COMPANY_PROFILE.name,
      COMPANY_PROFILE.address
    );
    onNotify?.(`Exported Daily User-Wise Report to ${file}.`);
  };

  const handleExportPdf = () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const file = downloadDailyUserWisePdf(
        report,
        COMPANY_PROFILE.name,
        COMPANY_PROFILE.address,
        todayIso
      );
      onNotify?.(`Exported Daily User-Wise PDF (${file}).`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportOrdersExcel = () => {
    const targetAllowed = report.userSections.map((s) => s.userId);
    if (targetAllowed.length === 0) {
      onNotify?.(`No orders recorded for ${report.dateLabel} under current filters.`);
      return;
    }
    const ordersReport = buildOrdersExcelReport({
      isAdmin: false,
      currentUserId: currentUser.uid,
      allowedUserIds: targetAllowed,
      salespersonId: selectedUserId !== 'all' ? selectedUserId : 'all',
      hqId: isAdmin ? hqId : 'all',
      dateFrom: report.date,
      dateTo: report.date,
      visits: scopedVisitsPool,
      dealers,
      routes,
      hqs,
      users: isAdmin ? users : accessibleUsers,
      products,
    });
    if (ordersReport.totalOrders === 0) {
      onNotify?.(`No orders recorded for ${report.dateLabel} under current filters.`);
      return;
    }
    const res = downloadOrdersExcelReport({
      report: ordersReport,
      companyName: COMPANY_PROFILE.name,
      companyAddress: COMPANY_PROFILE.address,
      generatedDateIso: todayIso,
      filenameHint: report.date,
    });
    onNotify?.(
      `Exported ${res.totalOrders} order${res.totalOrders === 1 ? '' : 's'} to ${res.filename}.`
    );
  };

  const detailTabs: Array<{ id: DailyDetailTab; label: string }> = [
    { id: 'all', label: 'All Details' },
    { id: 'visits', label: `Visit Detail (${report.allVisitDetails.length})` },
    { id: 'orders', label: `Orders Detail (${report.allOrderDetails.length})` },
    { id: 'products', label: `Product Sold (${report.allProductsSold.length})` },
  ];

  const renderUserSection = (section: DailyUserSection) => {
    const showVisits = detailTab === 'all' || detailTab === 'visits';
    const showOrders = detailTab === 'all' || detailTab === 'orders';
    const showProducts = detailTab === 'all' || detailTab === 'products';
    const prodTotalVal = section.productsSold.reduce(
      (sum, p) => sum + p.totalValue,
      0
    );

    return (
      <section
        key={section.userId}
        data-testid={`daily-user-section-${section.userId}`}
        className="border border-slate-200 rounded-xl bg-white overflow-hidden"
      >
        {/* User Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {section.displayName}
                {section.isSelf ? ' (You)' : ''}
              </h3>
              <span className="font-mono text-xs font-semibold text-slate-600">
                {section.roleLabel}
              </span>
              {section.employeeId && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-xs text-slate-500">
                    {section.employeeId}
                  </span>
                </>
              )}
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-slate-500">{section.hqName}</span>
              {section.dailyRouteName && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs text-slate-700">
                    Beat: {section.dailyRouteName}
                  </span>
                </>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {section.relationship}
              {section.managerName && !section.isSelf
                ? ` · Reports to ${section.managerName}`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-700 shrink-0">
            <span>
              Visits{' '}
              <strong className="font-semibold text-slate-900">
                {section.completedVisits}/{section.totalVisits}
              </strong>
              {dailyVisitGoal > 0 ? ` (Goal ${dailyVisitGoal})` : ''}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>
              Orders{' '}
              <strong className="font-semibold text-slate-900">
                {section.orderCount}
              </strong>
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>
              Units{' '}
              <strong className="font-semibold text-slate-900">
                {section.totalUnits.toLocaleString('en-IN')}
              </strong>
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="font-semibold text-slate-900">
              {formatCurrency(section.completedRevenue)}
              {section.pendingOrderValue > 0
                ? ` (+${formatCurrency(section.pendingOrderValue)} open)`
                : ''}
            </span>
          </div>
        </div>

        {!section.hasActivity ? (
          <div className="px-5 py-6 text-xs text-slate-500">
            No visits, orders, or product sales recorded for {section.displayName} on{' '}
            {report.compactDateLabel}.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {/* 1. Visit Detail */}
            {showVisits && (
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-900">
                    01. Visit Detail
                  </h4>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {section.visitDetails.length} visit
                    {section.visitDetails.length === 1 ? '' : 's'}
                  </span>
                </div>

                {section.visitDetails.length === 0 ? (
                  <p className="text-xs text-slate-400">No visits logged.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                          <th className="py-2 pr-3 font-medium">Party (Dealer)</th>
                          <th className="py-2 px-3 font-medium">Route</th>
                          <th className="py-2 px-3 font-medium">Purpose</th>
                          <th className="py-2 px-3 font-medium">Status</th>
                          <th className="py-2 px-3 font-medium whitespace-nowrap">
                            Check-in / Out
                          </th>
                          <th className="py-2 px-3 font-medium">Outcome / Notes</th>
                          <th className="py-2 pl-3 font-medium text-right whitespace-nowrap">
                            Order Value (₹)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {section.visitDetails.map((v) => {
                          const fullVisit = visitsById.get(v.visitId);
                          return (
                            <tr key={v.visitId} className="hover:bg-slate-50/70">
                              <td className="py-2.5 pr-3 align-top">
                                {fullVisit && onSelectVisit ? (
                                  <button
                                    type="button"
                                    onClick={() => onSelectVisit(fullVisit)}
                                    className="font-medium text-slate-900 hover:underline underline-offset-2 text-left"
                                  >
                                    {v.dealerName}
                                  </button>
                                ) : (
                                  <p className="font-medium text-slate-900">
                                    {v.dealerName}
                                  </p>
                                )}
                                <p className="text-[11px] text-slate-500">
                                  <span className="font-mono">{v.dealerCode}</span>
                                  {v.city ? ` · ${v.city}` : ''}
                                </p>
                              </td>
                              <td className="py-2.5 px-3 align-top text-slate-600 whitespace-nowrap">
                                {v.routeName}
                              </td>
                              <td className="py-2.5 px-3 align-top text-slate-700 whitespace-nowrap">
                                {v.purpose}
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <StatusText status={v.status} />
                              </td>
                              <td className="py-2.5 px-3 align-top font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {v.checkInTime ? (
                                  <>
                                    {formatTime12h(v.checkInTime)}
                                    {v.checkOutTime
                                      ? ` – ${formatTime12h(v.checkOutTime)}`
                                      : ''}
                                    {v.durationMinutes !== null
                                      ? ` (${v.durationMinutes}m)`
                                      : ''}
                                  </>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 align-top text-slate-600 max-w-[220px] truncate">
                                {v.outcome || v.notes || '—'}
                              </td>
                              <td className="py-2.5 pl-3 align-top text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                                {v.orderValue > 0
                                  ? formatCurrency(v.orderValue)
                                  : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 2. Orders Detail */}
            {showOrders && (
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-900">
                    02. Orders Detail
                  </h4>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {section.orderDetails.length} order
                    {section.orderDetails.length === 1 ? '' : 's'} ·{' '}
                    {formatCurrency(section.combinedOrderValue)}
                  </span>
                </div>

                {section.orderDetails.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No orders booked on {report.compactDateLabel}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                          <th className="py-2 pr-3 font-medium">Party (Dealer)</th>
                          <th className="py-2 px-3 font-medium">Order Type</th>
                          <th className="py-2 px-3 font-medium">Status</th>
                          <th className="py-2 px-3 font-medium">Items Ordered</th>
                          <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                            Qty
                          </th>
                          <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                            Taxable + GST
                          </th>
                          <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                            Discount
                          </th>
                          <th className="py-2 pl-3 font-medium text-right whitespace-nowrap">
                            Net Value (₹)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {section.orderDetails.map((o) => {
                          const fullVisit = visitsById.get(o.visitId);
                          return (
                            <tr key={o.visitId} className="hover:bg-slate-50/70">
                              <td className="py-2.5 pr-3 align-top">
                                {fullVisit && onSelectVisit ? (
                                  <button
                                    type="button"
                                    onClick={() => onSelectVisit(fullVisit)}
                                    className="font-medium text-slate-900 hover:underline underline-offset-2 text-left"
                                  >
                                    {o.dealerName}
                                  </button>
                                ) : onSelectDealer ? (
                                  <button
                                    type="button"
                                    onClick={() => onSelectDealer(o.dealerId)}
                                    className="font-medium text-slate-900 hover:underline underline-offset-2 text-left"
                                  >
                                    {o.dealerName}
                                  </button>
                                ) : (
                                  <p className="font-medium text-slate-900">
                                    {o.dealerName}
                                  </p>
                                )}
                                <p className="text-[11px] text-slate-500">
                                  <span className="font-mono">{o.dealerCode}</span> ·{' '}
                                  {o.routeName}
                                </p>
                              </td>
                              <td className="py-2.5 px-3 align-top text-slate-700 whitespace-nowrap">
                                {o.purpose}
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <StatusText status={o.status} />
                              </td>
                              <td className="py-2.5 px-3 align-top text-slate-600 max-w-[240px]">
                                <p className="line-clamp-2">{o.itemsSummary}</p>
                              </td>
                              <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                                {o.paidUnits.toLocaleString('en-IN')}
                                {o.freeUnits > 0 && (
                                  <span className="block text-[11px] text-emerald-700">
                                    +{o.freeUnits} free
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {o.taxableSubtotal > 0 ? (
                                  <>
                                    {formatCurrencyExact(o.taxableSubtotal)}
                                    {o.gstAmount > 0 && (
                                      <span className="block text-[11px] text-slate-400">
                                        +{formatCurrencyExact(o.gstAmount)} GST
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {o.discountAmount > 0
                                  ? `-${formatCurrencyExact(o.discountAmount)}`
                                  : '—'}
                              </td>
                              <td className="py-2.5 pl-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                {formatCurrency(o.netOrderValue)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50/90 border-t border-slate-200 text-xs font-semibold text-slate-900">
                          <td colSpan={4} className="py-2 pr-3 pl-2">
                            Orders Subtotal ({section.orderDetails.length})
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {section.paidUnits.toLocaleString('en-IN')}
                            {section.freeUnits > 0 ? ` +${section.freeUnits}F` : ''}
                          </td>
                          <td colSpan={2} />
                          <td className="py-2 pl-3 text-right font-mono tabular-nums">
                            {formatCurrency(section.combinedOrderValue)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 3. Product Sold */}
            {showProducts && (
              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-900">
                    03. Product Sold
                  </h4>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {section.productsSold.length} SKU
                    {section.productsSold.length === 1 ? '' : 's'} ·{' '}
                    {section.totalUnits.toLocaleString('en-IN')} units
                  </span>
                </div>

                {section.productsSold.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No itemized products sold on {report.compactDateLabel}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                          <th className="py-2 pr-3 font-medium">Product</th>
                          <th className="py-2 px-3 font-medium">Category / Pack</th>
                          <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                            Parties
                          </th>
                          <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                            Orders
                          </th>
                          <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                            Paid Qty
                          </th>
                          <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                            Free Qty
                          </th>
                          <th className="py-2 px-3 font-medium text-right whitespace-nowrap">
                            Avg Rate (₹)
                          </th>
                          <th className="py-2 pl-3 font-medium text-right whitespace-nowrap">
                            Total Value (₹)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {section.productsSold.map((p) => (
                          <tr key={p.productId} className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-3 align-top">
                              <p className="font-medium text-slate-900">
                                {p.productName}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500">
                                {p.productCode}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 align-top text-slate-600 whitespace-nowrap">
                              {p.category}
                              {p.packSize ? ` · ${p.packSize}` : ''}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                              {p.partyCount}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                              {p.orderCount}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-900">
                              {p.paidQuantity.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-emerald-700">
                              {p.freeQuantity > 0
                                ? p.freeQuantity.toLocaleString('en-IN')
                                : '—'}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              {p.avgRate > 0 ? formatCurrencyExact(p.avgRate) : '—'}
                            </td>
                            <td className="py-2.5 pl-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                              {formatCurrency(p.totalValue)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50/90 border-t border-slate-200 text-xs font-semibold text-slate-900">
                          <td colSpan={4} className="py-2 pr-3 pl-2">
                            Total ({section.productsSold.length} product
                            {section.productsSold.length === 1 ? '' : 's'})
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {section.paidUnits.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700">
                            {section.freeUnits > 0
                              ? section.freeUnits.toLocaleString('en-IN')
                              : '—'}
                          </td>
                          <td />
                          <td className="py-2 pl-3 text-right font-mono tabular-nums">
                            {formatCurrency(prodTotalVal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-6" data-testid="daily-user-report-view">
      {/* Sub-header & Export Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Daily Report (User Wise) — {report.dateLabel}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {report.scopeLabel} · Visit Detail, Orders Detail &amp; Product Sold
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={handleExportOrdersExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 hover:border-emerald-300 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            <span>Orders Excel</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{exportingPdf ? 'Generating PDF...' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3 pb-4 border-b border-slate-200">
        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label
              htmlFor="daily-user-report-date"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Report Date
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
                id="daily-user-report-date"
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
                htmlFor="daily-user-quick-date"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Dates with Activity
              </label>
              <select
                id="daily-user-quick-date"
                value={availableDates.includes(selectedDate) ? selectedDate : ''}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                {!availableDates.includes(selectedDate) && (
                  <option value="">{formatCompactDateLabel(selectedDate)}</option>
                )}
                {availableDates.map((dateKey) => (
                  <option key={dateKey} value={dateKey}>
                    {formatCompactDateLabel(dateKey)}
                    {dateKey === todayIso ? ' (Today)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {canFilterTeam && (
            <div className="min-w-[180px] flex-1 sm:flex-initial">
              <label
                htmlFor="daily-user-filter"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Select User
              </label>
              <select
                id="daily-user-filter"
                value={selectedUserId}
                onChange={(e) => {
                  setSelectedUserId(e.target.value);
                  if (e.target.value !== 'all') setScopeMode('all');
                }}
                className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="all">
                  {isAdmin
                    ? 'All Users'
                    : `All (Self + ${subordinateCount} Subordinate${subordinateCount === 1 ? '' : 's'})`}
                </option>
                {userOptions.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isAdmin && (
            <div className="min-w-[160px] flex-1 sm:flex-initial">
              <label
                htmlFor="daily-user-hq-filter"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Headquarters (HQ)
              </label>
              <select
                id="daily-user-hq-filter"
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

          <div className="relative min-w-[180px] flex-1">
            <label
              htmlFor="daily-user-search"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Search
            </label>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="daily-user-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search user, dealer, route, product..."
                className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {canFilterTeam && selectedUserId === 'all' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="User scope mode"
              className="inline-flex border border-slate-200 rounded-lg overflow-hidden bg-white"
            >
              {(
                [
                  {
                    id: 'all',
                    label: isAdmin ? 'All Users' : 'Self + Subordinates',
                  },
                  { id: 'self', label: 'Self Only' },
                  {
                    id: 'subordinates',
                    label: isAdmin ? 'Field Team' : 'Subordinates Only',
                  },
                ] as Array<{ id: TeamScopeMode; label: string }>
              ).map((opt, idx) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setScopeMode(opt.id);
                    setSelectedUserId('all');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    idx > 0 ? 'border-l border-slate-200' : ''
                  } ${
                    scopeMode === opt.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {inactiveUsersCount > 0 && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showInactiveUsers}
                  onChange={(e) => setShowInactiveUsers(e.target.checked)}
                  className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                />
                <span>
                  Show users with no visits ({inactiveUsersCount})
                </span>
              </label>
            )}
          </div>
        )}
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200">
        <div className="py-4 pr-4 border-b lg:border-b-0 border-r border-slate-200">
          <p className="text-xs text-slate-500">Visits Completed</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {report.completedVisits}
            <span className="text-sm font-normal text-slate-400">
              {' '}
              / {report.totalVisits}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {report.completionRatePct}% rate · {report.activeUsersCount}/
            {report.totalUsersInScope} active
          </p>
        </div>

        <div className="py-4 pl-4 lg:px-4 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs text-slate-500">Orders Booked</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {report.totalOrders}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {report.uniqueDealersVisited} dealer
            {report.uniqueDealersVisited === 1 ? '' : 's'} visited
          </p>
        </div>

        <div className="py-4 pr-4 lg:px-4 border-r border-slate-200">
          <p className="text-xs text-slate-500">Products Sold</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {report.totalUnits.toLocaleString('en-IN')}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">
              units
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {report.distinctProductsSold} SKU
            {report.distinctProductsSold === 1 ? '' : 's'}
            {report.totalFreeUnits > 0
              ? ` · ${report.totalFreeUnits} free`
              : ''}
          </p>
        </div>

        <div className="py-4 pl-4">
          <p className="text-xs text-slate-500">Total Order Value</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(report.completedRevenue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {report.pendingOrderValue > 0
              ? `+ ${formatCurrency(report.pendingOrderValue)} open`
              : 'Completed orders'}
          </p>
        </div>
      </div>

      {/* User-Wise Overview Table (when multiple users are in scope) */}
      {canFilterTeam && report.userSections.length > 1 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              User-Wise Daily Summary
            </h3>
            <span className="text-xs text-slate-500">
              Click any user to inspect only their Visit, Order &amp; Product details
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-2.5 pl-4 pr-3 font-medium">User</th>
                  <th className="py-2.5 px-3 font-medium">HQ</th>
                  <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                    Visits (Done)
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                    Dealers
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                    Orders
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                    Products Sold
                  </th>
                  <th className="py-2.5 pl-3 pr-4 font-medium text-right whitespace-nowrap">
                    Order Value (₹)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {report.userSections.map((u) => (
                  <tr
                    key={u.userId}
                    className={`hover:bg-slate-50/80 ${
                      u.isSelf ? 'bg-slate-50/40' : ''
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-3 align-top">
                      <button
                        type="button"
                        onClick={() => setSelectedUserId(u.userId)}
                        className="font-medium text-slate-900 hover:underline underline-offset-2 text-left"
                      >
                        {u.displayName}
                        {u.isSelf ? ' (You)' : ''}
                      </button>
                      <p className="text-[11px] text-slate-500">
                        <span className="font-mono font-semibold text-slate-600">
                          {u.roleLabel}
                        </span>
                        {' · '}
                        {u.relationship}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 align-top text-slate-600 whitespace-nowrap">
                      {u.hqName}
                    </td>
                    <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {u.completedVisits}/{u.totalVisits}
                    </td>
                    <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                      {u.uniqueDealersVisited}
                    </td>
                    <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                      {u.orderCount}
                    </td>
                    <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {u.totalUnits.toLocaleString('en-IN')} units
                      {u.distinctProductsSold > 0 && (
                        <span className="block text-[11px] text-slate-400">
                          {u.distinctProductsSold} SKU
                          {u.distinctProductsSold === 1 ? '' : 's'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 pr-4 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatCurrency(u.completedRevenue)}
                      {u.pendingOrderValue > 0 && (
                        <span className="block font-normal text-[11px] text-slate-400">
                          +{formatCurrency(u.pendingOrderValue)} open
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50/90 border-t border-slate-200 text-xs font-semibold text-slate-900">
                  <td colSpan={2} className="py-2.5 pl-4 pr-3">
                    Total ({report.userSections.length} user
                    {report.userSections.length === 1 ? '' : 's'})
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {report.completedVisits}/{report.totalVisits}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {report.uniqueDealersVisited}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {report.totalOrders}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {report.totalUnits.toLocaleString('en-IN')} units
                  </td>
                  <td className="py-2.5 pl-3 pr-4 text-right font-mono tabular-nums">
                    {formatCurrency(report.completedRevenue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Detail Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Daily report detail sections"
          className="inline-flex flex-wrap border border-slate-200 rounded-lg overflow-hidden bg-white"
        >
          {detailTabs.map((tab, idx) => {
            const active = detailTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`daily-detail-tab-${tab.id}`}
                onClick={() => setDetailTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  idx > 0 ? 'border-l border-slate-200' : ''
                } ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {canFilterTeam && selectedUserId !== 'all' && (
          <button
            type="button"
            onClick={() => setSelectedUserId('all')}
            className="text-xs font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900 whitespace-nowrap"
          >
            Show all users
          </button>
        )}
      </div>

      {/* User-Wise Detailed Breakdown */}
      {displayedSections.length === 0 ? (
        <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
          <p className="text-sm font-medium text-slate-900">
            No user activity recorded for {report.dateLabel}
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Select another date from the date picker above, adjust the user filter, or enable &ldquo;Show users with no visits&rdquo;.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {displayedSections.map((section) => renderUserSection(section))}
        </div>
      )}

      {/* Consolidated Product Sold Table when viewing multiple active users */}
      {canFilterTeam &&
        selectedUserId === 'all' &&
        report.allProductsSold.length > 0 &&
        (detailTab === 'all' || detailTab === 'products') && (
          <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900">
                Consolidated Products Sold — All Selected Users
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {report.allProductsSold.length} SKU
                {report.allProductsSold.length === 1 ? '' : 's'} ·{' '}
                {report.totalUnits.toLocaleString('en-IN')} units
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pl-5 pr-3 font-medium">Product</th>
                    <th className="py-2.5 px-3 font-medium">Category / Pack</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Parties
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Orders
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Paid Qty
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Free Qty
                    </th>
                    <th className="py-2.5 pl-3 pr-5 font-medium text-right whitespace-nowrap">
                      Total Value (₹)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.allProductsSold.map((p) => (
                    <tr key={p.productId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pl-5 pr-3 align-top">
                        <p className="font-medium text-slate-900">
                          {p.productName}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {p.productCode}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 align-top text-slate-600 whitespace-nowrap">
                        {p.category}
                        {p.packSize ? ` · ${p.packSize}` : ''}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                        {p.partyCount}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                        {p.orderCount}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-900">
                        {p.paidQuantity.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-emerald-700">
                        {p.freeQuantity > 0
                          ? p.freeQuantity.toLocaleString('en-IN')
                          : '—'}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(p.totalValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
    </div>
  );
}
