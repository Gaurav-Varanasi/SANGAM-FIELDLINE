import { FormEvent, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  MessageCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import { CreatedUserCredentials, UserProfile } from '../types';
import {
  AUTH_FIELD_LIMITS,
  DEFAULT_ACTIVATION_PASSWORD,
  buildCredentialsWhatsAppHref,
  buildCredentialsWhatsAppMessage,
  generateTemporaryPassword,
  getDisplayEmployeeId,
  normalizeMobileInput,
  validateMobileNumber,
} from '../utils/employeeAuth';
import { formatRoleBadge } from '../utils/roleHierarchy';

interface RegeneratePasswordModalProps {
  user: UserProfile | null;
  onClose: () => void;
  onRegenerate: (
    user: UserProfile,
    input: { password: string; mobile?: string }
  ) => Promise<CreatedUserCredentials>;
}

export function RegeneratePasswordModal({
  user,
  onClose,
  onRegenerate,
}: RegeneratePasswordModalProps) {
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [updatedCreds, setUpdatedCreds] = useState<CreatedUserCredentials | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (user) {
      setMobile(user.mobile ?? '');
      setPassword(generateTemporaryPassword(10));
      setShowPassword(true);
      setErrors({});
      setSubmitError(null);
      setSubmitting(false);
      setUpdatedCreds(null);
      setCopied(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, submitting, onClose]);

  if (!user) return null;

  const empId = getDisplayEmployeeId(user) || 'Auto-assigned';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const nextErrors: Record<string, string> = {};
    const mobileErr = validateMobileNumber(mobile, false);
    if (mobileErr) nextErrors.mobile = mobileErr;

    if (!password || password.length < AUTH_FIELD_LIMITS.passwordMin) {
      nextErrors.password = `Password must be at least ${AUTH_FIELD_LIMITS.passwordMin} characters.`;
    } else if (password.length > AUTH_FIELD_LIMITS.passwordMax) {
      nextErrors.password = `Password must be ${AUTH_FIELD_LIMITS.passwordMax} characters or fewer.`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const creds = await onRegenerate(user, {
        password,
        mobile: normalizeMobileInput(mobile),
      });
      setUpdatedCreds(creds);
    } catch (err) {
      let friendly = 'Unable to regenerate password for this user.';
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
      setSubmitError(friendly);
    } finally {
      setSubmitting(false);
    }
  };

  const appUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';

  const whatsAppHref = updatedCreds?.mobile
    ? buildCredentialsWhatsAppHref({
        mobile: updatedCreds.mobile,
        displayName: updatedCreds.displayName,
        employeeId: updatedCreds.employeeId,
        password: updatedCreds.password,
        role: updatedCreds.role,
        appUrl,
      })
    : null;

  const handleCopy = async () => {
    if (!updatedCreds) return;
    const text = buildCredentialsWhatsAppMessage({
      displayName: updatedCreds.displayName,
      employeeId: updatedCreds.employeeId,
      password: updatedCreds.password,
      role: updatedCreds.role,
      appUrl,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard may be unavailable
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="regenerate-password-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
        onClick={() => !submitting && onClose()}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
            <h2
              id="regenerate-password-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              {updatedCreds ? 'New Password Issued' : 'Regenerate Password'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close regenerate password dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {updatedCreds ? (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="flex items-start gap-3 p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <CheckCircle2
                className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-emerald-950">
                  Password updated for {updatedCreds.displayName} ({formatRoleBadge(updatedCreds.role)}).
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Their previous password is now disabled and all routes, dealers, and visits stay linked.
                </p>
              </div>
            </div>

            <dl className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50/60 text-sm">
              <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs text-slate-500">Employee ID</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {updatedCreds.employeeId}
                </dd>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs text-slate-500">New Password</dt>
                <dd className="font-mono font-semibold text-slate-900 select-all">
                  {updatedCreds.password}
                </dd>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs text-slate-500">Mobile Number</dt>
                <dd className="font-mono text-xs text-slate-800">
                  {updatedCreds.mobile || 'Not set'}
                </dd>
              </div>
            </dl>

            <div className="space-y-2.5">
              {whatsAppHref ? (
                <a
                  href={whatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Send New Password on WhatsApp</span>
                </a>
              ) : (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Add a mobile number in Edit User to send via WhatsApp, or copy the login message below.
                </p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Message</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-6 space-y-4 overflow-y-auto">
            <p className="text-xs text-slate-600 leading-relaxed">
              Generate a fresh password for <span className="font-semibold text-slate-900">{user.displayName}</span>. Their previous password will immediately stop working, while all routes, dealers, visits, and team links remain intact.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Employee ID
                </label>
                <input
                  type="text"
                  value={empId}
                  readOnly
                  aria-readonly="true"
                  className="w-full px-3 py-2 text-sm font-mono uppercase text-slate-700 bg-slate-50 border border-slate-200 rounded-lg cursor-default focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="regen-user-mobile"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  WhatsApp Mobile <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  id="regen-user-mobile"
                  type="tel"
                  value={mobile}
                  onChange={(e) => {
                    setMobile(e.target.value);
                    if (errors.mobile) setErrors((p) => ({ ...p, mobile: '' }));
                  }}
                  placeholder="e.g., 9876543210"
                  aria-invalid={Boolean(errors.mobile)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
                {errors.mobile && (
                  <p role="alert" className="mt-1 text-xs text-red-600">
                    {errors.mobile}
                  </p>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="regen-user-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  New Login Password
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPassword(DEFAULT_ACTIVATION_PASSWORD)}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                  >
                    Use Default
                  </button>
                  <button
                    type="button"
                    onClick={() => setPassword(generateTemporaryPassword(10))}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>Generate</span>
                  </button>
                </div>
              </div>
              <div className="relative">
                <input
                  id="regen-user-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) setErrors((p) => ({ ...p, password: '' }));
                  }}
                  aria-invalid={Boolean(errors.password)}
                  className="w-full pl-3 pr-9 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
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
              {errors.password && (
                <p role="alert" className="mt-1 text-xs text-red-600">
                  {errors.password}
                </p>
              )}
            </div>

            {submitError && (
              <div
                role="alert"
                className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg leading-relaxed"
              >
                {submitError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {submitting ? 'Updating...' : 'Regenerate & Share'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
