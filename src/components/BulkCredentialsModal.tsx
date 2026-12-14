import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  MessageCircle,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { CreatedUserCredentials, UserProfile } from '../types';
import {
  AUTH_FIELD_LIMITS,
  DEFAULT_ACTIVATION_PASSWORD,
  buildBulkCredentialsSummaryText,
  buildCredentialsWhatsAppHref,
  buildCredentialsWhatsAppMessage,
  getDisplayEmployeeId,
  normalizeMobileInput,
  validateMobileNumber,
} from '../utils/employeeAuth';
import { formatRoleBadge } from '../utils/roleHierarchy';

export type BulkCredentialsMode = 'activate' | 'regenerate';
export type BulkPasswordStrategy = 'default' | 'unique';

export interface BulkCredentialsResult {
  succeeded: CreatedUserCredentials[];
  failed: Array<{ user: UserProfile; error: string }>;
}

interface BulkCredentialsModalProps {
  mode: BulkCredentialsMode | null;
  targetUsers: UserProfile[];
  onClose: () => void;
  onExecute: (options: {
    mode: BulkCredentialsMode;
    strategy: BulkPasswordStrategy;
    sharedPassword: string;
    onProgress: (completed: number, total: number, currentName: string) => void;
  }) => Promise<BulkCredentialsResult>;
  onQuickSaveMobile?: (uid: string, mobile: string) => Promise<void>;
}

export function BulkCredentialsModal({
  mode,
  targetUsers,
  onClose,
  onExecute,
  onQuickSaveMobile,
}: BulkCredentialsModalProps) {
  const [strategy, setStrategy] = useState<BulkPasswordStrategy>('default');
  const [sharedPassword, setSharedPassword] = useState(DEFAULT_ACTIVATION_PASSWORD);
  const [showPassword, setShowPassword] = useState(true);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    completed: number;
    total: number;
    currentName: string;
  }>({ completed: 0, total: 0, currentName: '' });
  const [result, setResult] = useState<BulkCredentialsResult | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const [mobileDrafts, setMobileDrafts] = useState<Record<string, string>>({});
  const [mobileErrors, setMobileErrors] = useState<Record<string, string>>({});
  const [savingMobileUid, setSavingMobileUid] = useState<string | null>(null);

  useEffect(() => {
    if (mode) {
      setStrategy(mode === 'activate' ? 'default' : 'unique');
      setSharedPassword(DEFAULT_ACTIVATION_PASSWORD);
      setShowPassword(true);
      setPasswordError(null);
      setRunning(false);
      setProgress({ completed: 0, total: targetUsers.length, currentName: '' });
      setResult(null);
      setCopiedAll(false);
      setCopiedUid(null);
      setMobileDrafts({});
      setMobileErrors({});
      setSavingMobileUid(null);
    }
    // Reset only when modal opens or mode switches (not while targetUsers updates mid-run)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (!mode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !running) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, running, onClose]);

  if (!mode) return null;

  const isActivate = mode === 'activate';
  const title = isActivate
    ? result
      ? 'Current Users Activated'
      : 'Activate All Current Users'
    : result
      ? 'Passwords Regenerated'
      : 'Regenerate Passwords for Team';

  const appUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';

  const handleRun = async () => {
    if (running || targetUsers.length === 0) return;
    if (strategy === 'default') {
      if (!sharedPassword || sharedPassword.length < AUTH_FIELD_LIMITS.passwordMin) {
        setPasswordError(
          `Default password must be at least ${AUTH_FIELD_LIMITS.passwordMin} characters.`
        );
        return;
      }
      if (sharedPassword.length > AUTH_FIELD_LIMITS.passwordMax) {
        setPasswordError(
          `Default password must be ${AUTH_FIELD_LIMITS.passwordMax} characters or fewer.`
        );
        return;
      }
    }
    setPasswordError(null);
    setRunning(true);
    setProgress({ completed: 0, total: targetUsers.length, currentName: '' });
    try {
      const bulkResult = await onExecute({
        mode,
        strategy,
        sharedPassword,
        onProgress: (completed, total, currentName) => {
          setProgress({ completed, total, currentName });
        },
      });
      setResult(bulkResult);
    } finally {
      setRunning(false);
    }
  };

  const handleCopyAll = async () => {
    if (!result || result.succeeded.length === 0) return;
    const text = buildBulkCredentialsSummaryText(result.succeeded, appUrl);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 2500);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleCopySingle = async (cred: CreatedUserCredentials) => {
    const text = buildCredentialsWhatsAppMessage({
      displayName: cred.displayName,
      employeeId: cred.employeeId,
      password: cred.password,
      role: cred.role,
      appUrl,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUid(cred.uid);
      window.setTimeout(() => setCopiedUid((cur) => (cur === cred.uid ? null : cur)), 2000);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleSaveInlineMobile = async (cred: CreatedUserCredentials) => {
    if (!onQuickSaveMobile) return;
    const raw = mobileDrafts[cred.uid] ?? '';
    const err = validateMobileNumber(raw, true);
    if (err) {
      setMobileErrors((prev) => ({ ...prev, [cred.uid]: err }));
      return;
    }
    const normalized = normalizeMobileInput(raw);
    setSavingMobileUid(cred.uid);
    setMobileErrors((prev) => ({ ...prev, [cred.uid]: '' }));
    try {
      await onQuickSaveMobile(cred.uid, normalized);
      setResult((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          succeeded: prev.succeeded.map((item) =>
            item.uid === cred.uid ? { ...item, mobile: normalized } : item
          ),
        };
      });
    } catch (saveErr) {
      setMobileErrors((prev) => ({
        ...prev,
        [cred.uid]:
          saveErr instanceof Error ? saveErr.message : 'Unable to save mobile number.',
      }));
    } finally {
      setSavingMobileUid(null);
    }
  };

  const progressPercent =
    progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-credentials-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
        onClick={() => !running && onClose()}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
            <h2
              id="bulk-credentials-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={running}
            aria-label="Close credentials dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md disabled:opacity-40"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {result ? (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <div className="flex items-start gap-2.5 min-w-0">
                <CheckCircle2
                  className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-emerald-950">
                    {result.succeeded.length} user{result.succeeded.length === 1 ? '' : 's'} ready to sign in with Employee ID
                    {result.failed.length > 0 ? ` · ${result.failed.length} failed` : ''}.
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    Send each user their Employee ID &amp; password on WhatsApp below, or copy all credentials at once.
                  </p>
                </div>
              </div>
              {result.succeeded.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopyAll()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-slate-400 transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedAll ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>Copied All</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy All Credentials</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {result.failed.length > 0 && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-red-900">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{result.failed.length} user{result.failed.length === 1 ? '' : 's'} could not be updated</span>
                </div>
                <ul className="space-y-1 text-xs text-red-800">
                  {result.failed.map(({ user, error }) => (
                    <li key={user.uid}>
                      <span className="font-medium">{user.displayName}:</span> {error}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.succeeded.length > 0 && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {result.succeeded.map((cred) => {
                  const whatsAppHref = cred.mobile
                    ? buildCredentialsWhatsAppHref({
                        mobile: cred.mobile,
                        displayName: cred.displayName,
                        employeeId: cred.employeeId,
                        password: cred.password,
                        role: cred.role,
                        appUrl,
                      })
                    : null;
                  const draftMobile = mobileDrafts[cred.uid] ?? '';
                  const rowError = mobileErrors[cred.uid];
                  const isSavingMobile = savingMobileUid === cred.uid;
                  return (
                    <div
                      key={cred.uid}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-slate-900">
                            {cred.displayName}
                          </span>
                          <span className="text-xs text-slate-400">
                            {formatRoleBadge(cred.role)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-slate-600">
                          <span>
                            ID: <strong className="text-slate-900">{cred.employeeId}</strong>
                          </span>
                          <span>
                            Pass: <strong className="text-slate-900 select-all">{cred.password}</strong>
                          </span>
                          {cred.mobile && (
                            <span className="text-slate-500">{cred.mobile}</span>
                          )}
                        </div>
                        {!cred.mobile && onQuickSaveMobile && (
                          <div className="pt-1 flex flex-wrap items-center gap-1.5">
                            <input
                              type="tel"
                              value={draftMobile}
                              onChange={(e) => {
                                setMobileDrafts((prev) => ({
                                  ...prev,
                                  [cred.uid]: e.target.value,
                                }));
                                if (rowError) {
                                  setMobileErrors((prev) => ({ ...prev, [cred.uid]: '' }));
                                }
                              }}
                              placeholder="Add mobile for WhatsApp"
                              aria-label={`Mobile number for ${cred.displayName}`}
                              className="w-44 px-2.5 py-1 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={isSavingMobile || !draftMobile.trim()}
                              onClick={() => void handleSaveInlineMobile(cred)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:border-slate-400 disabled:opacity-40"
                            >
                              <Save className="w-3 h-3" aria-hidden="true" />
                              <span>{isSavingMobile ? 'Saving...' : 'Save Mobile'}</span>
                            </button>
                            {rowError && (
                              <span className="text-[11px] text-red-600">{rowError}</span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                        {whatsAppHref && (
                          <a
                            href={whatsAppHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 rounded-md hover:bg-emerald-700 transition-colors whitespace-nowrap"
                          >
                            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleCopySingle(cred)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-400 transition-colors whitespace-nowrap"
                        >
                          {copiedUid === cred.uid ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-5 overflow-y-auto">
            <p className="text-xs text-slate-600 leading-relaxed">
              {isActivate
                ? `Activate Employee ID login for all ${targetUsers.length} legacy user${targetUsers.length === 1 ? '' : 's'} at once. All existing routes, dealers, visits, follow-ups, and reporting manager links will be preserved automatically.`
                : `Regenerate Employee ID passwords for ${targetUsers.length} active team member${targetUsers.length === 1 ? '' : 's'} (excluding your own Admin login). Previous passwords will stop working immediately, and you can send the new credentials on WhatsApp right after.`}
            </p>

            {/* Password Strategy Selector */}
            <div className="space-y-3">
              <p className="text-xs font-medium text-slate-700">Password Option</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={running}
                  onClick={() => {
                    setStrategy('default');
                    setPasswordError(null);
                  }}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    strategy === 'default'
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 bg-white hover:border-slate-400'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-900">
                    Same Default Password for All
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Easy rollout using <span className="font-mono">{DEFAULT_ACTIVATION_PASSWORD}</span> or your own shared password.
                  </p>
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => {
                    setStrategy('unique');
                    setPasswordError(null);
                  }}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    strategy === 'unique'
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 bg-white hover:border-slate-400'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-900">
                    Unique Random Password Each
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Stronger security: each user gets a distinct 10-character password.
                  </p>
                </button>
              </div>

              {strategy === 'default' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="bulk-default-password"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Default Password
                    </label>
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => {
                        setSharedPassword(DEFAULT_ACTIVATION_PASSWORD);
                        setPasswordError(null);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Reset to {DEFAULT_ACTIVATION_PASSWORD}</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="bulk-default-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      disabled={running}
                      value={sharedPassword}
                      onChange={(e) => {
                        setSharedPassword(e.target.value);
                        if (passwordError) setPasswordError(null);
                      }}
                      className="w-full pl-3 pr-9 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none disabled:bg-slate-50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 px-2.5 flex items-center text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {passwordError && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {passwordError}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Target Users Preview */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700">
                Users Included ({targetUsers.length})
              </p>
              <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
                {targetUsers.map((u) => (
                  <div
                    key={u.uid}
                    className="px-3 py-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900">{u.displayName}</span>
                      <span className="ml-2 text-slate-400">{formatRoleBadge(u.role)}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-slate-500 shrink-0">
                      <span>{getDisplayEmployeeId(u) || 'Auto ID'}</span>
                      <span>{u.mobile || 'No mobile'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {running && (
              <div className="space-y-2 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 truncate">
                    {progress.currentName
                      ? `Updating ${progress.currentName}...`
                      : 'Preparing accounts...'}
                  </span>
                  <span className="font-mono text-slate-600 tabular-nums shrink-0 ml-2">
                    {progress.completed} / {progress.total}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-900 transition-all duration-200"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={running}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleRun()}
                disabled={running || targetUsers.length === 0}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {running
                  ? `Processing ${progress.completed}/${progress.total}...`
                  : isActivate
                    ? `Activate All ${targetUsers.length} User${targetUsers.length === 1 ? '' : 's'}`
                    : `Regenerate ${targetUsers.length} Password${targetUsers.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
