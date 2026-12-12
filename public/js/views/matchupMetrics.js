import {uiText} from '../i18n.js';
import {t as tr} from '../i18n.js';
import {warPlayerCell,warMatchupRow,warMatchupMetric,warMatchupQuality} from './warMatchupRow.js';
import {esc,num,thImg,parseCoc} from '../util.js';
import {store} from '../store.js';
import {trackedPerformance} from '../scouting.js';
import {personalLineupBadge} from './warStatus.js';

const matchupHistory=war=>[...new Map([...(store.wars||[]),...(store.cwl||[]).flatMap(s=>s.wars||[])].filter(w=>w.id!==war?.id&&w.state==='warEnded'&&(!war?.startTime||war.state!=='warEnded'||+parseCoc(w.endTime)<+parseCoc(war.startTime))).map(w=>[w.id,w])).values()];
const th=m=>m?.townhallLevel??m?.townHallLevel??m?.th;
const value=(n,d=0,s='')=>Number.isFinite(n)?num(n,d)+s:'—';
export function matchupMetricsHtml({own,enemy,fit,war,opponentTag,attack=null,now=Date.now()}){
    const gap=Number.isFinite(th(own))&&Number.isFinite(th(enemy))?th(enemy)-th(own):null;
    const wars=matchupHistory(war);
    const profile=m=>(store.matchupProfiles||[]).filter(p=>p.tag===m?.tag&&p.th===th(m)&&Number.isFinite(p.score)&&Date.parse(p.at)<=now&&now-Date.parse(p.at)<=6*86400000).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
    const stats=(m,tag)=>tag?trackedPerformance(wars,tag).get(m?.tag):null;
    const ownHistory=stats(own,war?.clan?.tag||store.clan?.tag),enemyHistory=stats(enemy,opponentTag);
    const line=(label,a,b)=>'<div class="matchup-compare-line"><strong>'+a+'</strong><span class="note">'+label+'</span><strong>'+b+'</strong></div>';
    const tile=(label,v)=>'<div><span class="note">'+label+'</span><strong>'+v+'</strong></div>';
    const best=enemy?.bestOpponentAttack;
    return '<div class="matchup-comparison">'+line(tr('Offensive progress'),value(profile(own)?.score,1,'%'),value(profile(enemy)?.score,1,'%'))+line(tr('Avg stars'),ownHistory?.used?value(ownHistory.avgStars,2,' ★'):'—',enemyHistory?.used?value(enemyHistory.avgStars,2,' ★'):'—')+'</div>'+
        '<div class="matchup-result-strip">'+tile(tr('TH diff'),gap==null?'—':gap===0?tr('Equal'):(gap>0?'+':'−')+Math.abs(gap)+' TH')+
        tile(attack?tr('Stars earned'):tr('3★ chance'),attack?value(attack.stars,0,' ★'):value(fit?.pct,0,'%'))+
        tile(attack?tr('Destruction'):tr('Expected'),attack?value(attack.destructionPercentage,1,'%'):value(fit?.mu,2,' ★'))+
        tile(tr('Base status'),best?value(best.stars,0,' ★')+' · '+value(best.destructionPercentage,0,'%'):'—')+'</div>'+
        '<p class="note matchup-evidence">'+(attack?tr('Actual attack result'):tr('Forecast · not a binding target'))+' · '+tr('Opponent history')+': '+(enemyHistory?.used?tr('{0} attacks',enemyHistory.used):tr('No history'))+'</p>';
}

// Personal views use the exact same three-track matchup row as CW/CWL
// comparisons and planners. Keep the opponent history as contextual evidence,
// not as a separate KPI strip or a second calculation.
export function compactMatchupHtml({own,enemy,fit,war,opponentTag,ownPosition,enemyPosition,profileAttributes='',label='',attack=null}){
    const history=opponentTag?trackedPerformance(matchupHistory(war),opponentTag).get(enemy?.tag):null;
    const link=profileAttributes?'<button type="button" class="dashboard-matchup-name" '+profileAttributes+' title="'+tr('Open opponent profile')+'">'+esc(enemy?.name||enemy?.tag||'—')+'</button>':'';
    const evidence='<small class="note">'+tr('Opponent avg stars')+' · '+(history?.used?value(history.avgStars,2,' ★'):'—')+'</small>';
    const center=warMatchupMetric({fit,attack,label,empty:tr('No forecast')})+
        (!attack&&!Number.isFinite(fit?.pct)&&label?'<small class="note">'+esc(label)+'</small>':'')+evidence;
    return warMatchupRow({own:warPlayerCell(own,ownPosition),enemy:warPlayerCell(enemy,enemyPosition,{enemy:true,link}),center,quality:attack?'unknown':warMatchupQuality(fit),done:!!attack,attributes:'data-personal-matchup'});
}

// Both dashboard war formats use the same card; only CWL assigns a round grid slot.
export function personalMatchupSurfaceClass(){return 'war-personal-surface';}
export function dashboardPersonalMatchupHtml({round=false,status,selected,content='',empty=tr('No fixed target available.')}){
    return '<section class="card war-personal-surface dashboard-war-personal'+(round?' dashboard-round-personal':'')+'"><div class="card-head"><h2 class="card-title">' +tr('My matchup')+'</h2>'+personalLineupBadge(status,selected)+'</div>'+(content||'<p class="note dashboard-matchup-empty">'+esc(uiText(empty))+'</p>')+'</section>';
}
