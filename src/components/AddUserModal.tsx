import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  MessageCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  CanonicalRole,
  CreatedUserCredentials,
  HQ,
  UserCreateFormInput,
  UserProfile,
} from '../types';
import {
  buildCredentialsWhatsAppHref,
  buildCredentialsWhatsAppMessage,
  generateNextEmployeeId,
  generateTemporaryPassword,
  normalizeContactEmail,
  normalizeEmployeeId,
  validateCreateUserInput,
} from '../utils/employeeAuth';
import {
  ASSIGNABLE_FIELD_ROLES,
  ROLE_META,
  formatRoleBadge,
  getEligibleManagers,
  isFieldRole,
} from '../utils/roleHierarchy';

interface AddUserModalProps {
  open: boolean;
  hqs: HQ[];
  existingUsers: UserProfile[];
  onClose: () => void;
  onSubmit: (input: UserCreateFormInput) => Promise<CreatedUserCredentials>;
}

export function AddUserModal({
  open,
  hqs,
  existingUsers,
  onClose,
  onSubmit,
}: AddUserModalProps) {
  const [form, setForm] = useState<UserCreateFormInput>({
    employeeId: '',
    displayName: '',
    mobile: '',
    contactEmail: '',
    password: '',
    role: 'MR',
    hqId: hqs[0]?.id ?? '',
    managerId: '',
  });
  const [showPassword, setShowPassword] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdCredentials, setCreatedCredentials] =
    useState<CreatedUserCredentials | null>(null);
  const [copied, setCopied] = useState(false);

  const autoEmployeeId = useMemo(
    () => generateNextEmployeeId(existingUsers),
    [existingUsers]
  );

  useEffect(() => {
    if (open) {
      setForm({
        employeeId: generateNextEmployeeId(existingUsers),
        displayName: '',
        mobile: '',
        contactEmail: '',
        password: generateTemporaryPassword(10),
        role: 'MR',
        hqId: hqs[0]?.id ?? '',
        managerId: '',
      });
      setShowPassword(true);
      setErrors({});
      setSubmitError(null);
      setSubmitting(false);
      setCreatedCredentials(null);
      setCopied(false);
    }
    // Only reset form state when modal opens, not on live Firestore updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  const eligibleManagers = useMemo(
    () => getEligibleManagers(existingUsers, form.role),
    [existingUsers, form.role]
  );

  if (!open) return null;

  const updateField = <K extends keyof UserCreateFormInput>(
    key: K,
    value: UserCreateFormInput[K]
  ) => {
    setForm((prev) => {
      if (key === 'role') {
        const nextRole = value as CanonicalRole;
        const field = isFieldRole({ role: nextRole });
        const nextManagers = getEligibleManagers(existingUsers, nextRole);
        const keepManager =
          field && nextManagers.some((m) => m.uid === (prev.managerId ?? ''));
        return {
          ...prev,
          role: nextRole,
          hqId: field ? prev.hqId : '',
          managerId: keepManager ? prev.managerId : '',
        };
      }
      return { ...prev, [key]: value };
    });
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: '' }));
    }
    if (submitError) {
      setSubmitError(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const field = isFieldRole({ role: form.role });
    const normalizedForm: UserCreateFormInput = {
      ...form,
      employeeId: normalizeEmployeeId(autoEmployeeId),
      displayName: form.displayName.trim(),
      mobile: form.mobile.trim(),
      contactEmail: normalizeContactEmail(form.contactEmail),
      hqId: field ? form.hqId : '',
      managerId: field ? form.managerId ?? '' : '',
    };
    const nextErrors = validateCreateUserInput(normalizedForm, existingUsers);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSubmitting(true);
    try {
      const created = await onSubmit(normalizedForm);
      setCreatedCredentials(created);
    } catch (err) {
      let msg = 'Unable to create employee account. Please check your permissions and try again.';
      if (err instanceof Error && err.message) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          if (parsed?.error) msg = parsed.error;
        } catch {
          msg = err.message;
        }
      }
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const appUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';

  const whatsAppHref = createdCredentials
    ? buildCredentialsWhatsAppHref({
        mobile: createdCredentials.mobile,
        displayName: createdCredentials.displayName,
        employeeId: createdCredentials.employeeId,
        password: createdCredentials.password,
        role: createdCredentials.role,
        appUrl,
      })
    : null;

  const handleCopyCredentials = async () => {
    if (!createdCredentials) return;
    const text = buildCredentialsWhatsAppMessage({
      displayName: createdCredentials.displayName,
      employeeId: createdCredentials.employeeId,
      password: createdCredentials.password,
      role: createdCredentials.role,
      appUrl,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const isField = isFieldRole({ role: form.role });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-user-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
        onClick={() => !submitting && onClose()}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <h2 id="add-user-modal-title" className="text-base font-semibold text-slate-900">
            {createdCredentials ? 'Employee Account Ready' : 'Add Authorized Employee'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close add user dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {createdCredentials ? (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="flex items-start gap-3 p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <CheckCircle2
                className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-emerald-950">
                  {createdCredentials.displayName} ({formatRoleBadge(createdCredentials.role)}) is ready to sign in.
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Share the Employee ID and password on WhatsApp now. For security, the password is not stored in the database.
                </p>
              </div>
            </div>

            <dl className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50/60 text-sm">
              <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs text-slate-500">Employee ID</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {createdCredentials.employeeId}
                </dd>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs text-slate-500">Password</dt>
                <dd className="font-mono font-semibold text-slate-900 select-all">
                  {createdCredentials.password}
                </dd>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs text-slate-500">Mobile Number</dt>
                <dd className="font-mono text-xs text-slate-800">
                  {createdCredentials.mobile}
                </dd>
              </div>
              {createdCredentials.contactEmail && (
                <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-xs text-slate-500">Email ID (Data)</dt>
                  <dd className="text-xs text-slate-800 truncate">
                    {createdCredentials.contactEmail}
                  </dd>
                </div>
              )}
              {createdCredentials.hqName && (
                <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-xs text-slate-500">Assigned HQ</dt>
                  <dd className="text-xs font-medium text-slate-800">
                    {createdCredentials.hqName}
                  </dd>
                </div>
              )}
            </dl>

            <div className="space-y-2.5">
              {whatsAppHref && (
                <a
                  href={whatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Send ID &amp; Password on WhatsApp</span>
                </a>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyCredentials()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>Copied Message</span>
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
          <form
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            className="p-6 space-y-4 overflow-y-auto"
          >
            <p className="text-xs text-slate-500 leading-relaxed">
              Generate an Employee ID and password for an authorized staff member, then send their login details directly on WhatsApp.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="add-user-emp-id"
                    className="block text-xs font-medium text-slate-700 whitespace-nowrap"
                  >
                    Employee ID
                  </label>
                  <span className="text-[11px] font-medium text-emerald-700 whitespace-nowrap">
                    Auto-assigned
                  </span>
                </div>
                <input
                  id="add-user-emp-id"
                  type="text"
                  value={autoEmployeeId}
                  readOnly
                  aria-readonly="true"
                  className="w-full px-3 py-2 text-sm font-mono uppercase text-slate-700 bg-slate-50 border border-slate-200 rounded-lg cursor-default focus:outline-none"
                />
                {errors.employeeId && (
                  <p role="alert" className="mt-1 text-xs text-red-600">
                    {errors.employeeId}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="add-user-mobile"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Mobile Number
                </label>
                <input
                  id="add-user-mobile"
                  type="tel"
                  value={form.mobile}
                  onChange={(e) => updateField('mobile', e.target.value)}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="add-user-display-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Full Name
                </label>
                <input
                  id="add-user-display-name"
                  type="text"
                  value={form.displayName}
                  onChange={(e) => updateField('displayName', e.target.value)}
                  placeholder="e.g., Rahul Tiwari"
                  aria-invalid={Boolean(errors.displayName)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
                {errors.displayName && (
                  <p role="alert" className="mt-1 text-xs text-red-600">
                    {errors.displayName}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="add-user-contact-email"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Email ID <span className="text-slate-400 font-normal">(optional data)</span>
                </label>
                <input
                  id="add-user-contact-email"
                  type="email"
                  value={form.contactEmail ?? ''}
                  onChange={(e) => updateField('contactEmail', e.target.value)}
                  placeholder="e.g., rahul@example.com"
                  aria-invalid={Boolean(errors.contactEmail)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
                {errors.contactEmail && (
                  <p role="alert" className="mt-1 text-xs text-red-600">
                    {errors.contactEmail}
                  </p>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="add-user-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Login Password
                </label>
                <button
                  type="button"
                  onClick={() => updateField('password', generateTemporaryPassword(10))}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  <span>Generate</span>
                </button>
              </div>
              <div className="relative">
                <input
                  id="add-user-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => updateField('password', e.target.value)}
                  placeholder="Min 6 characters"
                  aria-invalid={Boolean(errors.password)}
                  className="w-full pl-3 pr-9 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="add-user-role"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Role
                </label>
                <select
                  id="add-user-role"
                  value={form.role}
                  onChange={(e) => updateField('role', e.target.value as CanonicalRole)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  {ASSIGNABLE_FIELD_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r} — {ROLE_META[r].title}
                    </option>
                  ))}
                </select>
                {errors.role && (
                  <p role="alert" className="mt-1 text-xs text-red-600">
                    {errors.role}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="add-user-hq"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Assigned HQ
                </label>
                {isField ? (
                  <select
                    id="add-user-hq"
                    value={form.hqId}
                    onChange={(e) => updateField('hqId', e.target.value)}
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                  >
                    <option value="">Unassigned</option>
                    {hqs.map((hq) => (
                      <option key={hq.id} value={hq.id}>
                        {hq.code} — {hq.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="px-3 py-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                    Org-wide (Admin)
                  </p>
                )}
              </div>
            </div>

            {isField && (
              <div>
                <label
                  htmlFor="add-user-manager"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Reports To (Manager)
                </label>
                <select
                  id="add-user-manager"
                  value={form.managerId ?? ''}
                  onChange={(e) => updateField('managerId', e.target.value)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
                >
                  <option value="">
                    {eligibleManagers.length === 0
                      ? 'No higher-tier manager registered yet'
                      : 'Unassigned (Top-level)'}
                  </option>
                  {eligibleManagers.map((mgr) => (
                    <option key={mgr.uid} value={mgr.uid}>
                      [{formatRoleBadge(mgr.role)}] {mgr.displayName}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  The reporting manager (and their supervisors) can view this employee&apos;s reports and manage route dealers.
                </p>
              </div>
            )}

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
                {submitting ? 'Creating Account...' : 'Create & Share Credentials'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
