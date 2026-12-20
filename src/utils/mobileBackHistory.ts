import { NavSection } from '../types';
import { ReportTabType } from './reportsEngine';

export interface AppHistoryEntry {
  section: NavSection;
  reportTab: ReportTabType;
  adminTab?: string;
}

export interface SangamHistoryState {
  __sangamNav: true;
  kind: 'root-guard' | 'page';
  section: NavSection;
  reportTab: ReportTabType;
  adminTab: string;
  seq: number;
}

export const ROOT_BACK_EXIT_WINDOW_MS = 2500;

const VALID_NAV_SECTIONS: ReadonlySet<string> = new Set<NavSection>([
  'overview',
  'create-visit-log',
  'orders',
  'visits',
  'dealers',
  'map',
  'followups',
  'pricelist',
  'reports',
  'admin',
]);

const VALID_REPORT_TABS: ReadonlySet<string> = new Set<ReportTabType>([
  'daily',
  'monthly',
  'party',
  'route',
  'product',
]);

export function isValidNavSection(value: unknown): value is NavSection {
  return typeof value === 'string' && VALID_NAV_SECTIONS.has(value);
}

export function isValidReportTab(value: unknown): value is ReportTabType {
  return typeof value === 'string' && VALID_REPORT_TABS.has(value);
}

export function isSameHistoryEntry(
  a: AppHistoryEntry,
  b: AppHistoryEntry
): boolean {
  if (a.section !== b.section) return false;
  if (a.section === 'reports') {
    return a.reportTab === b.reportTab;
  }
  if (a.section === 'admin') {
    return (a.adminTab ?? 'home') === (b.adminTab ?? 'home');
  }
  return true;
}

export function createRootGuardState(
  reportTab: ReportTabType = 'daily'
): SangamHistoryState {
  return {
    __sangamNav: true,
    kind: 'root-guard',
    section: 'overview',
    reportTab,
    adminTab: 'home',
    seq: 0,
  };
}

export function createPageHistoryState(
  entry: AppHistoryEntry,
  seq: number
): SangamHistoryState {
  return {
    __sangamNav: true,
    kind: 'page',
    section: entry.section,
    reportTab: entry.reportTab,
    adminTab: entry.adminTab ?? 'home',
    seq,
  };
}

export function isSangamHistoryState(
  value: unknown
): value is SangamHistoryState {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.__sangamNav === true &&
    (candidate.kind === 'root-guard' || candidate.kind === 'page') &&
    isValidNavSection(candidate.section) &&
    isValidReportTab(candidate.reportTab) &&
    (candidate.adminTab === undefined || typeof candidate.adminTab === 'string') &&
    typeof candidate.seq === 'number' &&
    Number.isFinite(candidate.seq)
  );
}

export type PopStateAction =
  | { type: 'close-overlay-and-stay' }
  | { type: 'navigate'; entry: AppHistoryEntry; seq: number }
  | { type: 'return-to-overview' }
  | { type: 'warn-root-exit'; timestamp: number }
  | { type: 'allow-exit' };

export function resolvePopStateAction(params: {
  rawState: unknown;
  currentEntry: AppHistoryEntry;
  hasOpenOverlay: boolean;
  isAdmin: boolean;
  lastRootBackPressAt: number | null;
  now: number;
}): PopStateAction {
  const {
    rawState,
    currentEntry,
    hasOpenOverlay,
    isAdmin,
    lastRootBackPressAt,
    now,
  } = params;

  if (hasOpenOverlay) {
    return { type: 'close-overlay-and-stay' };
  }

  if (isSangamHistoryState(rawState) && rawState.kind === 'page') {
    const safeSection: NavSection =
      rawState.section === 'admin' && !isAdmin ? 'overview' : rawState.section;
    return {
      type: 'navigate',
      entry: {
        section: safeSection,
        reportTab: rawState.reportTab,
        adminTab:
          safeSection === 'admin'
            ? rawState.adminTab || 'home'
            : currentEntry.adminTab ?? 'home',
      },
      seq: rawState.seq,
    };
  }

  // Reached root-guard (or external null state before our root guard)
  if (currentEntry.section !== 'overview') {
    return { type: 'return-to-overview' };
  }

  if (
    lastRootBackPressAt !== null &&
    now - lastRootBackPressAt <= ROOT_BACK_EXIT_WINDOW_MS
  ) {
    return { type: 'allow-exit' };
  }

  return { type: 'warn-root-exit', timestamp: now };
}
