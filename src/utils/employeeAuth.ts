import { COMPANY_PROFILE } from '../data/companyProfile';
import {
  CreatedUserCredentials,
  UserCreateFormInput,
  UserProfile,
  UserRole,
} from '../types';
import { buildWhatsAppHref, normalizePhoneForDialing } from './contactLinks';
import { formatRoleBadge, isFieldRole, isValidUserRole } from './roleHierarchy';

export const EMPLOYEE_AUTH_DOMAIN = 'emp.sangamfieldline.app';
export const DEFAULT_ACTIVATION_PASSWORD = 'Sangam@123';
export const WORKSPACE_OWNER_ADMIN_EMAIL = 'gaurav.vns90@gmail.com';

export function isWorkspaceOwnerAdminEmail(email?: string | null): boolean {
  return (email ?? '').trim().toLowerCase() === WORKSPACE_OWNER_ADMIN_EMAIL;
}

export function detectAdminPortalFromLocation(loc?: {
  hash?: string;
  pathname?: string;
  search?: string;
}): boolean {
  if (!loc) return false;
  const hash = (loc.hash ?? '').trim().toLowerCase().replace(/\/+$/, '');
  if (hash === '#/admin-login' || hash === '#admin-login' || hash === '#/admin') {
    return true;
  }
  const pathname = (loc.pathname ?? '').trim().toLowerCase().replace(/\/+$/, '');
  if (pathname.endsWith('/admin-login')) {
    return true;
  }
  const search = (loc.search ?? '').trim();
  if (search) {
    try {
      const params = new URLSearchParams(search);
      if ((params.get('portal') ?? '').trim().toLowerCase() === 'admin') {
        return true;
      }
    } catch {
      // Ignore malformed query strings
    }
  }
  return false;
}

export const EMPLOYEE_ID_REGEX = /^[A-Z0-9][A-Z0-9_-]{2,23}$/;
export const EMPLOYEE_AUTH_EMAIL_REGEX =
  /^[a-z0-9][a-z0-9_-]{2,23}(\.r[0-9]{1,4})?@emp\.sangamfieldline\.app$/;
export const CONTACT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AUTH_FIELD_LIMITS = {
  employeeIdMin: 3,
  employeeIdMax: 24,
  passwordMin: 6,
  passwordMax: 72,
  mobileMax: 20,
  contactEmailMax: 160,
  displayNameMax: 100,
} as const;

export function normalizeEmployeeId(raw: string): string {
  return (raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function isEmailLikeInput(raw: string): boolean {
  const trimmed = (raw ?? '').trim();
  return trimmed.includes('@') || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function isValidEmployeeId(raw: string): boolean {
  if (isEmailLikeInput(raw)) return false;
  const normalized = normalizeEmployeeId(raw);
  return EMPLOYEE_ID_REGEX.test(normalized);
}

export function employeeIdToAuthEmail(
  employeeId: string,
  revision = 0
): string {
  const normalized = normalizeEmployeeId(employeeId);
  if (!EMPLOYEE_ID_REGEX.test(normalized)) {
    throw new Error('Invalid Employee ID format.');
  }
  const safeRevision =
    Number.isInteger(revision) && revision > 0 && revision <= 9999 ? revision : 0;
  const revSuffix = safeRevision > 0 ? `.r${safeRevision}` : '';
  return `${normalized.toLowerCase()}${revSuffix}@${EMPLOYEE_AUTH_DOMAIN}`;
}

export function parseAuthEmailRevision(email: string | null | undefined): number {
  const trimmed = (email ?? '').trim().toLowerCase();
  const suffix = `@${EMPLOYEE_AUTH_DOMAIN}`;
  if (!trimmed.endsWith(suffix)) return 0;
  const local = trimmed.slice(0, -suffix.length);
  const match = /\.r([0-9]{1,4})$/.exec(local);
  if (!match) return 0;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function isEmployeeAuthEmail(email: string | null | undefined): boolean {
  const trimmed = (email ?? '').trim().toLowerCase();
  return EMPLOYEE_AUTH_EMAIL_REGEX.test(trimmed);
}

export function authEmailToEmployeeId(email: string | null | undefined): string {
  const trimmed = (email ?? '').trim().toLowerCase();
  const suffix = `@${EMPLOYEE_AUTH_DOMAIN}`;
  if (!trimmed.endsWith(suffix)) return '';
  const local = trimmed.slice(0, -suffix.length).replace(/\.r[0-9]{1,4}$/, '');
  const candidate = local.toUpperCase();
  return EMPLOYEE_ID_REGEX.test(candidate) ? candidate : '';
}

export function resolveRemappedUid(
  uid: string,
  remap: Map<string, string>
): string {
  let current = uid;
  const seen = new Set<string>();
  while (current && remap.has(current) && !seen.has(current)) {
    seen.add(current);
    current = remap.get(current)!;
  }
  return current;
}

export function buildBulkCredentialsSummaryText(
  items: CreatedUserCredentials[],
  appUrl?: string
): string {
  const header = `${COMPANY_PROFILE.name} — Employee Login Credentials`;
  const lines = [header, ''];
  for (const item of items) {
    lines.push(
      `${item.displayName} (${formatRoleBadge(item.role)}) | ID: ${item.employeeId} | Password: ${item.password}${item.mobile ? ` | Mobile: ${item.mobile}` : ''}`
    );
  }
  if (appUrl && appUrl.trim()) {
    lines.push('', `Login URL: ${appUrl.trim()}`);
  }
  return lines.join('\n');
}

export function getDisplayEmployeeId(
  user?: Pick<UserProfile, 'employeeId' | 'email' | 'uid'> | null
): string {
  if (!user) return '';
  const explicit = normalizeEmployeeId(user.employeeId ?? '');
  if (explicit && EMPLOYEE_ID_REGEX.test(explicit)) return explicit;
  const derived = authEmailToEmployeeId(user.email);
  if (derived) return derived;
  return '';
}

export function normalizeContactEmail(raw?: string | null): string {
  const trimmed = (raw ?? '').trim().toLowerCase().slice(0, AUTH_FIELD_LIMITS.contactEmailMax);
  if (!trimmed || isEmployeeAuthEmail(trimmed)) return '';
  return trimmed;
}

export function validateContactEmail(
  raw?: string | null,
  required = false
): string | null {
  const trimmed = (raw ?? '').trim().toLowerCase();
  if (!trimmed) {
    return required ? 'Email address is required.' : null;
  }
  if (isEmployeeAuthEmail(trimmed)) {
    return 'Enter a personal or work email address, not an internal employee ID email.';
  }
  if (trimmed.length > AUTH_FIELD_LIMITS.contactEmailMax) {
    return `Email must be ${AUTH_FIELD_LIMITS.contactEmailMax} characters or fewer.`;
  }
  if (!CONTACT_EMAIL_REGEX.test(trimmed)) {
    return 'Enter a valid email address (e.g., name@example.com).';
  }
  return null;
}

export function getDisplayContactEmail(
  user?: Pick<UserProfile, 'contactEmail' | 'email'> | null
): string {
  if (!user) return '';
  const explicit = normalizeContactEmail(user.contactEmail);
  if (explicit) return explicit;
  const legacy = normalizeContactEmail(user.email);
  return legacy && CONTACT_EMAIL_REGEX.test(legacy) ? legacy : '';
}

export function isLegacyGoogleUser(
  user?: Pick<UserProfile, 'email'> | null
): boolean {
  if (!user) return false;
  return !isEmployeeAuthEmail(user.email);
}

export function formatUserIdentifier(
  user?: Pick<UserProfile, 'employeeId' | 'mobile' | 'email' | 'uid'> | null
): string {
  if (!user) return '';
  const empId = getDisplayEmployeeId(user);
  const mobile = (user.mobile ?? '').trim();
  if (empId && mobile) return `${empId} · ${mobile}`;
  if (empId) return empId;
  if (mobile) return mobile;
  return 'ID pending';
}

export interface EmployeeIdBackfillItem {
  uid: string;
  employeeId: string;
  contactEmail: string;
  needsEmployeeId: boolean;
  needsContactEmail: boolean;
}

/**
 * Deterministically plans automatic Employee ID assignment and legacy email preservation
 * for all existing users who do not yet have an Employee ID or contactEmail field saved.
 */
export function planMissingEmployeeIdBackfill(
  users: Array<
    Pick<
      UserProfile,
      'uid' | 'employeeId' | 'email' | 'contactEmail' | 'displayName' | 'role'
    >
  >,
  prefix = 'EMP'
): EmployeeIdBackfillItem[] {
  const safePrefix = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'EMP';
  const usedIds = new Set<string>();
  let maxNum = 0;
  const pattern = new RegExp(`^${safePrefix}[-_]?(\\d+)$`);

  for (const u of users) {
    const existingId = getDisplayEmployeeId({
      employeeId: u.employeeId,
      email: u.email,
      uid: u.uid,
    });
    if (!existingId) continue;
    usedIds.add(existingId);
    const match = pattern.exec(existingId);
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (Number.isFinite(num) && num > maxNum) {
        maxNum = num;
      }
    }
  }

  const nextSequentialId = (): string => {
    let next = maxNum + 1;
    while (next < 99999) {
      const candidate = `${safePrefix}${String(next).padStart(3, '0')}`;
      if (!usedIds.has(candidate)) {
        usedIds.add(candidate);
        maxNum = next;
        return candidate;
      }
      next += 1;
    }
    const fallback = `${safePrefix}${Date.now().toString().slice(-4)}`;
    usedIds.add(fallback);
    return fallback;
  };

  // Stable deterministic ordering: Admins first, then displayName, then uid
  const sorted = [...users].sort((a, b) => {
    const aAdmin = a.role === 'ADMIN' || a.role === 'manager' ? 0 : 1;
    const bAdmin = b.role === 'ADMIN' || b.role === 'manager' ? 0 : 1;
    if (aAdmin !== bAdmin) return aAdmin - bAdmin;
    const nameDiff = (a.displayName || '').localeCompare(b.displayName || '');
    if (nameDiff !== 0) return nameDiff;
    return a.uid.localeCompare(b.uid);
  });

  const plan: EmployeeIdBackfillItem[] = [];
  for (const user of sorted) {
    const storedEmpId = normalizeEmployeeId(user.employeeId ?? '');
    const derivedEmpId = getDisplayEmployeeId({
      employeeId: user.employeeId,
      email: user.email,
      uid: user.uid,
    });
    const needsEmployeeId = !storedEmpId || !EMPLOYEE_ID_REGEX.test(storedEmpId);
    const assignedEmployeeId = needsEmployeeId
      ? derivedEmpId || nextSequentialId()
      : storedEmpId;

    const storedContactEmail = normalizeContactEmail(user.contactEmail);
    const derivedContactEmail = getDisplayContactEmail(user);
    const needsContactEmail = !storedContactEmail && Boolean(derivedContactEmail);

    if (needsEmployeeId || needsContactEmail) {
      plan.push({
        uid: user.uid,
        employeeId: assignedEmployeeId,
        contactEmail: storedContactEmail || derivedContactEmail,
        needsEmployeeId,
        needsContactEmail,
      });
    }
  }

  return plan;
}

export function generateNextEmployeeId(
  existingUsers: Array<Pick<UserProfile, 'employeeId' | 'email'>>,
  prefix = 'EMP'
): string {
  const safePrefix = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'EMP';
  const used = new Set<string>();
  let maxNum = 0;
  const pattern = new RegExp(`^${safePrefix}[-_]?(\\d+)$`);

  for (const user of existingUsers) {
    const id = getDisplayEmployeeId({
      employeeId: user.employeeId,
      email: user.email,
      uid: '',
    });
    if (!id) continue;
    used.add(id);
    const match = pattern.exec(id);
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (Number.isFinite(num) && num > maxNum) {
        maxNum = num;
      }
    }
  }

  let next = maxNum + 1;
  while (next < 99999) {
    const candidate = `${safePrefix}${String(next).padStart(3, '0')}`;
    if (!used.has(candidate)) return candidate;
    next += 1;
  }
  return `${safePrefix}${Date.now().toString().slice(-4)}`;
}

const PASSWORD_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PASSWORD_LOWER = 'abcdefghjkmnpqrstuvwxyz';
const PASSWORD_DIGITS = '23456789';
const PASSWORD_SYMBOLS = '@#$%&*!';
const PASSWORD_ALL =
  PASSWORD_UPPER + PASSWORD_LOWER + PASSWORD_DIGITS + PASSWORD_SYMBOLS;

function randomIndex(max: number): number {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return arr[0] % max;
  }
  return Math.floor(Math.random() * max);
}

export function generateTemporaryPassword(length = 10): string {
  const targetLen = Math.max(AUTH_FIELD_LIMITS.passwordMin, Math.min(length, 24));
  const chars: string[] = [
    PASSWORD_UPPER[randomIndex(PASSWORD_UPPER.length)],
    PASSWORD_LOWER[randomIndex(PASSWORD_LOWER.length)],
    PASSWORD_DIGITS[randomIndex(PASSWORD_DIGITS.length)],
    PASSWORD_SYMBOLS[randomIndex(PASSWORD_SYMBOLS.length)],
  ];
  while (chars.length < targetLen) {
    chars.push(PASSWORD_ALL[randomIndex(PASSWORD_ALL.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function normalizeMobileInput(raw: string): string {
  return (raw ?? '').trim().replace(/\s+/g, ' ').slice(0, AUTH_FIELD_LIMITS.mobileMax);
}

export function validateMobileNumber(
  raw: string,
  required = true
): string | null {
  const trimmed = normalizeMobileInput(raw);
  if (!trimmed) {
    return required ? 'Mobile number is required.' : null;
  }
  if (trimmed.length > AUTH_FIELD_LIMITS.mobileMax) {
    return `Mobile number must be ${AUTH_FIELD_LIMITS.mobileMax} characters or fewer.`;
  }
  const { whatsAppDigits } = normalizePhoneForDialing(trimmed);
  if (!whatsAppDigits) {
    return 'Enter a valid 10-digit mobile number (or include country code like +91).';
  }
  return null;
}

export function validateEmployeeLoginInput(input: {
  employeeId: string;
  password: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const rawId = (input.employeeId ?? '').trim();

  if (!rawId) {
    errors.employeeId = 'Employee ID is required.';
  } else if (isEmailLikeInput(rawId)) {
    errors.employeeId =
      'Email login is not allowed. Enter your Admin-issued Employee ID.';
  } else if (!isValidEmployeeId(rawId)) {
    errors.employeeId =
      'Employee ID must be 3–24 letters, numbers, hyphens, or underscores (e.g., EMP001).';
  }

  if (!input.password) {
    errors.password = 'Password is required.';
  } else if (input.password.length < AUTH_FIELD_LIMITS.passwordMin) {
    errors.password = `Password must be at least ${AUTH_FIELD_LIMITS.passwordMin} characters.`;
  }

  return errors;
}

export function validateCreateUserInput(
  input: UserCreateFormInput,
  existingUsers: Array<Pick<UserProfile, 'employeeId' | 'email'>>
): Record<string, string> {
  const errors: Record<string, string> = {};
  const trimmedName = (input.displayName ?? '').trim();
  const rawEmpId = (input.employeeId ?? '').trim();
  const normalizedEmpId = normalizeEmployeeId(rawEmpId);

  if (!trimmedName) {
    errors.displayName = 'Full name is required.';
  } else if (trimmedName.length > AUTH_FIELD_LIMITS.displayNameMax) {
    errors.displayName = `Name must be ${AUTH_FIELD_LIMITS.displayNameMax} characters or fewer.`;
  }

  if (!rawEmpId) {
    errors.employeeId = 'Employee ID is required.';
  } else if (isEmailLikeInput(rawEmpId)) {
    errors.employeeId = 'Use an Employee ID (e.g., EMP001), not an email address.';
  } else if (!isValidEmployeeId(rawEmpId)) {
    errors.employeeId =
      'Employee ID must be 3–24 characters using letters, numbers, hyphens, or underscores.';
  } else {
    const duplicate = existingUsers.some(
      (u) =>
        getDisplayEmployeeId({
          employeeId: u.employeeId,
          email: u.email,
          uid: '',
        }) === normalizedEmpId
    );
    if (duplicate) {
      errors.employeeId = `Employee ID ${normalizedEmpId} is already assigned to another user.`;
    }
  }

  const mobileError = validateMobileNumber(input.mobile, true);
  if (mobileError) {
    errors.mobile = mobileError;
  }

  const contactEmailError = validateContactEmail(input.contactEmail, false);
  if (contactEmailError) {
    errors.contactEmail = contactEmailError;
  }

  if (!input.password) {
    errors.password = 'Initial password is required.';
  } else if (input.password.length < AUTH_FIELD_LIMITS.passwordMin) {
    errors.password = `Password must be at least ${AUTH_FIELD_LIMITS.passwordMin} characters.`;
  } else if (input.password.length > AUTH_FIELD_LIMITS.passwordMax) {
    errors.password = `Password must be ${AUTH_FIELD_LIMITS.passwordMax} characters or fewer.`;
  }

  if (!isValidUserRole(input.role) || !isFieldRole({ role: input.role })) {
    errors.role = 'Choose a valid field role (MR, ASM, or ZSM). New Admins cannot be added.';
  }

  return errors;
}

export function buildCredentialsWhatsAppMessage(params: {
  displayName: string;
  employeeId: string;
  password?: string;
  role: UserRole;
  appUrl?: string;
}): string {
  const empId = normalizeEmployeeId(params.employeeId);
  const roleBadge = formatRoleBadge(params.role);
  const loginUrl = (params.appUrl ?? '').trim();
  const lines = [
    `Hello ${params.displayName.trim()},`,
    '',
    `Your ${COMPANY_PROFILE.name} Fieldline login account is ready.`,
    `Role: ${roleBadge}`,
    `Employee ID: ${empId}`,
  ];
  if (params.password) {
    lines.push(`Password: ${params.password}`);
  }
  if (loginUrl) {
    lines.push(`Login URL: ${loginUrl}`);
  }
  lines.push(
    '',
    'Sign in using your Employee ID and Password (email login is disabled). Keep these credentials confidential.'
  );
  return lines.join('\n');
}

export function buildCredentialsWhatsAppHref(params: {
  mobile: string;
  displayName: string;
  employeeId: string;
  password?: string;
  role: UserRole;
  appUrl?: string;
}): string | null {
  const message = buildCredentialsWhatsAppMessage({
    displayName: params.displayName,
    employeeId: params.employeeId,
    password: params.password,
    role: params.role,
    appUrl: params.appUrl,
  });
  return buildWhatsAppHref(params.mobile, message);
}

export function mapEmployeeAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-login-credentials'
  ) {
    return 'Invalid Employee ID or password. Only Admin-authorized employees can sign in.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This Employee ID already exists. Please choose a different Employee ID.';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak. Use at least 6 characters.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many failed login attempts. Please wait a few minutes and try again.';
  }
  if (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/configuration-not-found'
  ) {
    return 'Email/Password sign-in provider is not enabled yet in Firebase Console. Enable Email/Password under Authentication → Sign-in method.';
  }
  if (code === 'auth/user-disabled') {
    return 'This employee account has been disabled by the administrator.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing authentication.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized for Google Sign-In in Firebase Authentication settings.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to authentication service. Check your internet connection.';
  }
  return msg || 'Authentication failed. Please try again.';
}
