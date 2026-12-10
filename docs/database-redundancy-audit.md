# Point 13: database redundancy

## Measured snapshot (export, not current live usage)
Payload text sizes, excluding SQLite overhead and indexes: player_archive 2,511,553 bytes (203 records), offense_profiles 1,673,997 (359), wars 198,970 (29), member_daily 122,832 (149), warlog 114,239 (114), offense_history 86,230 (440), raids 50,508 (2), cwl_groups 15,618 (1), clan_daily 8,731 (3), activity_monitor_daily 6,713 (1). No raw records committed.

## Logical redundancy
- wars vs warlog: individual attack evidence vs historical result-only records; do not merge or delete either.
- member_daily/clan_daily: scalar query projections duplicate JSON fields deliberately for indexed identity, historical reads and SQL aggregation. Dropping projections would change many consumers; preserve until benchmarked migration.
- offense_profiles vs offense_history: latest detailed levels vs date-specific derived scores incl. reference build, historical rush evidence; retain both.
- player_archive: source-specific historical observations and benchmarks; overlapping source records must be deduplicated at evidence ingestion/read, not blindly deleted.
- history_base/history_json: derived incremental and response caches; avoid recomputing full history per request. Rebuildable, not authoritative.
- village_snapshots: normalized data plus derived summary; distinct detail and performance roles.
- games_players vs clan_games: latest lifetime counter vs season baseline and ending value; both required.
- activity_monitor_daily: point-in-time derived assessment under then-current rules; not interchangeable with today's recomputation.
- scouting cache, session hashes, rate limits, audit and configuration revisions: operational state, not duplicate historical metrics.

## Implemented write reduction
Same-day member snapshots now delete only departures and update only changed rows, preserving previous dates. Clan freshness still updates; role revocation remains transactional. Warlog upserts now skip identical result/payload rows; changed or new records still stored. No schema migration or history removal. SQL equality is exact; changed JSON serialization order may still cause writes. At 50 unchanged members and 114 unchanged log records, up to 164 row replacements avoided per refresh (not a measured Cloudflare billing reduction). Includes regression for unchanged rows, changed values, departure, historical preservation and empty roster. Live D1 cost and payload dedup across archive sources remain unverified; measure before schema changes.
