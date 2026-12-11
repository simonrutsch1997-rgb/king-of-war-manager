// Read-only round comparison shared by dashboard and CWL standings.
import {memberOdds,prewarMemberOdds} from '../predict.js';
import {memberTh} from '../cwl-planner.js';
import {warAttackSlots} from '../combat-statistics.js';
import {targetDifficulty} from './warPlanCard.js';
import {esc,num,thImg,warPhase} from '../util.js';
import {store} from '../store.js';

export function cwlRoundOdds({war,clan,opponent,own,enemy,round,season},oddsFor=memberOdds){
    if(!own?.length||!enemy?.length||!clan?.tag||!opponent?.tag)return null;
    const normalize=m=>({...m,townhallLevel:memberTh(m)});
    try{return oddsFor(war?{...war,clan:{...war.clan,members:own.map(normalize)},opponent:{...war.opponent,members:enemy.map(normalize)}}:{id:'cwl-round-'+season+'-'+round,state:'future',kind:'cwl',clan:{tag:clan.tag,members:own.map(normalize)},opponent:{tag:opponent.tag,members:enemy.map(normalize)}});}catch{return null;}
}
export function cwlTargetFor(player,position,slots,tactic,opponentTag){
    if(!player)return null;
    const target=player.attacks?.[0]?.defenderTag;
    if(target)return slots.find(r=>r.enemy?.tag===target)?.enemy||null;
    if(tactic&&tactic.opponentTag===opponentTag){
        if(tactic.strategy==='free')return null;
        return slots.find(r=>r.enemy?.tag===tactic.targets?.[player.tag])?.enemy||(tactic.strategy==='mirror'?slots.find(r=>r.position===position)?.enemy:null);
    }
    return slots.find(r=>r.position===position)?.enemy||null;
}
export function cwlMatchupListHtml({comparison,war,clan,opponent,tactic,ownSource,enemySource,phase=war?.state?warPhase(war):war?'preparation':'future',odds,tag=store.session?.tag}){
    const slots=comparison?.rows||[],size=slots.length;
    if(!slots.some(r=>r.ours||r.enemy))return '<p class="note">Keine belastbaren Aufstellungsdaten verfügbar.</p>';
    const known=phase==='ended'||phase==='inWar'?!!war&&warAttackSlots(war,war.clan).players!==null:false;
    const positions=new Map(slots.filter(r=>r.enemy).map(r=>[r.enemy.tag,r.position]));
    const formatSource=source=>({actual:'Bestätigt',released:'Freigegeben · vorläufig',forecast:'Prognose',partial:'Teilweise erfasst',unknown:'Offen'}[source]||'Offen');
    const cell=(m,position,enemy=false,attacker=null)=>{
        if(!m)return '<div class="dashboard-detail-player note">'+(enemy&&tactic?.strategy==='free'?'Freie Zielwahl':'Nicht erfasst')+'</div>';
        const lv=memberTh(m),name=esc((m.name||m.tag)+(m.tag===tag?' · Du':'')),link=enemy&&enemySource==='actual'&&war?.id&&attacker?'<button type="button" class="dashboard-matchup-name" data-cwl-enemy="'+esc(m.tag)+'" data-cwl-war="'+esc(war.id)+'" data-cwl-attacker="'+esc(attacker.tag)+'">'+name+'</button>':!enemy&&m.tag?'<a class="player-link" href="#/members/'+encodeURIComponent(m.tag.replace(/^#/,''))+'">'+name+'</a>':'<strong>'+name+'</strong>';
        return '<div class="dashboard-detail-player"><div class="dashboard-detail-identity">'+(Number.isInteger(lv)&&lv>0?'<img src="'+thImg(lv)+'" alt="">':'')+'<div><small>#'+esc(position??'—')+' · RH '+esc(lv??'—')+'</small>'+link+'</div></div>'+(!enemy&&known?'<small class="note">'+(m.attacks?.length||0)+' / 1 Angriff</small>':'')+'</div>';
    };
    const fitFor=(a,b,provider)=>a&&b?targetDifficulty(a,b,provider):null;
    const history=phase==='ended'||phase==='unconfirmed'||slots.some(r=>r.ours?.attacks?.length)?(war?prewarMemberOdds(war):null):null;
    const rows=(mode)=>slots.filter(r=>mode==='roster'?(r.ours||r.enemy):r.ours).map(r=>{
        const a=r.ours,hit=mode==='attack'?a?.attacks?.find(x=>Number.isInteger(x.stars)&&Number.isFinite(x.destructionPercentage)):null;
        const b=mode==='roster'?r.enemy:cwlTargetFor(a,r.position,slots,tactic,opponent?.tag);
        const historical=phase==='ended'||!!hit;
        const fit=fitFor(a,b,historical?history:odds),pct=fit?.pct;
        const quality=Number.isFinite(pct)&&!hit&&phase!=='ended'&&phase!=='unconfirmed'?(fit.tone==='win'?'good':fit.tone==='prep'?'fair':'critical'):'unknown';
        const done=!!hit||known&&phase==='ended';
        const open=known&&phase==='inWar'&&!hit;
        const reverse=mode==='roster'&&a&&b&&phase!=='ended'&&phase!=='unconfirmed'?fitFor(b,a,odds):null;
        const targetLabel=hit?'Tatsächliches Ziel':mode==='roster'?'Positionsvergleich':tactic?.strategy==='free'?'Freie Zielwahl':tactic?.confirmed&&tactic.targets?.[a?.tag]?(tactic.binding?'Bestätigtes Ziel':'Bestätigte Empfehlung'):tactic?'Vorläufiges Ziel':'Spiegel · Vorschlag';
        let middle=hit?'<strong>'+hit.stars+' ★ <small>'+num(hit.destructionPercentage,1)+'%</small></strong><small class="note">'+targetLabel+'</small>'+(Number.isFinite(pct)?'<small class="note">Rekonstr. '+pct+'% · '+num(fit.mu,2)+' ★</small>':''):
          phase==='ended'&&mode==='attack'?'<span class="note">'+(known?'Kein Angriff':'Angriff nicht erfasst')+'</span>':
          mode==='roster'&&phase==='ended'?'<span class="note">Aufstellung</span>':
          phase==='unconfirmed'?'<span class="note">Daten unbestätigt</span>':
          Number.isFinite(pct)?'<strong>'+pct+'%</strong><div class="overview-meter"><i style="width:'+pct+'%"></i></div><small class="note">'+num(fit.mu,2)+' ★ erw.</small><small class="note">'+targetLabel+'</small>':'<span class="note">'+(tactic?.strategy==='free'&&mode==='attack'?'Freie Zielwahl':'Keine Prognose')+'</span>';
        if(Number.isFinite(reverse?.pct))middle+='<small class="note">Gegner '+reverse.pct+'% 3★</small>';
        return {quality,done,open,html:'<article class="dashboard-detail-matchup" data-matchup-quality="'+quality+'" data-cwl-open="'+open+'" data-cwl-done="'+done+'"'+(a?.tag===tag?' data-own-matchup':'')+'>'+cell(a,r.position,false)+'<div class="dashboard-lineup-center '+quality+'">'+middle+'</div>'+cell(b,positions.get(b?.tag),true,a)+'</article>'};
    });
    const attackRows=rows('attack'),rosterRows=rows('roster'),showRoster=!attackRows.length,counts=['good','fair','critical'].map(k=>attackRows.filter(r=>r.quality===k).length),available=counts.some(Boolean);
    const title=phase==='ended'?'Angriffsergebnisse':'Angriffschancen';
    const header='<div class="dashboard-detail-head"><strong>'+esc(clan?.name||'Unser Clan')+'</strong><span class="note">'+(phase==='ended'?'Ergebnis':'3★ / Sterne')+'</span><strong>'+esc(opponent?.name||'Gegner offen')+'</strong></div>';
    return '<div class="cwl-shared-comparison" data-cwl-comparison><p class="note">Eigener Kader '+slots.filter(r=>r.ours).length+'/'+size+' · '+formatSource(ownSource)+' · Gegner '+slots.filter(r=>r.enemy).length+'/'+size+' · '+formatSource(enemySource)+'</p><div class="seg dashboard-matchup-filters" role="group" aria-label="Aufstellungsansicht"><button type="button" data-cwl-mode="attack" aria-pressed="'+!showRoster+'">'+title+'</button><button type="button" data-cwl-mode="roster" aria-pressed="'+showRoster+'">Kadervergleich</button></div><div data-cwl-mode-panel="attack"'+(showRoster?' hidden':'')+'>'+(phase==='ended'?'':'<div class="dashboard-matchup-kpis">'+['Vorteilhaft','Ausgeglichen','Kritisch'].map((l,i)=>'<div><span class="note">'+l+'</span><strong>'+(available?counts[i]:'—')+'</strong></div>').join('')+'</div>')+'<div class="seg dashboard-matchup-filters" role="group" aria-label="Angriffsfilter">'+[['all','Alle'],...(phase==='ended'?[]:[['critical','Kritisch']]),...(phase==='inWar'?[['open','Offen'],['done','Abgeschlossen']]:[])].map(([k,l])=>'<button type="button" data-cwl-filter="'+k+'" aria-pressed="'+(k==='all')+'">'+l+'</button>').join('')+'</div>'+header+'<div class="dashboard-detail-matchups">'+(attackRows.length?attackRows.map(r=>r.html).join(''):'<p class="note">Eigene Aufstellung noch nicht verfügbar.</p>')+'</div><p class="note">Geplante oder tatsächliche Ziele; Vorschläge sind keine verbindliche Zuweisung.</p></div><div data-cwl-mode-panel="roster"'+(!showRoster?' hidden':'')+'>'+header+'<div class="dashboard-detail-matchups">'+rosterRows.map(r=>r.html).join('')+'</div><p class="note">Vergleich der Kader nach Aufstellungsreihenfolge. Keine Zielzuweisung.</p></div></div>';
}
const bound=new WeakSet();
export function bindCwlLineupFilters(root){
    if(!root||bound.has(root))return;bound.add(root);
    root.addEventListener('click',e=>{
        const b=e.target.closest('[data-cwl-mode],[data-cwl-filter]');if(!b)return;
        const box=b.closest('[data-cwl-comparison]');if(!box)return;
        if(b.dataset.cwlMode){box.querySelectorAll('[data-cwl-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));box.querySelectorAll('[data-cwl-mode-panel]').forEach(x=>x.hidden=x.dataset.cwlModePanel!==b.dataset.cwlMode);}
        else{const panel=b.closest('[data-cwl-mode-panel]'),f=b.dataset.cwlFilter;panel.querySelectorAll('[data-cwl-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));panel.querySelectorAll('[data-matchup-quality]').forEach(x=>x.hidden=!(f==='all'||f==='critical'&&x.dataset.matchupQuality==='critical'||f==='open'&&x.dataset.cwlOpen==='true'||f==='done'&&x.dataset.cwlDone==='true'));}
    });
}
