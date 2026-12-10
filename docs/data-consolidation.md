# Data consolidation
Goal: one best available evidence set per player/war, shared metric definitions; no UI redesign, data loss, permission changes or paid services.

1. Shared combat evidence: merge stored local war snapshots, external war stats and legacy attacks. Prefer confirmed local corrections, fill missing details, retain unknown participation. First migration: personal dashboard, profile archive and opponent endpoint. Pending: canonical war identity across timestamp formats, partial snapshots, conflicting source completeness and consistent coverage metadata.
2. Shared descriptive metrics: same scope, time range and format => same results. Separate observed metrics from weighted prediction models. Define perfect-war unused attacks and missing evidence explicitly.
3. Migrate all consumers: overview, member cards, profiles, scouting, reports, management, CW/CWL planning and predictions. Preserve historical forecast cutoff (no future leakage). Reuse cached opponent evidence only for relevant lineups; no background opponent refresh.
4. Batch database reads for opponent lineups, reuse frontend data by version/session, lazy load large payloads, avoid redundant writes. Preserve authentication and access boundaries.
5. Consolidate raid, clan games and activity metrics.
6. Remove superseded code only after parity tests; document data flow.

Release gates: regression tests for duplicate and partial data, zero attacks versus unknown, identical filtered statistics across views, first login, role boundaries and forecast cutoff. Compare actual production D1 rows read/written, worker CPU and request usage before/after; Free plan is a target, not a verified guarantee. No destructive migration. Keep production unchanged until tests and release approval.

## Final verification (developer-owned, not delegated to clan admin)
Before release, run full unit and browser suites, plus integration fixtures through database reads, API response and rendered views. Compare identical player/clan/period/format filters against independently calculated expected values, including local-only, archive-only, overlapping, partial, missing and stale records; zero attacks and perfect wars; first login; opponent lineup access; historical forecast cutoff. Check each consumer, not merely the common helper. Validate current production data read-only if authorized access is available; never copy private production records into public preview or logs. Record expected vs actual values, source coverage, and any unverified paths. Do not claim real-data parity or Free-plan compliance without actual evidence. Keep release blocked for failed tests or unexplained discrepancies.

Progress: opponent requests now use batches of at most two players, sharing one local war history read per batch. For 15 players this reduces local history scans from 15 to 8, not necessarily total D1 reads by the same proportion. Remaining: broader data-selection parity, event metrics, cache and query optimization, cleanup, final verification.

## Deferred production-data validation (owner at PC)
- [ ] With Simon, obtain authorized read-only access to production D1 (coc-stats) and Workers usage metrics.
- [ ] Export only required statistical tables into the isolated preview database (coc-stats-preview), replacing synthetic demo data after backing up or confirming it can be regenerated; exclude session/auth tables, login events, private notes, village exports and secrets. Review nested JSON for sensitive fields. Never commit production data or upload it as a CI artifact.
- [ ] Verify distinct database binding and restricted access before import; explicitly confirm the target is coc-stats-preview, never coc-stats. Disable demo seeding and use the real clan tag. Disable cron, external collection and production credentials in the validation environment.
- [ ] Run identical filter comparisons across API, reports, player profiles, management, forecasts and raid/games views against independent calculations on the fixed snapshot. Record coverage and discrepancies, not raw private records.
- [ ] Inspect actual D1/Workers usage and estimate incremental resource costs; refresh or remove the preview snapshot as needed; retain synthetic fixtures in automated tests only.
- [ ] Production release only after successful verification and explicit owner approval. Continue synthetic tests and code review meanwhile.
