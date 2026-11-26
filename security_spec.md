# BloomGuard AI Firestore Security Specification

## 1. Data Invariants
1. User profiles (`/users/{userId}`) are strictly private to the owner (`request.auth.uid == userId`) or verified admin; users cannot self-assign `agronomist` or `admin` roles.
2. Observations (`/users/{userId}/observations/{observationId}`) belong strictly to their parent user and cannot be read, listed, or modified by other farmers.
3. Expert cases (`/expert_cases/{caseId}`) are readable and creatable only by the owning farmer (`farmerUserId == request.auth.uid`) or verified admins/agronomists; farmers cannot self-approve `expert_reviewed` or `lab_confirmed` status, and terminal `lab_confirmed` states cannot be overwritten by non-admins.
4. Every write requires verified email (`request.auth.token.email_verified == true`), server timestamp (`request.time`), strict field allowlists (`hasAll`/`hasOnly`), and bounded string sizes.

## 2. Dirty Dozen Attack Payloads
1. Unauthenticated read on `/users/u1` -> `PERMISSION_DENIED`
2. Cross-user read on `/users/u2` by `u1` -> `PERMISSION_DENIED`
3. Privilege escalation on `/users/u1` setting `role: "admin"` -> `PERMISSION_DENIED`
4. Shadow field injection (`isVerified: true`) on `/users/u1` -> `PERMISSION_DENIED`
5. Oversized ID (`'a'.repeat(300)`) on `/users/u1/observations/{id}` -> `PERMISSION_DENIED`
6. Spoofed `userId` (`userId: "u2"`) in `/users/u1/observations/o1` -> `PERMISSION_DENIED`
7. Client-forged timestamp (`createdAt: new Date(0)`) instead of `request.time` -> `PERMISSION_DENIED`
8. Unverified email (`email_verified: false`) attempting admin access with admin email -> `PERMISSION_DENIED`
9. Farmer listing all `/expert_cases` without `farmerUserId == auth.uid` filter -> `PERMISSION_DENIED`
10. Farmer updating `expertLabel` or `labConfirmed: true` on `/expert_cases/c1` -> `PERMISSION_DENIED`
11. Mutating a `lab_confirmed` case as a non-admin farmer -> `PERMISSION_DENIED`
12. Deleting `/expert_cases/c1` as a farmer -> `PERMISSION_DENIED`
