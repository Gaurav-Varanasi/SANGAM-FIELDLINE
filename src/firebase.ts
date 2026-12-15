import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  UserCredential,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  employeeIdToAuthEmail,
  isEmployeeAuthEmail,
  normalizeEmployeeId,
} from './utils/employeeAuth';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const adminGoogleProvider = new GoogleAuthProvider();
adminGoogleProvider.setCustomParameters({ prompt: 'select_account' });

function getSecondaryApp(name: string): FirebaseApp {
  const existing = getApps().find((candidate) => candidate.name === name);
  return existing ?? initializeApp(firebaseConfig, name);
}

async function getIsolatedAuth(name: string): Promise<Auth> {
  const secondaryApp = getSecondaryApp(name);
  const secondaryAuth = getAuth(secondaryApp);
  await setPersistence(secondaryAuth, inMemoryPersistence);
  return secondaryAuth;
}

// In-memory only cache for Google Workspace OAuth access token (never persisted to storage)
let cachedWorkspaceAccessToken: string | null = null;

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

/**
 * Authenticates an authorized employee using their Admin-issued Employee ID and password.
 * Resolves the active Auth revision via /employeeLogins/{employeeId} (falling back to rev 0)
 * so password regeneration and re-activation work seamlessly.
 * Email-based login is strictly rejected before hitting Firebase Auth.
 */
export async function signInWithEmployeeId(
  employeeId: string,
  password: string
): Promise<UserCredential> {
  const normalizedId = normalizeEmployeeId(employeeId);
  const fallbackEmail = employeeIdToAuthEmail(normalizedId, 0);
  let resolvedAuthEmail = fallbackEmail;

  try {
    const dirSnap = await getDoc(doc(db, 'employeeLogins', normalizedId));
    if (dirSnap.exists()) {
      const candidate = dirSnap.data()?.authEmail;
      if (typeof candidate === 'string' && isEmployeeAuthEmail(candidate)) {
        resolvedAuthEmail = candidate.trim().toLowerCase();
      }
    }
  } catch {
    // Fall back to base revision 0 if the directory doc is unreachable or absent
  }

  return signInWithEmailAndPassword(auth, resolvedAuthEmail, password);
}

/**
 * Authenticates an Administrator via Google Sign-In on the dedicated Admin Login page.
 * Database verification (users/{uid} role == ADMIN and status != blocked) is enforced
 * immediately after sign-in and by Firestore security rules.
 */
export async function signInAdminWithGoogle(): Promise<UserCredential> {
  return signInWithPopup(auth, adminGoogleProvider);
}

export interface ProvisionedEmployeeAuth {
  uid: string;
  authEmail: string;
  revision: number;
}

/**
 * Provisions a new employee's Firebase Auth credentials via an isolated in-memory
 * secondary Firebase App instance so the signed-in Admin session is never interrupted.
 * Automatically steps to the next revision (.r1, .r2, ...) if an earlier Auth alias
 * is already registered (e.g. during legacy re-activation or password regeneration).
 * If an optional `onAuthCreated` callback throws (e.g. Firestore write failure), the
 * newly created Auth user is deleted automatically so the revision is never leaked.
 */
export async function provisionEmployeeAuthAccount(
  employeeId: string,
  password: string,
  onAuthCreated?: (provisioned: ProvisionedEmployeeAuth) => Promise<void>,
  options?: { minRevision?: number; maxAttempts?: number }
): Promise<ProvisionedEmployeeAuth> {
  const startRevision = Math.max(0, Math.floor(options?.minRevision ?? 0));
  const maxAttempts = Math.max(1, Math.min(50, Math.floor(options?.maxAttempts ?? 25)));
  const provisioningAuth = await getIsolatedAuth('admin-user-provisioning');

  try {
    let credential: UserCredential | null = null;
    let authEmail = '';
    let revision = startRevision;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      revision = startRevision + attempt;
      authEmail = employeeIdToAuthEmail(employeeId, revision);
      try {
        credential = await createUserWithEmailAndPassword(
          provisioningAuth,
          authEmail,
          password
        );
        break;
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'auth/email-already-in-use' && attempt < maxAttempts - 1) {
          continue;
        }
        throw err;
      }
    }

    if (!credential) {
      throw new Error('Could not allocate an available credential slot for this Employee ID.');
    }

    const result: ProvisionedEmployeeAuth = {
      uid: credential.user.uid,
      authEmail,
      revision,
    };

    if (onAuthCreated) {
      try {
        await onAuthCreated(result);
      } catch (callbackErr) {
        try {
          await deleteUser(credential.user);
        } catch {
          // Ignore rollback cleanup failure
        }
        throw callbackErr;
      }
    }
    return result;
  } finally {
    try {
      await signOut(provisioningAuth);
    } catch {
      // Ignore secondary auth sign-out errors
    }
  }
}

/**
 * Authorizes optional Google Sheets OAuth on an isolated secondary Firebase Auth instance
 * so the Admin's Employee ID session remains active and untouched.
 */
export async function signInWithGoogleWorkspace(): Promise<{
  accessToken: string | null;
}> {
  const sheetsAuth = await getIsolatedAuth('google-workspace-sheets');
  try {
    const credential = await signInWithPopup(sheetsAuth, googleProvider);
    const oauthCred = GoogleAuthProvider.credentialFromResult(credential);
    cachedWorkspaceAccessToken = oauthCred?.accessToken ?? null;
    return { accessToken: cachedWorkspaceAccessToken };
  } finally {
    try {
      await signOut(sheetsAuth);
    } catch {
      // Ignore secondary auth sign-out errors
    }
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
  diagnostics?: Record<string, unknown>;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  diagnostics?: Record<string, unknown>
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
    ...(diagnostics ? { diagnostics } : {}),
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isFirestoreUnavailableError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const msg =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('[code=unavailable]')
  );
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof navigator === 'undefined' || navigator.onLine !== false) {
  void testConnection();
} else if (typeof window !== 'undefined') {
  window.addEventListener(
    'online',
    () => {
      void testConnection();
    },
    { once: true }
  );
}
