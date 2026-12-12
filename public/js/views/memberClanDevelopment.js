import {uiText} from '../i18n.js';
import {viewState} from '../navigation-state.js';
import {comparisonTile,comparisonLeague} from './overviewComparison.js';
import {developmentDaily,developmentPeriods} from '../clan-development.js';
import {summaryRates,cgHistory,time} from '../overview-management.js';
import {recordedCwlHistory} from '../cwl-confirmed-history.js';
import {store,fetchRaidParticipation} from '../store.js';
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
        ['cw','CW attack usage','#/wars/history','pct'],
        ['cwl','CWL attack usage','#/cwl/scorecard','pct'],['raid',uiText("Raid-Angriffsquote"),'#/raids/history','pct'],['cg','CG participation (recorded members)','#/games','pct']
    ];
    const format=(row,type)=>row.value==null?'—':type==='league'?leagueDisplay({name:row.value},'cwl',30):type==='pct'?num(row.value*100,1)+'%':num(row.value,type==='decimal'?1:0);
    const coverage=row=>row.season?fmtSeason(row.season)+' · '+tr('Confirmed season result'):row.date?esc(row.date)+' · '+row.count+'/'+days+' '+tr('Days'):tr('{0} recorded events',row.count);
    const range=r=>fmtDay(new Date(r.start))+' – '+fmtDay(new Date(r.finish-86400000));
    return `<div class="development-window"><span>${tr('Current period')}: <strong>${range(current)}</strong></span><span>${tr('Previous period')}: <strong>${range(previous)}</strong></span></div><div class="dashboard-comparison-grid">${fields.map(([key,label,href,type])=>{
        const a=current[key],b=previous[key],delta=typeof a.value==='number'&&typeof b.value==='number'?(a.value-b.value)*(type==='pct'?100:1):null;
        return comparisonTile({label:tr(label),href,current:format(a,type),previous:format(b,type),delta,coverage:key==='cg'?a.known+'/'+a.total+' · '+tr('{0} recorded events',a.count):coverage(a),previousCoverage:key==='cg'?b.known+'/'+b.total+' · '+tr('{0} recorded events',b.count):coverage(b),unit:type==='pct'?' PP':'',digits:type==='number'?0:1,rate:type==='pct'&&a.value!=null?a.value*100:null});
    }).join('')}</div>${comparisonLeague({current:format(current.league,'league'),previous:format(previous.league,'league'),coverage:coverage(current.league),previousCoverage:coverage(previous.league)})}<p class="note">${tr('Missing records are excluded, not counted as zero.')}</p>`;
}
export function mountMemberClanDevelopment(root,data){
    const remembered=viewState('member-development',()=>({period:30}));
    let period=remembered.period,alive=true;data={...data,seasons:store.cwl};
    root.innerHTML=`<section class="card development-comparison"><div class="card-head"><div><h2 class="card-title">${tr('Clan development')}</h2><p class="card-sub">${tr('Current period vs previous equal period')}</p></div><div class="development-periods" role="group" aria-label="${tr('Period comparison')}">${[30,90,180].map(n=>`<button class="btn" type="button" data-period="${n}" aria-pressed="${n===period}">${n} ${tr('Days')}</button>`).join('')}</div></div><div data-member-comparison></div></section>`;
    const draw=()=>{root.querySelector('[data-member-comparison]').innerHTML=memberClanDevelopmentHtml(memberClanComparison({...data,days:period}),period);};
    root.querySelectorAll('[data-period]').forEach(b=>b.addEventListener('click',()=>{period=Number(b.dataset.period);remembered.period=period;root.querySelectorAll('[data-period]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw();}));
    draw();
    data.gameHistory=store.dataAvailability.games===false?[]:cgHistory(store.games?.seasons,data.now);draw();
    fetchRaidParticipation().then(rows=>{if(!alive||!root.isConnected)return;data.raidRows=rows;draw();}).catch(()=>{});
    return ()=>{alive=false;};
}
