import {uiText} from '../i18n.js';
import {t as tr} from '../i18n.js';
import {warPlayerCell} from './warMatchupRow.js';
import {esc,num,thImg,parseCoc} from '../util.js';
import {store} from '../store.js';
import {trackedPerformance} from '../scouting.js';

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

/** Shared mirrored identity; detailed views can add evidence below instead of
 * changing the positions, images or profile controls. */
export function matchupIdentityHtml({own,enemy,ownPosition,enemyPosition,profileAttributes=''}){
    const player=(m,pos,opponent=false)=>{
        const name=esc(m?.name||m?.tag||'—');
        const link=opponent&&profileAttributes?'<button type="button" class="dashboard-matchup-name" '+profileAttributes+' title="'+tr('Open opponent profile')+'">'+name+'</button>':'';
        return warPlayerCell(m,pos,{personal:true,enemy:opponent,link});
    };
    return '<div class="dashboard-matchup-versus">'+player(own,ownPosition)+'<span class="note">vs.</span>'+player(enemy,enemyPosition,true)+'</div>';
}

// Shared personal dashboard layout; mirror the war scoreboard (own on left,
// opponent on right). Profile links remain real buttons, not extra rows.
export function compactMatchupHtml({own,enemy,fit,war,opponentTag,ownPosition,enemyPosition,profileAttributes='',label='',attack=null}){
    const wars=matchupHistory(war);
    const history=opponentTag?trackedPerformance(wars,opponentTag).get(enemy?.tag):null;
    const metric=(label,v)=>'<div><span class="note">'+label+'</span><strong>'+v+'</strong></div>';
    return '<div class="dashboard-compact-matchup">'+(label?'<p class="note dashboard-matchup-status">'+esc(label)+'</p>':'')+
        matchupIdentityHtml({own,enemy,ownPosition,enemyPosition,profileAttributes})+
        '<div class="dashboard-matchup-kpis">'+(attack?metric(tr('Achieved'),value(attack.stars,0,' ★'))+metric(tr('Destruction'),value(attack.destructionPercentage,1,'%'))+metric(tr('Expected · reconstr.'),value(fit?.mu,2,' ★')):metric(tr('3★ chance'),value(fit?.pct,0,'%'))+metric(tr('Expected stars'),value(fit?.mu,2,' ★'))+metric(tr('Opponent avg stars'),history?.used?value(history.avgStars,2,' ★'):'—'))+'</div></div>';
}


// Both dashboard war formats use the same card; only CWL assigns a round grid slot.
export function dashboardPersonalMatchupHtml({round=false,status,selected,content='',empty=tr('No fixed target available.')}){
    const tone=selected?((status==='Vorläufig'||status===uiText("Vorläufig"))?'prep':'win'):'draw';
    return '<section class="card dashboard-war-personal'+(round?' dashboard-round-personal':'')+'"><div class="card-head"><h2 class="card-title">' +tr('My matchup')+'</h2><span class="badge '+tone+'">'+esc(uiText(status))+'</span></div>'+(content||'<p class="note dashboard-matchup-empty">'+esc(uiText(empty))+'</p>')+'</section>';
}
