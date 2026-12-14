import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  HQ,
  HQFormInput,
  Route,
  RouteFormInput,
  RouteStatus,
  UserEditFormInput,
  UserInvite,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types';
import {
  FIELD_LIMITS,
  VISIT_DAY_OPTIONS,
  filterAssignableSalespeople,
  isSalesperson,
  isUserBlocked,
  validateHQInput,
  validateRouteInput,
  validateUserEditInput,
} from '../utils/visitLogic';
import {
  ASSIGNABLE_FIELD_ROLES,
  ROLE_META,
  formatRoleBadge,
  getEligibleManagers,
  isFieldRole,
  normalizeUserRole,
} from '../utils/roleHierarchy';
import {
  formatUserIdentifier,
  getDisplayContactEmail,
} from '../utils/employeeAuth';
import { AddressAutocompleteInput } from './AddressAutocompleteInput';

export type AdminEditTarget =
  | { type: 'user'; user: UserProfile; lockAccess: boolean }
  | { type: 'invite'; invite: UserInvite }
  | { type: 'hq'; hq: HQ }
  | { type: 'route'; route: Route };

interface AdminEditModalProps {
  target: AdminEditTarget | null;
  hqs: HQ[];
  users: UserProfile[];
  onClose: () => void;
  onSaveUser: (user: UserProfile, input: UserEditFormInput) => Promise<void>;
  onSaveInvite: (invite: UserInvite, input: UserEditFormInput) => Promise<void>;
  onSaveHQ: (hq: HQ, input: HQFormInput) => Promise<void>;
  onSaveRoute: (route: Route, input: RouteFormInput) => Promise<void>;
}

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-slate-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500';

export function AdminEditModal({
  target,
  hqs,
  users,
  onClose,
  onSaveUser,
  onSaveInvite,
  onSaveHQ,
  onSaveRoute,
}: AdminEditModalProps) {
  const [userForm, setUserForm] = useState<UserEditFormInput>({
    displayName: '',
    mobile: '',
    contactEmail: '',
    role: 'MR',
    hqId: '',
    status: 'active',
    managerId: '',
  });
  const [hqForm, setHqForm] = useState<HQFormInput>({
    code: '',
    name: '',
    city: '',
    state: '',
    address: '',
  });
  const [routeForm, setRouteForm] = useState<RouteFormInput>({
    code: '',
    name: '',
    hqId: '',
    visitDay: 'Monday',
    status: 'Active',
    assignedUserId: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!target) return;
    setErrors({});
    setSubmitting(false);

    if (target.type === 'user') {
      setUserForm({
        displayName: target.user.displayName,
        mobile: target.user.mobile ?? '',
        contactEmail: getDisplayContactEmail(target.user),
        role: normalizeUserRole(target.user.role),
        hqId: target.user.hqId,
        status: isUserBlocked(target.user) ? 'blocked' : 'active',
        managerId: target.user.managerId ?? '',
      });
    } else if (target.type === 'invite') {
      setUserForm({
        displayName: target.invite.displayName,
        mobile: '',
        contactEmail: target.invite.email ?? '',
        role: normalizeUserRole(target.invite.role),
        hqId: target.invite.hqId,
        status: isUserBlocked(target.invite) ? 'blocked' : 'active',
        managerId: target.invite.managerId ?? '',
      });
    } else if (target.type === 'hq') {
      setHqForm({
        code: target.hq.code,
        name: target.hq.name,
        city: target.hq.city,
        state: target.hq.state,
        address: target.hq.address,
      });
    } else if (target.type === 'route') {
      setRouteForm({
        code: target.route.code,
        name: target.route.name,
        hqId: target.route.hqId,
        visitDay: target.route.visitDay,
        status: target.route.status,
        assignedUserId: target.route.assignedUserId,
      });
    }
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [target, submitting, onClose]);

  if (!target) return null;

  const assignableSalespeople = filterAssignableSalespeople(users);
  const routeAssigneeIsSalesperson = assignableSalespeople.some(
    (u) => u.uid === (routeForm.assignedUserId ?? '')
  );

  const heading =
    target.type === 'user'
      ? isSalesperson(target.user)
        ? 'Edit Salesperson'
        : 'Edit Team Member'
      : target.type === 'invite'
        ? 'Edit Invited User'
        : target.type === 'hq'
          ? 'Edit Headquarters'
          : 'Edit Route';

  const subtitle =
    target.type === 'user'
      ? formatUserIdentifier(target.user)
      : target.type === 'invite'
        ? `${target.invite.email} · Legacy invite`
        : target.type === 'hq'
          ? `Updating HQ name automatically syncs mapped routes, salespeople, and dealers.`
          : `Updating route details automatically syncs mapped dealers and salesperson assignment.`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (target.type === 'user') {
      const existingRole = normalizeUserRole(target.user.role);
      const requestedRole = normalizeUserRole(userForm.role);
      const effectiveRole =
        target.lockAccess || existingRole === 'ADMIN'
          ? existingRole
          : requestedRole === 'ADMIN'
            ? existingRole
            : requestedRole;
      const field = isFieldRole({ role: effectiveRole });
      const nextInput: UserEditFormInput = {
        ...userForm,
        role: effectiveRole,
        status: target.lockAccess
          ? isUserBlocked(target.user)
            ? 'blocked'
            : 'active'
          : userForm.status,
        hqId: field ? userForm.hqId : '',
        managerId: field ? userForm.managerId ?? '' : '',
      };
      const validationErrors = validateUserEditInput(nextInput);
      if (Object.keys(validationErrors).length > 0) {
        setErrors(validationErrors);
        return;
      }
      setSubmitting(true);
      try {
        await onSaveUser(target.user, nextInput);
        onClose();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (target.type === 'invite') {
      const existingRole = normalizeUserRole(target.invite.role);
      const requestedRole = normalizeUserRole(userForm.role);
      const effectiveRole =
        existingRole === 'ADMIN'
          ? existingRole
          : requestedRole === 'ADMIN'
            ? existingRole
            : requestedRole;
      const field = isFieldRole({ role: effectiveRole });
      const nextInput: UserEditFormInput = {
        ...userForm,
        role: effectiveRole,
        hqId: field ? userForm.hqId : '',
        managerId: field ? userForm.managerId ?? '' : '',
      };
      const validationErrors = validateUserEditInput(nextInput);
      if (Object.keys(validationErrors).length > 0) {
        setErrors(validationErrors);
        return;
      }
      setSubmitting(true);
      try {
        await onSaveInvite(target.invite, nextInput);
        onClose();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (target.type === 'hq') {
      const validationErrors = validateHQInput(hqForm);
      if (Object.keys(validationErrors).length > 0) {
        setErrors(validationErrors);
        return;
      }
      setSubmitting(true);
      try {
        await onSaveHQ(target.hq, hqForm);
        onClose();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const validationErrors = validateRouteInput(routeForm, assignableSalespeople);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setSubmitting(true);
    try {
      await onSaveRoute(target.route, routeForm);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-edit-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="admin-edit-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              {heading}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 truncate">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close edit dialog"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-6 space-y-4">
          {(target.type === 'user' || target.type === 'invite') && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-user-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="edit-user-name"
                    type="text"
                    maxLength={FIELD_LIMITS.name}
                    value={userForm.displayName}
                    onChange={(e) => {
                      setUserForm((prev) => ({ ...prev, displayName: e.target.value }));
                      if (errors.displayName) {
                        setErrors((prev) => ({ ...prev, displayName: '' }));
                      }
                    }}
                    aria-invalid={Boolean(errors.displayName)}
                    className={INPUT_CLASS}
                  />
                  {errors.displayName && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.displayName}
                    </p>
                  )}
                </div>

                {target.type === 'user' && (
                  <div>
                    <label
                      htmlFor="edit-user-mobile"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Mobile Number
                    </label>
                    <input
                      id="edit-user-mobile"
                      type="tel"
                      maxLength={20}
                      value={userForm.mobile ?? ''}
                      onChange={(e) => {
                        setUserForm((prev) => ({ ...prev, mobile: e.target.value }));
                        if (errors.mobile) {
                          setErrors((prev) => ({ ...prev, mobile: '' }));
                        }
                      }}
                      placeholder="e.g., 9876543210"
                      aria-invalid={Boolean(errors.mobile)}
                      className={INPUT_CLASS}
                    />
                    {errors.mobile && (
                      <p role="alert" className="mt-1 text-xs text-red-600">
                        {errors.mobile}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {target.type === 'user' && (
                <div>
                  <label
                    htmlFor="edit-user-contact-email"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Email ID <span className="text-slate-400 font-normal">(profile data only — not used for login)</span>
                  </label>
                  <input
                    id="edit-user-contact-email"
                    type="email"
                    maxLength={FIELD_LIMITS.email}
                    value={userForm.contactEmail ?? ''}
                    onChange={(e) => {
                      setUserForm((prev) => ({ ...prev, contactEmail: e.target.value }));
                      if (errors.contactEmail) {
                        setErrors((prev) => ({ ...prev, contactEmail: '' }));
                      }
                    }}
                    placeholder="e.g., user@sangampharmaceuticals.com"
                    aria-invalid={Boolean(errors.contactEmail)}
                    className={INPUT_CLASS}
                  />
                  {errors.contactEmail && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.contactEmail}
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-user-role"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Role
                  </label>
                  {(() => {
                    const isExistingAdmin =
                      (target.type === 'user' && normalizeUserRole(target.user.role) === 'ADMIN') ||
                      (target.type === 'invite' && normalizeUserRole(target.invite.role) === 'ADMIN');
                    const roleLocked =
                      isExistingAdmin || (target.type === 'user' && target.lockAccess);
                    const roleOptions = isExistingAdmin
                      ? (['ADMIN'] as const)
                      : ASSIGNABLE_FIELD_ROLES;
                    return (
                      <select
                        id="edit-user-role"
                        value={normalizeUserRole(userForm.role)}
                        disabled={roleLocked}
                        onChange={(e) => {
                          const nextRole = e.target.value as UserRole;
                          const field = isFieldRole({ role: nextRole });
                          const excludeUid = target.type === 'user' ? target.user.uid : undefined;
                          const nextManagers = getEligibleManagers(users, nextRole, excludeUid);
                          const keepManager =
                            field &&
                            nextManagers.some((m) => m.uid === (userForm.managerId ?? ''));
                          setUserForm((prev) => ({
                            ...prev,
                            role: nextRole,
                            hqId: field ? prev.hqId : '',
                            managerId: keepManager ? prev.managerId : '',
                          }));
                        }}
                        className={INPUT_CLASS}
                      >
                        {roleOptions.map((r) => (
                          <option key={r} value={r}>
                            {r} — {ROLE_META[r].title}
                          </option>
                        ))}
                      </select>
                    );
                  })()}
                </div>

                <div>
                  <label
                    htmlFor="edit-user-status"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Access Status
                  </label>
                  <select
                    id="edit-user-status"
                    value={userForm.status}
                    disabled={target.type === 'user' && target.lockAccess}
                    onChange={(e) =>
                      setUserForm((prev) => ({
                        ...prev,
                        status: e.target.value as UserStatus,
                      }))
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="active">Active</option>
                    <option value="blocked">Blocked</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-user-hq"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Assigned HQ
                  </label>
                  {isSalesperson({ role: userForm.role }) ? (
                    <select
                      id="edit-user-hq"
                      value={userForm.hqId}
                      onChange={(e) =>
                        setUserForm((prev) => ({ ...prev, hqId: e.target.value }))
                      }
                      className={INPUT_CLASS}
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

                <div>
                  <label
                    htmlFor="edit-user-manager"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Reports To (Manager)
                  </label>
                  {isFieldRole({ role: userForm.role }) ? (
                    <select
                      id="edit-user-manager"
                      value={userForm.managerId ?? ''}
                      onChange={(e) =>
                        setUserForm((prev) => ({ ...prev, managerId: e.target.value }))
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="">Unassigned (Top-level)</option>
                      {getEligibleManagers(
                        users,
                        userForm.role,
                        target.type === 'user' ? target.user.uid : undefined
                      ).map((mgr) => (
                        <option key={mgr.uid} value={mgr.uid}>
                          [{formatRoleBadge(mgr.role)}] {mgr.displayName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="px-3 py-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                      Top-level Administrator
                    </p>
                  )}
                </div>
              </div>

              {target.type === 'user' && target.lockAccess && (
                <p className="text-xs text-slate-500">
                  Role and access status are locked for your own account and the primary workspace owner.
                </p>
              )}
            </>
          )}

          {target.type === 'hq' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="edit-hq-code"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    HQ Code
                  </label>
                  <input
                    id="edit-hq-code"
                    type="text"
                    maxLength={FIELD_LIMITS.code}
                    value={hqForm.code}
                    onChange={(e) => {
                      setHqForm((prev) => ({ ...prev, code: e.target.value }));
                      if (errors.code) setErrors((prev) => ({ ...prev, code: '' }));
                    }}
                    aria-invalid={Boolean(errors.code)}
                    className={`${INPUT_CLASS} font-mono uppercase`}
                  />
                  {errors.code && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.code}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-hq-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Headquarters Name
                  </label>
                  <input
                    id="edit-hq-name"
                    type="text"
                    maxLength={FIELD_LIMITS.name}
                    value={hqForm.name}
                    onChange={(e) => {
                      setHqForm((prev) => ({ ...prev, name: e.target.value }));
                      if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
                    }}
                    aria-invalid={Boolean(errors.name)}
                    className={INPUT_CLASS}
                  />
                  {errors.name && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.name}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-hq-city"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    City
                  </label>
                  <input
                    id="edit-hq-city"
                    type="text"
                    maxLength={FIELD_LIMITS.city}
                    value={hqForm.city}
                    onChange={(e) => {
                      setHqForm((prev) => ({ ...prev, city: e.target.value }));
                      if (errors.city) setErrors((prev) => ({ ...prev, city: '' }));
                    }}
                    aria-invalid={Boolean(errors.city)}
                    className={INPUT_CLASS}
                  />
                  {errors.city && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.city}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="edit-hq-state"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    State / Region
                  </label>
                  <input
                    id="edit-hq-state"
                    type="text"
                    maxLength={FIELD_LIMITS.state}
                    value={hqForm.state}
                    onChange={(e) =>
                      setHqForm((prev) => ({ ...prev, state: e.target.value }))
                    }
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-hq-address"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Street Address
                </label>
                <AddressAutocompleteInput
                  id="edit-hq-address"
                  value={hqForm.address}
                  onChange={(nextAddress) =>
                    setHqForm((prev) => ({ ...prev, address: nextAddress }))
                  }
                  onAddressSelect={(resolved) =>
                    setHqForm((prev) => ({
                      ...prev,
                      address: resolved.streetAddress || resolved.formattedAddress,
                      city: resolved.city || prev.city,
                      state: resolved.state || prev.state,
                    }))
                  }
                  placeholder="Enter office address"
                  className={INPUT_CLASS}
                />
              </div>
            </>
          )}

          {target.type === 'route' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="edit-route-code"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Route Code
                  </label>
                  <input
                    id="edit-route-code"
                    type="text"
                    maxLength={FIELD_LIMITS.code}
                    value={routeForm.code}
                    onChange={(e) => {
                      setRouteForm((prev) => ({ ...prev, code: e.target.value }));
                      if (errors.code) setErrors((prev) => ({ ...prev, code: '' }));
                    }}
                    aria-invalid={Boolean(errors.code)}
                    className={`${INPUT_CLASS} font-mono uppercase`}
                  />
                  {errors.code && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.code}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-route-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Route Name
                  </label>
                  <input
                    id="edit-route-name"
                    type="text"
                    maxLength={FIELD_LIMITS.name}
                    value={routeForm.name}
                    onChange={(e) => {
                      setRouteForm((prev) => ({ ...prev, name: e.target.value }));
                      if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
                    }}
                    aria-invalid={Boolean(errors.name)}
                    className={INPUT_CLASS}
                  />
                  {errors.name && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.name}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-route-hq"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Parent HQ
                  </label>
                  <select
                    id="edit-route-hq"
                    value={routeForm.hqId}
                    onChange={(e) => {
                      setRouteForm((prev) => ({ ...prev, hqId: e.target.value }));
                      if (errors.hqId) setErrors((prev) => ({ ...prev, hqId: '' }));
                    }}
                    aria-invalid={Boolean(errors.hqId)}
                    className={INPUT_CLASS}
                  >
                    {hqs.length === 0 && <option value="">No HQ available</option>}
                    {hqs.map((hq) => (
                      <option key={hq.id} value={hq.id}>
                        {hq.code} — {hq.name}
                      </option>
                    ))}
                  </select>
                  {errors.hqId && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.hqId}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="edit-route-salesperson"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Assigned Salesperson
                  </label>
                  <select
                    id="edit-route-salesperson"
                    value={routeAssigneeIsSalesperson ? routeForm.assignedUserId ?? '' : ''}
                    onChange={(e) => {
                      setRouteForm((prev) => ({
                        ...prev,
                        assignedUserId: e.target.value,
                      }));
                      if (errors.assignedUserId) {
                        setErrors((prev) => ({ ...prev, assignedUserId: '' }));
                      }
                    }}
                    aria-invalid={Boolean(errors.assignedUserId)}
                    className={INPUT_CLASS}
                  >
                    {assignableSalespeople.length === 0 ? (
                      <option value="">No registered salesperson available</option>
                    ) : (
                      <>
                        {!routeAssigneeIsSalesperson && (
                          <option value="" disabled>
                            Select salesperson...
                          </option>
                        )}
                        {assignableSalespeople.map((u) => (
                          <option key={u.uid} value={u.uid}>
                            {u.displayName}
                            {isUserBlocked(u) ? ' (Blocked)' : ''}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  {errors.assignedUserId && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.assignedUserId}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-route-day"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Visit Day
                  </label>
                  <select
                    id="edit-route-day"
                    value={routeForm.visitDay}
                    onChange={(e) => {
                      setRouteForm((prev) => ({ ...prev, visitDay: e.target.value }));
                      if (errors.visitDay) {
                        setErrors((prev) => ({ ...prev, visitDay: '' }));
                      }
                    }}
                    aria-invalid={Boolean(errors.visitDay)}
                    className={INPUT_CLASS}
                  >
                    {VISIT_DAY_OPTIONS.map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                  {errors.visitDay && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {errors.visitDay}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="edit-route-status"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="edit-route-status"
                    value={routeForm.status}
                    onChange={(e) =>
                      setRouteForm((prev) => ({
                        ...prev,
                        status: e.target.value as RouteStatus,
                      }))
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="Active">Active</option>
                    <option value="Paused">Paused</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
            <p className="text-[11px] text-slate-400">
              Every change is recorded in the Admin Edit Log.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors"
              >
                {submitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
