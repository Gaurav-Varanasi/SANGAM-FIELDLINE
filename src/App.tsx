import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ArrowLeft, LogOut, Menu, PhoneCall, Plus, Route as RouteIcon } from 'lucide-react';
import {
  OperationType,
  auth,
  clearWorkspaceAccessToken,
  db,
  getWorkspaceAccessToken,
  handleFirestoreError,
  isFirestoreUnavailableError,
  provisionEmployeeAuthAccount,
  signInAdminWithGoogle,
  signInWithEmployeeId,
  signInWithGoogleWorkspace,
} from './firebase';
import { COMPANY_PROFILE } from './data/companyProfile';
import {
  AdminAuditAction,
  AdminAuditEntityType,
  AdminAuditLog,
  CreatedUserCredentials,
  Dealer,
  DealerFormInput,
  EodAutoSyncConfig,
  EodSyncTarget,
  FollowUp,
  FollowUpFormInput,
  HQ,
  HQFormInput,
  LocationCaptureSource,
  MonthlyArchiveConfig,
  NavSection,
  OrderDispatchStatus,
  OrderNotification,
  OrderNotificationEventType,
  OrderNotificationSource,
  Product,
  ProductCategory,
  ProductFormInput,
  Route,
  RouteFormInput,
  UserCreateFormInput,
  UserEditFormInput,
  UserInvite,
  UserProfile,
  UserRole,
  UserStatus,
  Visit,
  VisitFormInput,
  VisitOrderItem,
} from './types';
import {
  AUDIT_LIMITS,
  DAILY_VISIT_GOAL_LIMITS,
  DEFAULT_DAILY_VISIT_GOAL,
  DealerFilters,
  FIELD_LIMITS,
  LOCATION_LIMITS,
  PRODUCT_CATEGORIES,
  PRODUCT_LIMITS,
  VisitFilters,
  buildFieldChangeEntries,
  buildProductDealerMap,
  calculateTradePriceWithTax,
  enrichDealers,
  filterDealers,
  filterPendingInvites,
  filterRecordsByOwner,
  filterVisits,
  formatCurrencyExact,
  formatVisitsCsv,
  generateNextDealerCode,
  getActiveDailyRoute,
  getCurrentTimeHHMM,
  getDefaultDispatchDateForDealer,
  getLocalTodayIso,
  hasLegacySampleData,
  hasValidGpsCoords,
  isSalesperson,
  isUserBlocked,
  mergeDealerProductIds,
  normalizeEmail,
  parseGpsCoordinatePair,
  sanitizeLocationAccuracy,
  sanitizeProductIds,
  sanitizeProductPricing,
  sanitizeText,
  sanitizeVisitOrderItems,
  shouldPromptDailyRouteSelection,
} from './utils/visitLogic';
import {
  canEditVisitOrder,
  canManageDealer,
  canScheduleVisitFor,
  canSelectRoute,
  computeCascadeSupervisorUpdates,
  computeSupervisorIds,
  formatRoleBadge,
  formatRoleLabel,
  getAccessibleUsers,
  getDealerAssignableRoutes,
  getEligibleManagers,
  getSelectableRoutesForUser,
  isAdminRole,
  isFieldRole,
  isSupervisorRole,
  isValidUserRole,
  normalizeUserRole,
  resolveDealerOwnerForRoute,
} from './utils/roleHierarchy';
import { normalizeDispatchStatus } from './utils/ordersTab';

function mapDealerDoc(id: string, data: Record<string, unknown>): Dealer {
  const rawLat = typeof data.latitude === 'number' ? data.latitude : null;
  const rawLng = typeof data.longitude === 'number' ? data.longitude : null;
  const validGps = hasValidGpsCoords(rawLat, rawLng);
  return {
    id,
    code: String(data.code ?? ''),
    name: String(data.name ?? ''),
    contactName: String(data.contactName ?? ''),
    phone: String(data.phone ?? ''),
    email: String(data.email ?? ''),
    city: String(data.city ?? ''),
    address: String(data.address ?? ''),
    latitude: validGps ? rawLat : null,
    longitude: validGps ? rawLng : null,
    routeId: String(data.routeId ?? ''),
    routeName: String(data.routeName ?? ''),
    hqId: String(data.hqId ?? ''),
    hqName: String(data.hqName ?? ''),
    tier:
      data.tier === 'Platinum' || data.tier === 'Gold' ? data.tier : 'Standard',
    creditStatus: data.creditStatus === 'Review' ? 'Review' : 'Good',
    visitCadenceDays: Number(data.visitCadenceDays ?? 14),
    productIds: sanitizeProductIds(data.productIds),
    notes: String(data.notes ?? ''),
    ownerId: String(data.ownerId ?? ''),
  };
}
import { LoginScreen } from './components/LoginScreen';
import { AdminLoginPage } from './components/AdminLoginPage';
import {
  authEmailToEmployeeId,
  detectAdminPortalFromLocation,
  generateNextEmployeeId,
  generateTemporaryPassword,
  getDisplayContactEmail,
  getDisplayEmployeeId,
  isEmployeeAuthEmail,
  isWorkspaceOwnerAdminEmail,
  mapEmployeeAuthError,
  normalizeContactEmail,
  normalizeEmployeeId,
  normalizeMobileInput,
  parseAuthEmailRevision,
  planMissingEmployeeIdBackfill,
  resolveRemappedUid,
} from './utils/employeeAuth';
import { BlockedAccountScreen } from './components/BlockedAccountScreen';
import { SelfProfileModal } from './components/SelfProfileModal';
import { Sidebar } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { VisitsView } from './components/VisitsView';
import { CreateVisitLogView } from './components/CreateVisitLogView';
import { DealersView } from './components/DealersView';
import { BulkVisitBatchItem } from './utils/bulkVisitLog';
import { BulkDealerPreparedPayload } from './utils/bulkDealerUpload';
import { FollowUpsView } from './components/FollowUpsView';
import { AdminConsoleView, AdminTab } from './components/AdminConsoleView';
import {
  BulkCredentialsMode,
  BulkCredentialsResult,
  BulkPasswordStrategy,
} from './components/BulkCredentialsModal';
import { VisitModal, VisitModalMode } from './components/VisitModal';
import { CompleteVisitModal } from './components/CompleteVisitModal';
import { DealerModal } from './components/DealerModal';
import { ProductModal } from './components/ProductModal';
import { MapProductDealersModal } from './components/MapProductDealersModal';
import { DailyRouteModal } from './components/DailyRouteModal';
import { VisitDetailDrawer } from './components/VisitDetailDrawer';
import { DealerDetailDrawer } from './components/DealerDetailDrawer';
import { FieldMapView } from './components/FieldMapView';
import { MonthlySummaryModal } from './components/MonthlySummaryView';
import { OrderConfirmationModal } from './components/OrderConfirmationModal';
import { OrdersView } from './components/OrdersView';
import { PriceListView } from './components/PriceListView';
import { ReportsView } from './components/ReportsView';
import { isVisitAnOrder } from './utils/ordersTab';
import { ReportTabType } from './utils/reportsEngine';
import { getReportSubMenuItem } from './utils/userWiseReports';
import {
  AppHistoryEntry,
  createPageHistoryState,
  createRootGuardState,
  isSameHistoryEntry,
  resolvePopStateAction,
} from './utils/mobileBackHistory';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  OrderConfirmationData,
  calculateOrderSummary,
} from './utils/orderBilling';
import {
  countUnreadNotifications,
  planOrderNotifications,
  sortNotificationsNewestFirst,
} from './utils/orderNotifications';
import {
  NotificationsBellButton,
  NotificationsPanel,
} from './components/NotificationsPanel';
import {
  SpreadsheetInfo,
  appendArchiveTabsToSpreadsheet,
  pushTabsToSpreadsheet,
} from './services/googleSheetsService';
import {
  SheetImportPreview,
  serializeWorkspaceToSheetTabs,
} from './utils/sheetsSync';
import {
  DEFAULT_EOD_AUTO_SYNC_CONFIG,
  downloadWorkspaceExcelWorkbook,
  evaluateEodSyncState,
  formatEodTargetLabel,
  formatEodTimestamp,
  formatLocalIsoDateFromDate,
  sanitizeEodAutoSyncConfig,
} from './utils/excelAutoSync';
import {
  DEFAULT_MONTHLY_ARCHIVE_CONFIG,
  analyzeMonthlyArchiveCandidates,
  buildMonthlyArchiveSheetTabs,
  downloadMonthlyArchiveExcelWorkbook,
  formatMonthLabel,
  sanitizeMonthlyArchiveConfig,
} from './utils/monthlyArchive';
import { GMP_QUOTA_EVENT } from './utils/mapsHelpers';

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Dashboard',
  visits: 'Visits',
  'create-visit-log': 'Create Visit Log',
  orders: 'Orders',
  dealers: 'Dealers',
  map: 'Field Map',
  followups: 'Follow-ups',
  pricelist: 'Price List',
  reports: 'Reports',
  admin: 'Admin Console',
};

let docIdCounter = 0;
function makeDocId(prefix: string): string {
  docIdCounter = (docIdCounter + 1) % 100000;
  const rand = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return `${prefix}_${Date.now()}_${docIdCounter.toString(36)}_${rand}`;
}

function parseLocationSource(val: unknown): LocationCaptureSource {
  if (val === 'manual' || val === 'checkin' || val === 'auto') {
    return val;
  }
  return '';
}

function mapUserProfileDoc(
  uidFallback: string,
  data: Record<string, unknown>
): UserProfile {
  const rawLat = typeof data.lastKnownLat === 'number' ? data.lastKnownLat : null;
  const rawLng = typeof data.lastKnownLng === 'number' ? data.lastKnownLng : null;
  const validGps = hasValidGpsCoords(rawLat, rawLng);
  const rawEmail = String(data.email ?? '');
  const resolvedEmpId = String(data.employeeId ?? '').trim();
  const storedContactEmail = normalizeContactEmail(String(data.contactEmail ?? ''));
  return {
    uid: String(data.uid ?? uidFallback),
    employeeId: resolvedEmpId,
    mobile: String(data.mobile ?? ''),
    contactEmail: storedContactEmail,
    displayName: String(data.displayName ?? ''),
    email: rawEmail,
    hqId: String(data.hqId ?? ''),
    hqName: String(data.hqName ?? ''),
    assignedRouteIds: Array.isArray(data.assignedRouteIds)
      ? data.assignedRouteIds.map(String)
      : [],
    role: isValidUserRole(data.role) ? (data.role as UserRole) : 'MR',
    status: data.status === 'blocked' ? 'blocked' : 'active',
    managerId: String(data.managerId ?? ''),
    managerName: String(data.managerName ?? ''),
    supervisorIds: Array.isArray(data.supervisorIds)
      ? data.supervisorIds.map(String).slice(0, 5)
      : [],
    lastKnownLat: validGps ? rawLat : null,
    lastKnownLng: validGps ? rawLng : null,
    lastKnownAccuracyMeters:
      validGps && typeof data.lastKnownAccuracyMeters === 'number'
        ? data.lastKnownAccuracyMeters
        : null,
    lastKnownUpdatedAt: validGps ? String(data.lastKnownUpdatedAt ?? '') : '',
    lastKnownSource: validGps ? parseLocationSource(data.lastKnownSource) : '',
    lastKnownContext: validGps ? String(data.lastKnownContext ?? '') : '',
    dailyRouteDate: String(data.dailyRouteDate ?? ''),
    dailyRouteId: String(data.dailyRouteId ?? ''),
    dailyRouteName: String(data.dailyRouteName ?? ''),
  };
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authGoogleBusy, setAuthGoogleBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authPortal, setAuthPortal] = useState<'employee' | 'admin'>(() =>
    typeof window !== 'undefined' && detectAdminPortalFromLocation(window.location)
      ? 'admin'
      : 'employee'
  );
  const [bootstrapReady, setBootstrapReady] = useState(false);
  const [primaryAdminUid, setPrimaryAdminUid] = useState<string>('');
  const [sessionIssuedPasswords, setSessionIssuedPasswords] = useState<
    Record<string, string>
  >({});
  const loginIntentRef = useRef<'employee' | 'admin' | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [subordinateUsers, setSubordinateUsers] = useState<UserProfile[]>([]);
  const [userInvites, setUserInvites] = useState<UserInvite[]>([]);
  const [hqs, setHqs] = useState<HQ[]>([]);
  const [assignedSharedHq, setAssignedSharedHq] = useState<HQ | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [ownerDealers, setOwnerDealers] = useState<Dealer[]>([]);
  const [routeMappedDealers, setRouteMappedDealers] = useState<Dealer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [activeReportTab, setActiveReportTab] = useState<ReportTabType>('daily');
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('home');
  const [adminNavKey, setAdminNavKey] = useState(0);
  const [adminScopeUserId, setAdminScopeUserId] = useState<string>('all');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const historyInitializedRef = useRef(false);
  const historySeqRef = useRef(0);
  const lastCommittedNavRef = useRef<AppHistoryEntry>({
    section: 'overview',
    reportTab: 'daily',
    adminTab: 'home',
  });
  const lastRootBackPressAtRef = useRef<number | null>(null);

  const [visitFilters, setVisitFilters] = useState<VisitFilters>({
    search: '',
    status: 'All',
    routeId: 'All',
  });

  const [dealerFilters, setDealerFilters] = useState<DealerFilters>({
    search: '',
    hqId: 'All',
    routeId: 'All',
    productId: 'All',
    sortBy: 'name',
  });

  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [visitModalMode, setVisitModalMode] = useState<VisitModalMode>('visit');
  const [visitModalDealerId, setVisitModalDealerId] = useState<string | undefined>(
    undefined
  );
  const [dealerModalOpen, setDealerModalOpen] = useState(false);
  const [editingDealer, setEditingDealer] = useState<Dealer | null>(null);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [mappingProductId, setMappingProductId] = useState<string | null>(null);
  const [savingProductMapping, setSavingProductMapping] = useState(false);
  const [completingVisitId, setCompletingVisitId] = useState<string | null>(null);
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [selectedVisitAutoEditOrder, setSelectedVisitAutoEditOrder] = useState(false);
  const [selectedDealerId, setSelectedDealerId] = useState<string | null>(null);
  const [monthlySummaryModalOpen, setMonthlySummaryModalOpen] = useState(false);
  const [confirmedOrder, setConfirmedOrder] =
    useState<OrderConfirmationData | null>(null);
  const [notifications, setNotifications] = useState<OrderNotification[]>([]);
  const [notificationsPanelOpen, setNotificationsPanelOpen] = useState(false);
  const notificationsInitializedRef = useRef(false);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [selfProfileModalOpen, setSelfProfileModalOpen] = useState(false);
  const backfilledUserKeysRef = useRef<Set<string>>(new Set());
  const [signingOut, setSigningOut] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [hasSheetsToken, setHasSheetsToken] = useState(false);
  const [linkedSheet, setLinkedSheet] = useState<SpreadsheetInfo | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [mapFocusStopId, setMapFocusStopId] = useState<string | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [dailyVisitGoal, setDailyVisitGoal] = useState<number>(DEFAULT_DAILY_VISIT_GOAL);
  const [hasSettingsDoc, setHasSettingsDoc] = useState(false);
  const [eodSyncConfig, setEodSyncConfig] = useState<EodAutoSyncConfig>(
    DEFAULT_EOD_AUTO_SYNC_CONFIG
  );
  const [eodSyncRunning, setEodSyncRunning] = useState(false);
  const [monthlyArchiveConfig, setMonthlyArchiveConfig] =
    useState<MonthlyArchiveConfig>(DEFAULT_MONTHLY_ARCHIVE_CONFIG);
  const [monthlyArchiving, setMonthlyArchiving] = useState(false);
  const [eodClockTick, setEodClockTick] = useState(() => Date.now());
  const eodSyncInFlightRef = useRef(false);
  const eodExcelDownloadedDateRef = useRef<string | null>(null);
  const eodSheetsPromptedDateRef = useRef<string | null>(null);
  const [confirmBannerReset, setConfirmBannerReset] = useState(false);
  const [resettingWorkspace, setResettingWorkspace] = useState(false);
  const [sharingLocation, setSharingLocation] = useState(false);
  const [routesLoaded, setRoutesLoaded] = useState(false);
  const [dailyRouteModalOpen, setDailyRouteModalOpen] = useState(false);
  const [dailyRouteDismissedDate, setDailyRouteDismissedDate] = useState<string | null>(
    null
  );
  const [savingDailyRoute, setSavingDailyRoute] = useState(false);
  const todayIso = useMemo(() => getLocalTodayIso(), []);

  if (fatalError) {
    throw fatalError;
  }

  const isPrimaryAdmin = Boolean(
    authUser && primaryAdminUid && authUser.uid === primaryAdminUid
  );
  const isBlocked = !isPrimaryAdmin && isUserBlocked(profile);
  const isAdmin =
    isPrimaryAdmin || Boolean(authUser && isAdminRole(profile) && !isBlocked);

  // 1. Auth listener (clears in-memory OAuth access token & session passwords on sign-out)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        clearWorkspaceAccessToken();
        setHasSheetsToken(false);
        setLinkedSheet(null);
        setLastSyncedAt(null);
        setBootstrapReady(false);
        setPrimaryAdminUid('');
        setSessionIssuedPasswords({});
        setProfile(null);
        setAllUsers([]);
        setSubordinateUsers([]);
        setUserInvites([]);
        setHqs([]);
        setAssignedSharedHq(null);
        setRoutes([]);
        setRoutesLoaded(false);
        setDailyRouteModalOpen(false);
        setDailyRouteDismissedDate(null);
        setConfirmedOrder(null);
        setOwnerDealers([]);
        setRouteMappedDealers([]);
        setProducts([]);
        setProductModalOpen(false);
        setEditingProduct(null);
        setMappingProductId(null);
        setVisits([]);
        setFollowUps([]);
        setAuditLogs([]);
        setAdminScopeUserId('all');
        setDailyVisitGoal(DEFAULT_DAILY_VISIT_GOAL);
        setHasSettingsDoc(false);
        setEodSyncConfig(DEFAULT_EOD_AUTO_SYNC_CONFIG);
        setEodSyncRunning(false);
        setMonthlyArchiveConfig(DEFAULT_MONTHLY_ARCHIVE_CONFIG);
        setMonthlyArchiving(false);
        setSelfProfileModalOpen(false);
        backfilledUserKeysRef.current.clear();
        eodSyncInFlightRef.current = false;
        eodExcelDownloadedDateRef.current = null;
        eodSheetsPromptedDateRef.current = null;
      } else {
        setHasSheetsToken(Boolean(getWorkspaceAccessToken()));
        try {
          const saved = window.localStorage.getItem(`fieldline_linked_sheet_${user.uid}`);
          if (saved) {
            const parsed = JSON.parse(saved) as {
              info?: SpreadsheetInfo;
              lastSyncedAt?: string | null;
            };
            if (parsed.info?.spreadsheetId) {
              setLinkedSheet(parsed.info);
              setLastSyncedAt(parsed.lastSyncedAt ?? null);
            }
          }
        } catch {
          // Ignore malformed saved sheet reference
        }
      }
    });
    return unsubscribe;
  }, []);

  // Sync separate Admin Login route (#/admin-login, /admin-login, or ?portal=admin)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncPortalFromUrl = () => {
      setAuthPortal(
        detectAdminPortalFromLocation(window.location) ? 'admin' : 'employee'
      );
    };
    window.addEventListener('hashchange', syncPortalFromUrl);
    window.addEventListener('popstate', syncPortalFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncPortalFromUrl);
      window.removeEventListener('popstate', syncPortalFromUrl);
    };
  }, []);

  const navigateAuthPortal = useCallback((nextPortal: 'employee' | 'admin') => {
    setAuthError(null);
    setAuthPortal(nextPortal);
    if (typeof window === 'undefined') return;
    if (nextPortal === 'admin') {
      if (window.location.hash !== '#/admin-login') {
        window.location.hash = '/admin-login';
      }
      return;
    }
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('portal')?.toLowerCase() === 'admin') {
        url.searchParams.delete('portal');
      }
      if (url.pathname.toLowerCase().replace(/\/+$/, '').endsWith('/admin-login')) {
        url.pathname = url.pathname.replace(/\/admin-login\/?$/i, '/');
      }
      url.hash = '';
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    } catch {
      window.location.hash = '';
    }
  }, []);

  // 2. Authorized gate:
  //    - Employee Sign In: password-based Admin-issued Employee ID only
  //    - Admin Login: database-verified Google Admin OR Admin Employee ID
  useEffect(() => {
    if (!authReady || !authUser) return;
    let cancelled = false;

    const clearAdminLoginHash = () => {
      if (typeof window === 'undefined') return;
      if (detectAdminPortalFromLocation(window.location)) {
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.get('portal')?.toLowerCase() === 'admin') {
            url.searchParams.delete('portal');
          }
          if (url.pathname.toLowerCase().replace(/\/+$/, '').endsWith('/admin-login')) {
            url.pathname = url.pathname.replace(/\/admin-login\/?$/i, '/');
          }
          url.hash = '';
          window.history.replaceState(null, '', `${url.pathname}${url.search}`);
        } catch {
          window.location.hash = '';
        }
      }
    };

    let retryTimer: number | null = null;
    const verifyAuthorizedProfile = async (attempt = 0) => {
      const userPath = `users/${authUser.uid}`;
      const intent = loginIntentRef.current;
      const isGoogleSession =
        authUser.providerData.some((p) => p.providerId === 'google.com') ||
        !isEmployeeAuthEmail(authUser.email);

      try {
        // Read primary Admin config if initialized
        let resolvedPrimaryAdminUid = '';
        try {
          const authConfigSnap = await getDoc(doc(db, 'system', 'authConfig'));
          if (authConfigSnap.exists()) {
            const cfg = authConfigSnap.data();
            if (typeof cfg.primaryAdminUid === 'string') {
              resolvedPrimaryAdminUid = cfg.primaryAdminUid;
              if (!cancelled) {
                setPrimaryAdminUid(cfg.primaryAdminUid);
              }
            }
          }
        } catch {
          // Ignore if authConfig is unavailable
        }

        const userRef = doc(db, 'users', authUser.uid);

        if (isGoogleSession) {
          if (!authUser.email || !authUser.emailVerified) {
            loginIntentRef.current = null;
            await signOut(auth);
            if (!cancelled) {
              setAuthPortal('admin');
              setAuthError(
                'Google Administrator sign-in requires a verified Google email address.'
              );
            }
            return;
          }

          const snap = await getDoc(userRef);
          loginIntentRef.current = null;
          if (snap.exists()) {
            const data = snap.data();
            const isDbAdmin =
              isAdminRole({ role: data.role as UserRole | undefined }) &&
              data.status !== 'blocked';
            if (!isDbAdmin) {
              await signOut(auth);
              if (!cancelled) {
                setAuthPortal('admin');
                setAuthError(
                  'Access denied. This Google account is not registered as an active Administrator in the database. Field staff must sign in with an Employee ID.'
                );
              }
              return;
            }
          } else if (isWorkspaceOwnerAdminEmail(authUser.email)) {
            const ownerEmail = authUser.email.trim().toLowerCase();
            await setDoc(userRef, {
              uid: authUser.uid,
              employeeId: '',
              mobile: '',
              contactEmail: ownerEmail,
              displayName: sanitizeText(
                authUser.displayName || 'Administrator',
                FIELD_LIMITS.name
              ),
              email: ownerEmail,
              hqId: '',
              hqName: '',
              assignedRouteIds: [],
              role: 'ADMIN',
              status: 'active',
              managerId: '',
              managerName: '',
              supervisorIds: [],
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await signOut(auth);
            if (!cancelled) {
              setAuthPortal('admin');
              setAuthError(
                'Access denied. This Google account is not registered as an Administrator in the database.'
              );
            }
            return;
          }

          if (!cancelled) {
            clearAdminLoginHash();
            setBootstrapReady(true);
          }
          return;
        }

        // Password-based Employee ID session
        const snap = await getDoc(userRef);
        loginIntentRef.current = null;
        if (!snap.exists()) {
          await signOut(auth);
          if (!cancelled) {
            setAuthError(
              'This account is not authorized to access the workspace. Contact your Administrator for an Employee ID and password.'
            );
          }
          return;
        }

        if (intent === 'admin') {
          const data = snap.data();
          const isDbAdmin =
            (Boolean(resolvedPrimaryAdminUid) &&
              authUser.uid === resolvedPrimaryAdminUid) ||
            (isAdminRole({ role: data.role as UserRole | undefined }) &&
              data.status !== 'blocked');
          if (!isDbAdmin) {
            await signOut(auth);
            if (!cancelled) {
              setAuthPortal('admin');
              setAuthError(
                'This Employee ID does not have Administrator access. Please use Employee Sign In instead.'
              );
            }
            return;
          }
        }

        if (!cancelled) {
          clearAdminLoginHash();
          setBootstrapReady(true);
        }
      } catch (err) {
        if (isFirestoreUnavailableError(err) && attempt < 2 && !cancelled) {
          retryTimer = window.setTimeout(() => {
            if (!cancelled) void verifyAuthorizedProfile(attempt + 1);
          }, (attempt + 1) * 1500);
          return;
        }
        loginIntentRef.current = null;
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : '';
        if (isGoogleSession && code === 'permission-denied') {
          try {
            await signOut(auth);
          } catch {
            // Ignore sign-out cleanup error
          }
          if (!cancelled) {
            setAuthPortal('admin');
            setAuthError(
              'Access denied. This Google account is not registered as an Administrator in the database.'
            );
          }
          return;
        }
        try {
          handleFirestoreError(err, OperationType.GET, userPath);
        } catch (wrapped) {
          if (!cancelled) setFatalError(wrapped as Error);
        }
      }
    };

    void verifyAuthorizedProfile();
    return () => {
      cancelled = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [authReady, authUser]);

  // 3a. Current user profile listener (independent of isAdmin/isBlocked so status changes apply live)
  useEffect(() => {
    if (!authReady || !authUser || !bootstrapReady) return;
    const uid = authUser.uid;
    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          setProfile(mapUserProfileDoc(uid, data));
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    );

    return () => {
      unsubProfile();
    };
  }, [authReady, authUser, bootstrapReady]);

  // 3b. Assigned shared HQ listener for active non-admin salespeople mapped to an admin-created HQ
  useEffect(() => {
    if (
      !authReady ||
      !authUser ||
      !bootstrapReady ||
      isBlocked ||
      isAdmin ||
      !profile?.hqId
    ) {
      setAssignedSharedHq(null);
      return;
    }
    const targetHqId = profile.hqId;
    const unsubSharedHq = onSnapshot(
      doc(db, 'hqs', targetHqId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setAssignedSharedHq({
            id: snap.id,
            code: String(data.code ?? ''),
            name: String(data.name ?? ''),
            city: String(data.city ?? ''),
            state: String(data.state ?? ''),
            address: String(data.address ?? ''),
            ownerId: String(data.ownerId ?? ''),
          });
        } else {
          setAssignedSharedHq(null);
        }
      },
      () => {
        setAssignedSharedHq(null);
      }
    );
    return unsubSharedHq;
  }, [authReady, authUser, bootstrapReady, isBlocked, isAdmin, profile?.hqId]);

  // 3b-2. Subordinate user profiles listener for non-admin supervisors (ASM / ZSM)
  useEffect(() => {
    if (
      !authReady ||
      !authUser ||
      !bootstrapReady ||
      !profile ||
      isBlocked ||
      isAdmin
    ) {
      setSubordinateUsers([]);
      return;
    }

    const uid = authUser.uid;
    const directMap = new Map<string, UserProfile>();
    const chainMap = new Map<string, UserProfile>();
    const indirectBuckets = new Map<string, Map<string, UserProfile>>();
    const indirectUnsubs = new Map<string, () => void>();

    const syncMerged = () => {
      const merged = new Map<string, UserProfile>();
      for (const [k, v] of directMap) {
        if (k !== uid) merged.set(k, v);
      }
      for (const [k, v] of chainMap) {
        if (k !== uid) merged.set(k, v);
      }
      for (const bucket of indirectBuckets.values()) {
        for (const [k, v] of bucket) {
          if (k !== uid && !merged.has(k)) merged.set(k, v);
        }
      }
      setSubordinateUsers(Array.from(merged.values()));
    };

    const syncIndirectListeners = () => {
      const nextParentUids = new Set<string>();
      for (const [subUid, subUser] of directMap) {
        if (subUid !== uid && isSupervisorRole(subUser)) {
          nextParentUids.add(subUid);
        }
      }
      for (const [existingUid, unsub] of indirectUnsubs) {
        if (!nextParentUids.has(existingUid)) {
          unsub();
          indirectUnsubs.delete(existingUid);
          indirectBuckets.delete(existingUid);
        }
      }
      for (const parentUid of nextParentUids) {
        if (indirectUnsubs.has(parentUid)) continue;
        const unsub = onSnapshot(
          query(collection(db, 'users'), where('managerId', '==', parentUid)),
          (snap) => {
            const bucket = new Map<string, UserProfile>();
            for (const d of snap.docs) {
              bucket.set(d.id, mapUserProfileDoc(d.id, d.data() as Record<string, unknown>));
            }
            indirectBuckets.set(parentUid, bucket);
            syncMerged();
          },
          () => {
            indirectBuckets.delete(parentUid);
            syncMerged();
          }
        );
        indirectUnsubs.set(parentUid, unsub);
      }
    };

    const unsubDirect = onSnapshot(
      query(collection(db, 'users'), where('managerId', '==', uid)),
      (snap) => {
        directMap.clear();
        for (const d of snap.docs) {
          directMap.set(d.id, mapUserProfileDoc(d.id, d.data() as Record<string, unknown>));
        }
        syncIndirectListeners();
        syncMerged();
      },
      () => {
        directMap.clear();
        syncIndirectListeners();
        syncMerged();
      }
    );

    const unsubChain = onSnapshot(
      query(collection(db, 'users'), where('supervisorIds', 'array-contains', uid)),
      (snap) => {
        chainMap.clear();
        for (const d of snap.docs) {
          chainMap.set(d.id, mapUserProfileDoc(d.id, d.data() as Record<string, unknown>));
        }
        syncMerged();
      },
      () => {
        chainMap.clear();
        syncMerged();
      }
    );

    return () => {
      unsubDirect();
      unsubChain();
      for (const unsub of indirectUnsubs.values()) {
        unsub();
      }
    };
  }, [authReady, authUser, bootstrapReady, profile?.uid, isBlocked, isAdmin]);

  const accessibleUsers = useMemo(
    () => getAccessibleUsers(profile, isAdmin ? allUsers : subordinateUsers, isAdmin),
    [profile, isAdmin, allUsers, subordinateUsers]
  );

  const accessibleUidSet = useMemo(
    () => new Set(accessibleUsers.map((u) => u.uid)),
    [accessibleUsers]
  );

  const nonAdminMemberKey = useMemo(() => {
    if (isAdmin) return '';
    return accessibleUsers
      .map((u) => u.uid)
      .sort()
      .join(',');
  }, [isAdmin, accessibleUsers]);

  // 3c. Real-time workspace collection listeners (suspended immediately if user is blocked)
  useEffect(() => {
    if (!authReady || !authUser || !bootstrapReady || !profile || isBlocked) {
      if (isBlocked) {
        setAllUsers([]);
        setSubordinateUsers([]);
        setUserInvites([]);
        setHqs([]);
        setRoutes([]);
        setOwnerDealers([]);
        setRouteMappedDealers([]);
        setVisits([]);
        setFollowUps([]);
        setAuditLogs([]);
        setNotifications([]);
        notificationsInitializedRef.current = false;
        seenNotificationIdsRef.current.clear();
      }
      return;
    }

    const uid = authUser.uid;
    const memberUids = isAdmin
      ? []
      : Array.from(
          new Set(
            [uid, ...(nonAdminMemberKey ? nonAdminMemberKey.split(',') : [])].filter(
              Boolean
            )
          )
        );

    const onErr = (op: OperationType, path: string) => (err: unknown) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        setFatalError(wrapped as Error);
      }
    };

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'workspace'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          setHasSettingsDoc(true);
          const rawGoal = Number(data.dailyVisitGoal);
          if (
            Number.isInteger(rawGoal) &&
            rawGoal >= DAILY_VISIT_GOAL_LIMITS.min &&
            rawGoal <= DAILY_VISIT_GOAL_LIMITS.max
          ) {
            setDailyVisitGoal(rawGoal);
          }
          setEodSyncConfig(sanitizeEodAutoSyncConfig(data));
          setMonthlyArchiveConfig(sanitizeMonthlyArchiveConfig(data));
        } else {
          setHasSettingsDoc(false);
          setDailyVisitGoal(DEFAULT_DAILY_VISIT_GOAL);
          setEodSyncConfig(DEFAULT_EOD_AUTO_SYNC_CONFIG);
          setMonthlyArchiveConfig(DEFAULT_MONTHLY_ARCHIVE_CONFIG);
        }
      },
      onErr(OperationType.GET, 'settings/workspace')
    );

    const unsubUsers = isAdmin
      ? onSnapshot(
          collection(db, 'users'),
          (snap) => {
            setAllUsers(
              snap.docs.map((d) =>
                mapUserProfileDoc(d.id, d.data() as Record<string, unknown>)
              )
            );
          },
          onErr(OperationType.LIST, 'users')
        )
      : () => {};

    const unsubInvites = isAdmin
      ? onSnapshot(
          collection(db, 'userInvites'),
          (snap) => {
            setUserInvites(
              snap.docs.map((d) => {
                const data = d.data();
                return {
                  id: d.id,
                  email: String(data.email ?? ''),
                  displayName: String(data.displayName ?? ''),
                  hqId: String(data.hqId ?? ''),
                  hqName: String(data.hqName ?? ''),
                  role: isValidUserRole(data.role) ? (data.role as UserRole) : 'MR',
                  status: data.status === 'blocked' ? 'blocked' : 'active',
                  managerId: String(data.managerId ?? ''),
                  managerName: String(data.managerName ?? ''),
                  supervisorIds: Array.isArray(data.supervisorIds)
                    ? data.supervisorIds.map(String).slice(0, 5)
                    : [],
                  invitedBy: String(data.invitedBy ?? ''),
                };
              })
            );
          },
          onErr(OperationType.LIST, 'userInvites')
        )
      : () => {};

    const hqQuery = isAdmin
      ? collection(db, 'hqs')
      : query(collection(db, 'hqs'), where('ownerId', '==', uid));
    const unsubHqs = onSnapshot(
      hqQuery,
      (snap) => {
        setHqs(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              code: String(data.code ?? ''),
              name: String(data.name ?? ''),
              city: String(data.city ?? ''),
              state: String(data.state ?? ''),
              address: String(data.address ?? ''),
              ownerId: String(data.ownerId ?? ''),
            };
          })
        );
      },
      onErr(OperationType.LIST, 'hqs')
    );

    const mapRouteDoc = (id: string, data: Record<string, unknown>): Route => ({
      id,
      code: String(data.code ?? ''),
      name: String(data.name ?? ''),
      hqId: String(data.hqId ?? ''),
      hqName: String(data.hqName ?? ''),
      assignedUserId: String(data.assignedUserId ?? ''),
      assignedUserName: String(data.assignedUserName ?? ''),
      visitDay: String(data.visitDay ?? 'Flexible'),
      status: data.status === 'Paused' ? 'Paused' : 'Active',
      ownerId: String(data.ownerId ?? ''),
    });

    const mapVisitDoc = (id: string, data: Record<string, unknown>): Visit => ({
      id,
      dealerId: String(data.dealerId ?? ''),
      routeId: String(data.routeId ?? ''),
      hqId: String(data.hqId ?? ''),
      date: String(data.date ?? todayIso),
      scheduledTime: String(data.scheduledTime ?? '09:00'),
      purpose: data.purpose as Visit['purpose'],
      status: data.status as Visit['status'],
      checkInTime: String(data.checkInTime ?? ''),
      checkOutTime: String(data.checkOutTime ?? ''),
      orderValue: Number(data.orderValue ?? 0),
      orderItems: sanitizeVisitOrderItems(data.orderItems),
      discountType: data.discountType === 'amount' ? 'amount' : 'percent',
      discountPercent:
        typeof data.discountPercent === 'number' && Number.isFinite(data.discountPercent)
          ? data.discountPercent
          : 0,
      discountAmount:
        typeof data.discountAmount === 'number' && Number.isFinite(data.discountAmount)
          ? data.discountAmount
          : 0,
      dispatchDate:
        typeof data.dispatchDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.dispatchDate)
          ? data.dispatchDate
          : '',
      dispatchStatus: normalizeDispatchStatus(data.dispatchStatus),
      notes: String(data.notes ?? ''),
      outcome: String(data.outcome ?? ''),
      ownerId: String(data.ownerId ?? ''),
    });

    const mapFollowUpDoc = (id: string, data: Record<string, unknown>): FollowUp => ({
      id,
      dealerId: String(data.dealerId ?? ''),
      visitId: String(data.visitId ?? ''),
      title: String(data.title ?? ''),
      dueDate: String(data.dueDate ?? todayIso),
      priority: data.priority === 'High' ? 'High' : 'Normal',
      completed: Boolean(data.completed),
      completedDate: String(data.completedDate ?? ''),
      ownerId: String(data.ownerId ?? ''),
    });

    const subscribePerMember = <T extends { id: string }>(
      colName: string,
      fieldName: string,
      mapper: (id: string, data: Record<string, unknown>) => T,
      onMerged: (items: T[]) => void,
      onOwnLoaded?: () => void
    ): (() => void) => {
      const buckets = new Map<string, T[]>();
      const unsubs: Array<() => void> = [];
      const flush = () => {
        const deduped = new Map<string, T>();
        for (const list of buckets.values()) {
          for (const item of list) {
            deduped.set(item.id, item);
          }
        }
        onMerged(Array.from(deduped.values()));
      };
      for (const memberUid of memberUids) {
        const unsub = onSnapshot(
          query(collection(db, colName), where(fieldName, '==', memberUid)),
          (snap) => {
            buckets.set(
              memberUid,
              snap.docs.map((d) => mapper(d.id, d.data() as Record<string, unknown>))
            );
            flush();
            if (memberUid === uid && onOwnLoaded) {
              onOwnLoaded();
            }
          },
          memberUid === uid
            ? onErr(OperationType.LIST, colName)
            : () => {
                buckets.delete(memberUid);
                flush();
              }
        );
        unsubs.push(unsub);
      }
      return () => {
        for (const u of unsubs) u();
      };
    };

    const subscribeRoutesForMembers = (): (() => void) => {
      const buckets = new Map<string, Route[]>();
      const unsubs: Array<() => void> = [];
      let assignedLoaded = false;
      let ownedLoaded = false;
      const flush = () => {
        const deduped = new Map<string, Route>();
        for (const list of buckets.values()) {
          for (const item of list) {
            deduped.set(item.id, item);
          }
        }
        setRoutes(Array.from(deduped.values()));
      };
      for (const memberUid of memberUids) {
        const assignedKey = `assigned:${memberUid}`;
        const ownerKey = `owner:${memberUid}`;
        unsubs.push(
          onSnapshot(
            query(collection(db, 'routes'), where('assignedUserId', '==', memberUid)),
            (snap) => {
              buckets.set(
                assignedKey,
                snap.docs.map((d) =>
                  mapRouteDoc(d.id, d.data() as Record<string, unknown>)
                )
              );
              flush();
              if (memberUid === uid) {
                assignedLoaded = true;
                if (assignedLoaded && ownedLoaded) setRoutesLoaded(true);
              }
            },
            memberUid === uid
              ? onErr(OperationType.LIST, 'routes')
              : () => {
                  buckets.delete(assignedKey);
                  flush();
                }
          )
        );
        unsubs.push(
          onSnapshot(
            query(collection(db, 'routes'), where('ownerId', '==', memberUid)),
            (snap) => {
              buckets.set(
                ownerKey,
                snap.docs.map((d) =>
                  mapRouteDoc(d.id, d.data() as Record<string, unknown>)
                )
              );
              flush();
              if (memberUid === uid) {
                ownedLoaded = true;
                if (assignedLoaded && ownedLoaded) setRoutesLoaded(true);
              }
            },
            memberUid === uid
              ? () => {
                  ownedLoaded = true;
                  if (assignedLoaded && ownedLoaded) setRoutesLoaded(true);
                }
              : () => {
                  buckets.delete(ownerKey);
                  flush();
                }
          )
        );
      }
      return () => {
        for (const u of unsubs) u();
      };
    };

    const unsubRoutes = isAdmin
      ? onSnapshot(
          collection(db, 'routes'),
          (snap) => {
            setRoutes(
              snap.docs.map((d) =>
                mapRouteDoc(d.id, d.data() as Record<string, unknown>)
              )
            );
            setRoutesLoaded(true);
          },
          onErr(OperationType.LIST, 'routes')
        )
      : subscribeRoutesForMembers();

    const unsubDealers = isAdmin
      ? onSnapshot(
          collection(db, 'dealers'),
          (snap) => {
            setOwnerDealers(
              snap.docs.map((d) =>
                mapDealerDoc(d.id, d.data() as Record<string, unknown>)
              )
            );
          },
          onErr(OperationType.LIST, 'dealers')
        )
      : subscribePerMember('dealers', 'ownerId', mapDealerDoc, setOwnerDealers);

    const productQuery = isAdmin
      ? query(collection(db, 'products'), limit(500))
      : query(
          collection(db, 'products'),
          where('status', 'in', ['Active', 'Discontinued']),
          limit(500)
        );
    const unsubProducts = onSnapshot(
      productQuery,
      (snap) => {
        setProducts(
          snap.docs.map((d) => {
            const data = d.data();
            const rawCategory = String(data.category ?? 'Other');
            const category: ProductCategory = PRODUCT_CATEGORIES.includes(
              rawCategory as ProductCategory
            )
              ? (rawCategory as ProductCategory)
              : 'Other';
            const rawTradePrice = Number(data.tradePrice ?? 0);
            const rawGstPercent = Number(data.gstPercent ?? 0);
            const tradePrice =
              Number.isFinite(rawTradePrice) && rawTradePrice >= 0 ? rawTradePrice : 0;
            const gstPercent =
              Number.isFinite(rawGstPercent) && rawGstPercent >= 0 && rawGstPercent <= 100
                ? rawGstPercent
                : 0;
            const rawTradePriceWithTax = Number(data.tradePriceWithTax);
            const tradePriceWithTax =
              Number.isFinite(rawTradePriceWithTax) && rawTradePriceWithTax >= 0
                ? rawTradePriceWithTax
                : calculateTradePriceWithTax(tradePrice, gstPercent);
            return {
              id: d.id,
              code: String(data.code ?? ''),
              name: String(data.name ?? ''),
              category,
              packSize: String(data.packSize ?? ''),
              mrp: Number(data.mrp ?? 0),
              tradePrice,
              gstPercent,
              tradePriceWithTax,
              status: data.status === 'Discontinued' ? 'Discontinued' : 'Active',
              notes: String(data.notes ?? ''),
              ownerId: String(data.ownerId ?? ''),
            };
          })
        );
      },
      onErr(OperationType.LIST, 'products')
    );

    const unsubVisits = isAdmin
      ? onSnapshot(
          collection(db, 'visits'),
          (snap) => {
            setVisits(
              snap.docs.map((d) =>
                mapVisitDoc(d.id, d.data() as Record<string, unknown>)
              )
            );
          },
          onErr(OperationType.LIST, 'visits')
        )
      : subscribePerMember('visits', 'ownerId', mapVisitDoc, setVisits);

    const unsubFollowUps = isAdmin
      ? onSnapshot(
          collection(db, 'followUps'),
          (snap) => {
            setFollowUps(
              snap.docs.map((d) =>
                mapFollowUpDoc(d.id, d.data() as Record<string, unknown>)
              )
            );
          },
          onErr(OperationType.LIST, 'followUps')
        )
      : subscribePerMember('followUps', 'ownerId', mapFollowUpDoc, setFollowUps);

    const unsubAuditLogs = isAdmin
      ? onSnapshot(
          query(
            collection(db, 'adminAuditLogs'),
            orderBy('createdAt', 'desc'),
            limit(100)
          ),
          (snap) => {
            setAuditLogs(
              snap.docs.map((d) => {
                const data = d.data();
                return {
                  id: d.id,
                  entityType: data.entityType as AdminAuditEntityType,
                  entityId: String(data.entityId ?? ''),
                  entityName: String(data.entityName ?? ''),
                  action: data.action as AdminAuditAction,
                  summary: String(data.summary ?? ''),
                  changes: Array.isArray(data.changes) ? data.changes.map(String) : [],
                  actorUid: String(data.actorUid ?? ''),
                  actorName: String(data.actorName ?? ''),
                  actorEmail: String(data.actorEmail ?? ''),
                  occurredAtIso: String(data.occurredAtIso ?? ''),
                };
              })
            );
          },
          onErr(OperationType.LIST, 'adminAuditLogs')
        )
      : () => {
          setAuditLogs([]);
        };

    notificationsInitializedRef.current = false;
    seenNotificationIdsRef.current.clear();
    const notificationsQuery = isAdmin
      ? query(
          collection(db, 'notifications'),
          orderBy('createdAt', 'desc'),
          limit(60)
        )
      : query(
          collection(db, 'notifications'),
          where('recipientUid', '==', uid),
          limit(60)
        );
    const unsubNotifications = onSnapshot(
      notificationsQuery,
      (snap) => {
        const mapped: OrderNotification[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const tsObj = data.createdAt as { toMillis?: () => number } | undefined;
          const createdAtIso = String(data.createdAtIso ?? '');
          const createdAtMs =
            tsObj && typeof tsObj.toMillis === 'function'
              ? tsObj.toMillis()
              : createdAtIso
                ? Date.parse(createdAtIso) || 0
                : 0;
          return {
            id: d.id,
            recipientUid: String(data.recipientUid ?? ''),
            eventType: (data.eventType === 'order_assigned'
              ? 'order_assigned'
              : 'order_booked') as OrderNotificationEventType,
            orderSource: (data.orderSource === 'telephonic' ||
            data.orderSource === 'completed'
              ? data.orderSource
              : 'field') as OrderNotificationSource,
            visitId: String(data.visitId ?? ''),
            dealerId: String(data.dealerId ?? ''),
            dealerName: String(data.dealerName ?? 'Dealer'),
            dealerCode: String(data.dealerCode ?? ''),
            routeName: String(data.routeName ?? ''),
            orderDate: String(data.orderDate ?? ''),
            dispatchDate: String(data.dispatchDate ?? ''),
            orderValue: Number(data.orderValue ?? 0),
            itemCount: Number(data.itemCount ?? 0),
            ownerUid: String(data.ownerUid ?? ''),
            ownerName: String(data.ownerName ?? ''),
            actorUid: String(data.actorUid ?? ''),
            actorName: String(data.actorName ?? ''),
            title: String(data.title ?? 'Order booked'),
            message: String(data.message ?? ''),
            read: Boolean(data.read),
            readAtIso: String(data.readAtIso ?? ''),
            createdAtIso,
            createdAtMs,
          };
        });
        const sorted = sortNotificationsNewestFirst(mapped);
        if (notificationsInitializedRef.current) {
          const newlyArrived = sorted.filter(
            (n) => !n.read && !seenNotificationIdsRef.current.has(n.id)
          );
          if (newlyArrived.length > 0) {
            const top = newlyArrived[0];
            setToastMessage(
              newlyArrived.length === 1
                ? `${top.title} — ${top.dealerName} (${formatCurrencyExact(top.orderValue)})`
                : `${newlyArrived.length} new order notifications received.`
            );
          }
        } else {
          notificationsInitializedRef.current = true;
        }
        seenNotificationIdsRef.current = new Set(sorted.map((n) => n.id));
        setNotifications(sorted);
      },
      (err) => {
        console.error('Firestore Error (notifications list):', err);
      }
    );

    return () => {
      unsubSettings();
      unsubUsers();
      unsubInvites();
      unsubHqs();
      unsubRoutes();
      unsubDealers();
      unsubProducts();
      unsubVisits();
      unsubFollowUps();
      unsubAuditLogs();
      unsubNotifications();
    };
  }, [
    authReady,
    authUser,
    bootstrapReady,
    profile?.uid,
    isBlocked,
    isAdmin,
    nonAdminMemberKey,
  ]);

  // 4b. Auto-assign sequential Employee IDs & preserve legacy Email IDs as contactEmail for all current users
  useEffect(() => {
    if (!isAdmin || !authReady || !bootstrapReady || allUsers.length === 0) return;

    const plan = planMissingEmployeeIdBackfill(allUsers);
    if (plan.length === 0) return;

    const pending = plan.filter((item) => {
      const key = `${item.uid}:${item.employeeId}:${item.contactEmail}`;
      return !backfilledUserKeysRef.current.has(key);
    });
    if (pending.length === 0) return;

    for (const item of pending) {
      backfilledUserKeysRef.current.add(
        `${item.uid}:${item.employeeId}:${item.contactEmail}`
      );
    }

    let cancelled = false;
    const runBackfill = async () => {
      try {
        const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
        for (const item of pending) {
          ops.push((batch) => {
            const payload: Record<string, unknown> = {
              updatedAt: serverTimestamp(),
            };
            if (item.needsEmployeeId) {
              payload.employeeId = item.employeeId;
            }
            if (item.needsContactEmail && item.contactEmail) {
              payload.contactEmail = item.contactEmail;
            }
            batch.update(doc(db, 'users', item.uid), payload);
          });
        }
        await commitBatchedUpdates(ops);
        if (!cancelled) {
          const empAssignedCount = pending.filter((p) => p.needsEmployeeId).length;
          if (empAssignedCount > 0) {
            setToastMessage(
              `Auto-assigned Employee IDs for ${empAssignedCount} existing user${
                empAssignedCount === 1 ? '' : 's'
              }.`
            );
          }
        }
      } catch (err) {
        // Release keys so a subsequent refresh can retry if transient
        for (const item of pending) {
          backfilledUserKeysRef.current.delete(
            `${item.uid}:${item.employeeId}:${item.contactEmail}`
          );
        }
        console.error('Employee ID auto-backfill failed:', err);
      }
    };

    void runBackfill();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, authReady, bootstrapReady, allUsers]);

  const accessibleRouteIdsKey = useMemo(() => {
    if (isAdmin) return '';
    return Array.from(new Set(routes.map((r) => r.id)))
      .sort()
      .join(',');
  }, [isAdmin, routes]);

  // 3d. Non-admin route-mapped dealers listener (ensures ZSM/ASM/MR can see & edit dealers
  // mapped to their own or subordinates' routes even if dealer.ownerId was originally Admin)
  useEffect(() => {
    if (
      !authReady ||
      !authUser ||
      !bootstrapReady ||
      !profile ||
      isBlocked ||
      isAdmin ||
      !accessibleRouteIdsKey
    ) {
      setRouteMappedDealers([]);
      return;
    }

    const routeIds = accessibleRouteIdsKey.split(',').filter(Boolean).slice(0, 100);
    if (routeIds.length === 0) {
      setRouteMappedDealers([]);
      return;
    }

    const buckets = new Map<string, Dealer[]>();
    const unsubs: Array<() => void> = [];
    const flush = () => {
      const deduped = new Map<string, Dealer>();
      for (const list of buckets.values()) {
        for (const item of list) {
          deduped.set(item.id, item);
        }
      }
      setRouteMappedDealers(Array.from(deduped.values()));
    };

    for (const routeId of routeIds) {
      const unsub = onSnapshot(
        query(collection(db, 'dealers'), where('routeId', '==', routeId)),
        (snap) => {
          buckets.set(
            routeId,
            snap.docs.map((d) =>
              mapDealerDoc(d.id, d.data() as Record<string, unknown>)
            )
          );
          flush();
        },
        () => {
          buckets.delete(routeId);
          flush();
        }
      );
      unsubs.push(unsub);
    }

    return () => {
      for (const u of unsubs) u();
    };
  }, [
    authReady,
    authUser,
    bootstrapReady,
    profile?.uid,
    isBlocked,
    isAdmin,
    accessibleRouteIdsKey,
  ]);

  const dealers = useMemo(() => {
    if (isAdmin) return ownerDealers;
    const merged = new Map<string, Dealer>();
    for (const d of ownerDealers) {
      merged.set(d.id, d);
    }
    for (const d of routeMappedDealers) {
      if (!merged.has(d.id)) {
        merged.set(d.id, d);
      }
    }
    return Array.from(merged.values());
  }, [isAdmin, ownerDealers, routeMappedDealers]);

  useEffect(() => {
    const handleQuotaExceeded = () => {
      setMapsQuotaExceeded(true);
    };
    window.addEventListener(GMP_QUOTA_EVENT, handleQuotaExceeded);
    return () => window.removeEventListener(GMP_QUOTA_EVENT, handleQuotaExceeded);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVisitModalOpen(false);
        setDealerModalOpen(false);
        setEditingDealer(null);
        setProductModalOpen(false);
        setEditingProduct(null);
        setMappingProductId(null);
        setCompletingVisitId(null);
        setSelectedVisitId(null);
        setSelectedVisitAutoEditOrder(false);
        setSelectedDealerId(null);
        setMonthlySummaryModalOpen(false);
        setMobileNavOpen(false);
        setDailyRouteModalOpen(false);
        setDailyRouteDismissedDate(todayIso);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [todayIso]);

  const workspaceReady =
    authReady && Boolean(authUser) && bootstrapReady && Boolean(profile) && !isBlocked;

  const backNavContextRef = useRef<{
    currentEntry: AppHistoryEntry;
    isAdmin: boolean;
    hasOpenOverlay: boolean;
    closeTopOverlay: () => void;
  }>({
    currentEntry: {
      section: activeSection,
      reportTab: activeReportTab,
      adminTab: adminInitialTab,
    },
    isAdmin,
    hasOpenOverlay: false,
    closeTopOverlay: () => {},
  });

  backNavContextRef.current = {
    currentEntry: {
      section: activeSection,
      reportTab: activeReportTab,
      adminTab: adminInitialTab,
    },
    isAdmin,
    hasOpenOverlay: Boolean(
      logoutConfirmOpen ||
        confirmedOrder !== null ||
        visitModalOpen ||
        dealerModalOpen ||
        productModalOpen ||
        mappingProductId !== null ||
        completingVisitId !== null ||
        monthlySummaryModalOpen ||
        selfProfileModalOpen ||
        dailyRouteModalOpen ||
        selectedVisitId !== null ||
        selectedDealerId !== null ||
        mobileNavOpen
    ),
    closeTopOverlay: () => {
      if (logoutConfirmOpen) {
        setLogoutConfirmOpen(false);
      } else if (confirmedOrder !== null) {
        setConfirmedOrder(null);
      } else if (visitModalOpen) {
        setVisitModalOpen(false);
      } else if (dealerModalOpen) {
        setDealerModalOpen(false);
        setEditingDealer(null);
      } else if (productModalOpen) {
        setProductModalOpen(false);
        setEditingProduct(null);
      } else if (mappingProductId !== null) {
        setMappingProductId(null);
      } else if (completingVisitId !== null) {
        setCompletingVisitId(null);
      } else if (monthlySummaryModalOpen) {
        setMonthlySummaryModalOpen(false);
      } else if (selfProfileModalOpen) {
        setSelfProfileModalOpen(false);
      } else if (dailyRouteModalOpen) {
        setDailyRouteModalOpen(false);
        setDailyRouteDismissedDate(todayIso);
      } else if (selectedVisitId !== null) {
        setSelectedVisitId(null);
        setSelectedVisitAutoEditOrder(false);
      } else if (selectedDealerId !== null) {
        setSelectedDealerId(null);
      } else if (mobileNavOpen) {
        setMobileNavOpen(false);
      }
    },
  };

  // Sync in-app navigation with browser history so mobile Back button navigates to previous pages
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!workspaceReady) {
      historyInitializedRef.current = false;
      historySeqRef.current = 0;
      lastRootBackPressAtRef.current = null;
      setCanGoBack(false);
      return;
    }

    if (!historyInitializedRef.current) {
      const initialEntry: AppHistoryEntry = {
        section: backNavContextRef.current.currentEntry.section,
        reportTab: backNavContextRef.current.currentEntry.reportTab,
        adminTab: backNavContextRef.current.currentEntry.adminTab ?? 'home',
      };
      historyInitializedRef.current = true;
      historySeqRef.current = 1;
      lastCommittedNavRef.current = initialEntry;
      setCanGoBack(false);
      try {
        window.history.replaceState(
          createRootGuardState(initialEntry.reportTab),
          ''
        );
        window.history.pushState(createPageHistoryState(initialEntry, 1), '');
      } catch {
        // Ignore restricted history API environments
      }
    }

    const handlePopState = (event: PopStateEvent) => {
      const ctx = backNavContextRef.current;
      const action = resolvePopStateAction({
        rawState: event.state,
        currentEntry: ctx.currentEntry,
        hasOpenOverlay: ctx.hasOpenOverlay,
        isAdmin: ctx.isAdmin,
        lastRootBackPressAt: lastRootBackPressAtRef.current,
        now: Date.now(),
      });

      if (action.type === 'close-overlay-and-stay') {
        ctx.closeTopOverlay();
        lastRootBackPressAtRef.current = null;
        try {
          window.history.pushState(
            createPageHistoryState(ctx.currentEntry, historySeqRef.current),
            ''
          );
        } catch {
          // Ignore restricted history API environments
        }
        return;
      }

      if (action.type === 'navigate') {
        lastRootBackPressAtRef.current = null;
        lastCommittedNavRef.current = action.entry;
        historySeqRef.current = action.seq;
        setCanGoBack(action.seq > 1);
        setActiveSection(action.entry.section);
        if (action.entry.section === 'reports') {
          setActiveReportTab(action.entry.reportTab);
        }
        if (action.entry.section === 'admin' && action.entry.adminTab) {
          setAdminInitialTab(action.entry.adminTab as AdminTab);
        }
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      if (action.type === 'return-to-overview') {
        lastRootBackPressAtRef.current = null;
        const overviewEntry: AppHistoryEntry = {
          section: 'overview',
          reportTab: ctx.currentEntry.reportTab,
          adminTab: 'home',
        };
        lastCommittedNavRef.current = overviewEntry;
        historySeqRef.current = 1;
        setCanGoBack(false);
        setActiveSection('overview');
        try {
          window.history.pushState(createPageHistoryState(overviewEntry, 1), '');
        } catch {
          // Ignore restricted history API environments
        }
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      if (action.type === 'warn-root-exit') {
        lastRootBackPressAtRef.current = action.timestamp;
        historySeqRef.current = 1;
        setCanGoBack(false);
        setToastMessage('Press Back again to exit app');
        try {
          window.history.pushState(
            createPageHistoryState(ctx.currentEntry, 1),
            ''
          );
        } catch {
          // Ignore restricted history API environments
        }
        return;
      }

      lastRootBackPressAtRef.current = null;
      window.history.back();
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [workspaceReady]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!workspaceReady || !historyInitializedRef.current) return;
    const nextEntry: AppHistoryEntry = {
      section: activeSection,
      reportTab: activeReportTab,
      adminTab: adminInitialTab,
    };
    if (isSameHistoryEntry(lastCommittedNavRef.current, nextEntry)) {
      return;
    }
    lastRootBackPressAtRef.current = null;
    lastCommittedNavRef.current = nextEntry;
    historySeqRef.current += 1;
    setCanGoBack(historySeqRef.current > 1);
    try {
      window.history.pushState(
        createPageHistoryState(nextEntry, historySeqRef.current),
        ''
      );
    } catch {
      // Ignore restricted history API environments
    }
  }, [workspaceReady, activeSection, activeReportTab, adminInitialTab]);

  const mergedHqs = useMemo(() => {
    if (!assignedSharedHq) return hqs;
    return hqs.some((h) => h.id === assignedSharedHq.id)
      ? hqs
      : [assignedSharedHq, ...hqs];
  }, [hqs, assignedSharedHq]);

  const usersPoolById = useMemo(
    () => new Map((isAdmin ? allUsers : accessibleUsers).map((u) => [u.uid, u])),
    [isAdmin, allUsers, accessibleUsers]
  );

  const hasSubordinates = !isAdmin && accessibleUsers.length > 1;
  const effectiveScope =
    isAdmin || hasSubordinates
      ? adminScopeUserId !== 'all' && !accessibleUidSet.has(adminScopeUserId)
        ? 'all'
        : adminScopeUserId
      : 'all';

  const selectableRoutes = useMemo(
    () => getSelectableRoutesForUser(profile, routes, accessibleUsers, isAdmin),
    [profile, routes, accessibleUsers, isAdmin]
  );

  const dealerAssignableRoutes = useMemo(
    () => getDealerAssignableRoutes(profile, routes, accessibleUsers, isAdmin),
    [profile, routes, accessibleUsers, isAdmin]
  );

  const accessibleRouteIdSet = useMemo(
    () => new Set(dealerAssignableRoutes.map((r) => r.id)),
    [dealerAssignableRoutes]
  );

  const scopedRoutes = useMemo(
    () =>
      effectiveScope === 'all'
        ? routes
        : routes.filter(
            (r) => r.ownerId === effectiveScope || r.assignedUserId === effectiveScope
          ),
    [routes, effectiveScope]
  );

  const scopedRouteIdSet = useMemo(
    () => new Set(scopedRoutes.map((r) => r.id)),
    [scopedRoutes]
  );

  const activeDailyRoute = useMemo(
    () => getActiveDailyRoute(profile, selectableRoutes, todayIso),
    [profile, selectableRoutes, todayIso]
  );

  const isFirstLoginDailyRoutePrompt = useMemo(
    () =>
      shouldPromptDailyRouteSelection({
        profile,
        isAdmin,
        routesLoaded,
        routes: selectableRoutes,
        todayIso,
        dismissedForDate: dailyRouteDismissedDate,
      }),
    [profile, isAdmin, routesLoaded, selectableRoutes, todayIso, dailyRouteDismissedDate]
  );

  const scopedDealers = useMemo(() => {
    if (effectiveScope === 'all') return dealers;
    return dealers.filter(
      (d) =>
        d.ownerId === effectiveScope ||
        (Boolean(d.routeId) && scopedRouteIdSet.has(d.routeId))
    );
  }, [dealers, effectiveScope, scopedRouteIdSet]);

  const scopedVisits = useMemo(
    () => filterRecordsByOwner(visits, effectiveScope),
    [visits, effectiveScope]
  );

  const scopedFollowUps = useMemo(
    () => filterRecordsByOwner(followUps, effectiveScope),
    [followUps, effectiveScope]
  );

  const dealersById = useMemo(
    () => new Map(dealers.map((d) => [d.id, d])),
    [dealers]
  );

  const enrichedDealers = useMemo(
    () => enrichDealers(scopedDealers, scopedVisits, scopedFollowUps, todayIso),
    [scopedDealers, scopedVisits, scopedFollowUps, todayIso]
  );

  const todayVisits = useMemo(
    () => scopedVisits.filter((v) => v.date === todayIso && v.status !== 'Cancelled'),
    [scopedVisits, todayIso]
  );

  const todayOrdersCount = useMemo(
    () => todayVisits.filter((v) => isVisitAnOrder(v)).length,
    [todayVisits]
  );

  const hasLegacySample = useMemo(
    () => hasLegacySampleData(hqs, routes, dealers),
    [hqs, routes, dealers]
  );

  const filteredVisits = useMemo(
    () => filterVisits(scopedVisits, dealers, routes, visitFilters),
    [scopedVisits, dealers, routes, visitFilters]
  );

  const filteredDealers = useMemo(
    () => filterDealers(enrichedDealers, dealerFilters),
    [enrichedDealers, dealerFilters]
  );

  const validProductIdSet = useMemo(
    () => new Set(products.map((p) => p.id)),
    [products]
  );

  const adminDealersByProductId = useMemo(
    () => buildProductDealerMap(products, dealers),
    [products, dealers]
  );

  const mappingProduct = useMemo(
    () =>
      mappingProductId
        ? products.find((p) => p.id === mappingProductId) ?? null
        : null,
    [mappingProductId, products]
  );

  const openFollowUps = useMemo(
    () => scopedFollowUps.filter((f) => !f.completed),
    [scopedFollowUps]
  );

  const activeRouteCount = useMemo(
    () => scopedRoutes.filter((r) => r.status === 'Active').length,
    [scopedRoutes]
  );

  const selectedVisit = useMemo(
    () => visits.find((v) => v.id === selectedVisitId) ?? null,
    [visits, selectedVisitId]
  );

  const completingVisit = useMemo(
    () => visits.find((v) => v.id === completingVisitId) ?? null,
    [visits, completingVisitId]
  );

  const selectedDealer = useMemo(
    () => enrichedDealers.find((d) => d.id === selectedDealerId) ?? null,
    [enrichedDealers, selectedDealerId]
  );

  const handleEmployeeSignIn = async (employeeId: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    loginIntentRef.current = 'employee';
    try {
      await signInWithEmployeeId(employeeId, password);
    } catch (err) {
      loginIntentRef.current = null;
      setAuthError(mapEmployeeAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminEmployeeSignIn = async (employeeId: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    loginIntentRef.current = 'admin';
    try {
      await signInWithEmployeeId(employeeId, password);
    } catch (err) {
      loginIntentRef.current = null;
      setAuthError(mapEmployeeAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminGoogleSignIn = async () => {
    setAuthGoogleBusy(true);
    setAuthError(null);
    loginIntentRef.current = 'admin';
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      loginIntentRef.current = null;
      setAuthError(mapEmployeeAuthError(err));
    } finally {
      setAuthGoogleBusy(false);
    }
  };

  const handleAuthorizeSheets = async (): Promise<string | null> => {
    if (!isAdmin) return null;
    const { accessToken } = await signInWithGoogleWorkspace();
    setHasSheetsToken(Boolean(accessToken));
    return accessToken;
  };

  const handleUpdateLinkedSheet = (
    info: SpreadsheetInfo | null,
    syncedAt?: string | null
  ) => {
    if (!isAdmin) return;
    setLinkedSheet(info);
    const nextSynced = syncedAt === undefined ? lastSyncedAt : syncedAt;
    setLastSyncedAt(nextSynced);
    if (!authUser) return;
    const key = `fieldline_linked_sheet_${authUser.uid}`;
    try {
      if (info) {
        window.localStorage.setItem(
          key,
          JSON.stringify({ info, lastSyncedAt: nextSynced })
        );
      } else {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleCommitSheetImport = async (preview: SheetImportPreview) => {
    if (!authUser || !isAdmin) return;
    const existingHqIds = new Set(hqs.map((h) => h.id));
    const existingRouteIds = new Set(routes.map((r) => r.id));
    const existingProductIds = new Set(products.map((p) => p.id));
    const existingDealerIds = new Set(dealers.map((d) => d.id));
    const existingVisitIds = new Set(visits.map((v) => v.id));
    const existingFollowUpIds = new Set(followUps.map((f) => f.id));

    const commitInChunks = async (
      ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
    ) => {
      const CHUNK = 4;
      for (let i = 0; i < ops.length; i += CHUNK) {
        const batch = writeBatch(db);
        for (const fn of ops.slice(i, i + CHUNK)) {
          fn(batch);
        }
        await batch.commit();
      }
    };

    const salespersonIds = new Set(
      allUsers.filter((u) => isSalesperson(u)).map((u) => u.uid)
    );
    const importableHqs = isAdmin ? preview.hqs : [];
    const importableRoutes = isAdmin
      ? preview.routes.filter((rt) => salespersonIds.has(rt.assignedUserId))
      : [];
    const importableProducts = isAdmin ? preview.products : [];

    try {
      if (importableHqs.length > 0) {
        await commitInChunks(
          importableHqs.map((hq) => (batch) => {
            const ref = doc(db, 'hqs', hq.id);
            if (existingHqIds.has(hq.id)) {
              batch.update(ref, {
                code: hq.code,
                name: hq.name,
                city: hq.city,
                state: hq.state,
                address: hq.address,
                ownerId: hq.ownerId,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(ref, {
                code: hq.code,
                name: hq.name,
                city: hq.city,
                state: hq.state,
                address: hq.address,
                ownerId: hq.ownerId,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          })
        );
      }

      if (importableRoutes.length > 0) {
        await commitInChunks(
          importableRoutes.map((rt) => (batch) => {
            const ref = doc(db, 'routes', rt.id);
            if (existingRouteIds.has(rt.id)) {
              batch.update(ref, {
                code: rt.code,
                name: rt.name,
                hqId: rt.hqId,
                hqName: rt.hqName,
                assignedUserId: rt.assignedUserId,
                assignedUserName: rt.assignedUserName,
                visitDay: rt.visitDay,
                status: rt.status,
                ownerId: rt.assignedUserId,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(ref, {
                code: rt.code,
                name: rt.name,
                hqId: rt.hqId,
                hqName: rt.hqName,
                assignedUserId: rt.assignedUserId,
                assignedUserName: rt.assignedUserName,
                visitDay: rt.visitDay,
                status: rt.status,
                ownerId: rt.assignedUserId,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          })
        );
      }

      if (importableProducts.length > 0) {
        await commitInChunks(
          importableProducts.map((prod) => (batch) => {
            const ref = doc(db, 'products', prod.id);
            const pricing = sanitizeProductPricing(prod.tradePrice, prod.gstPercent);
            if (existingProductIds.has(prod.id)) {
              batch.update(ref, {
                code: prod.code,
                name: prod.name,
                category: prod.category,
                packSize: prod.packSize,
                mrp: prod.mrp,
                tradePrice: pricing.tradePrice,
                gstPercent: pricing.gstPercent,
                tradePriceWithTax: pricing.tradePriceWithTax,
                status: prod.status,
                notes: prod.notes,
                ownerId: prod.ownerId,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(ref, {
                code: prod.code,
                name: prod.name,
                category: prod.category,
                packSize: prod.packSize,
                mrp: prod.mrp,
                tradePrice: pricing.tradePrice,
                gstPercent: pricing.gstPercent,
                tradePriceWithTax: pricing.tradePriceWithTax,
                status: prod.status,
                notes: prod.notes,
                ownerId: prod.ownerId,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          })
        );
      }

      await commitInChunks(
        preview.dealers.map((dlr) => (batch) => {
          const ref = doc(db, 'dealers', dlr.id);
          const validGps = hasValidGpsCoords(dlr.latitude, dlr.longitude);
          const latitude = validGps ? (dlr.latitude as number) : null;
          const longitude = validGps ? (dlr.longitude as number) : null;
          const productIds = Array.isArray(dlr.productIds) ? dlr.productIds : [];
          if (existingDealerIds.has(dlr.id)) {
            batch.update(ref, {
              name: dlr.name,
              contactName: dlr.contactName,
              phone: dlr.phone,
              email: dlr.email,
              city: dlr.city,
              address: dlr.address,
              latitude,
              longitude,
              routeId: dlr.routeId,
              routeName: dlr.routeName,
              hqId: dlr.hqId,
              hqName: dlr.hqName,
              tier: dlr.tier,
              creditStatus: dlr.creditStatus,
              visitCadenceDays: dlr.visitCadenceDays,
              productIds,
              notes: dlr.notes,
              ...(isAdmin ? { ownerId: dlr.ownerId } : {}),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, {
              code: dlr.code,
              name: dlr.name,
              contactName: dlr.contactName,
              phone: dlr.phone,
              email: dlr.email,
              city: dlr.city,
              address: dlr.address,
              latitude,
              longitude,
              routeId: dlr.routeId,
              routeName: dlr.routeName,
              hqId: dlr.hqId,
              hqName: dlr.hqName,
              tier: dlr.tier,
              creditStatus: dlr.creditStatus,
              visitCadenceDays: dlr.visitCadenceDays,
              productIds,
              notes: dlr.notes,
              ownerId: isAdmin ? dlr.ownerId : authUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        })
      );

      const visitOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const vis of preview.visits) {
        const ref = doc(db, 'visits', vis.id);
        const orderItems = Array.isArray(vis.orderItems) ? vis.orderItems : [];
        if (existingVisitIds.has(vis.id)) {
          if (isAdmin) {
            visitOps.push((batch) => {
              batch.update(ref, {
                routeId: vis.routeId,
                hqId: vis.hqId,
                date: vis.date,
                scheduledTime: vis.scheduledTime,
                purpose: vis.purpose,
                status: vis.status,
                checkInTime: vis.checkInTime,
                checkOutTime: vis.checkOutTime,
                orderValue: vis.orderValue,
                orderItems,
                discountType: vis.discountType === 'amount' ? 'amount' : 'percent',
                discountPercent: vis.discountPercent ?? 0,
                discountAmount: vis.discountAmount ?? 0,
                outcome: vis.outcome,
                notes: vis.notes,
                ownerId: vis.ownerId,
                updatedAt: serverTimestamp(),
              });
            });
          }
        } else {
          visitOps.push((batch) => {
            batch.set(ref, {
              dealerId: vis.dealerId,
              routeId: vis.routeId,
              hqId: vis.hqId,
              date: vis.date,
              scheduledTime: vis.scheduledTime,
              purpose: vis.purpose,
              status: vis.status,
              checkInTime: vis.checkInTime,
              checkOutTime: vis.checkOutTime,
              orderValue: vis.orderValue,
              orderItems,
              discountType: vis.discountType === 'amount' ? 'amount' : 'percent',
              discountPercent: vis.discountPercent ?? 0,
              discountAmount: vis.discountAmount ?? 0,
              outcome: vis.outcome,
              notes: vis.notes,
              ownerId: isAdmin ? vis.ownerId : authUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
        }
      }
      await commitInChunks(visitOps);

      await commitInChunks(
        preview.followUps.map((fu) => (batch) => {
          const ref = doc(db, 'followUps', fu.id);
          if (existingFollowUpIds.has(fu.id)) {
            batch.update(ref, {
              completed: fu.completed,
              completedDate: fu.completedDate,
              ...(isAdmin
                ? {
                    title: fu.title,
                    dueDate: fu.dueDate,
                    priority: fu.priority,
                    ownerId: fu.ownerId,
                  }
                : {}),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(ref, {
              dealerId: fu.dealerId,
              visitId: fu.visitId,
              title: fu.title,
              dueDate: fu.dueDate,
              priority: fu.priority,
              completed: fu.completed,
              completedDate: fu.completedDate,
              ownerId: isAdmin ? fu.ownerId : authUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        })
      );

      const importedCount =
        importableHqs.length +
        importableRoutes.length +
        importableProducts.length +
        preview.dealers.length +
        preview.visits.length +
        preview.followUps.length;
      setToastMessage(`Imported ${importedCount} validated records from Google Sheets.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'sheets-import');
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      clearWorkspaceAccessToken();
      setHasSheetsToken(false);
      setLogoutConfirmOpen(false);
      setMobileNavOpen(false);
      setSelectedVisitId(null);
      setSelectedDealerId(null);
      setMonthlySummaryModalOpen(false);
      setDailyRouteModalOpen(false);
      setConfirmedOrder(null);
      setAdminScopeUserId('all');
      await signOut(auth);
      setActiveSection('overview');
    } catch (err) {
      console.error('Sign out failed:', err);
      setToastMessage('Unable to log out right now. Please try again.');
    } finally {
      setSigningOut(false);
    }
  };

  useEffect(() => {
    if (!logoutConfirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !signingOut) {
        setLogoutConfirmOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [logoutConfirmOpen, signingOut]);

  const openNewVisitModal = (dealerId?: string) => {
    setVisitModalMode('visit');
    setVisitModalDealerId(dealerId);
    setVisitModalOpen(true);
  };

  const openTelephonicOrderModal = (dealerId?: string) => {
    setVisitModalMode('telephonic');
    setVisitModalDealerId(dealerId);
    setVisitModalOpen(true);
  };

  const openNewDealerModal = () => {
    setEditingDealer(null);
    setDealerModalOpen(true);
  };

  const openEditDealerModal = (dealer: Dealer) => {
    setEditingDealer(dealer);
    setDealerModalOpen(true);
  };

  const commitBatchedUpdates = async (
    ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
  ) => {
    const CHUNK = 150;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const fn of ops.slice(i, i + CHUNK)) {
        fn(batch);
      }
      await batch.commit();
    }
  };

  const recordAdminAuditLog = async (entry: {
    entityType: AdminAuditEntityType;
    entityId: string;
    entityName: string;
    action: AdminAuditAction;
    summary: string;
    changes: string[];
  }) => {
    if (!isAdmin || !authUser) return;
    const logId = makeDocId('log');
    const safeEntityId =
      entry.entityId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'workspace';
    const safeEntityName =
      sanitizeText(entry.entityName, AUDIT_LIMITS.entityName) || 'Workspace Record';
    const safeSummary =
      sanitizeText(entry.summary, AUDIT_LIMITS.summary) || 'Updated record';
    const safeChanges = entry.changes
      .map((item) => sanitizeText(item, AUDIT_LIMITS.changeItem))
      .filter((item) => item.length > 0)
      .slice(0, AUDIT_LIMITS.maxChanges);
    const actorName =
      sanitizeText(
        profile?.displayName ||
          getDisplayEmployeeId(profile) ||
          authEmailToEmployeeId(authUser.email) ||
          'Admin',
        FIELD_LIMITS.name
      ) || 'Admin';
    const actorEmail = sanitizeText(
      getDisplayEmployeeId(profile) ||
        profile?.email ||
        authUser.email ||
        'ADMIN',
      FIELD_LIMITS.email
    );

    try {
      await setDoc(doc(db, 'adminAuditLogs', logId), {
        entityType: entry.entityType,
        entityId: safeEntityId,
        entityName: safeEntityName,
        action: entry.action,
        summary: safeSummary,
        changes: safeChanges,
        actorUid: authUser.uid,
        actorName,
        actorEmail: actorEmail.length >= 3 ? actorEmail : 'admin@fieldline.app',
        occurredAtIso: new Date().toISOString(),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `adminAuditLogs/${logId}`);
    }
  };

  const roleLabel = (role: UserRole) => formatRoleLabel(role);
  const statusLabel = (status: UserStatus) =>
    status === 'blocked' ? 'Blocked' : 'Active';

  const resolveValidatedManager = (
    targetUid: string | undefined,
    targetRole: UserRole,
    requestedManagerId: string,
    usersPool: UserProfile[]
  ): { managerId: string; managerName: string } => {
    if (!isFieldRole({ role: targetRole }) || !requestedManagerId) {
      return { managerId: '', managerName: '' };
    }
    const eligible = getEligibleManagers(usersPool, targetRole, targetUid);
    const matched = eligible.find((u) => u.uid === requestedManagerId);
    if (!matched) {
      return { managerId: '', managerName: '' };
    }
    return {
      managerId: matched.uid,
      managerName: sanitizeText(matched.displayName, FIELD_LIMITS.name),
    };
  };

  const appendHierarchyCascadeOps = (
    ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
    projectedUsers: UserProfile[],
    alreadyWrittenUids: Set<string>,
    renamedUid?: { uid: string; nextName: string }
  ) => {
    // Clear any broken manager pointers (e.g. manager deleted or demoted below subordinate)
    const clearedManagerUids = new Set<string>();
    const sanitizedUsers = projectedUsers.map((u) => {
      if (!u.managerId) return u;
      if (!isFieldRole(u)) {
        clearedManagerUids.add(u.uid);
        return { ...u, managerId: '', managerName: '' };
      }
      const eligible = getEligibleManagers(projectedUsers, u.role, u.uid);
      const mgr = eligible.find((m) => m.uid === u.managerId);
      if (!mgr) {
        clearedManagerUids.add(u.uid);
        return { ...u, managerId: '', managerName: '' };
      }
      if (renamedUid && mgr.uid === renamedUid.uid && u.managerName !== renamedUid.nextName) {
        clearedManagerUids.add(u.uid);
        return { ...u, managerName: renamedUid.nextName };
      }
      return u;
    });

    const supervisorUpdatesList = computeCascadeSupervisorUpdates(sanitizedUsers);
    const supervisorUpdatesByUid = new Map(
      supervisorUpdatesList.map((entry) => [entry.uid, entry.supervisorIds])
    );
    const touchedUids = new Set<string>([
      ...Array.from(clearedManagerUids),
      ...Array.from(supervisorUpdatesByUid.keys()),
    ]);

    for (const uid of touchedUids) {
      if (alreadyWrittenUids.has(uid)) continue;
      const u = sanitizedUsers.find((item) => item.uid === uid);
      if (!u) continue;
      const nextSups = supervisorUpdatesByUid.get(uid) ?? u.supervisorIds ?? [];
      ops.push((batch) => {
        batch.update(doc(db, 'users', uid), {
          managerId: u.managerId ?? '',
          managerName: sanitizeText(u.managerName ?? '', FIELD_LIMITS.name),
          supervisorIds: nextSups,
          updatedAt: serverTimestamp(),
        });
      });
      const inv = userInvites.find(
        (item) => normalizeEmail(item.email) === normalizeEmail(u.email)
      );
      if (inv) {
        ops.push((batch) => {
          batch.update(doc(db, 'userInvites', inv.id), {
            managerId: u.managerId ?? '',
            managerName: sanitizeText(u.managerName ?? '', FIELD_LIMITS.name),
            supervisorIds: nextSups,
            updatedAt: serverTimestamp(),
          });
        });
      }
    }

    // Keep pending invites whose manager changed/removed in sync
    const activeEmails = new Set(sanitizedUsers.map((u) => normalizeEmail(u.email)));
    for (const inv of userInvites) {
      if (activeEmails.has(normalizeEmail(inv.email))) continue;
      if (!inv.managerId) continue;
      const resolved = resolveValidatedManager(
        undefined,
        inv.role,
        inv.managerId,
        sanitizedUsers
      );
      const nextSups = resolved.managerId
        ? computeSupervisorIds(null, resolved.managerId, sanitizedUsers)
        : [];
      const prevSups = inv.supervisorIds ?? [];
      const supsChanged =
        nextSups.length !== prevSups.length ||
        nextSups.some((id, idx) => id !== prevSups[idx]);
      if (
        resolved.managerId !== inv.managerId ||
        resolved.managerName !== (inv.managerName ?? '') ||
        supsChanged
      ) {
        ops.push((batch) => {
          batch.update(doc(db, 'userInvites', inv.id), {
            managerId: resolved.managerId,
            managerName: resolved.managerName,
            supervisorIds: nextSups,
            updatedAt: serverTimestamp(),
          });
        });
      }
    }
  };

  const handleAdminEditUser = async (
    targetUser: UserProfile,
    input: UserEditFormInput
  ) => {
    if (!isAdmin) return;
    const isLocked =
      targetUser.uid === authUser?.uid ||
      Boolean(primaryAdminUid && targetUser.uid === primaryAdminUid);
    const nextName = sanitizeText(input.displayName, FIELD_LIMITS.name);
    const nextMobile = normalizeMobileInput(
      input.mobile !== undefined ? input.mobile : targetUser.mobile ?? ''
    );
    const prevContactEmail = getDisplayContactEmail(targetUser);
    const nextContactEmail = normalizeContactEmail(
      input.contactEmail !== undefined ? input.contactEmail : prevContactEmail
    );
    const nextRole: UserRole =
      isLocked || !isValidUserRole(input.role) ? targetUser.role : input.role;
    const nextIsField = isFieldRole({ role: nextRole });
    const currentStatus: UserStatus = isUserBlocked(targetUser) ? 'blocked' : 'active';
    const nextStatus: UserStatus = isLocked ? currentStatus : input.status;
    const nextHq =
      nextIsField && input.hqId
        ? hqs.find((h) => h.id === input.hqId)
        : undefined;
    const nextHqId = nextIsField ? nextHq?.id ?? '' : '';
    const nextHqName = nextIsField
      ? sanitizeText(nextHq?.name ?? '', FIELD_LIMITS.name)
      : '';

    const requestedManagerId =
      input.managerId !== undefined ? input.managerId : targetUser.managerId ?? '';
    const validatedMgr = resolveValidatedManager(
      targetUser.uid,
      nextRole,
      requestedManagerId,
      allUsers
    );
    const nextSupervisorIds = validatedMgr.managerId
      ? computeSupervisorIds(targetUser.uid, validatedMgr.managerId, allUsers)
      : [];

    const diff = buildFieldChangeEntries([
      { label: 'Name', before: targetUser.displayName, after: nextName },
      {
        label: 'Mobile',
        before: targetUser.mobile || 'Not set',
        after: nextMobile || 'Not set',
      },
      {
        label: 'Email ID',
        before: prevContactEmail || 'Not set',
        after: nextContactEmail || 'Not set',
      },
      { label: 'Role', before: roleLabel(targetUser.role), after: roleLabel(nextRole) },
      { label: 'HQ', before: targetUser.hqName, after: nextHqName },
      {
        label: 'Reports To',
        before: targetUser.managerName || 'None',
        after: validatedMgr.managerName || 'None',
      },
      {
        label: 'Status',
        before: statusLabel(currentStatus),
        after: statusLabel(nextStatus),
      },
    ]);

    if (diff.changes.length === 0) {
      setToastMessage('No changes to save.');
      return;
    }

    const path = `users/${targetUser.uid}`;
    try {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (batch) => {
          batch.update(doc(db, 'users', targetUser.uid), {
            displayName: nextName,
            mobile: nextMobile,
            contactEmail: nextContactEmail,
            role: nextRole,
            hqId: nextHqId,
            hqName: nextHqName,
            managerId: validatedMgr.managerId,
            managerName: validatedMgr.managerName,
            supervisorIds: nextSupervisorIds,
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
        },
      ];

      const matchingInvite = userInvites.find(
        (inv) => normalizeEmail(inv.email) === normalizeEmail(targetUser.email)
      );
      if (matchingInvite) {
        ops.push((batch) => {
          batch.update(doc(db, 'userInvites', matchingInvite.id), {
            displayName: nextName,
            role: nextRole,
            hqId: nextHqId,
            hqName: nextHqName,
            managerId: validatedMgr.managerId,
            managerName: validatedMgr.managerName,
            supervisorIds: nextSupervisorIds,
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
        });
      }

      if (nextName !== targetUser.displayName) {
        const assignedRoutes = routes.filter(
          (r) => r.assignedUserId === targetUser.uid
        );
        for (const rt of assignedRoutes) {
          ops.push((batch) => {
            batch.update(doc(db, 'routes', rt.id), {
              assignedUserName: nextName,
              updatedAt: serverTimestamp(),
            });
          });
        }
      }

      const projectedUsers = allUsers.map((u) =>
        u.uid === targetUser.uid
          ? {
              ...u,
              displayName: nextName,
              role: nextRole,
              hqId: nextHqId,
              hqName: nextHqName,
              managerId: validatedMgr.managerId,
              managerName: validatedMgr.managerName,
              supervisorIds: nextSupervisorIds,
              status: nextStatus,
            }
          : u
      );
      appendHierarchyCascadeOps(
        ops,
        projectedUsers,
        new Set([targetUser.uid]),
        nextName !== targetUser.displayName
          ? { uid: targetUser.uid, nextName }
          : undefined
      );

      await commitBatchedUpdates(ops);
      await recordAdminAuditLog({
        entityType: 'user',
        entityId: targetUser.uid,
        entityName: nextName,
        action:
          currentStatus !== nextStatus
            ? nextStatus === 'blocked'
              ? 'block'
              : 'unblock'
            : 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(`Updated ${nextName} (${formatRoleBadge(nextRole)}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminEditInvite = async (
    invite: UserInvite,
    input: UserEditFormInput
  ) => {
    if (!isAdmin) return;
    const nextName = sanitizeText(input.displayName, FIELD_LIMITS.name);
    const nextRole: UserRole = !isValidUserRole(input.role)
      ? invite.role
      : input.role;
    const nextIsField = isFieldRole({ role: nextRole });
    const currentStatus: UserStatus = isUserBlocked(invite) ? 'blocked' : 'active';
    const nextStatus: UserStatus = input.status;
    const nextHq =
      nextIsField && input.hqId
        ? hqs.find((h) => h.id === input.hqId)
        : undefined;
    const nextHqId = nextIsField ? nextHq?.id ?? '' : '';
    const nextHqName = nextIsField
      ? sanitizeText(nextHq?.name ?? '', FIELD_LIMITS.name)
      : '';
    const requestedManagerId =
      input.managerId !== undefined ? input.managerId : invite.managerId ?? '';
    const validatedMgr = resolveValidatedManager(
      undefined,
      nextRole,
      requestedManagerId,
      allUsers
    );
    const nextSupervisorIds = validatedMgr.managerId
      ? computeSupervisorIds(null, validatedMgr.managerId, allUsers)
      : [];

    const diff = buildFieldChangeEntries([
      { label: 'Name', before: invite.displayName, after: nextName },
      { label: 'Role', before: roleLabel(invite.role), after: roleLabel(nextRole) },
      { label: 'HQ', before: invite.hqName, after: nextHqName },
      {
        label: 'Reports To',
        before: invite.managerName || 'None',
        after: validatedMgr.managerName || 'None',
      },
      {
        label: 'Status',
        before: statusLabel(currentStatus),
        after: statusLabel(nextStatus),
      },
    ]);

    if (diff.changes.length === 0) {
      setToastMessage('No changes to save.');
      return;
    }

    const path = `userInvites/${invite.id}`;
    try {
      await updateDoc(doc(db, 'userInvites', invite.id), {
        displayName: nextName,
        role: nextRole,
        hqId: nextHqId,
        hqName: nextHqName,
        managerId: validatedMgr.managerId,
        managerName: validatedMgr.managerName,
        supervisorIds: nextSupervisorIds,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await recordAdminAuditLog({
        entityType: 'invite',
        entityId: invite.id,
        entityName: nextName,
        action:
          currentStatus !== nextStatus
            ? nextStatus === 'blocked'
              ? 'block'
              : 'unblock'
            : 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(`Updated invited user ${nextName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminEditHQ = async (hq: HQ, input: HQFormInput) => {
    if (!isAdmin) return;
    const nextCode = sanitizeText(input.code.toUpperCase(), FIELD_LIMITS.code);
    const nextName = sanitizeText(input.name, FIELD_LIMITS.name);
    const nextCity = sanitizeText(input.city, FIELD_LIMITS.city);
    const nextState = sanitizeText(input.state, FIELD_LIMITS.state);
    const nextAddress = sanitizeText(input.address, FIELD_LIMITS.address);

    const diff = buildFieldChangeEntries([
      { label: 'Code', before: hq.code, after: nextCode },
      { label: 'Name', before: hq.name, after: nextName },
      { label: 'City', before: hq.city, after: nextCity },
      { label: 'State', before: hq.state, after: nextState },
      { label: 'Address', before: hq.address, after: nextAddress },
    ]);

    if (diff.changes.length === 0) {
      setToastMessage('No changes to save.');
      return;
    }

    const path = `hqs/${hq.id}`;
    try {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (batch) => {
          batch.update(doc(db, 'hqs', hq.id), {
            code: nextCode,
            name: nextName,
            city: nextCity,
            state: nextState,
            address: nextAddress,
            updatedAt: serverTimestamp(),
          });
        },
      ];

      if (nextName !== hq.name) {
        for (const u of allUsers.filter((item) => item.hqId === hq.id)) {
          ops.push((batch) => {
            batch.update(doc(db, 'users', u.uid), {
              hqName: nextName,
              updatedAt: serverTimestamp(),
            });
          });
        }
        for (const inv of userInvites.filter((item) => item.hqId === hq.id)) {
          ops.push((batch) => {
            batch.update(doc(db, 'userInvites', inv.id), {
              hqName: nextName,
              updatedAt: serverTimestamp(),
            });
          });
        }
        for (const rt of routes.filter((item) => item.hqId === hq.id)) {
          ops.push((batch) => {
            batch.update(doc(db, 'routes', rt.id), {
              hqName: nextName,
              updatedAt: serverTimestamp(),
            });
          });
        }
        for (const dlr of dealers.filter((item) => item.hqId === hq.id)) {
          ops.push((batch) => {
            batch.update(doc(db, 'dealers', dlr.id), {
              hqName: nextName,
              updatedAt: serverTimestamp(),
            });
          });
        }
      }

      await commitBatchedUpdates(ops);
      await recordAdminAuditLog({
        entityType: 'hq',
        entityId: hq.id,
        entityName: nextName,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(`Updated HQ ${nextName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminEditRoute = async (route: Route, input: RouteFormInput) => {
    if (!isAdmin) return;
    const parentHq = hqs.find((h) => h.id === input.hqId);
    if (!parentHq) return;
    const requestedUserId = input.assignedUserId || route.assignedUserId;
    const nextUser = allUsers.find(
      (u) => u.uid === requestedUserId && isSalesperson(u)
    );
    if (!nextUser) {
      setToastMessage('Routes can only be assigned to a registered Salesperson.');
      return;
    }
    const oldUser = allUsers.find((u) => u.uid === route.assignedUserId);

    const nextCode = sanitizeText(input.code.toUpperCase(), FIELD_LIMITS.code);
    const nextName = sanitizeText(input.name, FIELD_LIMITS.name);
    const nextHqId = parentHq.id;
    const nextHqName = sanitizeText(parentHq.name, FIELD_LIMITS.name);
    const nextVisitDay = sanitizeText(input.visitDay, FIELD_LIMITS.visitDay);
    const nextStatus = input.status;
    const nextUserId = nextUser.uid;
    const nextUserName = sanitizeText(nextUser.displayName, FIELD_LIMITS.name);

    const diff = buildFieldChangeEntries([
      { label: 'Code', before: route.code, after: nextCode },
      { label: 'Name', before: route.name, after: nextName },
      { label: 'HQ', before: route.hqName, after: nextHqName },
      { label: 'Salesperson', before: route.assignedUserName, after: nextUserName },
      { label: 'Visit Day', before: route.visitDay, after: nextVisitDay },
      { label: 'Status', before: route.status, after: nextStatus },
    ]);

    if (diff.changes.length === 0) {
      setToastMessage('No changes to save.');
      return;
    }

    const path = `routes/${route.id}`;
    try {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (batch) => {
          batch.update(doc(db, 'routes', route.id), {
            code: nextCode,
            name: nextName,
            hqId: nextHqId,
            hqName: nextHqName,
            assignedUserId: nextUserId,
            assignedUserName: nextUserName,
            visitDay: nextVisitDay,
            status: nextStatus,
            ownerId: nextUserId,
            updatedAt: serverTimestamp(),
          });
        },
      ];

      const userChanged = nextUserId !== route.assignedUserId;
      if (userChanged) {
        if (oldUser && oldUser.uid !== nextUserId) {
          ops.push((batch) => {
            batch.update(doc(db, 'users', oldUser.uid), {
              assignedRouteIds: oldUser.assignedRouteIds.filter((id) => id !== route.id),
              updatedAt: serverTimestamp(),
            });
          });
        }
        if (nextUser) {
          const nextAssigned = Array.from(
            new Set([...nextUser.assignedRouteIds, route.id])
          ).slice(0, FIELD_LIMITS.maxAssignedRoutes);
          ops.push((batch) => {
            batch.update(doc(db, 'users', nextUser.uid), {
              assignedRouteIds: nextAssigned,
              updatedAt: serverTimestamp(),
            });
          });
        }
      }

      if (nextName !== route.name || nextHqId !== route.hqId || userChanged) {
        const mappedDealers = dealers.filter((d) => d.routeId === route.id);
        for (const dlr of mappedDealers) {
          ops.push((batch) => {
            batch.update(doc(db, 'dealers', dlr.id), {
              routeName: nextName,
              hqId: nextHqId,
              hqName: nextHqName,
              ownerId: nextUserId,
              updatedAt: serverTimestamp(),
            });
          });
        }
      }

      await commitBatchedUpdates(ops);
      await recordAdminAuditLog({
        entityType: 'route',
        entityId: route.id,
        entityName: nextName,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(`Updated route ${nextName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminUpdateUserRole = async (targetUser: UserProfile, role: UserRole) => {
    if (
      !isAdmin ||
      targetUser.uid === authUser?.uid ||
      Boolean(primaryAdminUid && targetUser.uid === primaryAdminUid) ||
      !isValidUserRole(role) ||
      normalizeUserRole(targetUser.role) === normalizeUserRole(role)
    ) {
      return;
    }
    const path = `users/${targetUser.uid}`;
    const nextIsField = isFieldRole({ role });
    const clearsHq = !nextIsField && (Boolean(targetUser.hqId) || Boolean(targetUser.hqName));
    const validatedMgr = resolveValidatedManager(
      targetUser.uid,
      role,
      targetUser.managerId ?? '',
      allUsers
    );
    const nextSupervisorIds = validatedMgr.managerId
      ? computeSupervisorIds(targetUser.uid, validatedMgr.managerId, allUsers)
      : [];

    const diff = buildFieldChangeEntries([
      { label: 'Role', before: roleLabel(targetUser.role), after: roleLabel(role) },
      ...(clearsHq
        ? [{ label: 'HQ', before: targetUser.hqName || targetUser.hqId, after: '' }]
        : []),
      ...(validatedMgr.managerId !== (targetUser.managerId ?? '')
        ? [
            {
              label: 'Reports To',
              before: targetUser.managerName || 'None',
              after: validatedMgr.managerName || 'None',
            },
          ]
        : []),
    ]);

    try {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (batch) => {
          batch.update(doc(db, 'users', targetUser.uid), {
            role,
            ...(nextIsField ? {} : { hqId: '', hqName: '' }),
            managerId: validatedMgr.managerId,
            managerName: validatedMgr.managerName,
            supervisorIds: nextSupervisorIds,
            updatedAt: serverTimestamp(),
          });
        },
      ];

      const matchingInvite = userInvites.find(
        (inv) => normalizeEmail(inv.email) === normalizeEmail(targetUser.email)
      );
      if (matchingInvite) {
        ops.push((batch) => {
          batch.update(doc(db, 'userInvites', matchingInvite.id), {
            role,
            ...(nextIsField ? {} : { hqId: '', hqName: '' }),
            managerId: validatedMgr.managerId,
            managerName: validatedMgr.managerName,
            supervisorIds: nextSupervisorIds,
            updatedAt: serverTimestamp(),
          });
        });
      }

      const projectedUsers = allUsers.map((u) =>
        u.uid === targetUser.uid
          ? {
              ...u,
              role,
              hqId: nextIsField ? u.hqId : '',
              hqName: nextIsField ? u.hqName : '',
              managerId: validatedMgr.managerId,
              managerName: validatedMgr.managerName,
              supervisorIds: nextSupervisorIds,
            }
          : u
      );
      appendHierarchyCascadeOps(ops, projectedUsers, new Set([targetUser.uid]));

      await commitBatchedUpdates(ops);
      await recordAdminAuditLog({
        entityType: 'user',
        entityId: targetUser.uid,
        entityName: targetUser.displayName,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(
        `${targetUser.displayName} updated to ${formatRoleLabel(role)}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminUpdateUserManager = async (
    targetUser: UserProfile,
    managerId: string
  ) => {
    if (!isAdmin || !isFieldRole(targetUser)) return;
    const validatedMgr = resolveValidatedManager(
      targetUser.uid,
      targetUser.role,
      managerId,
      allUsers
    );
    if (validatedMgr.managerId === (targetUser.managerId ?? '')) return;

    const nextSupervisorIds = validatedMgr.managerId
      ? computeSupervisorIds(targetUser.uid, validatedMgr.managerId, allUsers)
      : [];
    const path = `users/${targetUser.uid}`;
    const diff = buildFieldChangeEntries([
      {
        label: 'Reports To',
        before: targetUser.managerName || 'None',
        after: validatedMgr.managerName || 'None',
      },
    ]);

    try {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (batch) => {
          batch.update(doc(db, 'users', targetUser.uid), {
            managerId: validatedMgr.managerId,
            managerName: validatedMgr.managerName,
            supervisorIds: nextSupervisorIds,
            updatedAt: serverTimestamp(),
          });
        },
      ];

      const matchingInvite = userInvites.find(
        (inv) => normalizeEmail(inv.email) === normalizeEmail(targetUser.email)
      );
      if (matchingInvite) {
        ops.push((batch) => {
          batch.update(doc(db, 'userInvites', matchingInvite.id), {
            managerId: validatedMgr.managerId,
            managerName: validatedMgr.managerName,
            supervisorIds: nextSupervisorIds,
            updatedAt: serverTimestamp(),
          });
        });
      }

      const projectedUsers = allUsers.map((u) =>
        u.uid === targetUser.uid
          ? {
              ...u,
              managerId: validatedMgr.managerId,
              managerName: validatedMgr.managerName,
              supervisorIds: nextSupervisorIds,
            }
          : u
      );
      appendHierarchyCascadeOps(ops, projectedUsers, new Set([targetUser.uid]));

      await commitBatchedUpdates(ops);
      await recordAdminAuditLog({
        entityType: 'user',
        entityId: targetUser.uid,
        entityName: targetUser.displayName,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(
        validatedMgr.managerName
          ? `${targetUser.displayName} now reports to ${validatedMgr.managerName}.`
          : `Cleared reporting manager for ${targetUser.displayName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleUpdateDailyVisitGoal = async (nextGoal: number) => {
    if (!isAdmin || !authUser) return;
    const clamped = Math.max(
      DAILY_VISIT_GOAL_LIMITS.min,
      Math.min(DAILY_VISIT_GOAL_LIMITS.max, Math.round(nextGoal))
    );
    const prevGoal = dailyVisitGoal;
    const path = 'settings/workspace';
    try {
      const ref = doc(db, 'settings', 'workspace');
      if (hasSettingsDoc) {
        await updateDoc(ref, {
          dailyVisitGoal: clamped,
          updatedBy: authUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          dailyVisitGoal: clamped,
          updatedBy: authUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const diff = buildFieldChangeEntries([
        {
          label: 'Daily Visit Goal',
          before: `${prevGoal} visits/day`,
          after: `${clamped} visits/day`,
        },
      ]);
      if (diff.changes.length > 0) {
        await recordAdminAuditLog({
          entityType: 'settings',
          entityId: 'workspace',
          entityName: 'Daily Visit Goal',
          action: 'update',
          summary: diff.summary,
          changes: diff.changes,
        });
      }
      setToastMessage(`Daily visit goal set to ${clamped} visits per day.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const latestEodContextRef = useRef({
    authUser,
    isAdmin,
    allUsers,
    mergedHqs,
    routes,
    products,
    dealers,
    visits,
    followUps,
    linkedSheet,
    hasSettingsDoc,
    dailyVisitGoal,
    eodSyncConfig,
  });
  latestEodContextRef.current = {
    authUser,
    isAdmin,
    allUsers,
    mergedHqs,
    routes,
    products,
    dealers,
    visits,
    followUps,
    linkedSheet,
    hasSettingsDoc,
    dailyVisitGoal,
    eodSyncConfig,
  };

  const persistWorkspaceEodFields = useCallback(
    async (fields: Record<string, unknown>) => {
      const ctx = latestEodContextRef.current;
      if (!ctx.isAdmin || !ctx.authUser) return;
      const ref = doc(db, 'settings', 'workspace');
      const path = 'settings/workspace';
      try {
        if (ctx.hasSettingsDoc) {
          await updateDoc(ref, {
            ...fields,
            updatedBy: ctx.authUser.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            dailyVisitGoal: ctx.dailyVisitGoal,
            ...fields,
            updatedBy: ctx.authUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    []
  );

  const handleSaveEodSyncConfig = async (next: {
    enabled: boolean;
    time: string;
    target: EodSyncTarget;
  }) => {
    if (!isAdmin || !authUser) return;
    const sanitized = sanitizeEodAutoSyncConfig({
      ...eodSyncConfig,
      enabled: next.enabled,
      time: next.time,
      target: next.target,
    });
    const prev = eodSyncConfig;
    await persistWorkspaceEodFields({
      eodAutoSyncEnabled: sanitized.enabled,
      eodAutoSyncTime: sanitized.time,
      eodAutoSyncTarget: sanitized.target,
    });
    const diff = buildFieldChangeEntries([
      {
        label: 'Status',
        before: prev.enabled ? 'Enabled' : 'Paused',
        after: sanitized.enabled ? 'Enabled' : 'Paused',
      },
      {
        label: 'EOD Time',
        before: prev.time,
        after: sanitized.time,
      },
      {
        label: 'Destination',
        before: formatEodTargetLabel(prev.target),
        after: formatEodTargetLabel(sanitized.target),
      },
    ]);
    if (diff.changes.length > 0) {
      await recordAdminAuditLog({
        entityType: 'settings',
        entityId: 'workspace',
        entityName: 'End-of-Day Auto-Sync',
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
    }
    setToastMessage(
      sanitized.enabled
        ? `End-of-day auto-sync scheduled for ${sanitized.time} (${formatEodTargetLabel(sanitized.target)}).`
        : 'End-of-day auto-sync paused.'
    );
  };

  const handleSaveMonthlyArchivePolicy = async (enabled: boolean) => {
    if (!isAdmin || !authUser) return;
    const prevEnabled = monthlyArchiveConfig.enabled;
    await persistWorkspaceEodFields({
      monthlyArchiveEnabled: enabled,
    });
    if (prevEnabled !== enabled) {
      await recordAdminAuditLog({
        entityType: 'settings',
        entityId: 'workspace',
        entityName: 'Month-End Archive Policy',
        action: 'update',
        summary: `Active-month free-tier archive policy: ${prevEnabled ? 'Enabled' : 'Manual only'} → ${enabled ? 'Enabled' : 'Manual only'}`,
        changes: [
          `Policy: ${prevEnabled ? 'Enabled' : 'Manual only'} → ${enabled ? 'Enabled' : 'Manual only'}`,
        ],
      });
    }
    setToastMessage(
      enabled
        ? 'Free-tier month-end archive policy enabled. Prior months will be flagged for Google Sheets archival.'
        : 'Month-end archive reminder paused (manual archival remains available).'
    );
  };

  const handleArchivePriorMonthsToSheets = async (options: {
    includeExcelBackup: boolean;
  }) => {
    if (!isAdmin || !authUser || monthlyArchiving) return;
    const analysis = analyzeMonthlyArchiveCandidates({
      visits,
      followUps,
      activeDateIso: todayIso,
    });
    if (analysis.totalArchivableDocs === 0) {
      setToastMessage(
        `Firestore already contains only ${analysis.activeMonthLabel} records — nothing to archive.`
      );
      return;
    }
    if (!linkedSheet) {
      throw new Error(
        'Link or create a Google Sheet first so prior-month records can be archived safely.'
      );
    }
    const token = getWorkspaceAccessToken();
    if (!token) {
      throw new Error(
        'Authorize Google Sheets for this session first before archiving prior months.'
      );
    }

    const archiveTabs = buildMonthlyArchiveSheetTabs({
      visits: analysis.archivableVisits,
      followUps: analysis.archivableFollowUps,
      users: allUsers,
      hqs: mergedHqs,
      dealers,
      products,
    });

    setMonthlyArchiving(true);
    try {
      const now = new Date();
      const timestamp = formatEodTimestamp(now);

      // Step 1: Append & deduplicate prior-month rows into Google Sheets archive tabs FIRST
      const archiveResult = await appendArchiveTabsToSpreadsheet(
        linkedSheet.spreadsheetId,
        archiveTabs,
        token
      );

      // Step 2: Optional offline Excel (.xlsx) backup of archived months
      let excelBackupName = '';
      if (options.includeExcelBackup) {
        const dl = downloadMonthlyArchiveExcelWorkbook({
          archiveTabs,
          analysis,
          companyName: COMPANY_PROFILE.name,
          generatedTimestamp: timestamp,
        });
        excelBackupName = dl.filename;
      }

      // Update connected sheet metadata & last synced time
      const shortTime = now.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      setLinkedSheet(archiveResult.meta);
      setLastSyncedAt(shortTime);
      try {
        window.localStorage.setItem(
          `fieldline_linked_sheet_${authUser.uid}`,
          JSON.stringify({ info: archiveResult.meta, lastSyncedAt: shortTime })
        );
      } catch {
        // Ignore storage quota errors
      }

      // Step 3: ONLY AFTER Google Sheets write succeeded, remove archived prior-month docs from Firestore
      const deleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        ...analysis.archivableFollowUps.map(
          (fu) => (batch: ReturnType<typeof writeBatch>) => {
            batch.delete(doc(db, 'followUps', fu.id));
          }
        ),
        ...analysis.archivableVisits.map(
          (v) => (batch: ReturnType<typeof writeBatch>) => {
            batch.delete(doc(db, 'visits', v.id));
          }
        ),
      ];
      await commitBatchedUpdates(deleteOps);

      const archivedVisitIds = new Set(analysis.archivableVisits.map((v) => v.id));
      if (selectedVisitId && archivedVisitIds.has(selectedVisitId)) {
        setSelectedVisitId(null);
      }
      if (completingVisitId && archivedVisitIds.has(completingVisitId)) {
        setCompletingVisitId(null);
      }

      const monthSpan =
        analysis.monthsBreakdown.length === 1
          ? analysis.monthsBreakdown[0].label
          : `${analysis.monthsBreakdown[analysis.monthsBreakdown.length - 1]?.label ?? ''}–${analysis.monthsBreakdown[0]?.label ?? ''}`;
      const summaryText = `Archived ${analysis.archivableVisits.length} visits, ${analysis.archivableOrderItemCount} order lines, ${analysis.archivableFollowUps.length} follow-ups (${monthSpan}) to "${archiveResult.meta.title}" (~${analysis.estimatedKbReclaimed} KB freed)`.slice(
        0,
        200
      );

      await persistWorkspaceEodFields({
        monthlyArchiveLastMonth: analysis.latestPriorMonthKey,
        monthlyArchiveLastAt: timestamp,
        monthlyArchiveLastSummary: summaryText,
      });

      await recordAdminAuditLog({
        entityType: 'settings',
        entityId: 'workspace',
        entityName: 'Month-End Archive to Google Sheets',
        action: 'update',
        summary: summaryText,
        changes: [
          `Months archived: ${analysis.monthsBreakdown.map((m) => formatMonthLabel(m.monthKey)).join(', ')}`,
          `Tabs updated: ${archiveResult.tabsUpdated.join(', ')} (+${archiveResult.appendedRows} appended, ${archiveResult.updatedRows} updated)`,
          `Firestore freed: ${analysis.archivableVisits.length} visits & ${analysis.archivableFollowUps.length} completed follow-ups (~${analysis.estimatedKbReclaimed} KB)`,
          ...(excelBackupName ? [`Excel backup: ${excelBackupName}`] : []),
        ],
      });

      setToastMessage(
        `Archived ${analysis.totalArchivableDocs} prior-month records to Google Sheets and freed ~${analysis.estimatedKbReclaimed} KB in Firestore.`
      );
    } finally {
      setMonthlyArchiving(false);
    }
  };

  const handleDownloadExcelNow = () => {
    if (!isAdmin) return;
    const now = new Date();
    const result = downloadWorkspaceExcelWorkbook({
      snapshot: {
        isAdmin: true,
        users: allUsers,
        hqs: mergedHqs,
        routes,
        products,
        dealers,
        visits,
        followUps,
      },
      companyName: COMPANY_PROFILE.name,
      companyAddress: COMPANY_PROFILE.address,
      generatedDateIso: formatLocalIsoDateFromDate(now),
      generatedTimestamp: formatEodTimestamp(now),
      mode: 'manual',
    });
    setToastMessage(
      `Downloaded ${result.filename} (${result.totalRows} records across ${result.tabCount} tabs).`
    );
  };

  const executeEodSync = useCallback(
    async (mode: 'auto' | 'manual') => {
      const ctx = latestEodContextRef.current;
      if (!ctx.isAdmin || !ctx.authUser) return;
      if (eodSyncInFlightRef.current) return;

      const now = new Date();
      const today = formatLocalIsoDateFromDate(now);
      const timestamp = formatEodTimestamp(now);
      const token = getWorkspaceAccessToken();
      const evaluation = evaluateEodSyncState(
        ctx.eodSyncConfig,
        now,
        Boolean(ctx.linkedSheet),
        Boolean(token)
      );

      if (mode === 'auto' && !evaluation.isDueNow) {
        return;
      }

      const snapshot = {
        isAdmin: true,
        users: ctx.allUsers,
        hqs: ctx.mergedHqs,
        routes: ctx.routes,
        products: ctx.products,
        dealers: ctx.dealers,
        visits: ctx.visits,
        followUps: ctx.followUps,
      };

      const wantExcel = evaluation.includesExcel;
      const wantSheets = evaluation.includesSheets;

      // Guard auto-mode when only Sheets is selected and no Sheet/token is ready yet
      if (mode === 'auto' && !wantExcel && wantSheets) {
        if (!ctx.linkedSheet) return;
        if (!token) {
          if (eodSheetsPromptedDateRef.current !== today) {
            eodSheetsPromptedDateRef.current = today;
            setToastMessage(
              'End-of-day Google Sheets sync is due. Open Admin Console → Excel & Sheets to authorize.'
            );
          }
          return;
        }
      }

      if (mode === 'manual' && !wantExcel && wantSheets) {
        if (!ctx.linkedSheet) {
          setToastMessage(
            'Link or create a Google Sheet first, or switch destination to Excel (.xlsx).'
          );
          return;
        }
        if (!token) {
          setToastMessage(
            'Authorize Google Sheets for this session first to run a cloud EOD sync.'
          );
          return;
        }
      }

      eodSyncInFlightRef.current = true;
      setEodSyncRunning(true);
      try {
        const completedParts: string[] = [];
        let excelDidRun = false;
        let sheetsDidRun = false;
        let sheetsPendingAuth = false;

        if (
          wantExcel &&
          (mode === 'manual' || eodExcelDownloadedDateRef.current !== today)
        ) {
          const excelResult = downloadWorkspaceExcelWorkbook({
            snapshot,
            companyName: COMPANY_PROFILE.name,
            companyAddress: COMPANY_PROFILE.address,
            generatedDateIso: today,
            generatedTimestamp: timestamp,
            mode: 'eod',
          });
          eodExcelDownloadedDateRef.current = today;
          excelDidRun = true;
          completedParts.push(
            `Excel (${excelResult.totalRows} rows · ${excelResult.filename})`
          );
        } else if (wantExcel && eodExcelDownloadedDateRef.current === today) {
          excelDidRun = true;
        }

        if (wantSheets) {
          if (ctx.linkedSheet && token) {
            const tabs = serializeWorkspaceToSheetTabs(snapshot);
            const totalRows = tabs.reduce(
              (sum, t) => sum + Math.max(0, t.rows.length - 1),
              0
            );
            const updatedSheet = await pushTabsToSpreadsheet(
              ctx.linkedSheet.spreadsheetId,
              tabs,
              token
            );
            const shortTime = now.toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            setLinkedSheet(updatedSheet);
            setLastSyncedAt(shortTime);
            try {
              window.localStorage.setItem(
                `fieldline_linked_sheet_${ctx.authUser.uid}`,
                JSON.stringify({ info: updatedSheet, lastSyncedAt: shortTime })
              );
            } catch {
              // Ignore storage quota errors
            }
            sheetsDidRun = true;
            completedParts.push(`Google Sheets (${totalRows} rows)`);
          } else if (ctx.linkedSheet && !token) {
            sheetsPendingAuth = true;
          }
        }

        if (sheetsPendingAuth && mode === 'auto') {
          if (excelDidRun && eodSheetsPromptedDateRef.current !== today) {
            eodSheetsPromptedDateRef.current = today;
            setToastMessage(
              'End-of-day Excel workbook downloaded. Authorize Google Sheets in Excel & Sheets to finish cloud sync.'
            );
          }
          return;
        }

        if (excelDidRun || sheetsDidRun) {
          const summaryParts =
            completedParts.length > 0
              ? completedParts
              : ['Excel backup completed'];
          if (wantSheets && !ctx.linkedSheet) {
            summaryParts.push('Google Sheet not linked');
          } else if (sheetsPendingAuth && mode === 'manual') {
            summaryParts.push('Google Sheet skipped (not authorized)');
          }
          const summaryText = summaryParts.join(' + ').slice(0, 200);
          await persistWorkspaceEodFields({
            eodLastSyncedDate: today,
            eodLastSyncedAt: timestamp,
            eodLastSyncSummary: summaryText,
          });
          setToastMessage(`End-of-day sync complete: ${summaryText}`);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'End-of-day auto-sync failed.';
        setToastMessage(`End-of-day sync error: ${msg}`);
      } finally {
        eodSyncInFlightRef.current = false;
        setEodSyncRunning(false);
      }
    },
    [persistWorkspaceEodFields]
  );

  // Background End-of-Day Auto-Sync Scheduler (Admin sessions only)
  useEffect(() => {
    if (!isAdmin || !bootstrapReady || !eodSyncConfig.enabled) return;

    const checkAndRun = () => {
      setEodClockTick(Date.now());
      const now = new Date();
      const today = formatLocalIsoDateFromDate(now);
      const token = Boolean(getWorkspaceAccessToken());
      const evalState = evaluateEodSyncState(
        latestEodContextRef.current.eodSyncConfig,
        now,
        Boolean(latestEodContextRef.current.linkedSheet),
        token
      );
      if (!evalState.isDueNow) return;
      const needsExcel =
        evalState.includesExcel && eodExcelDownloadedDateRef.current !== today;
      const canPushSheets = evalState.canRunSheetsNow;
      if (needsExcel || canPushSheets) {
        void executeEodSync('auto');
      }
    };

    checkAndRun();
    const intervalId = window.setInterval(checkAndRun, 30_000);
    return () => window.clearInterval(intervalId);
  }, [
    isAdmin,
    bootstrapReady,
    eodSyncConfig.enabled,
    eodSyncConfig.time,
    eodSyncConfig.target,
    eodSyncConfig.lastSyncedDate,
    hasSheetsToken,
    linkedSheet?.spreadsheetId,
    executeEodSync,
  ]);

  const eodNeedsSheetsAuth = useMemo(() => {
    if (!isAdmin) return false;
    return evaluateEodSyncState(
      eodSyncConfig,
      new Date(eodClockTick),
      Boolean(linkedSheet),
      hasSheetsToken
    ).needsSheetsAuthForToday;
  }, [isAdmin, eodSyncConfig, eodClockTick, linkedSheet, hasSheetsToken]);

  const handleAdminClearAllWorkspaceData = async () => {
    if (!isAdmin || !authUser) return;
    const totalCount =
      hqs.length + routes.length + dealers.length + visits.length + followUps.length;
    if (totalCount === 0) {
      setToastMessage('Workspace is already empty.');
      return;
    }

    const countsSummary = `${hqs.length} HQs, ${routes.length} routes, ${dealers.length} dealers, ${visits.length} visits, ${followUps.length} follow-ups`;
    setResettingWorkspace(true);
    try {
      const deleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        ...followUps.map((f) => (batch: ReturnType<typeof writeBatch>) => {
          batch.delete(doc(db, 'followUps', f.id));
        }),
        ...visits.map((v) => (batch: ReturnType<typeof writeBatch>) => {
          batch.delete(doc(db, 'visits', v.id));
        }),
        ...dealers.map((d) => (batch: ReturnType<typeof writeBatch>) => {
          batch.delete(doc(db, 'dealers', d.id));
        }),
        ...routes.map((r) => (batch: ReturnType<typeof writeBatch>) => {
          batch.delete(doc(db, 'routes', r.id));
        }),
        ...hqs.map((h) => (batch: ReturnType<typeof writeBatch>) => {
          batch.delete(doc(db, 'hqs', h.id));
        }),
      ];

      await commitBatchedUpdates(deleteOps);

      const profileResetOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const u of allUsers) {
        if (u.hqId || u.hqName || u.assignedRouteIds.length > 0) {
          profileResetOps.push((batch) => {
            batch.update(doc(db, 'users', u.uid), {
              hqId: '',
              hqName: '',
              assignedRouteIds: [],
              updatedAt: serverTimestamp(),
            });
          });
        }
      }
      for (const inv of userInvites) {
        if (inv.hqId || inv.hqName) {
          profileResetOps.push((batch) => {
            batch.update(doc(db, 'userInvites', inv.id), {
              hqId: '',
              hqName: '',
              updatedAt: serverTimestamp(),
            });
          });
        }
      }
      if (profileResetOps.length > 0) {
        await commitBatchedUpdates(profileResetOps);
      }

      await recordAdminAuditLog({
        entityType: 'settings',
        entityId: 'workspace',
        entityName: 'All Workspace Data',
        action: 'delete',
        summary: `Deleted all existing workspace data (${countsSummary})`,
        changes: [
          `Removed ${hqs.length} HQs, ${routes.length} routes, ${dealers.length} dealers`,
          `Removed ${visits.length} visits and ${followUps.length} follow-ups`,
          'Cleared HQ and route mappings for team profiles',
        ],
      });

      setSelectedVisitId(null);
      setSelectedDealerId(null);
      setCompletingVisitId(null);
      setAdminScopeUserId('all');
      setAssignedSharedHq(null);
      setConfirmBannerReset(false);
      setToastMessage('Deleted all pre-existing workspace data. Ready for Indian records (₹ INR).');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'workspace-reset');
    } finally {
      setResettingWorkspace(false);
    }
  };

  const handleAdminUpdateUserHQ = async (targetUser: UserProfile, hqId: string) => {
    if (!isAdmin || !isSalesperson(targetUser) || targetUser.hqId === hqId) return;
    const targetHq = hqId ? hqs.find((h) => h.id === hqId) : undefined;
    if (hqId && !targetHq) return;
    const nextHqId = targetHq?.id ?? '';
    const nextHqName = sanitizeText(targetHq?.name ?? '', FIELD_LIMITS.name);
    const path = `users/${targetUser.uid}`;
    const diff = buildFieldChangeEntries([
      { label: 'HQ', before: targetUser.hqName, after: nextHqName },
    ]);
    try {
      await updateDoc(doc(db, 'users', targetUser.uid), {
        hqId: nextHqId,
        hqName: nextHqName,
        updatedAt: serverTimestamp(),
      });
      await recordAdminAuditLog({
        entityType: 'user',
        entityId: targetUser.uid,
        entityName: targetUser.displayName,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(
        targetHq
          ? `${targetUser.displayName} mapped to ${targetHq.name}.`
          : `Unassigned HQ for ${targetUser.displayName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminAddUser = async (
    input: UserCreateFormInput
  ): Promise<CreatedUserCredentials> => {
    if (!isAdmin || !authUser) {
      throw new Error('Only an Administrator can create employee accounts.');
    }
    if (!isValidUserRole(input.role)) {
      throw new Error('Choose a valid role (MR, ASM, ZSM, or ADMIN).');
    }
    // Always auto-assign the next unique sequential Employee ID for every future user
    const normalizedEmpId = generateNextEmployeeId(allUsers);
    const normalizedMobile = normalizeMobileInput(input.mobile);
    const normalizedContactEmail = normalizeContactEmail(input.contactEmail);
    const safeName = sanitizeText(input.displayName, FIELD_LIMITS.name);
    const nextIsField = isFieldRole({ role: input.role });
    const targetHq =
      nextIsField && input.hqId
        ? hqs.find((h) => h.id === input.hqId)
        : undefined;
    const validatedMgr = resolveValidatedManager(
      undefined,
      input.role,
      input.managerId ?? '',
      allUsers
    );
    const nextSupervisorIds = validatedMgr.managerId
      ? computeSupervisorIds(null, validatedMgr.managerId, allUsers)
      : [];

    const safeHqName = nextIsField
      ? sanitizeText(targetHq?.name ?? '', FIELD_LIMITS.name)
      : '';
    let provisioned: { uid: string; authEmail: string; revision: number };
    let firestoreCreateError: unknown = null;
    let createdPath = 'users';
    try {
      provisioned = await provisionEmployeeAuthAccount(
        normalizedEmpId,
        input.password,
        async (created) => {
          createdPath = `users/${created.uid}`;
          let userDocCreated = false;
          try {
            await setDoc(doc(db, 'users', created.uid), {
              uid: created.uid,
              employeeId: normalizedEmpId,
              mobile: normalizedMobile,
              contactEmail: normalizedContactEmail,
              displayName: safeName,
              email: created.authEmail,
              hqId: nextIsField ? targetHq?.id ?? '' : '',
              hqName: safeHqName,
              assignedRouteIds: [],
              role: input.role,
              status: 'active',
              managerId: validatedMgr.managerId,
              managerName: validatedMgr.managerName,
              supervisorIds: nextSupervisorIds,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            userDocCreated = true;
            createdPath = `employeeLogins/${normalizedEmpId}`;
            await setDoc(doc(db, 'employeeLogins', normalizedEmpId), {
              employeeId: normalizedEmpId,
              authEmail: created.authEmail,
              revision: created.revision,
              updatedAt: serverTimestamp(),
            });
          } catch (fsErr) {
            if (userDocCreated) {
              try {
                await deleteDoc(doc(db, 'users', created.uid));
              } catch {
                // Ignore rollback cleanup errors
              }
            }
            firestoreCreateError = fsErr;
            throw fsErr;
          }
        }
      );
    } catch (err) {
      if (firestoreCreateError) {
        handleFirestoreError(firestoreCreateError, OperationType.CREATE, createdPath);
      }
      throw new Error(mapEmployeeAuthError(err));
    }

    await recordAdminAuditLog({
      entityType: 'user',
      entityId: provisioned.uid,
      entityName: safeName,
      action: 'create',
      summary: `Created employee ${safeName} (${normalizedEmpId}) as ${roleLabel(input.role)}`,
      changes: [
        `Employee ID: ${normalizedEmpId} (Auto-assigned)`,
        `Mobile: ${normalizedMobile}`,
        ...(normalizedContactEmail
          ? [`Email ID: ${normalizedContactEmail}`]
          : []),
        `Role: ${roleLabel(input.role)}`,
        `HQ: ${
          nextIsField
            ? targetHq?.name || 'Unassigned'
            : 'Not applicable (Admin)'
        }`,
        ...(validatedMgr.managerName
          ? [`Reports To: ${validatedMgr.managerName}`]
          : []),
      ],
    });
    setSessionIssuedPasswords((prev) => ({
      ...prev,
      [provisioned.uid]: input.password,
    }));
    setToastMessage(
      `Created ${safeName} (${normalizedEmpId} · ${formatRoleBadge(input.role)}). Ready to share on WhatsApp.`
    );
    return {
      uid: provisioned.uid,
      employeeId: normalizedEmpId,
      password: input.password,
      displayName: safeName,
      mobile: normalizedMobile,
      contactEmail: normalizedContactEmail,
      role: input.role,
      hqName: safeHqName,
    };
  };

  const handleUpdateSelfProfile = async (input: {
    displayName: string;
    mobile: string;
    contactEmail: string;
  }) => {
    if (!profile) return;
    const safeName = sanitizeText(input.displayName, FIELD_LIMITS.name);
    const safeMobile = normalizeMobileInput(input.mobile);
    const safeEmail = normalizeContactEmail(input.contactEmail);
    const path = `users/${profile.uid}`;
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        displayName: safeName,
        mobile: safeMobile,
        contactEmail: safeEmail,
        updatedAt: serverTimestamp(),
      });
      setToastMessage('Profile updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const rotateEmployeeCredentials = async (
    targetUser: UserProfile,
    input: {
      password: string;
      mobile?: string;
      contactEmail?: string;
      reason: 'activate' | 'regenerate';
      silentToast?: boolean;
    },
    liveContext?: {
      uidRemap: Map<string, string>;
      usersSnapshot: UserProfile[];
      hqsSnapshot: HQ[];
      routesSnapshot: Route[];
      dealersSnapshot: Dealer[];
      visitsSnapshot: Visit[];
      followUpsSnapshot: FollowUp[];
    }
  ): Promise<CreatedUserCredentials> => {
    if (!isAdmin || !authUser) {
      throw new Error('Only an Administrator can manage employee login credentials.');
    }
    const uidRemap = liveContext?.uidRemap ?? new Map<string, string>();
    const usersSnapshot = liveContext?.usersSnapshot ?? allUsers;
    const hqsSnapshot = liveContext?.hqsSnapshot ?? hqs;
    const routesSnapshot = liveContext?.routesSnapshot ?? routes;
    const dealersSnapshot = liveContext?.dealersSnapshot ?? dealers;
    const visitsSnapshot = liveContext?.visitsSnapshot ?? visits;
    const followUpsSnapshot = liveContext?.followUpsSnapshot ?? followUps;

    const oldUid = resolveRemappedUid(targetUser.uid, uidRemap);
    if (
      oldUid === authUser.uid ||
      Boolean(primaryAdminUid && oldUid === primaryAdminUid)
    ) {
      throw new Error('You cannot reset the active Primary Admin account from here.');
    }

    const latestUser =
      usersSnapshot.find((u) => u.uid === oldUid) ?? targetUser;
    const assignedEmpId =
      getDisplayEmployeeId(latestUser) || generateNextEmployeeId(usersSnapshot);
    const safeMobile = normalizeMobileInput(
      input.mobile !== undefined ? input.mobile : latestUser.mobile ?? ''
    );
    const safeContactEmail = normalizeContactEmail(
      input.contactEmail !== undefined
        ? input.contactEmail
        : getDisplayContactEmail(latestUser)
    );
    const safeName =
      sanitizeText(latestUser.displayName, FIELD_LIMITS.name) || assignedEmpId;
    const targetIsField = isFieldRole(latestUser);
    const validIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
    const safeHqId =
      targetIsField && validIdRe.test(latestUser.hqId ?? '')
        ? latestUser.hqId
        : '';
    const safeHqName = safeHqId
      ? sanitizeText(latestUser.hqName ?? '', FIELD_LIMITS.name)
      : '';
    const safeAssignedRouteIds = targetIsField
      ? (latestUser.assignedRouteIds ?? [])
          .filter((id) => validIdRe.test(id))
          .slice(0, FIELD_LIMITS.maxAssignedRoutes)
      : [];

    const remappedRawMgr = latestUser.managerId
      ? resolveRemappedUid(latestUser.managerId, uidRemap)
      : '';
    const safeManagerId =
      targetIsField && validIdRe.test(remappedRawMgr) && remappedRawMgr !== oldUid
        ? remappedRawMgr
        : '';
    const safeManagerName = safeManagerId
      ? sanitizeText(latestUser.managerName ?? '', FIELD_LIMITS.name)
      : '';

    const remappedSupervisorIds: string[] = [];
    if (targetIsField) {
      for (const rawSup of latestUser.supervisorIds ?? []) {
        const mappedSup = resolveRemappedUid(rawSup, uidRemap);
        if (
          validIdRe.test(mappedSup) &&
          mappedSup !== oldUid &&
          !remappedSupervisorIds.includes(mappedSup)
        ) {
          remappedSupervisorIds.push(mappedSup);
        }
        if (remappedSupervisorIds.length >= 5) break;
      }
    }

    // Determine next revision from /employeeLogins/{empId} and current user auth email
    let currentRevision = isEmployeeAuthEmail(latestUser.email)
      ? parseAuthEmailRevision(latestUser.email)
      : -1;
    try {
      const dirSnap = await getDoc(doc(db, 'employeeLogins', assignedEmpId));
      if (dirSnap.exists()) {
        const data = dirSnap.data();
        const dirRev =
          typeof data?.revision === 'number'
            ? data.revision
            : typeof data?.authEmail === 'string'
              ? parseAuthEmailRevision(data.authEmail)
              : 0;
        currentRevision = Math.max(currentRevision, dirRev);
      }
    } catch {
      // Proceed with auto-stepping if directory doc cannot be read
    }
    const minRevision =
      input.reason === 'regenerate'
        ? Math.max(0, currentRevision) + 1
        : currentRevision >= 0
          ? currentRevision + 1
          : 0;

    // 1. Provision Auth + create users/{newUid} + update /employeeLogins/{empId} atomically
    let provisioned: { uid: string; authEmail: string; revision: number };
    let profileCreateErr: unknown = null;
    let newPath = 'users';
    try {
      provisioned = await provisionEmployeeAuthAccount(
        assignedEmpId,
        input.password,
        async (created) => {
          newPath = `users/${created.uid}`;
          let userDocCreated = false;
          try {
            await setDoc(doc(db, 'users', created.uid), {
              uid: created.uid,
              employeeId: assignedEmpId,
              mobile: safeMobile,
              contactEmail: safeContactEmail,
              displayName: safeName,
              email: created.authEmail,
              hqId: safeHqId,
              hqName: safeHqName,
              assignedRouteIds: safeAssignedRouteIds,
              role: latestUser.role,
              status: latestUser.status === 'blocked' ? 'blocked' : 'active',
              managerId: safeManagerId !== created.uid ? safeManagerId : '',
              managerName: safeManagerId !== created.uid ? safeManagerName : '',
              supervisorIds: remappedSupervisorIds.filter(
                (id) => id !== created.uid
              ),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            userDocCreated = true;
            newPath = `employeeLogins/${assignedEmpId}`;
            await setDoc(doc(db, 'employeeLogins', assignedEmpId), {
              employeeId: assignedEmpId,
              authEmail: created.authEmail,
              revision: created.revision,
              updatedAt: serverTimestamp(),
            });
          } catch (fsErr) {
            if (userDocCreated) {
              try {
                await deleteDoc(doc(db, 'users', created.uid));
              } catch {
                // Ignore rollback cleanup failure
              }
            }
            profileCreateErr = fsErr;
            throw fsErr;
          }
        },
        { minRevision }
      );
    } catch (err) {
      if (profileCreateErr) {
        handleFirestoreError(profileCreateErr, OperationType.CREATE, newPath);
      }
      throw new Error(mapEmployeeAuthError(err));
    }

    const newUid = provisioned.uid;
    let currentStepPath = `users/${oldUid}`;
    let currentStepOp = OperationType.UPDATE;
    try {
      // 2. Migrate existing HQs, routes, dealers, visits, followUps, and subordinate links
      const hqOps = hqsSnapshot
        .filter((hq) => hq.ownerId === oldUid)
        .map(
          (hq) => (batch: ReturnType<typeof writeBatch>) => {
            batch.update(doc(db, 'hqs', hq.id), {
              ownerId: newUid,
              updatedAt: serverTimestamp(),
            });
          }
        );
      if (hqOps.length > 0) {
        currentStepPath = 'hqs';
        await commitBatchedUpdates(hqOps);
      }

      const routeOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const route of routesSnapshot) {
        const assignedMatches = targetIsField && route.assignedUserId === oldUid;
        const ownerMatches = route.ownerId === oldUid;
        if (assignedMatches || ownerMatches) {
          routeOps.push((batch) => {
            batch.update(doc(db, 'routes', route.id), {
              ...(assignedMatches ? { assignedUserId: newUid } : {}),
              ...(ownerMatches ? { ownerId: newUid } : {}),
              updatedAt: serverTimestamp(),
            });
          });
        }
      }
      if (routeOps.length > 0) {
        currentStepPath = 'routes';
        await commitBatchedUpdates(routeOps);
      }

      const dealerOps = dealersSnapshot
        .filter((d) => d.ownerId === oldUid)
        .map(
          (dealer) => (batch: ReturnType<typeof writeBatch>) => {
            batch.update(doc(db, 'dealers', dealer.id), {
              ownerId: newUid,
              updatedAt: serverTimestamp(),
            });
          }
        );
      if (dealerOps.length > 0) {
        currentStepPath = 'dealers';
        await commitBatchedUpdates(dealerOps);
      }

      const visitOps = visitsSnapshot
        .filter((v) => v.ownerId === oldUid)
        .map(
          (visit) => (batch: ReturnType<typeof writeBatch>) => {
            batch.update(doc(db, 'visits', visit.id), {
              ownerId: newUid,
              updatedAt: serverTimestamp(),
            });
          }
        );
      if (visitOps.length > 0) {
        currentStepPath = 'visits';
        await commitBatchedUpdates(visitOps);
      }

      const followUpOps = followUpsSnapshot
        .filter((fu) => fu.ownerId === oldUid)
        .map(
          (fu) => (batch: ReturnType<typeof writeBatch>) => {
            batch.update(doc(db, 'followUps', fu.id), {
              ownerId: newUid,
              updatedAt: serverTimestamp(),
            });
          }
        );
      if (followUpOps.length > 0) {
        currentStepPath = 'followUps';
        await commitBatchedUpdates(followUpOps);
      }

      const subordinateOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      for (const u of usersSnapshot) {
        const liveSubUid = resolveRemappedUid(u.uid, uidRemap);
        if (liveSubUid === oldUid || liveSubUid === newUid) continue;
        const mgrMatches = u.managerId === oldUid;
        const supMatches = (u.supervisorIds ?? []).includes(oldUid);
        if (mgrMatches || supMatches) {
          const nextManagerId = mgrMatches ? newUid : u.managerId ?? '';
          const nextSupervisorIds = (u.supervisorIds ?? [])
            .map((id) => (id === oldUid ? newUid : id))
            .slice(0, 5);
          subordinateOps.push((batch) => {
            batch.update(doc(db, 'users', liveSubUid), {
              managerId: nextManagerId,
              supervisorIds: nextSupervisorIds,
              updatedAt: serverTimestamp(),
            });
          });
        }
      }
      if (subordinateOps.length > 0) {
        currentStepPath = 'users';
        await commitBatchedUpdates(subordinateOps);
      }

      // 3. Remove the old user document so the previous Auth credential is immediately revoked
      currentStepPath = `users/${oldUid}`;
      currentStepOp = OperationType.DELETE;
      await deleteDoc(doc(db, 'users', oldUid));

      // Keep bulk liveContext synchronized for any remaining users in the batch
      uidRemap.set(oldUid, newUid);
      if (liveContext) {
        liveContext.hqsSnapshot = liveContext.hqsSnapshot.map((hq) =>
          hq.ownerId === oldUid ? { ...hq, ownerId: newUid } : hq
        );
        liveContext.routesSnapshot = liveContext.routesSnapshot.map((r) => ({
          ...r,
          assignedUserId:
            targetIsField && r.assignedUserId === oldUid
              ? newUid
              : r.assignedUserId,
          ownerId: r.ownerId === oldUid ? newUid : r.ownerId,
        }));
        liveContext.dealersSnapshot = liveContext.dealersSnapshot.map((d) =>
          d.ownerId === oldUid ? { ...d, ownerId: newUid } : d
        );
        liveContext.visitsSnapshot = liveContext.visitsSnapshot.map((v) =>
          v.ownerId === oldUid ? { ...v, ownerId: newUid } : v
        );
        liveContext.followUpsSnapshot = liveContext.followUpsSnapshot.map((fu) =>
          fu.ownerId === oldUid ? { ...fu, ownerId: newUid } : fu
        );
        liveContext.usersSnapshot = liveContext.usersSnapshot.map((u) => {
          if (u.uid === oldUid) {
            return {
              ...u,
              uid: newUid,
              employeeId: assignedEmpId,
              email: provisioned.authEmail,
              mobile: safeMobile,
              contactEmail: safeContactEmail,
              managerId: safeManagerId !== newUid ? safeManagerId : '',
              supervisorIds: remappedSupervisorIds.filter((id) => id !== newUid),
            };
          }
          const mgrMatches = u.managerId === oldUid;
          const supMatches = (u.supervisorIds ?? []).includes(oldUid);
          if (!mgrMatches && !supMatches) return u;
          return {
            ...u,
            managerId: mgrMatches ? newUid : u.managerId,
            supervisorIds: (u.supervisorIds ?? [])
              .map((id) => (id === oldUid ? newUid : id))
              .slice(0, 5),
          };
        });
      }

      if (adminScopeUserId === oldUid) {
        setAdminScopeUserId(newUid);
      }

      await recordAdminAuditLog({
        entityType: 'user',
        entityId: newUid,
        entityName: safeName,
        action: 'update',
        summary:
          input.reason === 'activate'
            ? `Activated Employee ID login (${assignedEmpId}) for existing user ${safeName}`
            : `Regenerated Employee ID password (${assignedEmpId}) for ${safeName}`,
        changes: [
          `Employee ID: ${assignedEmpId}`,
          ...(safeMobile ? [`Mobile: ${safeMobile}`] : []),
          ...(safeContactEmail ? [`Email ID (data): ${safeContactEmail}`] : []),
          `Role: ${roleLabel(latestUser.role)}`,
        ],
      });

      setSessionIssuedPasswords((prev) => {
        const next = { ...prev };
        delete next[oldUid];
        next[newUid] = input.password;
        return next;
      });

      if (!input.silentToast) {
        setToastMessage(
          input.reason === 'activate'
            ? `Activated ${safeName} (${assignedEmpId}). Ready to share on WhatsApp.`
            : `Regenerated password for ${safeName} (${assignedEmpId}). Ready to share on WhatsApp.`
        );
      }

      return {
        uid: newUid,
        employeeId: assignedEmpId,
        password: input.password,
        displayName: safeName,
        mobile: safeMobile,
        contactEmail: safeContactEmail,
        role: latestUser.role,
        hqName: safeHqName,
      };
    } catch (err) {
      handleFirestoreError(err, currentStepOp, currentStepPath);
      throw err;
    }
  };

  const handleAdminActivateLegacyUser = async (
    targetUser: UserProfile,
    input: { mobile: string; contactEmail: string; password: string }
  ): Promise<CreatedUserCredentials> => {
    return rotateEmployeeCredentials(targetUser, {
      password: input.password,
      mobile: input.mobile,
      contactEmail: input.contactEmail,
      reason: 'activate',
    });
  };

  const handleAdminRegenerateUserPassword = async (
    targetUser: UserProfile,
    input: { password: string; mobile?: string }
  ): Promise<CreatedUserCredentials> => {
    return rotateEmployeeCredentials(targetUser, {
      password: input.password,
      mobile: input.mobile,
      reason: 'regenerate',
    });
  };

  const handleAdminBulkCredentials = async (options: {
    mode: BulkCredentialsMode;
    targetUsers: UserProfile[];
    strategy: BulkPasswordStrategy;
    sharedPassword: string;
    onProgress: (completed: number, total: number, currentName: string) => void;
  }): Promise<BulkCredentialsResult> => {
    const succeeded: CreatedUserCredentials[] = [];
    const failed: Array<{ user: UserProfile; error: string }> = [];
    const liveContext = {
      uidRemap: new Map<string, string>(),
      usersSnapshot: [...allUsers],
      hqsSnapshot: [...hqs],
      routesSnapshot: [...routes],
      dealersSnapshot: [...dealers],
      visitsSnapshot: [...visits],
      followUpsSnapshot: [...followUps],
    };

    const total = options.targetUsers.length;
    for (let i = 0; i < total; i++) {
      const target = options.targetUsers[i];
      options.onProgress(i, total, target.displayName);
      const nextPassword =
        options.strategy === 'default'
          ? options.sharedPassword
          : generateTemporaryPassword(10);
      try {
        const creds = await rotateEmployeeCredentials(
          target,
          {
            password: nextPassword,
            reason: options.mode,
            silentToast: true,
          },
          liveContext
        );
        succeeded.push(creds);
      } catch (err) {
        let friendly =
          options.mode === 'activate'
            ? 'Unable to activate Employee ID login.'
            : 'Unable to regenerate password.';
        if (err instanceof Error && err.message) {
          if (err.message.trim().startsWith('{')) {
            try {
              const parsed = JSON.parse(err.message) as {
                error?: string;
                path?: string;
              };
              friendly = parsed.error
                ? `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`
                : friendly;
            } catch {
              friendly = err.message;
            }
          } else {
            friendly = err.message;
          }
        }
        failed.push({ user: target, error: friendly });
      }
      options.onProgress(i + 1, total, target.displayName);
    }

    if (succeeded.length > 0) {
      setToastMessage(
        options.mode === 'activate'
          ? `Activated ${succeeded.length} user${succeeded.length === 1 ? '' : 's'}${failed.length > 0 ? ` (${failed.length} failed)` : ''}. Ready to share on WhatsApp.`
          : `Regenerated passwords for ${succeeded.length} user${succeeded.length === 1 ? '' : 's'}${failed.length > 0 ? ` (${failed.length} failed)` : ''}. Ready to share on WhatsApp.`
      );
    }

    return { succeeded, failed };
  };

  const handleAdminQuickSaveMobile = async (uid: string, mobile: string) => {
    if (!isAdmin) return;
    const normalizedMobile = normalizeMobileInput(mobile);
    const path = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), {
        mobile: normalizedMobile,
        updatedAt: serverTimestamp(),
      });
      setToastMessage('Mobile number saved. Ready to send on WhatsApp.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminToggleUserBlock = async (targetUser: UserProfile) => {
    if (
      !isAdmin ||
      targetUser.uid === authUser?.uid ||
      Boolean(primaryAdminUid && targetUser.uid === primaryAdminUid)
    ) {
      return;
    }
    const prevStatus: UserStatus = isUserBlocked(targetUser) ? 'blocked' : 'active';
    const nextStatus: UserStatus = prevStatus === 'blocked' ? 'active' : 'blocked';
    const path = `users/${targetUser.uid}`;
    try {
      const matchingInvite = userInvites.find(
        (inv) => normalizeEmail(inv.email) === normalizeEmail(targetUser.email)
      );
      if (matchingInvite) {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', targetUser.uid), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'userInvites', matchingInvite.id), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } else {
        await updateDoc(doc(db, 'users', targetUser.uid), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await recordAdminAuditLog({
        entityType: 'user',
        entityId: targetUser.uid,
        entityName: targetUser.displayName,
        action: nextStatus === 'blocked' ? 'block' : 'unblock',
        summary: `Status: ${statusLabel(prevStatus)} → ${statusLabel(nextStatus)}`,
        changes: [`Status: ${statusLabel(prevStatus)} → ${statusLabel(nextStatus)}`],
      });
      setToastMessage(
        nextStatus === 'blocked'
          ? `Blocked ${targetUser.displayName}. Workspace access revoked.`
          : `Unblocked ${targetUser.displayName}. Workspace access restored.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminUpdateInviteRole = async (invite: UserInvite, role: UserRole) => {
    if (
      !isAdmin ||
      !isValidUserRole(role) ||
      normalizeUserRole(invite.role) === normalizeUserRole(role)
    ) {
      return;
    }
    const path = `userInvites/${invite.id}`;
    const nextIsField = isFieldRole({ role });
    const clearsHq = !nextIsField && (Boolean(invite.hqId) || Boolean(invite.hqName));
    const validatedMgr = resolveValidatedManager(
      undefined,
      role,
      invite.managerId ?? '',
      allUsers
    );
    const nextSupervisorIds = validatedMgr.managerId
      ? computeSupervisorIds(null, validatedMgr.managerId, allUsers)
      : [];
    const diff = buildFieldChangeEntries([
      { label: 'Role', before: roleLabel(invite.role), after: roleLabel(role) },
      ...(clearsHq
        ? [{ label: 'HQ', before: invite.hqName || invite.hqId, after: '' }]
        : []),
      ...(validatedMgr.managerId !== (invite.managerId ?? '')
        ? [
            {
              label: 'Reports To',
              before: invite.managerName || 'None',
              after: validatedMgr.managerName || 'None',
            },
          ]
        : []),
    ]);
    try {
      await updateDoc(doc(db, 'userInvites', invite.id), {
        role,
        ...(nextIsField ? {} : { hqId: '', hqName: '' }),
        managerId: validatedMgr.managerId,
        managerName: validatedMgr.managerName,
        supervisorIds: nextSupervisorIds,
        updatedAt: serverTimestamp(),
      });
      await recordAdminAuditLog({
        entityType: 'invite',
        entityId: invite.id,
        entityName: invite.displayName,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(`${invite.displayName} updated to ${formatRoleLabel(role)}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminUpdateInviteManager = async (
    invite: UserInvite,
    managerId: string
  ) => {
    if (!isAdmin || !isFieldRole(invite)) return;
    const validatedMgr = resolveValidatedManager(
      undefined,
      invite.role,
      managerId,
      allUsers
    );
    if (validatedMgr.managerId === (invite.managerId ?? '')) return;

    const nextSupervisorIds = validatedMgr.managerId
      ? computeSupervisorIds(null, validatedMgr.managerId, allUsers)
      : [];
    const path = `userInvites/${invite.id}`;
    const diff = buildFieldChangeEntries([
      {
        label: 'Reports To',
        before: invite.managerName || 'None',
        after: validatedMgr.managerName || 'None',
      },
    ]);
    try {
      await updateDoc(doc(db, 'userInvites', invite.id), {
        managerId: validatedMgr.managerId,
        managerName: validatedMgr.managerName,
        supervisorIds: nextSupervisorIds,
        updatedAt: serverTimestamp(),
      });
      await recordAdminAuditLog({
        entityType: 'invite',
        entityId: invite.id,
        entityName: invite.displayName,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(
        validatedMgr.managerName
          ? `${invite.displayName} (invited) now reports to ${validatedMgr.managerName}.`
          : `Cleared reporting manager for ${invite.displayName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminUpdateInviteHQ = async (invite: UserInvite, hqId: string) => {
    if (!isAdmin || !isSalesperson(invite) || invite.hqId === hqId) return;
    const targetHq = hqId ? hqs.find((h) => h.id === hqId) : undefined;
    if (hqId && !targetHq) return;
    const path = `userInvites/${invite.id}`;
    const diff = buildFieldChangeEntries([
      { label: 'HQ', before: invite.hqName, after: targetHq?.name ?? '' },
    ]);
    try {
      await updateDoc(doc(db, 'userInvites', invite.id), {
        hqId: targetHq?.id ?? '',
        hqName: sanitizeText(targetHq?.name ?? '', FIELD_LIMITS.name),
        updatedAt: serverTimestamp(),
      });
      await recordAdminAuditLog({
        entityType: 'invite',
        entityId: invite.id,
        entityName: invite.displayName,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(
        targetHq
          ? `${invite.displayName} mapped to ${targetHq.name}.`
          : `Unassigned HQ for ${invite.displayName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminToggleInviteBlock = async (invite: UserInvite) => {
    if (!isAdmin) return;
    const prevStatus: UserStatus = isUserBlocked(invite) ? 'blocked' : 'active';
    const nextStatus: UserStatus = prevStatus === 'blocked' ? 'active' : 'blocked';
    const path = `userInvites/${invite.id}`;
    try {
      await updateDoc(doc(db, 'userInvites', invite.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await recordAdminAuditLog({
        entityType: 'invite',
        entityId: invite.id,
        entityName: invite.displayName,
        action: nextStatus === 'blocked' ? 'block' : 'unblock',
        summary: `Status: ${statusLabel(prevStatus)} → ${statusLabel(nextStatus)}`,
        changes: [`Status: ${statusLabel(prevStatus)} → ${statusLabel(nextStatus)}`],
      });
      setToastMessage(
        nextStatus === 'blocked'
          ? `Blocked ${invite.displayName} (${invite.email}).`
          : `Unblocked ${invite.displayName} (${invite.email}).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminDeleteInvite = async (invite: UserInvite) => {
    if (!isAdmin) return;
    const path = `userInvites/${invite.id}`;
    try {
      await deleteDoc(doc(db, 'userInvites', invite.id));
      await recordAdminAuditLog({
        entityType: 'invite',
        entityId: invite.id,
        entityName: invite.displayName,
        action: 'delete',
        summary: `Removed invite for ${invite.email}`,
        changes: [`Removed pending invite (${invite.email})`],
      });
      setToastMessage(`Removed pre-registered user ${invite.displayName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleAdminDeleteUser = async (targetUser: UserProfile) => {
    if (
      !isAdmin ||
      targetUser.uid === authUser?.uid ||
      Boolean(primaryAdminUid && targetUser.uid === primaryAdminUid)
    ) {
      return;
    }
    const path = `users/${targetUser.uid}`;
    try {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (batch) => {
          batch.delete(doc(db, 'users', targetUser.uid));
        },
      ];
      const matchingInvite = userInvites.find(
        (inv) => normalizeEmail(inv.email) === normalizeEmail(targetUser.email)
      );
      if (matchingInvite) {
        ops.push((batch) => {
          batch.delete(doc(db, 'userInvites', matchingInvite.id));
        });
      }

      const remainingUsers = allUsers.filter((u) => u.uid !== targetUser.uid);
      appendHierarchyCascadeOps(ops, remainingUsers, new Set([targetUser.uid]));

      await commitBatchedUpdates(ops);
      const deletedEmpId = getDisplayEmployeeId(targetUser);
      if (deletedEmpId) {
        try {
          await deleteDoc(doc(db, 'employeeLogins', deletedEmpId));
        } catch {
          // Ignore if directory entry did not exist
        }
      }
      if (adminScopeUserId === targetUser.uid) {
        setAdminScopeUserId('all');
      }
      const empLabel = getDisplayEmployeeId(targetUser) || targetUser.displayName;
      await recordAdminAuditLog({
        entityType: 'user',
        entityId: targetUser.uid,
        entityName: targetUser.displayName,
        action: 'delete',
        summary: `Removed employee account (${empLabel})`,
        changes: [`Removed user (${empLabel})`],
      });
      setToastMessage(`Removed ${targetUser.displayName} from workspace.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleAdminReassignRoute = async (route: Route, newUserId: string) => {
    if (!isAdmin || route.assignedUserId === newUserId) return;
    const newUser = allUsers.find(
      (u) => u.uid === newUserId && isSalesperson(u)
    );
    if (!newUser) {
      setToastMessage('Routes can only be assigned to a registered Salesperson.');
      return;
    }
    const oldUser = allUsers.find((u) => u.uid === route.assignedUserId);
    const path = `routes/${route.id}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'routes', route.id), {
        assignedUserId: newUser.uid,
        assignedUserName: sanitizeText(newUser.displayName, FIELD_LIMITS.name),
        ownerId: newUser.uid,
        updatedAt: serverTimestamp(),
      });

      if (oldUser && oldUser.uid !== newUser.uid) {
        batch.update(doc(db, 'users', oldUser.uid), {
          assignedRouteIds: oldUser.assignedRouteIds.filter((id) => id !== route.id),
          updatedAt: serverTimestamp(),
        });
      }

      const nextNewUserRoutes = Array.from(
        new Set([...newUser.assignedRouteIds, route.id])
      ).slice(0, FIELD_LIMITS.maxAssignedRoutes);
      batch.update(doc(db, 'users', newUser.uid), {
        assignedRouteIds: nextNewUserRoutes,
        updatedAt: serverTimestamp(),
      });

      const routeDealers = dealers.filter((d) => d.routeId === route.id);
      for (const dealer of routeDealers) {
        batch.update(doc(db, 'dealers', dealer.id), {
          ownerId: newUser.uid,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      const diff = buildFieldChangeEntries([
        {
          label: 'Salesperson',
          before: route.assignedUserName,
          after: newUser.displayName,
        },
      ]);
      await recordAdminAuditLog({
        entityType: 'route',
        entityId: route.id,
        entityName: route.name,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(
        `Assigned ${route.name} (${routeDealers.length} dealers) to ${newUser.displayName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminReassignDealerRoute = async (dealer: Dealer, newRouteId: string) => {
    if (!isAdmin || dealer.routeId === newRouteId) return;
    const targetRoute = routes.find((r) => r.id === newRouteId);
    if (!targetRoute) return;
    const path = `dealers/${dealer.id}`;
    try {
      await updateDoc(doc(db, 'dealers', dealer.id), {
        routeId: targetRoute.id,
        routeName: sanitizeText(targetRoute.name, FIELD_LIMITS.name),
        hqId: targetRoute.hqId,
        hqName: sanitizeText(targetRoute.hqName, FIELD_LIMITS.name),
        ownerId: targetRoute.assignedUserId || dealer.ownerId,
        updatedAt: serverTimestamp(),
      });
      const diff = buildFieldChangeEntries([
        { label: 'Route', before: dealer.routeName, after: targetRoute.name },
        { label: 'HQ', before: dealer.hqName, after: targetRoute.hqName },
      ]);
      await recordAdminAuditLog({
        entityType: 'dealer',
        entityId: dealer.id,
        entityName: dealer.name,
        action: 'update',
        summary: diff.summary,
        changes: diff.changes,
      });
      setToastMessage(`Moved ${dealer.name} to ${targetRoute.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteDealer = async (dealer: Dealer) => {
    const path = `dealers/${dealer.id}`;
    try {
      await deleteDoc(doc(db, 'dealers', dealer.id));
      if (selectedDealerId === dealer.id) {
        setSelectedDealerId(null);
      }
      if (isAdmin) {
        await recordAdminAuditLog({
          entityType: 'dealer',
          entityId: dealer.id,
          entityName: dealer.name,
          action: 'delete',
          summary: `Removed dealer ${dealer.name} (${dealer.code})`,
          changes: [`Removed dealer (${dealer.code} · ${dealer.routeName})`],
        });
      }
      setToastMessage(`Removed dealer ${dealer.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleCreateHQ = async (input: HQFormInput) => {
    if (!isAdmin || !authUser) return;
    const id = makeDocId('hq');
    const path = `hqs/${id}`;
    const safeCode = sanitizeText(input.code.toUpperCase(), FIELD_LIMITS.code);
    const safeName = sanitizeText(input.name, FIELD_LIMITS.name);
    const safeCity = sanitizeText(input.city, FIELD_LIMITS.city);
    try {
      await setDoc(doc(db, 'hqs', id), {
        code: safeCode,
        name: safeName,
        city: safeCity,
        state: sanitizeText(input.state, FIELD_LIMITS.state),
        address: sanitizeText(input.address, FIELD_LIMITS.address),
        ownerId: authUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordAdminAuditLog({
        entityType: 'hq',
        entityId: id,
        entityName: safeName,
        action: 'create',
        summary: `Created HQ ${safeCode} — ${safeName}`,
        changes: [`Code: ${safeCode}`, `City: ${safeCity}`],
      });
      setToastMessage(`Added HQ ${input.name.trim()}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleDeleteHQ = async (hqId: string) => {
    if (!isAdmin) return;
    const path = `hqs/${hqId}`;
    const targetHq = hqs.find((h) => h.id === hqId);
    try {
      await deleteDoc(doc(db, 'hqs', hqId));
      await recordAdminAuditLog({
        entityType: 'hq',
        entityId: hqId,
        entityName: targetHq?.name || hqId,
        action: 'delete',
        summary: `Removed HQ ${targetHq?.name || hqId}`,
        changes: [`Removed headquarters (${targetHq?.code || hqId})`],
      });
      setToastMessage('Headquarters removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleCreateRoute = async (input: RouteFormInput) => {
    if (!isAdmin || !authUser) return;
    const parentHq = mergedHqs.find((h) => h.id === input.hqId);
    if (!parentHq) return;

    const targetUser = input.assignedUserId
      ? allUsers.find((u) => u.uid === input.assignedUserId && isSalesperson(u))
      : undefined;
    if (!targetUser) {
      setToastMessage('Routes can only be assigned to a registered Salesperson.');
      return;
    }

    const id = makeDocId('rt');
    const path = `routes/${id}`;
    const safeCode = sanitizeText(input.code.toUpperCase(), FIELD_LIMITS.code);
    const safeName = sanitizeText(input.name, FIELD_LIMITS.name);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'routes', id), {
        code: safeCode,
        name: safeName,
        hqId: parentHq.id,
        hqName: sanitizeText(parentHq.name, FIELD_LIMITS.name),
        assignedUserId: targetUser.uid,
        assignedUserName: sanitizeText(targetUser.displayName, FIELD_LIMITS.name),
        visitDay: sanitizeText(input.visitDay, FIELD_LIMITS.visitDay),
        status: input.status,
        ownerId: targetUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const nextAssigned = Array.from(
        new Set([...targetUser.assignedRouteIds, id])
      ).slice(0, FIELD_LIMITS.maxAssignedRoutes);
      batch.update(doc(db, 'users', targetUser.uid), {
        assignedRouteIds: nextAssigned,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      await recordAdminAuditLog({
        entityType: 'route',
        entityId: id,
        entityName: safeName,
        action: 'create',
        summary: `Created route ${safeCode} under ${parentHq.name}`,
        changes: [
          `HQ: ${parentHq.name}`,
          `Salesperson: ${targetUser.displayName}`,
          `Visit Day: ${input.visitDay}`,
        ],
      });
      setToastMessage(
        `Route ${input.name.trim()} assigned to ${targetUser.displayName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleToggleRouteStatus = async (route: Route) => {
    if (!isAdmin) return;
    const nextStatus = route.status === 'Active' ? 'Paused' : 'Active';
    const path = `routes/${route.id}`;
    try {
      await updateDoc(doc(db, 'routes', route.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await recordAdminAuditLog({
        entityType: 'route',
        entityId: route.id,
        entityName: route.name,
        action: 'update',
        summary: `Status: ${route.status} → ${nextStatus}`,
        changes: [`Status: ${route.status} → ${nextStatus}`],
      });
      setToastMessage(`Route ${route.name} marked ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteRoute = async (routeId: string) => {
    if (!isAdmin || !authUser) return;
    const targetRoute = routes.find((r) => r.id === routeId);
    const assignedUser = targetRoute
      ? allUsers.find((u) => u.uid === targetRoute.assignedUserId)
      : undefined;
    const path = `routes/${routeId}`;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'routes', routeId));
      if (assignedUser) {
        const nextAssigned = assignedUser.assignedRouteIds.filter((id) => id !== routeId);
        batch.update(doc(db, 'users', assignedUser.uid), {
          assignedRouteIds: nextAssigned,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await recordAdminAuditLog({
        entityType: 'route',
        entityId: routeId,
        entityName: targetRoute?.name || routeId,
        action: 'delete',
        summary: `Removed route ${targetRoute?.name || routeId}`,
        changes: [`Removed route (${targetRoute?.code || routeId})`],
      });
      setToastMessage('Route removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const unreadNotificationsCount = useMemo(
    () => countUnreadNotifications(notifications),
    [notifications]
  );

  const emitOrderNotifications = async (params: {
    owner: Pick<UserProfile, 'uid' | 'displayName' | 'managerId' | 'supervisorIds'>;
    visitId: string;
    dealer: Dealer;
    orderDate: string;
    dispatchDate: string;
    orderValue: number;
    itemCount: number;
    purpose: Visit['purpose'];
    source: OrderNotificationSource;
  }) => {
    if (!authUser || !profile) return;
    const planned = planOrderNotifications({
      actor: profile,
      owner: params.owner,
      actorIsAdmin: isAdmin,
      visitId: params.visitId,
      dealerId: params.dealer.id,
      dealerName: params.dealer.name,
      dealerCode: params.dealer.code,
      routeName: params.dealer.routeName,
      orderDate: params.orderDate,
      dispatchDate: params.dispatchDate,
      orderValue: params.orderValue,
      itemCount: params.itemCount,
      purpose: params.purpose,
      source: params.source,
    });
    if (planned.length === 0) return;

    try {
      const batch = writeBatch(db);
      for (const notif of planned) {
        batch.set(doc(db, 'notifications', notif.id), {
          recipientUid: notif.recipientUid,
          eventType: notif.eventType,
          orderSource: notif.orderSource,
          visitId: notif.visitId,
          dealerId: notif.dealerId,
          dealerName: notif.dealerName,
          dealerCode: notif.dealerCode,
          routeName: notif.routeName,
          orderDate: notif.orderDate,
          dispatchDate: notif.dispatchDate,
          orderValue: notif.orderValue,
          itemCount: notif.itemCount,
          ownerUid: notif.ownerUid,
          ownerName: notif.ownerName,
          actorUid: notif.actorUid,
          actorName: notif.actorName,
          title: notif.title,
          message: notif.message,
          read: false,
          readAtIso: '',
          createdAtIso: notif.createdAtIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      // Never block or revert a saved order if notification fan-out fails
      console.error('Failed to send order notifications:', err);
    }
  };

  const handleMarkNotificationRead = async (notificationId: string) => {
    if (!authUser) return;
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        read: true,
        readAtIso: new Date().toISOString().slice(0, 40),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error('Failed to mark notification read:', err);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!authUser) return;
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    const nowIso = new Date().toISOString().slice(0, 40);
    try {
      const batch = writeBatch(db);
      for (const n of unread.slice(0, 100)) {
        batch.update(doc(db, 'notifications', n.id), {
          read: true,
          readAtIso: nowIso,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      console.error('Failed to mark all notifications read:', err);
    }
  };

  const handleDeleteNotification = async (notificationId: string) => {
    if (!authUser) return;
    try {
      await deleteDoc(doc(db, 'notifications', notificationId));
    } catch (err) {
      console.error('Failed to dismiss notification:', err);
    }
  };

  const handleSelectNotification = async (item: OrderNotification) => {
    if (!item.read) {
      void handleMarkNotificationRead(item.id);
    }
    setNotificationsPanelOpen(false);
    const matchedVisit = visits.find((v) => v.id === item.visitId);
    if (matchedVisit) {
      setSelectedVisitAutoEditOrder(false);
      setSelectedVisitId(matchedVisit.id);
      return;
    }
    setActiveSection('orders');
  };

  const handleCreateVisit = async (input: VisitFormInput) => {
    if (!authUser) return;
    const dealer = dealersById.get(input.dealerId);
    if (!dealer) return;

    const validIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
    const safeRouteId =
      dealer.routeId && validIdRe.test(dealer.routeId.trim())
        ? dealer.routeId.trim()
        : '';
    const safeHqId =
      dealer.hqId && validIdRe.test(dealer.hqId.trim())
        ? dealer.hqId.trim()
        : '';
    const dealerRoute = safeRouteId
      ? routes.find((r) => r.id === safeRouteId)
      : undefined;

    const usersPool = isAdmin ? allUsers : accessibleUsers;
    const ownerCandidates = [
      input.assignedOwnerId,
      dealer.ownerId,
      dealerRoute?.assignedUserId,
      dealerRoute?.ownerId,
      authUser.uid,
    ].filter((uid): uid is string => typeof uid === 'string' && uid.trim().length > 0);
    const ownerUid =
      ownerCandidates.find((uid) =>
        canScheduleVisitFor(profile, uid, usersPool, isAdmin)
      ) ?? authUser.uid;
    const assigneeProfile = usersPool.find((u) => u.uid === ownerUid);
    const nowTime = getCurrentTimeHHMM();
    const visitId = makeDocId('vis');
    const cleanOrderItems = sanitizeVisitOrderItems(input.orderItems ?? []);
    const parsedManualOrder = input.orderValue.trim() ? Number(input.orderValue) : 0;
    const safeManualOrder = Number.isFinite(parsedManualOrder)
      ? Math.max(0, Math.min(100_000_000, Math.round(parsedManualOrder * 100) / 100))
      : 0;
    const orderSummary = calculateOrderSummary(
      cleanOrderItems,
      safeManualOrder,
      cleanOrderItems.length > 0
        ? {
            discountType: input.discountType ?? 'percent',
            discountPercent: input.discountPercent ?? 0,
            discountAmount: input.discountAmount ?? 0,
          }
        : undefined
    );
    const rawFinalOrderValue =
      cleanOrderItems.length > 0 ? orderSummary.grandTotal : safeManualOrder;
    const finalOrderValue = Number.isFinite(rawFinalOrderValue)
      ? Math.max(0, Math.min(100_000_000, Math.round(rawFinalOrderValue * 100) / 100))
      : 0;

    const currentDealerProductIds = sanitizeProductIds(
      dealer.productIds ?? [],
      validProductIdSet
    );
    const mergedDealerProductIds = mergeDealerProductIds(
      currentDealerProductIds,
      input.newlyMappedProductIds ?? [],
      validProductIdSet
    );
    const mappedNewCount = Math.max(
      0,
      mergedDealerProductIds.length - currentDealerProductIds.length
    );
    const canUpdateDealerProducts =
      mappedNewCount > 0 &&
      (isAdmin ||
        dealer.ownerId === authUser.uid ||
        (hasSubordinates && accessibleUidSet.has(dealer.ownerId)) ||
        Boolean(dealerRoute));
    const hasFollowUp = Boolean(
      input.followUpTitle && input.followUpTitle.trim() && input.followUpDueDate
    );

    const safeDate = input.date.trim();
    const safeScheduledTime = /^\d{2}:\d{2}$/.test((input.scheduledTime ?? '').trim())
      ? (input.scheduledTime ?? '').trim()
      : nowTime;
    const safeCheckInTime =
      input.status === 'In Progress' || input.status === 'Completed' ? nowTime : '';
    const safeCheckOutTime = input.status === 'Completed' ? nowTime : '';
    const isTelephonic = input.purpose === 'Telephonic Order';
    const safeNotes = sanitizeText(input.notes, FIELD_LIMITS.visitNotes);
    const safeOutcome =
      isTelephonic && input.status === 'Completed'
        ? 'Telephonic order received'
        : '';
    const hasOrderPayload = cleanOrderItems.length > 0 || finalOrderValue > 0;
    const rawDispatchDate = (input.dispatchDate ?? '').trim();
    const safeDispatchDate = hasOrderPayload
      ? /^\d{4}-\d{2}-\d{2}$/.test(rawDispatchDate)
        ? rawDispatchDate
        : getDefaultDispatchDateForDealer(dealer, routes, safeDate).date
      : '';
    const visitPayload = {
      dealerId: dealer.id,
      routeId: safeRouteId,
      hqId: safeHqId,
      date: safeDate,
      scheduledTime: safeScheduledTime,
      purpose: input.purpose,
      status: input.status,
      checkInTime: safeCheckInTime,
      checkOutTime: safeCheckOutTime,
      orderValue: finalOrderValue,
      orderItems: cleanOrderItems,
      discountType: orderSummary.discountType,
      discountPercent: orderSummary.discountPercent,
      discountAmount: orderSummary.discountAmount,
      dispatchDate: safeDispatchDate,
      notes: safeNotes,
      outcome: safeOutcome,
      ownerId: ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const useMultiWriteBatch = canUpdateDealerProducts || hasFollowUp;

    const path = `visits/${visitId}`;
    try {
      if (!useMultiWriteBatch) {
        await setDoc(doc(db, 'visits', visitId), visitPayload);
      } else {
        const batch = writeBatch(db);
        batch.set(doc(db, 'visits', visitId), visitPayload);

        if (canUpdateDealerProducts) {
          batch.update(doc(db, 'dealers', dealer.id), {
            productIds: mergedDealerProductIds,
            updatedAt: serverTimestamp(),
          });
        }

        if (hasFollowUp) {
          const fuId = makeDocId('fu');
          batch.set(doc(db, 'followUps', fuId), {
            dealerId: dealer.id,
            visitId,
            title: sanitizeText(input.followUpTitle ?? '', FIELD_LIMITS.followUpTitle),
            dueDate: (input.followUpDueDate ?? '').trim(),
            priority: 'Normal',
            completed: false,
            completedDate: '',
            ownerId: ownerUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
      }
      setVisitModalOpen(false);
      const assignedNote =
        ownerUid !== authUser.uid && assigneeProfile
          ? ` (assigned to ${assigneeProfile.displayName})`
          : '';
      const hasOrder = cleanOrderItems.length > 0 || finalOrderValue > 0;
      if (hasOrder) {
        const orderOwnerProfile = assigneeProfile ?? {
          uid: ownerUid,
          displayName: profile?.displayName || 'Salesperson',
          managerId: ownerUid === profile?.uid ? profile?.managerId : '',
          supervisorIds: ownerUid === profile?.uid ? profile?.supervisorIds : [],
        };
        void emitOrderNotifications({
          owner: orderOwnerProfile,
          visitId,
          dealer,
          orderDate: safeDate,
          dispatchDate: safeDispatchDate,
          orderValue: finalOrderValue,
          itemCount: cleanOrderItems.length,
          purpose: input.purpose,
          source: 'field',
        });
        setConfirmedOrder({
          visitId,
          dealerId: dealer.id,
          dealerName: dealer.name,
          dealerCode: dealer.code,
          dealerPhone: dealer.phone,
          dealerRouteName: dealer.routeName,
          date: safeDate,
          purpose: input.purpose,
          salespersonName:
            assigneeProfile?.displayName || profile?.displayName || '',
          orderItems: cleanOrderItems,
          orderValue: finalOrderValue,
          discountType: orderSummary.discountType,
          discountPercent: orderSummary.discountPercent,
          discountAmount: orderSummary.discountAmount,
          dispatchDate: safeDispatchDate,
          notes: safeNotes,
        });
      }
      setToastMessage(
        hasOrder
          ? `${isTelephonic ? 'Telephonic order' : 'Order'} confirmed & saved for ${dealer.name} (${formatCurrencyExact(finalOrderValue)}). Ready to send on WhatsApp.`
          : canUpdateDealerProducts
            ? `Logged visit for ${dealer.name}${assignedNote} and mapped ${mappedNewCount} new product${mappedNewCount === 1 ? '' : 's'}.`
            : `Scheduled visit for ${dealer.name}${assignedNote}.`
      );
    } catch (err) {
      const firstItem = cleanOrderItems[0];
      handleFirestoreError(err, OperationType.CREATE, path, {
        actorRole: profile?.role ?? null,
        actorStatus: profile?.status ?? null,
        isAdmin,
        ownerUid,
        requestedOwnerId: input.assignedOwnerId ?? null,
        dealerId: dealer.id,
        dealerOwnerId: dealer.ownerId,
        routeId: safeRouteId,
        routeAssignedUserId: dealerRoute?.assignedUserId ?? null,
        routeOwnerId: dealerRoute?.ownerId ?? null,
        hqId: safeHqId,
        date: safeDate,
        scheduledTime: safeScheduledTime,
        checkInTime: safeCheckInTime,
        checkOutTime: safeCheckOutTime,
        discountType: orderSummary.discountType,
        discountPercent: orderSummary.discountPercent,
        discountAmount: orderSummary.discountAmount,
        notesLen: safeNotes.length,
        outcomeLen: safeOutcome.length,
        writeMode: useMultiWriteBatch ? 'batch' : 'setDoc',
        mappedNewCount,
        canUpdateDealerProducts,
        hasFollowUp,
        orderItemCount: cleanOrderItems.length,
        firstOrderItem: firstItem
          ? {
              productId: firstItem.productId,
              productCodeLen: firstItem.productCode.length,
              productNameLen: firstItem.productName.length,
              packSizeLen: firstItem.packSize.length,
              quantity: firstItem.quantity,
              freeQuantity: firstItem.freeQuantity ?? 0,
              unitPrice: firstItem.unitPrice,
              gstPercent: firstItem.gstPercent ?? 0,
              taxableAmount: firstItem.taxableAmount ?? 0,
              gstAmount: firstItem.gstAmount ?? 0,
              lineTotal: firstItem.lineTotal,
            }
          : null,
        orderValue: finalOrderValue,
        status: input.status,
        purpose: input.purpose,
      });
    }
  };

  const handleCreateBulkVisits = async (
    items: BulkVisitBatchItem[]
  ): Promise<{ createdCount: number }> => {
    if (!authUser || !profile || items.length === 0) {
      return { createdCount: 0 };
    }
    const usersPool = isAdmin ? allUsers : accessibleUsers;
    const validIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
    const nowTime = getCurrentTimeHHMM();
    const firstItem = items[0];
    const requestedOwner = firstItem.ownerId || authUser.uid;
    const ownerAllowed = canScheduleVisitFor(
      profile,
      requestedOwner,
      usersPool,
      isAdmin
    );
    const resolvedOwnerUid = ownerAllowed ? requestedOwner : authUser.uid;
    const assigneeProfile = usersPool.find((u) => u.uid === resolvedOwnerUid);

    const CHUNK_SIZE = 4;
    let createdCount = 0;
    let lastPath = 'visits/bulk';

    try {
      for (let i = 0; i < items.length; i += CHUNK_SIZE) {
        const chunk = items.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (let idx = 0; idx < chunk.length; idx += 1) {
          const item = chunk[idx];
          const dealer = dealersById.get(item.dealerId);
          if (!dealer) continue;

          const visitId = `${makeDocId('vis')}_${idx}`;
          lastPath = `visits/${visitId}`;
          const safeRouteId =
            dealer.routeId && validIdRe.test(dealer.routeId.trim())
              ? dealer.routeId.trim()
              : '';
          const safeHqId =
            dealer.hqId && validIdRe.test(dealer.hqId.trim())
              ? dealer.hqId.trim()
              : '';
          const itemOwner = canScheduleVisitFor(
            profile,
            item.ownerId || resolvedOwnerUid,
            usersPool,
            isAdmin
          )
            ? item.ownerId || resolvedOwnerUid
            : authUser.uid;

          batch.set(doc(db, 'visits', visitId), {
            dealerId: dealer.id,
            routeId: safeRouteId,
            hqId: safeHqId,
            date: item.date,
            scheduledTime: nowTime,
            purpose: item.purpose,
            status: item.status,
            checkInTime:
              item.status === 'In Progress' || item.status === 'Completed'
                ? nowTime
                : '',
            checkOutTime: item.status === 'Completed' ? nowTime : '',
            orderValue: 0,
            orderItems: [],
            discountType: 'percent',
            discountPercent: 0,
            discountAmount: 0,
            notes: sanitizeText(item.notes, FIELD_LIMITS.visitNotes),
            outcome: '',
            ownerId: itemOwner,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdCount += 1;
        }
        await batch.commit();
      }

      const assigneeLabel = assigneeProfile?.displayName || profile.displayName;
      setToastMessage(
        `Created ${createdCount} visit${createdCount === 1 ? '' : 's'} for ${assigneeLabel} on ${firstItem.date}.`
      );
      return { createdCount };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, lastPath, {
        actorRole: profile.role,
        isAdmin,
        requestedOwner,
        resolvedOwnerUid,
        batchCount: items.length,
        date: firstItem.date,
      });
    }
  };

  const handleShareMyLocation = async (options?: {
    source?: LocationCaptureSource;
    context?: string;
    silent?: boolean;
  }) => {
    if (!authUser) return;
    const silent = Boolean(options?.silent);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (!silent) {
        setToastMessage('GPS geolocation is not supported on this device or browser.');
      }
      return;
    }

    if (!silent) {
      setSharingLocation(true);
    }

    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 60000,
        });
      });

      const lat = Number(position.coords.latitude.toFixed(6));
      const lng = Number(position.coords.longitude.toFixed(6));
      if (!hasValidGpsCoords(lat, lng)) {
        if (!silent) {
          setToastMessage('Unable to read valid GPS coordinates.');
        }
        return;
      }

      const accuracyMeters = sanitizeLocationAccuracy(position.coords.accuracy);
      const updatedAtIso = new Date().toISOString().slice(0, LOCATION_LIMITS.updatedAt);
      const source: LocationCaptureSource = options?.source ?? 'manual';
      const context = sanitizeText(
        options?.context ?? 'Manual GPS share',
        LOCATION_LIMITS.context
      );

      const path = `users/${authUser.uid}`;
      try {
        await updateDoc(doc(db, 'users', authUser.uid), {
          lastKnownLat: lat,
          lastKnownLng: lng,
          lastKnownAccuracyMeters: accuracyMeters,
          lastKnownUpdatedAt: updatedAtIso,
          lastKnownSource: source,
          lastKnownContext: context,
          updatedAt: serverTimestamp(),
        });
        if (!silent) {
          setToastMessage('Updated your last known GPS location.');
        }
      } catch (err) {
        if (!silent) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    } catch (geoErr) {
      if (!silent) {
        const code =
          typeof geoErr === 'object' && geoErr !== null && 'code' in geoErr
            ? Number((geoErr as { code: number }).code)
            : 0;
        if (code === 1) {
          setToastMessage(
            'Location permission denied. Enable browser location access to share GPS.'
          );
        } else {
          setToastMessage('Could not acquire GPS location. Please try again.');
        }
      }
    } finally {
      if (!silent) {
        setSharingLocation(false);
      }
    }
  };

  const handleClearMyLocation = async () => {
    if (!authUser) return;
    setSharingLocation(true);
    const path = `users/${authUser.uid}`;
    try {
      await updateDoc(doc(db, 'users', authUser.uid), {
        lastKnownLat: null,
        lastKnownLng: null,
        lastKnownAccuracyMeters: null,
        lastKnownUpdatedAt: '',
        lastKnownSource: '',
        lastKnownContext: '',
        updatedAt: serverTimestamp(),
      });
      setToastMessage('Cleared your shared GPS location.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setSharingLocation(false);
    }
  };

  const handleSetDailyRoute = async (route: Route) => {
    if (!authUser || !profile) return;
    if (!canSelectRoute(profile, route, accessibleUsers, isAdmin)) return;
    setSavingDailyRoute(true);
    const path = `users/${authUser.uid}`;
    try {
      await updateDoc(doc(db, 'users', authUser.uid), {
        dailyRouteDate: todayIso,
        dailyRouteId: route.id,
        dailyRouteName: sanitizeText(route.name, FIELD_LIMITS.name),
        updatedAt: serverTimestamp(),
      });
      setDailyRouteModalOpen(false);
      const assigneeSuffix =
        route.assignedUserId &&
        route.assignedUserId !== authUser.uid &&
        route.assignedUserName
          ? ` (${route.assignedUserName})`
          : '';
      setToastMessage(
        `Today's route set to ${route.code} — ${route.name}${assigneeSuffix}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path, {
        actorRole: profile.role,
        actorStatus: profile.status ?? null,
        isAdmin,
        todayIso,
        routeId: route.id,
        routeAssignedUserId: route.assignedUserId ?? null,
        routeOwnerId: route.ownerId ?? null,
        inAssignedRoutes: (profile.assignedRouteIds ?? []).includes(route.id),
      });
    } finally {
      setSavingDailyRoute(false);
    }
  };

  const handleClearDailyRoute = async () => {
    if (!authUser) return;
    setSavingDailyRoute(true);
    const path = `users/${authUser.uid}`;
    try {
      await updateDoc(doc(db, 'users', authUser.uid), {
        dailyRouteDate: '',
        dailyRouteId: '',
        dailyRouteName: '',
        updatedAt: serverTimestamp(),
      });
      setDailyRouteDismissedDate(todayIso);
      setDailyRouteModalOpen(false);
      setToastMessage("Cleared today's route.");
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setSavingDailyRoute(false);
    }
  };

  const handleCheckIn = async (visitId: string) => {
    const nowTime = getCurrentTimeHHMM();
    const targetVisit = visits.find((v) => v.id === visitId);
    const dealer = targetVisit ? dealersById.get(targetVisit.dealerId) : undefined;
    const path = `visits/${visitId}`;
    try {
      await updateDoc(doc(db, 'visits', visitId), {
        status: 'In Progress',
        checkInTime: nowTime,
        updatedAt: serverTimestamp(),
      });
      setToastMessage('Checked in to visit.');

      if (
        typeof navigator !== 'undefined' &&
        navigator.permissions &&
        typeof navigator.permissions.query === 'function'
      ) {
        void navigator.permissions
          .query({ name: 'geolocation' })
          .then((status) => {
            if (status.state === 'granted') {
              void handleShareMyLocation({
                source: 'checkin',
                context: dealer ? `Checked in at ${dealer.name}` : 'Dealer visit check-in',
                silent: true,
              });
            }
          })
          .catch(() => {
            // Ignore permissions API errors on unsupported browsers
          });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleCompleteVisit = async (payload: {
    visitId: string;
    orderValue: number;
    orderItems: VisitOrderItem[];
    discountType?: Visit['discountType'];
    discountPercent?: number;
    discountAmount?: number;
    newlyMappedProductIds: string[];
    outcome: string;
    notes: string;
    followUpTitle?: string;
    followUpDueDate?: string;
    dispatchDate?: string;
  }) => {
    if (!authUser) return;
    const targetVisit = visits.find((v) => v.id === payload.visitId);
    if (!targetVisit) return;
    if (
      !isAdmin &&
      targetVisit.status !== 'Scheduled' &&
      targetVisit.status !== 'In Progress'
    ) {
      setCompletingVisitId(null);
      setToastMessage(
        targetVisit.status === 'Completed'
          ? 'This visit is already marked as completed.'
          : 'Cancelled visits cannot be completed.'
      );
      return;
    }
    const dealer = dealersById.get(targetVisit.dealerId);

    const nowTime = getCurrentTimeHHMM();
    const rawCheckIn = (targetVisit.checkInTime ?? '').trim();
    const rawScheduled = (targetVisit.scheduledTime ?? '').trim();
    const safeCheckInTime = /^\d{2}:\d{2}$/.test(rawCheckIn)
      ? rawCheckIn
      : /^\d{2}:\d{2}$/.test(rawScheduled)
        ? rawScheduled
        : nowTime;
    const cleanOrderItems = sanitizeVisitOrderItems(payload.orderItems ?? []);
    const safeRawOrderValue = Number.isFinite(payload.orderValue)
      ? Math.max(0, Math.min(200_000_000, Math.round(payload.orderValue * 100) / 100))
      : 0;
    const orderSummary = calculateOrderSummary(
      cleanOrderItems,
      safeRawOrderValue,
      cleanOrderItems.length > 0
        ? {
            discountType: payload.discountType ?? 'percent',
            discountPercent: payload.discountPercent ?? 0,
            discountAmount: payload.discountAmount ?? 0,
          }
        : undefined
    );
    const finalOrderValue =
      cleanOrderItems.length > 0
        ? orderSummary.grandTotal
        : safeRawOrderValue;
    const hasOrderPayload = cleanOrderItems.length > 0 || finalOrderValue > 0;
    const rawDispatchDate = (payload.dispatchDate ?? targetVisit.dispatchDate ?? '').trim();
    const safeDispatchDate = hasOrderPayload
      ? /^\d{4}-\d{2}-\d{2}$/.test(rawDispatchDate)
        ? rawDispatchDate
        : getDefaultDispatchDateForDealer(dealer, routes, targetVisit.date).date
      : '';

    const currentDealerProductIds = dealer
      ? sanitizeProductIds(dealer.productIds ?? [], validProductIdSet)
      : [];
    const mergedDealerProductIds = dealer
      ? mergeDealerProductIds(
          currentDealerProductIds,
          payload.newlyMappedProductIds ?? [],
          validProductIdSet
        )
      : [];
    const mappedNewCount = dealer
      ? Math.max(0, mergedDealerProductIds.length - currentDealerProductIds.length)
      : 0;

    const shouldUpdateDealerProducts = Boolean(
      dealer &&
        mappedNewCount > 0 &&
        (isAdmin ||
          dealer.ownerId === authUser.uid ||
          (hasSubordinates && accessibleUidSet.has(dealer.ownerId)))
    );
    const trimmedFollowUpTitle = (payload.followUpTitle ?? '').trim();
    const trimmedFollowUpDueDate = (payload.followUpDueDate ?? '').trim();
    const shouldCreateFollowUp = Boolean(
      trimmedFollowUpTitle && /^\d{4}-\d{2}-\d{2}$/.test(trimmedFollowUpDueDate)
    );

    const path = `visits/${payload.visitId}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'visits', payload.visitId), {
        status: 'Completed',
        checkInTime: safeCheckInTime,
        checkOutTime: nowTime,
        orderValue: finalOrderValue,
        orderItems: cleanOrderItems,
        discountType: orderSummary.discountType,
        discountPercent: orderSummary.discountPercent,
        discountAmount: orderSummary.discountAmount,
        dispatchDate: safeDispatchDate,
        outcome: sanitizeText(payload.outcome || targetVisit.outcome, FIELD_LIMITS.outcome),
        notes: sanitizeText(payload.notes, FIELD_LIMITS.visitNotes),
        updatedAt: serverTimestamp(),
      });

      if (shouldUpdateDealerProducts && dealer) {
        batch.update(doc(db, 'dealers', dealer.id), {
          productIds: mergedDealerProductIds,
          updatedAt: serverTimestamp(),
        });
      }

      if (shouldCreateFollowUp) {
        const fuId = makeDocId('fu');
        batch.set(doc(db, 'followUps', fuId), {
          dealerId: targetVisit.dealerId,
          visitId: targetVisit.id,
          title: sanitizeText(trimmedFollowUpTitle, FIELD_LIMITS.followUpTitle),
          dueDate: trimmedFollowUpDueDate,
          priority: 'Normal',
          completed: false,
          completedDate: '',
          ownerId: targetVisit.ownerId || authUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setCompletingVisitId(null);
      const hadOrderBefore =
        targetVisit.orderValue > 0 || (targetVisit.orderItems?.length ?? 0) > 0;
      const hasOrder = Boolean(
        dealer && (cleanOrderItems.length > 0 || finalOrderValue > 0)
      );
      if (hasOrder && dealer) {
        const usersPool = isAdmin ? allUsers : accessibleUsers;
        const ownerUid = targetVisit.ownerId || authUser.uid;
        const ownerProfile = usersPool.find((u) => u.uid === ownerUid);
        if (!hadOrderBefore) {
          void emitOrderNotifications({
            owner: ownerProfile ?? {
              uid: ownerUid,
              displayName: profile?.displayName || 'Salesperson',
              managerId: ownerUid === profile?.uid ? profile?.managerId : '',
              supervisorIds: ownerUid === profile?.uid ? profile?.supervisorIds : [],
            },
            visitId: targetVisit.id,
            dealer,
            orderDate: targetVisit.date,
            dispatchDate: safeDispatchDate,
            orderValue: finalOrderValue,
            itemCount: cleanOrderItems.length,
            purpose: targetVisit.purpose,
            source: 'completed',
          });
        }
        setConfirmedOrder({
          visitId: targetVisit.id,
          dealerId: dealer.id,
          dealerName: dealer.name,
          dealerCode: dealer.code,
          dealerPhone: dealer.phone,
          dealerRouteName: dealer.routeName,
          date: targetVisit.date,
          purpose: targetVisit.purpose,
          salespersonName:
            ownerProfile?.displayName || profile?.displayName || '',
          orderItems: cleanOrderItems,
          orderValue: finalOrderValue,
          discountType: orderSummary.discountType,
          discountPercent: orderSummary.discountPercent,
          discountAmount: orderSummary.discountAmount,
          dispatchDate: safeDispatchDate,
          notes: sanitizeText(payload.notes, FIELD_LIMITS.visitNotes),
        });
      }
      setToastMessage(
        hasOrder && dealer
          ? `Order confirmed & saved for ${dealer.name} (${formatCurrencyExact(finalOrderValue)}). Ready to send on WhatsApp.`
          : mappedNewCount > 0
            ? `Visit completed and mapped ${mappedNewCount} new product${mappedNewCount === 1 ? '' : 's'} to ${dealer?.name ?? 'dealer'}.`
            : 'Visit marked as completed.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path, {
        actorRole: profile?.role ?? '',
        isAdmin,
        visitOwnerId: targetVisit.ownerId,
        visitStatus: targetVisit.status,
        visitPurpose: targetVisit.purpose,
        dealerId: targetVisit.dealerId,
        dealerOwnerId: dealer?.ownerId ?? '',
        dealerRouteId: dealer?.routeId ?? '',
        includedDealerUpdate: shouldUpdateDealerProducts,
        includedFollowUpCreate: shouldCreateFollowUp,
        mappedNewCount,
        orderItemsCount: cleanOrderItems.length,
        orderValue: finalOrderValue,
        dispatchDate: safeDispatchDate,
        checkInTime: safeCheckInTime,
        checkOutTime: nowTime,
      });
    }
  };

  const handleCancelVisit = async (visitId: string) => {
    const path = `visits/${visitId}`;
    try {
      await updateDoc(doc(db, 'visits', visitId), {
        status: 'Cancelled',
        updatedAt: serverTimestamp(),
      });
      setToastMessage('Visit cancelled.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleReopenVisit = async (visitId: string) => {
    const path = `visits/${visitId}`;
    try {
      await updateDoc(doc(db, 'visits', visitId), {
        status: 'Scheduled',
        checkInTime: '',
        checkOutTime: '',
        updatedAt: serverTimestamp(),
      });
      setToastMessage('Visit reopened as scheduled.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleUpdateVisitNotes = async (visitId: string, notes: string) => {
    const path = `visits/${visitId}`;
    try {
      await updateDoc(doc(db, 'visits', visitId), {
        notes: sanitizeText(notes, FIELD_LIMITS.visitNotes),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleUpdateVisitOrder = async (
    visit: Visit,
    orderItems: VisitOrderItem[],
    orderValue: number,
    newlyMappedProductIds: string[],
    discount?: {
      discountType: 'percent' | 'amount';
      discountPercent: number;
      discountAmount: number;
    },
    dispatchDate?: string
  ) => {
    if (!authUser) return;
    const usersPool = isAdmin ? allUsers : accessibleUsers;
    if (!canEditVisitOrder(profile, visit, usersPool, isAdmin)) return;
    const dealer = dealersById.get(visit.dealerId);
    const cleanOrderItems = sanitizeVisitOrderItems(orderItems);
    const orderSummary = calculateOrderSummary(
      cleanOrderItems,
      Math.max(0, orderValue),
      cleanOrderItems.length > 0 ? discount : undefined
    );
    const finalOrderValue =
      cleanOrderItems.length > 0
        ? orderSummary.grandTotal
        : Math.max(0, orderValue);
    const hasOrderPayload = cleanOrderItems.length > 0 || finalOrderValue > 0;
    const rawDispatchDate = (dispatchDate ?? visit.dispatchDate ?? '').trim();
    const safeDispatchDate = hasOrderPayload
      ? /^\d{4}-\d{2}-\d{2}$/.test(rawDispatchDate)
        ? rawDispatchDate
        : getDefaultDispatchDateForDealer(dealer, routes, visit.date).date
      : '';

    const currentDealerProductIds = dealer
      ? sanitizeProductIds(dealer.productIds ?? [], validProductIdSet)
      : [];
    const mergedDealerProductIds = dealer
      ? mergeDealerProductIds(
          currentDealerProductIds,
          newlyMappedProductIds,
          validProductIdSet
        )
      : [];
    const mappedNewCount = dealer
      ? Math.max(0, mergedDealerProductIds.length - currentDealerProductIds.length)
      : 0;

    const path = `visits/${visit.id}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'visits', visit.id), {
        orderValue: finalOrderValue,
        orderItems: cleanOrderItems,
        discountType: orderSummary.discountType,
        discountPercent: orderSummary.discountPercent,
        discountAmount: orderSummary.discountAmount,
        dispatchDate: safeDispatchDate,
        updatedAt: serverTimestamp(),
      });

      if (
        dealer &&
        mappedNewCount > 0 &&
        (isAdmin ||
          dealer.ownerId === authUser.uid ||
          (hasSubordinates && accessibleUidSet.has(dealer.ownerId)))
      ) {
        batch.update(doc(db, 'dealers', dealer.id), {
          productIds: mergedDealerProductIds,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setSelectedVisitAutoEditOrder(false);
      const hadOrderBefore =
        visit.orderValue > 0 || (visit.orderItems?.length ?? 0) > 0;
      const hasOrder = Boolean(
        dealer && (cleanOrderItems.length > 0 || finalOrderValue > 0)
      );
      if (hasOrder && dealer) {
        const ownerUid = visit.ownerId || authUser.uid;
        const ownerProfile = usersPool.find((u) => u.uid === ownerUid);
        if (!hadOrderBefore) {
          void emitOrderNotifications({
            owner: ownerProfile ?? {
              uid: ownerUid,
              displayName: profile?.displayName || 'Salesperson',
              managerId: ownerUid === profile?.uid ? profile?.managerId : '',
              supervisorIds: ownerUid === profile?.uid ? profile?.supervisorIds : [],
            },
            visitId: visit.id,
            dealer,
            orderDate: visit.date,
            dispatchDate: safeDispatchDate,
            orderValue: finalOrderValue,
            itemCount: cleanOrderItems.length,
            purpose: visit.purpose,
            source: 'field',
          });
        }
        setConfirmedOrder({
          visitId: visit.id,
          dealerId: dealer.id,
          dealerName: dealer.name,
          dealerCode: dealer.code,
          dealerPhone: dealer.phone,
          dealerRouteName: dealer.routeName,
          date: visit.date,
          purpose: visit.purpose,
          salespersonName:
            ownerProfile?.displayName || profile?.displayName || '',
          orderItems: cleanOrderItems,
          orderValue: finalOrderValue,
          discountType: orderSummary.discountType,
          discountPercent: orderSummary.discountPercent,
          discountAmount: orderSummary.discountAmount,
          dispatchDate: safeDispatchDate,
          notes: visit.notes,
        });
      }
      setToastMessage(
        hasOrder && dealer
          ? `Order confirmed & updated for ${dealer.name} (${formatCurrencyExact(finalOrderValue)}). Ready to send on WhatsApp.`
          : mappedNewCount > 0
            ? `Saved order and mapped ${mappedNewCount} new product${mappedNewCount === 1 ? '' : 's'} to ${dealer?.name ?? 'dealer'}.`
            : 'Saved visit product order.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path, {
        actorRole: profile?.role ?? '',
        isAdmin,
        visitOwnerId: visit.ownerId,
        visitStatus: visit.status,
        visitPurpose: visit.purpose,
        dealerId: visit.dealerId,
        dealerRouteId: dealer?.routeId ?? '',
        dealerOwnerId: dealer?.ownerId ?? '',
        mappedNewCount,
        orderItemsCount: cleanOrderItems.length,
        orderValue: finalOrderValue,
        dispatchDate: safeDispatchDate,
      });
    }
  };

  const handleUpdateOrderDispatchStatus = async (
    visitIds: string[],
    nextStatus: OrderDispatchStatus
  ) => {
    if (!authUser || !profile || visitIds.length === 0) return;
    const uniqueIds = Array.from(new Set(visitIds.filter(Boolean)));
    const targets = uniqueIds
      .map((id) => visits.find((v) => v.id === id))
      .filter((v): v is Visit => {
        if (!v) return false;
        if (!isAdmin && v.status === 'Cancelled') return false;
        const canAccess =
          isAdmin ||
          v.ownerId === authUser.uid ||
          (hasSubordinates && accessibleUidSet.has(v.ownerId));
        if (!canAccess) return false;
        return normalizeDispatchStatus(v.dispatchStatus) !== nextStatus;
      });

    if (targets.length === 0) return;

    const path = targets.length === 1 ? `visits/${targets[0].id}` : 'visits';
    try {
      if (targets.length === 1) {
        await updateDoc(doc(db, 'visits', targets[0].id), {
          dispatchStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        const batch = writeBatch(db);
        for (const t of targets) {
          batch.update(doc(db, 'visits', t.id), {
            dispatchStatus: nextStatus,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      setToastMessage(
        targets.length === 1
          ? `Dispatch status updated to ${nextStatus}.`
          : `Updated ${targets.length} order${targets.length === 1 ? '' : 's'} to ${nextStatus}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path, {
        actorRole: profile.role ?? '',
        isAdmin,
        targetCount: targets.length,
        nextDispatchStatus: nextStatus,
      });
    }
  };

  const handleDeleteVisit = async (visitId: string) => {
    const path = `visits/${visitId}`;
    const targetVisit = visits.find((v) => v.id === visitId);
    const dealer = targetVisit ? dealersById.get(targetVisit.dealerId) : undefined;
    try {
      await deleteDoc(doc(db, 'visits', visitId));
      setSelectedVisitId(null);
      if (isAdmin) {
        await recordAdminAuditLog({
          entityType: 'visit',
          entityId: visitId,
          entityName: dealer?.name || visitId,
          action: 'delete',
          summary: `Removed visit${targetVisit ? ` on ${targetVisit.date}` : ''}`,
          changes: [
            `Removed ${targetVisit?.purpose || 'visit'}${targetVisit ? ` (${targetVisit.date})` : ''}`,
          ],
        });
      }
      setToastMessage('Visit removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const resolveFallbackHq = () => {
    const validProfileHq =
      profile?.hqId && mergedHqs.some((h) => h.id === profile.hqId)
        ? mergedHqs.find((h) => h.id === profile.hqId)
        : undefined;
    return {
      hqId: validProfileHq?.id ?? '',
      hqName: validProfileHq?.name || 'Unassigned HQ',
    };
  };

  const handleCreateDealer = async (input: DealerFormInput) => {
    if (!authUser || !profile) return;
    const trimmedRouteId = input.routeId.trim();
    const route = trimmedRouteId
      ? routes.find((r) => r.id === trimmedRouteId)
      : undefined;
    if (trimmedRouteId && !route) return;
    if (route && !canSelectRoute(profile, route, accessibleUsers, isAdmin)) {
      return;
    }

    const validIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
    const safeRouteId =
      route && validIdRe.test(route.id.trim()) ? route.id.trim() : '';
    const fallbackHq = resolveFallbackHq();
    const rawAssignedHqId = (route ? route.hqId : fallbackHq.hqId).trim();
    const assignedHqId = validIdRe.test(rawAssignedHqId) ? rawAssignedHqId : '';
    const assignedHqName = route ? route.hqName : fallbackHq.hqName;
    const resolvedOwnerId = resolveDealerOwnerForRoute({
      actorUid: authUser.uid,
      route,
      accessibleUidSet,
      isAdmin,
    });

    const id = makeDocId('dlr');
    const code = sanitizeText(generateNextDealerCode(dealers), FIELD_LIMITS.code);
    const safeTier: Dealer['tier'] =
      input.tier === 'Platinum' || input.tier === 'Gold' || input.tier === 'Standard'
        ? input.tier
        : 'Standard';
    const safeCreditStatus: Dealer['creditStatus'] =
      input.creditStatus === 'Review' ? 'Review' : 'Good';
    const parsedCadence = Number(input.visitCadenceDays);
    const safeCadence =
      Number.isFinite(parsedCadence) && parsedCadence >= 1 && parsedCadence <= 180
        ? Math.round(parsedCadence)
        : 14;
    const gps = parseGpsCoordinatePair(input.latitude ?? '', input.longitude ?? '');
    const productIds = sanitizeProductIds(input.productIds ?? [], validProductIdSet);
    const path = `dealers/${id}`;
    const payload = {
      code,
      name: sanitizeText(input.name, FIELD_LIMITS.dealerName),
      contactName: sanitizeText(input.contactName, FIELD_LIMITS.contactName),
      phone: sanitizeText(input.phone, FIELD_LIMITS.phone),
      email: sanitizeText(input.email, FIELD_LIMITS.email),
      city: sanitizeText(input.city, FIELD_LIMITS.city),
      address: sanitizeText(input.address, FIELD_LIMITS.address),
      latitude: gps.latitude,
      longitude: gps.longitude,
      routeId: safeRouteId,
      routeName: sanitizeText(route?.name ?? 'Unassigned Route', FIELD_LIMITS.name),
      hqId: assignedHqId,
      hqName: sanitizeText(assignedHqName, FIELD_LIMITS.name),
      tier: safeTier,
      creditStatus: safeCreditStatus,
      visitCadenceDays: safeCadence,
      productIds,
      notes: sanitizeText(input.notes, FIELD_LIMITS.notes),
      ownerId: resolvedOwnerId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'dealers', id), payload);
      setDealerModalOpen(false);
      setEditingDealer(null);
      setToastMessage(`Added ${input.name.trim()} (${code}).`);
    } catch (err) {
      const ownerProfile = usersPoolById.get(resolvedOwnerId);
      handleFirestoreError(err, OperationType.CREATE, path, {
        actorRole: profile.role,
        actorStatus: profile.status ?? 'active',
        actorHqId: profile.hqId,
        isAdmin,
        routeId: safeRouteId,
        routeAssignedUserId: route?.assignedUserId ?? '',
        routeOwnerId: route?.ownerId ?? '',
        routeHqId: route?.hqId ?? '',
        resolvedOwnerId,
        ownerInAccessibleSet: accessibleUidSet.has(resolvedOwnerId),
        ownerManagerId: ownerProfile?.managerId ?? '',
        ownerSupervisorIds: ownerProfile?.supervisorIds ?? [],
        assignedHqId,
        subordinateCount: subordinateUsers.length,
        hasGps: gps.latitude !== null && gps.longitude !== null,
        cadence: safeCadence,
        productCount: productIds.length,
        codeLen: code.length,
        nameLen: payload.name.length,
        contactLen: payload.contactName.length,
        cityLen: payload.city.length,
      });
    }
  };

  const handleBulkCreateDealers = async (params: {
    items: BulkDealerPreparedPayload[];
    filename: string;
    onProgress: (created: number, total: number) => void;
  }) => {
    if (!authUser || !profile || !isAdmin) {
      throw new Error('Only Administrators can bulk-upload dealers.');
    }
    const { items, filename, onProgress } = params;
    if (items.length === 0) {
      return { createdCount: 0, filename };
    }

    const validIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
    const liveRoutesById = new Map(routes.map((r) => [r.id, r]));
    const liveHqsById = new Map(hqs.map((h) => [h.id, h]));
    // Keep batches small (5 docs) so Firestore security rule exists()/get() lookups
    // for routes & HQs never exceed Firestore's 20-lookup per-batch ceiling.
    const chunkSize = 5;
    let createdCount = 0;

    for (let offset = 0; offset < items.length; offset += chunkSize) {
      const slice = items.slice(offset, offset + chunkSize);
      const batch = writeBatch(db);
      for (let idx = 0; idx < slice.length; idx += 1) {
        const item = slice[idx];
        const id = makeDocId('dlr');
        const matchedRoute =
          item.routeId && validIdRe.test(item.routeId)
            ? liveRoutesById.get(item.routeId)
            : undefined;
        const safeRouteId = matchedRoute ? matchedRoute.id : '';
        const candidateHqId = matchedRoute
          ? matchedRoute.hqId
          : item.hqId && validIdRe.test(item.hqId)
            ? item.hqId
            : '';
        const matchedHq = candidateHqId
          ? liveHqsById.get(candidateHqId)
          : undefined;
        const safeHqId =
          matchedRoute && matchedRoute.hqId && validIdRe.test(matchedRoute.hqId)
            ? matchedRoute.hqId
            : matchedHq
              ? matchedHq.id
              : '';
        const safeOwnerId =
          item.ownerId && validIdRe.test(item.ownerId)
            ? item.ownerId
            : authUser.uid;
        const safeTier: Dealer['tier'] =
          item.tier === 'Platinum' ||
          item.tier === 'Gold' ||
          item.tier === 'Standard'
            ? item.tier
            : 'Standard';
        const safeCredit: Dealer['creditStatus'] =
          item.creditStatus === 'Review' ? 'Review' : 'Good';
        const safeCadence =
          Number.isFinite(item.visitCadenceDays) &&
          item.visitCadenceDays >= 1 &&
          item.visitCadenceDays <= 180
            ? Math.round(item.visitCadenceDays)
            : 14;
        const hasGps =
          typeof item.latitude === 'number' &&
          typeof item.longitude === 'number' &&
          Number.isFinite(item.latitude) &&
          Number.isFinite(item.longitude);
        const sanitizedCode = sanitizeText(item.code, FIELD_LIMITS.code);
        const safeCode =
          sanitizedCode.length >= 2
            ? sanitizedCode
            : `DLR-${Date.now().toString().slice(-5)}${idx}`;

        batch.set(doc(db, 'dealers', id), {
          code: safeCode,
          name: sanitizeText(item.name, FIELD_LIMITS.dealerName),
          contactName: sanitizeText(item.contactName, FIELD_LIMITS.contactName),
          phone: sanitizeText(item.phone, FIELD_LIMITS.phone),
          email: sanitizeText(item.email, FIELD_LIMITS.email),
          city: sanitizeText(item.city, FIELD_LIMITS.city),
          address: sanitizeText(item.address, FIELD_LIMITS.address),
          latitude: hasGps ? item.latitude : null,
          longitude: hasGps ? item.longitude : null,
          routeId: safeRouteId,
          routeName: sanitizeText(
            matchedRoute?.name || 'Unassigned Route',
            FIELD_LIMITS.name
          ),
          hqId: safeHqId,
          hqName: sanitizeText(
            matchedRoute?.hqName || matchedHq?.name || 'Unassigned HQ',
            FIELD_LIMITS.name
          ),
          tier: safeTier,
          creditStatus: safeCredit,
          visitCadenceDays: safeCadence,
          productIds: [],
          notes: sanitizeText(item.notes, FIELD_LIMITS.notes),
          ownerId: safeOwnerId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        createdCount += slice.length;
        onProgress(createdCount, items.length);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'dealers', {
          bulkBatchSize: slice.length,
          offset,
          filename,
        });
      }
    }

    await recordAdminAuditLog({
      entityType: 'dealer',
      entityId: 'bulk_upload',
      entityName: `Bulk Upload (${createdCount} dealers)`,
      action: 'create',
      summary: `Bulk created ${createdCount} dealer${createdCount === 1 ? '' : 's'} from ${filename}`,
      changes: items
        .slice(0, 10)
        .map((d) => `${d.code} · ${d.name} (${d.city}) -> ${d.routeName}`),
    });

    setToastMessage(
      `Successfully created ${createdCount} dealer${createdCount === 1 ? '' : 's'} from ${filename}.`
    );
    return { createdCount, filename };
  };

  const handleUpdateDealer = async (dealer: Dealer, input: DealerFormInput) => {
    if (!authUser || !profile) return;
    const trimmedRouteId = input.routeId.trim();
    const route = trimmedRouteId
      ? routes.find((r) => r.id === trimmedRouteId)
      : undefined;
    if (trimmedRouteId && !route && trimmedRouteId !== dealer.routeId) return;
    if (route && !canSelectRoute(profile, route, accessibleUsers, isAdmin)) {
      return;
    }

    const validIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
    const fallbackHq = resolveFallbackHq();
    const rawNextRouteId = route
      ? route.id.trim()
      : trimmedRouteId === ''
        ? ''
        : dealer.routeId.trim();
    const nextRouteId = validIdRe.test(rawNextRouteId) ? rawNextRouteId : '';
    const nextRouteName = route
      ? sanitizeText(route.name, FIELD_LIMITS.name)
      : trimmedRouteId === ''
        ? 'Unassigned Route'
        : sanitizeText(dealer.routeName || 'Unassigned Route', FIELD_LIMITS.name);
    const rawNextHqId = (
      route
        ? route.hqId
        : trimmedRouteId === ''
          ? fallbackHq.hqId
          : dealer.hqId
    ).trim();
    const nextHqId = validIdRe.test(rawNextHqId) ? rawNextHqId : '';
    const nextHqName = route
      ? sanitizeText(route.hqName, FIELD_LIMITS.name)
      : trimmedRouteId === ''
        ? sanitizeText(fallbackHq.hqName, FIELD_LIMITS.name)
        : sanitizeText(dealer.hqName || fallbackHq.hqName, FIELD_LIMITS.name);

    const nextName = sanitizeText(input.name, FIELD_LIMITS.dealerName);
    const nextContact = sanitizeText(input.contactName, FIELD_LIMITS.contactName);
    const nextPhone = sanitizeText(input.phone, FIELD_LIMITS.phone);
    const nextEmail = sanitizeText(input.email, FIELD_LIMITS.email);
    const nextCity = sanitizeText(input.city, FIELD_LIMITS.city);
    const nextAddress = sanitizeText(input.address, FIELD_LIMITS.address);
    const nextNotes = sanitizeText(input.notes, FIELD_LIMITS.notes);
    const nextTier: Dealer['tier'] =
      input.tier === 'Platinum' || input.tier === 'Gold' || input.tier === 'Standard'
        ? input.tier
        : dealer.tier;
    const nextCreditStatus: Dealer['creditStatus'] =
      (input.creditStatus ?? dealer.creditStatus) === 'Review' ? 'Review' : 'Good';
    const parsedCadence = Number(input.visitCadenceDays);
    const nextCadence =
      Number.isFinite(parsedCadence) && parsedCadence >= 1 && parsedCadence <= 180
        ? Math.round(parsedCadence)
        : dealer.visitCadenceDays || 14;
    const gps = parseGpsCoordinatePair(input.latitude ?? '', input.longitude ?? '');
    const nextProductIds = sanitizeProductIds(
      input.productIds ?? dealer.productIds ?? [],
      validProductIdSet
    );
    const prevProductIds = sanitizeProductIds(dealer.productIds ?? [], validProductIdSet);
    const nextOwnerId = resolveDealerOwnerForRoute({
      actorUid: authUser.uid,
      route,
      existingOwnerId: dealer.ownerId,
      accessibleUidSet,
      isAdmin,
    });
    const shouldUpdateOwner = nextOwnerId !== dealer.ownerId;

    const path = `dealers/${dealer.id}`;
    try {
      await updateDoc(doc(db, 'dealers', dealer.id), {
        name: nextName,
        contactName: nextContact,
        phone: nextPhone,
        email: nextEmail,
        city: nextCity,
        address: nextAddress,
        latitude: gps.latitude,
        longitude: gps.longitude,
        routeId: nextRouteId,
        routeName: nextRouteName,
        hqId: nextHqId,
        hqName: nextHqName,
        tier: nextTier,
        creditStatus: nextCreditStatus,
        visitCadenceDays: nextCadence,
        productIds: nextProductIds,
        notes: nextNotes,
        ...(shouldUpdateOwner ? { ownerId: nextOwnerId } : {}),
        updatedAt: serverTimestamp(),
      });

      if (isAdmin) {
        const diff = buildFieldChangeEntries([
          { label: 'Name', before: dealer.name, after: nextName },
          { label: 'Contact', before: dealer.contactName, after: nextContact },
          { label: 'Phone', before: dealer.phone, after: nextPhone },
          { label: 'City', before: dealer.city, after: nextCity },
          { label: 'Route', before: dealer.routeName, after: nextRouteName },
          { label: 'HQ', before: dealer.hqName, after: nextHqName },
          { label: 'Tier', before: dealer.tier, after: nextTier },
          { label: 'Credit Status', before: dealer.creditStatus, after: nextCreditStatus },
          {
            label: 'Cadence',
            before: `${dealer.visitCadenceDays}d`,
            after: `${nextCadence}d`,
          },
          {
            label: 'Products',
            before: `${prevProductIds.length}`,
            after: `${nextProductIds.length}`,
          },
        ]);
        if (diff.changes.length > 0) {
          await recordAdminAuditLog({
            entityType: 'dealer',
            entityId: dealer.id,
            entityName: nextName,
            action: 'update',
            summary: diff.summary,
            changes: diff.changes,
          });
        }
      }

      setDealerModalOpen(false);
      setEditingDealer(null);
      setToastMessage(`Updated dealer ${nextName}.`);
    } catch (err) {
      const ownerProfile = usersPoolById.get(nextOwnerId);
      let rawExistingMeta: Record<string, unknown> = {};
      try {
        const snap = await getDoc(doc(db, 'dealers', dealer.id));
        if (snap.exists()) {
          const raw = snap.data() as Record<string, unknown>;
          rawExistingMeta = {
            existingKeys: Object.keys(raw).sort(),
            hasCreatedAt: 'createdAt' in raw,
            createdAtType:
              raw.createdAt && typeof raw.createdAt === 'object' && 'toMillis' in (raw.createdAt as object)
                ? 'timestamp'
                : typeof raw.createdAt,
            existingCodeLen: typeof raw.code === 'string' ? raw.code.length : -1,
          };
        }
      } catch {
        // Ignore diagnostic lookup failure
      }
      handleFirestoreError(err, OperationType.UPDATE, path, {
        actorRole: profile.role,
        actorStatus: profile.status ?? 'active',
        isAdmin,
        prevOwnerId: dealer.ownerId,
        nextOwnerId,
        shouldUpdateOwner,
        prevRouteId: dealer.routeId,
        nextRouteId,
        routeAssignedUserId: route?.assignedUserId ?? '',
        routeOwnerId: route?.ownerId ?? '',
        routeHqId: route?.hqId ?? '',
        nextHqId,
        ownerInAccessibleSet: accessibleUidSet.has(nextOwnerId),
        ownerManagerId: ownerProfile?.managerId ?? '',
        ownerSupervisorIds: ownerProfile?.supervisorIds ?? [],
        subordinateCount: subordinateUsers.length,
        nameLen: nextName.length,
        contactLen: nextContact.length,
        cityLen: nextCity.length,
        phoneLen: nextPhone.length,
        emailLen: nextEmail.length,
        addressLen: nextAddress.length,
        notesLen: nextNotes.length,
        tier: nextTier,
        creditStatus: nextCreditStatus,
        cadence: nextCadence,
        hasGps: gps.latitude !== null && gps.longitude !== null,
        productCount: nextProductIds.length,
        ...rawExistingMeta,
      });
    }
  };

  const handleUpdateDealerLocation = async (
    dealer: Dealer,
    latitude: number | null,
    longitude: number | null
  ) => {
    if (!authUser) return;
    const valid = hasValidGpsCoords(latitude, longitude);
    const matchedRoute = dealer.routeId
      ? routes.find((r) => r.id === dealer.routeId)
      : undefined;
    const normalizedOwnerId =
      !isAdmin && !accessibleUidSet.has(dealer.ownerId)
        ? resolveDealerOwnerForRoute({
            actorUid: authUser.uid,
            route: matchedRoute,
            existingOwnerId: dealer.ownerId,
            accessibleUidSet,
            isAdmin,
          })
        : null;
    const path = `dealers/${dealer.id}`;
    try {
      await updateDoc(doc(db, 'dealers', dealer.id), {
        latitude: valid ? latitude : null,
        longitude: valid ? longitude : null,
        ...(normalizedOwnerId && normalizedOwnerId !== dealer.ownerId
          ? { ownerId: normalizedOwnerId }
          : {}),
        updatedAt: serverTimestamp(),
      });
      setToastMessage(
        valid
          ? `Saved GPS location for ${dealer.name}.`
          : `Cleared GPS location for ${dealer.name}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleUpdateDealerProducts = async (dealer: Dealer, productIds: string[]) => {
    if (!authUser) return;
    const nextProductIds = sanitizeProductIds(productIds, validProductIdSet);
    const prevProductIds = sanitizeProductIds(dealer.productIds ?? [], validProductIdSet);
    const matchedRoute = dealer.routeId
      ? routes.find((r) => r.id === dealer.routeId)
      : undefined;
    const normalizedOwnerId =
      !isAdmin && !accessibleUidSet.has(dealer.ownerId)
        ? resolveDealerOwnerForRoute({
            actorUid: authUser.uid,
            route: matchedRoute,
            existingOwnerId: dealer.ownerId,
            accessibleUidSet,
            isAdmin,
          })
        : null;
    const path = `dealers/${dealer.id}`;
    try {
      await updateDoc(doc(db, 'dealers', dealer.id), {
        productIds: nextProductIds,
        ...(normalizedOwnerId && normalizedOwnerId !== dealer.ownerId
          ? { ownerId: normalizedOwnerId }
          : {}),
        updatedAt: serverTimestamp(),
      });
      if (isAdmin && prevProductIds.join(',') !== nextProductIds.join(',')) {
        await recordAdminAuditLog({
          entityType: 'dealer',
          entityId: dealer.id,
          entityName: dealer.name,
          action: 'update',
          summary: `Mapped ${nextProductIds.length} product${nextProductIds.length === 1 ? '' : 's'} to ${dealer.name}`,
          changes: [`Products: ${prevProductIds.length} → ${nextProductIds.length}`],
        });
      }
      setToastMessage(
        `Saved ${nextProductIds.length} product${nextProductIds.length === 1 ? '' : 's'} for ${dealer.name}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const openNewProductModal = () => {
    setEditingProduct(null);
    setProductModalOpen(true);
  };

  const openEditProductModal = (product: Product) => {
    setEditingProduct(product);
    setProductModalOpen(true);
  };

  const handleCreateProduct = async (input: ProductFormInput) => {
    if (!authUser || !isAdmin) return;
    const id = makeDocId('prd');
    const code = sanitizeText(input.code, PRODUCT_LIMITS.codeMax).toUpperCase();
    const name = sanitizeText(input.name, PRODUCT_LIMITS.nameMax);
    const packSize = sanitizeText(input.packSize, PRODUCT_LIMITS.packSizeMax);
    const notes = sanitizeText(input.notes, PRODUCT_LIMITS.notesMax);
    const rawMrp = input.mrp.trim() === '' ? 0 : Number(input.mrp);
    const mrp = Number.isFinite(rawMrp)
      ? Math.max(0, Math.min(PRODUCT_LIMITS.maxMrp, Math.round(rawMrp * 100) / 100))
      : 0;
    const { tradePrice, gstPercent, tradePriceWithTax } = sanitizeProductPricing(
      input.tradePrice,
      input.gstPercent
    );
    const path = `products/${id}`;
    try {
      await setDoc(doc(db, 'products', id), {
        code,
        name,
        category: input.category,
        packSize,
        mrp,
        tradePrice,
        gstPercent,
        tradePriceWithTax,
        status: input.status,
        notes,
        ownerId: authUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordAdminAuditLog({
        entityType: 'product',
        entityId: id,
        entityName: name,
        action: 'create',
        summary: `Added product ${name} (${code})`,
        changes: [
          `Code: ${code}`,
          `Category: ${input.category}`,
          `MRP: ₹${mrp}`,
          `Trade Price: ₹${tradePrice}`,
          `GST: ${gstPercent}%`,
          `Trade Price w/ Tax: ₹${tradePriceWithTax}`,
        ],
      });
      setProductModalOpen(false);
      setEditingProduct(null);
      setToastMessage(`Added product ${name} (${code}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleUpdateProduct = async (product: Product, input: ProductFormInput) => {
    if (!authUser || !isAdmin) return;
    const code = sanitizeText(input.code, PRODUCT_LIMITS.codeMax).toUpperCase();
    const name = sanitizeText(input.name, PRODUCT_LIMITS.nameMax);
    const packSize = sanitizeText(input.packSize, PRODUCT_LIMITS.packSizeMax);
    const notes = sanitizeText(input.notes, PRODUCT_LIMITS.notesMax);
    const rawMrp = input.mrp.trim() === '' ? 0 : Number(input.mrp);
    const mrp = Number.isFinite(rawMrp)
      ? Math.max(0, Math.min(PRODUCT_LIMITS.maxMrp, Math.round(rawMrp * 100) / 100))
      : 0;
    const { tradePrice, gstPercent, tradePriceWithTax } = sanitizeProductPricing(
      input.tradePrice,
      input.gstPercent
    );
    const path = `products/${product.id}`;
    try {
      await updateDoc(doc(db, 'products', product.id), {
        code,
        name,
        category: input.category,
        packSize,
        mrp,
        tradePrice,
        gstPercent,
        tradePriceWithTax,
        status: input.status,
        notes,
        updatedAt: serverTimestamp(),
      });
      const prevTradePrice = product.tradePrice ?? 0;
      const prevGstPercent = product.gstPercent ?? 0;
      const prevTradePriceWithTax =
        product.tradePriceWithTax ??
        calculateTradePriceWithTax(prevTradePrice, prevGstPercent);
      const diff = buildFieldChangeEntries([
        { label: 'Code', before: product.code, after: code },
        { label: 'Name', before: product.name, after: name },
        { label: 'Category', before: product.category, after: input.category },
        { label: 'Pack Size', before: product.packSize, after: packSize },
        { label: 'MRP', before: `₹${product.mrp}`, after: `₹${mrp}` },
        { label: 'Trade Price', before: `₹${prevTradePrice}`, after: `₹${tradePrice}` },
        { label: 'GST %', before: `${prevGstPercent}%`, after: `${gstPercent}%` },
        {
          label: 'Trade Price w/ Tax',
          before: `₹${prevTradePriceWithTax}`,
          after: `₹${tradePriceWithTax}`,
        },
        { label: 'Status', before: product.status, after: input.status },
      ]);
      if (diff.changes.length > 0) {
        await recordAdminAuditLog({
          entityType: 'product',
          entityId: product.id,
          entityName: name,
          action: 'update',
          summary: diff.summary,
          changes: diff.changes,
        });
      }
      setProductModalOpen(false);
      setEditingProduct(null);
      setToastMessage(`Updated product ${name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!authUser || !isAdmin) return;
    const path = `products/${product.id}`;
    try {
      const affectedDealers = dealers.filter((d) =>
        (d.productIds ?? []).includes(product.id)
      );
      const batch = writeBatch(db);
      batch.delete(doc(db, 'products', product.id));
      for (const dealer of affectedDealers) {
        const cleaned = sanitizeProductIds(
          (dealer.productIds ?? []).filter((id) => id !== product.id)
        );
        batch.update(doc(db, 'dealers', dealer.id), {
          productIds: cleaned,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await recordAdminAuditLog({
        entityType: 'product',
        entityId: product.id,
        entityName: product.name,
        action: 'delete',
        summary: `Deleted product ${product.name} (${product.code})`,
        changes:
          affectedDealers.length > 0
            ? [`Unmapped from ${affectedDealers.length} dealer(s)`]
            : [`Code: ${product.code}`],
      });
      if (mappingProductId === product.id) {
        setMappingProductId(null);
      }
      if (dealerFilters.productId === product.id) {
        setDealerFilters((prev) => ({ ...prev, productId: 'All' }));
      }
      setToastMessage(`Deleted product ${product.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleMapProductDealers = async (
    product: Product,
    selectedDealerIds: string[]
  ) => {
    if (!authUser) return;
    const selectedSet = new Set(selectedDealerIds);
    const editableDealers = isAdmin
      ? scopedDealers
      : scopedDealers.filter((d) =>
          canManageDealer(profile, d, routes, accessibleUsers, isAdmin)
        );

    const updates: Array<{ dealer: Dealer; nextProductIds: string[] }> = [];
    for (const dealer of editableDealers) {
      const currentIds = sanitizeProductIds(dealer.productIds ?? [], validProductIdSet);
      const hasProduct = currentIds.includes(product.id);
      const shouldHave = selectedSet.has(dealer.id);
      if (hasProduct === shouldHave) continue;
      if (shouldHave) {
        if (currentIds.length >= PRODUCT_LIMITS.maxPerDealer) {
          continue;
        }
        updates.push({
          dealer,
          nextProductIds: sanitizeProductIds(
            [...currentIds, product.id],
            validProductIdSet
          ),
        });
      } else {
        updates.push({
          dealer,
          nextProductIds: sanitizeProductIds(
            currentIds.filter((id) => id !== product.id),
            validProductIdSet
          ),
        });
      }
    }

    if (updates.length === 0) {
      setMappingProductId(null);
      return;
    }

    setSavingProductMapping(true);
    try {
      const chunkSize = 400;
      for (let i = 0; i < updates.length; i += chunkSize) {
        const slice = updates.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const item of slice) {
          const matchedRoute = item.dealer.routeId
            ? routes.find((r) => r.id === item.dealer.routeId)
            : undefined;
          const normalizedOwnerId =
            !isAdmin && !accessibleUidSet.has(item.dealer.ownerId)
              ? resolveDealerOwnerForRoute({
                  actorUid: authUser.uid,
                  route: matchedRoute,
                  existingOwnerId: item.dealer.ownerId,
                  accessibleUidSet,
                  isAdmin,
                })
              : null;
          batch.update(doc(db, 'dealers', item.dealer.id), {
            productIds: item.nextProductIds,
            ...(normalizedOwnerId && normalizedOwnerId !== item.dealer.ownerId
              ? { ownerId: normalizedOwnerId }
              : {}),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      if (isAdmin) {
        await recordAdminAuditLog({
          entityType: 'product',
          entityId: product.id,
          entityName: product.name,
          action: 'update',
          summary: `Updated dealer mapping for ${product.name} (${updates.length} dealer${updates.length === 1 ? '' : 's'})`,
          changes: [`Dealers updated: ${updates.length}`],
        });
      }
      setMappingProductId(null);
      setToastMessage(
        `Updated ${product.name} mapping for ${updates.length} dealer${updates.length === 1 ? '' : 's'}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    } finally {
      setSavingProductMapping(false);
    }
  };

  const handleToggleFollowUp = async (id: string) => {
    const target = followUps.find((f) => f.id === id);
    if (!target) return;
    const nextCompleted = !target.completed;
    const path = `followUps/${id}`;
    try {
      await updateDoc(doc(db, 'followUps', id), {
        completed: nextCompleted,
        completedDate: nextCompleted ? todayIso : '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAddFollowUp = async (input: FollowUpFormInput) => {
    if (!authUser) return;
    const dealer = dealersById.get(input.dealerId);
    const usersPool = isAdmin ? allUsers : accessibleUsers;
    const ownerUid =
      dealer?.ownerId &&
      canScheduleVisitFor(profile, dealer.ownerId, usersPool, isAdmin)
        ? dealer.ownerId
        : authUser.uid;
    const id = makeDocId('fu');
    const path = `followUps/${id}`;
    try {
      await setDoc(doc(db, 'followUps', id), {
        dealerId: input.dealerId,
        visitId: '',
        title: sanitizeText(input.title, FIELD_LIMITS.followUpTitle),
        dueDate: input.dueDate,
        priority: input.priority,
        completed: false,
        completedDate: '',
        ownerId: ownerUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setToastMessage('Follow-up added.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleDeleteFollowUp = async (id: string) => {
    const path = `followUps/${id}`;
    try {
      await deleteDoc(doc(db, 'followUps', id));
      setToastMessage('Follow-up removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const downloadCsv = (rows: Visit[], suffix: string) => {
    const csv = formatVisitsCsv(rows, dealers, routes);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fieldline-${suffix}-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setToastMessage(`Exported ${rows.length} visits to CSV.`);
  };

  const handleExportCsv = () => {
    downloadCsv(filteredVisits, 'visits');
  };

  const handleExportOrgCsv = (ownerFilter: string) => {
    const rows = filterRecordsByOwner(visits, ownerFilter);
    downloadCsv(rows, ownerFilter === 'all' ? 'team-visits' : 'rep-visits');
  };

  const handleOpenOnMap = (stopId: string) => {
    setMapFocusStopId(stopId);
    setActiveSection('map');
  };

  const quotaBanner = mapsQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white flex flex-col">
        {quotaBanner}
        <div className="flex-1 flex items-center justify-center">
          <p className="text-sm text-slate-500">Loading {COMPANY_PROFILE.shortName}...</p>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <>
        {quotaBanner}
        {authPortal === 'admin' ? (
          <AdminLoginPage
            loading={authBusy}
            googleLoading={authGoogleBusy}
            error={authError}
            onSignInWithGoogle={handleAdminGoogleSignIn}
            onSignInWithAdminId={handleAdminEmployeeSignIn}
            onBackToEmployeeLogin={() => navigateAuthPortal('employee')}
            onClearError={() => setAuthError(null)}
          />
        ) : (
          <LoginScreen
            loading={authBusy}
            error={authError}
            onSignInWithEmployeeId={handleEmployeeSignIn}
            onOpenAdminLogin={() => navigateAuthPortal('admin')}
            onClearError={() => setAuthError(null)}
          />
        )}
      </>
    );
  }

  if (!bootstrapReady || !profile) {
    const pendingIdentifier =
      authEmailToEmployeeId(authUser.email) || authUser.email || 'Account';
    return (
      <div className="min-h-screen bg-white flex flex-col">
        {quotaBanner}
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="text-center space-y-3">
            <p className="font-display text-base font-semibold text-slate-900">
              Verifying Account Authorization
            </p>
            <p className="text-xs text-slate-500">
              Loading workspace for{' '}
              <span className="font-mono font-medium text-slate-700">
                {pendingIdentifier}
              </span>
              ...
            </p>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 underline underline-offset-2"
            >
              Switch account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isBlocked) {
    return (
      <>
        {quotaBanner}
        <BlockedAccountScreen
          displayName={profile.displayName}
          identifier={
            getDisplayEmployeeId(profile) ||
            authEmailToEmployeeId(authUser.email) ||
            profile.uid
          }
          onSignOut={() => void handleSignOut()}
        />
      </>
    );
  }

  const totalAdminUsersCount =
    allUsers.length + filterPendingInvites(userInvites, allUsers).length;

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {quotaBanner}
      <div className="flex-1 flex min-w-0">
        <Sidebar
        activeSection={activeSection}
        onSelectSection={(section) => {
          if (section === 'admin') {
            setAdminInitialTab('home');
            setAdminNavKey((n) => n + 1);
          }
          setActiveSection(section);
        }}
        activeReportTab={activeReportTab}
        onSelectReportTab={(tab) => {
          setActiveReportTab(tab);
          setActiveSection('reports');
        }}
        profile={profile}
        isAdmin={isAdmin}
        counts={{
          todayVisits: todayVisits.length,
          todayOrders: todayOrdersCount,
          openFollowUps: openFollowUps.length,
          dealers: scopedDealers.length,
          products: products.length,
          users: totalAdminUsersCount,
        }}
        sharingLocation={sharingLocation}
        onShareLocation={() =>
          void handleShareMyLocation({
            source: 'manual',
            context: 'Manual GPS share',
          })
        }
        onClearLocation={() => void handleClearMyLocation()}
        dailyRoute={activeDailyRoute}
        hasAssignedRoutes={selectableRoutes.length > 0}
        onOpenDailyRoute={() => setDailyRouteModalOpen(true)}
        onEditOwnProfile={() => setSelfProfileModalOpen(true)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        signingOut={signingOut}
        onSignOut={() => setLogoutConfirmOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-6 lg:px-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            {(canGoBack || activeSection !== 'overview') && (
              <button
                type="button"
                data-testid="mobile-header-back-btn"
                onClick={() => {
                  if (canGoBack) {
                    window.history.back();
                  } else {
                    setActiveSection('overview');
                  }
                }}
                aria-label="Go to previous page"
                className="md:hidden p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md shrink-0 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 truncate">
                {COMPANY_PROFILE.shortName}
              </span>
              <span className="text-slate-300 shrink-0" aria-hidden="true">
                /
              </span>
              <span
                className={`truncate ${
                  activeSection === 'reports'
                    ? 'text-slate-500'
                    : 'font-medium text-slate-900'
                }`}
              >
                {SECTION_LABELS[activeSection]}
              </span>
              {activeSection === 'reports' && (
                <>
                  <span className="text-slate-300 shrink-0" aria-hidden="true">
                    /
                  </span>
                  <span className="font-medium text-slate-900 truncate">
                    {getReportSubMenuItem(activeReportTab).label}
                  </span>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="header" />
            <NotificationsBellButton
              unreadCount={unreadNotificationsCount}
              open={notificationsPanelOpen}
              onClick={() => setNotificationsPanelOpen((prev) => !prev)}
            />
            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 text-xs text-slate-600">
              <span className="font-medium text-slate-900 max-w-[140px] truncate">
                {profile.displayName}
              </span>
              <span className="font-mono text-[11px] font-semibold text-slate-500">
                {formatRoleBadge(profile.role)}
              </span>
            </div>
            <button
              type="button"
              disabled={signingOut}
              data-testid="header-logout-btn"
              onClick={() => setLogoutConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:text-red-700 hover:border-red-200 hover:bg-red-50/70 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{signingOut ? 'Logging out...' : 'Logout'}</span>
            </button>
          </div>
        </header>

        <div className="border-b border-slate-200 bg-slate-50/50 px-6 lg:px-10 py-2.5">
          <div className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-2.5">
            {!isAdmin && selectableRoutes.length > 0 ? (
              <button
                type="button"
                onClick={() => setDailyRouteModalOpen(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors min-w-0 max-w-full"
              >
                <RouteIcon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    activeDailyRoute ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">
                  {activeDailyRoute
                    ? `Today's Route: ${activeDailyRoute.code} — ${activeDailyRoute.name}${
                        activeDailyRoute.assignedUserId &&
                        activeDailyRoute.assignedUserId !== profile.uid &&
                        activeDailyRoute.assignedUserName
                          ? ` (${activeDailyRoute.assignedUserName})`
                          : ''
                      }`
                    : "Set Today's Route"}
                </span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => openNewDealerModal()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Dealer</span>
              </button>

              <button
                type="button"
                onClick={() => openTelephonicOrderModal()}
                disabled={dealers.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 hover:border-emerald-400 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Telephonic Order</span>
              </button>

              <button
                type="button"
                onClick={() => openNewVisitModal()}
                disabled={dealers.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Log Visit</span>
              </button>
            </div>
          </div>
        </div>

        <main
          className={`flex-1 px-6 lg:px-10 py-6 lg:py-8 w-full mx-auto ${
            activeSection === 'overview' ||
            activeSection === 'create-visit-log' ||
            activeSection === 'orders' ||
            activeSection === 'admin' ||
            activeSection === 'reports' ||
            activeSection === 'pricelist'
              ? 'max-w-7xl'
              : 'max-w-6xl'
          }`}
        >
          {!isAdmin &&
            hasSubordinates &&
            activeSection !== 'overview' &&
            activeSection !== 'create-visit-log' &&
            activeSection !== 'orders' &&
            activeSection !== 'admin' &&
            activeSection !== 'reports' &&
            activeSection !== 'pricelist' && (
            <div className="mb-6 pb-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="font-mono font-semibold text-slate-900">
                  {formatRoleBadge(profile.role)}
                </span>
                <span>
                  Team view ({accessibleUsers.length - 1} subordinate
                  {accessibleUsers.length - 1 === 1 ? '' : 's'})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="supervisor-team-scope"
                  className="text-xs font-medium text-slate-500 whitespace-nowrap"
                >
                  Viewing:
                </label>
                <select
                  id="supervisor-team-scope"
                  value={effectiveScope}
                  onChange={(e) => setAdminScopeUserId(e.target.value)}
                  className="px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  <option value="all">
                    My Team (Self + {accessibleUsers.length - 1} Subordinate
                    {accessibleUsers.length - 1 === 1 ? '' : 's'})
                  </option>
                  {accessibleUsers.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      [{formatRoleBadge(u.role)}] {u.displayName || u.email}
                      {u.uid === profile.uid ? ' (You)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {isAdmin &&
            activeSection !== 'overview' &&
            activeSection !== 'create-visit-log' &&
            activeSection !== 'orders' &&
            activeSection !== 'admin' &&
            activeSection !== 'reports' &&
            activeSection !== 'pricelist' &&
            adminScopeUserId !== 'all' && (
            <div className="mb-6 pb-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                Inspecting workspace for{' '}
                <strong className="font-semibold text-slate-900">
                  {allUsers.find((u) => u.uid === adminScopeUserId)?.displayName ||
                    'Salesperson'}
                </strong>
              </p>
              <button
                type="button"
                onClick={() => setAdminScopeUserId('all')}
                className="text-xs font-medium text-slate-900 underline underline-offset-2 hover:text-slate-600 whitespace-nowrap"
              >
                Show All Team
              </button>
            </div>
          )}
          {isAdmin && hasLegacySample && activeSection !== 'admin' && (
            <div className="mb-6 pb-5 border-b border-amber-200 bg-amber-50/70 -mx-6 lg:-mx-10 px-6 lg:px-10 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-amber-950">
                  Pre-existing sample records detected in workspace
                </p>
                <p className="mt-0.5 text-xs text-amber-800">
                  Indian units (₹ INR, en-IN, km) are active. Permanently delete all pre-existing
                  HQs, routes, dealers, visits, and follow-ups to start fresh.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {confirmBannerReset ? (
                  <>
                    <button
                      type="button"
                      disabled={resettingWorkspace}
                      onClick={() => void handleAdminClearAllWorkspaceData()}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {resettingWorkspace ? 'Deleting...' : 'Confirm Delete All'}
                    </button>
                    <button
                      type="button"
                      disabled={resettingWorkspace}
                      onClick={() => setConfirmBannerReset(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 transition-colors whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmBannerReset(true)}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors whitespace-nowrap"
                    >
                      Delete All Existing Data
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdminInitialTab('settings');
                        setAdminNavKey((n) => n + 1);
                        setActiveSection('admin');
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-amber-950 bg-white border border-amber-300 rounded-lg hover:border-amber-500 transition-colors whitespace-nowrap"
                    >
                      Admin Console
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {activeSection === 'overview' && (
            <OverviewView
              todayIso={todayIso}
              currentUser={profile}
              isAdmin={isAdmin}
              accessibleUsers={isAdmin ? allUsers : accessibleUsers}
              allVisits={visits}
              allDealers={dealers}
              allRoutes={routes}
              allFollowUps={followUps}
              dealersById={dealersById}
              activeDailyRoute={activeDailyRoute}
              activeRouteCount={activeRouteCount}
              dailyVisitGoal={dailyVisitGoal}
              selectedScopeUserId={effectiveScope}
              onChangeScopeUserId={setAdminScopeUserId}
              onCheckIn={(id) => void handleCheckIn(id)}
              onStartComplete={(visit) => setCompletingVisitId(visit.id)}
              onSelectVisit={(visit) => setSelectedVisitId(visit.id)}
              onToggleFollowUp={(id) => void handleToggleFollowUp(id)}
              onScheduleForDealer={(dealerId) => openNewVisitModal(dealerId)}
              onNavigate={setActiveSection}
              onOpenMemberOnMap={(uid) => handleOpenOnMap(`member:${uid}`)}
              onOpenAdminAssignments={
                isAdmin
                  ? () => {
                      setAdminInitialTab('assignments');
                      setAdminNavKey((n) => n + 1);
                      setActiveSection('admin');
                    }
                  : undefined
              }
              onOpenMonthlySummary={() => setMonthlySummaryModalOpen(true)}
              onOpenNewDealer={() => openNewDealerModal()}
              onOpenNewVisit={() => openNewVisitModal()}
              onOpenTelephonicOrder={() => openTelephonicOrderModal()}
            />
          )}

          {activeSection === 'visits' && (
            <VisitsView
              todayIso={todayIso}
              visits={filteredVisits}
              totalVisitCount={scopedVisits.length}
              dealersById={dealersById}
              routes={scopedRoutes}
              currentUserId={profile.uid}
              usersById={usersPoolById}
              canEditOrderForVisit={(visit) =>
                canEditVisitOrder(
                  profile,
                  visit,
                  isAdmin ? allUsers : accessibleUsers,
                  isAdmin
                )
              }
              filters={visitFilters}
              onChangeFilters={setVisitFilters}
              onCheckIn={(id) => void handleCheckIn(id)}
              onStartComplete={(visit) => setCompletingVisitId(visit.id)}
              onSelectVisit={(visit) => {
                setSelectedVisitAutoEditOrder(false);
                setSelectedVisitId(visit.id);
              }}
              onEditVisitOrder={(visit) => {
                setSelectedVisitAutoEditOrder(true);
                setSelectedVisitId(visit.id);
              }}
              onExportCsv={handleExportCsv}
              onOpenMonthlySummary={() => setMonthlySummaryModalOpen(true)}
              onOpenNewVisit={() => openNewVisitModal()}
              onOpenTelephonicOrder={() => openTelephonicOrderModal()}
            />
          )}

          {activeSection === 'create-visit-log' && (
            <CreateVisitLogView
              todayIso={todayIso}
              currentUser={profile}
              isAdmin={isAdmin}
              schedulableUsers={
                isAdmin
                  ? [
                      profile,
                      ...allUsers.filter(
                        (u) => u.uid !== profile.uid && isFieldRole(u)
                      ),
                    ]
                  : accessibleUsers
              }
              routes={isAdmin ? routes : selectableRoutes}
              dealers={dealers}
              visits={visits}
              activeDailyRoute={!isAdmin ? activeDailyRoute : null}
              onCreateBulkVisits={handleCreateBulkVisits}
              onNavigateToVisits={() => setActiveSection('visits')}
            />
          )}

          {activeSection === 'dealers' && (
            <DealersView
              todayIso={todayIso}
              dealers={filteredDealers}
              totalDealerCount={scopedDealers.length}
              hqs={mergedHqs}
              routes={isAdmin ? routes : scopedRoutes}
              products={products}
              filters={dealerFilters}
              onChangeFilters={setDealerFilters}
              onSelectDealer={(dealer) => setSelectedDealerId(dealer.id)}
              onEditDealer={(dealer) => openEditDealerModal(dealer)}
              onScheduleVisit={(dealerId) => openNewVisitModal(dealerId)}
              onTelephonicOrder={(dealerId) => openTelephonicOrderModal(dealerId)}
              onOpenNewDealer={() => openNewDealerModal()}
            />
          )}

          {activeSection === 'map' && (
            <FieldMapView
              hqs={mergedHqs}
              routes={scopedRoutes}
              dealers={scopedDealers}
              todayVisits={todayVisits}
              allVisits={scopedVisits}
              todayIso={todayIso}
              currentUser={profile}
              isAdmin={isAdmin}
              teamUsers={isAdmin ? allUsers : subordinateUsers}
              initialFocusStopId={mapFocusStopId}
              onClearInitialFocus={() => setMapFocusStopId(null)}
              onInspectDealer={(dealerId) => setSelectedDealerId(dealerId)}
              onInspectVisit={(visitId) => setSelectedVisitId(visitId)}
              onScheduleVisit={(dealerId) => openNewVisitModal(dealerId)}
              onInspectSubordinate={
                isAdmin
                  ? (uid) => {
                      setAdminScopeUserId(uid);
                      setActiveSection('overview');
                    }
                  : undefined
              }
            />
          )}

          {activeSection === 'followups' && (
            <FollowUpsView
              todayIso={todayIso}
              followUps={scopedFollowUps}
              dealers={scopedDealers}
              dealersById={dealersById}
              onToggleFollowUp={(id) => void handleToggleFollowUp(id)}
              onAddFollowUp={(input) => void handleAddFollowUp(input)}
              onDeleteFollowUp={(id) => void handleDeleteFollowUp(id)}
            />
          )}

          {activeSection === 'orders' && (
            <OrdersView
              todayIso={todayIso}
              isAdmin={isAdmin}
              currentUser={profile}
              accessibleUsers={accessibleUsers}
              allowedUserIds={
                isAdmin
                  ? allUsers.map((u) => u.uid)
                  : accessibleUsers.map((u) => u.uid)
              }
              users={isAdmin ? allUsers : accessibleUsers}
              hqs={mergedHqs}
              routes={
                isAdmin
                  ? routes
                  : routes.filter(
                      (r) =>
                        accessibleUidSet.has(r.ownerId) ||
                        accessibleUidSet.has(r.assignedUserId)
                    )
              }
              dealers={
                isAdmin
                  ? dealers
                  : dealers.filter(
                      (d) =>
                        accessibleUidSet.has(d.ownerId) ||
                        (Boolean(d.routeId) && accessibleRouteIdSet.has(d.routeId))
                    )
              }
              products={products}
              visits={
                isAdmin
                  ? visits
                  : visits.filter((v) => accessibleUidSet.has(v.ownerId))
              }
              onSelectVisit={(visit) => setSelectedVisitId(visit.id)}
              onSelectDealer={(dealerId) => setSelectedDealerId(dealerId)}
              onOpenNewVisit={() => openNewVisitModal()}
              onUpdateDispatchStatus={handleUpdateOrderDispatchStatus}
              onNotify={(msg) => setToastMessage(msg)}
            />
          )}

          {activeSection === 'pricelist' && (
            <PriceListView
              products={products}
              todayIso={todayIso}
              onNotify={(msg) => setToastMessage(msg)}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              todayIso={todayIso}
              isAdmin={isAdmin}
              currentUser={profile}
              accessibleUsers={accessibleUsers}
              allowedUserIds={
                isAdmin
                  ? allUsers.map((u) => u.uid)
                  : accessibleUsers.map((u) => u.uid)
              }
              dailyVisitGoal={dailyVisitGoal}
              users={isAdmin ? allUsers : accessibleUsers}
              hqs={mergedHqs}
              routes={
                isAdmin
                  ? routes
                  : routes.filter(
                      (r) =>
                        accessibleUidSet.has(r.ownerId) ||
                        accessibleUidSet.has(r.assignedUserId)
                    )
              }
              dealers={
                isAdmin
                  ? dealers
                  : dealers.filter(
                      (d) =>
                        accessibleUidSet.has(d.ownerId) ||
                        (Boolean(d.routeId) && accessibleRouteIdSet.has(d.routeId))
                    )
              }
              products={products}
              visits={
                isAdmin
                  ? visits
                  : visits.filter((v) => accessibleUidSet.has(v.ownerId))
              }
              activeReportTab={activeReportTab}
              onSelectReportTab={setActiveReportTab}
              onSelectVisit={(visit) => setSelectedVisitId(visit.id)}
              onSelectDealer={(dealerId) => setSelectedDealerId(dealerId)}
              onNotify={(msg) => setToastMessage(msg)}
            />
          )}

          {activeSection === 'admin' && isAdmin && (
            <AdminConsoleView
              currentUserId={profile.uid}
              currentUserProfile={profile}
              primaryAdminUid={primaryAdminUid}
              sessionIssuedPasswords={sessionIssuedPasswords}
              todayIso={todayIso}
              dailyVisitGoal={dailyVisitGoal}
              initialTab={adminInitialTab}
              activeTab={adminInitialTab}
              onTabChange={setAdminInitialTab}
              navKey={adminNavKey}
              users={allUsers}
              userInvites={userInvites}
              hqs={mergedHqs}
              routes={routes}
              dealers={dealers}
              products={products}
              dealersByProductId={adminDealersByProductId}
              visits={visits}
              followUps={followUps}
              followUpCount={followUps.length}
              hasLegacySample={hasLegacySample}
              auditLogs={auditLogs}
              hasSheetsToken={hasSheetsToken}
              getAccessToken={getWorkspaceAccessToken}
              onAuthorizeSheets={handleAuthorizeSheets}
              linkedSheet={linkedSheet}
              lastSyncedAt={lastSyncedAt}
              onUpdateLinkedSheet={handleUpdateLinkedSheet}
              onCommitSheetImport={handleCommitSheetImport}
              eodSyncConfig={eodSyncConfig}
              eodSyncRunning={eodSyncRunning}
              eodNeedsSheetsAuth={eodNeedsSheetsAuth}
              onSaveEodSyncConfig={handleSaveEodSyncConfig}
              onRunEodSyncNow={() => executeEodSync('manual')}
              monthlyArchiveConfig={monthlyArchiveConfig}
              monthlyArchiving={monthlyArchiving}
              onSaveMonthlyArchivePolicy={handleSaveMonthlyArchivePolicy}
              onArchivePriorMonthsToSheets={handleArchivePriorMonthsToSheets}
              onDownloadExcelNow={handleDownloadExcelNow}
              onNotify={(msg) => setToastMessage(msg)}
              onUpdateDailyVisitGoal={handleUpdateDailyVisitGoal}
              onClearAllWorkspaceData={handleAdminClearAllWorkspaceData}
              onAddUser={handleAdminAddUser}
              onEditUser={handleAdminEditUser}
              onActivateLegacyUser={handleAdminActivateLegacyUser}
              onRegenerateUserPassword={handleAdminRegenerateUserPassword}
              onBulkCredentials={handleAdminBulkCredentials}
              onQuickSaveUserMobile={handleAdminQuickSaveMobile}
              onEditInvite={handleAdminEditInvite}
              onCreateHQ={handleCreateHQ}
              onEditHQ={handleAdminEditHQ}
              onDeleteHQ={handleDeleteHQ}
              onCreateRoute={handleCreateRoute}
              onEditRoute={handleAdminEditRoute}
              onToggleRouteStatus={handleToggleRouteStatus}
              onDeleteRoute={handleDeleteRoute}
              onOpenRouteOnMap={(routeId) => handleOpenOnMap(`route:${routeId}`)}
              onOpenMemberOnMap={(uid) => handleOpenOnMap(`member:${uid}`)}
              onOpenNewProduct={() => openNewProductModal()}
              onEditProduct={(product) => openEditProductModal(product)}
              onDeleteProduct={(product) => handleDeleteProduct(product)}
              onMapProductDealers={(product) => setMappingProductId(product.id)}
              onUpdateUserRole={handleAdminUpdateUserRole}
              onUpdateUserManager={handleAdminUpdateUserManager}
              onUpdateUserHQ={handleAdminUpdateUserHQ}
              onToggleUserBlock={handleAdminToggleUserBlock}
              onDeleteUser={handleAdminDeleteUser}
              onUpdateInviteRole={handleAdminUpdateInviteRole}
              onUpdateInviteManager={handleAdminUpdateInviteManager}
              onUpdateInviteHQ={handleAdminUpdateInviteHQ}
              onToggleInviteBlock={handleAdminToggleInviteBlock}
              onDeleteInvite={handleAdminDeleteInvite}
              onReassignRoute={handleAdminReassignRoute}
              onReassignDealerRoute={handleAdminReassignDealerRoute}
              onOpenNewDealer={() => openNewDealerModal()}
              onBulkCreateDealers={handleBulkCreateDealers}
              onEditDealer={(dealer) => openEditDealerModal(dealer)}
              onDeleteDealer={handleDeleteDealer}
              onDeleteVisit={handleDeleteVisit}
              onInspectUserWorkspace={(uid) => {
                setAdminScopeUserId(uid);
                setActiveSection('overview');
              }}
              onSelectVisit={(visit) => setSelectedVisitId(visit.id)}
              onExportOrgCsv={handleExportOrgCsv}
            />
          )}
        </main>
      </div>

      <VisitModal
        open={visitModalOpen}
        mode={visitModalMode}
        todayIso={todayIso}
        dealers={dealers}
        routes={isAdmin ? routes : selectableRoutes}
        visits={visits}
        products={products}
        dailyRoute={!isAdmin ? activeDailyRoute : null}
        initialDealerId={visitModalDealerId}
        currentUserId={profile.uid}
        schedulableUsers={
          isAdmin
            ? [
                profile,
                ...allUsers.filter(
                  (u) => u.uid !== profile.uid && isFieldRole(u)
                ),
              ]
            : accessibleUsers
        }
        onClose={() => setVisitModalOpen(false)}
        onSubmit={(input) => void handleCreateVisit(input)}
      />

      <DailyRouteModal
        open={!isAdmin && (dailyRouteModalOpen || isFirstLoginDailyRoutePrompt)}
        todayIso={todayIso}
        salespersonName={profile.displayName}
        hqName={profile.hqName}
        currentUserId={profile.uid}
        users={accessibleUsers}
        routes={selectableRoutes}
        dealers={dealers}
        activeRouteId={activeDailyRoute?.id ?? null}
        isFirstLoginPrompt={!dailyRouteModalOpen && isFirstLoginDailyRoutePrompt}
        saving={savingDailyRoute}
        onConfirm={(route) => handleSetDailyRoute(route)}
        onClear={activeDailyRoute ? () => handleClearDailyRoute() : undefined}
        onDismiss={() => {
          setDailyRouteModalOpen(false);
          setDailyRouteDismissedDate(todayIso);
        }}
      />

      <CompleteVisitModal
        visit={completingVisit}
        dealer={completingVisit ? dealersById.get(completingVisit.dealerId) : undefined}
        routes={routes}
        products={products}
        todayIso={todayIso}
        onClose={() => setCompletingVisitId(null)}
        onConfirm={(payload) => handleCompleteVisit(payload)}
      />

      <DealerModal
        open={dealerModalOpen}
        dealer={editingDealer}
        routes={dealerAssignableRoutes}
        products={products}
        profileHqName={profile.hqName}
        currentUserUid={profile.uid}
        isAdmin={isAdmin}
        isSupervisorOrAdmin={isAdmin || isSupervisorRole(profile)}
        onClose={() => {
          setDealerModalOpen(false);
          setEditingDealer(null);
        }}
        onSubmit={(input, target) =>
          target ? handleUpdateDealer(target, input) : handleCreateDealer(input)
        }
      />

      <ProductModal
        open={productModalOpen}
        product={editingProduct}
        existingProducts={products}
        onClose={() => {
          setProductModalOpen(false);
          setEditingProduct(null);
        }}
        onSubmit={(input, target) =>
          target ? handleUpdateProduct(target, input) : handleCreateProduct(input)
        }
      />

      <MapProductDealersModal
        product={mappingProduct}
        dealers={
          isAdmin
            ? scopedDealers
            : scopedDealers.filter((d) =>
                canManageDealer(profile, d, routes, accessibleUsers, isAdmin)
              )
        }
        routes={isAdmin ? routes : scopedRoutes}
        saving={savingProductMapping}
        onClose={() => setMappingProductId(null)}
        onSave={(product, selectedDealerIds) =>
          handleMapProductDealers(product, selectedDealerIds)
        }
      />

      <VisitDetailDrawer
        visit={selectedVisit}
        dealer={selectedVisit ? dealersById.get(selectedVisit.dealerId) : undefined}
        route={
          selectedVisit
            ? routes.find(
                (r) =>
                  r.id ===
                  (selectedVisit.routeId ||
                    dealersById.get(selectedVisit.dealerId)?.routeId ||
                    '')
              )
            : undefined
        }
        products={products}
        todayIso={todayIso}
        isAdmin={isAdmin}
        canEditOrder={
          selectedVisit
            ? canEditVisitOrder(
                profile,
                selectedVisit,
                isAdmin ? allUsers : accessibleUsers,
                isAdmin
              )
            : false
        }
        canDelete={
          selectedVisit
            ? isAdmin || selectedVisit.ownerId === profile.uid
            : false
        }
        ownerName={
          selectedVisit
            ? usersPoolById.get(selectedVisit.ownerId)?.displayName
            : undefined
        }
        ownerRoleLabel={
          selectedVisit && usersPoolById.get(selectedVisit.ownerId)
            ? formatRoleBadge(usersPoolById.get(selectedVisit.ownerId)!.role)
            : undefined
        }
        initialEditOrder={selectedVisitAutoEditOrder}
        onClose={() => {
          setSelectedVisitId(null);
          setSelectedVisitAutoEditOrder(false);
        }}
        onCheckIn={(id) => void handleCheckIn(id)}
        onStartComplete={(visit) => {
          setSelectedVisitId(null);
          setSelectedVisitAutoEditOrder(false);
          setCompletingVisitId(visit.id);
        }}
        onCancelVisit={(id) => void handleCancelVisit(id)}
        onReopenVisit={(id) => void handleReopenVisit(id)}
        onUpdateNotes={(id, notes) => void handleUpdateVisitNotes(id, notes)}
        onUpdateVisitOrder={(
          visit,
          orderItems,
          orderValue,
          newlyMappedProductIds,
          discount,
          dispatchDate
        ) =>
          handleUpdateVisitOrder(
            visit,
            orderItems,
            orderValue,
            newlyMappedProductIds,
            discount,
            dispatchDate
          )
        }
        onDeleteVisit={(id) => void handleDeleteVisit(id)}
        onOpenOnMap={(visit) => handleOpenOnMap(`visit:${visit.id}`)}
      />

      <DealerDetailDrawer
        dealer={selectedDealer}
        todayIso={todayIso}
        visits={visits}
        followUps={followUps}
        routes={isAdmin ? routes : scopedRoutes}
        products={products}
        onClose={() => setSelectedDealerId(null)}
        onEditDealer={(dealer) => openEditDealerModal(dealer)}
        onScheduleVisit={(dealerId) => openNewVisitModal(dealerId)}
        onTelephonicOrder={(dealerId) => openTelephonicOrderModal(dealerId)}
        onSelectVisit={(visit) => setSelectedVisitId(visit.id)}
        onOpenOnMap={(dealerId) => handleOpenOnMap(`dealer:${dealerId}`)}
        onUpdateDealerLocation={(dealer, lat, lng) =>
          handleUpdateDealerLocation(dealer, lat, lng)
        }
        onUpdateDealerProducts={(dealer, productIds) =>
          handleUpdateDealerProducts(dealer, productIds)
        }
      />

      <MonthlySummaryModal
        open={monthlySummaryModalOpen}
        onClose={() => setMonthlySummaryModalOpen(false)}
        todayIso={todayIso}
        isAdmin={isAdmin}
        currentUserId={profile.uid}
        allowedUserIds={
          isAdmin ? undefined : accessibleUsers.map((u) => u.uid)
        }
        allowPeriodToggle
        dailyVisitGoal={dailyVisitGoal}
        users={isAdmin ? allUsers : accessibleUsers}
        hqs={mergedHqs}
        routes={
          isAdmin
            ? routes
            : routes.filter(
                (r) =>
                  accessibleUidSet.has(r.ownerId) ||
                  accessibleUidSet.has(r.assignedUserId)
              )
        }
        dealers={
          isAdmin
            ? dealers
            : dealers.filter(
                (d) =>
                  accessibleUidSet.has(d.ownerId) ||
                  (Boolean(d.routeId) && accessibleRouteIdSet.has(d.routeId))
              )
        }
        products={products}
        visits={
          isAdmin
            ? visits
            : visits.filter((v) => accessibleUidSet.has(v.ownerId))
        }
        onSelectVisit={(visit) => {
          setMonthlySummaryModalOpen(false);
          setSelectedVisitId(visit.id);
        }}
        onNotify={(msg) => setToastMessage(msg)}
      />

      <OrderConfirmationModal
        order={confirmedOrder}
        todayIso={todayIso}
        onClose={() => setConfirmedOrder(null)}
      />

      <NotificationsPanel
        open={notificationsPanelOpen}
        notifications={notifications}
        todayIso={todayIso}
        onClose={() => setNotificationsPanelOpen(false)}
        onSelectNotification={(item) => void handleSelectNotification(item)}
        onMarkRead={(id) => void handleMarkNotificationRead(id)}
        onMarkAllRead={() => void handleMarkAllNotificationsRead()}
        onDeleteNotification={(id) => void handleDeleteNotification(id)}
      />

      <SelfProfileModal
        open={selfProfileModalOpen}
        profile={profile}
        onClose={() => setSelfProfileModalOpen(false)}
        onSave={handleUpdateSelfProfile}
      />

      {logoutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-[1px]"
          onClick={() => {
            if (!signingOut) setLogoutConfirmOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
            data-testid="logout-confirm-modal"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-4"
          >
            <div className="space-y-1.5">
              <h2
                id="logout-confirm-title"
                className="font-display text-base font-semibold text-slate-900"
              >
                Log out of {COMPANY_PROFILE.shortName}?
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Signed in as{' '}
                <span className="font-medium text-slate-900">
                  {profile.displayName}
                </span>{' '}
                ({formatRoleBadge(profile.role)} ·{' '}
                {getDisplayEmployeeId(profile) ||
                  authEmailToEmployeeId(authUser.email) ||
                  profile.uid}
                ).
                Your saved visits, orders, and routes stay synced in the cloud.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => setLogoutConfirmOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={signingOut}
                data-testid="confirm-logout-btn"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{signingOut ? 'Logging out...' : 'Logout'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-5 md:left-[264px] z-50 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg shadow-lg"
        >
          {toastMessage}
        </div>
      )}
      <OfflineIndicator />
      </div>
    </div>
  );
}
