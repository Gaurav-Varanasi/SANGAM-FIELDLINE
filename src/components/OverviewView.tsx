import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Calendar,
  Check,
  FileBarChart2,
  MapPin,
  PhoneCall,
  Plus,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  CanonicalRole,
  Dealer,
  FollowUp,
  NavSection,
  Route,
  UserProfile,
  Visit,
} from '../types';
import {
  formatCurrency,
  formatMonthName,
  formatShortDate,
  formatTime12h,
  getInitials,
  isFollowUpOverdue,
  isTelephonicOrder,
} from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';
import {
  DashboardChannelFilter,
  DashboardScopeMode,
  DashboardTeamSortBy,
  DashboardVisitStatusFilter,
  buildTodayDashboardData,
  filterAndSortTeamMemberRows,
  filterTodayDashboardVisits,
} from '../utils/dashboardAnalytics';
import { StatusText } from './StatusText';
import { COMPANY_PROFILE } from '../data/companyProfile';

interface OverviewViewProps {
  todayIso: string;
  currentUser: UserProfile;
  isAdmin: boolean;
  accessibleUsers: UserProfile[];
  allVisits: Visit[];
  allDealers: Dealer[];
  allRoutes: Route[];
  allFollowUps: FollowUp[];
  dealersById: Map<string, Dealer>;
  activeDailyRoute: Route | null;
  activeRouteCount: number;
  dailyVisitGoal: number;
  selectedScopeUserId: string;
  onChangeScopeUserId: (uid: string) => void;
  onCheckIn: (visitId: string) => void;
  onStartComplete: (visit: Visit) => void;
  onSelectVisit: (visit: Visit) => void;
  onToggleFollowUp: (followUpId: string) => void;
  onScheduleForDealer: (dealerId: string) => void;
  onNavigate: (section: NavSection) => void;
  onOpenMemberOnMap?: (uid: string) => void;
  onOpenAdminAssignments?: () => void;
  onOpenMonthlySummary?: () => void;
  onOpenNewDealer: () => void;
  onOpenNewVisit: () => void;
  onOpenTelephonicOrder?: () => void;
}

const STATUS_FILTERS: DashboardVisitStatusFilter[] = [
  'All',
  'Completed',
  'In Progress',
  'Scheduled',
];

const CHANNEL_FILTERS: Array<{ id: DashboardChannelFilter; label: string }> = [
  { id: 'All', label: 'All' },
  { id: 'Field', label: 'Field' },
  { id: 'Telephonic', label: 'Telephonic' },
];

export function OverviewView({
  todayIso,
  currentUser,
  isAdmin,
  accessibleUsers,
  allVisits,
  allDealers,
  allRoutes,
  allFollowUps,
  dealersById,
  activeDailyRoute,
  activeRouteCount,
  dailyVisitGoal,
  selectedScopeUserId,
  onChangeScopeUserId,
  onCheckIn,
  onStartComplete,
  onSelectVisit,
  onToggleFollowUp,
  onScheduleForDealer,
  onNavigate,
  onOpenMemberOnMap,
  onOpenAdminAssignments,
  onOpenMonthlySummary,
  onOpenNewDealer,
  onOpenNewVisit,
  onOpenTelephonicOrder,
}: OverviewViewProps) {
  const [selectedDateIso, setSelectedDateIso] = useState<string>(todayIso);
  const [scopeMode, setScopeMode] = useState<DashboardScopeMode>('all');
  const [statusFilter, setStatusFilter] = useState<DashboardVisitStatusFilter>('All');
  const [channelFilter, setChannelFilter] = useState<DashboardChannelFilter>('All');
  const [routeIdFilter, setRouteIdFilter] = useState<string>('All');
  const [visitSearch, setVisitSearch] = useState<string>('');
  const [teamSearch, setTeamSearch] = useState<string>('');
  const [teamRoleFilter, setTeamRoleFilter] = useState<CanonicalRole | 'All'>('All');
  const [teamSortBy, setTeamSortBy] = useState<DashboardTeamSortBy>('orderValue');

  const focusedMemberUid =
    selectedScopeUserId && selectedScopeUserId !== 'all' ? selectedScopeUserId : null;

  const dashboard = useMemo(
    () =>
      buildTodayDashboardData({
        todayIso,
        selectedDateIso,
        currentUser,
        isAdmin,
        accessibleUsers,
        visits: allVisits,
        dealers: allDealers,
        routes: allRoutes,
        followUps: allFollowUps,
        dailyVisitGoal,
        scopeMode,
        focusedMemberUid,
      }),
    [
      todayIso,
      selectedDateIso,
      currentUser,
      isAdmin,
      accessibleUsers,
      allVisits,
      allDealers,
      allRoutes,
      allFollowUps,
      dailyVisitGoal,
      scopeMode,
      focusedMemberUid,
    ]
  );

  const isTodaySelected = dashboard.isTodaySelected;
  const isFutureDateSelected = dashboard.isFutureDateSelected;
  const dayHeadingPrefix = isTodaySelected
    ? "Today's"
    : dashboard.selectedDateShortLabel === 'Yesterday'
      ? "Yesterday's"
      : dashboard.selectedDateShortLabel === 'Tomorrow'
        ? "Tomorrow's"
        : `${dashboard.selectedDateShortLabel}`;
  const dayInlineLabel = isTodaySelected
    ? 'today'
    : dashboard.selectedDateShortLabel === 'Yesterday'
      ? 'yesterday'
      : dashboard.selectedDateShortLabel === 'Tomorrow'
        ? 'tomorrow'
        : `on ${dashboard.selectedDateShortLabel}`;

  const { todayDateOption, next7DaysOptions, pastDaysOptions } = useMemo(() => {
    const todayOpt = dashboard.selectableDatesOverview.find((d) => d.isToday) ?? null;
    const futureOpts = dashboard.selectableDatesOverview.filter((d) => d.isFuture);
    const pastOpts = dashboard.selectableDatesOverview
      .filter((d) => !d.isToday && !d.isFuture)
      .reverse();
    return {
      todayDateOption: todayOpt,
      next7DaysOptions: futureOpts,
      pastDaysOptions: pastOpts,
    };
  }, [dashboard.selectableDatesOverview]);

  const usersById = useMemo(
    () => new Map(dashboard.accessibleUsers.map((u) => [u.uid, u])),
    [dashboard.accessibleUsers]
  );

  const filteredDayVisits = useMemo(
    () =>
      filterTodayDashboardVisits(dashboard.todayVisits, {
        statusFilter,
        channelFilter,
        routeIdFilter,
        searchQuery: visitSearch,
        dealersById,
        usersById,
      }),
    [
      dashboard.todayVisits,
      statusFilter,
      channelFilter,
      routeIdFilter,
      visitSearch,
      dealersById,
      usersById,
    ]
  );

  const visibleTeamRows = useMemo(
    () =>
      filterAndSortTeamMemberRows(dashboard.teamRows, {
        scopeMode: dashboard.focusedMember ? 'all' : dashboard.effectiveScopeMode,
        searchQuery: teamSearch,
        roleFilter: teamRoleFilter,
        sortBy: teamSortBy,
      }),
    [
      dashboard.teamRows,
      dashboard.focusedMember,
      dashboard.effectiveScopeMode,
      teamSearch,
      teamRoleFilter,
      teamSortBy,
    ]
  );

  const availableTeamRoles = useMemo(() => {
    const roles = new Set<CanonicalRole>();
    for (const row of dashboard.teamRows) {
      roles.add(row.canonicalRole);
    }
    return Array.from(roles);
  }, [dashboard.teamRows]);

  const maxMemberOrderValue = useMemo(
    () => Math.max(1, ...visibleTeamRows.map((r) => r.todayOrderValue)),
    [visibleTeamRows]
  );

  const maxRouteActivity = useMemo(
    () =>
      Math.max(
        1,
        ...dashboard.routeBreakdown.map((r) =>
          r.orderValue > 0 ? r.orderValue : r.visitCount
        )
      ),
    [dashboard.routeBreakdown]
  );

  const priorityFollowUps = useMemo(
    () => dashboard.openFollowUps.slice(0, 5),
    [dashboard.openFollowUps]
  );

  const { summary } = dashboard;
  const isTeamView = dashboard.targetUids.length > 1;
  const hasActiveVisitFilters =
    statusFilter !== 'All' ||
    channelFilter !== 'All' ||
    routeIdFilter !== 'All' ||
    visitSearch.trim().length > 0;

  const activeRouteFilterLabel = useMemo(() => {
    if (routeIdFilter === 'All') return null;
    const match = dashboard.routeBreakdown.find((r) => r.routeId === routeIdFilter);
    return match ? match.routeName : 'Selected route';
  }, [routeIdFilter, dashboard.routeBreakdown]);

  const handleSelectDate = (nextDateIso: string) => {
    setSelectedDateIso(nextDateIso);
    setRouteIdFilter('All');
  };

  const handleSelectScopeMode = (nextMode: DashboardScopeMode) => {
    setScopeMode(nextMode);
    setRouteIdFilter('All');
    if (selectedScopeUserId !== 'all') {
      onChangeScopeUserId('all');
    }
  };

  const handleToggleMemberFocus = (uid: string) => {
    setRouteIdFilter('All');
    if (focusedMemberUid === uid) {
      onChangeScopeUserId('all');
    } else {
      onChangeScopeUserId(uid);
    }
  };

  const handleClearVisitFilters = () => {
    setStatusFilter('All');
    setChannelFilter('All');
    setRouteIdFilter('All');
    setVisitSearch('');
  };

  // Proportional widths for Visit Status stacked bar
  const totalStatusVisits = summary.todayTotalVisits;
  const completedWidth =
    totalStatusVisits > 0
      ? (summary.todayCompletedVisits / totalStatusVisits) * 100
      : 0;
  const inProgressWidth =
    totalStatusVisits > 0
      ? (summary.todayInProgressVisits / totalStatusVisits) * 100
      : 0;
  const scheduledWidth =
    totalStatusVisits > 0
      ? Math.max(0, 100 - completedWidth - inProgressWidth)
      : 0;

  const totalOrderDenom = Math.max(1, summary.todayOrderValue);
  const fieldOrderShare =
    summary.todayOrderValue > 0
      ? Math.round((summary.todayFieldOrderValue / totalOrderDenom) * 100)
      : 0;
  const telephonicOrderShare =
    summary.todayOrderValue > 0
      ? Math.max(0, 100 - fieldOrderShare)
      : 0;

  const scopeTitleSuffix = dashboard.focusedMember
    ? `${dashboard.focusedMember.displayName} (${formatRoleBadge(dashboard.focusedMember.role)})`
    : dashboard.canViewSubordinates
      ? dashboard.effectiveScopeMode === 'self'
        ? 'My Own Activity'
        : dashboard.effectiveScopeMode === 'subordinates'
          ? `Subordinates Only (${dashboard.subordinateCount})`
          : `All Team (Self + ${dashboard.subordinateCount})`
      : isTodaySelected
        ? 'My Today Activity'
        : `My ${dashboard.selectedDateShortLabel} Activity`;

  return (
    <div className="space-y-8" data-testid="interactive-dashboard">
      {/* Header & Top Action Bar */}
      <section aria-labelledby="dashboard-heading">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1
                id="dashboard-heading"
                className="text-2xl font-semibold tracking-tight text-slate-900"
              >
                {isTodaySelected
                  ? "Today's Dashboard"
                  : isFutureDateSelected
                    ? 'Upcoming Plan Dashboard'
                    : 'Field Dashboard'}
              </h1>

              {/* Date Picker Dropdown (Today, Next 7 Days Plans, Previous 6 Days) */}
              <div
                data-testid="dashboard-date-picker-bar"
                className="inline-flex items-center gap-2"
              >
                <label
                  htmlFor="dashboard-date-select"
                  className="sr-only"
                >
                  Select dashboard date from last 7 days or next 7 days
                </label>
                <div className="relative inline-flex items-center">
                  <Calendar
                    className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none"
                    aria-hidden="true"
                  />
                  <select
                    id="dashboard-date-select"
                    data-testid="dashboard-date-select"
                    value={dashboard.selectedDateIso}
                    onChange={(e) => handleSelectDate(e.target.value)}
                    className="pl-8 pr-7 py-1.5 font-mono text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:border-slate-400 focus:border-slate-600 focus:outline-none tabular-nums cursor-pointer"
                  >
                    {todayDateOption && (
                      <optgroup label="Today">
                        <option value={todayDateOption.dateIso}>
                          Today · {todayDateOption.fullLabel}
                          {todayDateOption.orderValue > 0
                            ? ` (${formatCurrency(todayDateOption.orderValue)})`
                            : todayDateOption.visitCount > 0
                              ? ` (${todayDateOption.visitCount} visit${todayDateOption.visitCount === 1 ? '' : 's'})`
                              : ''}
                        </option>
                      </optgroup>
                    )}

                    <optgroup label="Next 7 Days (Plans)">
                      {next7DaysOptions.map((day) => {
                        const labelPrefix = day.isTomorrow
                          ? `Tomorrow · ${day.fullLabel}`
                          : day.fullLabel;
                        const activitySuffix =
                          day.orderValue > 0
                            ? ` (${formatCurrency(day.orderValue)})`
                            : day.visitCount > 0
                              ? ` (${day.visitCount} planned)`
                              : '';
                        return (
                          <option key={day.dateIso} value={day.dateIso}>
                            {labelPrefix}
                            {activitySuffix}
                          </option>
                        );
                      })}
                    </optgroup>

                    <optgroup label="Previous 6 Days">
                      {pastDaysOptions.map((day) => {
                        const labelPrefix = day.isYesterday
                          ? `Yesterday · ${day.fullLabel}`
                          : day.fullLabel;
                        const activitySuffix =
                          day.orderValue > 0
                            ? ` (${formatCurrency(day.orderValue)})`
                            : day.visitCount > 0
                              ? ` (${day.visitCount} visit${day.visitCount === 1 ? '' : 's'})`
                              : '';
                        return (
                          <option key={day.dateIso} value={day.dateIso}>
                            {labelPrefix}
                            {activitySuffix}
                          </option>
                        );
                      })}
                    </optgroup>
                  </select>
                </div>

                {!isTodaySelected && (
                  <button
                    type="button"
                    data-testid="back-to-today-btn"
                    onClick={() => handleSelectDate(todayIso)}
                    className="text-xs font-medium text-slate-700 underline underline-offset-2 hover:text-slate-950 whitespace-nowrap"
                  >
                    Back to Today
                  </button>
                )}
              </div>
            </div>

            <p className="mt-1.5 text-xs sm:text-sm text-slate-500">
              {COMPANY_PROFILE.name} ·{' '}
              <span className="font-mono font-medium text-slate-700">
                {formatRoleBadge(currentUser.role)}
              </span>{' '}
              · {currentUser.hqName || 'Unassigned HQ'}
              {activeDailyRoute ? (
                <>
                  {' · '}Today&apos;s Beat:{' '}
                  <span className="font-medium text-slate-700">
                    {activeDailyRoute.code} · {activeDailyRoute.name}
                  </span>
                </>
              ) : (
                <>
                  {' · '}
                  <span className="tabular-nums">{activeRouteCount} active routes</span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>Field Map</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>Reports</span>
            </button>
            {onOpenMonthlySummary && (
              <button
                type="button"
                onClick={onOpenMonthlySummary}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <FileBarChart2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>Monthly Summary</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Team Scope Switcher (ZSM, ASM, Admin) */}
        {dashboard.canViewSubordinates && (
          <div
            data-testid="dashboard-scope-bar"
            className="py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Dashboard team scope"
                className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
              >
                <button
                  type="button"
                  data-testid="scope-btn-all"
                  onClick={() => handleSelectScopeMode('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    !dashboard.focusedMember && dashboard.effectiveScopeMode === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Team ({dashboard.accessibleUsers.length})
                </button>
                <button
                  type="button"
                  data-testid="scope-btn-self"
                  onClick={() => handleSelectScopeMode('self')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    !dashboard.focusedMember && dashboard.effectiveScopeMode === 'self'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  My Own
                </button>
                <button
                  type="button"
                  data-testid="scope-btn-subordinates"
                  onClick={() => handleSelectScopeMode('subordinates')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    !dashboard.focusedMember &&
                    dashboard.effectiveScopeMode === 'subordinates'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Subordinates ({dashboard.subordinateCount})
                </button>
              </div>

              {dashboard.focusedMember && (
                <div className="flex items-center gap-2 pl-2 border-l border-slate-200 text-xs">
                  <span className="text-slate-500">Focused:</span>
                  <span className="font-semibold text-slate-900">
                    {dashboard.focusedMember.displayName}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    [{formatRoleBadge(dashboard.focusedMember.role)}]
                  </span>
                  <button
                    type="button"
                    data-testid="clear-member-focus-btn"
                    onClick={() => onChangeScopeUserId('all')}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="dashboard-member-select"
                className="text-xs font-medium text-slate-500 whitespace-nowrap"
              >
                Inspect person:
              </label>
              <select
                id="dashboard-member-select"
                data-testid="dashboard-member-select"
                value={focusedMemberUid ?? 'all'}
                onChange={(e) => {
                  setRouteIdFilter('All');
                  onChangeScopeUserId(e.target.value);
                }}
                className="px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none max-w-[230px]"
              >
                <option value="all">All in current scope</option>
                {dashboard.accessibleUsers.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    [{formatRoleBadge(u.role)}] {u.displayName || u.email}
                    {u.uid === currentUser.uid ? ' (You)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* 4-Column Interactive Selected-Date KPI Strip */}
        <div
          data-testid="overview-metrics"
          className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200"
        >
          <button
            type="button"
            onClick={() => {
              setStatusFilter('All');
              setChannelFilter('All');
            }}
            className="text-left py-5 pr-4 lg:pr-6 border-b lg:border-b-0 border-r border-slate-200 hover:bg-slate-50/70 transition-colors group"
          >
            <p className="text-xs font-medium text-slate-500 group-hover:text-slate-700">
              {dayHeadingPrefix} Visits
            </p>
            <p
              data-testid="metric-today-visits"
              className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums"
            >
              {summary.todayCompletedVisits}
              <span className="text-slate-400 font-normal">
                {' '}
                / {summary.todayTotalVisits}
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {isFutureDateSelected
                ? summary.todayTotalVisits > 0
                  ? `${summary.todayScheduledVisits} planned ${dayInlineLabel}`
                  : `No visits planned ${dayInlineLabel}`
                : summary.todayInProgressVisits > 0
                  ? `${summary.todayInProgressVisits} in progress · ${summary.todayScheduledVisits} scheduled`
                  : summary.todayScheduledVisits > 0
                    ? `${summary.todayScheduledVisits} scheduled remaining`
                    : `Completed ${dayInlineLabel}`}
            </p>
          </button>

          <div className="py-5 pl-4 lg:px-6 border-b lg:border-b-0 lg:border-r border-slate-200">
            <p className="text-xs font-medium text-slate-500">
              {dayHeadingPrefix} Orders
            </p>
            <p
              data-testid="metric-today-orders"
              className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums"
            >
              {formatCurrency(summary.todayOrderValue)}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {summary.todayOrderCount} order{summary.todayOrderCount === 1 ? '' : 's'}{' '}
              {dayInlineLabel}
              <span aria-hidden="true"> · </span>
              <span data-testid="metric-month-orders">
                {formatMonthName(dashboard.selectedDateIso)}:{' '}
                {formatCurrency(summary.monthOrderValue)}
              </span>
            </p>
          </div>

          {isTeamView ? (
            <div className="py-5 pr-4 lg:px-6 border-r border-slate-200">
              <p className="text-xs font-medium text-slate-500">
                {isTodaySelected
                  ? 'Active Team Today'
                  : isFutureDateSelected
                    ? `Planned Team (${dashboard.selectedDateShortLabel})`
                    : `Active Team (${dashboard.selectedDateShortLabel})`}
              </p>
              <p
                data-testid="metric-active-team"
                className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums"
              >
                {summary.activeTeamCount}
                <span className="text-slate-400 font-normal">
                  {' '}
                  / {summary.totalTeamCount}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {summary.locatedTeamCount} GPS live · {summary.onRouteTeamCount} on beat
              </p>
            </div>
          ) : (
            <div className="py-5 pr-4 lg:px-6 border-r border-slate-200">
              <p className="text-xs font-medium text-slate-500">Daily Visit Goal</p>
              <p
                data-testid="metric-goal-percent"
                className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                  summary.isGoalMet ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                {summary.goalPercent}%
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {summary.isGoalMet
                  ? `${summary.goalCompleted}/${summary.goalTarget} target reached`
                  : `${summary.goalRemaining} more to reach ${summary.goalTarget}`}
              </p>
            </div>
          )}

          <div className="py-5 pl-4 lg:pl-6">
            <p className="text-xs font-medium text-slate-500">Follow-ups &amp; Due</p>
            <p
              data-testid="metric-open-followups"
              className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums"
            >
              {summary.openFollowUps}
              <span className="text-xs font-sans font-normal text-slate-400 ml-1.5">
                open
              </span>
            </p>
            <p className="mt-1 text-xs tabular-nums">
              <span
                className={
                  summary.overdueFollowUps > 0
                    ? 'text-red-600 font-medium'
                    : 'text-slate-500'
                }
              >
                {summary.overdueFollowUps > 0
                  ? `${summary.overdueFollowUps} overdue`
                  : 'On schedule'}
              </span>
              <span className="text-slate-400" aria-hidden="true">
                {' '}
                ·{' '}
              </span>
              <span className="text-slate-500">
                {summary.dealersNeedingAttention} due dealers
              </span>
            </p>
          </div>
        </div>

        {/* Daily Goal Progress Bar */}
        <div
          data-testid="daily-goal-progress"
          className="py-4 border-b border-slate-200"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-3">
              <span className="text-xs font-medium text-slate-700">
                Daily Visit Target ({dashboard.selectedDateShortLabel}) ·{' '}
                <span className="font-normal text-slate-500">{scopeTitleSuffix}</span>
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="text-xs text-slate-400 hover:text-slate-900 hover:underline underline-offset-2 transition-colors whitespace-nowrap"
                >
                  Adjust goal
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
              <span className="font-medium text-slate-900">
                {summary.goalCompleted} / {summary.goalTarget} completed
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span
                className={
                  summary.isGoalMet
                    ? 'font-medium text-emerald-700'
                    : 'text-slate-500'
                }
              >
                {summary.isGoalMet
                  ? 'Goal reached'
                  : `${summary.goalRemaining} remaining (${summary.goalPercent}%)`}
              </span>
            </div>
          </div>

          <div
            role="progressbar"
            aria-label="Daily visit goal progress"
            aria-valuenow={summary.goalCompleted}
            aria-valuemin={0}
            aria-valuemax={summary.goalTarget}
            className="mt-2.5 h-2 w-full bg-slate-100 rounded-sm overflow-hidden"
          >
            <svg
              className="block w-full h-full"
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <rect
                x="0"
                y="0"
                width={summary.goalPercent}
                height="8"
                className={
                  summary.isGoalMet
                    ? 'fill-emerald-600 transition-all duration-200'
                    : 'fill-slate-900 transition-all duration-200'
                }
              />
            </svg>
          </div>
        </div>
      </section>

      {/* Interactive Breakdown Charts (Status, Channels, Routes) */}
      <section
        aria-label={`${dayHeadingPrefix} interactive analytics`}
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-6 border-b border-slate-200"
      >
        {/* Left: Status & Channel Breakdown */}
        <div className="lg:col-span-6 space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h2 className="text-sm font-semibold text-slate-900">
                {dayHeadingPrefix} Visit Status Mix
              </h2>
              <span className="text-[11px] text-slate-400">
                Click a status to filter list
              </span>
            </div>

            <div className="h-2.5 w-full bg-slate-100 rounded-sm overflow-hidden">
              {totalStatusVisits > 0 ? (
                <svg
                  className="block w-full h-full"
                  viewBox="0 0 100 10"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <rect
                    x="0"
                    y="0"
                    width={completedWidth}
                    height="10"
                    className="fill-emerald-600 transition-all duration-200"
                  />
                  <rect
                    x={completedWidth}
                    y="0"
                    width={inProgressWidth}
                    height="10"
                    className="fill-amber-500 transition-all duration-200"
                  />
                  <rect
                    x={completedWidth + inProgressWidth}
                    y="0"
                    width={scheduledWidth}
                    height="10"
                    className="fill-slate-400 transition-all duration-200"
                  />
                </svg>
              ) : null}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) =>
                    prev === 'Completed' ? 'All' : 'Completed'
                  )
                }
                className={`px-2.5 py-2 text-left rounded-md border transition-colors ${
                  statusFilter === 'Completed'
                    ? 'border-emerald-600 bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span
                    className="w-2 h-2 rounded-xs bg-emerald-600 shrink-0"
                    aria-hidden="true"
                  />
                  Completed
                </span>
                <span className="mt-1 block font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {summary.todayCompletedVisits}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) =>
                    prev === 'In Progress' ? 'All' : 'In Progress'
                  )
                }
                className={`px-2.5 py-2 text-left rounded-md border transition-colors ${
                  statusFilter === 'In Progress'
                    ? 'border-amber-500 bg-amber-50/70'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span
                    className="w-2 h-2 rounded-xs bg-amber-500 shrink-0"
                    aria-hidden="true"
                  />
                  In Progress
                </span>
                <span className="mt-1 block font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {summary.todayInProgressVisits}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) =>
                    prev === 'Scheduled' ? 'All' : 'Scheduled'
                  )
                }
                className={`px-2.5 py-2 text-left rounded-md border transition-colors ${
                  statusFilter === 'Scheduled'
                    ? 'border-slate-700 bg-slate-100'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <span
                    className="w-2 h-2 rounded-xs bg-slate-400 shrink-0"
                    aria-hidden="true"
                  />
                  Scheduled
                </span>
                <span className="mt-1 block font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {summary.todayScheduledVisits}
                </span>
              </button>
            </div>
          </div>

          {/* Order Channel Split (Field vs Telephonic) */}
          <div className="pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {dayHeadingPrefix} Order Channel Split
              </h3>
              {summary.todayDiscountTotal > 0 && (
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  Discounts: {formatCurrency(summary.todayDiscountTotal)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setChannelFilter((prev) => (prev === 'Field' ? 'All' : 'Field'))
                }
                className={`p-3 text-left rounded-md border transition-colors ${
                  channelFilter === 'Field'
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">Field Visits</span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {fieldOrderShare}%
                  </span>
                </div>
                <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(summary.todayFieldOrderValue)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                  {summary.todayFieldVisits} visit{summary.todayFieldVisits === 1 ? '' : 's'} ·{' '}
                  {summary.todayFieldOrderCount} order{summary.todayFieldOrderCount === 1 ? '' : 's'}
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  setChannelFilter((prev) =>
                    prev === 'Telephonic' ? 'All' : 'Telephonic'
                  )
                }
                className={`p-3 text-left rounded-md border transition-colors ${
                  channelFilter === 'Telephonic'
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    Telephonic Orders
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {telephonicOrderShare}%
                  </span>
                </div>
                <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(summary.todayTelephonicOrderValue)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                  {summary.todayTelephonicVisits} call
                  {summary.todayTelephonicVisits === 1 ? '' : 's'} ·{' '}
                  {summary.todayTelephonicOrderCount} order
                  {summary.todayTelephonicOrderCount === 1 ? '' : 's'}
                </p>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Route-wise Breakdown */}
        <div className="lg:col-span-6 lg:pl-8 lg:border-l lg:border-slate-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-semibold text-slate-900">
                {dayHeadingPrefix} Route Performance
              </h2>
              {routeIdFilter !== 'All' && (
                <button
                  type="button"
                  onClick={() => setRouteIdFilter('All')}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap"
                >
                  Show all routes
                </button>
              )}
            </div>

            {dashboard.routeBreakdown.length === 0 ? (
              <div className="py-8 px-4 border border-dashed border-slate-200 rounded-lg text-center">
                <p className="text-xs font-medium text-slate-700">
                  {isFutureDateSelected
                    ? `No route plans assigned ${dayInlineLabel}`
                    : `No route activity recorded ${dayInlineLabel}`}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {isTodaySelected
                    ? 'Log a field visit or telephonic order to see live route totals here.'
                    : isFutureDateSelected
                      ? 'Assign visits for upcoming dates from Create Visit Log or Log Visit.'
                      : 'Choose another date above or return to Today to log new visits.'}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenNewVisit}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Log Visit</span>
                  </button>
                  {onOpenTelephonicOrder && (
                    <button
                      type="button"
                      onClick={onOpenTelephonicOrder}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Telephonic Order</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {dashboard.routeBreakdown.slice(0, 5).map((routeRow) => {
                  const isSelected = routeIdFilter === routeRow.routeId;
                  const metricVal =
                    routeRow.orderValue > 0
                      ? routeRow.orderValue
                      : routeRow.visitCount;
                  const widthPct = Math.max(
                    6,
                    Math.min(100, Math.round((metricVal / maxRouteActivity) * 100))
                  );
                  return (
                    <button
                      key={routeRow.routeId}
                      type="button"
                      onClick={() =>
                        setRouteIdFilter((prev) =>
                          prev === routeRow.routeId ? 'All' : routeRow.routeId
                        )
                      }
                      className={`w-full text-left px-3 py-2 rounded-md border transition-colors ${
                        isSelected
                          ? 'border-slate-900 bg-slate-50'
                          : 'border-slate-200/80 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-xs font-medium text-slate-900 truncate">
                          {routeRow.routeCode ? `${routeRow.routeCode} · ` : ''}
                          {routeRow.routeName}
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                          {routeRow.orderValue > 0
                            ? formatCurrency(routeRow.orderValue)
                            : `${routeRow.completedCount}/${routeRow.visitCount} visits`}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-3">
                        <div className="flex-1 h-1.5 bg-slate-100 rounded-xs overflow-hidden">
                          <div
                            className={`h-full transition-all duration-200 ${
                              isSelected ? 'bg-emerald-600' : 'bg-slate-800'
                            }`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                          {routeRow.completedCount}/{routeRow.visitCount} done
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Interactive Subordinate & Team Performance Matrix */}
      {dashboard.canViewSubordinates && (
        <section
          aria-labelledby="team-today-heading"
          data-testid="team-performance-section"
          className="space-y-4"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <Users className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <h2
                  id="team-today-heading"
                  className="text-base font-semibold text-slate-900"
                >
                  Self &amp; Subordinates — {dayHeadingPrefix}{' '}
                  {isFutureDateSelected ? 'Plan' : 'Activity'}
                </h2>
                <p className="text-xs text-slate-500">
                  Click any team member to filter KPIs, charts, and visits for{' '}
                  {dashboard.selectedDateLabel}.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                  placeholder="Search team..."
                  aria-label="Search team members"
                  className="pl-8 pr-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none w-40"
                />
              </div>

              {availableTeamRoles.length > 1 && (
                <select
                  aria-label="Filter team by role"
                  value={teamRoleFilter}
                  onChange={(e) =>
                    setTeamRoleFilter(e.target.value as CanonicalRole | 'All')
                  }
                  className="px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  <option value="All">All Roles</option>
                  {availableTeamRoles.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Sort team members"
                value={teamSortBy}
                onChange={(e) => setTeamSortBy(e.target.value as DashboardTeamSortBy)}
                className="px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="orderValue">Sort: Orders</option>
                <option value="completedVisits">Sort: Completed Visits</option>
                <option value="totalVisits">Sort: Total Visits</option>
                <option value="name">Sort: Name</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3.5">Team Member</th>
                  <th className="py-2.5 px-3">
                    {isTodaySelected
                      ? "Today's Beat & Live GPS"
                      : isFutureDateSelected
                        ? 'Planned Route & GPS'
                        : 'Route & Live GPS'}
                  </th>
                  <th className="py-2.5 px-3 text-right">{dayHeadingPrefix} Visits</th>
                  <th className="py-2.5 px-3 text-right">{dayHeadingPrefix} Orders</th>
                  <th className="py-2.5 px-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {visibleTeamRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 px-4 text-center text-xs text-slate-500"
                    >
                      No team members match the current search or role filter.
                    </td>
                  </tr>
                ) : (
                  visibleTeamRows.map((row) => {
                    const isFocused = focusedMemberUid === row.user.uid;
                    const orderBarWidth =
                      row.todayOrderValue > 0
                        ? Math.max(
                            8,
                            Math.round((row.todayOrderValue / maxMemberOrderValue) * 100)
                          )
                        : 0;

                    return (
                      <tr
                        key={row.user.uid}
                        data-testid={`team-row-${row.user.uid}`}
                        onClick={() => handleToggleMemberFocus(row.user.uid)}
                        className={`cursor-pointer transition-colors ${
                          isFocused
                            ? 'bg-slate-900/[0.04]'
                            : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <td className="py-3 px-3.5">
                          <div className="flex items-center gap-2.5 min-w-[180px]">
                            <div
                              aria-hidden="true"
                              className={`w-7 h-7 rounded-full font-display text-[11px] font-semibold flex items-center justify-center shrink-0 ${
                                isFocused
                                  ? 'bg-emerald-600 text-white'
                                  : row.isSelf
                                    ? 'bg-slate-900 text-white'
                                    : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {getInitials(row.user.displayName || row.user.email)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">
                                {row.user.displayName || row.user.email}
                                {row.isSelf && (
                                  <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                                    (You)
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                <span className="font-mono font-semibold text-slate-700">
                                  {row.roleBadge}
                                </span>
                                {' · '}
                                {row.user.hqName || 'Unassigned HQ'}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 min-w-[190px]">
                          <p className="text-xs text-slate-800 truncate max-w-[230px]">
                            {row.activeTodayRouteName ?? (
                              <span className="text-slate-400">
                                {isTodaySelected
                                  ? 'Beat not selected'
                                  : isFutureDateSelected
                                    ? 'No plan assigned'
                                    : 'No beat logged'}
                              </span>
                            )}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px]">
                            <span
                              className={`font-mono tabular-nums ${
                                row.gpsFreshness === 'live'
                                  ? 'text-emerald-700 font-medium'
                                  : row.gpsFreshness === 'recent'
                                    ? 'text-amber-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              {row.hasLiveGps
                                ? `GPS ${row.gpsFreshness === 'live' ? 'Live' : 'Seen'} · ${row.gpsRelativeTime}`
                                : 'No GPS'}
                            </span>
                            {row.hasLiveGps && onOpenMemberOnMap && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenMemberOnMap(row.user.uid);
                                }}
                                className="inline-flex items-center gap-0.5 font-medium text-slate-700 hover:text-slate-950 underline underline-offset-2 whitespace-nowrap"
                              >
                                <MapPin className="w-3 h-3" aria-hidden="true" />
                                <span>Map</span>
                              </button>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right min-w-[130px]">
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">
                            {row.todayCompletedVisits}
                            <span className="font-normal text-slate-400">
                              {' '}
                              / {row.todayTotalVisits}
                            </span>
                          </p>
                          <div className="mt-1 flex items-center justify-end gap-2">
                            <div className="w-16 h-1.5 bg-slate-100 rounded-xs overflow-hidden">
                              <div
                                className={`h-full ${
                                  row.isGoalMet ? 'bg-emerald-600' : 'bg-slate-700'
                                }`}
                                style={{ width: `${row.goalPercent}%` }}
                              />
                            </div>
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums w-8 text-right">
                              {row.goalPercent}%
                            </span>
                          </div>
                          {row.todayInProgressVisits > 0 && (
                            <p className="mt-0.5 text-[11px] text-amber-700 font-medium tabular-nums">
                              {row.todayInProgressVisits} in progress
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right min-w-[140px]">
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatCurrency(row.todayOrderValue)}
                          </p>
                          <div className="mt-1 flex items-center justify-end gap-2">
                            <div className="w-16 h-1.5 bg-slate-100 rounded-xs overflow-hidden">
                              <div
                                className="h-full bg-emerald-600"
                                style={{ width: `${orderBarWidth}%` }}
                              />
                            </div>
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {row.todayOrderCount} ord
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleMemberFocus(row.user.uid);
                            }}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                              isFocused
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:text-slate-900'
                            }`}
                          >
                            {isFocused ? 'Viewing' : 'Inspect'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Main Split: Interactive Visits & Orders Feed + Open Follow-ups & Due Dealers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
        <section aria-labelledby="today-route-heading" className="lg:col-span-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2
                id="today-route-heading"
                className="text-base font-semibold text-slate-900"
              >
                {isFutureDateSelected
                  ? `${dayHeadingPrefix} Assigned Visits`
                  : `${dayHeadingPrefix} Visits & Orders`}
                <span className="ml-2 font-mono text-xs font-normal text-slate-400 tabular-nums">
                  ({filteredDayVisits.length}
                  {filteredDayVisits.length !== dashboard.todayVisits.length
                    ? ` of ${dashboard.todayVisits.length}`
                    : ''}
                  )
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onOpenNewVisit}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Log visit</span>
              </button>
              {onOpenTelephonicOrder && (
                <button
                  type="button"
                  onClick={onOpenTelephonicOrder}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Telephonic</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('visits')}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <span>All visits</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Interactive Activity Filter Toolbar */}
          <div className="py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_FILTERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}

              <span className="h-4 w-px bg-slate-200 mx-1 hidden sm:inline-block" aria-hidden="true" />

              {CHANNEL_FILTERS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setChannelFilter(ch.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    channelFilter === ch.id
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={visitSearch}
                  onChange={(e) => setVisitSearch(e.target.value)}
                  placeholder="Filter dealer, rep..."
                  aria-label="Filter visits"
                  className="pl-8 pr-2.5 py-1 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none w-40 sm:w-44"
                />
              </div>

              {hasActiveVisitFilters && (
                <button
                  type="button"
                  onClick={handleClearVisitFilters}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          {activeRouteFilterLabel && (
            <div className="py-2 px-3 mt-2 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">
                Filtered by route:{' '}
                <strong className="font-medium text-slate-900">
                  {activeRouteFilterLabel}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setRouteIdFilter('All')}
                className="text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap"
              >
                Clear route
              </button>
            </div>
          )}

          {filteredDayVisits.length === 0 ? (
            <div className="py-12 text-center border-b border-slate-200">
              {hasActiveVisitFilters ? (
                <>
                  <p className="text-sm font-medium text-slate-900">
                    No visits match these filters
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Clear your status, channel, route, or search filter to view all stops{' '}
                    {dayInlineLabel}.
                  </p>
                  <button
                    type="button"
                    onClick={handleClearVisitFilters}
                    className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset Filters</span>
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-slate-900">
                    {dealersById.size === 0
                      ? 'Your workspace is ready for Indian field records'
                      : isFutureDateSelected
                        ? `No dealer visits planned ${dayInlineLabel} (${scopeTitleSuffix})`
                        : `No dealer visits logged ${dayInlineLabel} (${scopeTitleSuffix})`}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {dealersById.size === 0
                      ? isAdmin
                        ? 'Add Headquarters and Routes in Admin Console, assign them to a Salesperson, or add your first Dealer to start logging visits in ₹ INR.'
                        : 'Add your first Dealer account to start logging field visits and orders in ₹ INR.'
                      : isTodaySelected
                        ? 'Add a field visit or telephonic order to start tracking today’s orders and check-ins.'
                        : isFutureDateSelected
                          ? 'Select another date above, return to Today, or bulk assign visits in Create Visit Log.'
                          : 'Select another date from the last 7 or next 7 days above or return to Today.'}
                  </p>
                  {dealersById.size === 0 ? (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={onOpenNewDealer}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Add Dealer</span>
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenAdminAssignments
                              ? onOpenAdminAssignments()
                              : onNavigate('admin')
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                        >
                          <span>Manage HQ &amp; Routes</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      {!isTodaySelected && (
                        <button
                          type="button"
                          onClick={() => handleSelectDate(todayIso)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                        >
                          <span>Back to Today</span>
                        </button>
                      )}
                      {isFutureDateSelected && (
                        <button
                          type="button"
                          onClick={() => onNavigate('create-visit-log')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                        >
                          <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Create Visit Log</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onOpenNewVisit}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Log Visit</span>
                      </button>
                      {onOpenTelephonicOrder && (
                        <button
                          type="button"
                          onClick={onOpenTelephonicOrder}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                        >
                          <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Telephonic Order</span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100" data-testid="today-route-list">
              {filteredDayVisits.map((visit) => {
                const dealer = dealersById.get(visit.dealerId);
                const owner = usersById.get(visit.ownerId);
                const telephonic = isTelephonicOrder(visit);
                return (
                  <li
                    key={visit.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 -mx-3 px-3 rounded-lg transition-colors"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="w-20 shrink-0 pt-0.5">
                        <span className="font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {formatTime12h(visit.scheduledTime)}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectVisit(visit)}
                          className="text-left text-sm font-medium text-slate-900 hover:underline focus-visible:underline truncate block max-w-full"
                        >
                          {dealer?.name ?? 'Unknown Dealer'}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span
                            className={`whitespace-nowrap ${
                              telephonic ? 'font-medium text-slate-700' : ''
                            }`}
                          >
                            {visit.purpose}
                          </span>
                          <span className="inline-flex items-center gap-2 whitespace-nowrap">
                            <span aria-hidden="true">·</span>
                            <span>{dealer?.routeName ?? dealer?.city ?? '—'}</span>
                          </span>
                          <span className="inline-flex items-center gap-2 whitespace-nowrap">
                            <span aria-hidden="true">·</span>
                            <StatusText status={visit.status} />
                          </span>
                          {isTeamView && owner && (
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-slate-600">
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[11px] font-semibold text-slate-700">
                                {formatRoleBadge(owner.role)}
                              </span>
                              <span>
                                {owner.displayName}
                                {owner.uid === currentUser.uid ? ' (You)' : ''}
                              </span>
                            </span>
                          )}
                        </div>
                        {visit.notes && (
                          <p className="mt-1.5 text-xs text-slate-500 line-clamp-1">
                            {visit.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 sm:shrink-0 pl-24 sm:pl-0">
                      {visit.status === 'Scheduled' && (
                        <button
                          type="button"
                          onClick={() => onCheckIn(visit.id)}
                          aria-label={`Check in at ${dealer?.name ?? 'dealer'}`}
                          className="px-3.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
                        >
                          Check In
                        </button>
                      )}
                      {visit.status === 'In Progress' && (
                        <button
                          type="button"
                          onClick={() => onStartComplete(visit)}
                          aria-label={`Complete visit at ${dealer?.name ?? 'dealer'}`}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
                        >
                          Complete Visit
                        </button>
                      )}
                      {visit.status === 'Completed' && (
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-xs font-medium text-slate-700 tabular-nums">
                            {visit.orderValue > 0 ? formatCurrency(visit.orderValue) : '—'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectVisit(visit)}
                            aria-label={`View details for ${dealer?.name ?? 'dealer'}`}
                            className="text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
                          >
                            Details
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right Rail: Open Follow-ups & Due Dealers */}
        <div className="lg:col-span-4 space-y-10">
          <section aria-labelledby="priority-followups-heading">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h2
                id="priority-followups-heading"
                className="text-base font-semibold text-slate-900"
              >
                Open Follow-ups
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('followups')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                Manage
              </button>
            </div>

            {priorityFollowUps.length === 0 ? (
              <p className="py-8 text-xs text-slate-500">
                All follow-up commitments are cleared.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {priorityFollowUps.map((item) => {
                  const dealer = dealersById.get(item.dealerId);
                  const owner = usersById.get(item.ownerId);
                  const overdue = isFollowUpOverdue(item, todayIso);
                  return (
                    <li key={item.id} className="py-3.5 flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => onToggleFollowUp(item.id)}
                        aria-label={`Mark "${item.title}" as complete`}
                        className="mt-0.5 w-4 h-4 rounded border border-slate-300 flex items-center justify-center text-transparent hover:border-slate-500 hover:text-slate-400 transition-colors shrink-0"
                      >
                        <Check className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-900 leading-snug">{item.title}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                          <span className="truncate">{dealer?.name ?? 'Unknown'}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-mono tabular-nums whitespace-nowrap ${
                              overdue ? 'text-red-600 font-medium' : 'text-slate-500'
                            }`}
                          >
                            {overdue ? 'Overdue · ' : ''}
                            {formatShortDate(item.dueDate, todayIso)}
                          </span>
                          {isTeamView && owner && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-600 truncate">
                                {owner.displayName}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="attention-dealers-heading">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h2
                id="attention-dealers-heading"
                className="text-base font-semibold text-slate-900"
              >
                Due for Visit
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('dealers')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                Directory
              </button>
            </div>

            {dashboard.attentionDealers.length === 0 ? (
              <p className="py-8 text-xs text-slate-500">
                Every dealer is within its scheduled visit cadence.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {dashboard.attentionDealers.slice(0, 4).map((dealer) => {
                  const owner = usersById.get(dealer.ownerId);
                  return (
                    <li
                      key={dealer.id}
                      className="py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {dealer.name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums truncate">
                          {dealer.daysSinceLastVisit !== null
                            ? `Last visited ${dealer.daysSinceLastVisit}d ago`
                            : 'No visits logged'}
                          <span aria-hidden="true"> · </span>
                          <span>{dealer.city}</span>
                          {isTeamView && owner && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-slate-600">{owner.displayName}</span>
                            </>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onScheduleForDealer(dealer.id)}
                        aria-label={`Schedule visit with ${dealer.name}`}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                      >
                        Schedule
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
