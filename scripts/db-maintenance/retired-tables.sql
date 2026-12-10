-- MANUAL ONLY: not a migration or automatic deploy step.
-- Run on verified demo database first, after backup and dependency review.
-- Production requires separate explicit approval.
DROP TABLE IF EXISTS blacklist_alerts;
DROP TABLE IF EXISTS blacklist;
DROP TABLE IF EXISTS discord_links;
DROP TABLE IF EXISTS auth_sessions;
DROP TABLE IF EXISTS role_cache;
DROP TABLE IF EXISTS player_checks;
