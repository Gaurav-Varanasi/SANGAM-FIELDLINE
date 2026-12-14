import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  X,
} from 'lucide-react';
import { Dealer, HQ, Product, Route, UserProfile, Visit } from '../types';
import {
  ReportPeriodType,
  buildDailySummary,
  buildMonthlySummary,
  formatCompactDateLabel,
  formatMonthYearLabel,
  getAvailableSummaryDates,
  getAvailableSummaryMonths,
  shiftIsoDate,
} from '../utils/monthlySummary';
import {
  downloadMonthlySummaryCsv,
  downloadMonthlySummaryPdf,
} from '../utils/monthlySummaryExport';
import {
  buildOrdersExcelReport,
  downloadOrdersExcelReport,
} from '../utils/ordersExcelReport';
import { formatCurrency, formatShortDate, formatTime12h } from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { StatusText } from './StatusText';

type PreviewTab = 'dealers' | 'items' | 'salespeople' | 'visits';

export interface MonthlySummaryViewProps {
  todayIso: string;
  isAdmin: boolean;
  currentUserId: string;
  allowedUserIds?: string[];
  allowPeriodToggle?: boolean;
  users: UserProfile[];
  hqs: HQ[];
  routes?: Route[];
  dealers: Dealer[];
  products: Product[];
  visits: Visit[];
  periodType?: ReportPeriodType;
  dailyVisitGoal?: number;
  embedded?: boolean;
  onSelectVisit?: (visit: Visit) => void;
  onNotify?: (message: string) => void;
}

export function MonthlySummaryView({
  todayIso,
  isAdmin,
  currentUserId,
  allowedUserIds,
  allowPeriodToggle = false,
  users,
  hqs,
  routes = [],
  dealers,
  products,
  visits,
  periodType = 'monthly',
  dailyVisitGoal,
  embedded = false,
  onSelectVisit,
  onNotify,
}: MonthlySummaryViewProps) {
  const [activePeriod, setActivePeriod] = useState<ReportPeriodType>(periodType);
  const effectivePeriodType = allowPeriodToggle ? activePeriod : periodType;
  const isDaily = effectivePeriodType === 'daily';

  const allowedUidSet = useMemo(() => {
    if (isAdmin) return null;
    const list =
      Array.isArray(allowedUserIds) && allowedUserIds.length > 0
        ? allowedUserIds
        : [currentUserId];
    return new Set([...list, currentUserId].filter(Boolean));
  }, [isAdmin, allowedUserIds, currentUserId]);

  const canFilterTeam = isAdmin || (allowedUidSet !== null && allowedUidSet.size > 1);

  const scopedInputVisits = useMemo(
    () =>
      isAdmin
        ? visits
        : visits.filter((v) => allowedUidSet?.has(v.ownerId) ?? v.ownerId === currentUserId),
    [isAdmin, visits, allowedUidSet, currentUserId]
  );

  const availableMonths = useMemo(
    () => getAvailableSummaryMonths(scopedInputVisits, todayIso),
    [scopedInputVisits, todayIso]
  );

  const availableDates = useMemo(
    () => getAvailableSummaryDates(scopedInputVisits, todayIso),
    [scopedInputVisits, todayIso]
  );

  const [selectedMonth, setSelectedMonth] = useState<string>(
    availableMonths[0] ?? todayIso.slice(0, 7)
  );
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [salespersonId, setSalespersonId] = useState<string>('all');
  const [hqId, setHqId] = useState<string>('all');
  const [previewTab, setPreviewTab] = useState<PreviewTab>('dealers');
  const [exportingPdf, setExportingPdf] = useState(false);

  const visitsById = useMemo(
    () => new Map(scopedInputVisits.map((v) => [v.id, v])),
    [scopedInputVisits]
  );

  const salespersonOptions = useMemo(() => {
    const visibleUsers = isAdmin
      ? users
      : users.filter((u) => allowedUidSet?.has(u.uid));
    const map = new Map<string, string>();
    for (const u of visibleUsers) {
      const baseName = u.displayName || u.email || 'Salesperson';
      const roleTag = formatRoleBadge(u.role);
      const selfTag = u.uid === currentUserId ? ' · You' : '';
      map.set(u.uid, `${baseName} (${roleTag})${selfTag}`);
    }
    return Array.from(map.entries())
      .map(([uid, name]) => ({ uid, name }))
      .sort((a, b) => {
        if (a.uid === currentUserId) return -1;
        if (b.uid === currentUserId) return 1;
        return a.name.localeCompare(b.name);
      });
  }, [isAdmin, users, allowedUidSet, currentUserId]);

  const summary = useMemo(() => {
    const allowedList = isAdmin
      ? undefined
      : Array.from(allowedUidSet ?? [currentUserId]);
    if (isDaily) {
      return buildDailySummary({
        date: selectedDate,
        isAdmin,
        currentUserId,
        allowedUserIds: allowedList,
        salespersonId: canFilterTeam ? salespersonId : currentUserId,
        hqId: isAdmin ? hqId : 'all',
        visits: scopedInputVisits,
        dealers,
        hqs,
        users,
        products,
      });
    }
    return buildMonthlySummary({
      month: selectedMonth,
      isAdmin,
      currentUserId,
      allowedUserIds: allowedList,
      salespersonId: canFilterTeam ? salespersonId : currentUserId,
      hqId: isAdmin ? hqId : 'all',
      visits: scopedInputVisits,
      dealers,
      hqs,
      users,
      products,
    });
  }, [
    isDaily,
    selectedDate,
    selectedMonth,
    isAdmin,
    currentUserId,
    allowedUidSet,
    canFilterTeam,
    salespersonId,
    hqId,
    scopedInputVisits,
    dealers,
    hqs,
    users,
    products,
  ]);

  const handleExportCsv = () => {
    const filename = downloadMonthlySummaryCsv(
      summary,
      COMPANY_PROFILE.name,
      COMPANY_PROFILE.address
    );
    onNotify?.(
      isDaily
        ? `Exported daily report (${summary.periodLabel}) to ${filename}.`
        : `Exported ${summary.monthLabel} summary to ${filename}.`
    );
  };

  const handleExportOrdersExcel = () => {
    const allowedList = isAdmin
      ? undefined
      : Array.from(allowedUidSet ?? [currentUserId]);
    const periodFrom = isDaily ? selectedDate : `${selectedMonth}-01`;
    const periodTo = isDaily ? selectedDate : `${selectedMonth}-31`;
    const ordersReport = buildOrdersExcelReport({
      isAdmin,
      currentUserId,
      allowedUserIds: allowedList,
      salespersonId: canFilterTeam ? salespersonId : currentUserId,
      hqId: isAdmin ? hqId : 'all',
      dateFrom: periodFrom,
      dateTo: periodTo,
      visits: scopedInputVisits,
      dealers,
      routes,
      hqs,
      users,
      products,
    });
    if (ordersReport.totalOrders === 0) {
      onNotify?.(
        isDaily
          ? `No orders found for ${summary.periodLabel} under the current filters.`
          : `No orders found for ${summary.monthLabel} under the current filters.`
      );
      return;
    }
    const res = downloadOrdersExcelReport({
      report: ordersReport,
      companyName: COMPANY_PROFILE.name,
      companyAddress: COMPANY_PROFILE.address,
      generatedDateIso: todayIso,
      filenameHint: isDaily ? selectedDate : selectedMonth,
    });
    onNotify?.(
      `Exported ${res.totalOrders} order${res.totalOrders === 1 ? '' : 's'} (${res.totalItemLines} item row${res.totalItemLines === 1 ? '' : 's'}) to ${res.filename}.`
    );
  };

  const handleExportPdf = () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const filename = downloadMonthlySummaryPdf(
        summary,
        COMPANY_PROFILE.name,
        COMPANY_PROFILE.address,
        todayIso
      );
      onNotify?.(
        isDaily
          ? `Exported daily PDF report (${filename}).`
          : `Exported ${summary.monthLabel} PDF report (${filename}).`
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const tabs: Array<{ id: PreviewTab; label: string }> = [
    { id: 'dealers', label: `Parties (${summary.dealerRows.length})` },
    { id: 'items', label: `Products (${summary.itemRows.length})` },
    ...(canFilterTeam
      ? [{ id: 'salespeople' as const, label: `Salespeople (${summary.salespersonRows.length})` }]
      : []),
    { id: 'visits', label: `Visit Log (${summary.visitRows.length})` },
  ];

  const subordinateCount =
    !isAdmin && allowedUidSet ? Math.max(0, allowedUidSet.size - 1) : 0;

  return (
    <div className="space-y-6">
      {/* Header & Export Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {embedded ? (
            <h2 className="text-base font-semibold text-slate-900">
              {isDaily
                ? `Daily Visits & Orders — ${summary.periodLabel}`
                : `${isAdmin ? 'Monthly Summary' : canFilterTeam ? 'Team Monthly Summary' : 'My Monthly Summary'} — ${summary.monthLabel}`}
            </h2>
          ) : (
            <h3 className="text-base font-semibold text-slate-900">
              {isDaily
                ? summary.periodLabel
                : `${summary.monthLabel} · ${summary.dateRangeLabel}`}
            </h3>
          )}
          <p className="mt-0.5 text-xs text-slate-500">
            {summary.scopeLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={handleExportOrdersExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 hover:border-emerald-300 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            <span>Orders Excel</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{exportingPdf ? 'Generating PDF...' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* Period & Scope Filter Bar */}
      <div className="flex flex-wrap items-end gap-3 pb-4 border-b border-slate-200">
        {allowPeriodToggle && (
          <div>
            <span className="block text-xs font-medium text-slate-500 mb-1">
              Report Type
            </span>
            <div
              role="group"
              aria-label="Report period"
              className="inline-flex border border-slate-200 rounded-lg overflow-hidden bg-white"
            >
              <button
                type="button"
                onClick={() => setActivePeriod('monthly')}
                className={`px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  !isDaily
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setActivePeriod('daily')}
                className={`px-3 py-2 text-xs font-medium border-l border-slate-200 transition-colors whitespace-nowrap ${
                  isDaily
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                Daily
              </button>
            </div>
          </div>
        )}
        {isDaily ? (
          <>
            <div>
              <label
                htmlFor="daily-report-date-input"
                className="block text-xs font-medium text-slate-500 mb-1"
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
                  id="daily-report-date-input"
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
              <div className="min-w-[168px]">
                <label
                  htmlFor="daily-report-quick-date"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  Dates with Activity
                </label>
                <select
                  id="daily-report-quick-date"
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
          </>
        ) : (
          <>
            <div className="min-w-[168px]">
              <label
                htmlFor="monthly-summary-month-input"
                className="block text-xs font-medium text-slate-500 mb-1"
              >
                Report Month
              </label>
              <input
                id="monthly-summary-month-input"
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
            </div>

            {availableMonths.length > 1 && (
              <div className="min-w-[168px]">
                <label
                  htmlFor="monthly-summary-quick-month"
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  Months with Activity
                </label>
                <select
                  id="monthly-summary-quick-month"
                  value={availableMonths.includes(selectedMonth) ? selectedMonth : ''}
                  onChange={(e) => {
                    if (e.target.value) setSelectedMonth(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  {!availableMonths.includes(selectedMonth) && (
                    <option value="">{formatMonthYearLabel(selectedMonth)}</option>
                  )}
                  {availableMonths.map((monthKey) => (
                    <option key={monthKey} value={monthKey}>
                      {formatMonthYearLabel(monthKey)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </>
        )}

        {canFilterTeam && (
          <div className="min-w-[180px] flex-1 sm:flex-initial">
            <label
              htmlFor="monthly-summary-rep-filter"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              {isAdmin ? 'Salesperson' : 'Team Member'}
            </label>
            <select
              id="monthly-summary-rep-filter"
              value={salespersonId}
              onChange={(e) => setSalespersonId(e.target.value)}
              className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            >
              <option value="all">
                {isAdmin
                  ? 'All Salespeople'
                  : `My Team (Self + ${subordinateCount} Subordinate${subordinateCount === 1 ? '' : 's'})`}
              </option>
              {salespersonOptions.map((sp) => (
                <option key={sp.uid} value={sp.uid}>
                  {sp.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {isAdmin && (
          <div className="min-w-[170px] flex-1 sm:flex-initial">
            <label
              htmlFor="monthly-summary-hq-filter"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Headquarters (HQ)
            </label>
            <select
              id="monthly-summary-hq-filter"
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
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200">
        <div className="py-4 pr-4 border-b lg:border-b-0 border-r border-slate-200">
          <p className="text-xs text-slate-500">Completed Visits</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {summary.completedVisits}
            <span className="text-sm font-normal text-slate-400">
              {' '}
              / {summary.totalVisits}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.completionRatePct}% completion
            {summary.cancelledVisits > 0 ? ` · ${summary.cancelledVisits} cancelled` : ''}
          </p>
        </div>

        <div className="py-4 pl-4 lg:px-4 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs text-slate-500">Dealer Coverage</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {summary.uniqueDealersVisited}
            <span className="text-sm font-normal text-slate-400">
              {' '}
              / {summary.totalDealersInScope}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.dealerCoveragePct}% of scoped dealers
          </p>
        </div>

        <div className="py-4 pr-4 lg:px-4 border-r border-slate-200">
          <p className="text-xs text-slate-500">Orders &amp; Units</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {summary.orderGeneratingVisits}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">
              orders
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.totalItemUnits.toLocaleString('en-IN')} units · Avg{' '}
            {formatCurrency(summary.avgOrderValue)}
          </p>
        </div>

        <div className="py-4 pl-4">
          <p className="text-xs text-slate-500">Total Revenue</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(summary.completedRevenue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.pendingOrderValue > 0
              ? `+ ${formatCurrency(summary.pendingOrderValue)} in progress`
              : 'Completed dealer orders'}
          </p>
        </div>
      </div>

      {/* Preview Table Switcher */}
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Monthly summary breakdown"
          className="inline-flex flex-wrap border border-slate-200 rounded-lg overflow-hidden bg-white"
        >
          {tabs.map((tab, idx) => {
            const active = previewTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPreviewTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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

        {summary.visitRows.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
            <p className="text-sm font-medium text-slate-900">
              No visits recorded for {summary.periodLabel}
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              {canFilterTeam
                ? isDaily
                  ? 'Choose another date or adjust the team member filter above. You can still export a zero-activity daily report if needed.'
                  : 'Choose another month or adjust the team member filter above. You can still export a zero-activity summary report if needed.'
                : isDaily
                  ? 'Choose another date above to view your past visits and orders. You can still export a zero-activity daily report if needed.'
                  : 'Choose another month above to view your past visits and orders. You can still export a zero-activity summary report if needed.'}
            </p>
          </div>
        ) : previewTab === 'dealers' ? (
          summary.dealerRows.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Only cancelled visits were logged for {summary.periodLabel}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Party (Dealer)</th>
                    <th className="py-2.5 px-3 font-medium">Route / HQ</th>
                    {canFilterTeam && <th className="py-2.5 px-3 font-medium">Salesperson</th>}
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Visits
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Orders
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Units
                    </th>
                    <th className="py-2.5 pl-3 font-medium text-right whitespace-nowrap">
                      Revenue (₹)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {summary.dealerRows.map((row) => (
                    <tr key={row.dealerId} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 align-top">
                        <p className="font-medium text-slate-900">{row.dealerName}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{row.dealerCode}</p>
                      </td>
                      <td className="py-3 px-3 align-top text-slate-700">
                        <p>{row.routeName}</p>
                        <p className="text-[11px] text-slate-400">{row.hqName}</p>
                      </td>
                      {canFilterTeam && (
                        <td className="py-3 px-3 align-top text-slate-700 whitespace-nowrap">
                          {row.salespersonName}
                        </td>
                      )}
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {row.completedVisits}/{row.totalVisits}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {row.orderCount}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {row.totalUnits.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 pl-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(row.completedRevenue)}
                        {row.pendingOrderValue > 0 && (
                          <span className="block font-normal text-[11px] text-slate-400">
                            +{formatCurrency(row.pendingOrderValue)} open
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50/90 border-t border-slate-200 text-xs font-semibold text-slate-900">
                    <td colSpan={canFilterTeam ? 3 : 2} className="py-2.5 pr-4 pl-2">
                      Total ({summary.dealerRows.length} part
                      {summary.dealerRows.length === 1 ? 'y' : 'ies'})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {summary.completedVisits}/{summary.totalVisits}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {summary.orderGeneratingVisits}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {summary.totalItemUnits.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums">
                      {formatCurrency(summary.completedRevenue)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )
        ) : previewTab === 'items' ? (
          summary.itemRows.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              No itemized product orders were recorded for {summary.periodLabel}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Product</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Parties
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Orders
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Total Qty
                    </th>
                    <th className="py-2.5 pl-3 font-medium text-right whitespace-nowrap">
                      Value (₹)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {summary.itemRows.map((item) => (
                    <tr key={item.productId} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 align-top">
                        <p className="font-medium text-slate-900">{item.productName}</p>
                        <p className="text-[11px] text-slate-500">
                          <span className="font-mono">{item.productCode}</span>
                          {item.packSize ? ` · ${item.packSize}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                        {item.partyCount}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                        {item.orderCount}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-900">
                        {item.totalQuantity.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 pl-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(item.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : canFilterTeam && previewTab === 'salespeople' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Salesperson</th>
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
                    Units
                  </th>
                  <th className="py-2.5 pl-3 font-medium text-right whitespace-nowrap">
                    Revenue (₹)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {summary.salespersonRows.map((rep) => (
                  <tr key={rep.salespersonId} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-medium text-slate-900 whitespace-nowrap">
                      {rep.salespersonName}
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                      {rep.hqName}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {rep.completedVisits}/{rep.totalVisits} ({rep.completionRatePct}%)
                      {isDaily && dailyVisitGoal ? (
                        <span className="block text-[11px] text-slate-400">
                          Goal {rep.completedVisits}/{dailyVisitGoal}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {rep.uniqueDealersVisited}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {rep.orderCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {rep.totalUnits.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatCurrency(rep.completedRevenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-4 font-medium whitespace-nowrap">
                    {isDaily ? 'Time' : 'Date'}
                  </th>
                  <th className="py-2.5 px-3 font-medium">Party (Dealer)</th>
                  {canFilterTeam && <th className="py-2.5 px-3 font-medium">Salesperson</th>}
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Items</th>
                  <th className="py-2.5 pl-3 font-medium text-right whitespace-nowrap">
                    Order Value (₹)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {summary.visitRows.map((v) => {
                  const fullVisit = visitsById.get(v.visitId);
                  return (
                    <tr key={v.visitId} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 align-top font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {isDaily ? (
                          <>
                            <p className="text-slate-900">{formatTime12h(v.scheduledTime)}</p>
                            {v.checkInTime ? (
                              <p className="text-[11px] text-slate-400">
                                In {formatTime12h(v.checkInTime)}
                                {v.checkOutTime ? ` – ${formatTime12h(v.checkOutTime)}` : ''}
                                {v.durationMinutes !== null ? ` (${v.durationMinutes}m)` : ''}
                              </p>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <p className="text-slate-900">{formatShortDate(v.date, todayIso)}</p>
                            <p className="text-[11px] text-slate-400">
                              {formatTime12h(v.scheduledTime)}
                            </p>
                          </>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top">
                        {fullVisit && onSelectVisit ? (
                          <button
                            type="button"
                            onClick={() => onSelectVisit(fullVisit)}
                            className="font-medium text-slate-900 hover:underline underline-offset-2 text-left"
                          >
                            {v.dealerName}
                          </button>
                        ) : (
                          <p className="font-medium text-slate-900">{v.dealerName}</p>
                        )}
                        <p className="text-[11px] text-slate-500">
                          <span className="font-mono">{v.dealerCode}</span> · {v.routeName}
                        </p>
                      </td>
                      {canFilterTeam && (
                        <td className="py-3 px-3 align-top text-slate-700 whitespace-nowrap">
                          {v.salespersonName}
                        </td>
                      )}
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <StatusText status={v.status} />
                      </td>
                      <td className="py-3 px-3 align-top text-slate-600 max-w-[220px] truncate">
                        {v.itemsSummary}
                      </td>
                      <td className="py-3 pl-3 align-top text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {v.orderValue > 0 ? formatCurrency(v.orderValue) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

interface MonthlySummaryModalProps extends Omit<MonthlySummaryViewProps, 'embedded'> {
  open: boolean;
  onClose: () => void;
}

export function MonthlySummaryModal({
  open,
  onClose,
  ...rest
}: MonthlySummaryModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="monthly-summary-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-5xl max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Download className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
            <h2
              id="monthly-summary-modal-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              {rest.isAdmin
                ? 'Organization Reports Export (CSV & PDF)'
                : rest.allowedUserIds && rest.allowedUserIds.length > 1
                  ? 'Team & Personal Reports (CSV & PDF)'
                  : 'My Daily & Monthly Reports (CSV & PDF)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close monthly summary dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <MonthlySummaryView {...rest} />
        </div>
      </div>
    </div>
  );
}
