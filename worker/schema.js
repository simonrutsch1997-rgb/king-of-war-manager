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
    `CREATE TABLE IF NOT EXISTS donation_samples (date TEXT NOT NULL,tag TEXT NOT NULL,seq INTEGER NOT NULL DEFAULT 0,name TEXT,town_hall INTEGER,donations INTEGER,donations_received INTEGER,reset INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(date,tag,seq))`,
    `CREATE INDEX IF NOT EXISTS donation_samples_tag ON donation_samples(tag,date)`,
    `CREATE INDEX IF NOT EXISTS member_daily_tag ON member_daily (tag, date)`,
    `CREATE TABLE IF NOT EXISTS meta ( key TEXT PRIMARY KEY, value TEXT )`,
    `CREATE TABLE IF NOT EXISTS player_activity_evidence (tag TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at TEXT NOT NULL, continuous_since TEXT NOT NULL, last_evidence TEXT)`,
    `CREATE TABLE IF NOT EXISTS offense_profiles (tag TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS offense_history (tag TEXT NOT NULL, date TEXT NOT NULL, data TEXT NOT NULL, fetched_at TEXT NOT NULL, PRIMARY KEY(tag,date))`,
    `CREATE TABLE IF NOT EXISTS player_archive (tag TEXT NOT NULL, source TEXT NOT NULL, data TEXT NOT NULL, fetched_at TEXT NOT NULL, PRIMARY KEY(tag,source))`,
    `CREATE TABLE IF NOT EXISTS scouting_clans (tag TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS member_value_settings (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS clan_rules (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS activity_monitor_daily (date TEXT PRIMARY KEY,data TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS activity_monitor_notes (id INTEGER PRIMARY KEY AUTOINCREMENT,tag TEXT NOT NULL,kind TEXT NOT NULL,text TEXT NOT NULL,start_date TEXT,end_date TEXT,created_at TEXT NOT NULL,author_tag TEXT,author_name TEXT,warning_state TEXT,expired_at TEXT,revoked_at TEXT,revoked_by TEXT)`,
    `CREATE TABLE IF NOT EXISTS rule_violation_overrides (id INTEGER PRIMARY KEY AUTOINCREMENT,tag TEXT NOT NULL,rule TEXT NOT NULL,event_key TEXT NOT NULL,action TEXT NOT NULL,reason TEXT,actor TEXT NOT NULL,created_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS rule_violation_overrides_event ON rule_violation_overrides(tag,rule,event_key,id)`,
    `CREATE TABLE IF NOT EXISTS notification_acknowledgements (id INTEGER PRIMARY KEY AUTOINCREMENT,key TEXT NOT NULL,type TEXT NOT NULL,revision TEXT NOT NULL,reason TEXT,author_tag TEXT,author_name TEXT NOT NULL,created_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS notification_acknowledgements_key ON notification_acknowledgements(key,id)`,
    `CREATE TABLE IF NOT EXISTS notification_recoveries (ack_id INTEGER NOT NULL,group_name TEXT NOT NULL,at TEXT NOT NULL,PRIMARY KEY(ack_id,group_name))`,
    `CREATE TABLE IF NOT EXISTS member_notification_ack (tag TEXT NOT NULL,key TEXT NOT NULL,revision TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(tag,key,revision))`,
    // War plans, keyed by war id (data: { strategy, optedOut, assignments, rules, updatedAt }).
    // Clan Games (worker/games.js): each member's Games Champion achievement per season (YYYY-MM, the month it
    // started): the baseline (start_value, read at start_at) and the latest reading. Points = value - start_value.
    // Every member's latest Games Champion reading (read all month: it is the baseline when a season starts).
    `CREATE TABLE IF NOT EXISTS games_players ( tag TEXT PRIMARY KEY, name TEXT, town_hall INTEGER, value INTEGER NOT NULL, value_at TEXT NOT NULL )`,
    // Seasons detected from rising achievement values: started_at = first rise seen; ended_at set after 36 h without a change.
    `CREATE TABLE IF NOT EXISTS clan_games_seasons ( season TEXT PRIMARY KEY, started_at TEXT NOT NULL, last_change_at TEXT NOT NULL, ended_at TEXT )`,
    `CREATE TABLE IF NOT EXISTS clan_games ( season TEXT NOT NULL, tag TEXT NOT NULL, name TEXT, town_hall INTEGER, start_value INTEGER NOT NULL, start_at TEXT NOT NULL, value INTEGER NOT NULL, value_at TEXT NOT NULL, PRIMARY KEY (season, tag) )`,
    // Observed in-clan segments; the raw achievement baseline remains intact.
    `CREATE TABLE IF NOT EXISTS games_membership_breaks (tag TEXT PRIMARY KEY,at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS clan_games_evidence (season TEXT NOT NULL,tag TEXT NOT NULL,points INTEGER NOT NULL,continuous INTEGER NOT NULL,PRIMARY KEY(season,tag))`,
    `CREATE TABLE IF NOT EXISTS cwl_plans (season TEXT PRIMARY KEY, data TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS war_plans ( war_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL )`,
    // Retired blacklist tables in existing databases are deliberately not dropped.
    // Shared administrator sessions; legacy tables are deliberately left untouched.
    `CREATE TABLE IF NOT EXISTS member_first_signin (tag TEXT PRIMARY KEY, at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS login_events (id INTEGER PRIMARY KEY, tag TEXT NOT NULL, name TEXT NOT NULL, access TEXT NOT NULL, at INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS login_events_at ON login_events(at)`,
    `CREATE TABLE IF NOT EXISTS shared_sessions (id_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS shared_sessions_expires ON shared_sessions (expires)`,
    `CREATE TABLE IF NOT EXISTS member_sessions (id_hash TEXT PRIMARY KEY, tag TEXT NOT NULL, name TEXT NOT NULL, expires INTEGER NOT NULL, verified_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS player_admins (tag TEXT PRIMARY KEY, granted_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS player_admin_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, tag TEXT NOT NULL, action TEXT NOT NULL, at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS member_sessions_expires ON member_sessions (expires)`,
    `CREATE TABLE IF NOT EXISTS village_snapshots (tag TEXT NOT NULL, exported_at TEXT NOT NULL, imported_at TEXT NOT NULL, th INTEGER, data TEXT NOT NULL, summary TEXT NOT NULL, PRIMARY KEY(tag,exported_at))`,
    `CREATE TABLE IF NOT EXISTS auth_limits (scope TEXT NOT NULL, key TEXT NOT NULL, win INTEGER NOT NULL, sub TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL, PRIMARY KEY (scope, key, win, sub)) WITHOUT ROWID`
];

const ready = new WeakMap();

export function ensureSchema(db) {
    if(!ready.has(db))ready.set(db, db.batch(STATEMENTS.map(s => db.prepare(s)))
        .then(async()=>{
            const {results}=await db.prepare("PRAGMA table_info(activity_monitor_notes)").all();
            const names=new Set(results.map(r=>r.name));
            for(const column of ['author_tag','author_name','warning_state','expired_at','revoked_at','revoked_by'])if(!names.has(column)){
                try{await db.prepare('ALTER TABLE activity_monitor_notes ADD COLUMN '+column+' TEXT').run();}
                catch(e){if(!/duplicate column name/i.test(String(e)))throw e;}
            }
        })
        .catch(e => { ready.delete(db); throw e; }));
    return ready.get(db);
}
