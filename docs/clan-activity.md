# Clanmanagement / Activity

This page combines tracked current roster, finished CW/CWL, raid weekends and Clan Games. All calculations are based on data already collected by this application. It does not import historical activity from Clash Ninja.

- Lifetime Clan Games points are the Games Champion achievement, including any previous clans. The latest event may have an incomplete observation baseline. It is not assumed to be zero.
- For rules, new members get a configurable grace period. Missing coverage, ongoing events and incomplete Clan Games readings are not counted as breaches. CW expectations are scaled by eligible days and capped at recorded war opportunities.
- The starter suggestions (4000 points, 75%, 4 CW per 30 days, 2 missed attacks, 2 average stars) are initially disabled on production. Enable only the rules you want. The demo has sample rules enabled.
- All users see the same saved rules. A revision check prevents concurrent editors from overwriting one another.

## Production editor permission

The app already uses Cloudflare Access. Configure these Worker runtime variables under Settings > Variables and Secrets (NOT build variables; do not put email addresses in Git):

- `ACTIVITY_ACCESS_TEAM_DOMAIN`: your trusted Zero Trust team domain, including https://, e.g. `https://my-team.cloudflareaccess.com`.
- `ACTIVITY_ACCESS_AUD`: Application Audience (AUD) Tag of the Access application that protects this Worker.
- `ACTIVITY_EDITOR_EMAILS`: comma-separated email addresses of the people permitted to edit rules. Set this as a Secret so it stays out of the repository.

The Worker cryptographically validates the Access JWT on every save. It checks the signature, issuer, audience, expiry and editor allowlist. It does not trust a raw email header. Without all three settings, production editing is disabled (read-only). The existing Access policy is unchanged. Preview demo editing applies only to the separate preview D1.

The D1 schema adds a single `clan_rules` table automatically; no manual migration or historical data overwriting is required.
