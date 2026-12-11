import {esc,num} from '../util.js';
import {store} from '../store.js';
import {trackedPerformance} from '../scouting.js';

const th=m=>m?.townhallLevel??m?.townHallLevel??m?.th;
const value=(n,d=0,s='')=>Number.isFinite(n)?num(n,d)+s:'—';
export function matchupMetricsHtml({own,enemy,fit,war,opponentTag,attack=null,now=Date.now()}){
    const gap=Number.isFinite(th(own))&&Number.isFinite(th(enemy))?th(enemy)-th(own):null;
    const wars=[...new Map([...(store.wars||[]),...(store.cwl||[]).flatMap(s=>s.wars||[])].filter(w=>w.id!==war?.id&&w.state==='warEnded').map(w=>[w.id,w])).values()];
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
