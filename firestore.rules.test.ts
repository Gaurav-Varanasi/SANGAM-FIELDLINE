import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules covers every collection declared in firebase-blueprint.json', () => {
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.ok(rules.includes("rules_version = '2';"), 'Must declare rules_version 2');
  assert.ok(
    rules.includes('match /{document=**} {\n      allow read, write: if false;'),
    'Must include default-deny catch-all'
  );

  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const cleanMatch = `match ${collectionPath}`;
    assert.ok(
      rules.includes(cleanMatch),
      `Missing match block for blueprint path ${collectionPath}`
    );
  }
});

test('Dirty Dozen security invariants are enforced in firestore.rules', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // 1. Shadow field guard (hasOnly + hasAll on every entity)
  assert.ok(rules.includes('isValidUserProfile('));
  assert.ok(rules.includes('isValidHQ('));
  assert.ok(rules.includes('isValidRoute('));
  assert.ok(rules.includes('isValidDealer('));
  assert.ok(rules.includes('isValidVisit('));
  assert.ok(rules.includes('isValidFollowUp('));

  // 2. Email verification gate & no unverified admin spoofing
  assert.ok(rules.includes('request.auth.token.email_verified == true'));

  // 3. Role self-escalation prevention
  assert.ok(rules.includes("incoming().role in ['MR', 'rep']"));
  assert.ok(rules.includes('incoming().role == existing().role'));

  // 4. No blanket allow list: if isSignedIn()
  assert.ok(!/allow\s+(read|list)\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rules));

  // 5. Relational existsAfter checks for HQ -> Route -> Dealer -> Visit / FollowUp
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/hqs/$(incoming().hqId))'));
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/routes/$(incoming().routeId))'));
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/dealers/$(incoming().dealerId))'));

  // 6. Terminal state locking on visits
  assert.ok(rules.includes("existing().status in ['Scheduled', 'In Progress']"));

  // 7. Server timestamp enforcement
  assert.ok(rules.includes('incoming().createdAt == request.time'));
  assert.ok(rules.includes('incoming().updatedAt == request.time'));

  // 8. Bounded array check on assignedRouteIds and supervisorIds
  assert.ok(rules.includes('arr.size() <= 20'));
  assert.ok(rules.includes('function isValidSupervisorIdList(arr)'));
  assert.ok(rules.includes('arr.size() <= 5'));

  // 9. Path variable ID regex hardening
  assert.ok(rules.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"));

  // 10. Database-backed Admin / Manager RBAC without self-escalation
  assert.ok(rules.includes('function isManagerRole()'));
  assert.ok(rules.includes("role in ['ADMIN', 'manager']"));
  assert.ok(rules.includes('(incoming().ownerId == existing().ownerId || isAdmin())'));

  // 11. Workspace settings validation and admin-only writes
  assert.ok(rules.includes('isValidWorkspaceSettings('));
  assert.ok(rules.includes("settingId == 'workspace'"));
  assert.ok(rules.includes('data.dailyVisitGoal >= 1 &&'));
  assert.ok(rules.includes('data.dailyVisitGoal <= 50'));

  // 12. Optional paired GPS coordinates bounded to valid WGS84 latitude/longitude ranges
  assert.ok(rules.includes('function isValidOptionalGps(data)'));
  assert.ok(rules.includes('data.latitude >= -90 && data.latitude <= 90'));
  assert.ok(rules.includes('data.longitude >= -180 && data.longitude <= 180'));
  assert.ok(rules.includes('isValidOptionalGps(data)'));

  // 13. User blocking & admin pre-registration invites enforcement
  assert.ok(rules.includes('function isActiveUser()'));
  assert.ok(rules.includes("data.status != 'blocked'"));
  assert.ok(rules.includes('function isValidUserInvite(data, inviteId)'));
  assert.ok(rules.includes('match /userInvites/{inviteId}'));
  assert.ok(rules.includes('allow list: if isAdmin();'));
  assert.ok(rules.includes('incoming().status == matchingInvite().status'));
  assert.ok(rules.includes('incoming().role == matchingInvite().role'));
  const usersBlock = rules.slice(
    rules.indexOf('match /users/{userId}'),
    rules.indexOf('match /userInvites/{inviteId}')
  );
  assert.ok(
    usersBlock.includes("'displayName', 'updatedAt'") &&
      usersBlock.includes("'lastKnownLat', 'lastKnownLng', 'lastKnownAccuracyMeters'") &&
      usersBlock.includes("'dailyRouteDate', 'dailyRouteId', 'dailyRouteName', 'updatedAt'") &&
      !usersBlock.includes("'hqId', 'hqName', 'assignedRouteIds'") &&
      !usersBlock.includes("'status', 'updatedAt'"),
    'Self-update hasOnly in /users/{userId} must only allow displayName, lastKnown GPS, or dailyRoute fields plus updatedAt'
  );
  assert.ok(
    rules.includes('function isValidOptionalDailyRoute(data)') &&
      usersBlock.includes('exists(/databases/$(database)/documents/routes/$(incoming().dailyRouteId))') &&
      usersBlock.includes('get(/databases/$(database)/documents/routes/$(incoming().dailyRouteId)).data.assignedUserId == request.auth.uid'),
    'User profile rules must validate dailyRoute fields and restrict dailyRouteId to routes assigned to the salesperson'
  );
  assert.ok(
    rules.includes('function isValidOptionalLastKnownLocation(data)') &&
      rules.includes('data.lastKnownLat >= -90 && data.lastKnownLat <= 90') &&
      rules.includes('data.lastKnownLng >= -180 && data.lastKnownLng <= 180'),
    'User profile validation must enforce bounded paired lastKnownLat/lastKnownLng coordinates'
  );
  assert.ok(
    usersBlock.includes("incoming().hqId == '' || isFieldRole(incoming().role)"),
    'Users collection must restrict HQ assignment to field roles (MR, ASM, ZSM, rep)'
  );

  const invitesBlock = rules.slice(
    rules.indexOf('match /userInvites/{inviteId}'),
    rules.indexOf('match /hqs/{hqId}')
  );
  assert.ok(
    invitesBlock.includes("incoming().hqId == '' || isFieldRole(incoming().role)"),
    'User invites must restrict HQ assignment to field roles (MR, ASM, ZSM, rep)'
  );

  // 14. Admin-only HQ & Route management and Field-Role-only Route assignment
  const hqsBlock = rules.slice(
    rules.indexOf('match /hqs/{hqId}'),
    rules.indexOf('match /routes/{routeId}')
  );
  assert.ok(hqsBlock.includes('allow create: if isAdmin() &&'));
  assert.ok(hqsBlock.includes('allow update: if isAdmin() &&'));
  assert.ok(hqsBlock.includes('allow delete: if isAdmin() && isValidId(hqId);'));

  const routesBlock = rules.slice(
    rules.indexOf('match /routes/{routeId}'),
    rules.indexOf('match /dealers/{dealerId}')
  );
  assert.ok(routesBlock.includes('allow create: if isAdmin() &&'));
  assert.ok(routesBlock.includes('allow update: if isAdmin() &&'));
  assert.ok(routesBlock.includes('allow delete: if isAdmin() && isValidId(routeId);'));
  assert.ok(
    routesBlock.includes(
      'isFieldRole(getAfter(/databases/$(database)/documents/users/$(incoming().assignedUserId)).data.role)'
    ),
    'Routes collection must enforce field-role assignment (MR, ASM, ZSM, rep)'
  );

  // 15. Salespeople can add dealers, assign their routes to dealers, and update dealer data
  const dealersBlock = rules.slice(
    rules.indexOf('match /dealers/{dealerId}'),
    rules.indexOf('match /visits/{visitId}')
  );
  assert.ok(dealersBlock.includes('allow create: if isActiveUser() &&'));
  assert.ok(dealersBlock.includes('allow update: if isActiveUser() &&'));
  assert.ok(dealersBlock.includes("incoming().routeId == ''"));
  assert.ok(
    dealersBlock.includes(
      'getAfter(/databases/$(database)/documents/routes/$(incoming().routeId)).data.assignedUserId == request.auth.uid'
    )
  );
  assert.ok(
    dealersBlock.includes(
      'get(/databases/$(database)/documents/routes/$(incoming().routeId)).data.assignedUserId == request.auth.uid'
    )
  );
  assert.ok(
    dealersBlock.includes(
      "'routeId', 'routeName', 'hqId', 'hqName', 'tier', 'creditStatus'"
    )
  );

  // 16. Immutable append-only admin audit logs
  assert.ok(rules.includes('function isValidAdminAuditLog(data)'));
  assert.ok(rules.includes('match /adminAuditLogs/{logId}'));
  assert.ok(rules.includes('data.actorUid == request.auth.uid'));
  const auditBlock = rules.slice(rules.indexOf('match /adminAuditLogs/{logId}'));
  assert.ok(auditBlock.includes('allow get: if isAdmin() && isValidId(logId);'));
  assert.ok(auditBlock.includes('allow list: if isAdmin();'));
  assert.ok(auditBlock.includes('allow update: if false;'));
  assert.ok(auditBlock.includes('allow delete: if false;'));

  // 17. Product catalog validation (admin-managed writes, active user read) and bounded Dealer productIds
  assert.ok(rules.includes('function isValidProductIdList(arr)'));
  assert.ok(rules.includes('arr.size() <= 50'));
  assert.ok(rules.includes('function isValidProduct(data)'));
  assert.ok(dealersBlock.includes("'productIds'"));
  const productsBlock = rules.slice(
    rules.indexOf('match /products/{productId}'),
    rules.indexOf('match /visits/{visitId}')
  );
  assert.ok(productsBlock.includes('allow get: if isActiveUser() && isValidId(productId);'));
  assert.ok(productsBlock.includes("resource.data.status in ['Active', 'Discontinued']"));
  assert.ok(productsBlock.includes('allow create: if isAdmin() &&'));
  assert.ok(productsBlock.includes('allow update: if isAdmin() &&'));
  assert.ok(productsBlock.includes('allow delete: if isAdmin() && isValidId(productId);'));

  // 18. Visit product order line items validation (bounded to 50, strict keys and integer qty)
  assert.ok(rules.includes('function isValidVisitOrderItem(item)'));
  assert.ok(rules.includes('function isValidOrderItemList(arr)'));
  assert.ok(rules.includes('isValidOrderItemList(data.orderItems)'));
  const visitsBlock = rules.slice(
    rules.indexOf('match /visits/{visitId}'),
    rules.indexOf('match /followUps/{followUpId}')
  );
  assert.ok(
    visitsBlock.includes("'orderValue', 'orderItems'") &&
      visitsBlock.includes("'discountType', 'discountPercent', 'discountAmount'") &&
      visitsBlock.includes("'outcome', 'notes', 'updatedAt'")
  );

  // 19. Hierarchical Role Management (MR, ASM, ZSM, ADMIN) & subordinate read/scheduling
  assert.ok(rules.includes("role in ['MR', 'ASM', 'ZSM', 'ADMIN', 'rep', 'manager']"));
  assert.ok(rules.includes('function isSubordinateUid(targetUid)'));
  assert.ok(rules.includes('function isValidOptionalHierarchy(data, selfUid)'));
  assert.ok(
    visitsBlock.includes('isSubordinateUid(resource.data.ownerId)') &&
      visitsBlock.includes(
        'getAfter(/databases/$(database)/documents/dealers/$(incoming().dealerId)).data.ownerId == incoming().ownerId'
      ),
    'Visits must allow supervisors to list and schedule visits for verified subordinates only on subordinate dealers'
  );

  // 20. Ayurvedic product categories and Trade Price / GST / Trade Price with Tax validation
  for (const cat of [
    'Aasav - Aarisht',
    'Churan',
    'Vati',
    'Awaleh',
    'Oil',
    'Kwatha',
  ]) {
    assert.ok(
      rules.includes(`'${cat}'`),
      `firestore.rules isValidProduct must allow category ${cat}`
    );
  }
  assert.ok(
    rules.includes("'tradePrice', 'gstPercent', 'tradePriceWithTax'") &&
      rules.includes('data.tradePrice >= 0 && data.tradePrice <= 10000000') &&
      rules.includes('data.gstPercent >= 0 && data.gstPercent <= 100') &&
      rules.includes('data.tradePriceWithTax >= 0 && data.tradePriceWithTax <= 20000000'),
    'firestore.rules must strictly validate optional tradePrice, gstPercent, and tradePriceWithTax bounds'
  );

  // 21. End-of-Day Excel/Sheets Auto-Sync settings validation on /settings/workspace
  assert.ok(
    rules.includes("'eodAutoSyncEnabled', 'eodAutoSyncTime'") &&
      rules.includes("data.eodAutoSyncTarget in ['excel', 'sheets', 'both']") &&
      rules.includes('isTimeHHMM(data.eodAutoSyncTime)') &&
      rules.includes('isOptionalIsoDate(data.eodLastSyncedDate)'),
    'firestore.rules must strictly validate EOD auto-sync settings fields on /settings/workspace'
  );

  // 22. Order item Free Qty, Trade Value, and separate GST validation on visits.orderItems
  assert.ok(
    rules.includes("'quantity', 'freeQuantity', 'unitPrice', 'gstPercent'") &&
      rules.includes("'taxableAmount', 'gstAmount', 'lineTotal'") &&
      rules.includes('item.freeQuantity is int && item.freeQuantity >= 0 && item.freeQuantity <= 100000') &&
      rules.includes('item.gstPercent is number && item.gstPercent >= 0 && item.gstPercent <= 100'),
    'firestore.rules must strictly validate optional freeQuantity, gstPercent, taxableAmount, and gstAmount on VisitOrderItem'
  );

  // 23. Order-level Discount validation on visits
  assert.ok(
    rules.includes("data.discountType in ['percent', 'amount']") &&
      rules.includes('data.discountPercent is number && data.discountPercent >= 0 && data.discountPercent <= 100') &&
      rules.includes('data.discountAmount is number && data.discountAmount >= 0 && data.discountAmount <= 200000000'),
    'firestore.rules must strictly validate optional discountType, discountPercent, and discountAmount on Visit'
  );

  // 24. ZSM and ASM supervisors can select routes mapped to their subordinates
  assert.ok(rules.includes('function isSupervisorUser()'));
  assert.ok(
    usersBlock.includes(
      'isSubordinateUid(get(/databases/$(database)/documents/routes/$(incoming().dailyRouteId)).data.assignedUserId)'
    ),
    'Users daily route action must allow ZSM/ASM supervisors to select routes assigned to their subordinates'
  );
  assert.ok(
    dealersBlock.includes(
      'isSubordinateUid(getAfter(/databases/$(database)/documents/routes/$(incoming().routeId)).data.assignedUserId)'
    ) &&
      dealersBlock.includes(
        'isSubordinateUid(get(/databases/$(database)/documents/routes/$(incoming().routeId)).data.assignedUserId)'
      ),
    'Dealers create/update rules must allow ZSM/ASM supervisors to select routes assigned to their subordinates'
  );

  // 25. Telephonic Order purpose allowed on visits for all active users
  assert.ok(
    rules.includes("'Telephonic Order'"),
    'firestore.rules isValidVisit must allow Telephonic Order purpose'
  );

  // 26. ZSM and ASM supervisors can add/edit orders on subordinates' Completed visits
  assert.ok(
    visitsBlock.includes("isSupervisorUser()") &&
      visitsBlock.includes("isSubordinateUid(existing().ownerId)") &&
      visitsBlock.includes("existing().status == 'Completed'") &&
      visitsBlock.includes("incoming().status == 'Completed'"),
    'Visits update rule must allow ZSM/ASM supervisors to add or edit orders on subordinates Completed visits'
  );

  // 27. Invites and profiles with empty managerId (e.g. ADMIN, top-level ZSM, or unassigned field users) are permitted while self-assignment remains blocked
  assert.ok(
    rules.includes("(data.managerId == '' || data.managerId != selfUid)"),
    'isValidOptionalHierarchy must permit empty managerId when selfUid is empty (e.g. userInvites for ADMIN/ZSM) while preventing self-assignment'
  );

  // 28. Month-end free-tier Google Sheets archive settings validation on /settings/workspace
  assert.ok(
    rules.includes("'monthlyArchiveEnabled', 'monthlyArchiveLastMonth'") &&
      rules.includes("'monthlyArchiveLastAt', 'monthlyArchiveLastSummary'") &&
      rules.includes('isOptionalIsoMonth(data.monthlyArchiveLastMonth)'),
    'firestore.rules must strictly validate monthlyArchive* fields on /settings/workspace'
  );
});

