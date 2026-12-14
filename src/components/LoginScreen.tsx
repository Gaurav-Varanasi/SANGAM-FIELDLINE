import { MapPin } from 'lucide-react';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { CompanyLogo } from './CompanyLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface LoginScreenProps {
  loading: boolean;
  error: string | null;
  onSignInWithGoogle: () => void;
}

export function LoginScreen({
  loading,
  error,
  onSignInWithGoogle,
}: LoginScreenProps) {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      <header className="h-16 border-b border-slate-200 px-4 sm:px-6 lg:px-12 flex items-center justify-between gap-3 sm:gap-8">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <CompanyLogo size="sm" />
          <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-900 truncate">
            {COMPANY_PROFILE.name}
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap shrink-0">
            Dealer Visit Management
          </span>
          <PWAInstallButton variant="header" showGuideFallback />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          <div className="lg:col-span-7 space-y-6">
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
              Field routes, HQ assignments, and dealer visits in one calm log.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
              Sign in with your Google account. Salespeople load their assigned HQ,
              field routes, and dealers; Admin accounts automatically unlock the Admin
              Console to manage users, route ownership, and organization data.
            </p>

            <dl className="grid grid-cols-3 gap-6 pt-6 border-t border-slate-200">
              <div>
                <dt className="text-xs text-slate-500">HQ &amp; Route Map</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  User-linked beats
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Role Access</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  MR, ASM, ZSM &amp; Admin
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

          <div className="lg:col-span-5">
            <div className="border border-slate-200 rounded-xl p-8 bg-slate-50/40 space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Sign in to Fieldline
                </h2>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                  Use your Google account to access the {COMPANY_PROFILE.shortName}{' '}
                  field workspace. Your Firestore profile sets your role automatically.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg"
                >
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={onSignInWithGoogle}
                disabled={loading}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 disabled:opacity-60 transition-colors whitespace-nowrap shadow-2xs"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{loading ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>

              <p className="text-xs text-slate-400 leading-relaxed">
                Admin accounts unlock team user roles, HQ &amp; Route reassignment,
                and full data explorer controls automatically upon login.
              </p>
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
