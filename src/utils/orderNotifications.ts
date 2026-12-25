import {
  OrderNotification,
  OrderNotificationEventType,
  OrderNotificationSource,
  UserProfile,
  VisitPurpose,
} from '../types';
import { formatCurrencyExact, sanitizeText } from './visitLogic';

export const ADMIN_NOTIFICATION_RECIPIENT = 'admins';

export const NOTIFICATION_LIMITS = {
  dealerName: 120,
  dealerCode: 32,
  routeName: 100,
  personName: 100,
  title: 120,
  message: 300,
  maxItems: 50,
  maxOrderValue: 200_000_000,
  maxSupervisors: 5,
  maxId: 128,
  isoTimestamp: 40,
} as const;

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface PlannedOrderNotification {
  id: string;
  recipientUid: string;
  eventType: OrderNotificationEventType;
  orderSource: OrderNotificationSource;
  visitId: string;
  dealerId: string;
  dealerName: string;
  dealerCode: string;
  routeName: string;
  orderDate: string;
  dispatchDate: string;
  orderValue: number;
  itemCount: number;
  ownerUid: string;
  ownerName: string;
  actorUid: string;
  actorName: string;
  title: string;
  message: string;
  read: false;
  readAtIso: '';
  createdAtIso: string;
}

export interface PlanOrderNotificationsParams {
  actor: Pick<UserProfile, 'uid' | 'displayName' | 'role' | 'managerId' | 'supervisorIds'>;
  owner: Pick<UserProfile, 'uid' | 'displayName' | 'managerId' | 'supervisorIds'>;
  actorIsAdmin: boolean;
  visitId: string;
  dealerId: string;
  dealerName: string;
  dealerCode?: string;
  routeName?: string;
  orderDate: string;
  dispatchDate?: string;
  orderValue: number;
  itemCount: number;
  purpose: VisitPurpose;
  source: OrderNotificationSource;
  nowIso?: string;
}

function isValidId(value: string): boolean {
  return value.length >= 1 && value.length <= NOTIFICATION_LIMITS.maxId && VALID_ID_RE.test(value);
}

export function buildOrderNotificationId(visitId: string, recipientUid: string): string {
  const safeVisit = visitId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const safeRecipient = recipientUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56);
  return `ntf_${safeVisit}_${safeRecipient}`.slice(0, NOTIFICATION_LIMITS.maxId);
}

export function resolveOrderNotificationSource(
  purpose: VisitPurpose,
  fallback: OrderNotificationSource
): OrderNotificationSource {
  if (purpose === 'Telephonic Order') return 'telephonic';
  return fallback;
}

/**
 * Determines which hierarchy members should receive an order notification.
 * - If a manager/admin books an order for a subordinate (owner.uid !== actor.uid),
 *   the subordinate receives an `order_assigned` notification.
 * - Supervisors in the owner's (and actor's, when applicable) reporting chain
 *   receive an `order_booked` notification (excluding the actor themselves).
 * - When a non-admin books an order, a single `admins` notification is created
 *   so administrators see it immediately in real time without exposing admin UIDs.
 */
export function planOrderNotifications(
  params: PlanOrderNotificationsParams
): PlannedOrderNotification[] {
  const safeOrderValue = Number.isFinite(params.orderValue)
    ? Math.max(0, Math.min(NOTIFICATION_LIMITS.maxOrderValue, Math.round(params.orderValue * 100) / 100))
    : 0;
  const safeItemCount = Number.isFinite(params.itemCount)
    ? Math.max(0, Math.min(NOTIFICATION_LIMITS.maxItems, Math.floor(params.itemCount)))
    : 0;

  if (safeOrderValue <= 0 && safeItemCount <= 0) return [];
  if (!isValidId(params.visitId) || !isValidId(params.dealerId)) return [];
  if (!isValidId(params.actor.uid) || !isValidId(params.owner.uid)) return [];
  if (!ISO_DATE_RE.test(params.orderDate)) return [];

  const orderSource = resolveOrderNotificationSource(params.purpose, params.source);
  const safeDealerName = sanitizeText(params.dealerName || 'Dealer', NOTIFICATION_LIMITS.dealerName) || 'Dealer';
  const safeDealerCode = sanitizeText(params.dealerCode ?? '', NOTIFICATION_LIMITS.dealerCode);
  const safeRouteName = sanitizeText(params.routeName ?? '', NOTIFICATION_LIMITS.routeName);
  const safeDispatchDate =
    params.dispatchDate && ISO_DATE_RE.test(params.dispatchDate) ? params.dispatchDate : '';
  const safeOwnerName =
    sanitizeText(params.owner.displayName || 'Salesperson', NOTIFICATION_LIMITS.personName) ||
    'Salesperson';
  const safeActorName =
    sanitizeText(params.actor.displayName || 'Team Member', NOTIFICATION_LIMITS.personName) ||
    'Team Member';
  const createdAtIso = (params.nowIso ?? new Date().toISOString()).slice(
    0,
    NOTIFICATION_LIMITS.isoTimestamp
  );

  const amountLabel = formatCurrencyExact(safeOrderValue);
  const itemsLabel =
    safeItemCount > 0 ? `${safeItemCount} item${safeItemCount === 1 ? '' : 's'}` : '';
  const routePart = safeRouteName ? ` · ${safeRouteName}` : '';
  const sourceLabel = orderSource === 'telephonic' ? 'Telephonic order' : 'Order';

  const base = {
    orderSource,
    visitId: params.visitId,
    dealerId: params.dealerId,
    dealerName: safeDealerName,
    dealerCode: safeDealerCode,
    routeName: safeRouteName,
    orderDate: params.orderDate,
    dispatchDate: safeDispatchDate,
    orderValue: safeOrderValue,
    itemCount: safeItemCount,
    ownerUid: params.owner.uid,
    ownerName: safeOwnerName,
    actorUid: params.actor.uid,
    actorName: safeActorName,
    read: false as const,
    readAtIso: '' as const,
    createdAtIso,
  };

  const results: PlannedOrderNotification[] = [];
  const addedRecipients = new Set<string>();

  const pushUnique = (
    recipientUid: string,
    eventType: OrderNotificationEventType,
    title: string,
    message: string
  ) => {
    if (!isValidId(recipientUid) || addedRecipients.has(recipientUid)) return;
    addedRecipients.add(recipientUid);
    results.push({
      id: buildOrderNotificationId(params.visitId, recipientUid),
      recipientUid,
      eventType,
      title: sanitizeText(title, NOTIFICATION_LIMITS.title) || 'Order booked',
      message: sanitizeText(message, NOTIFICATION_LIMITS.message) || `${safeDealerName} · ${amountLabel}`,
      ...base,
    });
  };

  // 1. Manager/Admin booked an order on behalf of a subordinate
  if (params.owner.uid !== params.actor.uid) {
    const title = `${sourceLabel} booked for your dealer`;
    const message = `${safeActorName} booked ${amountLabel} for ${safeDealerName}${
      itemsLabel ? ` (${itemsLabel})` : ''
    }${routePart}.`;
    pushUnique(params.owner.uid, 'order_assigned', title, message);
  }

  // 2. Supervisors in the reporting chain (when actor is a non-admin or supervisor)
  const supervisorCandidates: string[] = [];
  const addSup = (uid?: string) => {
    if (!uid) return;
    const trimmed = uid.trim();
    if (!isValidId(trimmed)) return;
    if (trimmed === params.actor.uid || trimmed === params.owner.uid) return;
    if (!supervisorCandidates.includes(trimmed)) {
      supervisorCandidates.push(trimmed);
    }
  };

  // Security rules allow non-admins to notify supervisors in their OWN chain (managerId / supervisorIds)
  // and admins to notify supervisors in the owner's chain.
  if (params.actorIsAdmin) {
    addSup(params.owner.managerId);
    for (const sup of params.owner.supervisorIds ?? []) {
      addSup(sup);
    }
  } else {
    addSup(params.actor.managerId);
    for (const sup of params.actor.supervisorIds ?? []) {
      addSup(sup);
    }
    if (params.owner.uid !== params.actor.uid) {
      addSup(params.owner.managerId);
      for (const sup of params.owner.supervisorIds ?? []) {
        addSup(sup);
      }
    }
  }

  const bookedTitle = `${sourceLabel} booked by ${safeOwnerName}`;
  const bookedMessage = `${safeOwnerName} booked ${amountLabel} for ${safeDealerName}${
    itemsLabel ? ` (${itemsLabel})` : ''
  }${routePart}.`;

  for (const supUid of supervisorCandidates.slice(0, NOTIFICATION_LIMITS.maxSupervisors)) {
    pushUnique(supUid, 'order_booked', bookedTitle, bookedMessage);
  }

  // 3. Admins receive real-time notifications for every non-admin order booked
  if (!params.actorIsAdmin) {
    pushUnique(ADMIN_NOTIFICATION_RECIPIENT, 'order_booked', bookedTitle, bookedMessage);
  }

  return results;
}

export function sortNotificationsNewestFirst(items: OrderNotification[]): OrderNotification[] {
  return [...items].sort((a, b) => {
    if (b.createdAtMs !== a.createdAtMs) return b.createdAtMs - a.createdAtMs;
    if (b.createdAtIso !== a.createdAtIso) return b.createdAtIso.localeCompare(a.createdAtIso);
    return b.id.localeCompare(a.id);
  });
}

export function countUnreadNotifications(items: OrderNotification[]): number {
  let count = 0;
  for (const item of items) {
    if (!item.read) count += 1;
  }
  return count;
}

export function formatNotificationRelativeTime(
  createdAtIso: string,
  createdAtMs: number,
  nowMs = Date.now()
): string {
  const ts =
    createdAtMs > 0
      ? createdAtMs
      : createdAtIso
        ? Date.parse(createdAtIso)
        : NaN;
  if (!Number.isFinite(ts) || ts <= 0) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
}
