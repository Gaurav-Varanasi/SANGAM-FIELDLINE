import { FormEvent, useState } from 'react';
import {
  ArrowLeft,
  Database,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { COMPANY_PROFILE } from '../data/companyProfile';
import {
  normalizeEmployeeId,
  validateEmployeeLoginInput,
} from '../utils/employeeAuth';
import { CompanyLogo } from './CompanyLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface AdminLoginPageProps {
  loading: boolean;
  googleLoading: boolean;
  error: string | null;
  onSignInWithGoogle: () => Promise<void>;
  onSignInWithAdminId: (employeeId: string, password: string) => Promise<void>;
  onBackToEmployeeLogin: () => void;
  onClearError?: () => void;
}

function GoogleMark() {
  return (
    <svg
      className="w-4 h-4 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.86c2.26-2.08 3.58-5.15 3.58-8.86Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.86-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.18 7.18 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l3.99-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l3.99 3.1c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

export function AdminLoginPage({
  loading,
  googleLoading,
  error,
  onSignInWithGoogle,
  onSignInWithAdminId,
  onBackToEmployeeLogin,
  onClearError,
}: AdminLoginPageProps) {
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const busy = loading || googleLoading;

  const handleAdminIdSubmit = async (e: FormEvent) => {
    e.preventDefault();
    onClearError?.();
    const validation = validateEmployeeLoginInput({ employeeId, password });
    if (Object.keys(validation).length > 0) {
      setFieldErrors(validation);
      return;
    }
    setFieldErrors({});
    await onSignInWithAdminId(normalizeEmployeeId(employeeId), password);
  };

  return (
    <div
      data-testid="admin-login-page"
      className="min-h-screen bg-slate-50/40 text-slate-900 flex flex-col"
    >
      <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-12 flex items-center justify-between gap-3 sm:gap-8">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <CompanyLogo size="sm" />
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-900 truncate">
              {COMPANY_PROFILE.name}
            </span>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">
              /
            </span>
            <span className="hidden sm:inline text-xs font-medium text-slate-500 whitespace-nowrap">
              Admin Portal
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onBackToEmployeeLogin}
            data-testid="back-to-employee-login-header-btn"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Employee Sign In</span>
            <span className="sm:hidden">Employees</span>
          </button>
          <PWAInstallButton variant="header" showGuideFallback />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-10 sm:py-16">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="flex items-center gap-4">
              <CompanyLogo size="lg" />
              <div className="min-w-0 space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-slate-700">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-900 shrink-0" aria-hidden="true" />
                  <span>Administrator Portal</span>
                </p>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>{COMPANY_PROFILE.address}</span>
                </p>
              </div>
            </div>

            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 leading-tight text-balance">
              Database-Verified Administrator Sign In.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
              Restricted to existing {COMPANY_PROFILE.shortName} Administrators registered
              in the workspace database. Authenticate with your verified Google account or
              Admin Employee ID.
            </p>

            <dl className="grid grid-cols-3 gap-6 pt-6 border-t border-slate-200">
              <div>
                <dt className="text-xs text-slate-500">Verification</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  Database role check
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Auth Methods</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  Google &amp; Admin ID
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Admin Policy</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  No new Admin signup
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-6">
            <div className="border border-slate-200 rounded-xl p-6 sm:p-8 bg-white shadow-sm space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Administrator Sign In
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                    Verified directly against the active Administrator directory in Firestore.
                  </p>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg leading-relaxed"
                >
                  {error}
                </div>
              )}

              {/* Google Authentication (Database-Verified Admin) */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void onSignInWithGoogle()}
                  disabled={busy}
                  data-testid="admin-google-signin-btn"
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:border-slate-500 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <GoogleMark />
                  <span>
                    {googleLoading
                      ? 'Authenticating with Google...'
                      : 'Sign in with Google'}
                  </span>
                </button>
                <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Database className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>
                    Google account must be registered as an active Admin in the database.
                  </span>
                </p>
              </div>

              <div className="relative flex items-center py-1" aria-hidden="true">
                <div className="flex-1 border-t border-slate-200" />
                <span className="px-3 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                  or Admin Employee ID
                </span>
                <div className="flex-1 border-t border-slate-200" />
              </div>

              <form
                onSubmit={(e) => void handleAdminIdSubmit(e)}
                noValidate
                className="space-y-4"
              >
                <div>
                  <label
                    htmlFor="admin-login-employee-id"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Admin Employee ID
                  </label>
                  <input
                    id="admin-login-employee-id"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="characters"
                    value={employeeId}
                    onChange={(e) => {
                      setEmployeeId(e.target.value);
                      if (fieldErrors.employeeId) {
                        setFieldErrors((prev) => ({ ...prev, employeeId: '' }));
                      }
                      if (error) onClearError?.();
                    }}
                    placeholder="e.g., ADMIN01 or EMP001"
                    aria-invalid={Boolean(fieldErrors.employeeId)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono uppercase text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-slate-600 focus:outline-none placeholder:normal-case placeholder:font-sans placeholder:text-slate-400"
                  />
                  {fieldErrors.employeeId && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {fieldErrors.employeeId}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="admin-login-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="admin-login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((prev) => ({ ...prev, password: '' }));
                        }
                        if (error) onClearError?.();
                      }}
                      placeholder="Enter Administrator password"
                      aria-invalid={Boolean(fieldErrors.password)}
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-slate-600 focus:outline-none placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  data-testid="admin-id-signin-btn"
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{loading ? 'Verifying Admin...' : 'Sign In as Admin'}</span>
                </button>
              </form>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs text-slate-500">
                <button
                  type="button"
                  onClick={onBackToEmployeeLogin}
                  data-testid="back-to-employee-login-btn"
                  className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Back to Employee Sign In</span>
                </button>
                <span className="whitespace-nowrap">Authorized Admins only</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="bg-white border-t border-slate-100 px-6 lg:px-12 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          {COMPANY_PROFILE.name} · {COMPANY_PROFILE.address}
        </span>
        <span>Protected Administrator Access</span>
      </footer>
      <OfflineIndicator />
    </div>
  );
}
