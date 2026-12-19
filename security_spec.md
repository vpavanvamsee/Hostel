# HostelLedger Security Specification

## 1. Core Data Invariants
1. **Master Gate Membership**: Every document inside `/hostels/{hostelId}/...` requires the caller to be a verified Google user (`request.auth.token.email_verified == true`) whose lowercase email exists in `/hostels/{hostelId}/members/{email}` with `isDeleted != true`.
2. **Role Hierarchy (Server-Enforced)**:
   - `admin`: full read/write on hostel settings, members, locked months, students, transactions, tasks, receipts, categories, events.
   - `write`: read all hostel records; create/update transactions (only in unlocked months), students, tasks, and receipts; cannot change settings, roles, locked months, or delete students/members.
   - `view`: strictly read-only across hostel records (and zero writes anywhere except nothing).
3. **Immutable Audit Logs**: `/hostels/{hostelId}/auditLogs/{logId}` is strictly append-only (`update` and `delete` always denied).
4. **PII Isolation**: `/userMemberships/{memberEmail}/hostels/{hostelId}` can only be read (`get`/`list`) by `request.auth.token.email.lower() == memberEmail` with `email_verified == true`.
5. **Temporal & Identity Integrity**: All `createdAt`/`updatedAt` timestamps must match `request.time`; `createdByUid` / `actorUid` / `uploadedByUid` must match `request.auth.uid`; `ownerUid` and `hostelId` are immutable.
6. **Zero Shadow Fields & Bounded Sizes**: Every entity validator enforces `hasAll` + `hasOnly`, strict string `.size()`, numeric positivity/range checks, and `isValidId()` regexes.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified email spoofing** (`email_verified: false` claiming `vamsee0408@gmail.com`) -> DENIED.
2. **Self-promotion to admin** (`view` or `write` user updating own `members/{email}` doc `role: 'admin'`) -> DENIED.
3. **Shadow field injection** (transaction create with extra field `isApproved: true`) -> DENIED by `hasOnly`.
4. **Identity spoofing on create** (transaction with `createdByUid: 'someone_else'`) -> DENIED.
5. **Write by `view` member** (creating transaction or task as `role: 'view'`) -> DENIED.
6. **Modifying locked month as `write` member** (updating/creating transaction in a month present in `hostel.lockedMonths`) -> DENIED.
7. **Mutating/deleting audit log** (`update` or `delete` on `auditLogs/{logId}`) -> DENIED.
8. **Reading another user's `userMemberships`** (`list` on `/userMemberships/other@gmail.com/hostels`) -> DENIED.
9. **ID poisoning** (1,500-char random document ID on `transactions/{txId}`) -> DENIED by `isValidId()`.
10. **Client timestamp forgery** (`createdAt` set to `2020-01-01T00:00:00Z` instead of `serverTimestamp()`) -> DENIED by `== request.time`.
11. **Oversized receipt upload** (`dataUrl` > 350 KB base64) -> DENIED by `.size() <= 350000`.
12. **Orphaned subcollection write** (creating transaction referencing non-existent `hostelId`) -> DENIED by Master Gate `exists`/`get`.
