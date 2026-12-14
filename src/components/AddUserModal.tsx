import { FormEvent, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  CanonicalRole,
  HQ,
  UserInvite,
  UserInviteFormInput,
  UserProfile,
} from '../types';
import { validateUserInviteInput } from '../utils/visitLogic';
import {
  CANONICAL_ROLES,
  ROLE_META,
  formatRoleBadge,
  getEligibleManagers,
  isFieldRole,
} from '../utils/roleHierarchy';

interface AddUserModalProps {
  open: boolean;
  hqs: HQ[];
  existingUsers: UserProfile[];
  existingInvites: UserInvite[];
  onClose: () => void;
  onSubmit: (input: UserInviteFormInput) => Promise<void>;
}

export function AddUserModal({
  open,
  hqs,
  existingUsers,
  existingInvites,
  onClose,
  onSubmit,
}: AddUserModalProps) {
  const [form, setForm] = useState<UserInviteFormInput>({
    displayName: '',
    email: '',
    role: 'MR',
    hqId: hqs[0]?.id ?? '',
    managerId: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({
        displayName: '',
        email: '',
        role: 'MR',
        hqId: hqs[0]?.id ?? '',
        managerId: '',
      });
      setErrors({});
      setSubmitError(null);
      setSubmitting(false);
    }
    // Only reset form state when modal opens, not on live Firestore hqs updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const eligibleManagers = useMemo(
    () => getEligibleManagers(existingUsers, form.role),
    [existingUsers, form.role]
  );

  if (!open) return null;

  const updateField = <K extends keyof UserInviteFormInput>(
    key: K,
    value: UserInviteFormInput[K]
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
    const normalizedForm: UserInviteFormInput = {
      ...form,
      hqId: field ? form.hqId : '',
      managerId: field ? form.managerId ?? '' : '',
    };
    const nextErrors = validateUserInviteInput(
      normalizedForm,
      existingUsers,
      existingInvites
    );
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(normalizedForm);
      onClose();
    } catch (err) {
      let msg = 'Unable to add user. Please check your permissions and try again.';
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
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="add-user-modal-title" className="text-base font-semibold text-slate-900">
            Add Team User
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add user dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-6 space-y-4">
          <p className="text-xs text-slate-500 leading-relaxed">
            Pre-register a colleague by Google email. Their role (MR, ASM, ZSM, or ADMIN),
            reporting manager, and HQ are applied automatically on first sign-in.
          </p>

          <div>
            <label
              htmlFor="invite-display-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Full Name
            </label>
            <input
              id="invite-display-name"
              type="text"
              value={form.displayName}
              onChange={(e) => updateField('displayName', e.target.value)}
              placeholder="e.g., Rahul Tiwari"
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
              htmlFor="invite-email"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Google Email Address
            </label>
            <input
              id="invite-email"
              type="email"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              placeholder="colleague@gmail.com"
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
            {errors.email && (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {errors.email}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="invite-role"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Role
              </label>
              <select
                id="invite-role"
                value={form.role}
                onChange={(e) => updateField('role', e.target.value as CanonicalRole)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
              >
                {CANONICAL_ROLES.map((r) => (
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
                htmlFor="invite-hq"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Assigned HQ
              </label>
              {isField ? (
                <select
                  id="invite-hq"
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
                htmlFor="invite-manager"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Reports To (Manager)
              </label>
              <select
                id="invite-manager"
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
                The reporting manager (and their supervisors) can view this user&apos;s reports and schedule visits for them.
              </p>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg"
            >
              {submitError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Adding...' : 'Add User'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
