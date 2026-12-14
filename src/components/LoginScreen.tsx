import { FormEvent, useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { COMPANY_PROFILE } from '../data/companyProfile';
import {
  normalizeEmployeeId,
  validateEmployeeLoginInput,
} from '../utils/employeeAuth';
import { CompanyLogo } from './CompanyLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface LoginScreenProps {
  loading: boolean;
  error: string | null;
  onSignInWithEmployeeId: (employeeId: string, password: string) => Promise<void>;
  onOpenAdminLogin: () => void;
  onClearError?: () => void;
}

export function LoginScreen({
  loading,
  error,
  onSignInWithEmployeeId,
  onOpenAdminLogin,
  onClearError,
}: LoginScreenProps) {
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginErrors, setLoginErrors] = useState<Record<string, string>>({});

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    onClearError?.();
    const validation = validateEmployeeLoginInput({ employeeId, password });
    if (Object.keys(validation).length > 0) {
      setLoginErrors(validation);
      return;
    }
    setLoginErrors({});
    await onSignInWithEmployeeId(normalizeEmployeeId(employeeId), password);
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      <header className="h-16 border-b border-slate-200 px-4 sm:px-6 lg:px-12 flex items-center justify-between gap-3 sm:gap-8">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <CompanyLogo size="sm" />
          <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-900 truncate">
            {COMPANY_PROFILE.name}
          </span>
        </div>
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <button
            type="button"
            onClick={onOpenAdminLogin}
            data-testid="header-admin-login-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
            <span>Admin Login</span>
          </button>
          <PWAInstallButton variant="header" showGuideFallback />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-10 sm:py-16">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="flex items-center gap-4">
              <CompanyLogo size="lg" />
              <div className="min-w-0">
                <p className="font-display text-base font-semibold tracking-tight text-slate-900">
                  {COMPANY_PROFILE.name}
                </p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>{COMPANY_PROFILE.address}</span>
                </p>
              </div>
            </div>

            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 leading-tight text-balance">
              Authorized Employee Access for Field Routes &amp; Dealer Visits.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
              Sign in with the Employee ID and password issued by your Administrator.
              Personal email login is disabled so only authorized {COMPANY_PROFILE.shortName}{' '}
              staff can access routes, dealers, and order logs.
            </p>

            <dl className="grid grid-cols-3 gap-6 pt-6 border-t border-slate-200">
              <div>
                <dt className="text-xs text-slate-500">Access Control</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  Admin-issued IDs
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Role Hierarchy</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  MR, ASM &amp; ZSM
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Live Sync</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  Cloud visit &amp; order log
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-6">
            <div
              data-testid="employee-login-card"
              className="border border-slate-200 rounded-xl p-6 sm:p-8 bg-slate-50/40 space-y-5"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <UserCheck className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Employee Sign In
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                    Enter your Admin-generated Employee ID and password. Email login is not allowed.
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

              <form
                onSubmit={(e) => void handleLoginSubmit(e)}
                noValidate
                className="space-y-4"
              >
                <div>
                  <label
                    htmlFor="login-employee-id"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Employee ID
                  </label>
                  <input
                    id="login-employee-id"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="characters"
                    value={employeeId}
                    onChange={(e) => {
                      setEmployeeId(e.target.value);
                      if (loginErrors.employeeId) {
                        setLoginErrors((prev) => ({ ...prev, employeeId: '' }));
                      }
                      if (error) onClearError?.();
                    }}
                    placeholder="e.g., EMP001"
                    aria-invalid={Boolean(loginErrors.employeeId)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono uppercase text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-slate-600 focus:outline-none placeholder:normal-case placeholder:font-sans placeholder:text-slate-400"
                  />
                  {loginErrors.employeeId && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {loginErrors.employeeId}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (loginErrors.password) {
                          setLoginErrors((prev) => ({ ...prev, password: '' }));
                        }
                        if (error) onClearError?.();
                      }}
                      placeholder="Enter password provided by Admin"
                      aria-invalid={Boolean(loginErrors.password)}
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
                  {loginErrors.password && (
                    <p role="alert" className="mt-1 text-xs text-red-600">
                      {loginErrors.password}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                </button>
              </form>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs text-slate-500">
                <span className="whitespace-nowrap">Issued by Admin only</span>
                <button
                  type="button"
                  onClick={onOpenAdminLogin}
                  data-testid="open-admin-login-btn"
                  className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Admin Login</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-100 px-6 lg:px-12 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          {COMPANY_PROFILE.name} · {COMPANY_PROFILE.address}
        </span>
        <span>Fieldline Dealer Visit Workspace</span>
      </footer>
      <OfflineIndicator />
    </div>
  );
}
