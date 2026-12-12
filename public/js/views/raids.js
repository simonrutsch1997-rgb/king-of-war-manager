import {uiText,locale} from '../i18n.js';
import {raidTotals,raidAttackLimit,raidHitStatistics,liveRaidMetrics,raidLogRows} from '../event-evidence.js';
import {leagueDisplay} from '../league-display.js';
import {eventNav} from './event-nav.js';
import { t as tr } from "../i18n.js";
/**
 * Raid weekends: per-player summary, our raids on other capitals, and defenses.
 * Route: #/raids or #/raids/<startTime>
 */
import { store, members } from '../store.js';
import { esc, assetUrl, icons, num, thImg, cocDay, parseCoc, fmtDate, fmtDay } from '../util.js';
import { seg, bindToggle, select, bindSelect, kpi, mountTable, tableData, exportButtons, noDataMessage } from '../ui.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';

import { chart, lineConfig, cssVar } from '../charts.js';

const state = { tab: 'summary' };
const pct = r => r == null ? '—' : num(r * 100, 1) + '%';
const fraction = (n, d) => n == null || d == null ? '—' : `${num(n)}/${num(d)}`;
const average = (rows, key) => {
    const known = rows.filter(r => r[key] != null);
    return { rate: known.length ? known.reduce((n,r) => n+r[key], 0)/known.length : null, count: known.length };
};

export function drawParticipation(body, rows) {
    const participation = average(rows, 'participationRate'), usage = average(rows, 'attackUsage');
    body.innerHTML = `
        <div class="kpis">
            ${kpi(tr('Avg raid participation'), pct(participation.rate), tr('{0} recorded weekends', participation.count))}
            ${kpi(tr('Avg attack usage'), pct(usage.rate), tr('{0} recorded weekends', usage.count))}
            ${kpi(tr('Last weekend participation'), pct(rows[0]?.participationRate), fraction(rows[0]?.memberParticipants, rows[0]?.rosterCount))}
        </div>
        <div class="chart-box"><canvas aria-label="${tr('Raid participation over time')}"></canvas></div>
        <div class="legend"><span><i style="background:var(--series-1)"></i>${tr('Member participation')}</span><span><i style="background:var(--series-2)"></i>${tr('Attack usage')}</span></div>
        <p class="note">${tr('Only completed weekends. Participation uses the recorded member roster on the start day (UTC); other raiders are counted separately. Attack usage is used attacks divided by the recorded attack allowance of participants, including unlocked bonus attacks. Missing data is not counted as zero; averages weight each available weekend equally.')}</p>
        <div class="stack"><div id="raidParticipationTable"></div></div>`;
    const chronological = [...rows].reverse();
    const canvas = body.querySelector('canvas');
    const config = lineConfig(chronological.map(r => fmtDay(parseCoc(r.startTime))), chronological.map(r => r.participationRate == null ? null : r.participationRate*100), {
        label:tr('Member participation'), yMin:0, yMax:100, yFormat:v=>v+'%', tooltipTitle:items=>fmtDate(parseCoc(chronological[items[0].dataIndex].startTime))
    });
    const first = config.data.datasets[0];
    first.fill = false;
    first.spanGaps = false;
    const color = cssVar('--series-2');
    config.data.datasets.push({...first, label:tr('Attack usage'), data:chronological.map(r=>r.attackUsage==null?null:r.attackUsage*100), borderColor:color, backgroundColor:color+'22', pointBackgroundColor:color});
    config.options.plugins.tooltip.callbacks.label = ctx => {
        const r = chronological[ctx.dataIndex];
        return ctx.datasetIndex === 0 ? `${tr('Member participation')}: ${pct(r.participationRate)} · ${fraction(r.memberParticipants,r.rosterCount)}` : `${tr('Attack usage')}: ${pct(r.attackUsage)} · ${fraction(r.used,r.available)}`;
    };
    if (rows.some(r => r.participationRate != null || r.attackUsage != null)) chart(canvas,config);
    else canvas.parentElement.replaceWith(Object.assign(document.createElement('p'),{className:'note',textContent:tr('No data')}));
    mountTable(body.querySelector('#raidParticipationTable'), { rows, sort:{key:'date',dir:'desc'}, caption:tr('Raid participation over time'), limit:10, noun:'rows', columns:[
        {key:'date',label:tr('Weekend'),value:r=>r.startTime,render:r=>`<a class="player-link" href="#/raids/${encodeURIComponent(r.startTime)}">${fmtDate(parseCoc(r.startTime))}</a>`},
        {key:'memberParticipants',label:tr('Member participation'),num:true,value:r=>r.memberParticipants,render:r=>fraction(r.memberParticipants,r.rosterCount)},
        {key:'participationRate',label:tr('Participation rate'),num:true,value:r=>r.participationRate,render:r=>pct(r.participationRate)},
        {key:'participants',label:tr('All raiders'),num:true,value:r=>r.participants},
        {key:'outside',label:tr('Other raiders'),num:true,value:r=>r.outside},
        {key:'used',label:tr('Attacks'),num:true,value:r=>r.used,render:r=>r.used==null?'—':r.available==null?num(r.used):fraction(r.used,r.available)},
        {key:'attackUsage',label:tr('Attack usage'),num:true,value:r=>r.attackUsage,render:r=>pct(r.attackUsage)}
    ]});
}

// A current roster is required to distinguish a departure from a failed load.
export function raidMembershipLabel(tag,raid) {
    const clan=store.clan, roster=clan?.memberList;
    if(!tag || store.dataAvailability?.clan===false || !Array.isArray(roster) ||
        (Number.isInteger(clan.members)&&roster.length!==clan.members))return "Kaderstand offen";
    if(roster.some(m=>m.tag===tag))return "Im Clan";
    return "Ausgetreten";
}

const membershipOrder={'Im Clan':0,'Kaderstand offen':1,'Ausgetreten':2};
export const raidMembershipTone=label=>({'Im Clan':'win','Kaderstand offen':'draw','Ausgetreten':'loss'})[label]||'draw';
export function raidMembershipBadge(label) {
    return '<span data-raid-membership="'+esc(label)+'">'+esc(uiText(label))+'</span>';
}

const validHall=n=>Number.isInteger(n)&&n>0?n:null;
const playerHall=m=>validHall(m?.townHallLevel)??validHall(m?.townhallLevel);
export function raidTownHall(player,raid) {
    const tag=player.tag;
    const direct=playerHall(player)??validHall(raid?.rosterTownHalls?.[tag]);
    if(direct||!tag)return direct;
    const current=playerHall(members().find(m=>m.tag===tag));
    if(current)return current;
    let latest='',hall=null;
    const observe=(date,n)=>{
        if(date&&validHall(n)&&date>=latest){latest=date;hall=n;}
    };
    for(const e of store.history?.events||[])if(e.tag===tag)observe(e.date,e.townHall);
    for(const r of store.raids||[]){
        if(r.startTime)observe(cocDay(r.startTime),
            validHall(r.rosterTownHalls?.[tag])??playerHall(r.members?.find(m=>m.tag===tag)));
    }
    for(const w of store.wars||[]){
        if(w.startTime)observe(cocDay(w.startTime),playerHall(w.clan?.members?.find(m=>m.tag===tag)));
    }
    const snapshot=store.history?.lastTownHalls?.[tag];
    observe(snapshot?.date,snapshot?.level);
    return hall;
}
export function raidMembershipOrder(tags,raid) {
    const ranks=new Map(Array.from(tags,tag=>[tag,membershipOrder[raidMembershipLabel(tag,raid)]]));
    return (a,b)=>ranks.get(a)-ranks.get(b);
}

function raidIdentity(m,raid,status) {
    const th=raidTownHall(m,raid);
    const hasHall=Number.isInteger(th)&&th>0;
    const icon=hasHall?`<img class="th-img" src="${thImg(th)}" alt="TH ${th}">`:`<span class="th-sm" aria-hidden="true">${icons.members}</span>`;
    return `<div class="member-identity">${icon}<div class="li-main"><p class="li-title">${esc(m.name)}</p><p class="li-sub">${[hasHall?'TH '+th:'',status].filter(Boolean).map(esc).join(' · ')}</p></div></div>`;
}

export function raidMemberCard(m,raid,status) {
    const eventTh=m.townHallLevel??m.townhallLevel??raid.rosterTownHalls?.[m.tag];
    const th=raidTownHall(m,raid);
    const membership=raidMembershipLabel(m.tag,raid);
    const label=[eventTh?'TH '+th:th?(uiText("Zuletzt TH")+" ")+th:'',status!==uiText('Erfasst')&&status!=='Erfasst'&&status!==membership?uiText(status):''].filter(Boolean).join(' · ');
    return `<a class="raid-participant" href="#/members/${encodeURIComponent(m.tag.slice(1))}">
        ${th?`<img class="th-img" src="${thImg(th)}" alt="">`:`<span class="th-sm" aria-hidden="true">${icons.members}</span>`}
        <span class="raid-participant-id"><strong>${esc(m.name)}</strong><small>${raidMembershipBadge(membership)}${label?' · '+esc(label):''}</small></span>
        <span class="raid-participant-result"><strong>${fraction(m.attacks,m.limit)} ${uiText("Angriffe")}</strong><small>${num(m.capitalResourcesLooted)} Gold</small></span>
    </a>`;

}

export function playerRows(raid) {
    return (raid.members || []).map(m => ({
        ...m, th:raidTownHall(m,raid), limit:raidAttackLimit(m), ...raidHitStatistics(raid,m)
    }));
}

const logRows = raidLogRows;

function districtDetails(district,raid,defense) {
    const attacks=district.attacks;
    const hits=Array.isArray(attacks)&&attacks.length ? '<ul class="raid-hit-list">'+attacks.map(hit=>{
        const player=hit.attacker||{};
        const th=defense?playerHall(player):raidTownHall(player,raid);
        const icon=Number.isInteger(th)&&th>0?`<img class="th-sm" src="${thImg(th)}" alt="TH ${th}">`:icons.user;
        const name=esc(player.name||player.tag||uiText("Unbekannt"));
        const membership=defense?'':raidMembershipLabel(player.tag,raid);
        const identity=!defense&&raid.rosterTownHalls?.[player.tag]?`<a class="player-link" href="#/members/${encodeURIComponent(player.tag.slice(1))}">${name}</a>`:name;
        return `<li><span class="raid-hit-id">${icon}<strong>${identity}${membership?' <small class="note">'+raidMembershipBadge(membership)+'</small>':''}</strong></span><span>${num(hit.stars)} ★</span><span>${num(hit.destructionPercent)} %</span></li>`;
    }).join('')+'</ul>' : '<p class="note">'+(district.attackCount===0?uiText("Keine Angriffe."):uiText("Einzelangriffe nicht erfasst."))+'</p>';
    return `<details class="raid-district"><summary><strong>${esc(district.name||uiText("Bezirk"))}</strong><span>${num(district.attackCount)} ${uiText("Angr.")}</span><b>${num(district.destructionPercent)} %</b></summary>${hits}</details>`;
}

export function raidCombatCards(raid, defense) {
    const log = defense ? raid.defenseLog : raid.attackLog;
    const known = Array.isArray(log);
    const rows = logRows(log, defense ? 'attacker' : 'defender');
    const sum = key => known && rows.every(r=>r[key]!=null) ? rows.reduce((n,r)=>n+r[key],0) : null;
    const districtLabel = defense ? uiText("Bezirke verloren") : uiText("Bezirke zerstört");
    const cleared = known && rows.every(r=>r.destroyed!=null && r.districts>0) ? rows.filter(r=>r.done).length : null;
    const metrics = kpi(defense?uiText("Überfälle auf uns"):uiText("Eigene Überfälle"),num(known?rows.length:null))+
        kpi(defense?uiText("Gegnerische Angriffe"):uiText("Eigene Angriffe"),num(sum('attacks')))+
        kpi(districtLabel,num(sum('destroyed')))+kpi(defense?uiText("Eigene Hauptstadt geräumt"):uiText("Hauptstädte geräumt"),num(cleared));
    const cards = rows.map((r,i)=>{
        const districts = log[i].districts;
        const ratio = r.districts>0 && r.destroyed!=null ? Math.min(100,100*r.destroyed/r.districts) : null;
        const badge=r.badge?`<img src="${esc(assetUrl(r.badge))}" alt="">`:icons.shield;
        return `<article class="card raid-encounter">
            <header><span class="raid-encounter-badge">${badge}</span><div><h3 class="card-title">${esc(r.clan)}</h3><span class="note">${uiText("Clan-Level")} ${num(r.level)}</span></div></header>
            <div class="raid-encounter-numbers"><div><span class="note">${uiText("Angriffe")}</span><strong>${num(r.attacks)}</strong></div><div><span class="note">${districtLabel}</span><strong>${fraction(r.destroyed,r.districts)}</strong></div></div>
            <div class="overview-meter" aria-hidden="true">${ratio==null?'':`<i style="width:${ratio}%"></i>`}</div>
            ${Array.isArray(districts)&&districts.length?`<details class="raid-encounter-details"><summary>${uiText("Bezirke ansehen")}</summary>${districts.map(d=>districtDetails(d,raid,defense)).join('')}</details>`:("<div class=\"raid-encounter-details note\">"+uiText("Keine Bezirksdetails erfasst.")+"</div>")}
        </article>`;
    }).join('');
    return {metrics, cards:cards || '<p class="card">'+(known?(defense?uiText("Keine Überfälle auf unsere Hauptstadt."):uiText("Keine eigenen Überfälle.")):(defense?uiText("Verteidigungsprotokoll fehlt."):uiText("Angriffsprotokoll fehlt.")))+'</p>'};
}

export function render(root, { start, tab='current' }) {
    if (!store.clan) { root.innerHTML = `<h1 class="sr-only">${tr("Raids")}</h1>${noDataMessage()}`; return; }
    const raids = store.raids;
    const combat=tab==='combat';
    state.tab=combat?(state.tab==='defenses'?'defenses':'attacks'):'summary';
    if (!raids.length) { root.innerHTML = ("<div class=\"page-head\"><h1 class=\"page-title\">" + tr("Raid Weekends") + "</h1></div>"+eventNav('raids',tab)+"<div class=\"card empty\"><strong>" + (store.dataAvailability?.raids===false?uiText("Überfallwochenenden konnten nicht geladen werden."):tr("No raid weekends recorded yet")) + "</strong></div>"); return; }
    const raid = raids.find(r => r.startTime === start) || raids[0];
    const live=raid.state==='ongoing'&&+parseCoc(raid.endTime)>Date.now()?liveRaidMetrics(raid,members()):null;
    const players = live?[...live.players.map(m=>({...m,th:m.townHallLevel??m.townhallLevel,...raidHitStatistics(raid,m)})),...playerRows(raid).filter(m=>!live.players.some(p=>p.tag===m.tag)).map(m=>({...m,outside:true}))]:playerRows(raid);
    const totals=raidTotals(raid);
    const pending = r => r.state === 'ongoing' && +parseCoc(r.endTime) <= Date.now();
    const label = r => fmtDate(parseCoc(r.startTime)) + (pending(r) ? (" "+uiText("· Endstand ausstehend")) : r.state === 'ongoing' ? ' · Laufend' : (" "+uiText("· Beendet")));
    const roster = raid.state === 'ended' && Array.isArray(raid.rosterTags) ? new Set(raid.rosterTags) : null;
    const participation = live ? fraction(live.participants, live.rosterCount) :
        roster && totals.participants != null ? fraction(players.filter(p=>p.attacks>0 && roster.has(p.tag)).length,roster.size) : num(totals.participants);
    const personalTag=store.session?.tag;
    const personal = players.find(p=>p.tag === personalTag) || (roster?.has(personalTag) && totals.participants!=null
        ? {tag:personalTag,name:members().find(m=>m.tag===personalTag)?.name||store.session.name,attacks:0,limit:5,capitalResourcesLooted:0}
        : null);
    const activeCount=roster && totals.participants!=null ? players.filter(p=>p.attacks>0&&roster.has(p.tag)).length : null;
    const groups = live ? [
        [uiText("Fertig"),live.done,'var(--chart-good)'],[uiText("In Arbeit"),live.started,'var(--series-1)'],
        [uiText("Nicht begonnen"),live.notStarted,'var(--chart-neutral)'],[uiText("Limit offen"),live.unknown,'var(--muted)']
    ] : activeCount!=null ? [[uiText("Teilgenommen"),activeCount,'var(--series-1)'],[uiText("Ausgesetzt"),roster.size-activeCount,'var(--chart-neutral)']] : [];
    const metrics = '<div class="raid-week-kpis">'+kpi(uiText("Teilnahme"),participation,live?uiText("Aktueller Kader"):roster?uiText("Kader am Starttag"):uiText("Erfasste Angreifer"))+
        (live?kpi(uiText("Angriffe offen"),(live.minimum && live.remaining!=null?'≥ ':'')+num(live.remaining),uiText("Aktueller Kader")):
        kpi(uiText("Angriffe genutzt"),fraction(totals.used,totals.available),uiText("Erfasste Teilnehmer")))+
        kpi(uiText("Hauptstadtgold"),num(raid.capitalTotalLoot),uiText("Gesamtes Wochenende"))+
        kpi(uiText("Bezirke zerstört"),num(raid.enemyDistrictsDestroyed),num(raid.raidsCompleted)+(" "+uiText("Hauptstädte geräumt")))+'</div>';
    const statusNames={done:uiText("Fertig"),started:uiText("In Arbeit"),notStarted:uiText("Nicht begonnen"),unknown:uiText("Limit offen")};
    const personalState=personal && (live?statusNames[personal.raidStatus]:pending(raid)?uiText("Endstand ausstehend"):personal.attacks?uiText("Teilgenommen"):uiText("Ausgesetzt"));
    const phase=raid.state==='ended'?uiText("Beendet"):pending(raid)?uiText("Endstand ausstehend"):uiText("Laufend");
    const period=fmtDay(parseCoc(raid.startTime))+' – '+fmtDate(parseCoc(raid.endTime));
    const updated=raid.snapshotUpdatedAt?(uiText("Stand")+" ")+new Date(raid.snapshotUpdatedAt).toLocaleString(locale,{dateStyle:'short',timeStyle:'short'}):'';
    const league=raid===raids[0]&&store.clan.capitalLeague?`<span class="league-context">${uiText("Aktuelle Clanstadt-Liga ·")} ${leagueDisplay(store.clan.capitalLeague,"capital",24)} · ${num(store.clan.clanCapitalPoints)} ${uiText("Trophäen")}</span>`:'';
    const controls=`<div class="controls">${select('weekend', tr("Weekend"), raids.map(r=>({value:r.startTime,label:label(r)})),raid.startTime,{hideLabel:true})}${exportButtons()}</div>`;
    const nav=eventNav('raids',tab,raid.startTime);
    const archivedOutside=activeCount==null?null:totals.participants-activeCount;
    const progress=`<div class="raid-week-participation"><div class="raid-week-heading"><h3 class="card-title">${uiText("Beteiligung")}</h3>${live?.remaining>0?("<a class=\"btn\" href=\"#/raids/players/open\">"+uiText("Offene Spieler →")+"</a>"):''}</div>
        ${groups.length?`<div class="prob-bar" aria-hidden="true">${groups.filter(g=>g[1]).map(([,n,color])=>`<span style="flex:${n};background:${color}"></span>`).join('')}</div>
        <div class="legend">${groups.filter(([,n],i)=>i<3||n).map(([name,n,color])=>`<span><i style="background:${color}"></i><strong>${n}</strong> ${name}</span>`).join('')}${archivedOutside>0?`<span>${num(archivedOutside)} ${uiText("Teilnehmer außerhalb des Startkaders")}</span>`:''}</div>`:("<p class=\"note\">"+uiText("Kaderbeteiligung für dieses Wochenende nicht belegt.")+"</p>")}</div>`;
    const myStatus=personal?`<section class="card raid-week-own"><div><h2 class="card-title">${uiText("Mein Wochenende")}</h2><a class="player-link" href="#/members/${encodeURIComponent(personal.tag.slice(1))}">${raidIdentity(personal,raid,personalState)}</a></div>
        <div class="raid-week-value"><span class="note">${uiText("Angriffe")}</span><strong>${fraction(personal.attacks,personal.limit)}</strong></div>
        <div class="raid-week-value"><span class="note">${uiText("Hauptstadtgold")}</span><strong>${num(personal.capitalResourcesLooted)}</strong></div></section>`:'';
    const hall=p=>raidTownHall(p,raid)??0;
    const groupOrder=raidMembershipOrder(players.map(p=>p.tag),raid);
    const sorted=[...players].sort((a,b)=>groupOrder(a.tag,b.tag)||hall(b)-hall(a)||(a.name||a.tag).localeCompare(b.name||b.tag));
    const participants=`<section class="card raid-week-roster"><details open><summary><strong>${live?uiText("Kader und Teilnehmer"):uiText("Erfasste Spieler")}</strong> <span class="badge">${num(players.length)}</span></summary>
        <div class="raid-participants">${sorted.map(p=>raidMemberCard(p,raid,statusNames[p.raidStatus]||'')).join('')}</div></details></section>`;
    const heading=`<div class="page-head"><div><h1 class="page-title">${combat?uiText("Angriffe &amp; Verteidigung"):tr("Raid Weekends")}</h1><div class="page-sub">${league}</div></div>${controls}</div>`;
    root.innerHTML=heading+nav+(combat?`<div class="stack raid-week-layout"><section class="card raid-combat-summary">
        <div class="raid-week-heading"><div><h2 class="card-title">${period}</h2><span class="note">${updated}</span></div><span class="badge ${live?'prep':''}">${phase}</span></div>
        ${seg('tab',uiText("Perspektive"),[{value:'attacks',label:uiText("Angriff")},{value:'defenses',label:uiText("Verteidigung")}],state.tab,{submenu:true})}
        <div class="raid-week-kpis" data-raid-combat-kpis></div></section><section class="raid-encounters" id="raidEncounters" aria-label="${uiText("Gefechte")}"></section></div>`:
        `<div class="stack raid-week-layout"><section class="card raid-week-overview"><div class="raid-week-heading"><div><h2 class="card-title">${period}</h2><span class="note">${updated}</span></div><span class="badge ${live?'prep':''}">${phase}</span></div>
        ${metrics}${progress}</section>${myStatus}${participants}</div>`);

    const playerCols = [
        { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, exportValue:r=>[r.name,uiText(raidMembershipLabel(r.tag,raid))].filter(Boolean).join(' · '), render: r => `<div class="cell-player">${r.th ? `<img src="${thImg(r.th)}" alt="TH ${r.th}">` : ''}<a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}" title="${esc(r.name)}">${esc(r.name)}</a>${raidMembershipBadge(raidMembershipLabel(r.tag,raid))}</div>` },
        { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks, render: r => r.limit==null?`${num(r.attacks)}/—`:`${r.attacks}/${r.limit}${r.minimum?(" "+uiText("(+Bonus möglich)")):''}` },
        { key: 'gold', label: tr("Capital gold"), num: true, value: r => r.capitalResourcesLooted, render: r => `<b>${num(r.capitalResourcesLooted)}</b>` },
        { key: 'stars', label: tr("Stars"), num: true, value: r => r.stars },
        { key: 'damage', label: uiText("Ø gemeldete Zerstörung"), num: true, value: r => r.damage, render: r => r.damage==null?'—':`${num(r.damage,1)}%` },
        { key: 'avg', label: tr("Avg stars"), num: true, value: r => r.avgStars, render: r => r.avgStars == null ? '—' : num(r.avgStars, 2) }
    ];
    const clanCols = (who) => [
        { key: 'n', label: '#', num: true, value: r => r.n },
        { key: 'clan', label: who, value: r => r.clan, render: r => `<div class="cell-player">${r.badge ? `<img src="${esc(assetUrl(r.badge))}" alt="">` : ''}<span class="strong" title="${esc(r.clan)}">${esc(r.clan)}</span></div>` },
        { key: 'level', label: tr("Capital level"), num: true, value: r => r.level },
        { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks },
        { key: 'destroyed', label: tr("Districts destroyed"), num: true, value: r => r.destroyed, render: r => `${num(r.destroyed)}/${num(r.districts)}${r.done ? (" <span class=\"badge win\">" + tr("Cleared") + "</span>") : ''}`, exportValue: r => `${r.destroyed}/${r.districts}` }
    ];
    const views = {
        summary: { columns: playerCols, rows: sorted, sort: { key: 'gold', dir: 'desc' }, title: tr("Players"), noun: 'players' },
        attacks: { columns: clanCols(tr("Target clan")), rows: logRows(raid.attackLog, 'defender'), title: tr("Our raids"), noun: 'raids' },
        defenses: { columns: clanCols(tr("Attacking clan")), rows: logRows(raid.defenseLog, 'attacker'), title: tr("Defenses"), noun: 'defenses' }
    };
    const drawCombat = () => {
        const {metrics,cards} = raidCombatCards(raid,state.tab==='defenses');
        root.querySelector('[data-raid-combat-kpis]').innerHTML=metrics;
        root.querySelector('#raidEncounters').innerHTML=cards;
    };
    bindToggle(root, 'tab', v => { state.tab = v; drawCombat(); });
    bindSelect(root, 'weekend', v => { location.hash = `#/raids/${combat?'combat/':''}${v}`; });
    if (combat) drawCombat();

    const title = tr("Raid Weekend {0}", parseCoc(raid.startTime).toISOString().slice(0, 10));
    const sheets = () => Object.values(views).map(v => ({ name: v.title, ...tableData(v.columns, v.rows) }));
    bindExports(root, {
        xlsx: () => exportExcel(title, sheets()),
        pdf: () => exportPdf(title, tr("{0} capital gold · {1} attacks", num(raid.capitalTotalLoot), raid.totalAttacks), sheets().map(s => ({ title: s.name, header: s.header, body: s.body })))
    });
    return undefined;
}
