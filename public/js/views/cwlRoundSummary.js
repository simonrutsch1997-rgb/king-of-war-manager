import {t as tr} from '../i18n.js';
import {assetUrl,esc,num,thImg} from '../util.js';
import {clanHref} from '../scouting.js';
import {townHallStats} from './townHallSummary.js';

/** Count only finished, complete CWL snapshots. Each known player contributes
 * their observed attack opportunities, not a fictional rate for missing data.
 * Both our and rival players participate, even when tracked in other seasons. */
export function cwlUsageIndex(wars,season){
    const rates=new Map(), seen=new Set();
    for(const w of wars||[]){
        const key=w.id||[w.season,w.round,w.clan?.tag,w.opponent?.tag].join('|');
        if(w.kind!=='cwl'||w.state!=='warEnded'||w.finalizedFromWarLog||
            (w.season&&season&&w.season.slice(0,7)>season.slice(0,7))||![15,30].includes(w.teamSize))continue;
        for(const side of [w.clan,w.opponent]){
            const members=side?.members,sideKey=key+'|'+side?.tag;
            if(!side?.tag||seen.has(sideKey))continue;
            if(members?.length!==w.teamSize||new Set(members.map(m=>m.tag)).size!==w.teamSize||
                !members.every(m=>m.tag&&(!m.attacks||Array.isArray(m.attacks))&&(m.attacks?.length||0)<=1)||
                !Number.isInteger(side.attacks)||members.reduce((n,m)=>n+(m.attacks?.length||0),0)!==side.attacks)continue;
            seen.add(sideKey);
            for(const m of members){
                const row=rates.get(m.tag)||{used:0,available:0};
                row.used+=m.attacks?.length||0;row.available++;
                rates.set(m.tag,row);
            }
        }
    }
    return rates;
}

export function cwlRosterStats(members=[],usage=new Map()){
    const normalized=members.map(m=>({...m,townHallLevel:m.th??m.townHallLevel??m.townhallLevel}));
    const th=townHallStats(normalized);
    let used=0,available=0,known=0;
    for(const tag of new Set(members.map(m=>m.tag).filter(Boolean))){
        const row=usage.get(tag);if(!row?.available)continue;
        used+=row.used;available+=row.available;known++;
    }
    return {...th,used,available,usageKnown:known,rate:available?used/available:null};
}
const distribution=stats=>stats.levels.length?`<div class="th-summary-levels cwl-summary-levels">${stats.levels.map(({th,count})=>`<div class="th-summary-level"><img src="${thImg(th)}" alt=""><span class="th-summary-label">TH ${th}</span><strong>${count}<span>×</span></strong></div>`).join('')}</div>`:'';

function statsHtml(label,stats,limit){
    if(!stats)return `<div class="cwl-summary-block"><div class="cwl-summary-metrics"><div><p class="card-sub">${esc(label)}</p><strong>—</strong></div><div><p class="card-sub">${tr('Avg Town Hall')}</p><strong>—</strong></div><div><p class="card-sub">${tr('Attack usage')}</p><strong>—</strong></div></div><p class="note">${tr('No roster available.')}</p></div>`;
    return `<div class="cwl-summary-block"><div class="cwl-summary-metrics"><div><p class="card-sub">${esc(label)}</p><strong>${stats.total}${limit?'/'+limit:''}</strong></div><div><p class="card-sub">${tr('Avg Town Hall')}</p><strong>${stats.average==null?'—':num(stats.average,1)}</strong></div><div><p class="card-sub">${tr('Attack usage')}</p><strong>${stats.rate==null?'—':num(stats.rate*100,0)+'%'}</strong></div></div>
        ${distribution(stats)}${stats.unknown?`<p class="note">${tr('Town Hall unknown for {0} members',stats.unknown)}</p>`:''}${stats.available?`<p class="note">${tr('{0}/{1} attacks used · {2}/{3} players with data',stats.used,stats.available,stats.usageKnown,stats.total)}</p>`:stats.total?`<p class="note">${tr('No completed CWL attack data.')}</p>`:''}</div>`;
}

function card(clan,roster,lineup,usage,season,teamSize,rosterLabel,lineupLabel){
    const name=clan?.name||clan?.tag||tr('Opponent not yet known');
    const heading=clan?.tag?`<a class="th-summary-clan row scout-clan-link" href="${esc(clanHref(clan.tag,season))}"><img class="th-summary-badge" src="${esc(assetUrl(clan.badgeUrls?.small))}" alt=""><h3 class="card-title">${esc(name)}</h3></a>`:`<h3 class="card-title">${esc(name)}</h3>`;
    return `<section class="card cwl-round-summary-card">${heading}${statsHtml(rosterLabel,roster?cwlRosterStats(roster,usage):null)}${statsHtml(lineupLabel,lineup?cwlRosterStats(lineup,usage):null,teamSize)}</section>`;
}
export function roundSummaryHtml({comparison,clans=[],ownClan,ownRoster=[],registered=false,usage,season,teamSize,round}){
    const enemyTag=comparison.opponent?.tag;
    const ourRegistered=clans.find(c=>c.tag===ownClan.tag),opponent=clans.find(c=>c.tag===enemyTag);
    const ours=comparison.rows.map(r=>r.ours).filter(Boolean),theirs=comparison.rows.map(r=>r.enemy).filter(Boolean);
    return `<div class="grid-2 cwl-round-summary">
        ${card({...ownClan,...ourRegistered},ownRoster,ours,usage,season,teamSize,tr(registered?'Registered CWL roster':'Selected CWL roster'),tr(round.fixed?'Confirmed lineup':'Planned lineup'))}
        ${card(opponent||comparison.opponent,opponent?.members?.length?opponent.members:null,comparison.mode==='unknown'?null:theirs,usage,season,teamSize,tr('Registered CWL roster'),tr(comparison.mode==='actual'?'Confirmed lineup':'Estimated lineup'))}
    </div><p class="note">${tr('Attack usage is calculated from recorded completed CWL wars for the players in the respective roster or lineup. Missing history is excluded; pending attacks are not counted as missed.')}</p>`;
}
