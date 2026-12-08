# Clanmanagement / Activity

This page combines tracked current roster, finished CW/CWL, raid weekends and Clan Games. All calculations are based on data already collected by this application. It does not import historical activity from Clash Ninja.

- Lifetime Clan Games points are the Games Champion achievement, including any previous clans. The latest event may have an incomplete observation baseline. It is not assumed to be zero.
- For rules, new members get a configurable grace period. Missing coverage, ongoing events and incomplete Clan Games readings are not counted as breaches. CW expectations are scaled by eligible days and capped at recorded war opportunities.
- With several enabled rules, a single breach is yellow and two or more are red. A breach of the sole enabled rule is red. With grace set to zero, final war lineups are direct evidence for missed attacks even before roster tracking began, except for wars before a known current membership.
- Each enabled rule is evaluated independently: recorded eligible raid weekends are enough to evaluate raid participation, and three eligible attacks are enough to calculate an observed average. Missing data for another rule never cancels a confirmed breach.
- The starter suggestions (4000 points, 75%, 4 CW per 30 days, 2 missed attacks, 2 average stars) are initially disabled on production. Enable only the rules you want. The demo has sample rules enabled.
- All users see the same saved rules. A revision check prevents concurrent editors from overwriting one another.

## Shared administrator permission

All authenticated users can edit clan rules and war plans. Set the Worker runtime Secret `SITE_PASSWORD` (see README). No individual identity-provider or editor-email configuration is needed.

The D1 schema adds a single `clan_rules` table automatically; no manual migration or historical data overwriting is required.
