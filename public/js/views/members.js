import {leagueIconHtml} from '../league-display.js';
import { t as tr } from "../i18n.js";
/**
 * Members: filterable roster for any snapshot date.
 */
import { store, members, fetchMembersOn, fetchMemberSignins, canViewMemberValue, canSeeSignins } from '../store.js';
import { esc, assetUrl, num, thImg, roleNames, roleWeight, fmtDate, icons, leagueName } from '../util.js';
import { select, bindSelect, noDataMessage } from '../ui.js';
import { statuses } from '../activity-data.js';
import {readManagementAssessment} from '../management-data.js';
import {recommendationLabels,recommendationTones} from '../management-assessment.js';
import {activityBadge} from '../member-activity.js';
import { newMemberBadge, compareJoinDates } from '../member-new.js';
import { memberNav } from './member-nav.js';
import { loadOffense, rushBadge, scoreText, offenseScoreColor } from '../scouting.js';

const state = { sort: 'league', date: null, list: null, search:'', recommendation:'all' };

const ROLE_FILTERS = [
    {value:'all',label:tr('All')},
    {value:'leader',label:tr('Leader')},
    {value:'coLeader',label:tr('Co-leaders')},
    {value:'admin',label:tr('Elders')},
    {value:'member',label:tr('Members')}
].map(r=>({...r,value:'role:'+r.value}));
const SORTS = [
    { value: 'league', label: tr("League & trophies") },
    { value: 'th', label: tr("Town Hall") },
    { value: 'role', label: tr("Role") },
    { value: 'name', label: 'Name' },
    { value: 'value', label: tr('Clan value') },
    { value: 'new', label: tr('Newest members') },
    ...ROLE_FILTERS
];

const sorters = {
    league: (a, b) => ((b.leagueTier?.id || b.league?.id || 0) - (a.leagueTier?.id || a.league?.id || 0)) || (b.trophies - a.trophies),
    th: (a, b) => b.townHallLevel - a.townHallLevel || b.expLevel - a.expLevel,
    role: (a, b) => (roleWeight[b.role] || 0) - (roleWeight[a.role] || 0) || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name)
};

export function card(m, status, profile, showOffense, value, joined, now=Date.now(), showValue=canViewMemberValue(), signedIn=null, showSignins=canSeeSignins(), activity=null, assessment=null) {
    const newBadge = showOffense ? newMemberBadge(joined,now) : '';
    const league = m.leagueTier || m.league;
    const statusLabel = status ? tr(statuses[status][1]) : null;
    const categoryLabels = {heroes:'Heroes',troops:'Troops',spells:'Spells',pets:'Pets'};
    const categories = profile?.th===m.townHallLevel ? profile?.categories : null;
    const valueTitle = tr('Clan value')+(value?.provisional?' · '+tr('Provisional rating'):'');
    return `<a class="member-card${status ? ` activity-status-${status}` : ''}"${statusLabel ? ` title="${esc(statusLabel)}"` : ''} href="#/members/${encodeURIComponent(m.tag.slice(1))}">
        <div class="member-card-head">
            <div class="member-identity">
                <img class="th-img" src="${thImg(m.townHallLevel)}" alt="${tr("Town Hall {0}", m.townHallLevel)}">
                <div class="li-main">
                    <p class="li-title" title="${esc(m.name)}">${esc(m.name)}</p>
                    ${statusLabel ? `<span class="sr-only">${esc(tr("Status"))}: ${esc(statusLabel)}</span>` : ''}
                    ${newBadge? `<p class="li-sub member-role-line"><span>${roleNames[m.role] || ''}</span>${newBadge}</p>` : `<p class="li-sub">${roleNames[m.role] || ''}</p>`}
                    <p class="li-sub">TH${m.townHallLevel} · XP ${m.expLevel}</p>
                </div>
            </div>
            <div class="league">
                ${leagueIconHtml(league,"player",24)||'<span class="league-icon-gap"></span>'}
                <span class="league-name" title="${esc(leagueName(league?.name))}">${esc(leagueName(league?.name))}</span>
                <span class="league-trophies" aria-label="${tr("{0} trophies", m.trophies)}">${icons.trophy}${num(m.trophies)}</span>
            </div>
        </div>
        ${showOffense ? `<div class="member-card-metrics">
            <div class="member-card-badges">
                ${showValue ? `<span class="badge" title="${esc(valueTitle)}">${tr('Clan value')} ${value?.score==null?'—':num(value.score,0)+'/100'}${value?.provisional?' ~':''}</span>` : ''}
                ${rushBadge(profile,m.townHallLevel)}
                ${showValue?activityBadge(activity):''}
                ${showValue&&assessment&&['watch','warn','kickReview','absence'].includes(assessment.recommendation)?`<span class="badge ${recommendationTones[assessment.recommendation]}" title="${esc(tr('Rule violations')+': '+assessment.failures)}">${tr(recommendationLabels[assessment.recommendation])}</span>`:''}
                ${showSignins?`<span class="badge member-signin-badge${signedIn===true?' win':''}" title="${esc(tr(signedIn===true?'Member has signed in at least once with a village export':signedIn===false?'Member has not signed in with a village export yet':'Member sign-in status unavailable'))}">${tr(signedIn===true?'Tool: signed in':signedIn===false?'Tool: pending':'Tool: unknown')}</span>`:''}
            </div>
            <div class="member-offense-mini">${Object.entries(categoryLabels).map(([k,label])=>`<div class="member-offense-stat"><span>${tr(label)}</span><strong style="color:${offenseScoreColor(categories?.[k]?.score)}">${scoreText(categories?.[k]?.score)}</strong></div>`).join('')}</div>
        </div>` : ''}
    </a>`;
}

export function render(root) {
    const showValue=canViewMemberValue();
    if (!showValue && state.sort==='value') state.sort='league';
    if(!showValue)state.recommendation='all';
    if (!store.clan) { root.innerHTML = `<h1 class="page-title">${tr("Members")}</h1><div class="stack">${memberNav('roster')}${noDataMessage()}</div>`; return; }
    const latest = store.memberDates[0];
    if (state.list === null || !state.date || !store.memberDates.includes(state.date)) { state.date = latest; state.list = null; }
    if(state.date!==latest&&state.sort==='new')state.sort='league';
    const roster = () => state.list || members();

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Members")}</h1><p class="page-sub" id="memberCount"></p></div>
        </div>
        <div class="stack">
            ${memberNav('roster')}
            <div class="controls">

                <label class="field">${tr('Search players')}<input class="input" id="memberSearch" type="search" value="${esc(state.search)}" placeholder="${tr('Name')} / Tag"></label>
                ${showValue?select('recommendation',tr('Recommendation'),[{value:'all',label:tr('All')},...Object.entries(recommendationLabels).map(([value,label])=>({value,label:tr(label)}))],state.recommendation):''}
                ${select('sort', tr("Sort by"), SORTS.filter(s=>showValue||s.value!=='value'), state.sort)}
                ${select('date', tr("Roster on"), store.memberDates.map((d, i) => ({ value: d, label: i === 0 ? tr("{0} (latest)", fmtDate(d)) : fmtDate(d) })), state.date)}
            </div>

            ${showValue?`<p id="memberValueHint" class="note" hidden>${tr("Clan value is available for the current roster only.")}</p>`: ''}<div id="memberGrid"></div>
        </div>`;

    const grid = root.querySelector('#memberGrid');
    let alive = true;
    let assessments = new Map();
    let signedInTags = null;
    const profiles = {};
    let rosterRequest = 0;
    const draw = () => {

        const all = roster();
        const hint=root.querySelector('#memberValueHint');if(hint)hint.hidden=state.sort!=='value'||state.date===latest;
        const current=state.date===latest, values=current&&showValue?new Map([...assessments].map(([tag,r])=>[tag,r.value])):new Map();
        const filter=root.querySelector('[data-select="recommendation"]');if(filter){filter.disabled=!current; if(!current){state.recommendation='all';filter.value='all';}}
        const role=state.sort.startsWith('role:')?state.sort.slice(5):'all';
        const sortSelect=root.querySelector('[data-select="sort"]');
        const newOption=sortSelect?.querySelector?.('option[value="new"]');
        if(newOption)newOption.disabled=state.date!==latest;
        if(state.date!==latest&&state.sort==='new'){state.sort='league';if(sortSelect)sortSelect.value='league';}
        const sorter=state.sort==='value'?(a,b)=>(values.get(b.tag)?.score??-1)-(values.get(a.tag)?.score??-1)||sorters.name(a,b):state.sort==='new'?(a,b)=>compareJoinDates(a,b,store.history?.joinedAt)||sorters.name(a,b):sorters[state.sort]||sorters.league;
        const query=state.search.trim().toLocaleLowerCase();
        const list = all.filter(m=>(role==='all'||m.role===role)&&(!query||m.name.toLocaleLowerCase().includes(query)||m.tag.toLowerCase().includes(query))&&(!current||!showValue||state.recommendation==='all'||assessments.get(m.tag)?.recommendation===state.recommendation)).sort(sorter);
        grid.innerHTML = list.length ? `<div class="member-grid">${list.map(m => card(m, current&&showValue ? assessments.get(m.tag)?.status : undefined, profiles[m.tag], state.date === latest, values.get(m.tag), store.history?.joinedAt?.[m.tag], Date.now(), showValue, signedInTags?.has(m.tag) ?? null,canSeeSignins(),current&&showValue?assessments.get(m.tag)?.inactivity:null,current&&showValue?assessments.get(m.tag):null)).join('')}</div>` : ("<p class=\"empty\">" + tr("No members match.") + "</p>");
        root.querySelector('#memberCount').textContent = `${list.length === all.length ? tr("{0} members", all.length) : tr("{0} of {1} members", list.length, all.length)}${state.date !== latest ? tr(" on {0}", fmtDate(state.date)) : ''}`;
    };

    root.querySelector('#memberSearch').addEventListener('input',e=>{state.search=e.target.value;draw();});
    if(showValue)bindSelect(root,'recommendation',v=>{state.recommendation=v;draw();});
    bindSelect(root, 'sort', v => { state.sort = !showValue&&v==='value'?'league':v; draw(); });
    bindSelect(root, 'date', async v => {
        const request = ++rosterRequest;
        const list = v === latest ? null : (await fetchMembersOn(v)).members;
        if (!alive || request !== rosterRequest) return;
        state.date = v;
        state.list = list;
        draw();
    });
    draw();
    if(canSeeSignins())fetchMemberSignins().then(({tags}) => {
        if (!alive) return;
        signedInTags = new Set(tags);
        if (state.date === latest) draw();
    }).catch(err => console.error('Could not load member sign-in status', err));
    if(showValue)readManagementAssessment().then(result=>{
        if(!alive)return;
        assessments=new Map(result.rows.map(r=>[r.tag,r]));
        if(state.date===latest)draw();
    }).catch(()=>{});
    loadOffense(members(), data=>{Object.assign(profiles,data);if(state.date===latest)draw();},()=>alive);
    return () => { alive = false; };
}
