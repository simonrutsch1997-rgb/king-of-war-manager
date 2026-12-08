# CoC Clan Stats Dashboard

A free, self-hosted dashboard for your Clash of Clans clan: wars with live win/draw/loss predictions, war plans, Clan War League with a member scorecard, raid weekends, Clan Games, roster history and exportable Excel/PDF reports. Works on phones and desktops, in light and dark mode.

**Fork it, add your clan tag and an API key, and deploy it to your own Cloudflare account in about 15 minutes.** It runs on Cloudflare's free tier: no server to look after, no database to set up, nothing to pay.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/cstreit03/clash-of-clans-stats)

![Overview](demo-images/overview.png)

> [!NOTE]
> The screenshots use made-up demo data: **Seeded Clan**, its members and the *Sample Rival* clans aren't real. You can load the same data yourself with `npm run demo` ([Try it locally](#try-it-locally-with-demo-data)).

## Contents
- [Features](#features)
- [Screenshots](#screenshots)
- [Deploy your own (fork + Cloudflare)](#deploy-your-own)
  - [What you need](#what-you-need)
  - [Variables and secrets](#variables-and-secrets)
  - [Optional: custom domain](#optional-custom-domain)
  - [Shared password](#shared-password)
  - [Optional: Cloudflare Access for extra protection](#optional-cloudflare-access-for-extra-protection)
  - [Keeping your fork up to date](#keeping-your-fork-up-to-date)
  - [Troubleshooting](#troubleshooting)
- [Try it locally with demo data](#try-it-locally-with-demo-data)
- [Feature details](#feature-details)
- [How it works](#how-it-works)
- [Accounts: security model](#accounts-security-model)
- [API](#api) · [Project layout](#project-layout)

## Features

| | Feature | What you get | Why it helps |
|---|---|---|---|
| <img src="demo-images/icons/overview.svg" width="20" height="20" alt=""> | **Overview** | Members and 30-day change, recent form, all-time wins, capital gold, the current war with its prediction, recent results and the membership trend | The state of the clan on one screen |
| <img src="demo-images/icons/wars.svg" width="20" height="20" alt=""> | **Live war predictions** | Win / draw / loss chances from 2,000 simulations of the remaining attacks, updated through battle day, with the pre-war prediction kept for comparison | Know whether to push for stars or clean up, and see how good the model has been |
| <img src="demo-images/icons/wars.svg" width="20" height="20" alt=""> | **War history & breakdowns** | Every war (tracked + public war log), filterable; per war: our attacks, their attacks, base-by-base matchups, three-stars, misses, bases left to clean up | Spot who carries, who misses, and which bases keep holding |
| <img src="demo-images/icons/wars.svg" width="20" height="20" alt=""> | **War plans** | Mirror by default; Leaders and Co-Leaders assign targets, opt members out and shift several at once; a violations report checks every attack against the plan | Plans everyone can see in one place, and fair, automatic rule checks |
| <img src="demo-images/icons/cwl.svg" width="20" height="20" alt=""> | **Clan War League** | Group standings with the war-win bonus, our rounds, and a member scorecard scored with rules you set (Excel export keeps the formulas live) | Pick the CWL roster and hand out bonuses on data, not memory |
| <img src="demo-images/icons/raids.svg" width="20" height="20" alt=""> | **Raid Weekends** | Capital gold, attacks, stars and damage per player; our raids and defenses | See who uses their raid attacks |
| <img src="demo-images/icons/members.svg" width="20" height="20" alt=""> | **Clan Games** | Every member's points, reward tiers, bonus earned and maxed, past games (worked out from achievements, since the API has no Clan Games endpoint) | Who actually helped reach the top tier |
| <img src="demo-images/icons/members.svg" width="20" height="20" alt=""> | **Members & player profiles** | Search and sort, the roster on any past date, tenure, donations over time, every war attack | Promotions and kicks backed by history |
| <img src="demo-images/icons/reports.svg" width="20" height="20" alt=""> | **11 reports, Excel & PDF** | Member war performance, war stats, prediction track record, war-plan violations, CWL scorecard, membership, donations, inactive members, raids, Clan Games, roster composition | Share results in Discord or a spreadsheet in one click |
| <img src="demo-images/icons/account.svg" width="20" height="20" alt=""> | **Blacklist & alerts** | Leaders keep a list of removed players with a reason; if one joins again, an alert appears on the bell within 5 minutes | Rule-breakers don't slip back in unnoticed |
| <img src="demo-images/icons/account.svg" width="20" height="20" alt=""> | **Shared password** | One password for the entire dashboard and all administrator tools | Private clan management without individual accounts |
| <img src="demo-images/icons/mobile.svg" width="20" height="20" alt=""> | **Mobile, light/dark, accessible** | Bottom tab bar on phones, theme toggle, keyboard and screen-reader support (WCAG 2.1 AA) | Works for everyone in the clan, on any device |
| ☁️ | **Free, zero-maintenance hosting** | One Cloudflare Worker + a D1 database, both on the free plan; data collected hourly (every 5 minutes near a war's end) | Nothing to run or pay for; history builds up on its own |
| 🔒 | **Private by design** | Secrets only in Cloudflare, war plans and blacklist visible only to signed-in members, hardened headers and rate limits | Safe to share the link with your clan |

## Screenshots

| Wars | War breakdown |
|---|---|
| ![Wars](demo-images/wars.png) | ![War detail](demo-images/war-detail.png) |
| **War plan (Leaders and Co-Leaders)** | **CWL standings** |
| ![War plan](demo-images/war-plan.png) | ![CWL](demo-images/cwl.png) |
| **CWL member scorecard** | **Raid Weekends** |
| ![CWL scorecard](demo-images/cwl-scorecard.png) | ![Raids](demo-images/raids.png) |
| **Clan Games** | **Members** |
| ![Clan Games](demo-images/games.png) | ![Members](demo-images/members.png) |
| **Player profile** | **Reports** |
| ![Player](demo-images/player.png) | ![Reports](demo-images/reports.png) |
| **Clan war statistics report** | **Blacklist & alerts** |
| ![War statistics](demo-images/report-war-stats.png) | ![Blacklist](demo-images/blacklist.png) |

<p>
<img src="demo-images/mobile.png" alt="Mobile, dark" width="280">
<img src="demo-images/mobile-light.png" alt="Mobile, light" width="280">
</p>

## Deploy your own

Each copy of this dashboard tracks **one clan** and runs in **your own** Cloudflare account, with your own API key. Nothing is shared with this repository or anyone else's deployment.

> [!WARNING]
> **Players trust whoever runs a copy with their in-game API token.** This code never stores the token, but a modified copy could. A token can't log in to anyone's game account, but a fresh one could be used to claim that player on another site that verifies players the same way. Only deploy code you've read, don't add code that keeps or logs tokens, and tell your clan to link only on a site run by someone they trust.

### What you need
- A **GitHub** account (to fork the repo, so Cloudflare can deploy it and redeploy on every change).
- A free **Cloudflare** account: [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up).
- A free **Clash of Clans developer** account, for the API key: [developer.clashofclans.com](https://developer.clashofclans.com).
- Your **clan tag** (in game: open your clan's profile; the tag starting with `#` is under the name).
- Optional: a domain on Cloudflare (for a nicer address).

### Step 1: Create a Clash of Clans API key
1. Sign in at [developer.clashofclans.com](https://developer.clashofclans.com) > your name > **My Account** > **Create New Key**.
2. Give it any name and description. Under **Allowed IP Addresses** enter **`45.79.218.79`**.
3. Create it, open it and copy the **Token**. Keep it somewhere safe for step 4; you'll paste it into Cloudflare, never into the repo.

Why that IP? Clash of Clans keys only work from the IP addresses you list, and Cloudflare Workers don't have a fixed IP. `45.79.218.79` is the free [RoyaleAPI proxy](https://docs.royaleapi.com/proxy.html), which the Worker sends its requests through. (See [Who is trusted](#accounts-security-model) if you'd rather run your own proxy.)

### Step 2: Fork the repository and set your clan
1. Click **Fork** at the top of this page and create the fork in your account.
2. In your fork, open **`wrangler.toml`** and click the pencil icon to edit it on GitHub. Change two lines:
   ```toml
   name = "my-clan-stats"        # your Worker's name: lowercase letters, digits and dashes
   ...
   [vars]
   CLAN_TAG = "#YOURTAG"         # your clan tag, including the #
   ```
   Leave everything else as it is. **Commit changes**.

> [!TIP]
> Prefer one click? The **Deploy to Cloudflare** button at the top does steps 2 and 3 for you: it copies the repo into your GitHub account, creates the database and Worker, and asks for `CLAN_TAG` and `COC_API_TOKEN` along the way. You can then skip to [step 5](#step-5-open-your-dashboard).

### Step 3: Deploy it on Cloudflare
1. In the [Cloudflare dashboard](https://dash.cloudflare.com) open **Workers & Pages** > **Create** > **Import a repository** (connect your GitHub account when asked, and give it access to your fork).
2. Pick your fork. Keep the defaults: the **deploy command** is `npx wrangler deploy`, no build command needed.
3. **Deploy**. The first deploy creates the Worker and its D1 database (`coc-stats`) by itself; the Worker creates its tables on first use. There are no migrations to run.

From now on every commit to your fork's main branch redeploys automatically.

### Step 4: Add your API key (and other secrets)
Open the Worker > **Settings** > **Variables and Secrets** > **Add**:
- Type **Secret**, name **`COC_API_TOKEN`**, value: the token from step 1. **Deploy**.

> [!WARNING]
> Use **Settings > Variables and Secrets**, not the *Variables and secrets* box under **Settings > Build**. Build variables only exist while building; the running Worker can't see them and the site will say "COC_API_TOKEN secret is not set".

`keep_vars = true` in `wrangler.toml` keeps whatever you add here across future deploys.

### Step 5: Open your dashboard
Open the Worker's address (shown on its page, like `https://my-clan-stats.<your-subdomain>.workers.dev`). On a brand-new deployment the first collection starts as soon as you open the site and takes about a minute; after that the Worker updates on its own every hour. The pill in the header shows when data was last collected, and turns red with **Update failed** if something's wrong (see [Troubleshooting](#troubleshooting)).

History builds up from the day you deploy: membership, donations and tracked wars start then (the clan's public war log fills in older war results). CWL shows from the next league week.

### Variables and secrets

| Name | Where to set it | Type | Required | Example / notes |
|---|---|---|---|---|
| `name` | `wrangler.toml` (top) | — | Yes | `my-clan-stats`. The Worker's name and its `workers.dev` address |
| `CLAN_TAG` | `wrangler.toml` under `[vars]` | Text | Yes | `#2PYQ8LUV0`. Must include the `#` |
| `COC_API_BASE` | `wrangler.toml` under `[vars]` | Text | Preset | `https://cocproxy.royaleapi.dev/v1`. Only change it if you run your own proxy |
| `COC_API_TOKEN` | Cloudflare: Worker > **Settings > Variables and Secrets** | **Secret** | Yes | The Clash of Clans API token (IP `45.79.218.79` allowed) |
| `SITE_PASSWORD` | Cloudflare, same place | Secret | Yes | Shared administrator password (at least 12 characters) |

Values in `wrangler.toml` are public (they're in your repo) and are applied on every deploy, so a dashboard change to `CLAN_TAG` is overwritten by the next deploy: change it in the file. Secrets live only in Cloudflare and never go in the repo. From your own computer, `npx wrangler secret put COC_API_TOKEN` does the same as the dashboard (see [Deploying from your computer](#deploying-from-your-computer)).

### Optional: custom domain
Open the Worker > **Settings** > **Domains & Routes** > **Add** > **Custom domain** (e.g. `clash.example.com`). The domain's DNS must be on Cloudflare (adding a domain to Cloudflare is free). A custom domain also turns on the edge cache for the API, which keeps the free-tier database limits far away even with lots of visitors.

### Shared password

Set `SITE_PASSWORD` as a Worker runtime Secret (not a build variable). Every holder of this password can read all statistics and use all administrator features. No individual accounts or role checks are needed. Keep it private; choose a long unique password. Missing configuration locks the API. The preview uses a separate public test password, `KOW-Preview-Demo`, for synthetic data only.

Do not remove existing Cloudflare Access protection until the production password login is deployed and verified. Access can remain as an independent additional barrier, or be removed once the new login works.

### Optional: Cloudflare Access for extra protection
Not required. The dashboard is public by default, like a clan page on a stats site: it shows the clan's game data, while war plans and the blacklist already need a signed-in clan member. If you'd rather only your clan can open the site at all, put [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/) in front of it. It's part of Cloudflare Zero Trust, free for up to 50 users.

- **On the `workers.dev` address:** Worker > **Settings > Domains & Routes** > `workers.dev` > **Enable Cloudflare Access**, then **Manage Cloudflare Access** to choose who may in (e.g. a list of emails, or a login method like a one-time PIN by email, GitHub or Google).
- **On a custom domain:** [Zero Trust dashboard](https://one.dash.cloudflare.com) > **Access** > **Applications** > **Add an application** > **Self-hosted**, with your domain (e.g. `clash.example.com`) and an **Allow** policy for the people you want.

Tips:
- Protect every address the site answers on. With a custom domain, either protect `workers.dev` too or turn it off (**Domains & Routes** > `workers.dev` > **Disable**), so nobody can go around Access. The same goes for **Preview URLs**.
- The hourly data collection keeps working: it runs inside Cloudflare and doesn't go through Access.
- Password sign-in works behind Access: people pass Access first, then enter the shared password.

### Keeping your fork up to date
On GitHub, open your fork and click **Sync fork** > **Update branch** whenever this repository has changes you want. Cloudflare redeploys automatically. Your data stays in your D1 database and isn't touched by updates. If GitHub reports a conflict in `wrangler.toml`, keep your own `name` and `CLAN_TAG` lines and take the rest from upstream.

### Deploying from your computer
Instead of the Git integration, you can deploy with Node 18+:
```bash
npm install
npx wrangler login
npx wrangler secret put COC_API_TOKEN           # paste the token when prompted
npx wrangler secret put SITE_PASSWORD
npm run deploy
```

### Troubleshooting
Hover over the header's status pill (or open `/api/status`) to see why a collection failed. `/api/status` only gives a short reason (for API errors, the status code and the Clash of Clans `reason`, such as `CoC API 403 (accessDenied.invalidIp)`); the full message is in the Worker's logs.

| Error | Fix |
|---|---|
| `COC_API_TOKEN secret is not set` | Add the secret under **Settings > Variables and Secrets** (not Build), then reload |
| `accessDenied` / `accessDenied.invalidIp` | Allow IP `45.79.218.79` on your API key, or check that you pasted the whole token |
| `clan not found` | Check `CLAN_TAG` in `wrangler.toml` (with the `#`) |
| `CLAN_TAG is not set in wrangler.toml` | Set `CLAN_TAG` under `[vars]` in `wrangler.toml` |
| Sign in says "isn't set up yet" | Set the Worker runtime secret `SITE_PASSWORD` |

To change how often data is collected, edit `crons` in `wrangler.toml` (the full collection runs on the hour; the deadline windows are in `warDeadlineSoon` in `worker/collect.js`).

## Try it locally with demo data
See the whole dashboard on your own computer without an API key, using the made-up **Seeded Clan** from the screenshots:
```bash
npm install
npm run demo        # fills a local database with demo data and starts http://localhost:8787
```
The demo data lives only in Wrangler's local database (`.wrangler/`); it never touches a deployed site. It covers about five months of roster history, 30-odd tracked wars plus a war in progress, a finished CWL week, ten raid weekends, three Clan Games and a few blacklist entries. The generator is [`scripts/demo-seed.mjs`](scripts/demo-seed.mjs).

To work against your real clan instead:
```bash
cp .dev.vars.example .dev.vars             # add your token
npm run dev                                # http://localhost:8787
curl "http://localhost:8787/__scheduled"   # run the hourly job once
```

Sign-in works locally with a test-only `SITE_PASSWORD` in `.dev.vars`; use localhost so the browser accepts Secure cookies.

## Feature details

### <img src="demo-images/icons/overview.svg" width="20" height="20" alt=""> Overview
Headline numbers (members and 30-day change, recent form, all-time wins, capital gold), the current war with its prediction, recent results, the membership trend and the clan profile.

### <img src="demo-images/icons/wars.svg" width="20" height="20" alt=""> Wars
The current war sits on top: preparation or battle day, a countdown, and the **predicted chance of a win, draw or loss**. Below it is the full war history (tracked wars plus the clan's public war log), filterable by result, war type and opponent. Results only appear once a war has ended.

![Wars](demo-images/wars.png)

Each tracked war opens a breakdown: scoreboard, prediction (with how it was calculated), averages, three-stars, attacks left or missed, bases to clean up, and the line-up three ways: **our attacks**, **their attacks**, and **base-by-base matchups**. Export any war to Excel or PDF.

![War detail](demo-images/war-detail.png)

#### War plan
Regular wars (two attacks each) have a **war plan** on the war page, shared inside the clan. Plans are **private to clan members**: you need to be signed in (see [Clan accounts](#accounts-security-model)) with a player who is in the clan right now to see them (everyone else sees "Sign in as a clan member to see war plans"; the rest of the war page stays public). By default it's **mirror**: everyone's target is the enemy base at their own map position. Leaders and Co-Leaders (signed in) can:
- see the line-up as a table (position, name, Town Hall, opted out, targets). Each member's targets show as chips with an **×** to remove; **+ Add target** lists only bases nobody has yet (position, name, Town Hall), up to two per member
- tick who is **opted out**, which frees their base
- change several members at once: tick them (the top box selects everyone who isn't opted out; Shift-click or the range picker selects a range), then **Move up/down by N** (each one's targets move N bases) or **Reset to mirror**. Anyone who'd land on a base held by someone not selected is left without one and named, so you can give them a target by hand. Two separate gaps take two moves (e.g. with #3 and #6 out: #4–#5 up 1, then #7 down up 2). Enemy bases nobody is attacking are listed in a table under the line-up

The rules are fixed and always apply (there's nothing to set): your first attack goes on your own base; a base nobody is assigned to (opted out, or never given to anyone) is free for anyone at any time; once 8 hours or less are left, anyone may hit a base its assigned attacker hasn't attacked; a base its attacker hit without three stars may be cleaned up with a second attack; anything else is a violation. **Check violations** opens the report below for that war.

![War plan](demo-images/war-plan.png)

The card shows who saved the plan and when. If two people edit at once, the second save is refused ("Someone else saved this plan") and offers to load the latest version, so nobody overwrites a plan they haven't seen. Once a war has ended its plan is part of the record: only the **Leader** can still change it.

All authenticated administrators may edit plans, even for ended wars; concurrent saves remain guarded.

#### How the prediction works
Every remaining attack is simulated 2,000 times (1,200 for wars bigger than 30 v 30):
- **Attacker skill.** Our clan's level comes from its war log. Each member is then adjusted up or down from that level by their own tracked attacks, allowing for the Town Halls they hit. The opponent's level comes from **their public war log**, which the Worker fetches when a war starts. If their log is private, it comes from how our recent opponents performed against us (a private log hides losses, so a win count alone isn't used).
- **Town Hall gap.** Attacking up is penalised and capped; attacking down helps a little.
- **Attack usage.** How often each side actually uses its attacks. Each simulation draws one usage level and pace for each clan (a clan tends to push or not as a whole), so a late comeback isn't averaged away.
- **Form.** Every run draws each clan's level from its recent wars, so good and bad days, perfect clears that end in draws, and upsets happen as often as they really do.

**It adapts as the war goes on.** Each clan's form is re-weighted by how well it explains the attacks already made, each attacker's skill moves toward how they're doing, and attacks not made yet count for less as battle day runs out. A clan behind the usual pace may be one that doesn't use its attacks, or one that attacks at the last minute; the model weighs both by how well they explain the attacks made so far (the opponent is assumed more likely to be a late attacker, since their habits are unknown).

**100% only when it's settled.** The chances show 100% or 0% only once no remaining attack can change the result (the trailing clan can't catch up even by three-starring every open base with every attack left). Otherwise a near-certain result shows as >99% or <1%. The Worker records how far the war has got every hour, so the model also learns when your wars' attacks usually happen.

**It learns across wars.** Before each prediction, the model replays its own pre-war predictions for up to 20 earlier tracked wars and compares them with the results. If it keeps over- or under-rating us, or a kind of opponent (public vs. private war log), it corrects for that, weighted toward recent wars and cautiously while there are only a few.

**The pre-war prediction stays visible.** During battle day the current war shows the live chances and the ones from before battle. The war page charts the chances attack by attack, and once a war ends it shows what was predicted against the result. The Wars page has a **prediction track record** for recent tracked wars, with an accuracy score.

Stars already on the board are kept; only the remaining attacks are simulated. Pre-war predictions are recalculated from what was known before the war started (earlier wars and the opponent's profile), so they show what the current model would have said then.

### <img src="demo-images/icons/cwl.svg" width="20" height="20" alt=""> CWL
Clan War League is captured every hour during league week:
- **Standings & rounds:** group table (with the +10 star war-win bonus, W-L-D, destruction) and our result in each round
- **Member scorecard:** a spreadsheet of every lineup slot per round (target, Town Hall gap, stars, destruction, missed attacks, stars conceded), scored with **rules you set** (points per star, per % destruction, three-star bonus, attacking up, missed attack, defense)

The scorecard's **Excel export keeps the scoring live**: the weights sit on a *Scoring* sheet, every attack's score is a formula, and the summary uses `SUMIFS`, so you can keep adjusting the rules in Excel.

The API only exposes the current season's group, so CWL history starts from the first league after deployment.

![CWL standings](demo-images/cwl.png)

![CWL scorecard](demo-images/cwl-scorecard.png)

### <img src="demo-images/icons/reports.svg" width="20" height="20" alt=""> Reports
Pick a report, view it, export it to **Excel or PDF**. Exports are styled like the site: a dark header with the clan's badge, name, tag, level and member count, gold accents and dark table headers (the PDF repeats the header and adds page numbers on every page; every Excel sheet has it above a frozen, filterable table).

| Report | What's in it |
|---|---|
| Member war performance | Attacks used/missed, usage %, stars, avg stars, 3-star rate, avg destruction, TH targeted, stars conceded. Filter by time range, war type, current/former members |
| Clan war statistics | Record and win rate, star rate, wins/losses/draws by month, stars won per war, every war result |
| Prediction track record | How the pre-war predictions of recent tracked wars compared with the results, with an accuracy score |
| War plan violations | Every attack of one war (or the last 5, 10 or all tracked regular wars) checked against its war plan: on target, allowed (open base, free base or clean-up), violation or can't tell, plus missed attacks and opted-out members who attacked anyway. Per-member summary and the reason for each verdict. Wars without a saved plan use mirror with nobody opted out. Clan members only (signed in) |
| CWL scorecard | The scorecard above, for any recorded season |
| Membership | Members per day, weekly joins/departures, roster change log, tenure |
| Donations | Donated, received, net and ratio for any snapshot date |
| Inactive members | Current members who missed war attacks, donated few troops or received few troops over a time range, one table per signal, with adjustable thresholds; donations are summed across season resets and counted only since a member joined. Filter by war type |
| Raid Weekends | Capital gold per weekend and a player-by-weekend gold sheet |
| Clan Games | Clan points, reward tiers reached, participants, bonus earned and maxed per Clan Games, a chart of clan points against the top tier, and every player's points across the last 3, 6, 12 or all tracked Clan Games. Filter by current/former members |
| Roster composition | Town Hall levels, roles and leagues |

![Reports](demo-images/reports.png)

![Clan war statistics](demo-images/report-war-stats.png)

### <img src="demo-images/icons/members.svg" width="20" height="20" alt=""> Members & player profiles
Search, filter by role, sort, and look at the roster on any past date. Each player has a profile: tenure, war attacks and misses, average stars, capital gold, donations over time and every war attack, also exportable.

![Members](demo-images/members.png)

![Player profile](demo-images/player.png)

### <img src="demo-images/icons/raids.svg" width="20" height="20" alt=""> Raids
Per-weekend player summary (attacks, capital gold, stars, damage), our raids on other capitals, and defenses.

![Raids](demo-images/raids.png)

### Clan Games
Each Clan Games gets a page with every member's points, the clan total against the six reward tiers, who earned the bonus reward (4,000 points), who maxed out at 10,000 (extra points only add to the clan total) and who hasn't started, with Excel and PDF export. Past games stay selectable.

The Clash of Clans API has no Clan Games endpoint (and no schedule), so points come from each player's **Games Champion** achievement, which counts every Clan Games point they have ever earned and only moves while Clan Games run. Every member is read every 6 hours, all month. The first time anyone's value rises, the games have started: each member's last reading from before then is their baseline, and members are read every 30 minutes. Once nobody's value has changed for 36 hours, the games are over. Points are the latest value minus the baseline, so no dates are assumed and points earned before the start was noticed still count. Members with no reading from before the start (joined during the games, or a deployment that began mid-games) are marked **Joined late**: points they earned before their first reading are missing. Points earned for another clan during the same games count too, since the achievement can't tell them apart.

![Clan Games](demo-images/games.png)

### Blacklist & alerts
Leaders and Co-Leaders (signed in) keep a **blacklist** of players removed for breaking clan rules: search a tag (or paste the game's share link), check it's the right player, and add a reason. Whenever a blacklisted player is in the clan again (checked every 5 minutes while the list has entries, and at every hourly sync), an **alert** appears on the bell in the header for every Leader and Co-Leader, and stays until someone marks it handled, even if the player has left again. The list and its alerts are visible only to Leaders and Co-Leaders, and new accounts wait an hour before they can change it, like war plans.

![Blacklist](demo-images/blacklist.png)

### <img src="demo-images/icons/mobile.svg" width="20" height="20" alt=""> Mobile, light/dark and accessibility
- Bottom tab bar on phones; on desktop a rail of square icon buttons down the left. Pages with several views (CWL, Raids, a war's line-up) switch between them with a sub-menu centred above the view
- Light and dark themes: follows the device, with a toggle in the header
- Built for keyboard and screen readers: skip link, landmarks, labelled controls and charts, sortable tables announced with `aria-sort`, visible focus, and reduced-motion support. Every page passes an automated WCAG 2.1 AA audit (axe-core) in both themes, at phone and desktop widths

<p>
<img src="demo-images/mobile.png" alt="Mobile, dark" width="280">
<img src="demo-images/mobile-light.png" alt="Mobile, light" width="280">
</p>

![Light mode](demo-images/light.png)

### Administrator access

The dashboard requires the shared password. Every signed-in administrator has all management rights. Individual identity is not verified; new edits are attributed to the shared Admin account.

## How it works

```
Cloudflare Worker (worker/)
 ├─ Cron trigger, 5 min  ─► Clash of Clans API (via RoyaleAPI proxy) ─► D1 database
 ├─ /api/*                ─► JSON from D1 for the dashboard
 └─ everything else       ─► static dashboard (public/)
```

Each hourly run stores:
- the clan profile and roster (one snapshot per day, so membership and donations can be charted over time)
- the current war, plus the opponent's clan profile and public war-log summary (for the prediction)
- the CWL group and all of its wars
- the latest raid weekends
- the public war log, which is also used to finalise wars whose last snapshot was taken before they ended

**Around war deadlines** the cron runs every 5 minutes. On the hour it does the full collection above; the other runs check the database (no API calls) and only refresh our wars when one is in its last 30 minutes, the 15 minutes after it ends, or the 10 minutes before its bases open to anyone under the war plan's hours-left rule. The API only shows a finished war until the clan starts its next search, so this is what captures the final attacks. CWL wars and raid weekends stay available after they end, so they don't need it.

**Clan Games readings** happen in the 5-minute runs, not the hourly one (which already uses most of the Worker's 50 outgoing requests per run): each reads up to 20 members whose reading is due (every 6 hours, or every 30 minutes while Clan Games run), oldest first. That's about 200 player lookups a day, and one row per member per Clan Games.

The API gives each attack an order but no time, so the hourly runs during battle day also record how many attacks had been made by then. The violations report uses this to tell whether an attack came before or after a base opened to anyone; when the hour can't settle it (or a war was tracked before this was recorded) the attack shows as **can't tell** rather than a guess.

The dashboard's data comes only from the scheduled job; the reload buttons just re-read the latest collected data. Additional calls to the Clash of Clans API are made for uncached, rate-limited blacklist player lookups.

Setup is zero-config on the database side: `wrangler deploy` creates the D1 database, and the Worker creates its tables on first use. On a brand-new deployment the Worker also runs a first collection as soon as the site is opened, retrying every 5 minutes until it succeeds, so you don't have to wait for the top of the hour. Collections never overlap: each run takes a lease in the database first (a run that dies frees it after 10 minutes).

**Staying inside the free tier.** Page loads are cheap on purpose (D1 allows 5 million rows read a day, and a request gets 10 ms of CPU):
- the public data endpoints are cached at Cloudflare's edge until the next collection, so repeat visits don't touch the database at all (the cache key is the URL plus the time of the last collection; nothing that depends on who is signed in is cached)
- membership history (joins, departures, join dates) is worked out once per collection and stored ready to serve, instead of being recomputed from every daily roster on each request
- wars are sent as stored, without decoding and re-encoding them; for other clans' CWL wars only the scores are kept
- donation history covers at most the last 400 days per request

## Accounts: security model

The Worker requires a valid server-side session for every data or management API. The static login shell contains no clan data. Password attempts are limited per source IP and globally in 15-minute windows; passwords are never recorded. Sessions use random 256-bit identifiers, keyed hashes in D1, and Secure, HttpOnly, SameSite=Strict cookies. Sessions expire after seven days; logout revokes the session, and changing the password invalidates existing sessions. All writes require same-origin Origin plus X-Requested-With. Responses containing clan data are private and not cached by browsers or shared intermediaries.

All administrators have identical permissions. There is no individual attribution or individual revocation: rotate the shared password if it is disclosed. Legacy account tables are no longer used and are retained during migration to avoid deleting historical records. Old sign-in endpoints no longer work.

## API
| Endpoint | Returns |
|---|---|
| `GET /api/clan` | Latest clan profile with roster |
| `GET /api/members?date=YYYY-MM-DD` | Roster on a given day |
| `GET /api/members/dates` | Days with roster snapshots |
| `GET /api/wars` | Every tracked war of ours (regular + CWL) |
| `GET /api/cwl` | CWL seasons: the group and the other clans' wars (scores only, for the standings). Our own CWL wars are in `/api/wars` (`kind: "cwl"`, same `season`) |
| `GET /api/raids` | Raid Weekends |
| `GET /api/history` | Daily clan counters, joins/leaves, join dates, war log (built by each collection) |
| `GET /api/players/:tag` | One member's daily history |
| `GET /api/donations?from=YYYY-MM-DD` | Every member's daily donated/received counters from that day on. At most the last 400 days: an earlier or missing `from` is moved up, and the response's `from` says which day it starts on |
| `GET /api/clan-games` | `{ seasons: [{ season, start, end, lastChange, players: [{ tag, name, townHall, startValue, startAt, value, valueAt, inClan }] }] }`: the last 12 Clan Games, newest first. `start` is when the first points were seen, `end` (null while they run) when the last ones were. Points are `value - startValue` |
| `GET /api/status` | The last collection: start/finish times and each step's `ok` or `error: <short reason>` |
| `GET /api/war-plans` | All saved war plans by war id, plus the clan's default rules. Signed-in administrators only |
| `GET /api/war-plans/:id` | One war's plan (`null` if none is saved) and the default rules. Signed-in administrators only |
| `PUT /api/war-plans/:id` | Save a regular war's plan: `{ strategy: "mirror" \| "custom", optedOut: [tag], assignments: { memberTag: [enemyTag] }, rules: { openHoursLeft, cleanupSecondAttackOnly }, expectedUpdatedAt }`. Signed-in administrators only; every tag must be in that war, each enemy base can be assigned once. `expectedUpdatedAt` is the `updatedAt` of the plan you loaded (`null` if there was none); if someone saved since, the answer is `409`. Returns the plan with `updatedAt` and `updatedBy: { tag, name }` |
| `PUT /api/war-plans/defaults` | Save the default rules: `{ rules: { ... } }`. Administrators only. Wars that have already ended keep the rules they had |
| `GET /api/blacklist` | Blacklist entries and alerts. Signed-in administrators only |
| `GET /api/blacklist/lookup/:tag` | Who a tag is (name, Town Hall, clan), from the Clash of Clans API, cached and rate-limited. Administrators only |
| `PUT /api/blacklist/:tag` | Add or edit an entry with its reason. Administrators only |
| `DELETE /api/blacklist/:tag` | Remove an entry. Administrators only |
| `POST /api/blacklist/alerts/:id/handled` | Mark an alert handled (clears it for everyone). Administrators only |
| `GET /api/auth/me` | Current shared administrator or null; sign-in configuration status |
| `POST /api/auth/login` | JSON password; creates an administrator session |
| `POST /api/auth/logout` | Revokes this session |
| `POST /api/auth/logout-all` | Revokes all sessions |

`POST` and `PUT` requests need `Content-Type: application/json`, `X-Requested-With: fetch` and a same-origin `Origin` header. Bodies are limited to 4 KB for the account endpoints and 16 KB for war plans. Errors are `{ error, field?, code? }` with a 4xx status, or `502`/`503` when Clash of Clans can't be reached or a site-wide limit is reached (with `Retry-After`); unexpected failures are a plain `500 { "error": "Something went wrong." }` (details only in the Worker's logs). War-plan responses are `Cache-Control: private, no-store`; all data responses require authentication and use private, no-store browser caching.

## Project layout
```
public/       Static dashboard (HTML, CSS, JS modules; no build step)
  js/views/   One module per page
  js/predict.js  War outcome simulation
  _headers    Security headers for the static files
  privacy.html, terms.html  Privacy Policy and Terms of Service (/privacy, /terms)
worker/       Cloudflare Worker: API, scheduled collector, D1 schema
  auth.js     Shared password authentication and server-side sessions
scripts/     demo-seed.mjs: demo data ("Seeded Clan") for the local database (npm run demo)
demo-images/ README screenshots (demo data)
wrangler.toml Worker name, clan tag, cron schedule, D1 binding
```
