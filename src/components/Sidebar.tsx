import { useEffect, useState } from 'react';
import {
  BarChart3,
  Building2,
  CalendarCheck2,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardPlus,
  LayoutGrid,
  LocateFixed,
  LogOut,
  Map as MapIcon,
  Package,
  Pencil,
  Route as RouteIcon,
  Shield,
  ShoppingBag,
  Tags,
  Users,
  X,
} from 'lucide-react';
import { NavSection, Route, UserProfile } from '../types';
import { ReportTabType } from '../utils/reportsEngine';
import { REPORT_SUBMENU_ITEMS } from '../utils/userWiseReports';
import {
  formatRelativeLocationTime,
  getInitials,
  hasValidGpsCoords,
} from '../utils/visitLogic';
import { formatRoleBadge } from '../utils/roleHierarchy';
import {
  getDisplayContactEmail,
  getDisplayEmployeeId,
} from '../utils/employeeAuth';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { CompanyLogo } from './CompanyLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  activeReportTab?: ReportTabType;
  onSelectReportTab?: (tab: ReportTabType) => void;
  profile: UserProfile;
  isAdmin: boolean;
  counts: {
    todayVisits: number;
    todayOrders?: number;
    openFollowUps: number;
    dealers: number;
    products: number;
    users: number;
  };
  sharingLocation: boolean;
  onShareLocation: () => void;
  onClearLocation: () => void;
  dailyRoute: Route | null;
  hasAssignedRoutes: boolean;
  onOpenDailyRoute: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onEditOwnProfile?: () => void;
  signingOut?: boolean;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'overview', label: 'Dashboard', icon: LayoutGrid },
  { id: 'visits', label: 'Visits', icon: CalendarCheck2 },
  { id: 'create-visit-log', label: 'Create Visit Log', icon: ClipboardPlus },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'dealers', label: 'Dealers', icon: Building2 },
  { id: 'map', label: 'Field Map', icon: MapIcon },
  { id: 'followups', label: 'Follow-ups', icon: CheckSquare },
  { id: 'pricelist', label: 'Price List', icon: Tags },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

const REPORT_SUBMENU_ICONS: Record<ReportTabType, typeof CalendarDays> = {
  daily: CalendarDays,
  monthly: Users,
  party: Building2,
  route: RouteIcon,
  product: Package,
};

export function Sidebar({
  activeSection,
  onSelectSection,
  activeReportTab = 'daily',
  onSelectReportTab,
  profile,
  isAdmin,
  counts,
  sharingLocation,
  onShareLocation,
  onClearLocation,
  dailyRoute,
  hasAssignedRoutes,
  onOpenDailyRoute,
  mobileOpen,
  onCloseMobile,
  onEditOwnProfile,
  signingOut = false,
  onSignOut,
}: SidebarProps) {
  const [reportsMenuOpen, setReportsMenuOpen] = useState<boolean>(
    activeSection === 'reports'
  );

  useEffect(() => {
    if (activeSection === 'reports') {
      setReportsMenuOpen(true);
    }
  }, [activeSection]);

  const hasSharedLocation = hasValidGpsCoords(
    profile.lastKnownLat,
    profile.lastKnownLng
  );
  const getCount = (id: NavSection): number | null => {
    if (id === 'visits') return counts.todayVisits;
    if (id === 'orders') return counts.todayOrders ?? 0;
    if (id === 'dealers') return counts.dealers;
    if (id === 'followups') return counts.openFollowUps;
    if (id === 'pricelist') return counts.products;
    return null;
  };

  const navContent = (
    <div className="flex h-full flex-col bg-slate-50 border-r border-slate-200 overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3.5 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            onSelectSection('overview');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left min-w-0 group"
        >
          <CompanyLogo size="sm" />
          <span className="min-w-0">
            <span className="block font-display text-xs font-semibold tracking-tight text-slate-900 leading-tight truncate group-hover:text-slate-700">
              {COMPANY_PROFILE.name}
            </span>
            <span className="block text-[11px] text-slate-500 leading-tight mt-0.5 truncate">
              {COMPANY_PROFILE.address}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="md:hidden p-1.5 -mr-1 text-slate-500 hover:text-slate-900 rounded-md shrink-0"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Primary" className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const count = getCount(item.id);

          if (item.id === 'reports') {
            return (
              <div key={item.id} className="space-y-1">
                <button
                  type="button"
                  data-testid="sidebar-reports-toggle"
                  aria-expanded={reportsMenuOpen}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    if (activeSection !== 'reports') {
                      onSelectSection('reports');
                      setReportsMenuOpen(true);
                    } else {
                      setReportsMenuOpen((prev) => !prev);
                    }
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-slate-900' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </span>
                  {reportsMenuOpen ? (
                    <ChevronDown
                      className="w-3.5 h-3.5 text-slate-400 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronRight
                      className="w-3.5 h-3.5 text-slate-400 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>

                {reportsMenuOpen && (
                  <div
                    role="group"
                    aria-label="Reports sub-menu"
                    data-testid="sidebar-reports-submenu"
                    className="pl-4 space-y-0.5"
                  >
                    {REPORT_SUBMENU_ITEMS.map((sub) => {
                      const SubIcon = REPORT_SUBMENU_ICONS[sub.id];
                      const subActive =
                        activeSection === 'reports' && activeReportTab === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          data-testid={`sidebar-report-sub-${sub.id}`}
                          aria-current={subActive ? 'page' : undefined}
                          onClick={() => {
                            onSelectSection('reports');
                            onSelectReportTab?.(sub.id);
                            onCloseMobile();
                          }}
                          className={`w-full flex items-center gap-2.5 pl-3 pr-2.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                            subActive
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/90'
                          }`}
                        >
                          <SubIcon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              subActive ? 'text-white' : 'text-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-slate-900' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>
              {count !== null && (
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  {count}
                </span>
              )}
            </button>
          );
        })}

        {isAdmin && (
          <div className="pt-4 mt-4 border-t border-slate-200/80">
            <button
              type="button"
              onClick={() => {
                onSelectSection('admin');
                onCloseMobile();
              }}
              aria-current={activeSection === 'admin' ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeSection === 'admin'
                  ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
              }`}
            >
              <span className="flex items-center gap-3">
                <Shield
                  className={`w-4 h-4 shrink-0 ${
                    activeSection === 'admin' ? 'text-slate-900' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>Admin Console</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {counts.users}
              </span>
            </button>
          </div>
        )}
      </nav>

      <div className="shrink-0 px-4 py-3.5 border-t border-slate-200 space-y-2.5">
        <div className="flex items-start gap-2.5 px-2">
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-full bg-slate-900 text-white font-display text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5"
          >
            {getInitials(profile.displayName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <p className="text-sm font-medium text-slate-900 truncate">
                {profile.displayName}
              </p>
              {onEditOwnProfile && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onEditOwnProfile();
                  }}
                  aria-label="Edit my profile email and mobile"
                  title="Edit my email ID & mobile"
                  className="p-1 text-slate-400 hover:text-slate-900 rounded shrink-0"
                >
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate">
              <span className="font-mono font-semibold text-slate-700">
                {formatRoleBadge(profile.role)}
              </span>
              {getDisplayEmployeeId(profile) ? (
                <>
                  {' · '}
                  <span className="font-mono text-slate-600">
                    {getDisplayEmployeeId(profile)}
                  </span>
                </>
              ) : null}
              {' · '}
              {profile.hqName || 'Unassigned HQ'}
            </p>
            {getDisplayContactEmail(profile) ? (
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {getDisplayContactEmail(profile)}
              </p>
            ) : onEditOwnProfile ? (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onEditOwnProfile();
                }}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-900 underline underline-offset-2 mt-0.5"
              >
                + Add Email ID
              </button>
            ) : null}
          </div>
        </div>

        {!isAdmin && hasAssignedRoutes && (
          <div className="px-2 py-2 rounded-lg bg-white border border-slate-200/80 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 min-w-0 truncate">
                <RouteIcon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    dailyRoute ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">
                  {dailyRoute
                    ? `${dailyRoute.code} · ${dailyRoute.name}`
                    : "Today's route not set"}
                </span>
              </span>
            </div>
            {dailyRoute &&
              dailyRoute.assignedUserId &&
              dailyRoute.assignedUserId !== profile.uid &&
              dailyRoute.assignedUserName && (
                <p className="text-[11px] text-slate-500 truncate pl-5">
                  Team: {dailyRoute.assignedUserName}
                </p>
              )}
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenDailyRoute();
              }}
              className="w-full px-2 py-1 text-[11px] font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:border-slate-300 transition-colors whitespace-nowrap"
            >
              {dailyRoute ? "Change Today's Route" : "Set Today's Route"}
            </button>
          </div>
        )}

        <div className="px-2 py-2 rounded-lg bg-white border border-slate-200/80 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 min-w-0 truncate">
              <LocateFixed
                className={`w-3.5 h-3.5 shrink-0 ${
                  hasSharedLocation ? 'text-emerald-600' : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">
                {hasSharedLocation
                  ? `GPS · ${formatRelativeLocationTime(profile.lastKnownUpdatedAt)}`
                  : 'Field GPS not shared'}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={sharingLocation}
              onClick={onShareLocation}
              className="flex-1 px-2 py-1 text-[11px] font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:border-slate-300 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {sharingLocation
                ? 'Locating...'
                : hasSharedLocation
                  ? 'Update GPS'
                  : 'Share GPS Location'}
            </button>
            {hasSharedLocation && (
              <button
                type="button"
                disabled={sharingLocation}
                onClick={onClearLocation}
                className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-red-600 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <PWAInstallButton variant="sidebar" showGuideFallback />
          <button
            type="button"
            disabled={signingOut}
            data-testid="sidebar-logout-btn"
            onClick={() => {
              onCloseMobile();
              onSignOut();
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:text-red-700 hover:border-red-200 hover:bg-red-50/70 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{signingOut ? 'Logging out...' : 'Logout'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:block w-60 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/25 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full shadow-xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
