import { useMemo, useState } from 'react';
import { GitBranch, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { CanonicalRole, UserInvite, UserProfile, UserRole } from '../types';
import {
  ASSIGNABLE_FIELD_ROLES,
  CANONICAL_ROLES,
  HierarchyTreeNode,
  ROLE_META,
  buildOrgHierarchyTree,
  formatRoleBadge,
  getDirectSubordinates,
  getEligibleManagers,
  getSubordinateIds,
  isFieldRole,
  normalizeUserRole,
} from '../utils/roleHierarchy';
import { isUserBlocked } from '../utils/visitLogic';
import { formatUserIdentifier } from '../utils/employeeAuth';

interface AdminRoleManagementViewProps {
  currentUserId: string;
  primaryAdminUid: string;
  users: UserProfile[];
  pendingInvites: UserInvite[];
  onUpdateUserRole: (user: UserProfile, role: UserRole) => Promise<void>;
  onUpdateUserManager: (user: UserProfile, managerId: string) => Promise<void>;
  onUpdateInviteRole: (invite: UserInvite, role: UserRole) => Promise<void>;
  onUpdateInviteManager: (invite: UserInvite, managerId: string) => Promise<void>;
  onOpenAddUser: () => void;
}

const ROLE_TONE: Record<CanonicalRole, string> = {
  ADMIN: 'text-slate-900 font-semibold',
  ZSM: 'text-indigo-700 font-semibold',
  ASM: 'text-emerald-700 font-semibold',
  MR: 'text-slate-700 font-medium',
};

function HierarchyNodeRow({
  node,
  depth,
}: {
  node: HierarchyTreeNode;
  depth: number;
}) {
  const blocked = isUserBlocked(node.user);
  return (
    <div className={depth > 0 ? 'ml-5 pl-4 border-l border-slate-200' : ''}>
      <div className="py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`font-mono text-[11px] tracking-tight uppercase w-12 shrink-0 ${ROLE_TONE[node.canonicalRole]}`}
          >
            {node.canonicalRole}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 truncate">
              {node.user.displayName}
              {blocked && (
                <span className="ml-2 text-xs font-normal text-red-600">
                  · Blocked
                </span>
              )}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {formatUserIdentifier(node.user)}
              {node.user.hqName ? ` · ${node.user.hqName}` : ''}
            </p>
          </div>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
          {node.totalSubordinateCount > 0
            ? `${node.directReportCount} direct · ${node.totalSubordinateCount} total team`
            : node.canonicalRole === 'MR'
              ? 'Field Rep'
              : 'No direct reports'}
        </div>
      </div>

      {node.children.length > 0 && (
        <div className="mt-0.5">
          {node.children.map((child) => (
            <HierarchyNodeRow key={child.user.uid} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminRoleManagementView({
  currentUserId,
  primaryAdminUid,
  users,
  pendingInvites,
  onUpdateUserRole,
  onUpdateUserManager,
  onUpdateInviteRole,
  onUpdateInviteManager,
  onOpenAddUser,
}: AdminRoleManagementViewProps) {
  const [roleFilter, setRoleFilter] = useState<CanonicalRole | 'ALL'>('ALL');
  const [viewMode, setViewMode] = useState<'assignments' | 'tree'>('assignments');

  const roleCounts = useMemo(() => {
    const counts: Record<CanonicalRole, number> = {
      MR: 0,
      ASM: 0,
      ZSM: 0,
      ADMIN: 0,
    };
    for (const u of users) {
      counts[normalizeUserRole(u.role)] += 1;
    }
    return counts;
  }, [users]);

  const hierarchyTree = useMemo(() => buildOrgHierarchyTree(users), [users]);

  const filteredUsers = useMemo(() => {
    const sorted = [...users].sort((a, b) => {
      const rankDiff =
        ROLE_META[normalizeUserRole(b.role)].rank -
        ROLE_META[normalizeUserRole(a.role)].rank;
      if (rankDiff !== 0) return rankDiff;
      return a.displayName.localeCompare(b.displayName);
    });
    if (roleFilter === 'ALL') return sorted;
    return sorted.filter((u) => normalizeUserRole(u.role) === roleFilter);
  }, [users, roleFilter]);

  const filteredInvites = useMemo(() => {
    if (roleFilter === 'ALL') return pendingInvites;
    return pendingInvites.filter((inv) => normalizeUserRole(inv.role) === roleFilter);
  }, [pendingInvites, roleFilter]);

  return (
    <div className="space-y-8" data-testid="admin-role-management">
      {/* Role Summary & Capabilities Matrix */}
      <section aria-label="Role definitions and permissions" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Field &amp; Admin Role Structure
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Hierarchy flows ZSM → ASM → MR. Every user can view reports and schedule visits for themselves and all reporting subordinates.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAddUser}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add User</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y border-slate-200 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          {CANONICAL_ROLES.map((roleKey) => {
            const meta = ROLE_META[roleKey];
            const active = roleFilter === roleKey;
            return (
              <button
                key={roleKey}
                type="button"
                onClick={() => setRoleFilter(active ? 'ALL' : roleKey)}
                className={`text-left p-4 transition-colors ${
                  active ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`font-mono text-xs ${ROLE_TONE[roleKey]}`}>
                    {meta.shortLabel}
                  </span>
                  <span className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
                    {roleCounts[roleKey]}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-slate-900">
                  {meta.title}
                </p>
                <dl className="mt-2.5 space-y-1 text-[11px] text-slate-500">
                  <div className="flex items-center justify-between gap-2">
                    <dt>Reports</dt>
                    <dd className="text-slate-700 font-medium text-right">
                      {meta.reportsScope}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Schedule Visits</dt>
                    <dd className="text-slate-700 font-medium text-right">
                      {meta.visitSchedulingScope}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt>Admin Console</dt>
                    <dd className="text-slate-700 font-medium text-right">
                      {meta.adminAccess}
                    </dd>
                  </div>
                </dl>
              </button>
            );
          })}
        </div>
      </section>

      {/* View Mode & Role Filter Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div
          role="tablist"
          aria-label="Role management view"
          className="inline-flex border border-slate-200 rounded-lg overflow-hidden bg-white"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'assignments'}
            onClick={() => setViewMode('assignments')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'assignments'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Role &amp; Manager Assignments</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'tree'}
            onClick={() => setViewMode('tree')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border-l border-slate-200 transition-colors whitespace-nowrap ${
              viewMode === 'tree'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reporting Hierarchy Tree</span>
          </button>
        </div>

        {viewMode === 'assignments' && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Filter role:</span>
            <select
              aria-label="Filter users by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as CanonicalRole | 'ALL')}
              className="px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
            >
              <option value="ALL">All Roles ({users.length})</option>
              {CANONICAL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r} — {ROLE_META[r].title} ({roleCounts[r]})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Mode 1: Role & Reporting Manager Assignment Table */}
      {viewMode === 'assignments' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse" data-testid="role-assignments-table">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 pr-4 font-medium">Team Member</th>
                <th className="py-3 px-3 font-medium">Role</th>
                <th className="py-3 px-3 font-medium">Reports To (Manager)</th>
                <th className="py-3 px-3 font-medium">Report &amp; Visit Scope</th>
                <th className="py-3 pl-3 font-medium text-right whitespace-nowrap">
                  Subordinates
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredUsers.map((user) => {
                const canonical = normalizeUserRole(user.role);
                const isPrimaryOwner = Boolean(
                  primaryAdminUid && user.uid === primaryAdminUid
                );
                const isSelf = user.uid === currentUserId;
                const isExistingAdmin = canonical === 'ADMIN';
                const lockRole = isPrimaryOwner || isSelf || isExistingAdmin;
                const roleOptions = isExistingAdmin
                  ? (['ADMIN'] as const)
                  : ASSIGNABLE_FIELD_ROLES;
                const eligibleManagers = getEligibleManagers(users, canonical, user.uid);
                const directSubs = getDirectSubordinates(user.uid, users);
                const allSubIds = getSubordinateIds(user.uid, users);

                return (
                  <tr key={user.uid} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 pr-4 align-middle">
                      <p className="font-medium text-slate-900">
                        {user.displayName}
                        {isSelf && (
                          <span className="ml-1.5 text-xs font-normal text-slate-400">
                            · You
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatUserIdentifier(user)}
                        {user.hqName ? ` · ${user.hqName}` : ''}
                      </p>
                    </td>

                    <td className="py-3.5 px-3 align-middle">
                      <select
                        aria-label={`Assign role for ${user.displayName}`}
                        value={canonical}
                        disabled={lockRole}
                        onChange={(e) =>
                          void onUpdateUserRole(user, e.target.value as CanonicalRole)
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
                          className="max-w-[220px] px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                        >
                          <option value="">
                            {eligibleManagers.length === 0
                              ? 'No higher manager yet'
                              : 'Unassigned (Top-level)'}
                          </option>
                          {eligibleManagers.map((mgr) => (
                            <option key={mgr.uid} value={mgr.uid}>
                              [{formatRoleBadge(mgr.role)}] {mgr.displayName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Top-level Administrator
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 align-middle text-xs text-slate-600">
                      {canonical === 'ADMIN'
                        ? 'All organization users'
                        : allSubIds.length > 0
                          ? `Self + ${allSubIds.length} subordinate${allSubIds.length === 1 ? '' : 's'}`
                          : 'Self only'}
                    </td>

                    <td className="py-3.5 pl-3 text-right align-middle font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {canonical === 'ADMIN'
                        ? `${Math.max(0, users.length - 1)} org`
                        : `${directSubs.length} direct / ${allSubIds.length} total`}
                    </td>
                  </tr>
                );
              })}

              {filteredInvites.map((invite) => {
                const canonical = normalizeUserRole(invite.role);
                const isExistingAdmin = canonical === 'ADMIN';
                const inviteRoleOptions = isExistingAdmin
                  ? (['ADMIN'] as const)
                  : ASSIGNABLE_FIELD_ROLES;
                const eligibleManagers = getEligibleManagers(users, canonical);
                return (
                  <tr
                    key={invite.id}
                    className="bg-slate-50/40 hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3.5 pr-4 align-middle">
                      <p className="font-medium text-slate-900">
                        {invite.displayName}{' '}
                        <span className="text-xs font-normal text-amber-700">
                          · Invited
                        </span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{invite.email}</p>
                    </td>

                    <td className="py-3.5 px-3 align-middle">
                      <select
                        aria-label={`Assign role for invited user ${invite.displayName}`}
                        value={canonical}
                        disabled={isExistingAdmin}
                        onChange={(e) =>
                          void onUpdateInviteRole(invite, e.target.value as CanonicalRole)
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
                          className="max-w-[220px] px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-md focus:border-slate-500 focus:outline-none"
                        >
                          <option value="">Unassigned</option>
                          {eligibleManagers.map((mgr) => (
                            <option key={mgr.uid} value={mgr.uid}>
                              [{formatRoleBadge(mgr.role)}] {mgr.displayName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Top-level Administrator
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 align-middle text-xs text-slate-500">
                      Applies automatically on first sign-in
                    </td>

                    <td className="py-3.5 pl-3 text-right align-middle font-mono text-xs text-slate-400">
                      —
                    </td>
                  </tr>
                );
              })}

              {filteredUsers.length === 0 && filteredInvites.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                    No users found for this role filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        /* Mode 2: Visual Reporting Hierarchy Tree */
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Users className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span>Organization Reporting Tree</span>
              </div>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {users.length} active user{users.length === 1 ? '' : 's'}
              </span>
            </div>

            {hierarchyTree.roots.length > 0 ? (
              <div className="space-y-1">
                {hierarchyTree.roots.map((rootNode) => (
                  <HierarchyNodeRow key={rootNode.user.uid} node={rootNode} depth={0} />
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-slate-500">
                No reporting hierarchy configured yet. Assign reporting managers in the table tab.
              </p>
            )}
          </div>

          {hierarchyTree.unassignedFieldUsers.length > 0 && (
            <div className="border border-amber-200 bg-amber-50/40 rounded-xl p-5 space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-amber-950">
                  Unassigned Field Members ({hierarchyTree.unassignedFieldUsers.length})
                </h3>
                <p className="mt-0.5 text-xs text-amber-800">
                  These MRs/ASMs do not currently report to a manager. Assign a manager so their ASM/ZSM can access their reports and schedule visits for them.
                </p>
              </div>
              <div className="divide-y divide-amber-200/70">
                {hierarchyTree.unassignedFieldUsers.map((user) => {
                  const canonical = normalizeUserRole(user.role);
                  const eligibleManagers = getEligibleManagers(users, canonical, user.uid);
                  return (
                    <div
                      key={user.uid}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900">
                          <span className="font-mono text-slate-500 mr-1.5">
                            {canonical}
                          </span>
                          {user.displayName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatUserIdentifier(user)}
                        </p>
                      </div>
                      <select
                        aria-label={`Quick assign manager for ${user.displayName}`}
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            void onUpdateUserManager(user, e.target.value);
                          }
                        }}
                        className="px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-amber-300 rounded-md focus:border-slate-500 focus:outline-none"
                      >
                        <option value="">Assign manager...</option>
                        {eligibleManagers.map((mgr) => (
                          <option key={mgr.uid} value={mgr.uid}>
                            [{formatRoleBadge(mgr.role)}] {mgr.displayName}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
