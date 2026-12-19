# Kavach Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Zero-PII Storage**: No emails, phone numbers, card numbers, UPI PINs, or raw OTPs are persisted in any Firestore document.
2. **Owner-Isolated Check History (`/checks/{checkId}`)**: A check document can only be created, read, or deleted by the authenticated, email-verified user whose `uid` equals `request.auth.uid`.
3. **Invite-Bound Family Links (`/familyLinks/{linkId}`)**:
   - A member creates a link in `pending` state with `guardianUid == ""` and an uppercase alphanumeric `inviteCode`.
   - A guardian can only transition a `pending` link to `active` by binding `guardianUid == request.auth.uid` (cannot overwrite `memberUid` or `inviteCode`).
   - Either participant can transition an `active` link to `revoked` (terminal state; no further updates permitted).
4. **Verified-Link Family Alerts (`/familyAlerts/{alertId}`)**:
   - A `familyAlert` can only be created by the `memberUid` referencing an existing `familyLinks/{linkId}` whose `status == "active"` and whose `memberUid` and `guardianUid` match the alert.
   - Only the `guardianUid` can transition `acknowledged` from `false` to `true`.
5. **Temporal Integrity & Anti-Poisoning**: All `createdAt` / `updatedAt` timestamps must equal `request.time`, all document IDs must match `^[a-zA-Z0-9_-]{1,128}$`, and every string/array field enforces strict `.size()` caps.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Check Write**: Anonymous caller attempts `create` on `/checks/chk_1` -> **DENIED**.
2. **Identity Spoofing on Check**: User A attempts `create` on `/checks/chk_2` with `uid: "userB"` -> **DENIED**.
3. **Shadow Field Injection**: User A attempts `create` on `/users/userA` with extra `isAdmin: true` -> **DENIED**.
4. **Oversized Document ID Poisoning**: User A attempts `create` on `/checks/<500-char-id>` -> **DENIED** (`isValidId` rejects `> 128`).
5. **Blanket List Scraping**: User A queries `/checks` without `where("uid", "==", "userA")` -> **DENIED** (`allow list` requires `resource.data.uid == request.auth.uid`).
6. **Client Timestamp Forgery**: User A attempts `create` on `/checks/chk_3` with backdated `createdAt` -> **DENIED** (`createdAt == request.time`).
7. **Orphaned Family Alert**: User A creates `/familyAlerts/alert_1` referencing a non-existent `linkId` -> **DENIED** (`exists` / `get` check fails).
8. **Revoked Link Alert Bypass**: User A creates `/familyAlerts/alert_2` referencing a `familyLinks` doc with `status: "revoked"` -> **DENIED**.
9. **Unauthorized Guardian Hijack**: User C attempts `update` on an `active` `familyLinks` doc to swap `guardianUid` -> **DENIED** (must be `pending -> active`).
10. **Terminal State Resurrection**: Member tries to `update` a `revoked` `familyLinks` doc back to `active` -> **DENIED**.
11. **Member Self-Acknowledge Alert**: Member tries to `update` `/familyAlerts/alert_1` setting `acknowledged: true` -> **DENIED** (only `guardianUid` may acknowledge).
12. **Unbounded Array / String DoS**: User A attempts `create` on `/checks/chk_4` with `redFlags` of 50 items or `explanation` of 10,000 chars -> **DENIED**.
