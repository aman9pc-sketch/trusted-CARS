# AutoCare Connect Security Specification (Phase 0 TDD)

## 1. Core Data Invariants

1. **No Public Privilege Escalation**: Public registration (`users/{uid}`) may only assign `role == 'customer'`. Role promotion (`garage_partner`, `mechanic_staff`, `super_admin`) requires `isAdmin()` or verified partner/staff onboarding rules.
2. **PII Isolation**: `customer_profiles/{uid}` and `garages/{garageId}/private/{docId}` are strictly restricted to owner or verified Super Admin (`isAdmin()`).
3. **Approved-Only Public Marketplace**: Unauthenticated or customer reads on `garages` only return documents where `verificationStatus == 'Approved' && isDeleted == false`. Unapproved garages cannot receive bookings (`get(/garages/{id}).data.verificationStatus == 'Approved'`).
4. **Immutable Audit & History Collections**: `booking_status_history`, `estimate_approvals`, and `audit_logs` allow `create` only with `createdAt == request.time`, and forbid `update` and `delete`.
5. **Customer Approval Before Final Billing**: A garage cannot transition a booking to `Completed` or create an `invoices` record unless `estimates` / `revisedEstimateTotal` has customer approval (`Estimate Awaiting Approval` cannot be skipped to bill higher amounts).
6. **Commission Rate Integrity**: Garage partners cannot modify `commissionRate`, `commissionAmount`, or `verificationStatus`.
7. **Support Internal Notes Privacy**: `support_messages` with `isInternalNote == true` are readable and writable ONLY by `isAdmin()`, never by customers.
8. **Verified-Booking-Only Reviews**: A `reviews` document (`rev_{bookingId}`) can only be created by the booking's `customerId` when the referenced `bookings/{bookingId}` has `status == 'Completed'`.
9. **Strict Server Timestamps & ID Hardening**: Every document ID path variable passes `isValidId()`, every string enforces `.size()` limits, and `createdAt == request.time` / `updatedAt == request.time` are enforced.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Self-Assigned Super Admin**: Customer attempts `create` on `/users/cust_1` with `{ role: 'super_admin' }` -> `PERMISSION_DENIED`.
2. **Ghost Field Injection on Booking**: Customer creates `/bookings/bk_1` with an extra `{ isFeeWaived: true }` field -> `PERMISSION_DENIED`.
3. **ID Poisoning**: Attacker writes `/vehicles/${'A'.repeat(200)}` -> `PERMISSION_DENIED`.
4. **Unverified Garage Booking**: Customer creates booking targeting a garage with `verificationStatus == 'Pending'` -> `PERMISSION_DENIED`.
5. **Cross-Customer PII Read**: Customer B calls `get(/customer_profiles/cust_A)` -> `PERMISSION_DENIED`.
6. **Partner Commission Tampering**: Garage partner updates `/bookings/bk_1` changing `commissionRate` from `10` to `0` -> `PERMISSION_DENIED`.
7. **Unverified Admin Email Spoof**: Token has `email == 'aman9pc@gmail.com'` and `email_verified == false` -> `PERMISSION_DENIED`.
8. **Customer Reading Internal Support Note**: Customer queries `/support_messages` including `isInternalNote == true` -> `PERMISSION_DENIED`.
9. **Fake Review Without Completed Booking**: Customer creates `/reviews/rev_bk_pending` where `bookings/bk_pending.status == 'Pending'` -> `PERMISSION_DENIED`.
10. **Blanket List Scraping**: Unauthenticated or customer attempts `list` on `/bookings` without matching `customerId == request.auth.uid` -> `PERMISSION_DENIED`.
11. **Terminal State Overwrite**: Garage partner attempts to mutate `/bookings/bk_done` after `status == 'Completed'` -> `PERMISSION_DENIED`.
12. **Client-Forged Timestamp**: Customer creates `/vehicles/v_1` with `createdAt: '2020-01-01T00:00:00Z'` instead of `request.time` -> `PERMISSION_DENIED`.
