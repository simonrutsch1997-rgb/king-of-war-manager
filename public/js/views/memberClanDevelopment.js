import {developmentDaily,developmentPeriods} from '../clan-development.js';
import {summaryRates,cgParticipation,time} from '../overview-management.js';
import {recordedCwlHistory} from '../cwl-confirmed-history.js';
import {store,fetchRaidParticipation,fetchMembersOn} from '../store.js';
import {leagueDisplay} from '../league-display.js';
import {t as tr} from '../i18n.js';
import {esc,num,fmtDay,fmtSeason} from '../util.js';

// Only collective sporting metrics; never request management evidence or scores.
export function memberClanComparison({clan,history,wars,days=30,now=Date.now(),raidRows=[],gameHistory=[],seasons=[]}){
    const rates=summaryRates(wars,history?.warlog,clan.tag,raidRows,now);
    return developmentPeriods({days,now,cw:rates.cwRows,cwl:rates.cwlRows,raids:rates.raidRows,games:gameHistory,
        daily:developmentDaily(history?.clanDaily||[],[],clan),
        leagueHistory:recordedCwlHistory(clan.tag,seasons)});
}
export function memberClanDevelopmentHtml({current,previous},days){
    const fields=[
        ['members','Members','#/members','number'],
        ['th','Avg Town Hall','#/members/composition','decimal'],
        ['league','War league','#/cwl','league'],
        ['cw','CW attack usage','#/wars/history','pct'],
        ['cwl','CWL attack usage','#/cwl/scorecard','pct'],['raid','Raid participation','#/raids/history','pct'],['cg','CG participation (recorded members)','#/games','pct']
    ];
    const format=(row,type)=>row.value==null?'—':type==='league'?leagueDisplay({name:row.value},'cwl',30):type==='pct'?num(row.value*100,1)+'%':num(row.value,type==='decimal'?1:0);
    const coverage=row=>row.season?fmtSeason(row.season)+' · '+tr('Confirmed season result'):row.date?esc(row.date)+' · '+row.count+'/'+days+' '+tr('Days'):tr('{0} recorded events',row.count);
    const range=r=>fmtDay(new Date(r.start))+' – '+fmtDay(new Date(r.finish-86400000));
    return `<div class="development-window"><span>${tr('Current period')}: <strong>${range(current)}</strong></span><span>${tr('Previous period')}: <strong>${range(previous)}</strong></span></div><div class="development-metrics">${fields.map(([key,label,href,type])=>{
        const a=current[key],b=previous[key],delta=typeof a.value==='number'&&typeof b.value==='number'?(a.value-b.value)*(type==='pct'?100:1):null;
        return `<a class="development-metric" href="${href}"><span class="development-label">${tr(label)}</span><div class="development-values"><div><span class="note">${tr('Current period')}</span><strong>${format(a,type)}</strong><small>${coverage(a)}</small></div><div><span class="note">${tr('Previous period')}</span><strong>${format(b,type)}</strong><small>${coverage(b)}</small></div></div><span class="development-delta">${delta==null?'—':(delta>0?'+':'')+num(delta,type==='number'?0:1)+(type==='pct'?' pp':'')}</span></a>`;
    }).join('')}</div><p class="note">${tr('Missing records are excluded, not counted as zero.')}</p>`;
}
export function mountMemberClanDevelopment(root,data){
    let period=30,alive=true;data={...data,seasons:store.cwl};
    root.innerHTML=`<section class="card development-comparison"><div class="card-head"><div><h2 class="card-title">${tr('Clan development')}</h2><p class="card-sub">${tr('Current period vs previous equal period')}</p></div><div class="development-periods" role="group" aria-label="${tr('Period comparison')}">${[30,90,180].map(n=>`<button class="btn" type="button" data-period="${n}" aria-pressed="${n===period}">${n} ${tr('Days')}</button>`).join('')}</div></div><div data-member-comparison></div></section>`;
    const draw=()=>{root.querySelector('[data-member-comparison]').innerHTML=memberClanDevelopmentHtml(memberClanComparison({...data,days:period}),period);};
    root.querySelectorAll('[data-period]').forEach(b=>b.addEventListener('click',()=>{period=Number(b.dataset.period);root.querySelectorAll('[data-period]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw();}));
    draw();
    Promise.allSettled([fetchRaidParticipation(),Promise.allSettled((store.games?.seasons||[]).filter(s=>time(s.end)<=data.now&&time(s.end)>=data.now-360*86400000).map(async season=>{const date=new Date(time(season.start)).toISOString().slice(0,10),snapshot=data.history?.clanDaily?.find(d=>d.date===date);if(!snapshot)return null;const roster=await fetchMembersOn(date);return roster.members?.length===snapshot.member_count?{end:season.end,participation:cgParticipation(season,roster.members)}:null;}))]).then(([raids,games])=>{if(!alive||!root.isConnected)return;if(raids.status==='fulfilled')data.raidRows=raids.value;if(games.status==='fulfilled')data.gameHistory=games.value.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]);draw();});
    return ()=>{alive=false;};
}
