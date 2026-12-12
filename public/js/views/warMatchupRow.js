// Shared visual primitives for a war matchup. Tactical decisions belong to the
// format-specific model, not the renderer.
import {uiText,t as tr} from '../i18n.js';
import {esc,num,thImg} from '../util.js';
import {memberTh} from '../cwl-planner.js';
import {subnav} from '../subnav.js';
import {kpi} from '../ui.js';
import {attackStatistics,warAttackSlots} from '../combat-statistics.js';

export function warPlayerCell(m,position,{enemy=false,ownTag=null,link='',detail='',empty=tr('Not recorded'),personal=false}={}){
    const cls=personal?'dashboard-matchup-player'+(enemy?' is-opponent':''):'dashboard-detail-player'+(enemy?' is-opponent':'');
    if(!m)return '<div class="'+cls+' note">'+esc(empty)+'</div>';
    const hall=memberTh(m),name=esc((m.name||m.tag||'—')+(m.tag===ownTag?' · '+tr('You'):''));
    const title=link||'<strong>'+name+'</strong>',meta='<small>#'+esc(position??m.mapPosition??'—')+' · TH '+esc(hall??'—')+'</small>';
    const body=(Number.isInteger(hall)&&hall>0?'<img src="'+thImg(hall)+'" alt="">':'')+'<div>'+(personal?title+meta:meta+title)+'</div>';
    return '<div class="'+cls+'">'+(personal?body:'<div class="dashboard-detail-identity">'+body+'</div>')+detail+'</div>';
}
export function warMatchupQuality(fit){
    return Number.isFinite(fit?.pct)?fit.pct>=60?'good':fit.pct>=30?'fair':'critical':'unknown';
}
export function warMatchupMetric({fit,attack,label='',empty=tr('No forecast'),historical=false,reverse=null}={}){
    if(attack)return '<strong>'+esc(attack.stars)+' ★ <small>'+num(attack.destructionPercentage,1)+'%</small></strong>'+(Number.isFinite(attack.destructionPercentage)?'<div class="overview-meter war-actual-meter"><i style="width:'+Math.max(0,Math.min(100,attack.destructionPercentage))+'%;background:var('+(attack.stars===3?'--good':attack.stars===2?'--warn':'--bad')+')"></i></div>':'')+'<small class="note">'+esc(label||tr('Actual target'))+'</small>'+(Number.isFinite(fit?.pct)?'<small class="note">'+tr('Reconstructed {0}% · {1} ★',fit.pct,num(fit.mu,2))+'</small>':'');
    if(historical||!Number.isFinite(fit?.pct))return '<span class="note">'+esc(empty)+'</span>';
    return '<strong>'+fit.pct+'% 3★</strong><div class="overview-meter"><i style="width:'+Math.max(0,Math.min(100,fit.pct))+'%"></i></div><small class="note">'+tr('{0} ★ forecast',num(fit.mu,2))+'</small>'+(label?'<small class="note">'+esc(label)+'</small>':'')+(Number.isFinite(reverse?.pct)?'<small class="note">'+tr('Opponent {0}% 3★',reverse.pct)+(Number.isFinite(reverse.mu)?' · '+tr('{0} ★ forecast',num(reverse.mu,2)):'')+'</small>':'');
}
export function warMatchupRow({own,enemy,center,quality='unknown',open=false,done=false,ownMatchup=false,extra='',attributes=''}) {
    return '<article class="dashboard-detail-matchup" data-matchup-quality="'+quality+'" data-cwl-open="'+open+'" data-cwl-done="'+done+'" data-matchup-done="'+done+'"'+(ownMatchup?' data-own-matchup':'')+(attributes?' '+attributes:'')+'>'+own+'<div class="dashboard-lineup-center '+quality+'">'+center+'</div>'+enemy+(extra?'<div class="war-matchup-extra">'+extra+'</div>':'')+'</article>';
}

// A player is the visual unit of planning, regardless of the number of attacks.
export function warPlannerPlayer({player,position,capacity,slots,actions='',link='',selection='',empty=uiText("Freier Platz")}){
    const used=player?.attacks?.length??0;
    return '<section class="member-plan-row war-planner-player" data-war-planner-player><header class="war-planner-player-head">'+warPlayerCell(player,position,{link,empty,detail:player?'<span class="note">'+used+' / '+capacity+' '+uiText("Angriffe")+'</span>':''})+selection+'</header><div class="shared-war-slots">'+slots+'</div>'+(actions?'<div class="war-planner-player-actions">'+actions+'</div>':'')+'</section>';
}
export function warPlannerSlotIdentity(index,status='',tone=''){
    return '<div class="dashboard-detail-player war-planner-slot-label"><strong>'+uiText("Angriff")+' '+index+'</strong>'+(status?'<span class="badge '+esc(tone)+'">'+esc(status)+'</span>':'')+'</div>';
}
export function warPlannerTargetLock(attributes,checked,disabled=false){
    return '<label class="war-planner-target-lock"><input type="checkbox" '+attributes+(checked?' checked':'')+(disabled?' disabled':'')+'> '+uiText("Ziel fixieren")+'</label>';
}

// Observed attacks only. Aggregate scores cannot reconstruct attack averages.
export function warSideAttackStatistics(side){
    return attackStatistics((side?.members||[]).flatMap(m=>(m.attacks||[]).map(a=>({stars:a.stars,destruction:a.destructionPercentage}))));
}
export function warBilateralAttackStatisticsHtml(war,phase,{omitShared=false}={}){
    if(!war||!['inWar','ended','unconfirmed'].includes(phase))return '';
    const own=warSideAttackStatistics(war.clan),enemy=warSideAttackStatistics(war.opponent);
    const samples=(side,stat)=>{const count=side?.attacks;return Number.isInteger(count)&&count>=0&&(stat.used>0||warAttackSlots(war,side).players!==null)?stat.used+' / '+count:stat.used?String(stat.used):'—';};
    const complete=omitShared&&[war.clan,war.opponent].every((side,i)=>Number.isInteger(side?.attacks)&&side.attacks===[own,enemy][i].used);
    const fmt=(n,d=1,suffix='')=>n==null?'—':num(n,d)+suffix;
    const coverage=(side,stat)=>Number.isInteger(side?.attacks)&&side.attacks>0?stat.used/side.attacks:null;
    const line=(label,a,b,x,y)=>warComparisonMetricHtml(label,a,b,x,y);
    return '<section data-war-bilateral-stats aria-label="'+esc(tr('Combat performance'))+'"><h3 class="card-title">'+tr('Combat performance')+'</h3>'+
        '<div class="dashboard-detail-head"><strong>'+esc(war.clan?.name||uiText("Unser Clan"))+'</strong><span></span><strong>'+esc(war.opponent?.name||uiText("Gegner offen"))+'</strong></div>'+
        line(uiText("Bestätigte Angriffe"),samples(war.clan,own),samples(war.opponent,enemy),coverage(war.clan,own),coverage(war.opponent,enemy))+
        (complete?'':line(tr('Avg stars / attack'),fmt(own.avgStars,2),fmt(enemy.avgStars,2),own.avgStars==null?null:own.avgStars/3,enemy.avgStars==null?null:enemy.avgStars/3))+
        line(tr('Avg destruction'),fmt(own.avgDestruction,1,'%'),fmt(enemy.avgDestruction,1,'%'),own.avgDestruction==null?null:own.avgDestruction/100,enemy.avgDestruction==null?null:enemy.avgDestruction/100)+
        (complete?'':line(tr('Triple rate'),fmt(own.tripleRate==null?null:own.tripleRate*100,1,'%'),fmt(enemy.tripleRate==null?null:enemy.tripleRate*100,1,'%'),own.tripleRate,enemy.tripleRate))+'</section>';
}

/** Shared comparison shell. CW/CWL supply their own actual attack, target and
 * roster rows; only the presentation, controls, counters and filters live here. */
export function warComparisonHtml({war,phase,ownName,enemyName,context,attackRows,rosterRows,attackNote,rosterNote,attackEmpty=uiText("Eigene Aufstellung noch nicht verfügbar.")}){
    const showRoster=!attackRows.length;
    const title=phase==='ended'?uiText("Angriffsergebnisse"):uiText("Angriffschancen");
    const header='<div class="dashboard-detail-head"><strong>'+esc(ownName||uiText("Unser Clan"))+'</strong><span class="note">'+(phase==='ended'?uiText("Ergebnis"):uiText("3★ / Sterne"))+'</span><strong>'+esc(enemyName||uiText("Gegner offen"))+'</strong></div>';
    const counts=['good','fair','critical'].map(k=>attackRows.filter(r=>r.quality===k).length),available=counts.some(Boolean);
    const counters=phase==='ended'?'':'<div class="kpis war-comparison-kpis">'+[uiText("Vorteilhaft"),uiText("Ausgeglichen"),uiText("Kritisch")].map((label,i)=>kpi(label,available?counts[i]:'—','','',{className:available?'war-count-'+['good','fair','critical'][i]:''})).join('')+'</div>';
    const filters='<div class="seg dashboard-matchup-filters" role="group" aria-label="'+esc(uiText("Angriffsfilter"))+'">'+[['all',uiText("Alle")],...(phase==='ended'?[]:[['critical',uiText("Kritisch")]]),...(phase==='inWar'?[['open',uiText("Offen")],['done',uiText("Abgeschlossen")]]:[])].map(([k,l])=>'<button type="button" data-cwl-filter="'+k+'" aria-pressed="'+(k==='all')+'">'+l+'</button>').join('')+'</div>';
    const panel=(mode,visible,body)=>'<div data-cwl-mode-panel="'+mode+'"'+(visible?'':' hidden')+'>'+body+'</div>';
    const list=rows=>'<div class="dashboard-detail-matchups">'+rows+'</div>';
    return '<div class="cwl-shared-comparison" data-cwl-comparison'+(war?.id?' data-war-analysis-id="'+esc(war.id)+'"':'')+'><p class="note">'+esc(context)+'</p>'+
        subnav(uiText("Aufstellungsansicht"),[{value:'attack',label:title},{value:'roster',label:uiText("Kadervergleich")}],showRoster?'roster':'attack',{hook:'data-cwl-mode'})+
        panel('attack',!showRoster,warBilateralAttackStatisticsHtml(war,phase,{omitShared:true})+counters+filters+header+list(attackRows.length?attackRows.map(r=>r.html).join(''):'<p class="note">'+esc(attackEmpty)+'</p>')+'<p class="note">'+esc(attackNote)+'</p>')+
        panel('roster',showRoster,header+list(rosterRows.map(r=>typeof r==='string'?r:r.html).join(''))+'<p class="note">'+esc(rosterNote)+'</p>')+'</div>';
}

/** Bilateral metrics share the same scale on both sides; no fill for unknown data. */
export function warComparisonMetricHtml(label,a,b,x,y,cls='dashboard-detail-metric'){
 const bar=(n,side)=>'<div class="war-compare-track '+side+'">'+(Number.isFinite(n)?'<i style="width:'+Math.max(0,Math.min(1,n))*100+'%"></i>':'')+'</div>';
 return '<div class="'+cls+' war-compare-metric"><strong>'+a+'</strong><span class="note">'+esc(label)+'</span><strong>'+b+'</strong><div class="war-compare-bars" aria-hidden="true">'+bar(x,'own')+bar(y,'enemy')+'</div></div>';
}
