import {uiText} from '../i18n.js';
import {warMatchupRow,warPlayerCell,warMatchupMetric,warMatchupQuality} from './warMatchupRow.js';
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
export function cwlMatchupListHtml({comparison,war,clan,opponent,tactic,ownSource,enemySource,phase=war?.state?warPhase(war):war?'preparation':'future',odds,suggestMirror=true,tag=store.session?.tag}){
    const slots=comparison?.rows||[],size=slots.length;
    if(!slots.some(r=>r.ours||r.enemy))return ("<p class=\"note\">"+uiText("Keine belastbaren Aufstellungsdaten verfügbar.")+"</p>");
    const known=phase==='ended'||phase==='inWar'?!!war&&warAttackSlots(war,war.clan).players!==null:false;
    const positions=new Map(slots.filter(r=>r.enemy).map(r=>[r.enemy.tag,r.position]));
    const formatSource=source=>({actual:uiText("Bestätigt"),released:uiText("Freigegeben · vorläufig"),forecast:uiText("Prognose"),partial:uiText("Teilweise erfasst"),unknown:uiText("Offen")}[source]||uiText("Offen"));
    const cell=(m,position,enemy=false,attacker=null)=>{
        const name=esc((m?.name||m?.tag||'—')+(m?.tag===tag?' · Du':''));
        const link=enemy&&m&&enemySource==='actual'&&war?.id&&attacker?'<button type="button" class="dashboard-matchup-name" data-cwl-enemy="'+esc(m.tag)+'" data-cwl-war="'+esc(war.id)+'" data-cwl-attacker="'+esc(attacker.tag)+'">'+name+'</button>':!enemy&&m?.tag?'<a class="player-link" href="#/members/'+encodeURIComponent(m.tag.replace(/^#/,''))+'">'+name+'</a>':'';
        return warPlayerCell(m,position,{enemy,ownTag:tag,link,detail:!enemy&&known&&m?'<small class="note">'+(m.attacks?.length||0)+' / 1 Angriff</small>':'',empty:enemy&&tactic?.strategy==='free'?uiText("Freie Zielwahl"):uiText("Nicht erfasst")});
    };
    const fitFor=(a,b,provider)=>a&&b?targetDifficulty(a,b,provider):null;
    const history=phase==='ended'||phase==='unconfirmed'||slots.some(r=>r.ours?.attacks?.length)?(war?prewarMemberOdds(war):null):null;
    const rows=(mode)=>slots.filter(r=>mode==='roster'?(r.ours||r.enemy):r.ours).map(r=>{
        const a=r.ours,hit=mode==='attack'?a?.attacks?.find(x=>Number.isInteger(x.stars)&&Number.isFinite(x.destructionPercentage)):null;
        const b=mode==='roster'?r.enemy:(phase==='ended'||phase==='unconfirmed')&&!hit?null:!suggestMirror&&!tactic&&!a?.attacks?.length?null:cwlTargetFor(a,r.position,slots,tactic,opponent?.tag);
        const historical=phase==='ended'||!!hit;
        const fit=fitFor(a,b,historical?history:odds),pct=fit?.pct;
        const quality=Number.isFinite(pct)&&!hit&&phase!=='ended'&&phase!=='unconfirmed'?warMatchupQuality(fit):'unknown';
        const done=!!hit||known&&phase==='ended';
        const open=known&&phase==='inWar'&&!hit;
        const reverse=mode==='roster'&&a&&b&&phase!=='ended'&&phase!=='unconfirmed'?fitFor(b,a,odds):null;
        const targetLabel=hit?uiText("Tatsächliches Ziel"):mode==='roster'?uiText("Positionsvergleich"):tactic?.strategy==='free'?uiText("Freie Zielwahl"):tactic?.confirmed&&tactic.targets?.[a?.tag]?(tactic.binding?uiText("Bestätigtes Ziel"):uiText("Bestätigte Empfehlung")):tactic?uiText("Vorläufiges Ziel"):uiText("Spiegel · Vorschlag");
        const empty=phase==='ended'&&mode==='attack'?(known?uiText("Kein Angriff"):uiText("Angriff nicht erfasst")):mode==='roster'&&phase==='ended'?uiText("Aufstellung"):phase==='unconfirmed'?uiText("Daten unbestätigt"):tactic?.strategy==='free'&&mode==='attack'?uiText("Freie Zielwahl"):uiText("Keine Prognose");
        const middle=warMatchupMetric({fit,attack:hit,label:targetLabel,empty,historical:phase==='ended'||phase==='unconfirmed',reverse});
        return {quality,done,open,html:warMatchupRow({own:cell(a,r.position,false),enemy:cell(b,positions.get(b?.tag),true,a),center:middle,quality,open,done,ownMatchup:a?.tag===tag})};
    });
    const attackRows=rows('attack'),rosterRows=rows('roster'),showRoster=!attackRows.length,counts=['good','fair','critical'].map(k=>attackRows.filter(r=>r.quality===k).length),available=counts.some(Boolean);
    const title=phase==='ended'?uiText("Angriffsergebnisse"):uiText("Angriffschancen");
    const header='<div class="dashboard-detail-head"><strong>'+esc(clan?.name||uiText("Unser Clan"))+'</strong><span class="note">'+(phase==='ended'?uiText("Ergebnis"):uiText("3★ / Sterne"))+'</span><strong>'+esc(opponent?.name||uiText("Gegner offen"))+'</strong></div>';
    return ("<div class=\"cwl-shared-comparison\" data-cwl-comparison><p class=\"note\">"+uiText("Eigener Kader")+" ")+slots.filter(r=>r.ours).length+'/'+size+' · '+formatSource(ownSource)+(" "+uiText("· Gegner")+" ")+slots.filter(r=>r.enemy).length+'/'+size+' · '+formatSource(enemySource)+("</p><div class=\"seg dashboard-matchup-filters\" role=\"group\" aria-label=\""+uiText("Aufstellungsansicht")+"\"><button type=\"button\" data-cwl-mode=\"attack\" aria-pressed=\"")+!showRoster+'">'+title+'</button><button type="button" data-cwl-mode="roster" aria-pressed="'+showRoster+("\">"+uiText("Kadervergleich")+"</button></div><div data-cwl-mode-panel=\"attack\"")+(showRoster?' hidden':'')+'>'+(phase==='ended'?'':'<div class="dashboard-matchup-kpis">'+[uiText("Vorteilhaft"),uiText("Ausgeglichen"),uiText("Kritisch")].map((l,i)=>'<div><span class="note">'+l+'</span><strong>'+(available?counts[i]:'—')+'</strong></div>').join('')+'</div>')+("<div class=\"seg dashboard-matchup-filters\" role=\"group\" aria-label=\""+uiText("Angriffsfilter")+"\">")+[['all',uiText("Alle")],...(phase==='ended'?[]:[['critical',uiText("Kritisch")]]),...(phase==='inWar'?[['open',uiText("Offen")],['done',uiText("Abgeschlossen")]]:[])].map(([k,l])=>'<button type="button" data-cwl-filter="'+k+'" aria-pressed="'+(k==='all')+'">'+l+'</button>').join('')+'</div>'+header+'<div class="dashboard-detail-matchups">'+(attackRows.length?attackRows.map(r=>r.html).join(''):("<p class=\"note\">"+uiText("Eigene Aufstellung noch nicht verfügbar.")+"</p>"))+("</div><p class=\"note\">"+uiText("Geplante oder tatsächliche Ziele; Vorschläge sind keine verbindliche Zuweisung.")+"</p></div><div data-cwl-mode-panel=\"roster\"")+(!showRoster?' hidden':'')+'>'+header+'<div class="dashboard-detail-matchups">'+rosterRows.map(r=>r.html).join('')+("</div><p class=\"note\">"+uiText("Vergleich der Kader nach Aufstellungsreihenfolge. Keine Zielzuweisung.")+"</p></div></div>");
}
// Keep interaction state across an asynchronous forecast redraw. A mode
// switch is always mutually exclusive, including rounds without own players.
export function setCwlComparisonMode(box,mode){
    if(!box||!box.querySelector('[data-cwl-mode="'+mode+'"]'))return;
    box.querySelectorAll('[data-cwl-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.cwlMode===mode)));
    box.querySelectorAll('[data-cwl-mode-panel]').forEach(x=>x.hidden=x.dataset.cwlModePanel!==mode);
}
export function setCwlComparisonFilter(panel,f){
    if(!panel||!panel.querySelector('[data-cwl-filter="'+f+'"]'))return;
    panel.querySelectorAll('[data-cwl-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.cwlFilter===f)));
    panel.querySelectorAll('[data-matchup-quality]').forEach(x=>x.hidden=!(f==='all'||f==='critical'&&x.dataset.matchupQuality==='critical'||f==='open'&&x.dataset.cwlOpen==='true'||f==='done'&&x.dataset.cwlDone==='true'));
}
const bound=new WeakSet();
export function bindCwlLineupFilters(root){
    if(!root||bound.has(root))return;bound.add(root);
    root.addEventListener('click',e=>{
        const b=e.target.closest('[data-cwl-mode],[data-cwl-filter]');if(!b)return;
        const box=b.closest('[data-cwl-comparison]');if(!box)return;
        if(b.dataset.cwlMode)setCwlComparisonMode(box,b.dataset.cwlMode);
        else setCwlComparisonFilter(b.closest('[data-cwl-mode-panel]'),b.dataset.cwlFilter);
    });
}
