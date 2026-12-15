import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Search } from 'lucide-react';
import { Dealer, HQ, Product, Route, UserProfile, Visit } from '../types';
import {
  formatMonthYearLabel,
  getAvailableSummaryMonths,
} from '../utils/monthlySummary';
import {
  TeamScopeMode,
  buildMonthlyUserSubordinateReport,
} from '../utils/userWiseReports';
import {
  downloadMonthlyUserSubordinateCsv,
  downloadMonthlyUserSubordinatePdf,
} from '../utils/userWiseReportsExport';
import {
  buildOrdersExcelReport,
  downloadOrdersExcelReport,
} from '../utils/ordersExcelReport';
import {
  formatCurrency,
  formatCurrencyExact,
  formatShortDate,
} from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { StatusText } from './StatusText';

type MonthlyBreakdownTab = 'users' | 'parties' | 'products' | 'visits';

export interface MonthlyUserSummaryViewProps {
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
  onSelectVisit?: (visit: Visit) => void;
  onSelectDealer?: (dealerId: string) => void;
  onNotify?: (message: string) => void;
}

export function MonthlyUserSummaryView({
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
  onNotify,
}: MonthlyUserSummaryViewProps) {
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

  const availableMonths = useMemo(
    () => getAvailableSummaryMonths(scopedVisitsPool, todayIso),
    [scopedVisitsPool, todayIso]
  );

  const [selectedMonth, setSelectedMonth] = useState<string>(
    availableMonths[0] ?? todayIso.slice(0, 7)
  );
  const [scopeMode, setScopeMode] = useState<TeamScopeMode>('all');
  const [selectedUserId, setSelectedUserId] = useState<string>('all');
  const [hqId, setHqId] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [activeTab, setActiveTab] = useState<MonthlyBreakdownTab>('users');
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);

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
      buildMonthlyUserSubordinateReport({
        month: selectedMonth,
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
      selectedMonth,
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

  const handleExportCsv = () => {
    const file = downloadMonthlyUserSubordinateCsv(
      report,
      COMPANY_PROFILE.name,
      COMPANY_PROFILE.address
    );
    onNotify?.(`Exported ${report.monthLabel} User-Wise Monthly Summary to ${file}.`);
  };

  const handleExportPdf = () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const file = downloadMonthlyUserSubordinatePdf(
        report,
        COMPANY_PROFILE.name,
        COMPANY_PROFILE.address,
        todayIso
      );
      onNotify?.(`Exported ${report.monthLabel} Monthly Summary PDF (${file}).`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportOrdersExcel = () => {
    const targetAllowed = report.userRows.map((u) => u.userId);
    if (targetAllowed.length === 0) {
      onNotify?.(`No orders recorded for ${report.monthLabel} under current filters.`);
      return;
    }
    const ordersReport = buildOrdersExcelReport({
      isAdmin: false,
      currentUserId: currentUser.uid,
      allowedUserIds: targetAllowed,
      salespersonId: selectedUserId !== 'all' ? selectedUserId : 'all',
      hqId: isAdmin ? hqId : 'all',
      dateFrom: `${report.monthKey}-01`,
      dateTo: `${report.monthKey}-31`,
      visits: scopedVisitsPool,
      dealers,
      routes,
      hqs,
      users: isAdmin ? users : accessibleUsers,
      products,
    });
    if (ordersReport.totalOrders === 0) {
      onNotify?.(`No orders recorded for ${report.monthLabel} under current filters.`);
      return;
    }
    const res = downloadOrdersExcelReport({
      report: ordersReport,
      companyName: COMPANY_PROFILE.name,
      companyAddress: COMPANY_PROFILE.address,
      generatedDateIso: todayIso,
      filenameHint: report.monthKey,
    });
    onNotify?.(
      `Exported ${res.totalOrders} order${res.totalOrders === 1 ? '' : 's'} to ${res.filename}.`
    );
  };

  const sum = report.combinedSummary;
  const showSelfVsSubSplit =
    canFilterTeam &&
    selectedUserId === 'all' &&
    scopeMode === 'all' &&
    report.selfSummary !== null &&
    report.subordinatesSummary !== null;

  const breakdownTabs: Array<{ id: MonthlyBreakdownTab; label: string }> = [
    {
      id: 'users',
      label: canFilterTeam
        ? `User Wise + Subordinates (${report.userRows.length})`
        : `My Summary (${report.userRows.length})`,
    },
    { id: 'parties', label: `Parties (${report.partyRows.length})` },
    { id: 'products', label: `Products Sold (${report.productRows.length})` },
    { id: 'visits', label: `Visit Log (${report.visitRows.length})` },
  ];

  const totalProdValue = report.productRows.reduce(
    (acc, p) => acc + p.totalValue,
    0
  );

  return (
    <div className="space-y-6" data-testid="monthly-user-summary-view">
      {/* Sub-header & Exports */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Monthly Summary (User Wise{canFilterTeam ? ' + Subordinates' : ''}) —{' '}
            {report.monthLabel}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {report.dateRangeLabel} · {report.scopeLabel}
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

      {/* Filter Bar */}
      <div className="space-y-3 pb-4 border-b border-slate-200">
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-[160px]">
            <label
              htmlFor="monthly-user-month-input"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Report Month
            </label>
            <input
              id="monthly-user-month-input"
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
          </div>

          {availableMonths.length > 1 && (
            <div className="min-w-[160px]">
              <label
                htmlFor="monthly-user-quick-month"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Months with Activity
              </label>
              <select
                id="monthly-user-quick-month"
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

          {canFilterTeam && (
            <div className="min-w-[190px] flex-1 sm:flex-initial">
              <label
                htmlFor="monthly-user-select"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                User / Subordinate
              </label>
              <select
                id="monthly-user-select"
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
                    : `Self + ${subordinateCount} Subordinate${subordinateCount === 1 ? '' : 's'}`}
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
                htmlFor="monthly-user-hq-filter"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Headquarters (HQ)
              </label>
              <select
                id="monthly-user-hq-filter"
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
              htmlFor="monthly-user-search"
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
                id="monthly-user-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search user, role, HQ, dealer, product..."
                className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {canFilterTeam && selectedUserId === 'all' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Monthly summary team scope"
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
                  data-testid={`monthly-scope-${opt.id}`}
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
          </div>
        )}
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200">
        <div className="py-4 pr-4 border-b lg:border-b-0 border-r border-slate-200">
          <p className="text-xs text-slate-500">Completed Visits</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {sum.completedVisits}
            <span className="text-sm font-normal text-slate-400">
              {' '}
              / {sum.totalVisits}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {sum.completionRatePct}% completion · {sum.activeUserCount}/
            {sum.userCount} active
          </p>
        </div>

        <div className="py-4 pl-4 lg:px-4 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs text-slate-500">Dealer Coverage</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {sum.uniqueDealersVisited}
            <span className="text-sm font-normal text-slate-400">
              {' '}
              / {sum.totalDealersInScope}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {sum.dealerCoveragePct}% of mapped dealers
          </p>
        </div>

        <div className="py-4 pr-4 lg:px-4 border-r border-slate-200">
          <p className="text-xs text-slate-500">Orders &amp; Units</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {sum.orderCount}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">
              orders
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {sum.totalUnits.toLocaleString('en-IN')} units
            {sum.freeUnits > 0 ? ` (${sum.freeUnits} free)` : ''} · Avg{' '}
            {formatCurrency(sum.avgOrderValue)}
          </p>
        </div>

        <div className="py-4 pl-4">
          <p className="text-xs text-slate-500">Total Revenue</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(sum.completedRevenue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {sum.pendingOrderValue > 0
              ? `+ ${formatCurrency(sum.pendingOrderValue)} open`
              : 'Completed orders'}
          </p>
        </div>
      </div>

      {/* Self vs Subordinates Contribution Strip */}
      {showSelfVsSubSplit && report.selfSummary && report.subordinatesSummary && (
        <div
          data-testid="self-vs-subordinates-strip"
          className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 rounded-xl bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200"
        >
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">
              My Activity (Self)
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {formatCurrency(report.selfSummary.completedRevenue)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              {report.selfSummary.completedVisits}/{report.selfSummary.totalVisits}{' '}
              visits · {report.selfSummary.orderCount} orders ·{' '}
              {report.selfSummary.totalUnits.toLocaleString('en-IN')} units
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">
              Subordinates ({report.subordinatesSummary.userCount} member
              {report.subordinatesSummary.userCount === 1 ? '' : 's'})
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {formatCurrency(report.subordinatesSummary.completedRevenue)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              {report.subordinatesSummary.completedVisits}/
              {report.subordinatesSummary.totalVisits} visits ·{' '}
              {report.subordinatesSummary.orderCount} orders ·{' '}
              {report.subordinatesSummary.totalUnits.toLocaleString('en-IN')} units
            </p>
          </div>

          <div className="p-4 bg-slate-50/70">
            <p className="text-xs font-medium text-slate-700">
              Combined Team Total
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {formatCurrency(sum.completedRevenue)}
            </p>
            <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
              {sum.completedVisits}/{sum.totalVisits} visits · {sum.orderCount}{' '}
              orders · {sum.totalUnits.toLocaleString('en-IN')} units
            </p>
          </div>
        </div>
      )}

      {/* Breakdown Tabs */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Monthly summary breakdown tabs"
            className="inline-flex flex-wrap border border-slate-200 rounded-lg overflow-hidden bg-white"
          >
            {breakdownTabs.map((tab, idx) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`monthly-breakdown-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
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
              Show All Team
            </button>
          )}
        </div>

        {/* Tab 1: User Wise + Subordinates */}
        {activeTab === 'users' && (
          report.userRows.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
              <p className="text-sm font-medium text-slate-900">
                No matching users found
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Adjust your search, HQ, or team scope filter above.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-2.5 pl-4 pr-3 font-medium">
                      User / Subordinate
                    </th>
                    <th className="py-2.5 px-3 font-medium">HQ</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Active Days
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Visits (Done)
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Dealer Coverage
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Orders
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Units Sold
                    </th>
                    <th className="py-2.5 pl-3 pr-4 font-medium text-right whitespace-nowrap">
                      Revenue (₹)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.userRows.map((row) => (
                    <tr
                      key={row.userId}
                      className={`hover:bg-slate-50/80 ${
                        row.isSelf ? 'bg-slate-50/40' : ''
                      }`}
                    >
                      <td className="py-3 pl-4 pr-3 align-top">
                        {canFilterTeam ? (
                          <button
                            type="button"
                            onClick={() => setSelectedUserId(row.userId)}
                            className="font-medium text-slate-900 hover:underline underline-offset-2 text-left"
                          >
                            {row.displayName}
                            {row.isSelf ? ' (You)' : ''}
                          </button>
                        ) : (
                          <p className="font-medium text-slate-900">
                            {row.displayName}
                            {row.isSelf ? ' (You)' : ''}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono font-semibold text-slate-700">
                            {row.roleLabel}
                          </span>
                          {' · '}
                          <span>{row.relationship}</span>
                          {row.managerName && !row.isSelf
                            ? ` · Mgr: ${row.managerName}`
                            : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 align-top text-slate-600 whitespace-nowrap">
                        {row.hqName}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                        {row.activeDays}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {row.completedVisits}/{row.totalVisits}
                        <span className="ml-1 text-slate-400">
                          ({row.completionRatePct}%)
                        </span>
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {row.uniqueDealersVisited}/{row.mappedDealers}
                        <span className="ml-1 text-slate-400">
                          ({row.dealerCoveragePct}%)
                        </span>
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                        {row.orderCount}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {row.paidUnits.toLocaleString('en-IN')}
                        {row.freeUnits > 0 && (
                          <span className="block text-[11px] text-emerald-700">
                            +{row.freeUnits} free
                          </span>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-4 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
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
                  {showSelfVsSubSplit &&
                    report.selfSummary &&
                    report.subordinatesSummary && (
                      <>
                        <tr className="bg-slate-50/50 border-t border-slate-200 text-xs font-medium text-slate-700">
                          <td colSpan={3} className="py-2 pl-4 pr-3">
                            Self Subtotal
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {report.selfSummary.completedVisits}/
                            {report.selfSummary.totalVisits}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {report.selfSummary.uniqueDealersVisited}/
                            {report.selfSummary.totalDealersInScope}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {report.selfSummary.orderCount}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {report.selfSummary.totalUnits.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums">
                            {formatCurrency(report.selfSummary.completedRevenue)}
                          </td>
                        </tr>
                        <tr className="bg-slate-50/50 border-t border-slate-100 text-xs font-medium text-slate-700">
                          <td colSpan={3} className="py-2 pl-4 pr-3">
                            Subordinates Subtotal (
                            {report.subordinatesSummary.userCount})
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {report.subordinatesSummary.completedVisits}/
                            {report.subordinatesSummary.totalVisits}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {report.subordinatesSummary.uniqueDealersVisited}/
                            {report.subordinatesSummary.totalDealersInScope}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {report.subordinatesSummary.orderCount}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {report.subordinatesSummary.totalUnits.toLocaleString(
                              'en-IN'
                            )}
                          </td>
                          <td className="py-2 pl-3 pr-4 text-right font-mono tabular-nums">
                            {formatCurrency(
                              report.subordinatesSummary.completedRevenue
                            )}
                          </td>
                        </tr>
                      </>
                    )}
                  <tr className="bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-900">
                    <td colSpan={3} className="py-2.5 pl-4 pr-3">
                      Combined Total ({report.userRows.length} user
                      {report.userRows.length === 1 ? '' : 's'})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {sum.completedVisits}/{sum.totalVisits}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {sum.uniqueDealersVisited}/{sum.totalDealersInScope}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {sum.orderCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {sum.totalUnits.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-right font-mono tabular-nums">
                      {formatCurrency(sum.completedRevenue)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )
        )}

        {/* Tab 2: Parties */}
        {activeTab === 'parties' && (
          report.partyRows.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
              <p className="text-sm font-medium text-slate-900">
                No party visits recorded for {report.monthLabel}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Party (Dealer)</th>
                    <th className="py-2.5 px-3 font-medium">Route / HQ</th>
                    {canFilterTeam && (
                      <th className="py-2.5 px-3 font-medium">User</th>
                    )}
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Visits
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Orders
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Units
                    </th>
                    <th className="py-2.5 px-3 font-medium">Products</th>
                    <th className="py-2.5 pl-3 pr-4 font-medium text-right whitespace-nowrap">
                      Revenue (₹)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.partyRows.map((row) => (
                    <tr key={row.dealerId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pl-4 pr-3 align-top">
                        {onSelectDealer ? (
                          <button
                            type="button"
                            onClick={() => onSelectDealer(row.dealerId)}
                            className="font-medium text-slate-900 hover:underline underline-offset-2 text-left"
                          >
                            {row.dealerName}
                          </button>
                        ) : (
                          <p className="font-medium text-slate-900">
                            {row.dealerName}
                          </p>
                        )}
                        <p className="text-[11px] font-mono text-slate-500">
                          {row.dealerCode}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 align-top text-slate-700">
                        <p className="whitespace-nowrap">{row.routeName}</p>
                        <p className="text-[11px] text-slate-400 whitespace-nowrap">
                          {row.hqName}
                        </p>
                      </td>
                      {canFilterTeam && (
                        <td className="py-2.5 px-3 align-top text-slate-700 whitespace-nowrap">
                          {row.salespersonName}
                        </td>
                      )}
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                        {row.completedVisits}/{row.totalVisits}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                        {row.orderCount}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                        {row.totalUnits.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 align-top text-slate-600 max-w-[220px] truncate">
                        {row.itemsSummary}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(row.completedRevenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* Tab 3: Products Sold */}
        {activeTab === 'products' && (
          report.productRows.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
              <p className="text-sm font-medium text-slate-900">
                No products sold in {report.monthLabel}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Product</th>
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
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Avg Rate (₹)
                    </th>
                    <th className="py-2.5 pl-3 pr-4 font-medium text-right whitespace-nowrap">
                      Total Value (₹)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.productRows.map((p) => (
                    <tr key={p.productId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pl-4 pr-3 align-top">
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
                      <td className="py-2.5 pl-3 pr-4 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(p.totalValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-900">
                    <td colSpan={4} className="py-2.5 pl-4 pr-3">
                      Total ({report.productRows.length} product
                      {report.productRows.length === 1 ? '' : 's'})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {sum.paidUnits.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                      {sum.freeUnits > 0
                        ? sum.freeUnits.toLocaleString('en-IN')
                        : '—'}
                    </td>
                    <td />
                    <td className="py-2.5 pl-3 pr-4 text-right font-mono tabular-nums">
                      {formatCurrency(totalProdValue)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )
        )}

        {/* Tab 4: Visit Log */}
        {activeTab === 'visits' && (
          report.visitRows.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
              <p className="text-sm font-medium text-slate-900">
                No visits logged in {report.monthLabel}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-2.5 pl-4 pr-3 font-medium whitespace-nowrap">
                      Date
                    </th>
                    <th className="py-2.5 px-3 font-medium">Party (Dealer)</th>
                    {canFilterTeam && (
                      <th className="py-2.5 px-3 font-medium">User</th>
                    )}
                    <th className="py-2.5 px-3 font-medium">Purpose</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium">Items</th>
                    <th className="py-2.5 pl-3 pr-4 font-medium text-right whitespace-nowrap">
                      Order Value (₹)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {report.visitRows.map((v) => {
                    const fullVisit = visitsById.get(v.visitId);
                    return (
                      <tr key={v.visitId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pl-4 pr-3 align-top font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatShortDate(v.date, todayIso)}
                        </td>
                        <td className="py-2.5 px-3 align-top">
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
                            <span className="font-mono">{v.dealerCode}</span> ·{' '}
                            {v.routeName}
                          </p>
                        </td>
                        {canFilterTeam && (
                          <td className="py-2.5 px-3 align-top text-slate-700 whitespace-nowrap">
                            {v.salespersonName}
                            <span className="ml-1 font-mono text-[11px] text-slate-400">
                              ({v.salespersonRole})
                            </span>
                          </td>
                        )}
                        <td className="py-2.5 px-3 align-top text-slate-700 whitespace-nowrap">
                          {v.purpose}
                        </td>
                        <td className="py-2.5 px-3 align-top whitespace-nowrap">
                          <StatusText status={v.status} />
                        </td>
                        <td className="py-2.5 px-3 align-top text-slate-600 max-w-[220px] truncate">
                          {v.itemsSummary}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 align-top text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {v.orderValue > 0 ? formatCurrency(v.orderValue) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </div>
  );
}
