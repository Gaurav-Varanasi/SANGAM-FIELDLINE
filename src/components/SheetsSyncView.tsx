import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  Clock,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  Unlink,
  X,
} from 'lucide-react';
import {
  Dealer,
  EodAutoSyncConfig,
  EodSyncTarget,
  FollowUp,
  HQ,
  MonthlyArchiveConfig,
  Product,
  Route,
  UserProfile,
  Visit,
} from '../types';
import {
  SHEET_TAB_NAMES,
  SheetImportPreview,
  extractSpreadsheetId,
  parseSheetTabsToImportPreview,
  serializeWorkspaceToSheetTabs,
} from '../utils/sheetsSync';
import {
  evaluateEodSyncState,
  formatEodTargetLabel,
} from '../utils/excelAutoSync';
import {
  ARCHIVE_SHEET_TABS,
  analyzeMonthlyArchiveCandidates,
  evaluateMonthlyArchiveStatus,
} from '../utils/monthlyArchive';
import { formatCurrencyExact } from '../utils/visitLogic';
import {
  SpreadsheetInfo,
  createFieldlineSpreadsheet,
  getSpreadsheetMetadata,
  pullTabsFromSpreadsheet,
  pushTabsToSpreadsheet,
} from '../services/googleSheetsService';

interface SheetsSyncViewProps {
  profile: UserProfile;
  isAdmin: boolean;
  users: UserProfile[];
  hqs: HQ[];
  routes: Route[];
  products: Product[];
  dealers: Dealer[];
  visits: Visit[];
  followUps: FollowUp[];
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
  todayIso: string;
  monthlyArchiveConfig: MonthlyArchiveConfig;
  monthlyArchiving: boolean;
  onSaveMonthlyArchivePolicy: (enabled: boolean) => Promise<void>;
  onArchivePriorMonthsToSheets: (options: {
    includeExcelBackup: boolean;
  }) => Promise<void>;
  onDownloadExcelNow: () => void;
  onNotify: (message: string) => void;
  embedded?: boolean;
}

type PendingConfirmation =
  | { type: 'create'; title: string; tabCount: number; totalRows: number }
  | { type: 'push'; sheetTitle: string; tabSummary: Array<{ name: string; count: number }> }
  | { type: 'pull'; sheetTitle: string; preview: SheetImportPreview }
  | {
      type: 'archive';
      sheetTitle: string;
      activeMonthLabel: string;
      visitCount: number;
      orderItemCount: number;
      followUpCount: number;
      estimatedKb: number;
      monthLabels: string[];
    };

export function SheetsSyncView({
  profile,
  isAdmin,
  users,
  hqs,
  routes,
  products,
  dealers,
  visits,
  followUps,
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
  todayIso,
  monthlyArchiveConfig,
  monthlyArchiving,
  onSaveMonthlyArchivePolicy,
  onArchivePriorMonthsToSheets,
  onDownloadExcelNow,
  onNotify,
  embedded = false,
}: SheetsSyncViewProps) {
  const [newSheetTitle, setNewSheetTitle] = useState('Fieldline Dealer Visit Database');
  const [linkInput, setLinkInput] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);

  const [draftEnabled, setDraftEnabled] = useState<boolean>(eodSyncConfig.enabled);
  const [draftTime, setDraftTime] = useState<string>(eodSyncConfig.time);
  const [draftTarget, setDraftTarget] = useState<EodSyncTarget>(eodSyncConfig.target);
  const [savingEod, setSavingEod] = useState(false);
  const [draftArchiveEnabled, setDraftArchiveEnabled] = useState<boolean>(
    monthlyArchiveConfig.enabled
  );
  const [savingArchivePolicy, setSavingArchivePolicy] = useState(false);
  const [includeExcelArchiveBackup, setIncludeExcelArchiveBackup] = useState(true);
  const [clockTick, setClockTick] = useState(() => Date.now());

  useEffect(() => {
    setDraftEnabled(eodSyncConfig.enabled);
    setDraftTime(eodSyncConfig.time);
    setDraftTarget(eodSyncConfig.target);
  }, [eodSyncConfig.enabled, eodSyncConfig.time, eodSyncConfig.target]);

  useEffect(() => {
    setDraftArchiveEnabled(monthlyArchiveConfig.enabled);
  }, [monthlyArchiveConfig.enabled]);

  useEffect(() => {
    const id = window.setInterval(() => setClockTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const eodEval = useMemo(
    () =>
      evaluateEodSyncState(
        eodSyncConfig,
        new Date(clockTick),
        Boolean(linkedSheet),
        hasSheetsToken
      ),
    [eodSyncConfig, clockTick, linkedSheet, hasSheetsToken]
  );

  const archiveAnalysis = useMemo(
    () =>
      analyzeMonthlyArchiveCandidates({
        visits,
        followUps,
        activeDateIso: todayIso,
      }),
    [visits, followUps, todayIso]
  );

  const archiveStatus = useMemo(
    () =>
      evaluateMonthlyArchiveStatus({
        config: monthlyArchiveConfig,
        analysis: archiveAnalysis,
        hasLinkedSheet: Boolean(linkedSheet),
        hasSheetsToken,
      }),
    [monthlyArchiveConfig, archiveAnalysis, linkedSheet, hasSheetsToken]
  );

  const hasEodDraftChanges =
    draftEnabled !== eodSyncConfig.enabled ||
    draftTime !== eodSyncConfig.time ||
    draftTarget !== eodSyncConfig.target;

  const hasArchivePolicyChanges =
    draftArchiveEnabled !== monthlyArchiveConfig.enabled;

  const handleSaveArchivePolicySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavingArchivePolicy(true);
    try {
      await onSaveMonthlyArchivePolicy(draftArchiveEnabled);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to save month-end archive policy.'
      );
    } finally {
      setSavingArchivePolicy(false);
    }
  };

  const requestArchivePriorMonths = () => {
    setErrorMsg(null);
    if (archiveAnalysis.totalArchivableDocs === 0) {
      onNotify(
        `Firestore already holds only ${archiveAnalysis.activeMonthLabel} records.`
      );
      return;
    }
    if (!linkedSheet) {
      setErrorMsg(
        'Link or create a Google Sheet below first so prior-month records can be archived safely.'
      );
      return;
    }
    if (!getAccessToken()) {
      setErrorMsg(
        'Authorize Google Sheets for this session first before archiving prior months.'
      );
      return;
    }
    setPendingConfirm({
      type: 'archive',
      sheetTitle: linkedSheet.title,
      activeMonthLabel: archiveAnalysis.activeMonthLabel,
      visitCount: archiveAnalysis.archivableVisits.length,
      orderItemCount: archiveAnalysis.archivableOrderItemCount,
      followUpCount: archiveAnalysis.archivableFollowUps.length,
      estimatedKb: archiveAnalysis.estimatedKbReclaimed,
      monthLabels: archiveAnalysis.monthsBreakdown.map((m) => m.label),
    });
  };

  const handleSaveEodSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavingEod(true);
    try {
      await onSaveEodSyncConfig({
        enabled: draftEnabled,
        time: draftTime,
        target: draftTarget,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to save End-of-Day auto-sync schedule.'
      );
    } finally {
      setSavingEod(false);
    }
  };

  const tabsToPush = useMemo(
    () =>
      serializeWorkspaceToSheetTabs({
        isAdmin,
        users,
        hqs,
        routes,
        products,
        dealers,
        visits,
        followUps,
      }),
    [isAdmin, users, hqs, routes, products, dealers, visits, followUps]
  );

  const totalRecordRows = useMemo(
    () => tabsToPush.reduce((sum, tab) => sum + Math.max(0, tab.rows.length - 1), 0),
    [tabsToPush]
  );

  const handleAuthClick = async () => {
    setErrorMsg(null);
    setBusyAction('auth');
    try {
      const token = await onAuthorizeSheets();
      if (!token) {
        setErrorMsg('Google Sheets authorization was not granted. Please try again.');
      } else {
        onNotify('Google Sheets connected for this session.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect Google Sheets.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg(msg);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleLinkSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const id = extractSpreadsheetId(linkInput);
    if (!id) {
      setErrorMsg('Enter a valid Google Sheets URL or Spreadsheet ID.');
      return;
    }
    const token = getAccessToken();
    if (!token) {
      setErrorMsg('Connect Google Sheets first to inspect this spreadsheet.');
      return;
    }
    setBusyAction('link');
    try {
      const meta = await getSpreadsheetMetadata(id, token);
      onUpdateLinkedSheet(meta, null);
      setLinkInput('');
      onNotify(`Linked spreadsheet "${meta.title}".`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not access that spreadsheet. Verify you have edit access.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const requestCreateSpreadsheet = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const title = newSheetTitle.trim() || 'Fieldline Dealer Visit Database';
    if (!getAccessToken()) {
      setErrorMsg('Connect Google Sheets first before creating a spreadsheet.');
      return;
    }
    setPendingConfirm({
      type: 'create',
      title,
      tabCount: tabsToPush.length,
      totalRows: totalRecordRows,
    });
  };

  const requestPushToSheets = () => {
    setErrorMsg(null);
    if (!linkedSheet) return;
    if (!getAccessToken()) {
      setErrorMsg('Reconnect Google Sheets to push data.');
      return;
    }
    setPendingConfirm({
      type: 'push',
      sheetTitle: linkedSheet.title,
      tabSummary: tabsToPush.map((t) => ({
        name: t.tabName,
        count: Math.max(0, t.rows.length - 1),
      })),
    });
  };

  const requestPullFromSheets = async () => {
    setErrorMsg(null);
    if (!linkedSheet) return;
    const token = getAccessToken();
    if (!token) {
      setErrorMsg('Reconnect Google Sheets to inspect and pull data.');
      return;
    }
    setBusyAction('inspect');
    try {
      const requestedTabs = [
        SHEET_TAB_NAMES.hqs,
        SHEET_TAB_NAMES.routes,
        SHEET_TAB_NAMES.products,
        SHEET_TAB_NAMES.dealers,
        SHEET_TAB_NAMES.visits,
        SHEET_TAB_NAMES.orderItems,
        SHEET_TAB_NAMES.followUps,
      ];
      const { meta, tabData } = await pullTabsFromSpreadsheet(
        linkedSheet.spreadsheetId,
        requestedTabs,
        token
      );
      onUpdateLinkedSheet(meta);
      const preview = parseSheetTabsToImportPreview({
        tabData,
        existingHqs: hqs,
        existingRoutes: routes,
        existingProducts: products,
        existingDealers: dealers,
        existingVisits: visits,
        existingFollowUps: followUps,
        currentUserId: profile.uid,
        currentUserName: profile.displayName,
        isAdmin,
      });
      setPendingConfirm({
        type: 'pull',
        sheetTitle: meta.title,
        preview,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to read rows from Google Sheets.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    setErrorMsg(null);

    if (action.type === 'create') {
      const token = getAccessToken();
      if (!token) {
        setErrorMsg('Session expired. Please reconnect Google Sheets.');
        return;
      }
      setBusyAction('create');
      try {
        const created = await createFieldlineSpreadsheet(
          action.title,
          tabsToPush.map((t) => t.tabName),
          token
        );
        const synced = await pushTabsToSpreadsheet(
          created.spreadsheetId,
          tabsToPush,
          token
        );
        const nowLabel = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        onUpdateLinkedSheet(synced, nowLabel);
        onNotify(`Created and synced "${synced.title}" in Google Sheets.`);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to create Google Sheet.'
        );
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.type === 'push' && linkedSheet) {
      const token = getAccessToken();
      if (!token) {
        setErrorMsg('Session expired. Please reconnect Google Sheets.');
        return;
      }
      setBusyAction('push');
      try {
        const updated = await pushTabsToSpreadsheet(
          linkedSheet.spreadsheetId,
          tabsToPush,
          token
        );
        const nowLabel = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        onUpdateLinkedSheet(updated, nowLabel);
        onNotify(`Pushed ${totalRecordRows} records to "${updated.title}".`);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to push data to Google Sheets.'
        );
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.type === 'pull') {
      setBusyAction('pull');
      try {
        await onCommitSheetImport(action.preview);
        const nowLabel = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        if (linkedSheet) {
          onUpdateLinkedSheet(linkedSheet, nowLabel);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to import rows into Firestore.'
        );
      } finally {
        setBusyAction(null);
      }
      return;
    }

    if (action.type === 'archive') {
      setBusyAction('archive');
      try {
        await onArchivePriorMonthsToSheets({
          includeExcelBackup: includeExcelArchiveBackup,
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to archive prior months to Google Sheets. Firestore records were kept untouched.'
        );
      } finally {
        setBusyAction(null);
      }
    }
  };

  return (
    <div className={embedded ? 'space-y-8' : 'space-y-10'}>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          {embedded ? (
            <h2 className="text-base font-semibold tracking-tight text-slate-900">
              Excel &amp; Google Sheets Sync
            </h2>
          ) : (
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Excel &amp; Google Sheets Sync
            </h1>
          )}
          <p className="mt-1 text-sm text-slate-500">
            Schedule daily end-of-day Excel (.xlsx) backups and sync{' '}
            {isAdmin ? 'organization-wide' : 'your'} HQs, Routes, Products, Dealers,
            Visits, Itemized Orders, and Follow-ups with Google Sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={onDownloadExcelNow}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            <span>Download Excel (.xlsx)</span>
          </button>

          {!hasSheetsToken && (
            <button
              type="button"
              onClick={() => void handleAuthClick()}
              disabled={busyAction === 'auth'}
              className="inline-flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>
                {busyAction === 'auth' ? 'Connecting...' : 'Connect Google Sheets'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* End-of-Day Excel Auto-Sync Schedule */}
      <section
        aria-labelledby="eod-sync-heading"
        className="border border-slate-200 rounded-xl p-6 space-y-5 bg-white"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-slate-900">
              <Clock className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
              <h2 id="eod-sync-heading" className="text-sm font-semibold">
                End-of-Day Auto-Sync to Excel
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Automatically exports a complete multi-sheet Excel workbook (.xlsx) with all
              records (Summary, Users, HQs, Routes, Products, Dealers, Visits, OrderItems,
              and FollowUps) and optionally pushes to your connected Google Sheet each day.
            </p>
          </div>
          <div className="sm:text-right shrink-0">
            <p className="text-xs font-medium text-slate-500">Schedule Status</p>
            <p
              className={`mt-0.5 font-mono text-xs font-medium tabular-nums ${
                eodSyncConfig.enabled
                  ? eodEval.alreadySyncedToday
                    ? 'text-emerald-700'
                    : eodNeedsSheetsAuth
                      ? 'text-amber-700'
                      : 'text-slate-900'
                  : 'text-slate-400'
              }`}
            >
              {eodSyncRunning
                ? 'Syncing now...'
                : eodEval.alreadySyncedToday && eodSyncConfig.enabled
                  ? `Synced today · Next: ${eodEval.nextRunLabel}`
                  : eodEval.nextRunLabel}
            </p>
          </div>
        </div>

        {eodNeedsSheetsAuth && (
          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-amber-900 leading-relaxed">
              Today&apos;s end-of-day sync is ready to push to{' '}
              <span className="font-semibold">{linkedSheet?.title}</span>. Authorize Google
              Sheets for this session to finish the cloud sync automatically.
            </p>
            <button
              type="button"
              onClick={() => void handleAuthClick()}
              disabled={busyAction === 'auth' || eodSyncRunning}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              {busyAction === 'auth' ? 'Connecting...' : 'Authorize & Complete EOD Sync'}
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSaveEodSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-4">
              <label className="flex items-start gap-2.5 cursor-pointer select-none py-2">
                <input
                  type="checkbox"
                  checked={draftEnabled}
                  onChange={(e) => setDraftEnabled(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-900">
                    Enable daily EOD auto-sync
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Runs once per day at your chosen time
                  </span>
                </span>
              </label>
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="eod-sync-time"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                End-of-Day Time
              </label>
              <input
                id="eod-sync-time"
                type="time"
                value={draftTime}
                onChange={(e) => setDraftTime(e.target.value)}
                required
                className="w-full px-3 py-2 font-mono text-sm tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div className="md:col-span-5">
              <label
                htmlFor="eod-sync-target"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Auto-Sync Destination
              </label>
              <select
                id="eod-sync-target"
                value={draftTarget}
                onChange={(e) => setDraftTarget(e.target.value as EodSyncTarget)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                <option value="both">Excel (.xlsx) + Connected Google Sheet</option>
                <option value="excel">Excel Workbook (.xlsx) Only</option>
                <option value="sheets">Connected Google Sheet Only</option>
              </select>
            </div>
          </div>

          {draftEnabled &&
            (draftTarget === 'sheets' || draftTarget === 'both') &&
            !linkedSheet && (
              <p className="text-xs text-slate-500">
                No Google Sheet is linked yet.{' '}
                {draftTarget === 'both'
                  ? 'Daily Excel (.xlsx) downloads will still run automatically; link a Google Sheet below to also sync to the cloud.'
                  : 'Create or link a Google Sheet below so the cloud auto-sync has a destination.'}
              </p>
            )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <div className="space-y-1 min-w-0">
              {eodSyncConfig.lastSyncedAt ? (
                <p className="text-xs text-slate-700">
                  <span className="font-medium text-slate-900">Last EOD sync:</span>{' '}
                  <span className="font-mono tabular-nums">
                    {eodSyncConfig.lastSyncedAt}
                  </span>
                  {eodSyncConfig.lastSyncSummary
                    ? ` · ${eodSyncConfig.lastSyncSummary}`
                    : ''}
                </p>
              ) : (
                <p className="text-xs text-slate-500">
                  No end-of-day sync recorded yet. Current destination:{' '}
                  <span className="font-medium text-slate-700">
                    {formatEodTargetLabel(eodSyncConfig.target)}
                  </span>
                  .
                </p>
              )}
              <p className="text-xs text-slate-400">
                Triggers automatically at the scheduled time while an Admin session is open,
                or catches up on the next open after that time.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => void onRunEodSyncNow()}
                disabled={eodSyncRunning || busyAction !== null}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${eodSyncRunning ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{eodSyncRunning ? 'Running EOD Sync...' : 'Run EOD Sync Now'}</span>
              </button>
              <button
                type="submit"
                disabled={!hasEodDraftChanges || savingEod}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                {savingEod ? 'Saving...' : 'Save Schedule'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Free-Tier Storage: Google Sheets as Long-Term Archive (Active Month in Firestore) */}
      <section
        aria-labelledby="monthly-archive-heading"
        data-testid="monthly-archive-section"
        className="border border-slate-200 rounded-xl p-6 space-y-5 bg-white"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-slate-900">
              <Archive className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <h2 id="monthly-archive-heading" className="text-sm font-semibold">
                Free-Tier Storage · Month-End Archive to Google Sheets
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Keep Firestore strictly for the active working month (
              <span className="font-medium text-slate-700">
                {archiveAnalysis.activeMonthLabel}
              </span>
              ) and archive older completed months into append-only Google Sheets tabs (
              <span className="font-mono text-[11px] text-slate-700">
                {ARCHIVE_SHEET_TABS.visits}, {ARCHIVE_SHEET_TABS.orderItems},{' '}
                {ARCHIVE_SHEET_TABS.followUps}
              </span>
              ) so your database stays near-empty and permanently on the free tier.
            </p>
          </div>
          <div className="sm:text-right shrink-0">
            <p className="text-xs font-medium text-slate-500">Storage Status</p>
            <p
              className={`mt-0.5 font-mono text-xs font-medium tabular-nums ${
                archiveStatus.statusTone === 'clean'
                  ? 'text-emerald-700'
                  : archiveStatus.statusTone === 'due'
                    ? 'text-amber-700'
                    : 'text-slate-600'
              }`}
            >
              {monthlyArchiving ? 'Archiving...' : archiveStatus.statusLabel}
            </p>
          </div>
        </div>

        {/* Storage Footprint Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Kept in Firestore ({archiveAnalysis.activeMonthLabel})
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {archiveAnalysis.activeMonthVisitCount} visits
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              + {archiveAnalysis.activeFollowUpCount} follow-up
              {archiveAnalysis.activeFollowUpCount === 1 ? '' : 's'} &amp; all master data
            </p>
          </div>

          <div className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Prior Months Ready to Archive
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {archiveAnalysis.archivableVisits.length} visits
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {archiveAnalysis.archivableOrderItemCount} order lines ·{' '}
              {archiveAnalysis.archivableFollowUps.length} completed follow-up
              {archiveAnalysis.archivableFollowUps.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Est. Firestore Freed
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums">
              {archiveAnalysis.totalArchivableDocs > 0
                ? `~${archiveAnalysis.estimatedKbReclaimed} KB`
                : '0 KB (Clean)'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {archiveAnalysis.openPriorFollowUpCount > 0
                ? `${archiveAnalysis.openPriorFollowUpCount} open follow-up${archiveAnalysis.openPriorFollowUpCount === 1 ? '' : 's'} kept safe`
                : 'Zero open prior tasks'}
            </p>
          </div>
        </div>

        {/* Prior Months Breakdown Table */}
        {archiveAnalysis.monthsBreakdown.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-3.5 font-medium">Prior Month</th>
                  <th className="py-2.5 px-3.5 font-medium text-right">Visits</th>
                  <th className="py-2.5 px-3.5 font-medium text-right">Order Lines</th>
                  <th className="py-2.5 px-3.5 font-medium text-right">Order Value</th>
                  <th className="py-2.5 px-3.5 font-medium text-right">Completed Follow-Ups</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {archiveAnalysis.monthsBreakdown.map((bucket) => (
                  <tr key={bucket.monthKey}>
                    <td className="py-2.5 px-3.5 font-medium text-slate-900 whitespace-nowrap">
                      {bucket.label}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-700">
                      {bucket.visitCount}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-700">
                      {bucket.orderItemCount}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-900">
                      {formatCurrencyExact(bucket.orderValue)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-700">
                      {bucket.completedFollowUpCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Policy Toggle + Archive CTA */}
        <form
          onSubmit={(e) => void handleSaveArchivePolicySubmit(e)}
          className="space-y-4 pt-1"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draftArchiveEnabled}
                onChange={(e) => setDraftArchiveEnabled(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
              />
              <span>
                <span className="block text-xs font-medium text-slate-900">
                  Enable month-end free-tier archive reminders
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Automatically prompts Admin Console at the start of each month when
                  prior-month visits are ready to move to Google Sheets.
                </span>
              </span>
            </label>

            <button
              type="submit"
              disabled={!hasArchivePolicyChanges || savingArchivePolicy}
              className="px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              {savingArchivePolicy ? 'Saving...' : 'Save Policy'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <div className="space-y-1 min-w-0">
              {monthlyArchiveConfig.lastArchivedAt ? (
                <p className="text-xs text-slate-700">
                  <span className="font-medium text-slate-900">Last archive:</span>{' '}
                  <span className="font-mono tabular-nums">
                    {monthlyArchiveConfig.lastArchivedAt}
                  </span>
                  {monthlyArchiveConfig.lastArchiveSummary
                    ? ` · ${monthlyArchiveConfig.lastArchiveSummary}`
                    : ''}
                </p>
              ) : (
                <p className="text-xs text-slate-500">
                  No month-end archive run yet. Master data (Users, HQs, Routes, Products,
                  Dealers), current month visits, and open follow-ups always stay in Firestore.
                </p>
              )}
              <p className="text-xs text-slate-400">
                Records are appended &amp; deduplicated in Google Sheets first; Firestore
                cleanup runs only after Google Sheets confirms the write.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
              {archiveAnalysis.totalArchivableDocs > 0 && linkedSheet && !hasSheetsToken ? (
                <button
                  type="button"
                  onClick={() => void handleAuthClick()}
                  disabled={busyAction === 'auth' || monthlyArchiving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <span>
                    {busyAction === 'auth'
                      ? 'Connecting...'
                      : 'Authorize Sheets to Archive'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={requestArchivePriorMonths}
                  disabled={
                    archiveAnalysis.totalArchivableDocs === 0 ||
                    !linkedSheet ||
                    !hasSheetsToken ||
                    monthlyArchiving ||
                    busyAction !== null
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {monthlyArchiving || busyAction === 'archive'
                      ? 'Archiving to Sheets...'
                      : archiveAnalysis.totalArchivableDocs > 0
                        ? `Archive ${archiveAnalysis.totalArchivableDocs} Prior-Month Docs`
                        : 'Firestore Already Clean'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </form>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg"
        >
          {errorMsg}
        </div>
      )}

      {/* Session Access Banner when in-memory token needs refresh */}
      {!hasSheetsToken && (
        <section className="border-y border-slate-200 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Google Sheets Session Access Needed
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              For security, Google Sheets access tokens are kept in memory only and cleared
              on page reload. Click Connect Google Sheets to authorize sync for this session.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleAuthClick()}
            disabled={busyAction === 'auth'}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            {busyAction === 'auth' ? 'Connecting...' : 'Authorize Google Sheets'}
          </button>
        </section>
      )}

      {/* Connected Spreadsheet Workspace */}
      {linkedSheet ? (
        <section
          aria-labelledby="connected-sheet-heading"
          className="border border-slate-200 rounded-xl p-6 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="min-w-0">
              <p className="text-xs font-medium text-emerald-700">
                Connected Spreadsheet{lastSyncedAt ? ` · Last synced at ${lastSyncedAt}` : ''}
              </p>
              <h2
                id="connected-sheet-heading"
                className="mt-1 text-lg font-semibold text-slate-900 truncate"
              >
                {linkedSheet.title}
              </h2>
              <p className="mt-1 font-mono text-xs text-slate-500 break-all">
                ID: {linkedSheet.spreadsheetId}
              </p>
              {linkedSheet.sheetTitles.length > 0 && (
                <p className="mt-2 text-xs text-slate-500">
                  Existing tabs: {linkedSheet.sheetTitles.join(', ')}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href={linkedSheet.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <span>Open in Sheets</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => {
                  onUpdateLinkedSheet(null, null);
                  onNotify('Unlinked Google Sheet.');
                }}
                aria-label="Unlink spreadsheet"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600 rounded-lg transition-colors"
              >
                <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Unlink</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Push Firestore to Google Sheets
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Writes clean tables for {tabsToPush.map((t) => t.tabName).join(', ')} (
                {totalRecordRows} total rows). Missing tabs are created automatically.
              </p>
              <button
                type="button"
                onClick={requestPushToSheets}
                disabled={!hasSheetsToken || busyAction !== null}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors"
              >
                <ArrowUpFromLine className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {busyAction === 'push' ? 'Pushing to Sheets...' : 'Push to Google Sheets'}
                </span>
              </button>
            </div>

            <div className="space-y-3 md:pl-6 md:border-l md:border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Pull Google Sheets into Firestore
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Reads your HQs, Routes, Products, Dealers, Visits, OrderItems, and
                FollowUps tabs, validates every row, and previews all new and updated
                records before writing.
              </p>
              <button
                type="button"
                onClick={() => void requestPullFromSheets()}
                disabled={!hasSheetsToken || busyAction !== null}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 disabled:opacity-40 transition-colors"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {busyAction === 'inspect'
                    ? 'Inspecting Sheet...'
                    : busyAction === 'pull'
                      ? 'Importing to Firestore...'
                      : 'Pull from Google Sheets'}
                </span>
              </button>
            </div>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Option A: Create New Synced Spreadsheet */}
          <section
            aria-labelledby="create-sheet-heading"
            className="border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <FilePlus2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <h2 id="create-sheet-heading" className="text-sm font-semibold">
                Create New Synced Spreadsheet
              </h2>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Creates a brand-new Google Sheet in your Google Drive with pre-formatted tabs
              ({tabsToPush.map((t) => t.tabName).join(', ')}) populated with your current
              Firestore data.
            </p>
            <form onSubmit={requestCreateSpreadsheet} className="space-y-3">
              <div>
                <label
                  htmlFor="new-sheet-title"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Spreadsheet Title
                </label>
                <input
                  id="new-sheet-title"
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!hasSheetsToken || busyAction !== null}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors"
              >
                {busyAction === 'create' ? 'Creating...' : 'Create & Sync Sheet'}
              </button>
            </form>
          </section>

          {/* Option B: Link Existing Spreadsheet */}
          <section
            aria-labelledby="link-sheet-heading"
            className="border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <Link2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <h2 id="link-sheet-heading" className="text-sm font-semibold">
                Link Existing Google Sheet
              </h2>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Paste the URL or ID of an existing Google Sheet you have edit access to. We
              will inspect its tabs first before making any changes.
            </p>
            <form onSubmit={(e) => void handleLinkSubmit(e)} className="space-y-3">
              <div>
                <label
                  htmlFor="existing-sheet-url"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Google Sheets URL or Spreadsheet ID
                </label>
                <input
                  id="existing-sheet-url"
                  type="text"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!hasSheetsToken || busyAction !== null}
                className="px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 disabled:opacity-40 transition-colors"
              >
                {busyAction === 'link' ? 'Checking...' : 'Link Spreadsheet'}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Synced Table Schema Preview */}
      <section aria-labelledby="sync-tables-heading" className="space-y-4">
        <div className="pb-3 border-b border-slate-200">
          <h2 id="sync-tables-heading" className="text-base font-semibold text-slate-900">
            Synced Tables Overview
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {tabsToPush.length} worksheet tabs · {totalRecordRows} records ready to sync
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pr-4 font-medium">Sheet Tab</th>
                <th className="py-3 px-4 font-medium">Columns</th>
                <th className="py-3 pl-4 font-medium text-right">Rows</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {tabsToPush.map((tab) => (
                <tr key={tab.tabName}>
                  <td className="py-3 pr-4 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                    {tab.tabName}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500">
                    {tab.rows[0]?.join(', ')}
                  </td>
                  <td className="py-3 pl-4 text-right font-mono text-xs tabular-nums text-slate-900">
                    {Math.max(0, tab.rows.length - 1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mandatory Explicit Confirmation Modal for Every Mutating Sync Action */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sheets-confirm-title"
        >
          <div
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
            onClick={() => setPendingConfirm(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 id="sheets-confirm-title" className="text-base font-semibold text-slate-900">
                {pendingConfirm.type === 'create'
                  ? 'Confirm New Google Sheet'
                  : pendingConfirm.type === 'push'
                    ? 'Confirm Push to Google Sheets'
                    : pendingConfirm.type === 'archive'
                      ? 'Confirm Month-End Archive & Free Firestore'
                      : 'Confirm Import to Firestore'}
              </h3>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                aria-label="Cancel sync confirmation"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm text-slate-700">
              {pendingConfirm.type === 'create' && (
                <>
                  <p className="text-xs leading-relaxed text-slate-600">
                    This will create a new Google Sheet named{' '}
                    <span className="font-semibold text-slate-900">
                      {pendingConfirm.title}
                    </span>{' '}
                    in your Google account and populate{' '}
                    <span className="font-mono font-medium text-slate-900">
                      {pendingConfirm.tabCount} tabs ({pendingConfirm.totalRows} rows)
                    </span>
                    .
                  </p>
                </>
              )}

              {pendingConfirm.type === 'push' && (
                <>
                  <p className="text-xs leading-relaxed text-slate-600">
                    This will clear and overwrite the following tabs in{' '}
                    <span className="font-semibold text-slate-900">
                      {pendingConfirm.sheetTitle}
                    </span>{' '}
                    with current Firestore records:
                  </p>
                  <ul className="border-y border-slate-100 py-3 space-y-1.5 text-xs">
                    {pendingConfirm.tabSummary.map((item) => (
                      <li
                        key={item.name}
                        className="flex items-center justify-between font-mono text-slate-700"
                      >
                        <span>{item.name}</span>
                        <span className="tabular-nums text-slate-500">
                          {item.count} rows
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {pendingConfirm.type === 'pull' && (
                <>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Review records parsed from{' '}
                    <span className="font-semibold text-slate-900">
                      {pendingConfirm.sheetTitle}
                    </span>{' '}
                    before writing to Firestore:
                  </p>
                  <ul className="border-y border-slate-100 py-3 space-y-1.5 text-xs">
                    <li className="flex justify-between">
                      <span>HQs</span>
                      <span className="font-mono tabular-nums">
                        +{pendingConfirm.preview.counts.hqsNew} new ·{' '}
                        {pendingConfirm.preview.counts.hqsUpdated} updated
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span>Routes</span>
                      <span className="font-mono tabular-nums">
                        +{pendingConfirm.preview.counts.routesNew} new ·{' '}
                        {pendingConfirm.preview.counts.routesUpdated} updated
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span>Products</span>
                      <span className="font-mono tabular-nums">
                        +{pendingConfirm.preview.counts.productsNew} new ·{' '}
                        {pendingConfirm.preview.counts.productsUpdated} updated
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span>Dealers</span>
                      <span className="font-mono tabular-nums">
                        +{pendingConfirm.preview.counts.dealersNew} new ·{' '}
                        {pendingConfirm.preview.counts.dealersUpdated} updated
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span>Visits</span>
                      <span className="font-mono tabular-nums">
                        +{pendingConfirm.preview.counts.visitsNew} new ·{' '}
                        {pendingConfirm.preview.counts.visitsUpdated} updated
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span>Order Items</span>
                      <span className="font-mono tabular-nums">
                        {pendingConfirm.preview.counts.orderItemsParsed} lines parsed
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span>Follow-ups</span>
                      <span className="font-mono tabular-nums">
                        +{pendingConfirm.preview.counts.followUpsNew} new ·{' '}
                        {pendingConfirm.preview.counts.followUpsUpdated} updated
                      </span>
                    </li>
                  </ul>

                  {pendingConfirm.preview.counts.skippedRows > 0 && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-1">
                      <p className="text-xs font-medium text-amber-800">
                        {pendingConfirm.preview.counts.skippedRows} invalid row(s) will be
                        skipped:
                      </p>
                      <ul className="text-xs text-amber-700 space-y-0.5 max-h-24 overflow-y-auto">
                        {pendingConfirm.preview.warnings.map((w, idx) => (
                          <li key={idx}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}

              {pendingConfirm.type === 'archive' && (
                <>
                  <p className="text-xs leading-relaxed text-slate-600">
                    This will append prior-month records ({pendingConfirm.monthLabels.join(', ')})
                    into permanent archive tabs (
                    <span className="font-mono text-slate-800">
                      {ARCHIVE_SHEET_TABS.visits}, {ARCHIVE_SHEET_TABS.orderItems},{' '}
                      {ARCHIVE_SHEET_TABS.followUps}
                    </span>
                    ) in{' '}
                    <span className="font-semibold text-slate-900">
                      {pendingConfirm.sheetTitle}
                    </span>
                    , and then delete those archived records from Firestore so only{' '}
                    <span className="font-semibold text-slate-900">
                      {pendingConfirm.activeMonthLabel}
                    </span>{' '}
                    remains active.
                  </p>
                  <ul className="border-y border-slate-100 py-3 space-y-1.5 text-xs">
                    <li className="flex justify-between">
                      <span>Prior-Month Visits</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {pendingConfirm.visitCount}
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span>Itemized Order Lines</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {pendingConfirm.orderItemCount}
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span>Completed Prior Follow-Ups</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {pendingConfirm.followUpCount}
                      </span>
                    </li>
                    <li className="flex justify-between">
                      <span>Estimated Firestore Freed</span>
                      <span className="font-mono tabular-nums text-emerald-700 font-medium">
                        ~{pendingConfirm.estimatedKb} KB
                      </span>
                    </li>
                  </ul>
                  <label className="flex items-start gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeExcelArchiveBackup}
                      onChange={(e) => setIncludeExcelArchiveBackup(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                    />
                    <span className="text-xs text-slate-600">
                      Also download a local Excel (.xlsx) archive copy for offline records.
                    </span>
                  </label>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Existing archived months in Google Sheets are preserved (never
                    overwritten). Users, HQs, Routes, Products, Dealers, open follow-ups, and{' '}
                    {pendingConfirm.activeMonthLabel} records stay untouched in Firestore.
                  </p>
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void executeConfirmedAction()}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  {pendingConfirm.type === 'create'
                    ? 'Confirm & Create'
                    : pendingConfirm.type === 'push'
                      ? 'Confirm Push'
                      : pendingConfirm.type === 'archive'
                        ? 'Confirm Archive & Clear Prior Months'
                        : 'Confirm Import'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
