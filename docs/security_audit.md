# Security & Privacy Audit — BloomGuard AI

**Scope:** Threat-model review and verification of Express API routes (`server.ts`), persistence (`src/server/store.ts`), authentication/RBAC (`src/middleware/auth.ts`), upload validation, WebSocket upgrade handling, Firestore security rules (`firestore.rules`), and frontend handling (`src/`).

---

## 1. Vulnerabilities Identified & Remediated

| Area | Finding Prior to Hardening | Remediation Implemented | Code Location |
|---|---|---|---|
| **Cross-User IDOR on Expert Cases** | Submitting another farmer's `observationId` in `POST /api/v1/expert-cases` mutated `expertStatus = 'awaiting_review'` on the victim's observation without verifying ownership. | Both `server.ts` (`POST /api/v1/expert-cases`) and `store.createExpertCase` verify `obs.userId === farmerUserId` and reject cross-user references with HTTP `403`. | `server.ts`, `src/server/store.ts` |
| **Cross-User References on Child Records** | `POST /api/v1/investigations`, `/follow-ups`, `/scouting-sessions`, `/sensors`, and `processObservationPipeline` allowed or silently detached foreign `plotId`/`observationId`. | All write endpoints now parse positive integers (`parsePositiveInt`) and verify `plot.userId === req.dbUser.id` and `obs.userId === req.dbUser.id`, returning HTTP `404`/`403` on foreign IDs. | `server.ts` |
| **Unvalidated Image Uploads & Silent Corruption** | Server accepted arbitrary MIME headers (e.g., `image/svg+xml`) and truncated data URLs via `.slice(0, 600_000)`. | Added `validateImagePayload()`: enforces strict allowlist (`image/jpeg`, `image/png`, `image/webp`), checks decoded payload size (`<= 5 MB`), and inspects **magic bytes** (`FF D8 FF`, `89 50 4E 47`, `52 49 46 46 ... 57 45 42 50`). Invalid/malformed uploads return HTTP `400` without silent truncation. | `server.ts` |
| **Route Parameter Validation** | Non-numeric `:id` params could pass `NaN` into store queries. | `parsePositiveInt()` enforces `Number.isInteger(n) && n > 0`, returning HTTP `400` on malformed IDs across observation, plot, farm, follow-up, investigation, scouting, and expert-case routes. | `server.ts` |
| **Pilot Telemetry Scoping** | `GET /api/v1/pilot-metrics` returned all users' raw rows to any authenticated session. | Non-staff callers now receive only their own `metrics` rows (`m.userId === req.dbUser.id`); staff (`agronomist`/`admin`) retain aggregate/review visibility. | `server.ts` |
| **Missing Privacy Deletion Controls** | Farmers could not delete uploaded observations or purge their field data. | Added `DELETE /api/v1/observations/:id` (owner-only with cascading case/queue cleanup) and `DELETE /api/v1/me/data` (purges farms, plots, plants, observations, scouting sessions, investigations, follow-ups, sensor readings, pilot metrics, and expert cases). Wired in `ScanWorkspace.tsx` and `FollowUpsAndKnowledge.tsx` with inline two-step confirmation. | `server.ts`, `src/server/store.ts`, `src/components/ScanWorkspace.tsx`, `src/components/FollowUpsAndKnowledge.tsx` |
| **Rate-Limiter Memory Growth** | In-memory `rateBuckets` map grew without pruning stale windows. | Added deterministic expired-bucket pruning when `rateBuckets.size > 2000`. | `server.ts` |
| **Community Geo Privacy & Locality Integrity** | `computeCommunityTrends` defaulted missing coordinates to Belagavi (`15.85, 74.5`), risking location misattribution. | Missing coordinates remain `null`; community aggregates require explicit `consentForCommunity === true`, aggregate across `>= 3` distinct farms per locality, strip all user/farm IDs, and round coordinates to 2 decimal places (~1.1 km jitter). | `server.ts`, `src/components/WeatherAndMaps.tsx` |

---

## 2. Authentication, RBAC & Transport Controls

- **Dual Auth (`src/middleware/auth.ts` / `server.ts`):**
  - Staff (`agronomist`, `admin`) require verified Firebase ID tokens (`adminAuth.verifyIdToken(token)`) and role records.
  - Farmer onboarding supports pseudonymous `X-BloomGuard-Client` session tokens scoped strictly to the `farmer` role; unauthenticated requests without either credential receive HTTP `401`.
- **RBAC Enforcement (`requireRole(['agronomist', 'admin'])`):**
  - Enforced on `/api/v1/expert-cases/:id/review`, `/api/v1/expert-cases/export.csv`, `/api/v1/active-learning`, `/api/v1/active-learning/:id/verify`, `/api/v1/models/toggle`, `/api/v1/models/plantdoc/train`, `/api/v1/models/plantdoc/pathogens/train`, and `/api/v1/flower-dataset/prepare`.
- **WebSocket Auth (`/ws/live`):** Upgrade handler verifies either a valid Firebase ID token or well-formed `clientId` (`^[a-zA-Z0-9_-]{8,80}$`) before accepting the socket, rejecting unauthorized upgrades with `401`.
- **No Exposed Secrets:** `GEMINI_API_KEY` stays server-side; `.env.example` contains variable names only.
- **CSV Injection Guard:** `/api/v1/expert-cases/export.csv` escapes formula-leading characters (`=`, `+`, `-`, `@`, `\t`, `\r`) via `csvEscape()`.
- **XSS / DOM Safety:** React JSX escapes dynamic strings cleanly; no `dangerouslySetInnerHTML` or `eval` patterns exist in `src/`.

---

## 3. Dependency Security Check (`bun audit`)

Running `bun audit` against `bun.lock` reports **5 transitive/build-tool advisories** (1 high in `@grpc/grpc-js` inside `firebase`/`firebase-admin` client transports, 1 moderate in `esbuild` <=0.24.2 nested under `drizzle-kit`, 2 moderate in `glob`/`minimatch` inside `vite-plugin-pwa` build tooling & `@firebase/eslint-plugin-security-rules`) and **0 advisories in Express server runtime handlers or React frontend code**. In production builds (`npm run build` + `NODE_ENV=production`), Vite/Workbox build-time tools do not run at request time.
