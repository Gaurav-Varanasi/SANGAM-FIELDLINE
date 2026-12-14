# Fieldline Firestore Security Specification

## 1. Data Invariants

1. **Identity & Email Verification**: Every read and write across `/users`, `/hqs`, `/routes`, `/dealers`, `/visits`, and `/followUps` requires an authenticated user with `request.auth.token.email_verified == true`.
2. **PII Isolation & Zero Blanket Reads**: User profiles (`/users/{userId}`) and dealer contacts (`/dealers/{dealerId}`) are strictly readable only by their owner (`uid == request.auth.uid` / `ownerId == request.auth.uid`) or a verified admin (`Gaurav.vns90@gmail.com`). No `allow list: if isSignedIn();` rules exist.
3. **Privilege Escalation Prevention**: Users creating `/users/{userId}` can only assign `role: 'rep'` (unless verified admin). Non-admin users can never mutate `role`, `uid`, or `createdAt`.
4. **Relational Integrity (HQ -> Route -> Dealer -> Visit / FollowUp)**:
   - A `Route` cannot be created unless its referenced `hqId` exists (`existsAfter`).
   - A `Dealer` cannot be created unless its referenced `routeId` and `hqId` exist (`existsAfter`).
   - A `Visit` cannot be created unless its referenced `dealerId`, `routeId`, and `hqId` exist (`existsAfter`).
   - A `FollowUp` cannot be created unless its referenced `dealerId` exists (`existsAfter`).
5. **Action-Based Updates & Terminal State Locking**:
   - Every update checks `isValid[Entity](incoming())`, verifies immutable fields (`ownerId`, `createdAt`), requires `incoming().updatedAt == request.time`, and constrains changed keys via `affectedKeys().hasOnly(...)`.
   - Once a `Visit` reaches a terminal status (`Completed` or `Cancelled`), standard reps cannot mutate it; only a verified admin can reopen or correct it.
6. **Path & Size Hardening**: All document IDs on single-document operations pass `isValidId()`, every string checks `.size()`, and `assignedRouteIds` is bounded to `<= 20` items with string element checking.
7. **User Blocking & Pre-Registration Invites**:
   - Admin can pre-register users by lowercase email in `/userInvites/{inviteId}` (keyed deterministically by `emailToInviteId(email)`) with assigned `role`, `hqId`, and `status` (`active` or `blocked`).
   - A blocked user (`users/{uid}.status == 'blocked'`, or an unregistered user with a `blocked` invite) is denied read/write access across all operational collections (`/hqs`, `/routes`, `/dealers`, `/visits`, `/followUps`, `/settings`) and cannot mutate their own profile.
   - Blocked managers lose `isAdmin()` privileges immediately via `isManagerRole()`.
   - Non-admin users can only `get` their own deterministic invite document (`inviteId == emailToInviteId(request.auth.token.email)`) and cannot `list` or write `/userInvites`.
8. **Immutable Admin Audit Log (`/adminAuditLogs/{logId}`)**:
   - Only verified, non-blocked admins (`isAdmin()`) can read or append entries to `/adminAuditLogs/{logId}`.
   - `actorUid` must equal `request.auth.uid`, `createdAt == request.time`, and `changes` is bounded to `<= 15` strings (`<= 200` chars each).
   - Updates and deletes are unconditionally denied (`allow update, delete: if false;`), making the audit trail strictly append-only.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Collection | Malicious Payload / Condition | Expected Result |
|---|---------------|------------|-------------------------------|-----------------|
| 1 | Shadow Field Injection | `/visits/{visitId}` | Valid visit create + `{ "isApproved": true }` | `PERMISSION_DENIED` (`hasOnly` rejects ghost key) |
| 2 | Role Self-Escalation | `/users/{uid}` | Non-admin creates profile with `{ "role": "manager" }` | `PERMISSION_DENIED` (`role == 'rep'` enforced) |
| 3 | Identity Spoofing | `/dealers/{dealerId}` | Rep A creates dealer with `{ "ownerId": "rep-b-uid" }` | `PERMISSION_DENIED` (`ownerId == request.auth.uid`) |
| 4 | Unverified Email Admin Spoof | `/users/{otherUid}` | Token has `email: "Gaurav.vns90@gmail.com"`, `email_verified: false` | `PERMISSION_DENIED` (`email_verified == true` required) |
| 5 | PII Cross-User Read | `/users/{otherUid}` | Rep A sends `get` on Rep B's profile | `PERMISSION_DENIED` (Owner/Admin only) |
| 6 | Blanket Collection Scrape | `/dealers` | Rep A runs `list` without `where('ownerId', '==', uid)` | `PERMISSION_DENIED` (`resource.data.ownerId == uid`) |
| 7 | Orphaned Route Write | `/routes/{routeId}` | Create route with non-existent `hqId: "hq-ghost"` | `PERMISSION_DENIED` (`existsAfter` check fails) |
| 8 | Terminal Visit Tampering | `/visits/{visitId}` | Rep updates `orderValue` on a `Completed` visit | `PERMISSION_DENIED` (Terminal state locked) |
| 9 | Value Poisoning (Oversized Note) | `/visits/{visitId}` | Update `notes` with 5,000-character string | `PERMISSION_DENIED` (`notes.size() <= 2000`) |
| 10 | Immutable Timestamp Spoof | `/hqs/{hqId}` | Update `createdAt` or set `updatedAt` to client timestamp | `PERMISSION_DENIED` (`updatedAt == request.time` & `createdAt` immutable) |
| 11 | Document ID Poisoning | `/hqs/{hqId}` | Write with invalid/oversized ID `"../../bad!id"` | `PERMISSION_DENIED` (`isValidId` regex/length guard) |
| 12 | Unbounded Array Exhaustion | `/users/{uid}` | Set `assignedRouteIds` to 25 items or `[123]` | `PERMISSION_DENIED` (`size() <= 20` and element string check) |
| 13 | Non-Admin Settings Tampering | `/settings/workspace` | Non-admin rep updates `dailyVisitGoal` or sets out-of-range `dailyVisitGoal: 999` | `PERMISSION_DENIED` (`isAdmin()` and `int` range `1..50` enforced) |
| 14 | Malformed Dealer GPS Injection | `/dealers/{dealerId}` | Write `latitude: 120` without `longitude`, or out-of-range coordinates (`latitude > 90`, `longitude > 180`) | `PERMISSION_DENIED` (`isValidOptionalGps` enforces paired coordinates within `-90..90` and `-180..180`) |
| 15 | Blocked User Data Access | `/dealers/{dealerId}` | User with `users/{uid}.status == 'blocked'` reads or writes dealers/visits | `PERMISSION_DENIED` (`isActiveUser()` blocks access) |
| 16 | Self-Unblock / Pre-Block Bypass | `/users/{uid}` | Blocked user updates `status: 'active'`, or pre-blocked invitee creates profile with `status: 'active'` | `PERMISSION_DENIED` (`status` excluded from self-update `hasOnly` and create must match invite `status`) |
| 17 | Unauthorized Invite Scrape / Write | `/userInvites/{inviteId}` | Non-admin lists `/userInvites` or creates an invite to grant themselves `manager` role | `PERMISSION_DENIED` (`list`/write are strictly `isAdmin()`) |
| 18 | Audit Log Tampering / Spoofing | `/adminAuditLogs/{logId}` | Non-admin reads/writes audit logs, or admin attempts `update`/`delete` on an existing audit entry | `PERMISSION_DENIED` (`isAdmin()` + `actorUid == request.auth.uid` + `allow update, delete: if false`) |
