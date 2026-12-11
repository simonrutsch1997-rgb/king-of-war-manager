import {esc,num,thImg,parseCoc} from '../util.js';
import {store} from '../store.js';
import {trackedPerformance} from '../scouting.js';

const th=m=>m?.townhallLevel??m?.townHallLevel??m?.th;
const value=(n,d=0,s='')=>Number.isFinite(n)?num(n,d)+s:'—';
export function matchupMetricsHtml({own,enemy,fit,war,opponentTag,attack=null,now=Date.now()}){
    const gap=Number.isFinite(th(own))&&Number.isFinite(th(enemy))?th(enemy)-th(own):null;
    const wars=[...new Map([...(store.wars||[]),...(store.cwl||[]).flatMap(s=>s.wars||[])].filter(w=>w.id!==war?.id&&w.state==='warEnded'&&(!war?.startTime||war.state!=='warEnded'||+parseCoc(w.endTime)<+parseCoc(war.startTime))).map(w=>[w.id,w])).values()];
    const profile=m=>(store.matchupProfiles||[]).filter(p=>p.tag===m?.tag&&p.th===th(m)&&Number.isFinite(p.score)&&Date.parse(p.at)<=now&&now-Date.parse(p.at)<=6*86400000).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
    const stats=(m,tag)=>tag?trackedPerformance(wars,tag).get(m?.tag):null;
    const ownHistory=stats(own,war?.clan?.tag||store.clan?.tag),enemyHistory=stats(enemy,opponentTag);
    const line=(label,a,b)=>'<div class="matchup-compare-line"><strong>'+a+'</strong><span class="note">'+label+'</span><strong>'+b+'</strong></div>';
    const tile=(label,v)=>'<div><span class="note">'+label+'</span><strong>'+v+'</strong></div>';
    const best=enemy?.bestOpponentAttack;
    return '<div class="matchup-comparison">'+line('Offensive',value(profile(own)?.score,1,'%'),value(profile(enemy)?.score,1,'%'))+line('Ø Sterne',ownHistory?.used?value(ownHistory.avgStars,2,' ★'):'—',enemyHistory?.used?value(enemyHistory.avgStars,2,' ★'):'—')+'</div>'+
        '<div class="matchup-result-strip">'+tile('RH-Differenz',gap==null?'—':gap===0?'Gleich':(gap>0?'+':'−')+Math.abs(gap)+' RH')+
        tile(attack?'Erreichte Sterne':'3★-Chance',attack?value(attack.stars,0,' ★'):value(fit?.pct,0,'%'))+
        tile(attack?'Zerstörung':'Erwartet',attack?value(attack.destructionPercentage,1,'%'):value(fit?.mu,2,' ★'))+
        tile('Basisstatus',best?value(best.stars,0,' ★')+' · '+value(best.destructionPercentage,0,'%'):'—')+'</div>'+
        '<p class="note matchup-evidence">'+(attack?'Tatsächliches Angriffsergebnis':'Prognose · keine verbindliche Zielzuweisung')+' · Gegnerhistorie: '+(enemyHistory?.used?enemyHistory.used+' Angriffe':'Keine Historie')+'</p>';
}

// Shared personal dashboard layout; mirror the war scoreboard (own on left,
// opponent on right). Profile links remain real buttons, not extra rows.
export function compactMatchupHtml({own,enemy,fit,war,opponentTag,ownPosition,enemyPosition,profileAttributes='',label='',attack=null}){
    const wars=[...new Map([...(store.wars||[]),...(store.cwl||[]).flatMap(s=>s.wars||[])].filter(w=>w.id!==war?.id&&w.state==='warEnded'&&(!war?.startTime||war.state!=='warEnded'||+parseCoc(w.endTime)<+parseCoc(war.startTime))).map(w=>[w.id,w])).values()];
    const history=opponentTag?trackedPerformance(wars,opponentTag).get(enemy?.tag):null;
    const player=(m,pos,opponent=false)=>{
        const level=th(m),name=esc(m?.name||m?.tag||'—');
        const title=opponent&&profileAttributes?'<button type="button" class="dashboard-matchup-name" '+profileAttributes+' title="Gegnerprofil öffnen">'+name+'</button>':'<strong>'+name+'</strong>';
        return '<div class="dashboard-matchup-player'+(opponent?' is-opponent':'')+'">'+(Number.isFinite(level)?'<img src="'+thImg(level)+'" alt="">':'')+'<div>'+title+'<small>#'+esc(pos??m?.mapPosition??'—')+' · RH '+esc(level??'—')+'</small></div></div>';
    };
    const metric=(label,v)=>'<div><span class="note">'+label+'</span><strong>'+v+'</strong></div>';
    return '<div class="dashboard-compact-matchup">'+(label?'<p class="note dashboard-matchup-status">'+esc(label)+'</p>':'')+
        '<div class="dashboard-matchup-versus">'+player(own,ownPosition)+'<span class="note">vs.</span>'+player(enemy,enemyPosition,true)+'</div>'+
        '<div class="dashboard-matchup-kpis">'+(attack?metric('Erreicht',value(attack.stars,0,' ★'))+metric('Zerstörung',value(attack.destructionPercentage,1,'%'))+metric('Erwartet · rekonstr.',value(fit?.mu,2,' ★')):metric('3★-Chance',value(fit?.pct,0,'%'))+metric('Erwartete Sterne',value(fit?.mu,2,' ★'))+metric('Gegner Ø Sterne',history?.used?value(history.avgStars,2,' ★'):'—'))+'</div></div>';
}


// Both dashboard war formats use the same card; only CWL assigns a round grid slot.
export function dashboardPersonalMatchupHtml({round=false,status,selected,content='',empty='Kein festes Angriffsziel verfügbar.'}){
    const tone=selected?(status==='Vorläufig'?'prep':'win'):'draw';
    return '<section class="card dashboard-war-personal'+(round?' dashboard-round-personal':'')+'"><div class="card-head"><h2 class="card-title">Mein Matchup</h2><span class="badge '+tone+'">'+esc(status)+'</span></div>'+(content||'<p class="note dashboard-matchup-empty">'+esc(empty)+'</p>')+'</section>';
}
