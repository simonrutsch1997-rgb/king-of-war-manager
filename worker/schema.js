/**
 * D1 schema. Applied automatically (idempotent) before the Worker first touches
 * the database, so a fresh deploy needs no migration step.
 */
export const STATEMENTS = [
    `CREATE TABLE IF NOT EXISTS wars ( id TEXT PRIMARY KEY, kind TEXT NOT NULL, ours INTEGER NOT NULL DEFAULT 1, season TEXT, round INTEGER, state TEXT, start_time TEXT, end_time TEXT, data TEXT NOT NULL, updated_at TEXT NOT NULL )`,
    `CREATE INDEX IF NOT EXISTS wars_start ON wars (ours, start_time)`,
    `CREATE INDEX IF NOT EXISTS wars_season ON wars (season)`,
    `CREATE TABLE IF NOT EXISTS cwl_groups ( season TEXT PRIMARY KEY, state TEXT, data TEXT NOT NULL, updated_at TEXT NOT NULL )`,
    `CREATE TABLE IF NOT EXISTS raids ( start_time TEXT PRIMARY KEY, end_time TEXT, state TEXT, data TEXT NOT NULL, updated_at TEXT NOT NULL )`,
    `CREATE TABLE IF NOT EXISTS warlog ( end_time TEXT PRIMARY KEY, result TEXT, data TEXT NOT NULL )`,
    `CREATE TABLE IF NOT EXISTS clan_daily ( date TEXT PRIMARY KEY, member_count INTEGER, clan_level INTEGER, clan_points INTEGER, capital_points INTEGER, war_wins INTEGER, war_losses INTEGER, war_ties INTEGER, war_win_streak INTEGER, data TEXT NOT NULL, updated_at TEXT NOT NULL )`,
    `CREATE TABLE IF NOT EXISTS member_daily ( date TEXT NOT NULL, tag TEXT NOT NULL, name TEXT, role TEXT, town_hall INTEGER, exp_level INTEGER, trophies INTEGER, donations INTEGER, donations_received INTEGER, data TEXT NOT NULL, PRIMARY KEY (date, tag) )`,
    `CREATE INDEX IF NOT EXISTS member_daily_tag ON member_daily (tag, date)`,
    `CREATE TABLE IF NOT EXISTS meta ( key TEXT PRIMARY KEY, value TEXT )`,
    `CREATE TABLE IF NOT EXISTS clan_rules (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL)`,
    // War plans, keyed by war id (data: { strategy, optedOut, assignments, rules, updatedAt }).
    // Clan Games (worker/games.js): each member's Games Champion achievement per season (YYYY-MM, the month it
    // started): the baseline (start_value, read at start_at) and the latest reading. Points = value - start_value.
    // Every member's latest Games Champion reading (read all month: it is the baseline when a season starts).
    `CREATE TABLE IF NOT EXISTS games_players ( tag TEXT PRIMARY KEY, name TEXT, town_hall INTEGER, value INTEGER NOT NULL, value_at TEXT NOT NULL )`,
    // Seasons detected from rising achievement values: started_at = first rise seen; ended_at set after 36 h without a change.
    `CREATE TABLE IF NOT EXISTS clan_games_seasons ( season TEXT PRIMARY KEY, started_at TEXT NOT NULL, last_change_at TEXT NOT NULL, ended_at TEXT )`,
    `CREATE TABLE IF NOT EXISTS clan_games ( season TEXT NOT NULL, tag TEXT NOT NULL, name TEXT, town_hall INTEGER, start_value INTEGER NOT NULL, start_at TEXT NOT NULL, value INTEGER NOT NULL, value_at TEXT NOT NULL, PRIMARY KEY (season, tag) )`,
    `CREATE TABLE IF NOT EXISTS war_plans ( war_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL )`,
    // Blacklist (worker/blacklist.js): players removed for breaking clan rules, and an alert per stay when one is back
    // in the clan. Times are epoch milliseconds; added_by / updated_by / handled_by are JSON { tag, name }.
    `CREATE TABLE IF NOT EXISTS blacklist ( tag TEXT PRIMARY KEY, name TEXT, reason TEXT NOT NULL, added_by TEXT, added_at INTEGER NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL )`,
    `CREATE TABLE IF NOT EXISTS blacklist_alerts ( id INTEGER PRIMARY KEY AUTOINCREMENT, tag TEXT NOT NULL, name TEXT, seen_at INTEGER NOT NULL, left_at INTEGER, handled_by TEXT, handled_at INTEGER )`,
    `CREATE INDEX IF NOT EXISTS blacklist_alerts_open ON blacklist_alerts (left_at, tag)`,
    // Clash API player lookups for the blacklist form (found = 0: no such player), shared by all leaders and pruned after a week.
    `CREATE TABLE IF NOT EXISTS player_checks ( tag TEXT PRIMARY KEY, found INTEGER NOT NULL, name TEXT, town_hall INTEGER, clan TEXT, checked INTEGER NOT NULL )`,
    // Shared administrator sessions; legacy tables are deliberately left untouched.
    `CREATE TABLE IF NOT EXISTS shared_sessions (id_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS shared_sessions_expires ON shared_sessions (expires)`,
    `CREATE TABLE IF NOT EXISTS auth_limits (scope TEXT NOT NULL, key TEXT NOT NULL, win INTEGER NOT NULL, sub TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL, PRIMARY KEY (scope, key, win, sub)) WITHOUT ROWID`
];

let ready = null;

export function ensureSchema(db) {
    ready ??= db.batch(STATEMENTS.map(s => db.prepare(s)))
        .catch(e => { ready = null; throw e; });
    return ready;
}
