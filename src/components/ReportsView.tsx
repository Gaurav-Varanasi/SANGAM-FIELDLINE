import { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Search,
} from 'lucide-react';
import {
  Dealer,
  HQ,
  Product,
  ProductCategory,
  Route,
  UserProfile,
  Visit,
} from '../types';
import {
  PRODUCT_CATEGORIES,
  formatCurrency,
  formatCurrencyExact,
  formatShortDate,
} from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';
import {
  ReportDatePreset,
  ReportTabType,
  buildPartyWiseReport,
  buildProductWiseReport,
  buildRouteWiseReport,
  resolveDatePreset,
} from '../utils/reportsEngine';
import {
  downloadPartyWiseCsv,
  downloadPartyWisePdf,
  downloadProductWiseCsv,
  downloadProductWisePdf,
  downloadRouteWiseCsv,
  downloadRouteWisePdf,
} from '../utils/reportsExport';
import { COMPANY_PROFILE } from '../data/companyProfile';
import {
  REPORT_SUBMENU_ITEMS,
  getReportSubMenuItem,
} from '../utils/userWiseReports';
import { DailyUserReportView } from './DailyUserReportView';
import { MonthlyUserSummaryView } from './MonthlyUserSummaryView';
import { OrdersExcelExportModal } from './OrdersExcelExportModal';

export interface ReportsViewProps {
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
  activeReportTab?: ReportTabType;
  onSelectReportTab?: (tab: ReportTabType) => void;
  onSelectVisit?: (visit: Visit) => void;
  onSelectDealer?: (dealerId: string) => void;
  onNotify?: (message: string) => void;
}

const DATE_PRESETS: Array<{
  id: Exclude<ReportDatePreset, 'custom'>;
  label: string;
}> = [
  { id: 'this_month', label: 'This Month' },
  { id: 'today', label: 'Today' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'all_time', label: 'All Time' },
];

export function ReportsView({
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
  activeReportTab,
  onSelectReportTab,
  onSelectVisit,
  onSelectDealer,
  onNotify,
}: ReportsViewProps) {
  const [internalTab, setInternalTab] = useState<ReportTabType>('daily');
  const activeTab: ReportTabType = activeReportTab ?? internalTab;
  const handleSelectTab = (tab: ReportTabType) => {
    setInternalTab(tab);
    onSelectReportTab?.(tab);
  };
  const currentMenuItem = getReportSubMenuItem(activeTab);

  const initialBounds = resolveDatePreset('this_month', todayIso);
  const [datePreset, setDatePreset] = useState<ReportDatePreset>('this_month');
  const [dateFrom, setDateFrom] = useState<string>(initialBounds.dateFrom);
  const [dateTo, setDateTo] = useState<string>(initialBounds.dateTo);
  const [salespersonId, setSalespersonId] = useState<string>('all');
  const [hqId, setHqId] = useState<string>('all');
  const [routeId, setRouteId] = useState<string>('all');
  const [productCategory, setProductCategory] = useState<ProductCategory | 'All'>('All');
  const [search, setSearch] = useState<string>('');
  const [includeZeroParties, setIncludeZeroParties] = useState<boolean>(false);
  const [includeUnvisitedRoutes, setIncludeUnvisitedRoutes] = useState<boolean>(true);
  const [exportingPdf, setExportingPdf] = useState<boolean>(false);
  const [ordersExcelModalOpen, setOrdersExcelModalOpen] = useState<boolean>(false);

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

  const scopedRoutesForSelect = useMemo(() => {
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
  }, [routes, allowedUidSet, salespersonId, isAdmin, hqId]);

  const effectiveRouteId =
    routeId === 'all' || scopedRoutesForSelect.some((r) => r.id === routeId)
      ? routeId
      : 'all';

  const handleSelectPreset = (preset: Exclude<ReportDatePreset, 'custom'>) => {
    const next = resolveDatePreset(preset, todayIso);
    setDatePreset(preset);
    setDateFrom(next.dateFrom);
    setDateTo(next.dateTo);
  };

  const handleResetFilters = () => {
    const next = resolveDatePreset('this_month', todayIso);
    setDatePreset('this_month');
    setDateFrom(next.dateFrom);
    setDateTo(next.dateTo);
    setSalespersonId('all');
    setHqId('all');
    setRouteId('all');
    setProductCategory('All');
    setSearch('');
  };

  const partyReport = useMemo(
    () =>
      buildPartyWiseReport({
        isAdmin,
        currentUserId: currentUser.uid,
        allowedUserIds: isAdmin ? undefined : allowedUserIds,
        salespersonId: canFilterTeam ? salespersonId : currentUser.uid,
        hqId: isAdmin ? hqId : 'all',
        routeId: effectiveRouteId,
        dateFrom,
        dateTo,
        search,
        includeZeroActivityParties: includeZeroParties,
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
      search,
      includeZeroParties,
      visits,
      dealers,
      routes,
      hqs,
      users,
      products,
    ]
  );

  const routeReport = useMemo(
    () =>
      buildRouteWiseReport({
        isAdmin,
        currentUserId: currentUser.uid,
        allowedUserIds: isAdmin ? undefined : allowedUserIds,
        salespersonId: canFilterTeam ? salespersonId : currentUser.uid,
        hqId: isAdmin ? hqId : 'all',
        dateFrom,
        dateTo,
        search,
        includeUnvisitedRoutes,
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
      dateFrom,
      dateTo,
      search,
      includeUnvisitedRoutes,
      visits,
      dealers,
      routes,
      hqs,
      users,
      products,
    ]
  );

  const productReport = useMemo(
    () =>
      buildProductWiseReport({
        isAdmin,
        currentUserId: currentUser.uid,
        allowedUserIds: isAdmin ? undefined : allowedUserIds,
        salespersonId: canFilterTeam ? salespersonId : currentUser.uid,
        hqId: isAdmin ? hqId : 'all',
        routeId: effectiveRouteId,
        category: productCategory,
        dateFrom,
        dateTo,
        search,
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
      productCategory,
      dateFrom,
      dateTo,
      search,
      visits,
      dealers,
      routes,
      hqs,
      users,
      products,
    ]
  );

  const hasCustomFilters =
    salespersonId !== 'all' ||
    hqId !== 'all' ||
    effectiveRouteId !== 'all' ||
    productCategory !== 'All' ||
    search.trim() !== '' ||
    datePreset !== 'this_month';

  const handleExportCurrentCsv = () => {
    if (activeTab === 'party') {
      const file = downloadPartyWiseCsv(
        partyReport,
        COMPANY_PROFILE.name,
        COMPANY_PROFILE.address,
        todayIso
      );
      onNotify?.(`Exported Party-Wise report to ${file}.`);
    } else if (activeTab === 'route') {
      const file = downloadRouteWiseCsv(
        routeReport,
        COMPANY_PROFILE.name,
        COMPANY_PROFILE.address,
        todayIso
      );
      onNotify?.(`Exported Route-Wise report to ${file}.`);
    } else if (activeTab === 'product') {
      const file = downloadProductWiseCsv(
        productReport,
        COMPANY_PROFILE.name,
        COMPANY_PROFILE.address,
        todayIso
      );
      onNotify?.(`Exported Product-Wise report to ${file}.`);
    }
  };

  const handleExportCurrentPdf = () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      if (activeTab === 'party') {
        const file = downloadPartyWisePdf(
          partyReport,
          COMPANY_PROFILE.name,
          COMPANY_PROFILE.address,
          todayIso
        );
        onNotify?.(`Exported Party-Wise PDF report (${file}).`);
      } else if (activeTab === 'route') {
        const file = downloadRouteWisePdf(
          routeReport,
          COMPANY_PROFILE.name,
          COMPANY_PROFILE.address,
          todayIso
        );
        onNotify?.(`Exported Route-Wise PDF report (${file}).`);
      } else if (activeTab === 'product') {
        const file = downloadProductWisePdf(
          productReport,
          COMPANY_PROFILE.name,
          COMPANY_PROFILE.address,
          todayIso
        );
        onNotify?.(`Exported Product-Wise PDF report (${file}).`);
      }
    } finally {
      setExportingPdf(false);
    }
  };

  const scopeSubtitle = isAdmin
    ? `Organization-wide reports · ${formatRoleBadge(currentUser.role)}`
    : subordinateCount > 0
      ? `Self + ${subordinateCount} Subordinate${subordinateCount === 1 ? '' : 's'} · ${formatRoleBadge(currentUser.role)}`
      : `Personal reports · ${currentUser.displayName} (${formatRoleBadge(currentUser.role)})`;

  return (
    <div className="space-y-6" data-testid="reports-workspace">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Reports
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            {scopeSubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOrdersExcelModalOpen(true)}
          data-testid="download-orders-excel-btn"
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Download Orders Excel</span>
        </button>
      </div>

      {/* Reports Sub-Menu Selector */}
      <div className="space-y-2 pb-4 border-b border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="Report sub-menu"
            data-testid="reports-submenu-bar"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full"
          >
            {REPORT_SUBMENU_ITEMS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`report-tab-${tab.id}`}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-500 truncate">
            {currentMenuItem.description}
          </p>
        </div>
      </div>

      {/* Sub-Menu 1: Daily Report (User Wise — Visit Detail, Orders Detail, Product Sold) */}
      {activeTab === 'daily' && (
        <DailyUserReportView
          todayIso={todayIso}
          isAdmin={isAdmin}
          currentUser={currentUser}
          accessibleUsers={accessibleUsers}
          allowedUserIds={allowedUserIds}
          dailyVisitGoal={dailyVisitGoal}
          users={users}
          hqs={hqs}
          routes={routes}
          dealers={dealers}
          products={products}
          visits={visits}
          onSelectVisit={onSelectVisit}
          onSelectDealer={onSelectDealer}
          onNotify={onNotify}
        />
      )}

      {/* Sub-Menu 2: Monthly Summary (User Wise + Subordinates) */}
      {activeTab === 'monthly' && (
        <MonthlyUserSummaryView
          todayIso={todayIso}
          isAdmin={isAdmin}
          currentUser={currentUser}
          accessibleUsers={accessibleUsers}
          allowedUserIds={allowedUserIds}
          users={users}
          hqs={hqs}
          routes={routes}
          dealers={dealers}
          products={products}
          visits={visits}
          onSelectVisit={onSelectVisit}
          onSelectDealer={onSelectDealer}
          onNotify={onNotify}
        />
      )}

      {/* Tab 3, 4, 5: Party Wise, Route Wise, Product Wise */}
      {(activeTab === 'party' ||
        activeTab === 'route' ||
        activeTab === 'product') && (
        <div className="space-y-6">
          {/* Sub-header + Export Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {activeTab === 'party'
                  ? 'Party (Dealer)-Wise Report'
                  : activeTab === 'route'
                    ? 'Route (Beat)-Wise Report'
                    : 'Product (Item)-Wise Report'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {activeTab === 'party'
                  ? `${partyReport.dateRangeLabel} · ${partyReport.scopeLabel}`
                  : activeTab === 'route'
                    ? `${routeReport.dateRangeLabel} · ${routeReport.scopeLabel}`
                    : `${productReport.dateRangeLabel} · ${productReport.scopeLabel}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={handleExportCurrentCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet
                  className="w-3.5 h-3.5 text-slate-500"
                  aria-hidden="true"
                />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleExportCurrentPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{exportingPdf ? 'Generating PDF...' : 'Export PDF'}</span>
              </button>
            </div>
          </div>

          {/* Filter Strip */}
          <div className="space-y-3 pb-4 border-b border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Date range presets"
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

              <div className="flex flex-wrap items-center gap-3">
                {activeTab === 'party' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeZeroParties}
                      onChange={(e) => setIncludeZeroParties(e.target.checked)}
                      className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                    />
                    <span>Show unvisited parties</span>
                  </label>
                )}

                {activeTab === 'route' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeUnvisitedRoutes}
                      onChange={(e) => setIncludeUnvisitedRoutes(e.target.checked)}
                      className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                    />
                    <span>Include unvisited routes</span>
                  </label>
                )}

                {hasCustomFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900 whitespace-nowrap"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <label
                  htmlFor="report-from-date"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  From Date
                </label>
                <input
                  id="report-from-date"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDatePreset('custom');
                    setDateFrom(e.target.value);
                  }}
                  className="px-2.5 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="report-to-date"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  To Date
                </label>
                <input
                  id="report-to-date"
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDatePreset('custom');
                    setDateTo(e.target.value);
                  }}
                  className="px-2.5 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>

              {canFilterTeam && (
                <div className="min-w-[180px] flex-1 sm:flex-initial">
                  <label
                    htmlFor="report-team-filter"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    {isAdmin ? 'Salesperson' : 'Team Member'}
                  </label>
                  <select
                    id="report-team-filter"
                    value={salespersonId}
                    onChange={(e) => setSalespersonId(e.target.value)}
                    className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  >
                    <option value="all">
                      {isAdmin
                        ? 'All Salespeople'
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

              {isAdmin && (
                <div className="min-w-[160px] flex-1 sm:flex-initial">
                  <label
                    htmlFor="report-hq-filter"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Headquarters (HQ)
                  </label>
                  <select
                    id="report-hq-filter"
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

              {(activeTab === 'party' || activeTab === 'product') && (
                <div className="min-w-[160px] flex-1 sm:flex-initial">
                  <label
                    htmlFor="report-route-filter"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Route (Beat)
                  </label>
                  <select
                    id="report-route-filter"
                    value={effectiveRouteId}
                    onChange={(e) => setRouteId(e.target.value)}
                    className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  >
                    <option value="all">All Routes</option>
                    {scopedRoutesForSelect.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} — {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeTab === 'product' && (
                <div className="min-w-[160px] flex-1 sm:flex-initial">
                  <label
                    htmlFor="report-category-filter"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="report-category-filter"
                    value={productCategory}
                    onChange={(e) =>
                      setProductCategory(e.target.value as ProductCategory | 'All')
                    }
                    className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  >
                    <option value="All">All Categories</option>
                    {PRODUCT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="relative min-w-[180px] flex-1">
                <label
                  htmlFor="report-search-input"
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
                    id="report-search-input"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={
                      activeTab === 'party'
                        ? 'Search party, code, city...'
                        : activeTab === 'route'
                          ? 'Search route, HQ, rep...'
                          : 'Search product, code, category...'
                    }
                    className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* PARTY WISE REPORT */}
          {activeTab === 'party' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200">
                <div className="py-4 pr-4 border-b lg:border-b-0 border-r border-slate-200">
                  <p className="text-xs text-slate-500">Parties Covered</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {partyReport.activeParties}
                    <span className="text-sm font-normal text-slate-400">
                      {' '}
                      / {partyReport.totalPartiesInScope}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {partyReport.totalPartiesInScope > 0
                      ? `${Math.min(
                          100,
                          Math.round(
                            (partyReport.activeParties /
                              partyReport.totalPartiesInScope) *
                              100
                          )
                        )}% coverage`
                      : 'No scoped parties'}
                  </p>
                </div>

                <div className="py-4 pl-4 lg:px-4 border-b lg:border-b-0 lg:border-r border-slate-200">
                  <p className="text-xs text-slate-500">Completed Visits</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {partyReport.completedVisits}
                    <span className="text-sm font-normal text-slate-400">
                      {' '}
                      / {partyReport.totalVisits}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Active visits in period
                  </p>
                </div>

                <div className="py-4 pr-4 lg:px-4 border-r border-slate-200">
                  <p className="text-xs text-slate-500">Orders &amp; Units</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {partyReport.totalOrders}{' '}
                    <span className="text-xs font-sans font-normal text-slate-500">
                      orders
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {partyReport.totalUnits.toLocaleString('en-IN')} itemized units
                  </p>
                </div>

                <div className="py-4 pl-4">
                  <p className="text-xs text-slate-500">Total Revenue</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(partyReport.completedRevenue)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {partyReport.pendingOrderValue > 0
                      ? `+ ${formatCurrency(partyReport.pendingOrderValue)} in progress`
                      : 'Completed dealer orders'}
                  </p>
                </div>
              </div>

              {partyReport.rows.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
                  <p className="text-sm font-medium text-slate-900">
                    No party activity recorded for this period
                  </p>
                  <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                    Expand the date range, switch filters, or enable &ldquo;Show unvisited parties&rdquo; to inspect all dealers in scope.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-2.5 pr-4 font-medium">Party (Dealer)</th>
                        <th className="py-2.5 px-3 font-medium">Route / HQ</th>
                        {canFilterTeam && (
                          <th className="py-2.5 px-3 font-medium">Salesperson</th>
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
                        <th className="py-2.5 px-3 font-medium">Products Ordered</th>
                        <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                          Last Visit
                        </th>
                        <th className="py-2.5 pl-3 font-medium text-right whitespace-nowrap">
                          Revenue (₹)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {partyReport.rows.map((row) => (
                        <tr key={row.dealerId} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4 align-top">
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
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              <span className="font-mono">{row.dealerCode}</span>
                              {row.city ? ` · ${row.city}` : ''}
                              {` · ${row.tier}`}
                            </p>
                          </td>
                          <td className="py-3 px-3 align-top text-slate-700">
                            <p className="whitespace-nowrap">{row.routeName}</p>
                            <p className="text-[11px] text-slate-400 whitespace-nowrap">
                              {row.hqName}
                            </p>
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
                          <td className="py-3 px-3 align-top text-slate-600 max-w-[220px] truncate">
                            {row.itemsSummary}
                          </td>
                          <td className="py-3 px-3 align-top font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {row.lastVisitDate
                              ? formatShortDate(row.lastVisitDate, todayIso)
                              : '—'}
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
                        <td
                          colSpan={canFilterTeam ? 3 : 2}
                          className="py-2.5 pr-4 pl-2"
                        >
                          Total ({partyReport.rows.length} part
                          {partyReport.rows.length === 1 ? 'y' : 'ies'})
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {partyReport.completedVisits}/{partyReport.totalVisits}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {partyReport.totalOrders}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {partyReport.totalUnits.toLocaleString('en-IN')}
                        </td>
                        <td colSpan={2} />
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums">
                          {formatCurrency(partyReport.completedRevenue)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </>
          )}

          {/* ROUTE WISE REPORT */}
          {activeTab === 'route' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200">
                <div className="py-4 pr-4 border-b lg:border-b-0 border-r border-slate-200">
                  <p className="text-xs text-slate-500">Routes Worked</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {routeReport.visitedRoutesCount}
                    <span className="text-sm font-normal text-slate-400">
                      {' '}
                      / {routeReport.totalRoutesInScope}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Beats with visits in period
                  </p>
                </div>

                <div className="py-4 pl-4 lg:px-4 border-b lg:border-b-0 lg:border-r border-slate-200">
                  <p className="text-xs text-slate-500">Dealer Coverage</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {routeReport.uniqueDealersVisited}
                    <span className="text-sm font-normal text-slate-400">
                      {' '}
                      / {routeReport.totalMappedDealers}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {routeReport.dealerCoveragePct}% of mapped dealers
                  </p>
                </div>

                <div className="py-4 pr-4 lg:px-4 border-r border-slate-200">
                  <p className="text-xs text-slate-500">Visits &amp; Orders</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {routeReport.completedVisits}
                    <span className="text-sm font-normal text-slate-400">
                      {' '}
                      / {routeReport.totalVisits}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {routeReport.totalOrders} orders ·{' '}
                    {routeReport.totalUnits.toLocaleString('en-IN')} units
                  </p>
                </div>

                <div className="py-4 pl-4">
                  <p className="text-xs text-slate-500">Total Revenue</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(routeReport.completedRevenue)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {routeReport.pendingOrderValue > 0
                      ? `+ ${formatCurrency(routeReport.pendingOrderValue)} in progress`
                      : 'Completed beat orders'}
                  </p>
                </div>
              </div>

              {routeReport.rows.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
                  <p className="text-sm font-medium text-slate-900">
                    No routes match your filter
                  </p>
                  <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                    Adjust your date range, team member, or search query to view route performance.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-2.5 pr-4 font-medium">Route (Beat)</th>
                        <th className="py-2.5 px-3 font-medium">HQ</th>
                        {canFilterTeam && (
                          <th className="py-2.5 px-3 font-medium">Assigned Rep</th>
                        )}
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Dealer Coverage
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Visits (Done)
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Orders
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Units
                        </th>
                        <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                          Last Visit
                        </th>
                        <th className="py-2.5 pl-3 font-medium text-right whitespace-nowrap">
                          Revenue (₹)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {routeReport.rows.map((row) => (
                        <tr key={row.routeId} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4 align-top">
                            <p className="font-medium text-slate-900">
                              {row.routeName}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              <span className="font-mono">{row.routeCode}</span>
                              {row.visitDay && row.visitDay !== '—'
                                ? ` · ${row.visitDay}`
                                : ''}
                              {row.status === 'Paused' ? ' · Paused' : ''}
                            </p>
                          </td>
                          <td className="py-3 px-3 align-top text-slate-600 whitespace-nowrap">
                            {row.hqName}
                          </td>
                          {canFilterTeam && (
                            <td className="py-3 px-3 align-top text-slate-700 whitespace-nowrap">
                              {row.assignedUserName}
                            </td>
                          )}
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.uniqueDealersVisited}/{row.mappedDealerCount}
                            <span className="ml-1 text-slate-400">
                              ({row.dealerCoveragePct}%)
                            </span>
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.completedVisits}/{row.totalVisits}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.orderCount}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.totalUnits.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 align-top font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {row.lastVisitDate
                              ? formatShortDate(row.lastVisitDate, todayIso)
                              : '—'}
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
                        <td
                          colSpan={canFilterTeam ? 3 : 2}
                          className="py-2.5 pr-4 pl-2"
                        >
                          Total ({routeReport.rows.length} route
                          {routeReport.rows.length === 1 ? '' : 's'})
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {routeReport.uniqueDealersVisited}/
                          {routeReport.totalMappedDealers}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {routeReport.completedVisits}/{routeReport.totalVisits}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {routeReport.totalOrders}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {routeReport.totalUnits.toLocaleString('en-IN')}
                        </td>
                        <td />
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums">
                          {formatCurrency(routeReport.completedRevenue)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </>
          )}

          {/* PRODUCT WISE REPORT */}
          {activeTab === 'product' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200">
                <div className="py-4 pr-4 border-b lg:border-b-0 border-r border-slate-200">
                  <p className="text-xs text-slate-500">Products Ordered</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {productReport.distinctProducts}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    Across {productReport.totalOrders} itemized order
                    {productReport.totalOrders === 1 ? '' : 's'}
                  </p>
                </div>

                <div className="py-4 pl-4 lg:px-4 border-b lg:border-b-0 lg:border-r border-slate-200">
                  <p className="text-xs text-slate-500">Total Units Sold</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {productReport.totalQuantity.toLocaleString('en-IN')}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Itemized SKU volume
                  </p>
                </div>

                <div className="py-4 pr-4 lg:px-4 border-r border-slate-200">
                  <p className="text-xs text-slate-500">Reach (Parties &amp; Routes)</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {productReport.uniquePartiesCount}{' '}
                    <span className="text-xs font-sans font-normal text-slate-500">
                      parties
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {productReport.uniqueRoutesCount} route
                    {productReport.uniqueRoutesCount === 1 ? '' : 's'} ordering
                  </p>
                </div>

                <div className="py-4 pl-4">
                  <p className="text-xs text-slate-500">Product Order Value</p>
                  <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(productReport.totalAmount)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Sum of product lines
                  </p>
                </div>
              </div>

              {productReport.rows.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
                  <p className="text-sm font-medium text-slate-900">
                    No itemized product orders recorded for this filter
                  </p>
                  <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
                    When product quantities are logged during visits, SKU-wise quantity, reach, and revenue appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-2.5 pr-4 font-medium">Product</th>
                        <th className="py-2.5 px-3 font-medium whitespace-nowrap">
                          Category
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Trade w/ Tax
                        </th>
                        <th className="py-2.5 px-3 font-medium">Parties Ordering</th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Routes
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Orders
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Total Qty
                        </th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                          Avg Rate
                        </th>
                        <th className="py-2.5 pl-3 font-medium text-right whitespace-nowrap">
                          Total Value (₹)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {productReport.rows.map((row) => (
                        <tr key={row.productId} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4 align-top">
                            <p className="font-medium text-slate-900">
                              {row.productName}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              <span className="font-mono">{row.productCode}</span>
                              {row.packSize ? ` · ${row.packSize}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-3 align-top text-slate-700 whitespace-nowrap">
                            {row.category}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.tradePriceWithTax > 0 ? (
                              <>
                                <span>{formatCurrencyExact(row.tradePriceWithTax)}</span>
                                {row.gstPercent > 0 && (
                                  <span className="block text-[10px] text-slate-400">
                                    {row.gstPercent}% GST
                                  </span>
                                )}
                              </>
                            ) : row.mrp > 0 ? (
                              <span className="text-slate-500">
                                MRP {formatCurrencyExact(row.mrp)}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-3 align-top text-slate-700">
                            <p className="font-medium text-slate-900 tabular-nums">
                              {row.partyCount} part{row.partyCount === 1 ? 'y' : 'ies'}
                            </p>
                            <p className="text-[11px] text-slate-500 max-w-[200px] truncate mt-0.5">
                              {row.partyNames.slice(0, 3).join(', ')}
                              {row.partyNames.length > 3
                                ? ` +${row.partyNames.length - 3}`
                                : ''}
                            </p>
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.routeCount}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                            {row.orderCount}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {row.totalQuantity.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {formatCurrencyExact(row.avgUnitPrice)}
                          </td>
                          <td className="py-3 pl-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatCurrency(row.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50/90 border-t border-slate-200 text-xs font-semibold text-slate-900">
                        <td colSpan={4} className="py-2.5 pr-4 pl-2">
                          Total ({productReport.rows.length} product
                          {productReport.rows.length === 1 ? '' : 's'})
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {productReport.uniqueRoutesCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {productReport.totalOrders}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {productReport.totalQuantity.toLocaleString('en-IN')}
                        </td>
                        <td />
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums">
                          {formatCurrency(productReport.totalAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {productReport.manualLumpSumVisitCount > 0 &&
                productCategory === 'All' &&
                !search.trim() && (
                  <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                    Note: {productReport.manualLumpSumVisitCount} visit
                    {productReport.manualLumpSumVisitCount === 1 ? ' was' : 's were'}{' '}
                    logged with a manual lump-sum order totaling{' '}
                    <span className="font-mono font-medium text-slate-700">
                      {formatCurrency(productReport.manualLumpSumTotal)}
                    </span>{' '}
                    without itemized product lines.
                  </p>
                )}
            </>
          )}
        </div>
      )}

      <OrdersExcelExportModal
        open={ordersExcelModalOpen}
        todayIso={todayIso}
        isAdmin={isAdmin}
        currentUser={currentUser}
        accessibleUsers={accessibleUsers}
        allowedUserIds={allowedUserIds}
        users={users}
        hqs={hqs}
        routes={routes}
        dealers={dealers}
        products={products}
        visits={visits}
        initialDatePreset={datePreset}
        initialDateFrom={dateFrom}
        initialDateTo={dateTo}
        initialSalespersonId={salespersonId}
        initialHqId={hqId}
        initialRouteId={effectiveRouteId}
        onClose={() => setOrdersExcelModalOpen(false)}
        onNotify={onNotify}
      />
    </div>
  );
}
