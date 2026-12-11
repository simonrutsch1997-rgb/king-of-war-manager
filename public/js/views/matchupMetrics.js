import {esc,num} from '../util.js';
import {store} from '../store.js';
import {trackedPerformance} from '../scouting.js';

const th=m=>m?.townhallLevel??m?.townHallLevel??m?.th;
const value=(n,d=0,s='')=>Number.isFinite(n)?num(n,d)+s:'—';
export function matchupMetricsHtml({own,enemy,fit,war,opponentTag,attack=null,now=Date.now()}){
    const gap=Number.isFinite(th(own))&&Number.isFinite(th(enemy))?th(enemy)-th(own):null;
    const profile=(store.matchupProfiles||[]).filter(p=>p.tag===enemy?.tag&&p.th===th(enemy)&&Number.isFinite(p.score)&&Date.parse(p.at)<=now&&now-Date.parse(p.at)<=6*86400000).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
    const history=opponentTag?trackedPerformance([...new Map([...(store.wars||[]),...(store.cwl||[]).flatMap(s=>s.wars||[])].filter(w=>w.id!==war?.id&&w.state==='warEnded').map(w=>[w.id,w])).values()],opponentTag).get(enemy?.tag):null;
    const tile=(label,v,sub='')=>'<div class="matchup-metric"><span class="note">'+label+'</span><strong>'+v+'</strong>'+(sub?'<small class="note">'+esc(sub)+'</small>':'')+'</div>';
    const best=enemy?.bestOpponentAttack;
    return '<div class="matchup-metric-grid">'+tile('RH-Differenz',gap==null?'—':gap===0?'Gleich':(gap>0?'+':'−')+Math.abs(gap)+' RH')+
        tile(attack?'Erreichte Sterne':'3★-Chance',attack?value(attack.stars,0,' ★'):value(fit?.pct,0,'%'))+
        tile(attack?'Zerstörung':'Erwartete Sterne',attack?value(attack.destructionPercentage,1,'%'):value(fit?.mu,2,' ★'))+
        tile('Gegner · Offensive',value(profile?.score,1,'%'),profile?'Ausbau zur vorherigen RH-Stufe':'Keine aktuelle Messung')+
        tile('Gegner Ø Sterne',history?.used?value(history.avgStars,2,' ★'):'—',history?.used?history.used+' erfasste Angriffe':'Keine Historie')+
        tile('Basisstatus',best?value(best.stars,0,' ★')+' · '+value(best.destructionPercentage,0,'%'):'—',best?'Stärkster erhaltener Angriff':'Kein bestätigter Treffer')+
        '</div>'+(!attack&&Number.isFinite(fit?.pct)?'<div class="matchup-probability"><span class="note">Prognose · 3-Sterne-Chance</span><div class="overview-meter"><i style="width:'+Math.min(100,Math.max(0,fit.pct))+'%"></i></div></div>':'');
}
