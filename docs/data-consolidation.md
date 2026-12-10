# Data consolidation
Goal: one best available evidence set per player/war, shared metric definitions; no UI redesign, data loss, permission changes or paid services.

1. Shared combat evidence: merge stored local war snapshots, external war stats and legacy attacks. Prefer confirmed local corrections, fill missing details, retain unknown participation. First migration: personal dashboard, profile archive and opponent endpoint. Pending: canonical war identity across timestamp formats, partial snapshots, conflicting source completeness and consistent coverage metadata.
2. Shared descriptive metrics: same scope, time range and format => same results. Separate observed metrics from weighted prediction models. Define perfect-war unused attacks and missing evidence explicitly.
3. Migrate all consumers: overview, member cards, profiles, scouting, reports, management, CW/CWL planning and predictions. Preserve historical forecast cutoff (no future leakage). Reuse cached opponent evidence only for relevant lineups; no background opponent refresh.
4. Batch database reads for opponent lineups, reuse frontend data by version/session, lazy load large payloads, avoid redundant writes. Preserve authentication and access boundaries.
5. Consolidate raid, clan games and activity metrics.
6. Remove superseded code only after parity tests; document data flow.

Release gates: regression tests for duplicate and partial data, zero attacks versus unknown, identical filtered statistics across views, first login, role boundaries and forecast cutoff. Compare actual production D1 rows read/written, worker CPU and request usage before/after; Free plan is a target, not a verified guarantee. No destructive migration. Keep production unchanged until tests and release approval.
