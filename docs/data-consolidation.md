# Data consolidation
Goal: one best available evidence set per player/war, shared metric definitions; no UI redesign, data loss, permission changes or paid services.

1. Shared combat evidence: merge stored local war snapshots, external war stats and legacy attacks. Prefer confirmed local corrections, fill missing details, retain unknown participation. First migration: personal dashboard, profile archive and opponent endpoint. Canonical UTC identity and partial-source merge implemented; real-data identity and coverage audit remains pending.
2. Shared descriptive metrics: same scope, time range and format => same results. Separate observed metrics from weighted prediction models. Define perfect-war unused attacks and missing evidence explicitly.
3. Migrate all consumers: overview, member cards, profiles, scouting, reports, management, CW/CWL planning and predictions. Preserve historical forecast cutoff (no future leakage). Reuse cached opponent evidence only for relevant lineups; no background opponent refresh.
4. Batch database reads for opponent lineups, reuse frontend data by version/session, lazy load large payloads, avoid redundant writes. Preserve authentication and access boundaries.
5. Consolidate raid, clan games and activity metrics.
6. Remove superseded code only after parity tests; document data flow.

Release gates: regression tests for duplicate and partial data, zero attacks versus unknown, identical filtered statistics across views, first login, role boundaries and forecast cutoff. Compare actual production D1 rows read/written, worker CPU and request usage before/after; Free plan is a target, not a verified guarantee. No destructive migration. Keep production unchanged until tests and release approval.

## Final verification (developer-owned, not delegated to clan admin)
Before release, run full unit and browser suites, plus integration fixtures through database reads, API response and rendered views. Compare identical player/clan/period/format filters against independently calculated expected values, including local-only, archive-only, overlapping, partial, missing and stale records; zero attacks and perfect wars; first login; opponent lineup access; historical forecast cutoff. Check each consumer, not merely the common helper. Validate current production data read-only if authorized access is available; never copy private production records into public preview or logs. Record expected vs actual values, source coverage, and any unverified paths. Do not claim real-data parity or Free-plan compliance without actual evidence. Keep release blocked for failed tests or unexplained discrepancies.

Progress: opponent requests now use batches of at most two players, sharing one local war history read per batch. For 15 players this reduces local history scans from 15 to 8, not necessarily total D1 reads by the same proportion. Event metrics, cache changes and duplicate cleanup implemented on the test branch. Real-data parity and resource measurements remain pending.

## Deferred production-data validation (owner at PC)
- [ ] With Simon, obtain authorized read-only access to production D1 (coc-stats) and Workers usage metrics.
- [ ] Export only required statistical tables into the isolated preview database (coc-stats-preview), replacing synthetic demo data after backing up or confirming it can be regenerated; exclude session/auth tables, login events, private notes, village exports and secrets. Review nested JSON for sensitive fields. Never commit production data or upload it as a CI artifact.
- [ ] Verify distinct database binding and restricted access before import; explicitly confirm the target is coc-stats-preview, never coc-stats. Disable demo seeding and use the real clan tag. Disable cron, external collection and production credentials in the validation environment.
- [ ] Run identical filter comparisons across API, reports, player profiles, management, forecasts and raid/games views against independent calculations on the fixed snapshot. Record coverage and discrepancies, not raw private records.
- [ ] Inspect actual D1/Workers usage and estimate incremental resource costs; refresh or remove the preview snapshot as needed; retain synthetic fixtures in automated tests only.
- [ ] Production release only after successful verification and explicit owner approval. Continue synthetic tests and code review meanwhile.

## Sequential closure: 03 — Historical data delivery
- Sources: stored completed local wars, cached war-stats-v2 and legacy attacks. Shared combat-evidence.js normalizes UTC end dates and merges by player, both clan tags, war type and end timestamp; known attack order is the strongest attack identity. Unknown order uses matching signatures across sources. No fuzzy timestamp matching: differing actual end timestamps remain a potential duplicate to check on production data.
- Full player history, personal combat and opponent performance use storedCombatRows and combineCombatEvidence. Global archive feed reads cached current roster and relevant active opponents, including legacy observations; it does not fetch external data. Local snapshots are joined by consumers. Local corrections take precedence for overlapping attacks; complete participation metadata is selected together, never pieced together from partial records. Unconfirmed participation is null, not zero.
- Scope: compact shared feed is capped at 150 appearances per player and 730 days; opponent descriptive performance uses 90 days. Full profile history may cover more. Equal metrics require equal evidence coverage as well as equal filters. Archive refresh is bounded and cached; no guarantee of complete external history. Historical forecast cutoff excludes later observations.
- Verification: last confirmed full suite before the final two source changes: 304 tests and browser workflow 48644897597. Final regression workflow 48645364669 completed successfully, including browser regression. Point 03 technically closed; production validation remains pending. Production snapshot parity and timestamp/coverage audit remain release gates (points 09–11), not completed by synthetic tests.
- Work order: do not modify raid, games or activity logic until point 03 is closed. Then close 04 raid, 05 games, 06 activity, 07 redundant code, 08 documentation in order.

## Sequential closure: 04 — Clan capital raids
- Shared event-evidence.js validates unique member tags, nonnegative integer attack counts and exact agreement with the recorded weekend total. Invalid or incomplete evidence is unknown, not zero.
- raidTotals defines participants as members with at least one attack; attack allowance includes recorded unlocked bonus attacks only. Zero-attack rows do not inflate participant allowance. Overview, detail view, live task list and worker participation summary use this definition. Individual player evidence is shared by profile, member dashboard and member-value calculation.
- Historical participation denominator is the recorded UTC start-day roster, not today's roster; external participants are separate. Individual profile eligibility requires a recorded membership day. Member-value grace/inactivity policy is a separate scoring decision to review in point 06. Average weekend rates weight known weekends equally, not by player count.
- District attack statistics are only shown when the observed hit count matches the member's recorded attack count and hit values are valid. Missing hit logs are not zero performance. Gold and district totals remain recorded API observations.
- Regression workflow 48645983519 passed (including cross-view zero-attack/bonus allowance test and browser regression). Final district-log regression workflow 48646282512 passed, including browser regression. Point 04 technically closed. Real snapshot verification remains deferred to point 10.

## Sequential closure: 05 — Clan games
- Source: Games Champion lifetime achievement, not an official clan score. Collector polls due players every six hours idle and 30 minutes during detected seasons, with batches of 20. Season starts at first observed increase and closes after 36 hours without observed increase. A same-month restart preserves original season start. Closure invalidates cached games responses even without new player readings.
- Only nonnegative safe integer counters are accepted. Preserve original baseline even if a later counter decreases; invalid negative deltas are unknown. Late first readings omit earlier points. A zero delta establishes historical nonparticipation only with a pre-start baseline and a reading at or after the recorded end.
- Shared gameObservation and gameTotals supply detail, overview, task list and profile/management calculations. Reward thresholds centralized; invalid totals do not display fabricated reward progress. Counts describe recorded players, not all eligible clan members. Participation rate uses confirmed observations and explicit roster scope.
- Limitations: detected boundaries are approximate, API outages can delay or interrupt observations, points earned in other clans cannot be separated, late baselines undercount, and a lifetime counter reset cannot reconstruct missing points. Thresholds reflect current configured values, not season-specific API metadata. No schema migration or polling frequency increase.
- Final regression workflow 48647105949 passed including browser tests. Point 05 technically closed. Production validation remains deferred.

## Sequential closure: 06 — Activity evaluation
- Final point 05 workflow 48647105949 completed successfully including browser tests.
- Management rule evaluation now uses shared raid and Clan Games evidence. Invalid counters are unknown rather than zero, and an invalid eligible raid prevents a complete participation rate. Activity signals from Clan Games use the observed reading date rather than page-load time; failed games collection prevents an inactivity flag.
- Management now merges local and archived CW/CWL appearances with the canonical combat identity, preserving partial attack evidence. Confirmed misses require valid attack values, consistent roster/attack counts or confirmed archive participation. A partial regular lineup cannot establish nonparticipation. Raw missed slots are distinct from rule breaches (one per war/round); the reliability score's perfect-war adjustment remains intentional.
- Monotonic activity counter resets and invalid stored JSON restart continuous evidence rather than extending an inactivity warning. Tests cover overlap, missing roster details, invalid counters and observation bounds. Production snapshot validation remains pending.
- Final point 06 workflow 48649031154 passed all 313 unit tests and browser regression. Point 06 technically closed; production verification remains a release gate. Existing administrator-configured value score expiry policy is retained, distinct from evidence-based rule violations.

## Sequential closure: 07 — Redundant computations
- Shared warAttackSlots validates nominal team totals and individual lineup independently; overview, admin tasks/reminders, member dashboard and opponent scouting use it. Duplicate tags and inconsistent counts never establish individual obligations. Preparation retains separate lineup availability; perfect-war suppression remains an alert policy, not a change to nominal slots.
- Historical summary delegates usage and missing-slot aggregates to combatStatistics. Live Clan Games alerts and task list reuse validated game observations, avoiding repeated point calculations. No visual or permission changes.
- Final regression workflow 48649877852 passed, including 316 function tests and browser tests. Point 07 technically closed.
- Completed side confirmation now reuses the slot validator and combat attack validator across reports, management, local archive and scouting. Forecasts still require independently verified targets and both rosters. War plan target summaries reuse the shared slot validator.
- Compact archive payload retains nominal allowance and perfect-war-adjusted allowance separately; prior payload collapsed both into one. This preserves the agreed nominal admin missed-event rule and the adjusted reliability metric without changing stored data.


## Sequential closure: 08 — Technical documentation

### Status and sequence
| Point | Scope | Status |
| --- | --- | --- |
| 01 | War collection and evidence | Technically closed |
| 02 | Database and cache optimization | Technically closed |
| 03 | Historical data delivery | Technically closed |
| 04 | Clan capital raids | Technically closed |
| 05 | Clan games | Technically closed |
| 06 | Activity evaluation | Technically closed |
| 07 | Redundant calculations | Technically closed |
| 08 | Documentation and verification protocol | Documented |
| 09 | Restricted production snapshot | Snapshot imported into separate preview database; owner verified row counts |
| 10 | Real-data functional verification | Owner accepted API, numerical and desktop admin checks; member/mobile deferred to point 19 |
| 11 | Consolidate forecast, matchup and rating algorithms | Core refactor tested; deployment and remaining model parity audit pending |
| 12 | Database relevance audit (tables, fields, collectors) | Pending |
| 13 | Database redundancy audit | Pending |
| 14 | D1/Worker resource measurements | Pending |
| 15 | CW planner redesign | Pending |
| 16 | Admin dashboard UX audit | Pending |
| 17 | Member dashboard UX audit | Pending |
| 18 | Application-wide UI finalization | Pending |
| 19 | Final functional and responsive verification | Pending |
| 20 | Production release | Pending explicit approval |

Technical closure means synthetic regression passed, not live-data acceptance. Do not mark 09–12 closed on the strength of CI alone.

### Data flow and source map
Collectors in worker/collect.js, worker/games.js and worker/player-history.js ingest official API observations and separately cached external archive records into D1. worker/index.js authorizes API reads and routes them into worker/api.js or specialist modules. public/js/store.js loads shared data; pure modules below compute view metrics. No view is a new source of historical facts.

| Dataset | D1 tables / source | Read path and shared calculation |
| --- | --- | --- |
| Clan and membership | clan_daily, member_daily, meta; official clan roster | /api/clan, /api/members, /api/members/dates, /api/history; stats.js, clan-development.js |
| CW/CWL | wars, cwl_groups, warlog; official war details and log | /api/wars, /api/cwl; combat-evidence.js, combat-statistics.js, attack-usage.js |
| Player combat archive | player_archive; war-stats-v2 and legacy attacks | /api/scouting/archive-evidence, /api/personal-combat-evidence, /api/scouting/player-history/:tag; combineCombatEvidence, profileDashboard, completedAttackHistory |
| Raid weekends | raids, member_daily; official raid data and historical roster | /api/raids, /api/raid-participation; event-evidence.js, worker/raid-participation.js |
| Clan games | games_players, clan_games_seasons, clan_games; lifetime achievement | /api/clan-games; gameObservation, gameTotals |
| Development and donations | member_daily, offense_profiles, offense_history | /api/overview-evidence, /api/donations; stats.js and management-assessment.js |
| Activity and management | player_activity_evidence, clan_rules, member_value_settings, activity_monitor_daily | /api/member-activity-evidence, /api/clan-rules, /api/member-value, /api/activity-monitor; activity-model.js and management-assessment.js |
| Plans | war_plans, cwl_plans | /api/war-plans/:id, /api/cwl-plans/:season and published CWL plan endpoint; warPlan.js and cwl-planner.js |

### Metric contract
- Time: UTC timestamps for identities, UTC dates for daily membership. Finished events are filtered by end timestamp, eligibility by event start and applicable membership/grace. Historical forecast inputs must predate the forecast cutoff.
- War appearance: one player, clan, enemy, format and normalized end timestamp. Explicit attack order identifies overlapping hits. Valid stars are integers 0–3 and destruction 0–100; three stars require 100%. Partial evidence may prove an attack but not an unused slot.
- Usage: nominal available minus used is the raw unused count. For the admin rule, any unused slot in a confirmed war/round counts once. Reliability and some historical usage metrics adjust allowance for a perfect clan war; retain both fields. Clan attack-rate charts may average per-war rates rather than pool all slots; do not compare these as identical metrics.
- CWL benching is not a missed attack. Live obligations require a validated lineup and aggregate attack count; preparation roster is not an ended event.
- Raid participation: positive verified attack count; available slots include unlocked bonus only. Historical clan participation uses the observed start-day roster; management eligibility uses membership/grace rules. Invalid or missing weekend evidence is unknown.
- Games points: observed lifetime-counter delta. Completed nonparticipation requires pre-start baseline and reading at/after end; ongoing zero can be a reminder, not a confirmed completed breach.
- Activity: observed gameplay, not last online. A seven-day alert requires overlapping continuous coverage, not merely an old event. Member-value score and its configured expiry rules are a separate policy, not proof of rule violations. Notes/absence affect recommendations, not original scores. Predictions are modeled estimates, not measured performance.
- Missing values: null means unknown; zero means observed zero. Historical scope, archive cap, coverage, membership, source and period must match before demanding numerical parity.

### Collection, cache and access
- Production cron every five minutes: full collection on the hour; eligible war-only runs near deadlines/half hours; due games reads on other ticks; archive refresh on eligible quarter-hour ticks (up to three players). Collection leases prevent competing writes. Manual roster refresh shares the lease and has a 30-second cooldown.
- Cookie-independent statistical read responses are internally cached by origin, route, validated parameters and data version (edge TTL 3600 seconds); clients receive private/no-store. Games version invalidates event reads separately. Frontend session-local cached reads default to 60 seconds, max 100 keys; loadAll and auth changes invalidate cache. No auth, login logs or writes cached.
- All normal API routes require a session; auth and signed diagnostics are separate. Admin-only rules, private notes, settings, sign-in logs and unpublished CWL plans retain server-side checks. Member/guest read-only restrictions enforced before normal route handlers. Do not infer access permission from visible UI.
- Demo preview uses a distinct D1 binding and fabricated clan; production collection skipped in demo mode. The production version must not be changed during validation.

### Point 09 preflight (blocking)
The existing public demo URL uses known synthetic test credentials. It must **not** receive a production snapshot. Use a separate restricted validation deployment/database (or first prove the demo deployment is fully restricted and use a separate synthetic-data deployment). Before copying, verify access controls, binding identity, backups, sanitized table/field allowlist, and that both scheduled collection AND request-triggered bootstrap are disabled. Merely disabling cron or setting PREVIEW_DEMO=0 is insufficient: non-demo requests can bootstrap. Do not reuse production credentials or enable collection. Exclude authentication/session/first-login tables, player-admin grants/audit, login events, private notes, village exports, secrets, and arbitrary meta keys; review embedded JSON and only include required statistics. No real data in GitHub or CI screenshots. Record snapshot time, counts, schema and filters without copying raw records into documentation. If isolation cannot be verified, stop before import.

### Point 10 and 11 acceptance protocol
Use a fixed UTC evaluation time and identical filters in the independent calculation and UI/API. Record expected, actual, source count, unknown count, and pass/fail for: own CW/CWL overlap, external-only combat, partial and zero attacks, perfect war, benching, raid roster/bonus slots, games baseline/reset, grace/inactivity, historical period comparisons, current roster and first login. Test member and admin boundaries, no future forecast leakage and desktop/mobile rendering. Verify row counts before/after; no private data exported in results. Measure D1 rows read/written, requests, worker CPU and database size over representative comparable intervals (cold/warm cache and scheduled/manual/API actions); record actual limits and usage, not estimates alone. Release requires all discrepancies explained and explicit owner approval.

### Reproducible tests
From repository root with Node 24: `node --test tests/*.test.mjs`. For browser regression install the pinned Playwright version from .github/workflows/preview-tests.yml, install Chromium and run `node scripts/ui-regression.mjs`. Test files and screenshots use synthetic data only. Latest confirmed code regression: workflow 48649877852, 316 tests plus browser suite. No executable changes in point 08.

## Snapshot acceptance (points 09–10)
- Owner confirmed separate preview D1 identity and import counts (wars 29, warlog 114, member_daily 149, player_archive 203, clan_daily 3); temporary write token revoked. Snapshot mode suppresses synthetic seeding and scheduled collection; owner accepted weak demo credentials for this statistics-only preview. Never import sessions, notes, credentials or grants.
- Local in-memory real-export API check: admin, member and guest login succeeded; 50 current members and 29 wars; no external calls; anonymous data reads rejected; member cannot access admin settings, activity evidence or sign-in logs. Personal combat route correctly rejects shared admin and guest sessions. No raw export committed.
- Previous numerical checks: 50 management rows, 50 performance rows; 64 verified CW attacks and 336 CWL attacks in checked scope; no conflicting merged stars; historical daily coverage is three days by design, prior-period unknowns remain unknown.
- Browser acceptance remains open: local Chromium wrapper exists but executable is missing. Owner verified the preview loads and the real data appears; formal route-by-route desktop/mobile check still required. No live changes.
- Point 11 audit lead: matrix calls makeCwlRating with includePartial:true whereas planner and overview omit it. Compare same cutoff/format/roster before changing policy; partial observed attacks may inform skill but may not establish missed slots. Check prediction, planner and difficulty paths independently.

## Point 11 — shared matchup model
- Central conditional star distribution, TH adjustment and neutral stars in matchup-model.js; shared evidence policy accepts verified partial ended-war attacks without asserting missed slots. Strict complete-war checks remain for participation/board/calibration.
- CWL matrix, planner and per-player matchup use the same conditional estimate for identical cutoff and format; optimizer separately multiplies by usage. Scorecard uses average prior, member value retains its distinct defensive and policy weighting. Clan simulation retains context-specific form and calibration; these are not identical to an individual matchup.
- Local 317 regression tests passed; snapshot 50 roster rows and 1836 archive appearances, zero matrix/planner expected-score differences or invalid probabilities. CW preparation simulation with calibration disabled, 500 draws: 78.4% win, 1.6% draw, 20% loss. This is not a calibrated forecast comparison.
- Desktop admin accepted; member/mobile UI deferred to point 19 by owner. Snapshot encoding and header freshness label noted for later UI/data quality review.

### Point 11 — learned offense-profile correction
- Existing offense_history observations supply dated, same-TH offense scores; no third-party archive record trains this correction. Only fully recorded local wars with two measurements taken before battle, at most seven days old, and strictly before evaluation cutoff can supply training samples. Duplicate attack identities are excluded. Offensive rush is a statistical proxy, not a measured defensive quality.
- Conditional adjustment compares matched target/attacker offense buckets at the exact TH-gap against matched population baseline, with evidence thresholds (pooled group >=8, base >=24 and comparison group >=8; personal group >=5, base >=12 and comparison >=5), recency decay and bounded shrinkage. Unknown defender uses only attacker-conditioned population if sufficient evidence; no eligible data returns original probabilities. Individual odds, CW/CWL simulations, lineup target optimization and generic strength assessment reuse the shared kernel.
- Existing D1 history and cache tables reused; no schema migration. Compact cached authenticated API delivers up to 20,000 dated scores from the last 180 days. New scheduled preparation-only opponent refresh fetches at most 3 players per eligible 15-minute tick, skips recent measurements and never runs in preview. Runtime consumption needs measurement at point 14; daily history retains only the latest measurement per tag/day, so prebattle measurements overwritten that day are conservatively excluded if no earlier valid observation remains.
- Real snapshot: 440 dated measurements; 0 eligible paired attacks, so correction remains inactive. Synthetic tests validate higher-TH matchup differentiation, rejection of external/future/stale/wrong-TH/duplicate inputs, exact fallback and bounded preparation collection. No UI change or production deployment.
