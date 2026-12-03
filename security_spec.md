# Security Specification — Samiti Manager (`dhd.orsit.xyz`)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Only the domain-scoped document `/samiti_store/dhd_orsit_xyz` is accessible. Reads or writes to any other `docId` (including `state` or arbitrary IDs) or any other collection MUST fail with `PERMISSION_DENIED`.
2. **No Collection Scraping or Bulk Deletion**: `allow list` and `allow delete` on `/samiti_store/{docId}` MUST be `false`. Only single-document `get`, `create`, and `update` on `dhd_orsit_xyz` are permitted.
3. **Path Variable Hardening (`isValidId`)**: Document IDs must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
4. **Strict Top-Level Schema & Anti-Shadow-Field Guard**: Top-level keys MUST contain all required fields (`settings`, `members`, `payments`, `entries`, `users`, `license`) and ONLY allowlisted fields (`settings`, `members`, `payments`, `entries`, `users`, `license`, `updatedAt`). Ghost fields such as `isAdmin`, `bypass`, or `shadow` MUST fail.
5. **Nested Map & Volumetric Bounds**:
   - `settings` MUST be a map containing required strings (`heading`, `subheading`, `address`, `mobile`, `note`, `share_price`) within strict `.size()` bounds and allowlisted keys only.
   - `license` MUST be a map containing required typed fields (`expiry`, `days_left`, `expired`, `tampered`, `msg`) within strict `.size()` bounds and allowlisted keys only.
   - `members` (<= 5,000), `payments` (<= 20,000), `entries` (<= 20,000), and `users` (1..200) MUST be lists whose first element (when non-empty) is a map.
6. **Action-Based Update Integrity**: All updates MUST run `isValidSamitiStore(incoming())` AND restrict changed keys via `incoming().diff(existing()).affectedKeys().hasOnly(['settings', 'members', 'payments', 'entries', 'users', 'license', 'updatedAt'])`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read (`get`)**: Attempt `get(/samiti_store/state)` -> `PERMISSION_DENIED`.
2. **Cross-Tenant Write (`create`)**: Attempt `set(/samiti_store/other_domain, validPayload)` -> `PERMISSION_DENIED`.
3. **Collection Enumeration (`list`)**: Attempt `getDocs(collection(db, 'samiti_store'))` -> `PERMISSION_DENIED`.
4. **Document Deletion (`delete`)**: Attempt `deleteDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz'))` -> `PERMISSION_DENIED`.
5. **Other Collection Access**: Attempt `set(/admins/attacker, { isAdmin: true })` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Top-Level Field**: Attempt `set(/samiti_store/dhd_orsit_xyz, { ...valid, ghostField: true })` -> `PERMISSION_DENIED`.
7. **Shadow / Ghost Nested `settings` Field**: Attempt `set` with `settings: { ...validSettings, hacked: true }` -> `PERMISSION_DENIED`.
8. **Missing Required Top-Level Field**: Attempt `set` omitting `users` or `license` -> `PERMISSION_DENIED`.
9. **Empty `users` Array Lockout**: Attempt `update` with `users: []` -> `PERMISSION_DENIED`.
10. **Type Poisoning**: Attempt `update` with `members: "not-a-list"` or `license.days_left: "90"` -> `PERMISSION_DENIED`.
11. **Array Element Type Poisoning**: Attempt `update` with `members: ["string-instead-of-map"]` -> `PERMISSION_DENIED`.
12. **Denial-of-Wallet Oversized String**: Attempt `update` with `settings.heading` > 300 chars or `updatedAt` > 64 chars -> `PERMISSION_DENIED`.
