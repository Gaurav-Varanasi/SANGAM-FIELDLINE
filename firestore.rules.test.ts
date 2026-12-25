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

  // 2. Employee ID password-only auth gate (blocks Google & personal email login)
  assert.ok(rules.includes('function isPasswordAuth()'));
  assert.ok(rules.includes("request.auth.token.firebase.sign_in_provider == 'password'"));
  assert.ok(rules.includes("@emp\\\\.sangamfieldline\\\\.app$"));

  // 3. Role self-escalation prevention & no unauthorized self-registration or client Admin bootstrap
  assert.ok(rules.includes('incoming().role == existing().role'));
  assert.ok(rules.includes('allow create: if false;'));

  // 4. No blanket allow list: if isSignedIn()
  assert.ok(!/allow\s+(read|list)\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rules));

  // 5. Relational existsAfter checks for HQ -> Route -> Dealer -> Visit / FollowUp
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/hqs/$(incoming().hqId))'));
  assert.ok(
    rules.includes('existsAfter(/databases/$(database)/documents/routes/$(incoming().routeId))') ||
      rules.includes('existsAfter(/databases/$(database)/documents/routes/$(data.routeId))')
  );
  assert.ok(
    rules.includes('existsAfter(/databases/$(database)/documents/dealers/$(incoming().dealerId))') ||
      rules.includes('existsAfter(/databases/$(database)/documents/dealers/$(data.dealerId))')
  );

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

  // 13. User blocking & admin-only user provisioning enforcement
  assert.ok(rules.includes('function isActiveUser()'));
  assert.ok(rules.includes("data.status != 'blocked'"));
  assert.ok(rules.includes('function isValidUserInvite(data, inviteId)'));
  assert.ok(rules.includes('match /userInvites/{inviteId}'));
  assert.ok(rules.includes('allow list: if isAdmin();'));
  assert.ok(rules.includes('function isValidAuthConfig(data)'));
  assert.ok(rules.includes('match /system/{configId}'));
  const usersBlock = rules.slice(
    rules.indexOf('match /users/{userId}'),
    rules.indexOf('match /userInvites/{inviteId}')
  );
  assert.ok(
    usersBlock.includes("'displayName', 'contactEmail', 'mobile', 'updatedAt'") &&
      usersBlock.includes("'lastKnownLat', 'lastKnownLng', 'lastKnownAccuracyMeters'") &&
      usersBlock.includes("'dailyRouteDate', 'dailyRouteId', 'dailyRouteName', 'updatedAt'") &&
      !usersBlock.includes("'hqId', 'hqName', 'assignedRouteIds'") &&
      !usersBlock.includes("'status', 'updatedAt'"),
    'Self-update hasOnly in /users/{userId} must only allow displayName/contactEmail/mobile, lastKnown GPS, or dailyRoute fields plus updatedAt'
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
    usersBlock.includes('isAdmin() &&\n            isValidRole(incoming().role)') &&
      usersBlock.includes('!isProtectedPrimaryAdmin(userId)') &&
      usersBlock.includes('request.auth.uid != userId'),
    'Users collection must allow verified Admins to create/manage all valid roles (including ADMIN) while protecting self and primaryAdminUid'
  );

  const invitesBlock = rules.slice(
    rules.indexOf('match /userInvites/{inviteId}'),
    rules.indexOf('match /hqs/{hqId}')
  );
  assert.ok(
    invitesBlock.includes('isValidRole(incoming().role)'),
    'User invites must allow verified Admins to assign valid roles (MR, ASM, ZSM, ADMIN)'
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
  assert.ok(dealersBlock.includes('allow create: if isValidId(dealerId) &&') && dealersBlock.includes('canCreateDealer()'));
  assert.ok(dealersBlock.includes('allow update: if isValidId(dealerId) &&') && dealersBlock.includes('canUpdateDealer()'));
  assert.ok(rules.includes("data.routeId == ''"));
  assert.ok(
    rules.includes("('assignedUserId' in rt && rt.assignedUserId == request.auth.uid)") &&
      rules.includes('function canCreateDealer()') &&
      rules.includes('function canUpdateDealer()')
  );
  assert.ok(
    rules.includes(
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
  assert.ok(rules.includes("'productIds'") && dealersBlock.includes('canUpdateDealer()'));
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
      visitsBlock.includes('canCreateVisit()') &&
      rules.includes('function canFieldUserCreateVisitOnDealer(data, dlr, selfDoc)'),
    'Visits must allow supervisors to list and schedule visits for self and verified subordinates on accessible dealers/routes'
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
    rules.includes('function isAccessibleRouteData(rt)') &&
      rules.includes("('assignedUserId' in rt && isSubordinateUid(rt.assignedUserId))") &&
      rules.includes('function canFieldUserCreateDealerOnRoute(data, selfDoc)') &&
      dealersBlock.includes('canCreateDealer()') &&
      dealersBlock.includes('canUpdateDealer()'),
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

  // 29. Dealer create/update rules guard supervisorIds list type, separate pure-static isValidDealer from single-fetch RBAC, and allow route-matched hqId even if HQ was later deleted
  assert.ok(
    rules.includes('target.supervisorIds is list'),
    'isSubordinateUserDoc must guard supervisorIds is list before membership check'
  );
  assert.ok(
    rules.includes('function isHqValidForDealer(data, rt, selfDoc, admin)') &&
      rules.includes('function canNonRootCreateDealer(data)') &&
      rules.includes('function canNonRootUpdateDealer(data, prev)'),
    'canCreateDealer/canUpdateDealer must short-circuit admin and self ownership via lazy helper functions with no eager let DB reads'
  );
  assert.ok(
    rules.includes("(rt != null && 'hqId' in rt && rt.hqId == data.hqId)"),
    'Dealers create/update rules must allow route-matched hqId even if an admin later removed the parent HQ document'
  );

  // 30. Route-mapped dealer read/edit access for ZSM, ASM, and route owners regardless of stale dealer ownerId or beat
  assert.ok(
    rules.includes('function isAccessibleRouteId(routeId)') &&
      rules.includes('function canUpdateDealer()') &&
      dealersBlock.includes('canUpdateDealer()') &&
      dealersBlock.includes("('routeId' in existing() && isAccessibleRouteId(existing().routeId))") &&
      dealersBlock.includes("('routeId' in resource.data && isAccessibleRouteId(resource.data.routeId))"),
    'Dealers get, list, and update rules must allow access to dealers on routes mapped to self or subordinates'
  );

  // 31. Employee ID + mobile number validation and immutable one-time primary Admin bootstrap lock
  const systemBlock = rules.slice(
    rules.indexOf('match /system/{configId}'),
    rules.indexOf('match /users/{userId}')
  );
  assert.ok(
    rules.includes('function isValidEmployeeIdValue(val)') &&
      rules.includes('function isValidOptionalContactEmail(val)') &&
      rules.includes("'uid', 'employeeId', 'mobile', 'contactEmail', 'displayName'") &&
      rules.includes("data.mobile is string && data.mobile.size() <= 20") &&
      rules.includes("val.matches('^[^ @]+@[^ @]+\\\\.[^ @]+$')"),
    'UserProfile rules must validate employeeId, mobile, and optional contactEmail fields'
  );
  assert.ok(
    systemBlock.includes("configId == 'authConfig'") &&
      systemBlock.includes('allow list: if false;') &&
      systemBlock.includes('allow create: if false;') &&
      systemBlock.includes('allow update: if false;') &&
      systemBlock.includes('allow delete: if false;'),
    '/system/authConfig must be read-only with client bootstrap permanently locked'
  );

  // 32. Self-profile contactEmail/mobile updates allowed without allowing self-modification of employeeId/role/status
  assert.ok(
    usersBlock.includes("'displayName', 'contactEmail', 'mobile', 'updatedAt'") &&
      !usersBlock.includes("'displayName', 'employeeId'"),
    'Users can update their own contactEmail and mobile profile data without escalating employeeId, role, or status'
  );

  // 33. Admin-only ownership transfer and legacy user field patch helpers are strictly bounded and admin-gated
  assert.ok(
    rules.includes('function isAdminOwnershipTransfer()') &&
      rules.includes("incoming().diff(existing()).affectedKeys().hasOnly(['ownerId', 'updatedAt'])") &&
      rules.includes('function isValidAdminUserFieldPatch(userId)'),
    'Admin ownership migration and legacy user field patches must remain strictly admin-only and field-bounded'
  );

  // 34. Non-PII /employeeLogins/{employeeId} lookup prevents enumeration (allow list: if false) and restricts writes to Admin
  const dirBlock = rules.slice(
    rules.indexOf('match /employeeLogins/{employeeId}'),
    rules.indexOf('match /users/{userId}')
  );
  assert.ok(
    dirBlock.includes('allow get: if isValidEmployeeIdValue(employeeId);') &&
      dirBlock.includes('allow list: if false;') &&
      dirBlock.includes('allow create, update: if isAdmin() &&') &&
      dirBlock.includes('isValidEmployeeLoginDirectory(incoming(), employeeId)'),
    '/employeeLogins/{employeeId} must forbid listing and restrict writes to verified Admins only'
  );

  // 35. Database-verified Google Admin sign-in (with email_verified == true) and Admin-only role management with primaryAdminUid/self lock
  assert.ok(
    rules.includes('function isVerifiedGoogleAuth()') &&
      rules.includes("request.auth.token.firebase.sign_in_provider == 'google.com'") &&
      rules.includes('request.auth.token.email_verified == true') &&
      rules.includes('function isDatabaseVerifiedGoogleAdmin()') &&
      rules.includes('function isProtectedPrimaryAdmin(userId)') &&
      usersBlock.includes('isAdmin() &&\n            isValidRole(incoming().role)') &&
      usersBlock.includes('request.auth.uid != userId && !isProtectedPrimaryAdmin(userId)'),
    'Google login must require email_verified + database Admin verification, and only verified Admins may assign/edit ADMIN role while protecting self and primaryAdminUid'
  );
  // 36. Low-read ZSM/ASM dealer create & edit hardening (lazy route-first helpers with zero eager let DB reads keep ZSM/ASM writes strictly under Firestore 10-call limits)
  assert.ok(
    rules.includes('function getUserDataOrNull(uid)') &&
      rules.includes('function getRouteDataOrNull(routeId)') &&
      rules.includes('function isDirectReportOfSelf(uid)') &&
      rules.includes('function canFieldUserCreateDealerOnRoute(data, selfDoc)') &&
      rules.includes('function canFieldUserUpdateDealerOnRoute(data, prev, selfDoc)') &&
      rules.includes("rt.assignedUserId == data.ownerId &&\n            isSubordinateUid(data.ownerId)") &&
      rules.includes("let sameRoute = 'routeId' in prev && prev.routeId != '' && prev.routeId == data.routeId;") &&
      dealersBlock.includes("(!('createdAt' in existing()) || incoming().createdAt == existing().createdAt)"),
    'Rules must use lazy short-circuiting route-first helpers so ZSM/ASM dealer writes stay strictly under Firestore 10-call limits'
  );

  // 37. Legacy-safe changed-field dealer update validator (validates every modified field and forbids createdAt/shadow-key mutation without rejecting untouched legacy fields)
  assert.ok(
    rules.includes('function isValidDealerFieldUpdate(data, prev)') &&
      rules.includes("!('createdAt' in changed)") &&
      dealersBlock.includes('isValidDealerFieldUpdate(incoming(), existing())'),
    'Dealers update rule must validate changed fields via isValidDealerFieldUpdate so edits on older dealer records never fail on untouched legacy fields'
  );

  // 38. Bulk & single visit creation for self and subordinates via lazy low-read canCreateVisit() helper
  assert.ok(
    rules.includes('function getDealerDataOrNull(dealerId)') &&
      rules.includes('function canCreateVisit()') &&
      rules.includes('function canFieldUserCreateVisitOnDealer(data, dlr, selfDoc)') &&
      visitsBlock.includes('canCreateVisit()'),
    'Visits create rule must use lazy low-read canCreateVisit() so bulk and single visit assignments for self and subordinates stay under Firestore read limits'
  );

  // 39. Low-read route-first visit & follow-up batch creation plus dealer productIds-only update fast-path
  const followUpsBlock = rules.slice(
    rules.indexOf('match /followUps/{followUpId}'),
    rules.indexOf('match /settings/{settingId}')
  );
  const validFollowUpBlock = rules.slice(
    rules.indexOf('function isValidFollowUp(data)'),
    rules.indexOf('function isValidWorkspaceSettings(data)')
  );
  assert.ok(
    rules.includes('function isRouteAccessibleForTarget(routeId, verifiedSubUid)') &&
      rules.includes("data.diff(prev).affectedKeys().hasOnly(['productIds', 'updatedAt'])") &&
      rules.includes('function canCreateFollowUp()') &&
      followUpsBlock.includes('canCreateFollowUp()') &&
      !validFollowUpBlock.includes('isAdmin()') &&
      !validFollowUpBlock.includes('isSubordinateUid('),
    'Visit+productIds+followUp batch writes must use route-first short-circuiting, productIds fast-path, and pure-static isValidFollowUp with canCreateFollowUp()'
  );

  // 40. Order dispatchStatus validation & owner/supervisor/admin update path on non-cancelled orders
  assert.ok(
    rules.includes('function isValidVisitDispatchStatusUpdate(data, prev)') &&
      rules.includes("data.dispatchStatus in ['Pending', 'Packed', 'Dispatched', 'Delivered', 'Hold']") &&
      visitsBlock.includes('isValidVisitDispatchStatusUpdate(incoming(), existing())') &&
      visitsBlock.includes("existing().status != 'Cancelled'"),
    'Visits rules must validate dispatchStatus enum and allow owner/supervisor/admin updates on non-cancelled orders'
  );

  // 41. Legacy-safe changed-field visit completion validator & subordinate-first read ordering on complete-visit batches
  const fieldUpdateDealerFn = rules.slice(
    rules.indexOf('function canFieldUserUpdateDealer(data, prev, selfDoc)'),
    rules.indexOf('function canFieldUserUpdateDealerOnRoute(data, prev, selfDoc)')
  );
  const fieldCreateFollowUpFn = rules.slice(
    rules.indexOf('function canFieldUserCreateFollowUpOnDealer(data, dlr, selfDoc)'),
    rules.indexOf('function canFieldUserCreateFollowUp(data, selfDoc)')
  );
  assert.ok(
    rules.includes('function isValidVisitCompleteFieldUpdate(data, prev)') &&
      visitsBlock.includes('isValidVisitCompleteFieldUpdate(incoming(), existing())') &&
      fieldUpdateDealerFn.indexOf("('ownerId' in prev && prev.ownerId != request.auth.uid && isSubordinateUid(prev.ownerId))") > -1 &&
      fieldUpdateDealerFn.indexOf("('ownerId' in prev && prev.ownerId != request.auth.uid && isSubordinateUid(prev.ownerId))") <
        fieldUpdateDealerFn.indexOf("('routeId' in prev && prev.routeId != '' && isAccessibleRouteId(prev.routeId))") &&
      fieldCreateFollowUpFn.indexOf("('ownerId' in dlr && dlr.ownerId != request.auth.uid && isSubordinateUid(dlr.ownerId))") > -1 &&
      fieldCreateFollowUpFn.indexOf("('ownerId' in dlr && dlr.ownerId != request.auth.uid && isSubordinateUid(dlr.ownerId))") <
        fieldCreateFollowUpFn.indexOf("('routeId' in dlr && dlr.routeId != '' && isRouteAccessibleForTarget(dlr.routeId, ''))"),
    'Visit completion must validate changed fields via isValidVisitCompleteFieldUpdate and check direct subordinate ownership before route lookups'
  );

  // 42. Real-time order notifications are strictly validated, scoped to recipients/admins, and only allow read-status updates
  const notificationsBlock = rules.slice(
    rules.indexOf('match /notifications/{notificationId}')
  );
  assert.ok(
    rules.includes('function isValidOrderNotification(data)') &&
      rules.includes('function isSupervisorRecipientOfSelf(recipientUid)') &&
      rules.includes('function canCreateOrderNotification(data)') &&
      notificationsBlock.includes('resource.data.recipientUid == request.auth.uid ||') &&
      notificationsBlock.includes('isValidOrderNotification(incoming())') &&
      notificationsBlock.includes('incoming().read == false') &&
      notificationsBlock.includes("affectedKeys().hasOnly(['read', 'readAtIso', 'updatedAt'])") &&
      rules.includes('data.actorUid == request.auth.uid'),
    'Notifications collection must validate schema, bind actorUid to caller, scope reads to recipient/admin, and restrict updates to read state'
  );
});




