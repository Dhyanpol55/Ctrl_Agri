# Security Summary

**Reviewed Files**: 22  
**Issues Resolved**: 7  

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-User Reference (IDOR) | `server.ts` / `src/server/store.ts` | 2245 / 881 | Submitting another farmer's `observationId` in `POST /api/v1/expert-cases` updated `expertStatus` on the victim's observation without verifying ownership; foreign `plotId`s on child writes were silently detached rather than rejected. | High | Fixed | Added ownership verification (`obs.userId === req.dbUser.id` / `plot.userId === req.dbUser.id`) across `/api/v1/expert-cases`, `/investigations`, `/follow-ups`, `/scouting-sessions`, and `/sensors`, plus `and(eq(..., id), eq(..., farmerUserId))` in `store.createExpertCase`. |
| Unvalidated Image Uploads & Silent Corruption | `server.ts` | 101 | Image ingestion accepted arbitrary MIME strings (including `image/svg+xml`) and truncated payloads at 600,000 characters, corrupting uploaded images. | High | Fixed | Implemented `validateImagePayload()` enforcing an explicit `image/jpeg`, `image/png`, `image/webp` MIME allowlist, 5 MB decoded limit, and binary magic-byte header verification, returning HTTP `400`/`413` on invalid files. |
| Missing Numeric ID Validation | `server.ts` | 77 | Route `:id` parameters passed directly into number conversion could yield `NaN` or negative values. | Medium | Fixed | Added `parsePositiveInt()` across observation, farm, plot, follow-up, investigation, scouting, and expert-case routes, returning HTTP `400` for non-positive integers. |
| Unscoped Telemetry Rows | `server.ts` | 2726 | `GET /api/v1/pilot-metrics` exposed raw metric records containing `userId`/`farmId` across users. | Medium | Fixed | Scoped returned raw `metrics` array to `m.userId === req.dbUser.id` unless caller holds `agronomist` or `admin` role. |
| Missing User Data Deletion | `server.ts` / `src/server/store.ts` | 1803 / 1126 | Farmers could not delete uploaded observations or erase their stored farm/field history. | Medium | Fixed | Added `DELETE /api/v1/observations/:id` (owner-only with cascading queue/case cleanup) and `DELETE /api/v1/me/data` wired to inline two-step confirmations in the UI. |
| Unbounded Rate-Limiter Map | `server.ts` | 171 | In-memory `rateBuckets` grew indefinitely over long server uptime. | Low | Fixed | Added periodic cleanup of expired windows whenever `rateBuckets.size > 1000`. |
| Unauthenticated WebSocket Upgrade & Missing Flower-Prep RBAC | `server.ts` | 2913 / 2563 | Ensured WebSocket upgrades require token or validated client session and staff dataset preparation enforces `agronomist`/`admin` roles. | Medium | Fixed | Enforced `requireRole(['agronomist', 'admin'])` on `POST /api/v1/flower-dataset/prepare` and token/`clientId` regex checks in `/ws/live` upgrade handler. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts`, `.env.example` | `GEMINI_API_KEY` and backend secrets stay strictly server-side in `process.env` and are never shipped in the client bundle. |
| Authentication & Role Checks | `server.ts`, `src/middleware/auth.ts` | Unauthenticated `/api/v1/*` requests return `401`; agronomist/admin workflows (`/review`, `/active-learning`, `/models/toggle`, `/export.csv`, `/flower-dataset/prepare`) enforce `requireRole(['agronomist', 'admin'])`. |
| Database Queries | `src/server/store.ts` | Uses Drizzle ORM parameterized queries (`eq`, `and`, `desc`) when connected to PostgreSQL, preventing SQL injection. |
| CSV Export Formula Escaping | `server.ts` | `csvEscape()` prefixes spreadsheet formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`) with `'` in `/api/v1/expert-cases/export.csv`. |
| XSS & DOM Rendering | `src/components/*.tsx` | All farmer notes, weather text, and AI fields render through escaped React JSX bindings without `dangerouslySetInnerHTML`. |
| Community Location Privacy | `server.ts` | Community trends aggregate only explicitly consented observations across `>= 3` distinct farms, strip user/farm identifiers, round coordinates to 2 decimals (~1.1 km), and keep missing coordinates `null`. |

---

## PoC Verification

### Cross-User Expert Case & Observation Ownership Check (IDOR)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership Check on Referenced Records |
| Impact | High |
| Affected File | `server.ts:2245-2254`, `src/server/store.ts:881-897` |
| Test Scenario | `POST /api/v1/expert-cases` sent by `sec_attacker` referencing `observationId` owned by `sec_owner`, plus `GET/DELETE /api/v1/observations/:id` and `GET/PATCH /api/v1/expert-cases/:id` from `sec_attacker`. |

#### How It Was Fixed
Both the Express route handler and persistence helper validate that the referenced observation belongs to the authenticated caller before linking or updating `expertStatus`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request from `sec_attacker` arrives at `POST /api/v1/expert-cases` (`server.ts:2240`) with `observationId: <owner_obs_id>`. | Enters authenticated handler |
| 2 | `parsePositiveInt(b.observationId)` validates integer format (`server.ts:2247`), fetches the observation (`server.ts:2249`), and checks `obs.userId !== req.dbUser!.id` (`server.ts:2251`). | Cross-user mismatch detected |
| 3 | Handler immediately returns HTTP `403` (`Cannot create an expert case for another farmer observation.`); `store.createExpertCase` also filters updates by `farmerUserId` (`src/server/store.ts:885, 895`). | **Blocked Safely (HTTP 403 Verified in Test #19)** |

#### Conclusion
**Fix Verified** - Cross-user observation/case/plot tampering is blocked with HTTP `403`/`404` before any database mutation executes.

---

### Malicious / Non-Image MIME Upload Rejection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unrestricted File Upload MIME Type |
| Impact | High |
| Affected File | `server.ts:83-163` |
| Test Scenario | `POST /api/v1/observations` submitted with `imageDataUrl: "data:image/svg+xml;base64,PHN2Zy8+"`. |

#### How It Was Fixed
`validateImagePayload()` enforces an explicit `image/jpeg`, `image/png`, `image/webp` MIME allowlist, decodes base64 safely up to 5 MB, and verifies magic-byte signatures (`hasValidImageMagicBytes`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/v1/observations` invokes `processObservationPipeline` -> `validateImagePayload(body, false)` (`server.ts:660`). | Payload parsed |
| 2 | `validateImagePayload` extracts `mimeType = "image/svg+xml"` (`server.ts:127`) and checks `ALLOWED_IMAGE_MIMES.has(mimeType)` (`server.ts:133`). | Allowlist rejects SVG |
| 3 | Server throws HTTP `400` (`Unsupported image MIME type (image/svg+xml). Only JPEG, PNG, and WebP images are permitted.`). | **Rejected Safely (HTTP 400 Verified in Test #19)** |

#### Conclusion
**Fix Verified** - Non-raster/scriptable uploads (`image/svg+xml`, malformed base64, or mismatched magic bytes) are rejected prior to storage or inference.

---

### Staff-Only RBAC Enforcement on Dataset Preparation & Model Controls

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Authorization Check |
| Impact | Medium |
| Affected File | `server.ts:2563-2566, 2348, 2379, 2568, 2202` |
| Test Scenario | Farmer session (`X-BloomGuard-Client`) invokes `POST /api/v1/flower-dataset/prepare`, `GET /api/v1/expert-cases/export.csv`, `POST /api/v1/models/toggle`, `GET /api/v1/active-learning`, and `POST /api/v1/expert-cases/:id/review`. |

#### How It Was Fixed
Every staff workflow endpoint chains `requireAuth` followed by `requireRole(['agronomist', 'admin'])`, blocking standard `farmer` accounts.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Farmer session hits `POST /api/v1/flower-dataset/prepare` (`server.ts:2563`). | `requireAuth` resolves `role: 'farmer'` |
| 2 | `requireRole(['agronomist', 'admin'])` checks `req.dbUser.role`. | Role denied |
| 3 | Request terminates immediately with HTTP `403` without touching disk manifests or model state. | **Blocked Safely (HTTP 403 Verified in Test #19)** |

#### Conclusion
**Fix Verified** - Farmer sessions cannot trigger dataset preparation, model availability toggles, active-learning verification, or CSV exports.
