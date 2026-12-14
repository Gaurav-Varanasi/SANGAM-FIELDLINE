import {
  Dealer,
  Route,
  UserProfile,
  Visit,
  VisitPurpose,
  VisitStatus,
} from '../types';
import {
  FIELD_LIMITS,
  getRoutesAssignedToPerson,
  sanitizeText,
} from './visitLogic';

export interface BulkVisitDealerRow {
  dealer: Dealer;
  route: Route | null;
  existingVisitOnDate: Visit | null;
  isAlreadyScheduledOnDate: boolean;
}

export interface BulkVisitPerDealerOverride {
  purpose?: VisitPurpose;
  notes?: string;
}

export interface BulkVisitBatchItem {
  dealerId: string;
  dealerName: string;
  routeId: string;
  hqId: string;
  date: string;
  purpose: VisitPurpose;
  status: VisitStatus;
  notes: string;
  ownerId: string;
}

export interface BulkVisitPlanInput {
  date: string;
  assigneeUid: string;
  selectedDealerIds: string[];
  dealersById: Map<string, Dealer>;
  defaultPurpose: VisitPurpose;
  defaultStatus: VisitStatus;
  sharedNotes: string;
  overrides?: Record<string, BulkVisitPerDealerOverride>;
  skipAlreadyScheduled?: boolean;
  existingVisitDealerIdsOnDate?: Set<string>;
}

export interface BulkVisitPlanResult {
  items: BulkVisitBatchItem[];
  skippedCount: number;
  errors: Record<string, string>;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Resolves the route dropdown options for the Create Visit Log page.
 * When `showAllAccessibleRoutes` is true (or `assigneeUid` is empty), returns
 * all accessible routes; otherwise prioritizes routes assigned to the chosen
 * assignee (and if they have none, falls back to all accessible routes so a
 * supervisor/admin can still assign a route's dealers to them).
 */
export function getBulkVisitRouteOptions(params: {
  routes: Route[];
  assigneeUid: string;
  assigneeProfile?: Pick<UserProfile, 'uid' | 'assignedRouteIds'> | null;
  showAllAccessibleRoutes?: boolean;
}): {
  assigneeRoutes: Route[];
  otherRoutes: Route[];
  allOptions: Route[];
} {
  const {
    routes,
    assigneeUid,
    assigneeProfile,
    showAllAccessibleRoutes = true,
  } = params;

  const assigneeRoutes = getRoutesAssignedToPerson(
    routes,
    assigneeUid,
    assigneeProfile
  );
  const assigneeRouteIdSet = new Set(assigneeRoutes.map((r) => r.id));

  const otherRoutes = showAllAccessibleRoutes
    ? routes
        .filter((r) => !assigneeRouteIdSet.has(r.id))
        .sort((a, b) => {
          const aPaused = a.status === 'Paused' ? 1 : 0;
          const bPaused = b.status === 'Paused' ? 1 : 0;
          if (aPaused !== bPaused) return aPaused - bPaused;
          return (a.code || a.name).localeCompare(b.code || b.name);
        })
    : [];

  return {
    assigneeRoutes,
    otherRoutes,
    allOptions: [...assigneeRoutes, ...otherRoutes],
  };
}

/**
 * Builds the dealer rows for the Create Visit Log page filtered by route,
 * optional assignee scope, search query, and existing visits on the chosen date.
 */
export function buildBulkVisitDealerRows(params: {
  dealers: Dealer[];
  routes: Route[];
  visits: Visit[];
  date: string;
  assigneeUid: string;
  routeId: string;
  search?: string;
  unscheduledOnly?: boolean;
  onlyAssigneeDealersWhenAllRoutes?: boolean;
  assigneeRouteIds?: Set<string>;
}): BulkVisitDealerRow[] {
  const {
    dealers,
    routes,
    visits,
    date,
    assigneeUid,
    routeId,
    search = '',
    unscheduledOnly = false,
    onlyAssigneeDealersWhenAllRoutes = false,
    assigneeRouteIds,
  } = params;

  const routesById = new Map(routes.map((r) => [r.id, r]));
  const normalizedDate = date.trim();
  const existingByDealerId = new Map<string, Visit>();

  for (const visit of visits) {
    if (visit.date !== normalizedDate || visit.status === 'Cancelled') continue;
    // Prefer an existing visit already assigned to the selected assignee if multiple exist
    const current = existingByDealerId.get(visit.dealerId);
    if (!current || (assigneeUid && visit.ownerId === assigneeUid)) {
      existingByDealerId.set(visit.dealerId, visit);
    }
  }

  const normalizedRouteId = routeId.trim();
  const normalizedQuery = search.trim().toLowerCase();

  let filtered = dealers.filter((dealer) => {
    if (normalizedRouteId && normalizedRouteId !== 'all') {
      if (normalizedRouteId === 'unassigned') {
        return !dealer.routeId;
      }
      return dealer.routeId === normalizedRouteId;
    }
    if (onlyAssigneeDealersWhenAllRoutes && assigneeUid) {
      return (
        dealer.ownerId === assigneeUid ||
        Boolean(dealer.routeId && assigneeRouteIds?.has(dealer.routeId))
      );
    }
    return true;
  });

  if (normalizedQuery) {
    filtered = filtered.filter((dealer) => {
      const route = dealer.routeId ? routesById.get(dealer.routeId) : undefined;
      const haystack = [
        dealer.name,
        dealer.code,
        dealer.contactName,
        dealer.city,
        dealer.phone,
        dealer.routeName,
        route?.code ?? '',
        route?.name ?? '',
        dealer.hqName,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }

  const rows: BulkVisitDealerRow[] = filtered
    .map((dealer) => {
      const existingVisit = existingByDealerId.get(dealer.id) ?? null;
      return {
        dealer,
        route: dealer.routeId ? routesById.get(dealer.routeId) ?? null : null,
        existingVisitOnDate: existingVisit,
        isAlreadyScheduledOnDate: Boolean(existingVisit),
      };
    })
    .filter((row) => (unscheduledOnly ? !row.isAlreadyScheduledOnDate : true))
    .sort((a, b) => {
      if (a.isAlreadyScheduledOnDate !== b.isAlreadyScheduledOnDate) {
        return a.isAlreadyScheduledOnDate ? 1 : -1;
      }
      return a.dealer.name.localeCompare(b.dealer.name);
    });

  return rows;
}

/**
 * Validates and constructs the final list of visit payloads to batch-write.
 */
export function buildBulkVisitPlan(
  input: BulkVisitPlanInput
): BulkVisitPlanResult {
  const errors: Record<string, string> = {};
  const trimmedDate = input.date.trim();
  const trimmedAssignee = input.assigneeUid.trim();

  if (!ISO_DATE_RE.test(trimmedDate)) {
    errors.date = 'Choose a valid visit date.';
  }
  if (!trimmedAssignee) {
    errors.assigneeUid = 'Select a team member to assign these visits to.';
  }
  if (input.sharedNotes.trim().length > FIELD_LIMITS.visitNotes) {
    errors.sharedNotes = `Notes must be ${FIELD_LIMITS.visitNotes} characters or fewer.`;
  }

  const uniqueIds = Array.from(new Set(input.selectedDealerIds));
  const items: BulkVisitBatchItem[] = [];
  let skippedCount = 0;

  for (const dealerId of uniqueIds) {
    const dealer = input.dealersById.get(dealerId);
    if (!dealer) continue;
    if (
      input.skipAlreadyScheduled &&
      input.existingVisitDealerIdsOnDate?.has(dealerId)
    ) {
      skippedCount += 1;
      continue;
    }

    const override = input.overrides?.[dealerId];
    const resolvedPurpose = override?.purpose ?? input.defaultPurpose;
    const rawNotes =
      override?.notes !== undefined && override.notes.trim() !== ''
        ? override.notes
        : input.sharedNotes;

    items.push({
      dealerId: dealer.id,
      dealerName: dealer.name,
      routeId: dealer.routeId ?? '',
      hqId: dealer.hqId ?? '',
      date: trimmedDate,
      purpose: resolvedPurpose,
      status: input.defaultStatus,
      notes: sanitizeText(rawNotes, FIELD_LIMITS.visitNotes),
      ownerId: trimmedAssignee,
    });
  }

  if (items.length === 0) {
    errors.dealers =
      skippedCount > 0
        ? 'All selected dealers already have a visit logged on this date.'
        : 'Select at least one dealer to create visits.';
  }

  return { items, skippedCount, errors };
}
