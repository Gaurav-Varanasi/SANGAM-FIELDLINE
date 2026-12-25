export type DealerTier = 'Platinum' | 'Gold' | 'Standard';

export type CreditStatus = 'Good' | 'Review';

export type VisitStatus = 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';

export type VisitPurpose =
  | 'Quarterly Review'
  | 'Order Collection'
  | 'Telephonic Order'
  | 'Stock Audit'
  | 'New Lineup Pitch'
  | 'Display Inspection'
  | 'Payment Follow-up';

export type FollowUpPriority = 'High' | 'Normal';

export type RouteStatus = 'Active' | 'Paused';

export type CanonicalRole = 'MR' | 'ASM' | 'ZSM' | 'ADMIN';

export type UserRole = CanonicalRole | 'rep' | 'manager';

export type UserStatus = 'active' | 'blocked';

export type LocationCaptureSource = 'manual' | 'checkin' | 'auto' | '';

export type ProductCategory =
  | 'Aasav - Aarisht'
  | 'Churan'
  | 'Vati'
  | 'Awaleh'
  | 'Oil'
  | 'Kwatha'
  | 'Tablet'
  | 'Capsule'
  | 'Syrup'
  | 'Injection'
  | 'Ointment'
  | 'Drops'
  | 'Powder'
  | 'Other';

export type ProductStatus = 'Active' | 'Discontinued';

export type NavSection =
  | 'overview'
  | 'visits'
  | 'create-visit-log'
  | 'orders'
  | 'dealers'
  | 'map'
  | 'followups'
  | 'pricelist'
  | 'reports'
  | 'admin';

export interface UserProfile {
  uid: string;
  employeeId?: string;
  mobile?: string;
  contactEmail?: string;
  displayName: string;
  email: string;
  hqId: string;
  hqName: string;
  assignedRouteIds: string[];
  role: UserRole;
  status?: UserStatus;
  managerId?: string;
  managerName?: string;
  supervisorIds?: string[];
  lastKnownLat?: number | null;
  lastKnownLng?: number | null;
  lastKnownAccuracyMeters?: number | null;
  lastKnownUpdatedAt?: string;
  lastKnownSource?: LocationCaptureSource;
  lastKnownContext?: string;
  dailyRouteDate?: string;
  dailyRouteId?: string;
  dailyRouteName?: string;
}

export interface UserInvite {
  id: string;
  email: string;
  displayName: string;
  hqId: string;
  hqName: string;
  role: UserRole;
  status: UserStatus;
  managerId?: string;
  managerName?: string;
  supervisorIds?: string[];
  invitedBy: string;
}

export type EodSyncTarget = 'excel' | 'sheets' | 'both';

export interface EodAutoSyncConfig {
  enabled: boolean;
  time: string; // HH:MM (24h local time, e.g. '20:00')
  target: EodSyncTarget;
  lastSyncedDate: string; // YYYY-MM-DD or ''
  lastSyncedAt: string; // Human-readable timestamp or ''
  lastSyncSummary: string;
}

export interface MonthlyArchiveConfig {
  enabled: boolean;
  lastArchivedMonth: string; // YYYY-MM or ''
  lastArchivedAt: string; // Human-readable timestamp or ''
  lastArchiveSummary: string;
}

export interface WorkspaceSettings {
  dailyVisitGoal: number;
  eodAutoSyncEnabled?: boolean;
  eodAutoSyncTime?: string;
  eodAutoSyncTarget?: EodSyncTarget;
  eodLastSyncedDate?: string;
  eodLastSyncedAt?: string;
  eodLastSyncSummary?: string;
  monthlyArchiveEnabled?: boolean;
  monthlyArchiveLastMonth?: string;
  monthlyArchiveLastAt?: string;
  monthlyArchiveLastSummary?: string;
  updatedBy: string;
}

export interface HQ {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  address: string;
  ownerId: string;
}

export interface Route {
  id: string;
  code: string;
  name: string;
  hqId: string;
  hqName: string;
  assignedUserId: string;
  assignedUserName: string;
  visitDay: string;
  status: RouteStatus;
  ownerId: string;
}

export interface Dealer {
  id: string;
  code: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  routeId: string;
  routeName: string;
  hqId: string;
  hqName: string;
  tier: DealerTier;
  creditStatus: CreditStatus;
  visitCadenceDays: number;
  productIds?: string[];
  notes: string;
  ownerId: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: ProductCategory;
  packSize: string;
  mrp: number;
  tradePrice?: number;
  gstPercent?: number;
  tradePriceWithTax?: number;
  status: ProductStatus;
  notes: string;
  ownerId: string;
}

export interface VisitOrderItem {
  productId: string;
  productCode: string;
  productName: string;
  packSize: string;
  quantity: number;
  freeQuantity?: number;
  unitPrice: number; // Trade Price per paid unit (ex-GST)
  gstPercent?: number;
  taxableAmount?: number; // quantity * unitPrice
  gstAmount?: number; // taxableAmount * (gstPercent / 100)
  lineTotal: number; // taxableAmount + gstAmount
}

export type OrderDiscountType = 'percent' | 'amount';

export type OrderDispatchStatus =
  | 'Pending'
  | 'Packed'
  | 'Dispatched'
  | 'Delivered'
  | 'Hold';

export interface OrderDiscountInput {
  discountType: OrderDiscountType;
  discountPercent: number;
  discountAmount: number;
}

export interface Visit {
  id: string;
  dealerId: string;
  routeId: string;
  hqId: string;
  date: string; // YYYY-MM-DD
  scheduledTime: string; // HH:MM (24h)
  purpose: VisitPurpose;
  status: VisitStatus;
  checkInTime: string; // HH:MM or ''
  checkOutTime: string; // HH:MM or ''
  orderValue: number;
  orderItems?: VisitOrderItem[];
  discountType?: OrderDiscountType;
  discountPercent?: number;
  discountAmount?: number;
  dispatchDate?: string; // YYYY-MM-DD or ''
  dispatchStatus?: OrderDispatchStatus;
  notes: string;
  outcome: string;
  ownerId: string;
}

export interface FollowUp {
  id: string;
  dealerId: string;
  visitId: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  priority: FollowUpPriority;
  completed: boolean;
  completedDate: string;
  ownerId: string;
}

export interface VisitFormInput {
  dealerId: string;
  assignedOwnerId?: string;
  date: string;
  scheduledTime?: string;
  purpose: VisitPurpose;
  status: VisitStatus;
  orderValue: string;
  orderItems?: VisitOrderItem[];
  discountType?: OrderDiscountType;
  discountPercent?: number;
  discountAmount?: number;
  dispatchDate?: string;
  newlyMappedProductIds?: string[];
  notes: string;
  followUpTitle?: string;
  followUpDueDate?: string;
}

export interface DealerFormInput {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  latitude?: string;
  longitude?: string;
  routeId: string;
  tier: DealerTier;
  creditStatus?: CreditStatus;
  visitCadenceDays: string;
  productIds?: string[];
  notes: string;
}

export interface ProductFormInput {
  code: string;
  name: string;
  category: ProductCategory;
  packSize: string;
  mrp: string;
  tradePrice?: string;
  gstPercent?: string;
  status: ProductStatus;
  notes: string;
}

export interface HQFormInput {
  code: string;
  name: string;
  city: string;
  state: string;
  address: string;
}

export interface RouteFormInput {
  code: string;
  name: string;
  hqId: string;
  visitDay: string;
  status: RouteStatus;
  assignedUserId?: string;
}

export interface FollowUpFormInput {
  dealerId: string;
  title: string;
  dueDate: string;
  priority: FollowUpPriority;
}

export interface UserInviteFormInput {
  displayName: string;
  email: string;
  role: UserRole;
  hqId: string;
  managerId?: string;
}

export interface UserCreateFormInput {
  employeeId: string;
  displayName: string;
  mobile: string;
  contactEmail?: string;
  password: string;
  role: UserRole;
  hqId: string;
  managerId?: string;
}

export interface CreatedUserCredentials {
  uid: string;
  employeeId: string;
  displayName: string;
  mobile: string;
  contactEmail?: string;
  password: string;
  role: UserRole;
  hqName: string;
}

export interface UserEditFormInput {
  displayName: string;
  mobile?: string;
  contactEmail?: string;
  role: UserRole;
  hqId: string;
  status: UserStatus;
  managerId?: string;
}

export type AdminAuditEntityType =
  | 'user'
  | 'invite'
  | 'hq'
  | 'route'
  | 'dealer'
  | 'visit'
  | 'product'
  | 'settings';

export type AdminAuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'block'
  | 'unblock';

export interface AdminAuditLog {
  id: string;
  entityType: AdminAuditEntityType;
  entityId: string;
  entityName: string;
  action: AdminAuditAction;
  summary: string;
  changes: string[];
  actorUid: string;
  actorName: string;
  actorEmail: string;
  occurredAtIso: string;
}

export type OrderNotificationEventType = 'order_booked' | 'order_assigned';

export type OrderNotificationSource = 'field' | 'telephonic' | 'completed';

export interface OrderNotification {
  id: string;
  recipientUid: string;
  eventType: OrderNotificationEventType;
  orderSource: OrderNotificationSource;
  visitId: string;
  dealerId: string;
  dealerName: string;
  dealerCode: string;
  routeName: string;
  orderDate: string; // YYYY-MM-DD
  dispatchDate: string; // YYYY-MM-DD or ''
  orderValue: number;
  itemCount: number;
  ownerUid: string;
  ownerName: string;
  actorUid: string;
  actorName: string;
  title: string;
  message: string;
  read: boolean;
  readAtIso: string;
  createdAtIso: string;
  createdAtMs: number;
}
