import {warPlayerCell,warMatchupRow,warMatchupMetric,warMatchupQuality} from './warMatchupRow.js';
import {targetDifficulty} from './warPlanCard.js';
import {effectivePlan,planApplies} from '../warPlan.js';
import {attackSlots} from '../war-slots.js';
import {liveRecommendations,resolveCwSlot} from '../cw-live-targets.js';
import {warAttackSlots} from '../combat-statistics.js';
import {memberOdds,prewarMemberOdds} from '../predict.js';
import {store} from '../store.js';
import {esc,warPhase, num} from '../util.js';

export function cwMatchupListHtml(war,{odds=null,tag=store.session?.tag,stored=store.warPlans?.plans?.[war.id],phase=warPhase(war)}={}){
    const own=(war.clan.members||[]).slice().sort((a,b)=>a.mapPosition-b.mapPosition),enemy=(war.opponent.members||[]).slice().sort((a,b)=>a.mapPosition-b.mapPosition);
    const byTag=new Map(enemy.map(m=>[m.tag,m]));
    const known=warAttackSlots(war,war.clan,{preparation:phase==='preparation'}).players!==null,limit=war.attacksPerMember??2;
    const history=own.some(m=>m.attacks?.length)?prewarMemberOdds(war):null;
    const saved=planApplies(war)&&stored?.slots&&!stored.frozen,plan=effectivePlan(saved?stored:null);
    const slots=attackSlots(war,plan),recommendations=saved?liveRecommendations(war,plan,odds):new Map();
    const cell=(m,position,isEnemy=false,attacker=null,detail='',empty='Nicht erfasst')=>warPlayerCell(m,position,{enemy:isEnemy,ownTag:tag,detail,empty,link:m?.tag?isEnemy?(attacker?'<button type="button" class="dashboard-matchup-name" data-war-enemy="'+esc(m.tag)+'" data-war-id="'+esc(war.id)+'" data-war-attacker="'+esc(attacker.tag)+'">'+esc(m.name||m.tag)+'</button>':''):'<a class="player-link" href="#/members/'+encodeURIComponent(m.tag.replace(/^#/,''))+'">'+esc(m.name||m.tag)+(m.tag===tag?' · Du':'')+'</a>':''});
    const fit=(a,b,p)=>a&&b?targetDifficulty(a,b,p):null;
    const attackRows=own.flatMap(a=>Array.from({length:limit},(_,i)=>{
        const r=resolveCwSlot(war,a,plan,slots,recommendations,i),attack=r.a;
        const active=['preparation','inWar'].includes(phase);
        const mirror=!saved&&i===0&&active&&!attack&&!r.departed&&known?enemy.find(b=>b.mapPosition===a.mapPosition):null;
        const target=attack?byTag.get(attack.defenderTag):saved&&active?byTag.get(r.id):mirror;
        const f=fit(a,target,attack?history:odds),quality=active&&!attack?warMatchupQuality(f):'unknown';
        const label=attack?'Tatsächliches Ziel':saved?(r.binding?'Verbindliches Ziel':r.rec?'Empfehlung':r.rule==='cleanup'?'Aufräumziel · bedingt':r.allowed.free?'Empfehlung · freie Wahl':'Geplantes Ziel'):'Spiegel · Vorschlag';
        const empty=attack?'Ziel nicht erfasst':phase==='ended'?known?'Nicht ausgeführt':'Nicht erfasst':phase==='unconfirmed'?'Endstand unbestätigt':!known?'Angriffsstatus nicht erfasst':r.departed?'Clan verlassen':r.invalidTarget&&!r.id?'Ziel neu zuweisen':saved&&r.allowed.free?'Freie Zielwahl':i>0&&!saved?'Kein Folgeziel zugewiesen':'Kein Ziel erfasst';
        const done=!!attack||known&&phase==='ended',open=phase==='inWar'&&known&&!attack;
        return {quality,html:warMatchupRow({own:cell(a,a.mapPosition,false,null,'<small class="note">Angriff '+(i+1)+' / '+limit+'</small>'),enemy:cell(target,target?.mapPosition,true,a,'',empty),center:warMatchupMetric({fit:f,attack,label,empty,historical:!active}),quality,open,done,ownMatchup:a.tag===tag})};
    }));
    const rosterRows=Array.from(new Set([...own.map(m=>m.mapPosition),...enemy.map(m=>m.mapPosition)])).sort((a,b)=>a-b).map(pos=>{
        const a=own.find(m=>m.mapPosition===pos),b=enemy.find(m=>m.mapPosition===pos),f=fit(a,b,odds);
        return warMatchupRow({own:cell(a,pos),enemy:cell(b,pos,true,a),center:warMatchupMetric({fit:f,reverse:fit(b,a,odds),label:'Positionsvergleich',historical:phase==='ended'||phase==='unconfirmed',empty:'Kadervergleich'}),quality:warMatchupQuality(f),ownMatchup:a?.tag===tag});
    });
    const count=k=>attackRows.filter(r=>r.quality===k).length,available=attackRows.some(r=>r.quality!=='unknown');
    const head='<div class="dashboard-detail-head"><strong>'+esc(war.clan.name)+'</strong><span class="note">3★ / Sterne</span><strong>'+esc(war.opponent.name)+'</strong></div>';
    return '<div class="cwl-shared-comparison" data-cwl-comparison><p class="note">'+(saved?'Veröffentlichter Angriffsplan':'Kein freigegebener Angriffsplan · Spiegel nur als Vorschlag')+' · '+limit+' Angriffe pro Spieler</p><div class="seg dashboard-matchup-filters" role="group" aria-label="Aufstellungsansicht"><button type="button" data-cwl-mode="attack" aria-pressed="true">'+(phase==='ended'?'Angriffsergebnisse':'Angriffschancen')+'</button><button type="button" data-cwl-mode="roster" aria-pressed="false">Kadervergleich</button></div>'+
        '<div data-cwl-mode-panel="attack">'+(phase!=='ended'?'<div class="dashboard-matchup-kpis">'+[['Vorteilhaft','good'],['Ausgeglichen','fair'],['Kritisch','critical']].map(([label,k])=>'<div><span class="note">'+label+'</span><strong>'+(available?count(k):'—')+'</strong></div>').join('')+'</div>':'')+
        '<div class="seg dashboard-matchup-filters" role="group" aria-label="Angriffsfilter">'+[['all','Alle'],...(phase!=='ended'?[['critical','Kritisch']]:[]),...(phase==='inWar'?[['open','Offen'],['done','Abgeschlossen']]:[])].map(([k,l])=>'<button type="button" data-cwl-filter="'+k+'" aria-pressed="'+(k==='all')+'">'+l+'</button>').join('')+'</div>'+head+'<div class="dashboard-detail-matchups">'+attackRows.map(r=>r.html).join('')+'</div><p class="note">Tatsächliche Angriffe werden ihrem echten Ziel zugeordnet. Vorschläge sind keine verbindliche Zuweisung.</p></div>'+
        '<div data-cwl-mode-panel="roster" hidden>'+head+'<div class="dashboard-detail-matchups">'+rosterRows.join('')+'</div><p class="note">Vergleich nach Aufstellungsposition, keine Zielzuweisung.</p></div></div>';
}
