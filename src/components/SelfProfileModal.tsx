import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { UserProfile } from '../types';
import { FIELD_LIMITS } from '../utils/visitLogic';
import {
  getDisplayContactEmail,
  getDisplayEmployeeId,
  normalizeContactEmail,
  normalizeMobileInput,
  validateContactEmail,
  validateMobileNumber,
} from '../utils/employeeAuth';
import { formatRoleBadge } from '../utils/roleHierarchy';

interface SelfProfileModalProps {
  open: boolean;
  profile: UserProfile;
  onClose: () => void;
  onSave: (input: {
    displayName: string;
    mobile: string;
    contactEmail: string;
  }) => Promise<void>;
}

export function SelfProfileModal({
  open,
  profile,
  onClose,
  onSave,
}: SelfProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [mobile, setMobile] = useState(profile.mobile ?? '');
  const [contactEmail, setContactEmail] = useState(getDisplayContactEmail(profile));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDisplayName(profile.displayName);
      setMobile(profile.mobile ?? '');
      setContactEmail(getDisplayContactEmail(profile));
      setErrors({});
      setSaving(false);
    }
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const empId = getDisplayEmployeeId(profile);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const nextErrors: Record<string, string> = {};
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      nextErrors.displayName = 'Full name is required.';
    } else if (trimmedName.length > FIELD_LIMITS.name) {
      nextErrors.displayName = `Name must be ${FIELD_LIMITS.name} characters or fewer.`;
    }

    const mobileErr = validateMobileNumber(mobile, false);
    if (mobileErr) nextErrors.mobile = mobileErr;

    const emailErr = validateContactEmail(contactEmail, false);
    if (emailErr) nextErrors.contactEmail = emailErr;

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      await onSave({
        displayName: trimmedName,
        mobile: normalizeMobileInput(mobile),
        contactEmail: normalizeContactEmail(contactEmail),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="self-profile-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
        onClick={() => !saving && onClose()}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="self-profile-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              My Profile
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {formatRoleBadge(profile.role)}
              {empId ? ` · Employee ID ${empId}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close my profile dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="self-profile-emp-id"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Employee ID
              </label>
              <input
                id="self-profile-emp-id"
                type="text"
                value={empId || 'Auto-assigned'}
                readOnly
                aria-readonly="true"
                className="w-full px-3 py-2 text-sm font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-lg cursor-default focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="self-profile-mobile"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Mobile Number
              </label>
              <input
                id="self-profile-mobile"
                type="tel"
                maxLength={20}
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
            <label
              htmlFor="self-profile-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Full Name
            </label>
            <input
              id="self-profile-name"
              type="text"
              maxLength={FIELD_LIMITS.name}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (errors.displayName) setErrors((p) => ({ ...p, displayName: '' }));
              }}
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
              htmlFor="self-profile-email"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Email ID <span className="text-slate-400 font-normal">(profile data only — login uses Employee ID)</span>
            </label>
            <input
              id="self-profile-email"
              type="email"
              maxLength={FIELD_LIMITS.email}
              value={contactEmail}
              onChange={(e) => {
                setContactEmail(e.target.value);
                if (errors.contactEmail) setErrors((p) => ({ ...p, contactEmail: '' }));
              }}
              placeholder="e.g., name@sangampharmaceuticals.com"
              aria-invalid={Boolean(errors.contactEmail)}
              className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none"
            />
            {errors.contactEmail && (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {errors.contactEmail}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
