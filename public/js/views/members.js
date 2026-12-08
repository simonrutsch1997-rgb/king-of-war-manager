import { t as tr } from "../i18n.js";
/**
 * Members: searchable, filterable roster for any snapshot date.
 */
import { store, members, fetchMembersOn } from '../store.js';
import { esc, assetUrl, num, thImg, roleNames, roleWeight, fmtDate, debounce, icons, leagueName } from '../util.js';
import { seg, bindToggle, select, bindSelect, noDataMessage } from '../ui.js';
import { readRules, currentActivityRows, statuses } from '../activity-data.js';
import { memberNav } from './member-nav.js';
import { loadOffense, rushBadge, scoreText } from '../scouting.js';

const state = { role: 'all', sort: 'league', q: '', date: null, list: null };

const SORTS = [
    { value: 'league', label: tr("League & trophies") },
    { value: 'th', label: tr("Town Hall") },
    { value: 'donations', label: tr("Donated") },
    { value: 'received', label: tr("Received") },
    { value: 'role', label: tr("Role") },
    { value: 'name', label: 'Name' }
];

const sorters = {
    league: (a, b) => ((b.leagueTier?.id || b.league?.id || 0) - (a.leagueTier?.id || a.league?.id || 0)) || (b.trophies - a.trophies),
    th: (a, b) => b.townHallLevel - a.townHallLevel || b.expLevel - a.expLevel,
    donations: (a, b) => b.donations - a.donations,
    received: (a, b) => b.donationsReceived - a.donationsReceived,
    role: (a, b) => (roleWeight[b.role] || 0) - (roleWeight[a.role] || 0) || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name)
};

function card(m, status, profile, showOffense) {
    const league = m.leagueTier || m.league;
    const statusLabel = status ? tr(statuses[status][1]) : null;
    return `<a class="member-card${status ? ` activity-status-${status}` : ''}"${statusLabel ? ` title="${esc(statusLabel)}"` : ''} href="#/members/${encodeURIComponent(m.tag.slice(1))}">
        <img class="th-img" src="${thImg(m.townHallLevel)}" alt="${tr("Town Hall {0}", m.townHallLevel)}">
        <div class="li-main">
            <p class="li-title">${esc(m.name)}</p>
            ${statusLabel ? `<span class="sr-only">${esc(tr("Status"))}: ${esc(statusLabel)}</span>` : ''}
            <p class="li-sub">${roleNames[m.role] || ''} · TH${m.townHallLevel} · XP ${m.expLevel}</p>
            <p class="member-stats"><span>${tr("Donated")} <b>${num(m.donations)}</b></span><span>${tr("Received")} <b>${num(m.donationsReceived)}</b></span></p>
            ${showOffense ? `<div class="member-offense">${rushBadge(profile,m.townHallLevel)}</div>${profile?.categories && profile.th===m.townHallLevel ? `<div class="member-offense-mini">${['heroes','troops','spells','pets'].map(k=>'<span>'+tr({heroes:'Heroes',troops:'Troops',spells:'Spells',pets:'Pets'}[k])+' '+scoreText(profile.categories[k]?.score)+'</span>').join('')}</div>` : ''}` : ''}
        </div>
        <div class="league">
            ${league?.iconUrls?.small ? `<img src="${esc(assetUrl(league.iconUrls.small))}" alt="">` : '<span class="league-icon-gap"></span>'}
            <span class="league-name">${esc(leagueName(league?.name))}</span>
            <span class="league-trophies" aria-label="${tr("{0} trophies", m.trophies)}">${icons.trophy}${num(m.trophies)}</span>
        </div>
    </a>`;
}

export function render(root) {
    if (!store.clan) { root.innerHTML = `<h1 class="page-title">${tr("Members")}</h1><div class="stack">${memberNav('roster')}${noDataMessage()}</div>`; return; }
    const latest = store.memberDates[0];
    if (!state.date || !store.memberDates.includes(state.date)) { state.date = latest; state.list = null; }
    const roster = () => state.list || members();

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Members")}</h1><p class="page-sub" id="memberCount"></p></div>
        </div>
        <div class="stack">
            ${memberNav('roster')}
            <div class="controls">
                <label class="field" style="flex:1;min-width:200px"><span>${tr("Search")}</span>
                    <input class="input" type="search" id="memberSearch" placeholder="${tr("Player name or tag")}" value="${esc(state.q)}" autocomplete="off"></label>
                ${select('sort', tr("Sort by"), SORTS, state.sort)}
                ${select('date', tr("Roster on"), store.memberDates.map((d, i) => ({ value: d, label: i === 0 ? tr("{0} (latest)", fmtDate(d)) : fmtDate(d) })), state.date)}
            </div>
            ${seg('role', tr("Filter by role"), [{ value: 'all', label: tr("All") }, { value: 'leader', label: tr("Leader") }, { value: 'coLeader', label: tr("Co-leaders") }, { value: 'admin', label: tr("Elders") }, { value: 'member', label: tr("Members") }], state.role)}
            <div id="memberGrid"></div>
        </div>`;

    const grid = root.querySelector('#memberGrid');
    let alive = true;
    let statusByTag = new Map();
    const profiles = {};
    let rosterRequest = 0;
    const draw = () => {
        const q = state.q.trim().toLowerCase();
        const all = roster();
        const list = all
            .filter(m => state.role === 'all' || m.role === state.role)
            .filter(m => !q || m.name.toLowerCase().includes(q) || m.tag.toLowerCase().includes(q))
            .sort(sorters[state.sort]);
        grid.innerHTML = list.length ? `<div class="member-grid">${list.map(m => card(m, state.date === latest ? statusByTag.get(m.tag) : undefined, profiles[m.tag], state.date === latest)).join('')}</div>` : ("<p class=\"empty\">" + tr("No members match.") + "</p>");
        root.querySelector('#memberCount').textContent = `${list.length === all.length ? tr("{0} members", all.length) : tr("{0} of {1} members", list.length, all.length)}${state.date !== latest ? tr(" on {0}", fmtDate(state.date)) : ''}`;
    };

    bindToggle(root, 'role', v => { state.role = v; draw(); });
    bindSelect(root, 'sort', v => { state.sort = v; draw(); });
    bindSelect(root, 'date', async v => {
        const request = ++rosterRequest;
        const list = v === latest ? null : (await fetchMembersOn(v)).members;
        if (!alive || request !== rosterRequest) return;
        state.date = v;
        state.list = list;
        draw();
    });
    root.querySelector('#memberSearch').addEventListener('input', debounce(e => { state.q = e.target.value; draw(); }, 120));
    draw();
    // Always use the same live rule evaluation as Management. Historical
    // snapshots remain neutral, since today's status is not a historical rating.
    readRules().then(({settings}) => {
        if (!alive) return;
        statusByTag = new Map(currentActivityRows(settings).map(r => [r.tag, r.status]));
        if (state.date === latest) draw();
    }).catch(err => console.error('Could not load member activity status', err));
    loadOffense(members(), data=>{Object.assign(profiles,data);if(state.date===latest)draw();},()=>alive);
    return () => { alive = false; };
}
