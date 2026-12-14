import { LogOut, ShieldOff } from 'lucide-react';
import { COMPANY_PROFILE } from '../data/companyProfile';
import { CompanyLogo } from './CompanyLogo';

interface BlockedAccountScreenProps {
  displayName: string;
  identifier: string;
  onSignOut: () => void;
}

export function BlockedAccountScreen({
  displayName,
  identifier,
  onSignOut,
}: BlockedAccountScreenProps) {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      <header className="h-16 border-b border-slate-200 px-6 lg:px-12 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <CompanyLogo size="sm" />
          <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-slate-900 truncate">
            {COMPANY_PROFILE.name}
          </span>
        </div>
        <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
          Dealer Visit Management
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md border border-slate-200 rounded-2xl p-8 bg-white space-y-6">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl border border-red-200 bg-red-50 flex items-center justify-center shrink-0">
              <ShieldOff className="w-5 h-5 text-red-600" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-lg font-semibold text-slate-900">
                Account access blocked
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {COMPANY_PROFILE.name} · {COMPANY_PROFILE.address}
              </p>
            </div>
          </div>

          <div className="space-y-2 text-sm text-slate-600 leading-relaxed">
            <p>
              Hi {displayName || 'there'}, your access to this field workspace has been
              suspended by an administrator.
            </p>
            {identifier && (
              <p className="font-mono text-xs text-slate-500 pt-1">
                Employee ID: {identifier}
              </p>
            )}
            <p className="text-xs text-slate-500 pt-1">
              Contact your administrator if you need your account reactivated.
            </p>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:border-slate-400 transition-colors"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </main>

      <footer className="border-t border-slate-100 px-6 lg:px-12 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          {COMPANY_PROFILE.name} · {COMPANY_PROFILE.address}
        </span>
        <span>Fieldline Dealer Visit Workspace</span>
      </footer>
    </div>
  );
}
