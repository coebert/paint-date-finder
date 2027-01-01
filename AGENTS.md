# Project rules

- Public-insert tables (event_submissions, event_recaps) are written without reading the row back and with a client-generated id — visitors may insert but not read them, and the reused id makes retries idempotent.
- Public event submissions go through `buildSubmissionPayload` before insert — it is the single gate for valid dates, times, event types and http(s) links.
- Flyer files are uploaded only through the `upload-flyer` function (signed-in, type sniffed, size-capped, per-user `uploads/<uid>/` prefix); storage write policies on flyer-images stay admin-only so visitors can never overwrite, delete or list files.
- `useEvents({ regionVenues })`: undefined means unfiltered, [] means no matching venues (empty result) — never pass undefined to mean "no local venues".
- Auth state callbacks stay synchronous; any Supabase call triggered by sign-in is deferred with setTimeout to avoid auth-client deadlocks.
- Automated event discovery only queues `event_submissions` that pass `supabase/functions/_shared/evidence.ts` (full verbatim excerpt in fetched page + exact day/month/year in that excerpt); it never publishes, merges or overwrites live events — publication goes through the admin-only `approve_submission` RPC, which needs a source link and an explicit date check.
- `events.verification_status` describes source evidence (source_confirmed / human_reviewed / needs_evidence / stale / unavailable / contradicted / quarantined) and `is_verified` means moderator-listed; jobs may change only the former, and removal is via reversible, logged `quarantine_event`, never delete.
- Every public event reader (calendar/detail hooks, OG image, alerts, sitemap) filters out `verification_status = 'quarantined'` explicitly — RLS alone doesn't hide them from signed-in admins browsing the public site.
- 3D (react-three) views render inside `WebGLGuard` so missing/lost WebGL shows a fallback instead of blanking the app.
- `ensure-admin` is read-only: admin status comes only from an existing `user_roles` grant for a verified auth user id; nothing is ever granted by email match — new admins are added manually by an existing admin.
- Public callers may read only `id, event_id, is_resolved` on `event_flags`; report text, reasons and suggested dates are read only through the admin-checked `get_admin_event_flags` RPC, so guests see markers but never report contents.
- `src/lib/privateRoutes.ts` is the single list of private routes: they emit `noindex,follow` (route-level via `PrivateRouteRobots`, so also while loading/signed out), are excluded from the sitemap, and are never disallowed in robots.txt — a blocked page can't show its noindex.
- Event JSON-LD is built only by `buildEventJsonLd` with an address from `resolveEventAddress` (verified structured event address, else one uniquely matched entry in `verifiedVenueAddresses.ts` with provenance, no conflicting postcode); no verified address means no Event schema, and the page shows that same address.
