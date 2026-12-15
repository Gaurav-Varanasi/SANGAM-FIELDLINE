import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Building2,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Database,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  History,
  KeyRound,
  LayoutGrid,
  LocateFixed,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  AdminAuditLog,
  CreatedUserCredentials,
  Dealer,
  EodAutoSyncConfig,
  EodSyncTarget,
  FollowUp,
  HQ,
  HQFormInput,
  MonthlyArchiveConfig,
  Product,
  Route,
  RouteFormInput,
  RouteStatus,
  UserCreateFormInput,
  UserEditFormInput,
  UserInvite,
  UserProfile,
  UserRole,
  Visit,
} from '../types';
import {
  AuditCategoryFilter,
  DAILY_VISIT_GOAL_LIMITS,
  ProductFilters,
  VISIT_DAY_OPTIONS,
  computeUserActivitySummaries,
  extractAdminOrderLines,
  filterAssignableSalespeople,
  filterAuditLogs,
  filterPendingInvites,
  filterProducts,
  filterRecordsByOwner,
  formatAuditTimestamp,
  formatCurrency,
  formatShortDate,
  formatTime12h,
  generateNextHQCode,
  generateNextRouteCode,
  hasValidGpsCoords,
  isSalesperson,
  isUserBlocked,
  validateDailyVisitGoal,
  validateHQInput,
  validateRouteInput,
} from '../utils/visitLogic';
import { analyzeMonthlyArchiveCandidates } from '../utils/monthlyArchive';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { CompanyLogo } from './CompanyLogo';
import { AddUserModal } from './AddUserModal';
import { ActivateLegacyUserModal } from './ActivateLegacyUserModal';
import { RegeneratePasswordModal } from './RegeneratePasswordModal';
import {
  BulkCredentialsModal,
  BulkCredentialsMode,
  BulkCredentialsResult,
  BulkPasswordStrategy,
} from './BulkCredentialsModal';
import { AdminEditModal, AdminEditTarget } from './AdminEditModal';
import { AddressAutocompleteInput } from './AddressAutocompleteInput';
import { SheetsSyncView } from './SheetsSyncView';
import { AdminSalespersonLocationsView } from './AdminSalespersonLocationsView';
import { AdminOrdersReportView } from './AdminOrdersReportView';
import { MonthlySummaryView } from './MonthlySummaryView';
import { ProductsView } from './ProductsView';
import { AdminRoleManagementView } from './AdminRoleManagementView';
import {
  ASSIGNABLE_FIELD_ROLES,
  ROLE_META,
  formatRoleBadge,
  getEligibleManagers,
  isFieldRole,
  normalizeUserRole,
} from '../utils/roleHierarchy';
import { SpreadsheetInfo } from '../services/googleSheetsService';
import { SheetImportPreview } from '../utils/sheetsSync';
import {
  DEFAULT_ACTIVATION_PASSWORD,
  buildCredentialsWhatsAppHref,
  formatUserIdentifier,
  getDisplayContactEmail,
  getDisplayEmployeeId,
  isLegacyGoogleUser,
} from '../utils/employeeAuth';

import {
  BulkDealerImportResult,
  BulkDealerUploadView,
} from './BulkDealerUploadView';
import { BulkDealerPreparedPayload } from '../utils/bulkDealerUpload';

export type AdminTab =
  | 'home'
  | 'users'
  | 'roles'
  | 'assignments'
  | 'bulk-dealers'
  | 'products'
  | 'daily'
  | 'monthly'
  | 'orders'
  | 'locations'
  | 'data'
  | 'sheets'
  | 'audit'
  | 'settings';

interface AdminConsoleViewProps {
  currentUserId: string;
  currentUserProfile: UserProfile;
  primaryAdminUid: string;
  sessionIssuedPasswords?: Record<string, string>;
  todayIso: string;
  dailyVisitGoal: number;
  initialTab?: AdminTab;
  activeTab?: AdminTab;
  onTabChange?: (tab: AdminTab) => void;
  navKey?: number;
  users: UserProfile[];
  userInvites: UserInvite[];
  hqs: HQ[];
  routes: Route[];
  dealers: Dealer[];
  products: Product[];
  dealersByProductId: Map<string, Dealer[]>;
  visits: Visit[];
  followUps: FollowUp[];
  followUpCount: number;
  hasLegacySample: boolean;
  auditLogs: AdminAuditLog[];
  hasSheetsToken: boolean;
  getAccessToken: () => string | null;
  onAuthorizeSheets: () => Promise<string | null>;
  linkedSheet: SpreadsheetInfo | null;
  lastSyncedAt: string | null;
  onUpdateLinkedSheet: (info: SpreadsheetInfo | null, syncedAt?: string | null) => void;
  onCommitSheetImport: (preview: SheetImportPreview) => Promise<void>;
  eodSyncConfig: EodAutoSyncConfig;
  eodSyncRunning: boolean;
  eodNeedsSheetsAuth: boolean;
  onSaveEodSyncConfig: (next: {
    enabled: boolean;
    time: string;
    target: EodSyncTarget;
  }) => Promise<void>;
  onRunEodSyncNow: () => Promise<void>;
  monthlyArchiveConfig: MonthlyArchiveConfig;
  monthlyArchiving: boolean;
  onSaveMonthlyArchivePolicy: (enabled: boolean) => Promise<void>;
  onArchivePriorMonthsToSheets: (options: {
    includeExcelBackup: boolean;
  }) => Promise<void>;
  onDownloadExcelNow: () => void;
  onNotify: (message: string) => void;
  onUpdateDailyVisitGoal: (goal: number) => Promise<void>;
  onClearAllWorkspaceData: () => Promise<void>;
  onCreateHQ: (input: HQFormInput) => Promise<void>;
  onDeleteHQ: (hqId: string) => Promise<void>;
  onCreateRoute: (input: RouteFormInput) => Promise<void>;
  onToggleRouteStatus: (route: Route) => Promise<void>;
  onDeleteRoute: (routeId: string) => Promise<void>;
  onOpenRouteOnMap?: (routeId: string) => void;
  onOpenMemberOnMap?: (userId: string) => void;
  onOpenNewProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (product: Product) => Promise<void> | void;
  onMapProductDealers: (product: Product) => void;
  onAddUser: (input: UserCreateFormInput) => Promise<CreatedUserCredentials>;
  onActivateLegacyUser?: (
    user: UserProfile,
    input: { mobile: string; contactEmail: string; password: string }
  ) => Promise<CreatedUserCredentials>;
  onRegenerateUserPassword?: (
    user: UserProfile,
    input: { password: string; mobile?: string }
  ) => Promise<CreatedUserCredentials>;
  onBulkCredentials?: (options: {
    mode: BulkCredentialsMode;
    targetUsers: UserProfile[];
    strategy: BulkPasswordStrategy;
    sharedPassword: string;
    onProgress: (completed: number, total: number, currentName: string) => void;
  }) => Promise<BulkCredentialsResult>;
  onQuickSaveUserMobile?: (uid: string, mobile: string) => Promise<void>;
  onEditUser: (user: UserProfile, input: UserEditFormInput) => Promise<void>;
  onEditInvite: (invite: UserInvite, input: UserEditFormInput) => Promise<void>;
  onEditHQ: (hq: HQ, input: HQFormInput) => Promise<void>;
  onEditRoute: (route: Route, input: RouteFormInput) => Promise<void>;
  onUpdateUserRole: (user: UserProfile, role: UserRole) => Promise<void>;
  onUpdateUserHQ: (user: UserProfile, hqId: string) => Promise<void>;
  onUpdateUserManager: (user: UserProfile, managerId: string) => Promise<void>;
  onToggleUserBlock: (user: UserProfile) => Promise<void>;
  onDeleteUser: (user: UserProfile) => Promise<void>;
  onUpdateInviteRole: (invite: UserInvite, role: UserRole) => Promise<void>;
  onUpdateInviteHQ: (invite: UserInvite, hqId: string) => Promise<void>;
  onUpdateInviteManager: (invite: UserInvite, managerId: string) => Promise<void>;
  onToggleInviteBlock: (invite: UserInvite) => Promise<void>;
  onDeleteInvite: (invite: UserInvite) => Promise<void>;
  onReassignRoute: (route: Route, newUserId: string) => Promise<void>;
  onOpenNewDealer?: () => void;
  onBulkCreateDealers?: (params: {
    items: BulkDealerPreparedPayload[];
    filename: string;
    onProgress: (created: number, total: number) => void;
  }) => Promise<BulkDealerImportResult>;
  onEditDealer?: (dealer: Dealer) => void;
  onReassignDealerRoute: (dealer: Dealer, newRouteId: string) => Promise<void>;
  onDeleteDealer: (dealer: Dealer) => Promise<void>;
  onDeleteVisit: (visitId: string) => Promise<void>;
  onInspectUserWorkspace: (userId: string) => void;
  onSelectVisit: (visit: Visit) => void;
  onExportOrgCsv: (ownerFilter: string) => void;
}

const STATUS_TEXT: Record<Visit['status'], string> = {
  Scheduled: 'text-slate-600',
  'In Progress': 'text-amber-700',
  Completed: 'text-emerald-700',
  Cancelled: 'text-slate-400 line-through',
};

const AUDIT_ENTITY_LABELS: Record<AdminAuditLog['entityType'], string> = {
  user: 'Salesperson',
  invite: 'Invited User',
  hq: 'Headquarters',
  route: 'Route',
  dealer: 'Dealer',
  visit: 'Visit',
  product: 'Product',
  settings: 'Settings',
};

const AUDIT_ACTION_META: Record<
  AdminAuditLog['action'],
  { label: string; className: string }
> = {
  create: { label: 'Added', className: 'text-emerald-700' },
  update: { label: 'Edited', className: 'text-slate-900' },
  delete: { label: 'Removed', className: 'text-red-600' },
  block: { label: 'Blocked', className: 'text-red-600' },
  unblock: { label: 'Unblocked', className: 'text-emerald-700' },
};

export function AdminConsoleView({
  currentUserId,
  currentUserProfile,
  primaryAdminUid,
  sessionIssuedPasswords = {},
  todayIso,
  dailyVisitGoal,
  initialTab,
  activeTab: controlledActiveTab,
  onTabChange,
  navKey,
  users,
  userInvites,
  hqs,
  routes,
  dealers,
  products,
  dealersByProductId,
  visits,
  followUps,
  followUpCount,
  hasLegacySample,
  auditLogs,
  hasSheetsToken,
  getAccessToken,
  onAuthorizeSheets,
  linkedSheet,
  lastSyncedAt,
  onUpdateLinkedSheet,
  onCommitSheetImport,
  eodSyncConfig,
  eodSyncRunning,
  eodNeedsSheetsAuth,
  onSaveEodSyncConfig,
  onRunEodSyncNow,
  monthlyArchiveConfig,
  monthlyArchiving,
  onSaveMonthlyArchivePolicy,
  onArchivePriorMonthsToSheets,
  onDownloadExcelNow,
  onNotify,
  onUpdateDailyVisitGoal,
  onClearAllWorkspaceData,
  onCreateHQ,
  onDeleteHQ,
  onCreateRoute,
  onToggleRouteStatus,
  onDeleteRoute,
  onOpenRouteOnMap,
  onOpenMemberOnMap,
  onOpenNewProduct,
  onEditProduct,
  onDeleteProduct,
  onMapProductDealers,
  onAddUser,
  onActivateLegacyUser,
  onRegenerateUserPassword,
  onBulkCredentials,
  onQuickSaveUserMobile,
  onEditUser,
  onEditInvite,
  onEditHQ,
  onEditRoute,
  onUpdateUserRole,
  onUpdateUserHQ,
  onUpdateUserManager,
  onToggleUserBlock,
  onDeleteUser,
  onUpdateInviteRole,
  onUpdateInviteHQ,
  onUpdateInviteManager,
  onToggleInviteBlock,
  onDeleteInvite,
  onReassignRoute,
  onOpenNewDealer,
  onBulkCreateDealers,
  onEditDealer,
  onReassignDealerRoute,
  onDeleteDealer,
  onDeleteVisit,
  onInspectUserWorkspace,
  onSelectVisit,
  onExportOrgCsv,
}: AdminConsoleViewProps) {
  const [internalTab, setInternalTab] = useState<AdminTab>(
    controlledActiveTab ?? initialTab ?? 'home'
  );
  const activeTab = controlledActiveTab ?? internalTab;
  const setActiveTab = (next: AdminTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [adminProductFilters, setAdminProductFilters] = useState<ProductFilters>({
    search: '',
    category: 'All',
    status: 'All',
  });
  const [dataOwnerFilter, setDataOwnerFilter] = useState<string>('all');
  const [dataSearch, setDataSearch] = useState('');
  const [dataEntity, setDataEntity] = useState<'dealers' | 'visits'>('dealers');
  const [auditCategory, setAuditCategory] = useState<AuditCategoryFilter>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [editTarget, setEditTarget] = useState<AdminEditTarget | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [confirmDeleteInviteId, setConfirmDeleteInviteId] = useState<string | null>(null);
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);
  const [activatingLegacyUser, setActivatingLegacyUser] =
    useState<UserProfile | null>(null);
  const [regeneratingUser, setRegeneratingUser] =
    useState<UserProfile | null>(null);
  const [bulkCredentialsMode, setBulkCredentialsMode] =
    useState<BulkCredentialsMode | null>(null);
  const [bulkTargetSnapshot, setBulkTargetSnapshot] = useState<UserProfile[]>([]);
  const [addHqModalOpen, setAddHqModalOpen] = useState(false);
  const [addRouteModalOpen, setAddRouteModalOpen] = useState(false);
  const [hqForm, setHqForm] = useState<HQFormInput>({
    code: '',
    name: '',
    city: '',
    state: '',
    address: '',
  });
  const [hqErrors, setHqErrors] = useState<Record<string, string>>({});
  const [savingHq, setSavingHq] = useState(false);
  const [routeForm, setRouteForm] = useState<RouteFormInput>({
    code: '',
    name: '',
    hqId: '',
    visitDay: 'Monday',
    status: 'Active',
    assignedUserId: '',
  });
  const [routeErrors, setRouteErrors] = useState<Record<string, string>>({});
  const [savingRoute, setSavingRoute] = useState(false);
  const [goalInput, setGoalInput] = useState(String(dailyVisitGoal));
  const [goalError, setGoalError] = useState<string | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  useEffect(() => {
    if (initialTab && controlledActiveTab === undefined) {
      setInternalTab(initialTab);
    }
  }, [initialTab, navKey, controlledActiveTab]);

  const assignableSalespeople = useMemo(
    () => filterAssignableSalespeople(users),
    [users]
  );

  const locatedSalespeopleCount = useMemo(
    () =>
      users.filter(
        (u) => isSalesperson(u) && hasValidGpsCoords(u.lastKnownLat, u.lastKnownLng)
      ).length,
    [users]
  );

  const totalSalespeopleCount = useMemo(
    () => users.filter((u) => isSalesperson(u)).length,
    [users]
  );

  const openNewHQModal = () => {
    setHqForm({
      code: generateNextHQCode(hqs),
      name: '',
      city: '',
      state: '',
      address: '',
    });
    setHqErrors({});
    setAddHqModalOpen(true);
  };

  const openNewRouteModal = () => {
    setRouteForm({
      code: generateNextRouteCode(routes),
      name: '',
      hqId: hqs[0]?.id ?? '',
      visitDay: 'Monday',
      status: 'Active',
      assignedUserId: assignableSalespeople[0]?.uid ?? '',
    });
    setRouteErrors({});
    setAddRouteModalOpen(true);
  };

  const handleCreateHQSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (savingHq) return;
    const errs = validateHQInput(hqForm);
    if (Object.keys(errs).length > 0) {
      setHqErrors(errs);
      return;
    }
    setSavingHq(true);
    try {
      await onCreateHQ(hqForm);
      setAddHqModalOpen(false);
    } finally {
      setSavingHq(false);
    }
  };

  const handleCreateRouteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (savingRoute) return;
    const errs = validateRouteInput(routeForm, assignableSalespeople);
    if (Object.keys(errs).length > 0) {
      setRouteErrors(errs);
      return;
    }
    setSavingRoute(true);
    try {
      await onCreateRoute(routeForm);
      setAddRouteModalOpen(false);
    } finally {
      setSavingRoute(false);
    }
  };

  const totalWorkspaceRecords =
    hqs.length + routes.length + dealers.length + visits.length + followUpCount;

  const handleConfirmClearAll = async () => {
    setClearingAll(true);
    try {
      await onClearAllWorkspaceData();
      setConfirmClearAll(false);
    } finally {
      setClearingAll(false);
    }
  };

  useEffect(() => {
    setGoalInput(String(dailyVisitGoal));
    setGoalError(null);
  }, [dailyVisitGoal]);

  const parsedGoalDraft = Number(goalInput.trim());
  const isGoalChanged =
    goalInput.trim() !== '' && parsedGoalDraft !== dailyVisitGoal;

  const handleGoalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateDailyVisitGoal(goalInput);
    if (validationError) {
      setGoalError(validationError);
      return;
    }
    setGoalError(null);
    setSavingGoal(true);
    try {
      await onUpdateDailyVisitGoal(Number(goalInput.trim()));
    } finally {
      setSavingGoal(false);
    }
  };

  const userSummaries = useMemo(
    () => computeUserActivitySummaries(users, routes, dealers, visits),
    [users, routes, dealers, visits]
  );

  const monthlyArchiveAnalysis = useMemo(
    () =>
      analyzeMonthlyArchiveCandidates({
        visits,
        followUps,
        activeDateIso: todayIso,
      }),
    [visits, followUps, todayIso]
  );

  const pendingInvites = useMemo(
    () => filterPendingInvites(userInvites, users),
    [userInvites, users]
  );

  const blockedCount = useMemo(
    () =>
      users.filter((u) => isUserBlocked(u)).length +
      pendingInvites.filter((inv) => isUserBlocked(inv)).length,
    [users, pendingInvites]
  );

  const usersById = useMemo(
    () => new Map(users.map((u) => [u.uid, u])),
    [users]
  );

  const dealersById = useMemo(
    () => new Map(dealers.map((d) => [d.id, d])),
    [dealers]
  );

  const orgTotalOrderValue = useMemo(
    () =>
      visits
        .filter((v) => v.status === 'Completed')
        .reduce((sum, v) => sum + (v.orderValue || 0), 0),
    [visits]
  );

  const orgCompletedVisits = useMemo(
    () => visits.filter((v) => v.status === 'Completed').length,
    [visits]
  );

  const scopedDealers = useMemo(() => {
    const byOwner = filterRecordsByOwner(dealers, dataOwnerFilter);
    const q = dataSearch.trim().toLowerCase();
    if (!q) return byOwner;
    return byOwner.filter((d) =>
      [d.name, d.code, d.city, d.routeName, d.hqName, d.contactName]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [dealers, dataOwnerFilter, dataSearch]);

  const scopedVisits = useMemo(() => {
    const byOwner = filterRecordsByOwner(visits, dataOwnerFilter);
    const q = dataSearch.trim().toLowerCase();
    const list = q
      ? byOwner.filter((v) => {
          const d = dealersById.get(v.dealerId);
          return [d?.name ?? '', d?.code ?? '', d?.routeName ?? '', v.purpose, v.notes]
            .join(' ')
            .toLowerCase()
            .includes(q);
        })
      : byOwner;
    return [...list].sort((a, b) =>
      a.date !== b.date
        ? b.date.localeCompare(a.date)
        : b.scheduledTime.localeCompare(a.scheduledTime)
    );
  }, [visits, dataOwnerFilter, dataSearch, dealersById]);

  const filteredAuditLogs = useMemo(
    () => filterAuditLogs(auditLogs, auditCategory, auditSearch),
    [auditLogs, auditCategory, auditSearch]
  );

  const filteredAdminProducts = useMemo(
    () => filterProducts(products, adminProductFilters),
    [products, adminProductFilters]
  );

  const activeAdminProductCount = useMemo(
    () => products.filter((p) => p.status === 'Active').length,
    [products]
  );

  const totalOrderLinesCount = useMemo(
    () => extractAdminOrderLines(visits, dealers, users, products).length,
    [visits, dealers, users, products]
  );

  const legacyUsers = useMemo(
    () => users.filter((u) => isLegacyGoogleUser(u) && isFieldRole(u)),
    [users]
  );

  const regeneratableUsers = useMemo(
    () =>
      users.filter(
        (u) =>
          !isLegacyGoogleUser(u) &&
          isFieldRole(u) &&
          u.uid !== currentUserId &&
          (!primaryAdminUid || u.uid !== primaryAdminUid)
      ),
    [users, currentUserId, primaryAdminUid]
  );

  const openBulkCredentialsModal = (mode: BulkCredentialsMode) => {
    const targets = mode === 'activate' ? legacyUsers : regeneratableUsers;
    if (targets.length === 0) return;
    setBulkTargetSnapshot(targets);
    setBulkCredentialsMode(mode);
  };

  const totalUsersAndInvites = users.length + pendingInvites.length;

  const adminNavGroups: Array<{
    groupLabel: string;
    items: Array<{
      id: AdminTab;
      label: string;
      description: string;
      count?: string;
      alertNote?: string;
      icon: typeof LayoutGrid;
    }>;
  }> = [
    {
      groupLabel: 'Overview',
      items: [
        {
          id: 'home',
          label: 'All Options',
          description: 'Organization snapshot, quick actions, and full admin directory.',
          icon: LayoutGrid,
        },
      ],
    },
    {
      groupLabel: 'Team & Territory',
      items: [
        {
          id: 'roles',
          label: 'Role Management',
          description: 'Manage MR, ASM, ZSM, and ADMIN roles, reporting managers, and team hierarchy.',
          count: '4',
          icon: ShieldCheck,
        },
        {
          id: 'users',
          label: 'Users & Access',
          description: 'Add colleagues, activate logins, regenerate passwords, and share credentials on WhatsApp.',
          count: String(totalUsersAndInvites),
          alertNote:
            legacyUsers.length > 0
              ? `${legacyUsers.length} pending login activation`
              : undefined,
          icon: Users,
        },
        {
          id: 'assignments',
          label: 'HQs & Routes',
          description: 'Create headquarters, manage beats, and reassign salesperson routes.',
          count: `${hqs.length}/${routes.length}`,
          icon: RouteIcon,
        },
        {
          id: 'bulk-dealers',
          label: 'Bulk Upload Dealers',
          description:
            'Download Excel or CSV template and upload multiple dealers at once with validation.',
          count: String(dealers.length),
          icon: Upload,
        },
        {
          id: 'locations',
          label: 'Live Locations',
          description: 'Inspect each salesperson’s last known GPS check-in and freshness.',
          count: `${locatedSalespeopleCount}/${totalSalespeopleCount}`,
          icon: LocateFixed,
        },
      ],
    },
    {
      groupLabel: 'Catalog',
      items: [
        {
          id: 'products',
          label: 'Products',
          description: 'Add medicines, update prices, and map products to dealers.',
          count: String(products.length),
          icon: Package,
        },
      ],
    },
    {
      groupLabel: 'Reports',
      items: [
        {
          id: 'daily',
          label: 'Daily Report',
          description: 'Daily visits, orders, revenue, and check-in log with CSV or PDF export.',
          count: String(
            visits.filter((v) => v.date === todayIso && v.status !== 'Cancelled').length
          ),
          icon: CalendarDays,
        },
        {
          id: 'monthly',
          label: 'Monthly Report',
          description: 'Comprehensive monthly visits, dealer coverage, orders, and revenue (CSV / PDF).',
          icon: FileBarChart2,
        },
        {
          id: 'orders',
          label: 'Item & Party Orders',
          description: 'Review party-wise and item-wise orders by salesperson and date range.',
          count: String(totalOrderLinesCount),
          icon: ClipboardList,
        },
      ],
    },
    {
      groupLabel: 'Data & Settings',
      items: [
        {
          id: 'data',
          label: 'Data Explorer',
          description: 'Search organization-wide dealers and visits or reassign routes.',
          count: String(dealers.length + visits.length),
          icon: Database,
        },
        {
          id: 'sheets',
          label: 'Excel & Sheets',
          description:
            'Free-tier month-end archive to Google Sheets, daily Excel (.xlsx) auto-sync, and 2-way sync.',
          count: eodSyncConfig.enabled ? formatTime12h(eodSyncConfig.time) : undefined,
          alertNote: eodNeedsSheetsAuth
            ? 'Sheets auth needed'
            : monthlyArchiveConfig.enabled &&
                monthlyArchiveAnalysis.totalArchivableDocs > 0
              ? 'Month-end archive due'
              : undefined,
          icon: FileSpreadsheet,
        },
        {
          id: 'audit',
          label: 'Edit Log',
          description: 'Audit trail of admin updates to users, HQs, routes, and products.',
          count: String(auditLogs.length),
          icon: History,
        },
        {
          id: 'settings',
          label: 'Settings & Reset',
          description: 'Company profile, daily visit goal, Indian units, and data reset.',
          alertNote: hasLegacySample ? 'Sample data detected' : undefined,
          icon: SlidersHorizontal,
        },
      ],
    },
  ];

  const allAdminItems = adminNavGroups.flatMap((g) => g.items);
  const activeTabMeta =
    allAdminItems.find((item) => item.id === activeTab) ?? allAdminItems[0];
  const monthlyArchiveDue =
    monthlyArchiveConfig.enabled &&
    monthlyArchiveAnalysis.totalArchivableDocs > 0;

  return (
    <div className="space-y-6">
      {/* Compact Contextual Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="min-w-0">
          {activeTab !== 'home' && (
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Admin Console</span>
            </button>
          )}
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {activeTab === 'home' ? 'Admin Console' : activeTabMeta.label}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {activeTab === 'home'
              ? 'Organized access to team management, products, party orders, locations, and workspace settings.'
              : activeTabMeta.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          {activeTab !== 'products' && (
            <button
              type="button"
              onClick={onOpenNewProduct}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Product</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onExportOrgCsv(dataOwnerFilter)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Visits CSV</span>
          </button>
        </div>
      </div>

      {monthlyArchiveDue && activeTab !== 'sheets' && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-amber-950">
              Month-End Free-Tier Archive Due · {monthlyArchiveAnalysis.totalArchivableDocs}{' '}
              prior-month record
              {monthlyArchiveAnalysis.totalArchivableDocs === 1 ? '' : 's'} ready for Google Sheets
            </p>
            <p className="mt-0.5 text-xs text-amber-800">
              Export {monthlyArchiveAnalysis.archivableVisits.length} visit
              {monthlyArchiveAnalysis.archivableVisits.length === 1 ? '' : 's'} and{' '}
              {monthlyArchiveAnalysis.archivableFollowUps.length} completed follow-up
              {monthlyArchiveAnalysis.archivableFollowUps.length === 1 ? '' : 's'} to your
              linked Google Sheet to keep Firestore strictly on{' '}
              {monthlyArchiveAnalysis.activeMonthLabel}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('sheets')}
            className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Review &amp; Archive
          </button>
        </div>
      )}

      {/* Compact Option Switcher for Mobile & Smaller Laptops (< xl) */}
      <div className="xl:hidden flex flex-wrap items-center gap-2.5 pb-4 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
            activeTab === 'home'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:text-slate-900'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
          <span>All Options</span>
        </button>

        <div className="flex-1 min-w-[200px]">
          <label htmlFor="admin-section-select" className="sr-only">
            Jump to Admin Console option
          </label>
          <select
            id="admin-section-select"
            value={activeTab}
            onChange={(e) => setActiveTab(e.target.value as AdminTab)}
            className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
          >
            {adminNavGroups.map((group) => (
              <optgroup key={group.groupLabel} label={group.groupLabel}>
                {group.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                    {item.count ? ` (${item.count})` : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      </div>

      {/* Desktop Two-Pane Admin Layout */}
      <div className="xl:grid xl:grid-cols-[224px_minmax(0,1fr)] xl:gap-8 xl:items-start">
        {/* Left Grouped Admin Navigation Rail */}
        <aside
          aria-label="Admin Console navigation"
          className="hidden xl:block sticky top-24 space-y-5 pr-4 border-r border-slate-200"
        >
          {adminNavGroups.map((group) => (
            <div key={group.groupLabel} className="space-y-1">
              <p className="px-2.5 pb-1 text-xs font-medium text-slate-400">
                {group.groupLabel}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active ? 'text-white' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.count !== undefined && (
                        <span
                          className={`font-mono text-[11px] tabular-nums shrink-0 ${
                            active ? 'text-slate-300' : 'text-slate-400'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        {/* Active Admin Workspace Column */}
        <div className="min-w-0 space-y-6">
          {/* Tab: Admin Home Hub */}
          {activeTab === 'home' && (
            <div className="space-y-8">
              {/* Clickable Organization Summary Metrics */}
              <section
                aria-label="Organization metrics"
                className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('users')}
                  className="text-left py-4 pr-5 border-b lg:border-b-0 border-r border-slate-200 hover:bg-slate-50/70 transition-colors"
                >
                  <p className="text-xs font-medium text-slate-500">Team Users</p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {totalUsersAndInvites}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {users.filter((u) => normalizeUserRole(u.role) === 'ADMIN').length} ADMIN ·{' '}
                    {users.filter((u) => normalizeUserRole(u.role) === 'ZSM').length} ZSM ·{' '}
                    {users.filter((u) => normalizeUserRole(u.role) === 'ASM').length} ASM ·{' '}
                    {users.filter((u) => normalizeUserRole(u.role) === 'MR').length} MR
                    {pendingInvites.length > 0 ? ` · ${pendingInvites.length} invited` : ''}
                    {blockedCount > 0 ? ` · ${blockedCount} blocked` : ''}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('assignments')}
                  className="text-left py-4 pl-5 lg:px-5 border-b lg:border-b-0 lg:border-r border-slate-200 hover:bg-slate-50/70 transition-colors"
                >
                  <p className="text-xs font-medium text-slate-500">HQs &amp; Routes</p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {hqs.length} / {routes.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {routes.filter((r) => r.status === 'Active').length} active routes
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('data')}
                  className="text-left py-4 pr-5 lg:px-5 border-r border-slate-200 hover:bg-slate-50/70 transition-colors"
                >
                  <p className="text-xs font-medium text-slate-500">Organization Visits</p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {visits.length}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {orgCompletedVisits} completed · {dealers.length} dealers
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="text-left py-4 pl-5 hover:bg-slate-50/70 transition-colors"
                >
                  <p className="text-xs font-medium text-slate-500">Total Order Value</p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(orgTotalOrderValue)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {totalOrderLinesCount} itemized order line{totalOrderLinesCount === 1 ? '' : 's'}
                  </p>
                </button>
              </section>

              {/* 1-Click Quick Actions Bar */}
              <section aria-label="Quick admin actions" className="space-y-2.5">
                <h2 className="text-xs font-medium text-slate-500">Quick Actions</h2>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('roles')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Role Management</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAddUserModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Add User</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenNewProduct}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <Package className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Add Product</span>
                  </button>

                  <button
                    type="button"
                    data-testid="admin-quick-bulk-dealers-btn"
                    onClick={() => setActiveTab('bulk-dealers')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Bulk Upload Dealers</span>
                  </button>

                  <button
                    type="button"
                    onClick={openNewHQModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <Building2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Add HQ</span>
                  </button>

                  <button
                    type="button"
                    disabled={hqs.length === 0 || assignableSalespeople.length === 0}
                    title={
                      hqs.length === 0
                        ? 'Add an HQ first'
                        : assignableSalespeople.length === 0
                          ? 'Add a salesperson first'
                          : 'Create and assign a new route'
                    }
                    onClick={openNewRouteModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    <RouteIcon className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Add Route</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('daily')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <CalendarDays className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Daily Report</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('monthly')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <FileBarChart2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>Monthly Report</span>
                  </button>
                </div>
              </section>

              {/* Categorized Directory of Every Admin Option */}
              <div className="space-y-6">
                {adminNavGroups
                  .filter((group) => group.groupLabel !== 'Overview')
                  .map((group) => (
                    <section key={group.groupLabel} className="space-y-3">
                      <h2 className="text-xs font-medium text-slate-500">
                        {group.groupLabel}
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setActiveTab(item.id)}
                              className="group text-left p-4 bg-white border border-slate-200 rounded-xl hover:border-slate-400 hover:bg-slate-50/50 transition-colors flex flex-col justify-between gap-3"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="p-2 rounded-lg bg-slate-100 text-slate-700 group-hover:bg-slate-900 group-hover:text-white transition-colors">
                                  <Icon className="w-4 h-4" aria-hidden="true" />
                                </div>
                                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                                  {item.count !== undefined && (
                                    <span className="font-mono tabular-nums text-slate-600 font-medium">
                                      {item.count}
                                    </span>
                                  )}
                                  <ChevronRight
                                    className="w-4 h-4 text-slate-300 group-hover:text-slate-700 transition-colors"
                                    aria-hidden="true"
                                  />
                                </div>
                              </div>

                              <div>
                                <p className="text-sm font-semibold text-slate-900">
                                  {item.label}
                                </p>
                                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                                  {item.description}
                                </p>
                                {item.alertNote && (
                                  <p className="mt-1.5 text-xs font-medium text-amber-700">
                                    {item.alertNote}
                                  </p>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
              </div>
            </div>
          )}

      {/* Tab: Role Management (MR, ASM, ZSM, ADMIN + Reporting Hierarchy) */}
      {activeTab === 'roles' && (
        <AdminRoleManagementView
          currentUserId={currentUserId}
          primaryAdminUid={primaryAdminUid}
          users={users}
          pendingInvites={pendingInvites}
          onUpdateUserRole={onUpdateUserRole}
          onUpdateUserManager={onUpdateUserManager}
          onUpdateInviteRole={onUpdateInviteRole}
          onUpdateInviteManager={onUpdateInviteManager}
          onOpenAddUser={() => setAddUserModalOpen(true)}
        />
      )}

      {/* Tab 1: Users & Access */}
      {activeTab === 'users' && (
        <section aria-label="Users and access management" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Create authorized accounts with Admin-generated Employee IDs &amp; passwords, regenerate passwords, and send credentials on WhatsApp.
            </p>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
              {onBulkCredentials && regeneratableUsers.length > 0 && (
                <button
                  type="button"
                  onClick={() => openBulkCredentialsModal('regenerate')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Regenerate All Passwords</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('roles')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hierarchy Tree</span>
              </button>
              <button
                type="button"
                onClick={() => setAddUserModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add User</span>
              </button>
            </div>
          </div>

          {legacyUsers.length > 0 && onBulkCredentials && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-amber-950">
                  {legacyUsers.length} current user{legacyUsers.length === 1 ? '' : 's'} need Employee ID activation
                </p>
                <p className="mt-0.5 text-xs text-amber-800">
                  Activate everyone in one click with the default password (
                  <span className="font-mono font-semibold">{DEFAULT_ACTIVATION_PASSWORD}</span>
                  ) or unique passwords, then send each user their credentials on WhatsApp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openBulkCredentialsModal('activate')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Activate All Current Users ({legacyUsers.length})</span>
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" data-testid="admin-users-table">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 pr-4 font-medium">User</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-3 font-medium">Role</th>
                  <th className="py-3 px-3 font-medium">Reports To</th>
                  <th className="py-3 px-3 font-medium">Assigned HQ</th>
                  <th className="py-3 px-3 font-medium text-right">Routes / Dealers</th>
                  <th className="py-3 px-3 font-medium text-right">Visits / Revenue</th>
                  <th className="py-3 pl-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {userSummaries.map(
                  ({ user, routeCount, dealerCount, visitCount, totalOrderValue }) => {
                    const isPrimaryOwner = Boolean(
                      primaryAdminUid && user.uid === primaryAdminUid
                    );
                    const isSelf = user.uid === currentUserId;
                    const lockRole = isPrimaryOwner || isSelf;
                    const blocked = !isPrimaryOwner && isUserBlocked(user);
                    const canonicalRole = normalizeUserRole(user.role);
                    const isExistingAdmin = canonicalRole === 'ADMIN';
                    const lockRoleSelect = lockRole || isExistingAdmin;
                    const roleOptions = isExistingAdmin
                      ? (['ADMIN'] as const)
                      : ASSIGNABLE_FIELD_ROLES;
                    const eligibleManagers = getEligibleManagers(
                      users,
                      canonicalRole,
                      user.uid
                    );
                    const empId = getDisplayEmployeeId(user);
                    const contactEmail = getDisplayContactEmail(user);
                    const isLegacy = isLegacyGoogleUser(user) && isFieldRole(user);
                    const sessionPassword = sessionIssuedPasswords[user.uid];
                    const whatsAppHref =
                      user.mobile && empId && !isLegacy
                        ? buildCredentialsWhatsAppHref({
                            displayName: user.displayName,
                            employeeId: empId,
                            password: sessionPassword,
                            mobile: user.mobile,
                            role: canonicalRole,
                            appUrl:
                              typeof window !== 'undefined'
                                ? window.location.origin
                                : undefined,
                          })
                        : null;
                    return (
                      <tr
                        key={user.uid}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          blocked ? 'bg-red-50/30' : ''
                        }`}
                      >
                        <td className="py-3.5 pr-4 align-middle">
                          <div className="font-medium text-slate-900">
                            {user.displayName}
                            {isSelf && (
                              <span className="ml-2 text-xs font-normal text-slate-400">
                                · You
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 font-mono">
                            {formatUserIdentifier(user)}
                          </div>
                          {contactEmail && (
                            <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[240px]">
                              {contactEmail}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              blocked ? 'text-red-600' : 'text-emerald-700'
                            }`}
                          >
                            {blocked ? 'Blocked' : 'Active'}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 align-middle">
                          <select
                            aria-label={`Role for ${user.displayName}`}
                            value={canonicalRole}
                            disabled={lockRoleSelect}
                            onChange={(e) =>
                              void onUpdateUserRole(user, e.target.value as UserRole)
                            }
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                          >
                            {roleOptions.map((r) => (
                              <option key={r} value={r}>
                                {r} — {ROLE_META[r].title}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3.5 px-3 align-middle">
                          {isFieldRole(user) ? (
                            <select
                              aria-label={`Reporting manager for ${user.displayName}`}
                              value={user.managerId || ''}
                              onChange={(e) =>
                                void onUpdateUserManager(user, e.target.value)
                              }
                              className="max-w-[180px] px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                            >
                              <option value="">Unassigned</option>
                              {eligibleManagers.map((mgr) => (
                                <option key={mgr.uid} value={mgr.uid}>
                                  [{formatRoleBadge(mgr.role)}] {mgr.displayName}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-slate-400">Top-level</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 align-middle">
                          {isSalesperson(user) ? (
                            <select
                              aria-label={`Primary HQ for ${user.displayName}`}
                              value={user.hqId}
                              onChange={(e) => void onUpdateUserHQ(user, e.target.value)}
                              className="max-w-[180px] px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                            >
                              <option value="">
                                {hqs.length === 0 ? 'No HQ available' : 'Unassigned'}
                              </option>
                              {hqs.map((hq) => (
                                <option key={hq.id} value={hq.id}>
                                  {hq.code} — {hq.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Org-wide
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 align-middle whitespace-nowrap">
                          {routeCount} rt · {dealerCount} dlr
                        </td>

                        <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums align-middle whitespace-nowrap">
                          <span className="text-slate-900 font-medium">
                            {formatCurrency(totalOrderValue)}
                          </span>
                          <span className="text-slate-400 ml-1.5">({visitCount})</span>
                        </td>

                        <td className="py-3.5 pl-4 text-right align-middle whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {isLegacy && onActivateLegacyUser && (
                              <button
                                type="button"
                                onClick={() => setActivatingLegacyUser(user)}
                                aria-label={`Activate Employee ID login for ${user.displayName}`}
                                title="Set Employee ID password & send on WhatsApp"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-800 border border-amber-300 bg-amber-50/70 rounded-md hover:border-amber-500 hover:bg-amber-50 transition-colors"
                              >
                                <KeyRound className="w-3 h-3" aria-hidden="true" />
                                <span>Activate Login</span>
                              </button>
                            )}
                            {!isLegacy && !lockRoleSelect && isFieldRole(user) && onRegenerateUserPassword && (
                              <button
                                type="button"
                                onClick={() => setRegeneratingUser(user)}
                                aria-label={`Regenerate password for ${user.displayName}`}
                                title="Regenerate Employee ID password & send on WhatsApp"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                              >
                                <KeyRound className="w-3 h-3" aria-hidden="true" />
                                <span>Reset Pass</span>
                              </button>
                            )}
                            {whatsAppHref && (
                              <a
                                href={whatsAppHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Send login details on WhatsApp to ${user.displayName}`}
                                title={
                                  sessionPassword
                                    ? 'Send Employee ID & password on WhatsApp'
                                    : 'Send Employee ID & login link on WhatsApp'
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 bg-emerald-50/40 rounded-md hover:border-emerald-400 hover:bg-emerald-50 transition-colors"
                              >
                                <MessageCircle className="w-3 h-3" aria-hidden="true" />
                                <span>WhatsApp</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setEditTarget({
                                  type: 'user',
                                  user,
                                  lockAccess: lockRole,
                                })
                              }
                              aria-label={`Edit ${user.displayName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                              <span>Edit</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onInspectUserWorkspace(user.uid)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                            >
                              Filter View
                            </button>

                            {!lockRole && (
                              <button
                                type="button"
                                onClick={() => void onToggleUserBlock(user)}
                                aria-label={
                                  blocked
                                    ? `Unblock ${user.displayName}`
                                    : `Block ${user.displayName}`
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border rounded-md transition-colors ${
                                  blocked
                                    ? 'text-emerald-700 border-emerald-200 bg-white hover:border-emerald-400'
                                    : 'text-red-700 border-red-200 bg-white hover:border-red-400'
                                }`}
                              >
                                {blocked ? (
                                  <>
                                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                    <span>Unblock</span>
                                  </>
                                ) : (
                                  <>
                                    <Ban className="w-3 h-3" aria-hidden="true" />
                                    <span>Block</span>
                                  </>
                                )}
                              </button>
                            )}

                            {!lockRole &&
                              (confirmDeleteUserId === user.uid ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteUserId(null);
                                    void onDeleteUser(user);
                                  }}
                                  className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(user.uid)}
                                  aria-label={`Remove user ${user.displayName}`}
                                  title="Remove user profile from workspace"
                                  className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  }
                )}

                {pendingInvites.map((invite) => {
                  const blocked = isUserBlocked(invite);
                  const canonicalRole = normalizeUserRole(invite.role);
                  const isExistingAdmin = canonicalRole === 'ADMIN';
                  const inviteRoleOptions = isExistingAdmin
                    ? (['ADMIN'] as const)
                    : ASSIGNABLE_FIELD_ROLES;
                  const eligibleManagers = getEligibleManagers(users, canonicalRole);
                  return (
                    <tr
                      key={invite.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        blocked ? 'bg-red-50/30' : 'bg-slate-50/40'
                      }`}
                    >
                      <td className="py-3.5 pr-4 align-middle">
                        <div className="font-medium text-slate-900">
                          {invite.displayName}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">{invite.email}</div>
                      </td>

                      <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            blocked ? 'text-red-600' : 'text-amber-700'
                          }`}
                        >
                          {blocked ? 'Invited · Blocked' : 'Invited'}
                        </span>
                      </td>

                      <td className="py-3.5 px-3 align-middle">
                        <select
                          aria-label={`Role for invited user ${invite.displayName}`}
                          value={canonicalRole}
                          disabled={isExistingAdmin}
                          onChange={(e) =>
                            void onUpdateInviteRole(invite, e.target.value as UserRole)
                          }
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                        >
                          {inviteRoleOptions.map((r) => (
                            <option key={r} value={r}>
                              {r} — {ROLE_META[r].title}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3.5 px-3 align-middle">
                        {isFieldRole(invite) ? (
                          <select
                            aria-label={`Reporting manager for invited user ${invite.displayName}`}
                            value={invite.managerId || ''}
                            onChange={(e) =>
                              void onUpdateInviteManager(invite, e.target.value)
                            }
                            className="max-w-[180px] px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                          >
                            <option value="">Unassigned</option>
                            {eligibleManagers.map((mgr) => (
                              <option key={mgr.uid} value={mgr.uid}>
                                [{formatRoleBadge(mgr.role)}] {mgr.displayName}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs text-slate-400">Top-level</span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 align-middle">
                        {isSalesperson(invite) ? (
                          <select
                            aria-label={`Primary HQ for invited user ${invite.displayName}`}
                            value={invite.hqId}
                            onChange={(e) => void onUpdateInviteHQ(invite, e.target.value)}
                            className="max-w-[180px] px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                          >
                            <option value="">Unassigned</option>
                            {hqs.map((hq) => (
                              <option key={hq.id} value={hq.id}>
                                {hq.code} — {hq.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Org-wide
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right text-xs text-slate-400 align-middle whitespace-nowrap">
                        Awaiting sign-in
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-400 align-middle whitespace-nowrap">
                        —
                      </td>

                      <td className="py-3.5 pl-4 text-right align-middle whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditTarget({ type: 'invite', invite })}
                            aria-label={`Edit invited user ${invite.displayName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void onToggleInviteBlock(invite)}
                            aria-label={
                              blocked
                                ? `Unblock ${invite.displayName}`
                                : `Block ${invite.displayName}`
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border rounded-md transition-colors ${
                              blocked
                                ? 'text-emerald-700 border-emerald-200 bg-white hover:border-emerald-400'
                                : 'text-red-700 border-red-200 bg-white hover:border-red-400'
                            }`}
                          >
                            {blocked ? (
                              <>
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                <span>Unblock</span>
                              </>
                            ) : (
                              <>
                                <Ban className="w-3 h-3" aria-hidden="true" />
                                <span>Block</span>
                              </>
                            )}
                          </button>

                          {confirmDeleteInviteId === invite.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteInviteId(null);
                                void onDeleteInvite(invite);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteInviteId(invite.id)}
                              aria-label={`Remove invite for ${invite.displayName}`}
                              title="Remove pre-registered user"
                              className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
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
        </section>
      )}

      {/* Tab 2: HQs & Routes */}
      {activeTab === 'assignments' && (
        <section aria-label="HQ and Route management" className="space-y-10">
          {/* Headquarters Table */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Headquarters ({hqs.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Admin-only registry of Headquarters offices. Assign HQs to salespeople in Users &amp; Roles; name edits sync across mapped routes and dealers.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewHQModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add HQ</span>
              </button>
            </div>

            {hqs.length === 0 ? (
              <div className="py-10 text-center border-b border-slate-200">
                <p className="text-sm font-medium text-slate-900">No headquarters added yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Click Add HQ above to register your first Sangam Pharmaceuticals headquarters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse" data-testid="admin-hqs-table">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-3 pr-4 font-medium">Headquarters</th>
                      <th className="py-3 px-4 font-medium">City / State</th>
                      <th className="py-3 px-4 font-medium">Address</th>
                      <th className="py-3 px-4 font-medium text-right">Routes</th>
                      <th className="py-3 pl-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {hqs.map((hq) => {
                      const routeCount = routes.filter((r) => r.hqId === hq.id).length;
                      return (
                        <tr key={hq.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 pr-4 align-middle">
                            <div className="font-medium text-slate-900">{hq.name}</div>
                            <div className="font-mono text-xs text-slate-500 mt-0.5">
                              {hq.code}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-700 align-middle whitespace-nowrap">
                            {hq.city}
                            {hq.state ? `, ${hq.state}` : ''}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 align-middle max-w-[260px] truncate">
                            {hq.address || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900 align-middle">
                            {routeCount}
                          </td>
                          <td className="py-3.5 pl-4 text-right align-middle whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setEditTarget({ type: 'hq', hq })}
                                aria-label={`Edit HQ ${hq.name}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={routeCount > 0}
                                title={
                                  routeCount > 0
                                    ? 'Remove or move linked routes before deleting HQ'
                                    : 'Delete HQ'
                                }
                                aria-label={`Delete HQ ${hq.name}`}
                                onClick={() => void onDeleteHQ(hq.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 disabled:hover:text-slate-400 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Routes Table */}
          <div className="space-y-4 pt-2 border-t border-slate-200">
            <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Routes ({routes.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Admin-only field routes. Every route is linked to an HQ and assigned strictly to a Salesperson.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewRouteModal}
                disabled={hqs.length === 0 || assignableSalespeople.length === 0}
                title={
                  hqs.length === 0
                    ? 'Add an HQ first'
                    : assignableSalespeople.length === 0
                      ? 'Add at least one Salesperson in Users & Roles first'
                      : 'Add Route'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Route</span>
              </button>
            </div>

            {assignableSalespeople.length === 0 && (
              <p className="text-xs text-amber-800 bg-amber-50/70 border border-amber-200 rounded-lg px-3.5 py-2.5">
                No registered Salesperson accounts found yet. Add a Salesperson under Users &amp; Roles (and have them sign in) before creating or assigning routes.
              </p>
            )}

            {routes.length === 0 ? (
              <div className="py-10 text-center border-b border-slate-200">
                <p className="text-sm font-medium text-slate-900">No routes added yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  {hqs.length === 0
                    ? 'Create a Headquarters first, then add Routes assigned to your Salespeople.'
                    : assignableSalespeople.length === 0
                      ? 'Once a Salesperson is registered, click Add Route to assign their field beat.'
                      : 'Click Add Route above to create a field route and assign it to a Salesperson.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table
                  className="w-full text-left border-collapse"
                  data-testid="admin-routes-table"
                >
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-3 pr-4 font-medium">Route</th>
                      <th className="py-3 px-4 font-medium">HQ</th>
                      <th className="py-3 px-4 font-medium">Visit Day</th>
                      <th className="py-3 px-4 font-medium text-right">Dealers</th>
                      <th className="py-3 px-4 font-medium">Assigned Salesperson</th>
                      <th className="py-3 pl-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {routes.map((route) => {
                      const count = dealers.filter((d) => d.routeId === route.id).length;
                      const assignedIsSalesperson = assignableSalespeople.some(
                        (u) => u.uid === route.assignedUserId
                      );
                      return (
                        <tr key={route.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 pr-4 align-middle">
                            <div className="font-medium text-slate-900">{route.name}</div>
                            <div className="font-mono text-xs text-slate-500 mt-0.5">
                              {route.code} ·{' '}
                              <span
                                className={
                                  route.status === 'Active'
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }
                              >
                                {route.status}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-700 align-middle">
                            {route.hqName}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 align-middle whitespace-nowrap">
                            {route.visitDay}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900 align-middle">
                            {count}
                          </td>
                          <td className="py-3.5 px-4 align-middle">
                            <select
                              aria-label={`Assign salesperson for ${route.name}`}
                              value={assignedIsSalesperson ? route.assignedUserId : ''}
                              disabled={assignableSalespeople.length === 0}
                              onChange={(e) => {
                                if (e.target.value) {
                                  void onReassignRoute(route, e.target.value);
                                }
                              }}
                              className="w-full max-w-[220px] px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                            >
                              {!assignedIsSalesperson && (
                                <option value="" disabled>
                                  {assignableSalespeople.length === 0
                                    ? 'No salespeople available'
                                    : `Reassign (${route.assignedUserName || 'Unassigned'})`}
                                </option>
                              )}
                              {assignableSalespeople.map((u) => (
                                <option key={u.uid} value={u.uid}>
                                  {u.displayName}
                                  {isUserBlocked(u) ? ' · Blocked' : ''}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3.5 pl-4 text-right align-middle whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {onOpenRouteOnMap && (
                                <button
                                  type="button"
                                  onClick={() => onOpenRouteOnMap(route.id)}
                                  aria-label={`View route ${route.name} on map`}
                                  className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                                >
                                  Map
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void onToggleRouteStatus(route)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                              >
                                {route.status === 'Active' ? 'Pause' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditTarget({ type: 'route', route })}
                                aria-label={`Edit Route ${route.name}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={count > 0}
                                title={
                                  count > 0
                                    ? 'Reassign dealers before removing this route'
                                    : 'Delete route'
                                }
                                aria-label={`Delete route ${route.name}`}
                                onClick={() => void onDeleteRoute(route.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30 disabled:hover:text-slate-400 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Tab 3: Data Explorer */}
      {activeTab === 'data' && (
        <section aria-label="Organization data management" className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between pb-4 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex border border-slate-200 rounded-lg p-0.5 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setDataEntity('dealers')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    dataEntity === 'dealers'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Dealers ({scopedDealers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDataEntity('visits')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    dataEntity === 'visits'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  Visits ({scopedVisits.length})
                </button>
              </div>

              <select
                aria-label="Filter data by salesperson"
                value={dataOwnerFilter}
                onChange={(e) => setDataOwnerFilter(e.target.value)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="all">All Salespeople ({users.length})</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative sm:w-64">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={dataSearch}
                  onChange={(e) => setDataSearch(e.target.value)}
                  placeholder={`Search ${dataEntity}...`}
                  className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
              {dataEntity === 'dealers' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('bulk-dealers')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Bulk Upload</span>
                </button>
              )}
              {dataEntity === 'dealers' && onOpenNewDealer && (
                <button
                  type="button"
                  onClick={onOpenNewDealer}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Dealer</span>
                </button>
              )}
            </div>
          </div>

          {dataEntity === 'dealers' ? (
            scopedDealers.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                No dealers match the selected salesperson filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-3 pr-4 font-medium">Dealer</th>
                      <th className="py-3 px-4 font-medium">Owner</th>
                      <th className="py-3 px-4 font-medium">Route Assignment</th>
                      <th className="py-3 px-4 font-medium">HQ</th>
                      <th className="py-3 pl-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {scopedDealers.map((dealer) => {
                      const owner = usersById.get(dealer.ownerId);
                      return (
                        <tr key={dealer.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 pr-4 align-middle">
                            <div className="font-medium text-slate-900">{dealer.name}</div>
                            <div className="font-mono text-xs text-slate-500 mt-0.5">
                              {dealer.code} · {dealer.city}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 align-middle">
                            {owner?.displayName ?? 'Unassigned'}
                          </td>
                          <td className="py-3 px-4 align-middle">
                            <select
                              aria-label={`Route for ${dealer.name}`}
                              value={dealer.routeId}
                              onChange={(e) =>
                                void onReassignDealerRoute(dealer, e.target.value)
                              }
                              className="max-w-[210px] px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                            >
                              {!dealer.routeId && (
                                <option value="" disabled>
                                  Unassigned route...
                                </option>
                              )}
                              {routes.map((rt) => (
                                <option key={rt.id} value={rt.id}>
                                  {rt.code} — {rt.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 align-middle">
                            {dealer.hqName || 'Unassigned HQ'}
                          </td>
                          <td className="py-3 pl-4 text-right align-middle">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {onEditDealer && (
                                <button
                                  type="button"
                                  onClick={() => onEditDealer(dealer)}
                                  aria-label={`Edit dealer ${dealer.name}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                                >
                                  <Pencil className="w-3 h-3" aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void onDeleteDealer(dealer)}
                                aria-label={`Delete dealer ${dealer.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : scopedVisits.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              No visits match the selected salesperson filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 pr-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Dealer</th>
                    <th className="py-3 px-4 font-medium">Salesperson</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Order</th>
                    <th className="py-3 pl-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {scopedVisits.map((visit) => {
                    const dealer = dealersById.get(visit.dealerId);
                    const owner = usersById.get(visit.ownerId);
                    return (
                      <tr key={visit.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pr-4 align-middle whitespace-nowrap">
                          <div className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                            {formatShortDate(visit.date, todayIso)}
                          </div>
                          <div className="font-mono text-xs text-slate-400 tabular-nums mt-0.5">
                            {formatTime12h(visit.scheduledTime)}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-middle">
                          <button
                            type="button"
                            onClick={() => onSelectVisit(visit)}
                            className="text-left group"
                          >
                            <div className="font-medium text-slate-900 group-hover:underline">
                              {dealer?.name ?? 'Unknown Dealer'}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {visit.purpose} · {dealer?.routeName ?? ''}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 align-middle">
                          {owner?.displayName ?? '—'}
                        </td>
                        <td className="py-3 px-4 align-middle whitespace-nowrap">
                          <span className={`text-xs font-medium ${STATUS_TEXT[visit.status]}`}>
                            {visit.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900 align-middle">
                          {visit.orderValue > 0 ? formatCurrency(visit.orderValue) : '—'}
                        </td>
                        <td className="py-3 pl-4 text-right align-middle whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectVisit(visit)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:border-slate-400 hover:text-slate-900 transition-colors"
                            >
                              Manage
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteVisit(visit.id)}
                              aria-label={`Delete visit ${visit.id}`}
                              className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {/* Tab 4: Admin Edit Log */}
      {activeTab === 'audit' && (
        <section aria-label="Admin edit audit log" className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between pb-4 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-3">
              <select
                aria-label="Filter edit log by category"
                value={auditCategory}
                onChange={(e) => setAuditCategory(e.target.value as AuditCategoryFilter)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="all">All Changes ({auditLogs.length})</option>
                <option value="users">Salespeople &amp; Users</option>
                <option value="hqs">Headquarters</option>
                <option value="routes">Routes</option>
                <option value="records">Dealers &amp; Visits</option>
                <option value="settings">Settings</option>
              </select>
              <span className="text-xs text-slate-400">
                Showing {filteredAuditLogs.length} of last {auditLogs.length} saved edits
              </span>
            </div>

            <div className="relative sm:w-72">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search by admin, name, or field..."
                className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
            </div>
          </div>

          {filteredAuditLogs.length === 0 ? (
            <div className="py-12 text-center border-b border-slate-200">
              <History className="w-5 h-5 text-slate-300 mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-900">
                {auditLogs.length === 0 ? 'No admin edits logged yet' : 'No matching log entries'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {auditLogs.length === 0
                  ? 'Edits made to Salespeople, Headquarters, Routes, and settings are permanently recorded here.'
                  : 'Try clearing the search query or switching the category filter.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                className="w-full text-left border-collapse"
                data-testid="admin-audit-log-table"
              >
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 pr-4 font-medium">When</th>
                    <th className="py-3 px-4 font-medium">Admin</th>
                    <th className="py-3 px-4 font-medium">Target</th>
                    <th className="py-3 px-4 font-medium">Action</th>
                    <th className="py-3 pl-4 font-medium">Changes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredAuditLogs.map((log) => {
                    const actionMeta = AUDIT_ACTION_META[log.action];
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 pr-4 align-top whitespace-nowrap">
                          <span className="font-mono text-xs text-slate-700 tabular-nums">
                            {formatAuditTimestamp(log.occurredAtIso)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="text-xs font-medium text-slate-900">
                            {log.actorName}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {log.actorEmail}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="text-xs font-medium text-slate-900">
                            {log.entityName}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {AUDIT_ENTITY_LABELS[log.entityType]}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <span className={`text-xs font-medium ${actionMeta.className}`}>
                            {actionMeta.label}
                          </span>
                        </td>
                        <td className="py-3.5 pl-4 align-top">
                          {log.changes.length > 0 ? (
                            <ul className="space-y-1 text-xs text-slate-700">
                              {log.changes.map((entry, idx) => (
                                <li key={`${log.id}-${idx}`} className="leading-snug">
                                  {entry}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-700">{log.summary}</p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab: Products Catalog */}
      {activeTab === 'products' && (
        <section aria-label="Product catalog management">
          <ProductsView
            embedded
            products={filteredAdminProducts}
            totalProductCount={products.length}
            activeProductCount={activeAdminProductCount}
            dealersByProductId={dealersByProductId}
            filters={adminProductFilters}
            isAdmin={true}
            onChangeFilters={setAdminProductFilters}
            onOpenNewProduct={onOpenNewProduct}
            onEditProduct={onEditProduct}
            onDeleteProduct={onDeleteProduct}
            onMapDealers={onMapProductDealers}
          />
        </section>
      )}

      {/* Reports Section: Daily, Monthly, and Item & Party Orders */}
      {(activeTab === 'daily' || activeTab === 'monthly' || activeTab === 'orders') && (
        <section aria-label="Admin reports" className="space-y-6">
          <div
            role="tablist"
            aria-label="Report type"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {(
              [
                { id: 'daily', label: 'Daily Report' },
                { id: 'monthly', label: 'Monthly Report' },
                { id: 'orders', label: 'Item & Party Orders' },
              ] as const
            ).map((reportTab) => {
              const isSelected = activeTab === reportTab.id;
              return (
                <button
                  key={reportTab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(reportTab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {reportTab.label}
                </button>
              );
            })}
          </div>

          {activeTab === 'daily' && (
            <MonthlySummaryView
              key="admin-daily-report"
              embedded
              periodType="daily"
              dailyVisitGoal={dailyVisitGoal}
              todayIso={todayIso}
              isAdmin={true}
              currentUserId={currentUserId}
              users={users}
              hqs={hqs}
              dealers={dealers}
              products={products}
              visits={visits}
              onSelectVisit={onSelectVisit}
              onNotify={onNotify}
            />
          )}

          {activeTab === 'monthly' && (
            <MonthlySummaryView
              key="admin-monthly-report"
              embedded
              periodType="monthly"
              todayIso={todayIso}
              isAdmin={true}
              currentUserId={currentUserId}
              users={users}
              hqs={hqs}
              dealers={dealers}
              products={products}
              visits={visits}
              onSelectVisit={onSelectVisit}
              onNotify={onNotify}
            />
          )}

          {activeTab === 'orders' && (
            <AdminOrdersReportView
              todayIso={todayIso}
              users={users}
              dealers={dealers}
              products={products}
              visits={visits}
              onSelectVisit={onSelectVisit}
              onNotify={onNotify}
            />
          )}
        </section>
      )}

      {/* Tab: Salesperson Last Known Locations */}
      {activeTab === 'locations' && (
        <section aria-label="Salesperson last known locations">
          <AdminSalespersonLocationsView
            users={users}
            hqs={hqs}
            routes={routes}
            dealers={dealers}
            visits={visits}
            onInspectUserWorkspace={onInspectUserWorkspace}
            onOpenOnFieldMap={onOpenMemberOnMap}
          />
        </section>
      )}

      {/* Tab: Excel & Google Sheets Sync */}
      {activeTab === 'sheets' && (
        <section aria-label="Excel and Google Sheets sync">
          <SheetsSyncView
            embedded
            profile={currentUserProfile}
            isAdmin={true}
            users={users}
            hqs={hqs}
            routes={routes}
            products={products}
            dealers={dealers}
            visits={visits}
            followUps={followUps}
            hasSheetsToken={hasSheetsToken}
            getAccessToken={getAccessToken}
            onAuthorizeSheets={onAuthorizeSheets}
            linkedSheet={linkedSheet}
            lastSyncedAt={lastSyncedAt}
            onUpdateLinkedSheet={onUpdateLinkedSheet}
            onCommitSheetImport={onCommitSheetImport}
            eodSyncConfig={eodSyncConfig}
            eodSyncRunning={eodSyncRunning}
            eodNeedsSheetsAuth={eodNeedsSheetsAuth}
            onSaveEodSyncConfig={onSaveEodSyncConfig}
            onRunEodSyncNow={onRunEodSyncNow}
            todayIso={todayIso}
            monthlyArchiveConfig={monthlyArchiveConfig}
            monthlyArchiving={monthlyArchiving}
            onSaveMonthlyArchivePolicy={onSaveMonthlyArchivePolicy}
            onArchivePriorMonthsToSheets={onArchivePriorMonthsToSheets}
            onDownloadExcelNow={onDownloadExcelNow}
            onNotify={onNotify}
          />
        </section>
      )}

      {activeTab === 'bulk-dealers' && onBulkCreateDealers && (
        <BulkDealerUploadView
          adminUid={currentUserId}
          adminName={currentUserProfile.displayName}
          existingDealers={dealers}
          routes={routes}
          hqs={hqs}
          users={users}
          onBulkCreateDealers={onBulkCreateDealers}
          onNotify={onNotify}
          onViewDealersInExplorer={() => {
            setDataEntity('dealers');
            setActiveTab('data');
          }}
        />
      )}

      {/* Tab: Workspace Settings & Reset */}
      {activeTab === 'settings' && (
        <div className="space-y-6">
          {/* Company Details */}
          <section
            aria-labelledby="company-details-heading"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200"
          >
            <div className="flex items-center gap-4 min-w-0">
              <CompanyLogo size="lg" />
              <div className="min-w-0">
                <h2
                  id="company-details-heading"
                  className="text-xs font-medium text-slate-500"
                >
                  Company Details
                </h2>
                <p className="mt-0.5 font-display text-base font-semibold tracking-tight text-slate-900">
                  {COMPANY_PROFILE.name}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Address: {COMPANY_PROFILE.address}
                </p>
              </div>
            </div>
          </section>

          {/* Daily Visit Goal Setting */}
          <section
            aria-labelledby="daily-visit-goal-heading"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200"
          >
            <div>
              <h2
                id="daily-visit-goal-heading"
                className="text-sm font-semibold text-slate-900"
              >
                Daily Visit Goal
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Target completed dealer visits per day tracked on the Overview dashboard ({DAILY_VISIT_GOAL_LIMITS.min}–{DAILY_VISIT_GOAL_LIMITS.max}).
              </p>
            </div>

            <form
              onSubmit={(e) => void handleGoalSubmit(e)}
              noValidate
              className="flex flex-col items-start sm:items-end gap-1.5 shrink-0"
            >
              <div className="flex items-center gap-2.5">
                <label htmlFor="daily-visit-goal-input" className="sr-only">
                  Daily visit goal
                </label>
                <input
                  id="daily-visit-goal-input"
                  type="number"
                  inputMode="numeric"
                  min={DAILY_VISIT_GOAL_LIMITS.min}
                  max={DAILY_VISIT_GOAL_LIMITS.max}
                  step={1}
                  value={goalInput}
                  onChange={(e) => {
                    setGoalInput(e.target.value);
                    if (goalError) setGoalError(null);
                  }}
                  aria-invalid={Boolean(goalError)}
                  className="w-20 px-3 py-2 font-mono text-sm font-medium text-slate-900 tabular-nums bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
                <span className="text-xs text-slate-500 whitespace-nowrap">
                  visits / day
                </span>
                <button
                  type="submit"
                  disabled={savingGoal || !isGoalChanged}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  {savingGoal ? 'Saving...' : 'Save Goal'}
                </button>
              </div>
              {goalError && (
                <p role="alert" className="text-xs text-red-600">
                  {goalError}
                </p>
              )}
            </form>
          </section>

          {/* Regional Units & Workspace Data Reset */}
          <section
            aria-labelledby="workspace-data-reset-heading"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2
                  id="workspace-data-reset-heading"
                  className="text-sm font-semibold text-slate-900"
                >
                  Indian Units &amp; Workspace Data
                </h2>
                {hasLegacySample && (
                  <span className="text-xs font-medium text-amber-700">
                    · Pre-existing sample data detected
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Active formatting: Indian Rupee (<span className="font-mono text-slate-700">₹ INR</span>, lakh/crore grouping), Indian dates (<span className="font-mono text-slate-700">en-IN</span>), and metric distances (<span className="font-mono text-slate-700">km / m</span>).
              </p>
              <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                Stored records: {hqs.length} HQs · {routes.length} routes · {dealers.length} dealers · {products.length} products · {visits.length} visits · {followUpCount} follow-ups
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
              {confirmClearAll ? (
                <>
                  <button
                    type="button"
                    disabled={clearingAll}
                    onClick={() => void handleConfirmClearAll()}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {clearingAll ? 'Deleting...' : 'Confirm Delete All'}
                  </button>
                  <button
                    type="button"
                    disabled={clearingAll}
                    onClick={() => setConfirmClearAll(false)}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 transition-colors whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={totalWorkspaceRecords === 0}
                  onClick={() => setConfirmClearAll(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:border-red-400 hover:bg-red-50/40 disabled:opacity-40 disabled:hover:bg-white disabled:hover:border-red-200 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete All Existing Data</span>
                </button>
              )}
            </div>
          </section>
        </div>
      )}
        </div>
      </div>

      <AddUserModal
        open={addUserModalOpen}
        hqs={hqs}
        existingUsers={users}
        onClose={() => setAddUserModalOpen(false)}
        onSubmit={onAddUser}
      />

      {onActivateLegacyUser && (
        <ActivateLegacyUserModal
          user={activatingLegacyUser}
          onClose={() => setActivatingLegacyUser(null)}
          onActivate={onActivateLegacyUser}
        />
      )}

      {onRegenerateUserPassword && (
        <RegeneratePasswordModal
          user={regeneratingUser}
          onClose={() => setRegeneratingUser(null)}
          onRegenerate={onRegenerateUserPassword}
        />
      )}

      {onBulkCredentials && (
        <BulkCredentialsModal
          mode={bulkCredentialsMode}
          targetUsers={bulkTargetSnapshot}
          onClose={() => {
            setBulkCredentialsMode(null);
            setBulkTargetSnapshot([]);
          }}
          onExecute={(opts) =>
            onBulkCredentials({
              ...opts,
              targetUsers: bulkTargetSnapshot,
            })
          }
          onQuickSaveMobile={onQuickSaveUserMobile}
        />
      )}

      <AdminEditModal
        target={editTarget}
        hqs={hqs}
        users={users}
        onClose={() => setEditTarget(null)}
        onSaveUser={onEditUser}
        onSaveInvite={onEditInvite}
        onSaveHQ={onEditHQ}
        onSaveRoute={onEditRoute}
      />

      {/* Admin-only Add HQ Modal */}
      {addHqModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-add-hq-title"
        >
          <div
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
            onClick={() => !savingHq && setAddHqModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 id="admin-add-hq-title" className="text-base font-semibold text-slate-900">
                Add Headquarters (HQ)
              </h3>
              <button
                type="button"
                disabled={savingHq}
                onClick={() => setAddHqModalOpen(false)}
                aria-label="Close add HQ dialog"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateHQSubmit(e)} noValidate className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="admin-hq-code" className="block text-xs font-medium text-slate-700 mb-1">
                    HQ Code
                  </label>
                  <input
                    id="admin-hq-code"
                    type="text"
                    value={hqForm.code}
                    onChange={(e) => {
                      setHqForm((p) => ({ ...p, code: e.target.value }));
                      if (hqErrors.code) setHqErrors((p) => ({ ...p, code: '' }));
                    }}
                    placeholder="HQ-VNS-01"
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  />
                  {hqErrors.code && (
                    <p role="alert" className="mt-1 text-xs text-red-600">{hqErrors.code}</p>
                  )}
                </div>
                <div className="col-span-2">
                  <label htmlFor="admin-hq-name" className="block text-xs font-medium text-slate-700 mb-1">
                    HQ Name
                  </label>
                  <input
                    id="admin-hq-name"
                    type="text"
                    value={hqForm.name}
                    onChange={(e) => {
                      setHqForm((p) => ({ ...p, name: e.target.value }));
                      if (hqErrors.name) setHqErrors((p) => ({ ...p, name: '' }));
                    }}
                    placeholder="e.g., Varanasi Central HQ"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  />
                  {hqErrors.name && (
                    <p role="alert" className="mt-1 text-xs text-red-600">{hqErrors.name}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="admin-hq-city" className="block text-xs font-medium text-slate-700 mb-1">
                    City
                  </label>
                  <input
                    id="admin-hq-city"
                    type="text"
                    value={hqForm.city}
                    onChange={(e) => {
                      setHqForm((p) => ({ ...p, city: e.target.value }));
                      if (hqErrors.city) setHqErrors((p) => ({ ...p, city: '' }));
                    }}
                    placeholder="Varanasi"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  />
                  {hqErrors.city && (
                    <p role="alert" className="mt-1 text-xs text-red-600">{hqErrors.city}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="admin-hq-state" className="block text-xs font-medium text-slate-700 mb-1">
                    State / Region
                  </label>
                  <input
                    id="admin-hq-state"
                    type="text"
                    value={hqForm.state}
                    onChange={(e) => setHqForm((p) => ({ ...p, state: e.target.value }))}
                    placeholder="Uttar Pradesh"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="admin-hq-address" className="block text-xs font-medium text-slate-700 mb-1">
                  Office Address
                </label>
                <AddressAutocompleteInput
                  id="admin-hq-address"
                  value={hqForm.address}
                  onChange={(val) => setHqForm((p) => ({ ...p, address: val }))}
                  onAddressSelect={(resolved) =>
                    setHqForm((p) => ({
                      ...p,
                      address: resolved.streetAddress,
                      city: resolved.city || p.city,
                      state: resolved.state || p.state,
                    }))
                  }
                  placeholder="Search office address or enter manually"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingHq}
                  onClick={() => setAddHqModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingHq}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40"
                >
                  {savingHq ? 'Saving...' : 'Save HQ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin-only Add Route Modal */}
      {addRouteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-add-route-title"
        >
          <div
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
            onClick={() => !savingRoute && setAddRouteModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 id="admin-add-route-title" className="text-base font-semibold text-slate-900">
                Add Field Route
              </h3>
              <button
                type="button"
                disabled={savingRoute}
                onClick={() => setAddRouteModalOpen(false)}
                aria-label="Close add route dialog"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateRouteSubmit(e)} noValidate className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="admin-rt-code" className="block text-xs font-medium text-slate-700 mb-1">
                    Route Code
                  </label>
                  <input
                    id="admin-rt-code"
                    type="text"
                    value={routeForm.code}
                    onChange={(e) => {
                      setRouteForm((p) => ({ ...p, code: e.target.value }));
                      if (routeErrors.code) setRouteErrors((p) => ({ ...p, code: '' }));
                    }}
                    placeholder="RT-101"
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  />
                  {routeErrors.code && (
                    <p role="alert" className="mt-1 text-xs text-red-600">{routeErrors.code}</p>
                  )}
                </div>
                <div className="col-span-2">
                  <label htmlFor="admin-rt-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Route Name
                  </label>
                  <input
                    id="admin-rt-name"
                    type="text"
                    value={routeForm.name}
                    onChange={(e) => {
                      setRouteForm((p) => ({ ...p, name: e.target.value }));
                      if (routeErrors.name) setRouteErrors((p) => ({ ...p, name: '' }));
                    }}
                    placeholder="e.g., Lanka – BHU Beat"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  />
                  {routeErrors.name && (
                    <p role="alert" className="mt-1 text-xs text-red-600">{routeErrors.name}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="admin-rt-hq" className="block text-xs font-medium text-slate-700 mb-1">
                  Headquarters (HQ)
                </label>
                <select
                  id="admin-rt-hq"
                  value={routeForm.hqId}
                  onChange={(e) => {
                    setRouteForm((p) => ({ ...p, hqId: e.target.value }));
                    if (routeErrors.hqId) setRouteErrors((p) => ({ ...p, hqId: '' }));
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  <option value="">Select HQ...</option>
                  {hqs.map((hq) => (
                    <option key={hq.id} value={hq.id}>
                      {hq.code} — {hq.name}
                    </option>
                  ))}
                </select>
                {routeErrors.hqId && (
                  <p role="alert" className="mt-1 text-xs text-red-600">{routeErrors.hqId}</p>
                )}
              </div>

              <div>
                <label htmlFor="admin-rt-user" className="block text-xs font-medium text-slate-700 mb-1">
                  Assign to Salesperson
                </label>
                <select
                  id="admin-rt-user"
                  value={routeForm.assignedUserId ?? ''}
                  onChange={(e) => {
                    setRouteForm((p) => ({ ...p, assignedUserId: e.target.value }));
                    if (routeErrors.assignedUserId) {
                      setRouteErrors((p) => ({ ...p, assignedUserId: '' }));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  <option value="">Select salesperson...</option>
                  {assignableSalespeople.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({getDisplayEmployeeId(u) || u.mobile || formatRoleBadge(u.role)}){isUserBlocked(u) ? ' · Blocked' : ''}
                    </option>
                  ))}
                </select>
                {routeErrors.assignedUserId && (
                  <p role="alert" className="mt-1 text-xs text-red-600">
                    {routeErrors.assignedUserId}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="admin-rt-day" className="block text-xs font-medium text-slate-700 mb-1">
                    Visit Day
                  </label>
                  <select
                    id="admin-rt-day"
                    value={routeForm.visitDay}
                    onChange={(e) => setRouteForm((p) => ({ ...p, visitDay: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  >
                    {VISIT_DAY_OPTIONS.map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="admin-rt-status" className="block text-xs font-medium text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    id="admin-rt-status"
                    value={routeForm.status}
                    onChange={(e) =>
                      setRouteForm((p) => ({
                        ...p,
                        status: e.target.value as RouteStatus,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Paused">Paused</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingRoute}
                  onClick={() => setAddRouteModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRoute}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40"
                >
                  {savingRoute ? 'Saving...' : 'Save Route'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
