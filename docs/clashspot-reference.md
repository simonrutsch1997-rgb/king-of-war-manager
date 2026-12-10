# ClashSpot league reference (preview development)

Source: https://clashspot.net/en/stats/players/home-village. The test fixture contains only aggregate counts extracted from the user-supplied 2026-12-10 HTML snapshot, not scripts or account information. It is not a live feed. The provider defines active players by at least one qualifying attack in the last 45 days; this is not a completed Ranked tournament cohort. The two count charts differ by +1/-1 in the snapshot; reject discrepancies larger than this, do not redistribute counts.

The preview remains synthetic and makes no external requests. The existing ClashKing reference remains the default. Do not set `CLASHSPOT_REFERENCE_ENABLED=1` until automated use has been clarified with the provider and a single worker fetch has been verified. Once enabled, the shared reference is refreshed on demand after 24 hours; failed refreshes retry after one hour and retain the last valid snapshot. No automatic daily historical series is implemented in this phase. Personal Ranked history, clan history and war archives are unchanged. IDs 1–35 are the existing Ranked tier IDs; 105000036 is Legend I (separate competition, included only in the population comparison).

## Manual preview diagnostic

Sign in to the preview as primary administrator and open `/clashspot-test.html`. Click the button to issue one explicit POST to `/api/diagnostics/clashspot`. The endpoint is unavailable in production, rejects guest and appointed admins, checks CSRF and atomically limits attempts (including failures) to one per 24 hours. It returns only status and aggregate validation totals, never updates the profile reference, and never enables scheduled requests. Do not bypass a provider block. Preview profiles remain synthetic.
