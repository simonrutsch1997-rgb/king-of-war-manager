import {analysisMetrics} from './analysisDetails.js';
import {playerIdentityHtml,playerStatCardHtml,playerProfileHref} from './playerCard.js';
import {uiText} from '../i18n.js';
import {viewState} from '../navigation-state.js';
import {riskBadge,rushReason} from './rushRisk.js';
import {performanceProfiles} from '../member-performance.js';
import {leagueIconHtml} from '../league-display.js';
import { t as tr } from "../i18n.js";
/**
 * Members: filterable roster for any snapshot date.
 */
import { store, members, fetchMembersOn, fetchMemberSignins, canViewMemberValue, canSeeSignins } from '../store.js';
import { esc, assetUrl, num, roleNames, roleWeight, fmtDate, icons, leagueName } from '../util.js';
import { select, bindSelect, noDataMessage, kpiContent } from '../ui.js';
import { statuses } from '../activity-data.js';
import {readManagementAssessment} from '../management-data.js';
import {recommendationLabels,recommendationTones,recommendationPriority} from '../management-assessment.js';
import {activityBadge} from '../member-activity.js';
import { newMemberBadge, compareJoinDates } from '../member-new.js';
import { memberNav } from './member-nav.js';
import { loadOffense, rushBadge, scoreText, offenseScoreColor } from '../scouting.js';



const ROLE_FILTERS = [
    {value:'all',label:tr('All')},
    {value:'leader',label:tr('Leader')},
    {value:'coLeader',label:tr('Co-leaders')},
    {value:'admin',label:tr('Elders')},
    {value:'member',label:tr('Members')}
].map(r=>({...r,value:'role:'+r.value}));
const SORTS = [
    { value: 'league', label: tr("League & trophies") },
    {value:'priority',label:tr('Action needed')},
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

export function card(m, status, profile, showOffense, value, joined, now=Date.now(), showValue=canViewMemberValue(), signedIn=null, showSignins=canSeeSignins(), activity=null, assessment=null, mode=null, performance=null) {
    const newBadge = showOffense ? newMemberBadge(joined,now) : '';
    const league = m.leagueTier || m.league;
    const statusLabel = status ? tr(statuses[status][1]) : null;
    const kick=showValue&&['recruitKick','kickReview'].includes(assessment?.recommendation);
    const inactive=showValue&&activity?.state==='flagged';
    const prominent=showValue&&(assessment?['recruitKick','kickReview','warn','watch'].includes(assessment.recommendation):inactive||status==='violation');
    const statusShort={active:uiText("Aktiv"),review:uiText("Auffällig"),violation:uiText("Regelverstoß"),unknown:uiText("Unklar"),grace:uiText("Schonfrist"),unrated:uiText("Unbewertet")};
    const alert=assessment&&showValue?tr(recommendationLabels[assessment.recommendation]):statusShort[status];
    const alertDetail=[statusLabel,showValue&&assessment?.recommendation?tr(recommendationLabels[assessment.recommendation]):null,inactive?(uiText("Keine beobachtete Aktivität seit")+" ")+activity.days+(" "+uiText("Tagen (kein Login-Zeitpunkt)")):null].filter(Boolean).join(' · ');
    const modern=!!mode&&showValue;
    const rushValue=assessment?.rush?assessment.rush.offense:profile?.th===m.townHallLevel?profile?.score:null;
    const categoryLabels = {heroes:'Heroes',troops:'Troops',spells:'Spells',pets:'Pets',...(mode?{equipment:'Hero equipment'}:{})};
    const categories = profile?.th===m.townHallLevel ? profile?.categories : null;
    const valueTitle = tr('Clan value')+(value?.provisional?' · '+tr('Provisional rating'):'');
    return `<a class="member-card${modern?' member-kpi-card':''}${modern&&prominent?(kick?' member-alert-kick':(assessment?.recommendation==='warn'||!assessment&&status==='violation')?' member-alert-violation':' member-alert-inactive'):''}${showValue&&assessment?.recommendation==='recruitKick'?' member-recruit-reject':''}${status ? ` activity-status-${status}` : ''}"${statusLabel ? ` title="${esc(statusLabel)}"` : ''} href="#/members/${encodeURIComponent(m.tag.slice(1))}">
        <div class="member-card-head">
            ${playerIdentityHtml({name:m.name,tag:m.tag,th:m.townHallLevel,size:'large',className:'member-identity',contentClass:'li-main',contentHtml:`
                    ${modern?`<div class="member-name-row"><p class="li-title" title="${esc(m.name)}">${esc(m.name)}</p>${newBadge}</div>`:`<p class="li-title" title="${esc(m.name)}">${esc(m.name)}</p>`}
                    ${statusLabel ? `<span class="sr-only">${esc(tr("Status"))}: ${esc(statusLabel)}</span>` : ''}
                    ${newBadge&&!modern? `<p class="li-sub member-role-line"><span>${roleNames[m.role] || ''}</span>${newBadge}</p>` : `<p class="li-sub">${roleNames[m.role] || ''}</p>`}
                    <p class="li-sub">TH ${m.townHallLevel} · XP ${m.expLevel}</p>
                `})}
            <div class="league">
                ${leagueIconHtml(league,"player",24)||'<span class="league-icon-gap"></span>'}
                <span class="league-name" title="${esc(leagueName(league?.name))}">${esc(leagueName(league?.name))}</span>
                <span class="league-trophies" aria-label="${tr("{0} trophies", m.trophies)}">${icons.trophy}${num(m.trophies)}</span>
            </div>
        </div>
        ${showOffense ? `<div class="member-card-metrics">
            ${modern?`<div class="member-alert-strip ${prominent?'is-alert':''}" title="${esc(alertDetail)}"><strong>${esc(alert||statusShort[status]||uiText("Status offen"))}</strong><span>${inactive&&(kick||status==='violation')?esc(activity.days+(" "+uiText("T. ohne Aktivität"))):alert&&statusShort[status]&&alert!==statusShort[status]?esc(statusShort[status]):''}</span></div>
            <div class="member-card-badges member-core-kpis">
              <div class="member-kpi" title="${esc(valueTitle)}"><span>${uiText("Score")}</span><strong>${value?.score==null?'—':num(value.score,0)+'<small>/100</small>'}${value?.provisional?' ~':''}</strong>${kpiBar(value?.score,'var(--accent)')}</div>
              <div class="member-kpi" title="${esc((uiText("Offensivfortschritt · Referenz TH")+" ") +(profile?.target??'—')+(profile?.stale?' · Veraltet':'')+(" "+uiText("· hoher Wert = besser")))}"><span>${uiText("Offensivausbau")}</span><strong style="color:${offenseScoreColor(rushValue)}">${scoreText(rushValue)}</strong>${kpiBar(rushValue,offenseScoreColor(rushValue))}</div>
            </div>
            ${assessment?.rush?`<div class="member-tool-status" title="${esc(rushReason(assessment.rush))}">${uiText("Defensivrisiko ·")} ${riskBadge(assessment.rush.defense)} ${assessment.rush.defense.score==null?'—':assessment.rush.defense.score+'/100'}</div>`:''}
            ${performanceMetrics(mode,performance,assessment,profile,showValue,categories)}
            ${showSignins?`<div class="member-tool-status" title="${esc(tr(signedIn===true?'Member has signed in at least once with a village export':signedIn===false?'Member has not signed in with a village export yet':'Member sign-in status unavailable'))}">Tool · ${signedIn===true?uiText("Aktiv"):signedIn===false?uiText("Offen"):'—'}</div>`:''}
            `:`<div class="member-card-badges">
                ${showValue ? `<span class="badge" title="${esc(valueTitle)}">${tr('Clan value')} ${value?.score==null?'—':num(value.score,0)+'/100'}${value?.provisional?' ~':''}</span>` : ''}
                ${rushBadge(profile,m.townHallLevel)}
                ${showValue?activityBadge(activity):''}
                ${showValue&&assessment&&['watch','warn','kickReview','absence','recruitKick'].includes(assessment.recommendation)?`<span class="badge ${recommendationTones[assessment.recommendation]}" title="${esc(tr('Rule violations')+': '+assessment.failures)}">${tr(recommendationLabels[assessment.recommendation])}</span>`:''}
                ${showSignins?`<span class="badge member-signin-badge${signedIn===true?' win':''}" title="${esc(tr(signedIn===true?'Member has signed in at least once with a village export':signedIn===false?'Member has not signed in with a village export yet':'Member sign-in status unavailable'))}">${tr(signedIn===true?'Tool: signed in':signedIn===false?'Tool: pending':'Tool: unknown')}</span>`:''}
            </div>
            ${showValue&&assessment?.recruitment?`<div class="recruitment-summary"><strong>${tr(assessment.recruitment.status==='reject'?uiText("Aufnahmekriterien nicht erfüllt"):assessment.recruitment.status==='unknown'?'Recruitment evidence incomplete':assessment.recruitment.status==='review'?'Review recruitment fit':'Recruitment fit')}</strong><span>${assessment.recruitment.status==='reject'?tr('Below clan, growth and promotion targets'):tr('Recruitment assessment')}</span></div>`:''}
            ${mode && mode!=='development'?performanceMetrics(mode,performance,assessment,profile,showValue):''}
            ${(!mode||mode==='development')? `<div class="member-offense-mini">${Object.entries(categoryLabels).map(([k,label])=>`<div class="member-offense-stat"><span>${tr(label)}</span><strong style="color:${offenseScoreColor(categories?.[k]?.score)}">${scoreText(categories?.[k]?.score)}</strong></div>`).join('')}</div>` : ''}`}
        </div>` : ''}
    </a>`;
}

const display=(n,d=0,suffix='')=>Number.isFinite(n)?num(n,d)+suffix:'—';
const pct=n=>Number.isFinite(n)?display(n*100,0,'%'):'—';
const kpiBar=(n,color='var(--good)')=>`<div class="member-kpi-bar" aria-hidden="true"><i style="width:${Number.isFinite(n)?Math.max(0,Math.min(100,n)):0}%;background:${color}"></i></div>`;
const metric=(label,value,detail)=>`<div class="member-kpi" title="${esc(detail||label)}"><span>${esc(label)}</span><strong>${value}</strong></div>`;
function combatDetails(m,p,mode,admin=false){
    if(!p)return '';
    const rows=[];
    if(p.attacks>0&&mode!=='combat'){
        if(mode!=='overall'||admin)rows.push([uiText("Angriffe"),display(p.attacks)]);
        if(mode!=='overall')rows.push([uiText("Ø Sterne"),display(p.avgStars,2)]);
        rows.push([uiText("Ø Zerstörung"),display(p.destruction,1,'%')]);
        if(mode!=='overall'||!admin)rows.push([uiText("Dreisternequote"),pct(p.triples)]);
    }
    if(p.observedAvailable&&mode!=='matrix'&&mode!=='activity')rows.push([uiText("Angriffsquote"),pct(p.observedUsage)],[uiText("Kriege"),display(p.observedWars)]);
    return analysisMetrics(m.name||m.tag,rows);
}
function rosterEntry(m,p,mode,admin,html){
    const details=combatDetails(m,p,mode,admin);
    // Reserve the same footer for every current player, including missing evidence.
    return p?'<article class="roster-analysis">'+html+details+'</article>':html;
}
function performanceMetrics(mode,p,r,profile,admin,categories){
    const row=(items)=>`<div class="member-kpi-row">${items.map(a=>metric(...a)).join('')}</div>`;
    if(mode==='development')return `<div class="member-kpi-section"><span class="member-section-label">${uiText("Ausbau")}</span>${[['heroes',uiText("Helden")],['troops',uiText("Truppen")],['spells',uiText("Zauber")],['pets',uiText("Begleiter")],['equipment','Equipment']].map(([key,label])=>{const n=categories?.[key]?.score;return `<div class="member-progress"><span>${label}</span>${kpiBar(n,offenseScoreColor(n))}<strong>${scoreText(n)}</strong></div>`;}).join('')}</div>`;
    if(mode==='combat')return `<div class="member-kpi-section"><span class="member-section-label">${uiText("Leistung")}</span><div class="member-kpi-hero"><span>${uiText("Ø Sterne")}</span><strong>${display(p?.avgStars,2,' ★')}</strong><small>${display(p?.attacks)} ${uiText("Angriffe")}</small></div>${row([[uiText("3-Sterne"),pct(p?.triples),uiText("Dreisternequote")],[uiText("Zerstörung"),display(p?.destruction,0,'%'),uiText("Ø Zerstörung")]])}${kpiBar(Number.isFinite(p?.triples)?p.triples*100:null)}</div>`;
    if(mode==='activity'&&admin)return `<div class="member-kpi-section"><span class="member-section-label">${uiText("Aktivität")}</span><div class="member-kpi-hero"><span title="${uiText("Bestätigte historische Angriffe aller verfügbaren Clans")}">${uiText("Angriffsquote")}</span><strong>${pct(p?.observedUsage)}</strong><small>${p?.observedAvailable?display(p.observedUsed)+' / '+display(p.observedAvailable):'—'} ${uiText("· Historie")}</small></div>${kpiBar(Number.isFinite(p?.observedUsage)?p.observedUsage*100:null)}${row([[uiText("Nichtangriffe"),display(r?.missed)],[uiText("Planverstöße"),display(r?.observedPlanPenaltyWars??r?.penalizedPlanWars)],['Raids',display(r?.raidRate,0,'%'),uiText("Raid-Teilnahme")],[uiText("Clanspiele"),display(r?.currentPoints)+(r?.gamesPartial?' ~':'')]])}</div>`;
    return `<div class="member-kpi-section"><span class="member-section-label">${uiText("Prognose")}</span>${row([[uiText("Kampfstärke"),display(p?.combat,2,' ★'),uiText("Erwartete Sterne gegen gleiches TH bei ausgeführtem Angriff")],[uiText("Zuverlässigkeit"),pct(p?.reliability),uiText("Prognostizierte Angriffszuverlässigkeit")]])}<span class="member-section-label">${uiText("Leistung")}</span>${row([[uiText("Ø Sterne"),display(p?.avgStars,2,' ★'),uiText("Historischer Sternedurchschnitt")],[uiText("3-Sterne"),pct(p?.triples),uiText("Historische Dreisternequote")]])}</div>`;
}
// A separate public renderer never consumes management assessments or thresholds.
export function sportingCard(m,performance=null,mode='overall'){
    const identity=card(m,null,null,false,null,null,Date.now(),false,null,false);
    if(!performance)return identity;
    const metrics=[['Attacks',display(performance.attacks)],['Average stars',display(performance.avgStars,2)],['Destruction',display(performance.destruction,1,'%')],['Triple rate',pct(performance.triples)]];
    const visible=mode==='combat'?metrics:metrics.slice(0,2);
    return identity.replace(/<\/a>\s*$/, '<div class="member-performance-metrics public-member-metrics">'+visible.map(([label,value])=>'<div><span>'+tr(label)+'</span><strong>'+value+'</strong></div>').join('')+'</div></a>');
}
const matrixZones=[
    {id:'reliable',title:uiText("Zuverlässig"),description:uiText("Kampfstärke ausbauen"),tone:'info',criteria:'< 2 ★ · ≥ 90 %'},
    {id:'top',title:uiText("Leistungsträger"),description:uiText("Stark und zuverlässig"),tone:'good',criteria:'≥ 2 ★ · ≥ 90 %'},
    {id:'development',title:uiText("Entwicklungsbedarf"),description:uiText("Kampf und Teilnahme verbessern"),tone:'bad',criteria:'< 2 ★ · < 90 %'},
    {id:'attendance',title:uiText("Kampfstark"),description:uiText("Teilnahme verbessern"),tone:'warn',criteria:'≥ 2 ★ · < 90 %'}
];
// Keep tactical forecasts separate from verified nominal participation.
export const MATRIX_MIN_MATCHUPS=3, MATRIX_MIN_WARS=3;
export function matrixZone(p){
    if(!Number.isFinite(p?.combat)||!Number.isFinite(p?.observedUsage))return 'unknown';
    if((p.matchupSamples??0)<MATRIX_MIN_MATCHUPS||(p.observedWars??0)<MATRIX_MIN_WARS)return 'provisional';
    return p.observedUsage>=.9?(p.combat>=2?'top':'reliable'):(p.combat>=2?'attendance':'development');
}
const matrixSort=(profiles)=>(a,b)=>{
    const score=m=>{const p=profiles.get(m.tag);return Number.isFinite(p?.combat)&&Number.isFinite(p?.observedUsage)?p.combat*p.observedUsage:-1;};
    return score(b)-score(a)||a.name.localeCompare(b.name);
};
export function matrixHtml(roster,profiles){
    const groups=new Map([...matrixZones.map(z=>[z.id,[]]),['unknown',[]],['provisional',[]]]);
    for(const m of roster)groups.get(matrixZone(profiles.get(m.tag))).push(m);
    for(const list of groups.values())list.sort(matrixSort(profiles));
    const unknown=groups.get('unknown'),provisional=groups.get('provisional');
    return `<section class="card member-matrix summary-frame"><div class="card-head"><div><h2 class="card-title">${uiText("Leistungsfelder")}</h2><p class="card-sub">${uiText("Kampfstärke und bestätigte Teilnahme")}</p></div><span class="badge">${roster.length-unknown.length-provisional.length}/${roster.length} belastbar</span></div>
    <div class="kpis matrix-kpis summary-frame-kpis">${[['all',uiText("Kader"),roster.length],['rated',uiText("Bewertet"),roster.length-unknown.length-provisional.length],['provisional',uiText("Vorläufig"),provisional.length],['unknown',uiText("Keine Daten"),unknown.length]].map(([id,label,n])=>`<button class="kpi member-status-button" type="button" data-matrix-zone="${id}" aria-pressed="false">${kpiContent(label,n)}</button>`).join('')}</div>
    <div class="matrix-axis-heading">${uiText("Angriffsquote ↑")}</div>
    <div class="matrix-quadrants">${matrixZones.map(z=>{const list=groups.get(z.id);return `<button type="button" class="matrix-cell matrix-cell-${z.tone}" data-matrix-zone="${z.id}" aria-pressed="false"><span class="matrix-cell-head"><strong>${z.title}</strong><b>${list.length}</b></span><span class="matrix-cell-desc">${z.description}</span><span class="matrix-cell-criteria">${esc(z.criteria)}</span><span class="matrix-cell-preview">${list.length?list.slice(0,3).map(m=>`<span>${esc(m.name)}</span>`).join('')+(list.length>3?`<span>+${list.length-3}</span>`:''):("<span>"+uiText("Keine Spieler")+"</span>")}</span><span class="matrix-cell-action">${uiText("Spieler ansehen →")}</span></button>`;}).join('')}</div>
    <div class="matrix-axis-heading matrix-axis-bottom">${uiText("Kampfstärke gegen gleiches TH →")}</div>
    <p class="note">${uiText("Vier gleichwertige Bewertungsfelder, keine lineare Skala. Grenzen: 2 erwartete Sterne und 90 % bestätigte Angriffsquote (alle verfügbaren Clans, reguläres Angriffskontingent). Mindestens")} ${MATRIX_MIN_MATCHUPS} ${uiText("Vergleichsangriffe und")} ${MATRIX_MIN_WARS} ${uiText("bestätigte Kriege für eine belastbare Einordnung. Keine automatische Regelbewertung.")}</p>
    <div class="matrix-selection" data-matrix-detail aria-live="polite"><p class="note">${uiText("Wähle ein Bewertungsfeld, um die zugehörigen Spieler mit ihren genauen Werten zu sehen.")}</p></div>
</section>`;
}
function bindMatrix(grid,roster,profiles){
    const detail=grid.querySelector('[data-matrix-detail]');if(!detail)return;
    const buttons=[...grid.querySelectorAll('[data-matrix-zone]')];
    const selected=viewState('matrix',()=>({zone:null}));
    buttons.forEach(b=>b.addEventListener('click',()=>{
        const id=b.dataset.matrixZone,active=b.getAttribute('aria-pressed')==='true';
        buttons.forEach(x=>x.setAttribute('aria-pressed',String(!active&&x===b)));
        selected.zone=active?null:id;
        if(active){detail.innerHTML=("<p class=\"note\">"+uiText("Wähle ein Bewertungsfeld.")+"</p>");return;}
        const list=roster.filter(m=>id==='all'||(id==='rated'?!['unknown','provisional'].includes(matrixZone(profiles.get(m.tag))):matrixZone(profiles.get(m.tag))===id)).sort(matrixSort(profiles));
        detail.innerHTML=`<div class="matrix-detail-head"><h3 class="card-title">${matrixZones.find(z=>z.id===id)?.title||({all:uiText("Kader"),rated:uiText("Bewertet"),provisional:uiText("Vorläufig"),unknown:uiText("Keine Daten")}[id]||uiText("Keine Daten"))}</h3><span class="badge">${list.length} ${uiText("Spieler")}</span></div><div class="matrix-detail-grid">${list.map(m=>{const p=profiles.get(m.tag);return playerStatCardHtml({href:playerProfileHref(m.tag),detailHtml:combatDetails(m,p,'matrix'),className:'matrix-selected-player',name:m.name,tag:m.tag,th:m.townHallLevel,metrics:[{value:display(p?.combat,2)+' ★',label:uiText('Prognose')},{value:pct(p?.observedUsage),label:uiText('Angriffsquote')}],footerHtml:esc((p?.matchupSamples??0)+' '+uiText('Vergleiche ·')+' '+(p?.observedAvailable?p.observedUsed+'/'+p.observedAvailable:'—')+' '+uiText('Angriffe ·')+' '+(p?.observedWars??0)+' '+uiText('Kriege'))});}).join('')||("<p class=\"note\">"+uiText("Keine Spieler in diesem Feld.")+"</p>")}</div>`;
    }));
    buttons.find(b=>b.dataset.matrixZone===selected.zone)?.click();
}
const unassessedStatuses=new Set(['unknown','grace','unrated']);
export function rosterStatusGroup(status){return unassessedStatuses.has(status)?'unratedGroup':status;}
export function rosterStatusTiles(people,assessments){
    const items=[['all','',uiText('Mitglieder')],['active','win',uiText('Regelkonform')],['review','warn',uiText('Auffällig')],['violation','loss',uiText('Verstöße')],['unratedGroup','draw',uiText('Keine Bewertung')]];
    return items.map(([key,tone,label])=>({key,tone,label,count:key==='all'?people.length:assessments.size?people.filter(m=>rosterStatusGroup(assessments.get(m.tag)?.status)===key).length:'—'}));
}
export function render(root,params={}) {
    const showValue=canViewMemberValue();
    const state=viewState('members',()=>({sort:'th',date:null,list:null,recommendation:showValue&&params.filter?.startsWith('rec:')?params.filter.slice(4):'all',status:showValue&&(statuses[params.filter]||params.filter==='unratedGroup')?rosterStatusGroup(params.filter):'all',mode:'overall'}));
    if(!showValue)params={...params,matrix:false};
    if(!showValue&&!['overall','combat'].includes(state.mode))state.mode='overall';
    if(!showValue&&state.mode==='activity')state.mode='overall';
    if (!showValue && ['value','priority'].includes(state.sort)) state.sort='league';
    if(!showValue)state.recommendation='all';
    state.status=rosterStatusGroup(state.status);
    if (!store.clan) { root.innerHTML = `<h1 class="page-title">${tr("Members")}</h1><div class="stack">${memberNav('roster')}${noDataMessage()}</div>`; return; }
    if(params.matrix){
        const roster=members(),cutoff=new Date().toISOString().replace(/[-:]/g,'');
        const profiles=performanceProfiles([...store.wars,...store.cwl.flatMap(s=>s.wars||[])],store.clan.tag,cutoff,roster,store.archiveWars,{matchupProfiles:store.matchupProfiles});
        root.innerHTML=`<div class="page-head"><div><h1 class="page-title">${tr('Performance matrix')}</h1><p class="page-sub">${uiText("Aktueller Kader ·")} ${roster.length} ${uiText("Spieler")}</p></div></div><div class="stack">${memberNav('matrix')}<div id="memberGrid">${matrixHtml(roster,profiles)}</div></div>`;
        bindMatrix(root.querySelector('#memberGrid'),roster,profiles);return;
    }
    const latest = store.memberDates[0];
    if (state.list === null || !state.date || !store.memberDates.includes(state.date)) { state.date = latest; state.list = null; }
    if(state.date!==latest&&state.sort==='new')state.sort='league';
    const roster = () => state.list || members();

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Members")}</h1><p class="page-sub" id="memberCount"></p></div>
        </div>
        <div class="stack">
            ${memberNav(params.matrix?'matrix':'roster')}
            <section class="card summary-frame member-roster-frame"><div class="controls section-filters">

                ${params.matrix?'':select('mode',uiText("Ansicht"),[{value:'overall',label:uiText("Übersicht")},{value:'combat',label:uiText("Kampf")},...(showValue?[{value:'activity',label:uiText("Aktivität")},{value:'development',label:uiText("Ausbau")}]:[])],state.mode)}
                ${showValue?select('recommendation',tr('Recommendation'),[{value:'all',label:tr('All')},...Object.entries(recommendationLabels).map(([value,label])=>({value,label:tr(label),tone:recommendationTones[value]}))],state.recommendation):''}
                ${select('sort', tr("Sort by"), SORTS.filter(s=>showValue||!['value','priority'].includes(s.value)), state.sort)}
                ${select('date', tr("Roster on"), store.memberDates.map((d, i) => ({ value: d, label: i === 0 ? tr("{0} (latest)", fmtDate(d)) : fmtDate(d) })), state.date)}
            </div>

            <div id="memberSummary"></div>
            ${showValue?`<p id="memberValueHint" class="note" hidden>${tr("Clan value is available for the current roster only.")}</p>`: ''}<div id="memberGrid"></div></section>
        </div>`;

    const grid = root.querySelector('#memberGrid');
    let alive = true;
    let assessments = new Map();
    let signedInTags = null;
    const profiles = {};
    let rosterRequest = 0;
    const cutoff=new Date().toISOString().replace(/[-:]/g,'');
    const performance=performanceProfiles([...store.wars,...store.cwl.flatMap(s=>s.wars||[])],store.clan.tag,cutoff,members(),store.archiveWars,{matchupProfiles:store.matchupProfiles});
    const summary=root.querySelector('#memberSummary');
    summary.addEventListener('click',e=>{const b=e.target.closest('[data-status]');if(!b)return;state.status=b.dataset.status;draw();});
    const draw = () => {

        const all = roster();
        summary.innerHTML=showValue&&state.date===latest?`<div class="kpis member-status-summary">${rosterStatusTiles(all,assessments).map(({key,tone,label,count})=>`<button class="kpi member-status-button ${tone}" data-status="${key}" aria-pressed="${state.status===key}">${kpiContent(esc(label),count)}</button>`).join('')}</div>`:'';

        const hint=root.querySelector('#memberValueHint');if(hint)hint.hidden=state.sort!=='value'||state.date===latest;
        const current=state.date===latest, values=current&&showValue?new Map([...assessments].map(([tag,r])=>[tag,r.value])):new Map();
        const filter=root.querySelector('[data-select="recommendation"]');if(filter){filter.disabled=!current; if(!current){state.recommendation='all';filter.value='all';}}
        const role=state.sort.startsWith('role:')?state.sort.slice(5):'all';
        const sortSelect=root.querySelector('[data-select="sort"]');
        const newOption=sortSelect?.querySelector?.('option[value="new"]');
        if(newOption)newOption.disabled=state.date!==latest;
        if(state.date!==latest&&state.sort==='new'){state.sort='league';if(sortSelect)sortSelect.value='league';}
        const severity=recommendationPriority;
        const sorter=state.sort==='priority'?(a,b)=>(severity[assessments.get(b.tag)?.recommendation]??-1)-(severity[assessments.get(a.tag)?.recommendation]??-1)||sorters.name(a,b):state.sort==='value'?(a,b)=>(values.get(b.tag)?.score??-1)-(values.get(a.tag)?.score??-1)||sorters.name(a,b):state.sort==='new'?(a,b)=>compareJoinDates(a,b,store.history?.joinedAt)||sorters.name(a,b):sorters[state.sort]||sorters.league;
        const list = all.filter(m=>(role==='all'||m.role===role)&&(!current||!showValue||state.status==='all'||rosterStatusGroup(assessments.get(m.tag)?.status)===state.status)&&(!current||!showValue||state.recommendation==='all'||assessments.get(m.tag)?.recommendation===state.recommendation)).sort(sorter);
        grid.innerHTML = params.matrix?(state.date===latest?matrixHtml(list,performance):'<p class="note">'+tr('Current roster only')+'</p>'):list.length ? `<div class="member-grid">${list.map(m => rosterEntry(m,current?performance.get(m.tag):null,state.mode,showValue,!showValue?sportingCard(m,current?performance.get(m.tag):null,state.mode):card(m, current&&showValue ? assessments.get(m.tag)?.status : undefined, profiles[m.tag], state.date === latest, values.get(m.tag), store.history?.joinedAt?.[m.tag], Date.now(), showValue, signedInTags?.has(m.tag) ?? null,canSeeSignins(),current&&showValue?assessments.get(m.tag)?.inactivity:null,current&&showValue?assessments.get(m.tag):null,state.mode,current?performance.get(m.tag):null))).join('')}</div>` : ("<p class=\"empty\">" + tr("No members match.") + "</p>");
        if(params.matrix&&state.date===latest)bindMatrix(grid,list,performance);
        root.querySelector('#memberCount').textContent = `${list.length === all.length ? tr("{0} members", all.length) : tr("{0} of {1} members", list.length, all.length)}${state.date !== latest ? tr(" on {0}", fmtDate(state.date)) : ''}`;
    };

    if(!params.matrix)bindSelect(root,'mode',v=>{state.mode=v;draw();});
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
    if(showValue)loadOffense(members(), data=>{Object.assign(profiles,data);if(state.date===latest)draw();},()=>alive);
    return () => { alive = false; };
}
