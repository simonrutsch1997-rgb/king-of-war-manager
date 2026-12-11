import {warAttackSlots} from '../combat-statistics.js';
import {cwlReleaseConfirmed} from '../cwl-tactics.js';
import {store} from '../store.js';
import {esc,num,thImg} from '../util.js';
import {memberTh} from '../cwl-planner.js';
import {roundComparison} from './cwlLineups.js';
import {targetDifficulty} from './warPlanCard.js';

export function cwlPlanOutput(war,odds,published=store.warPlans?.cwlPublished?.[String(war.season).slice(0,7)]?.published,roundData=null){
    const t=roundData?roundData.tactic:published?.tactics?.[war.round],actual=war.clan.members||[],enemy=roundData?roundData.enemy:war.opponent.members||[];
    const released=published?.lineups?.[war.round]||[];
    const valid=roundData?roundData.confirmed:cwlReleaseConfirmed(war,published);
    const provisional=war.state==='preparation'&&t?.opponentTag===war.opponent.tag&&released.length===war.teamSize&&enemy.length===war.teamSize&&!valid;
    const viewRoster=(provisional||war.state==='preparation'&&released.length===war.teamSize)?released.map(tag=>actual.find(p=>p.tag===tag)||(store.clan?.memberList||[]).find(p=>p.tag===tag)||{tag,name:tag}):actual;
    const comparison=roundData?.comparison??roundComparison({fixed:war.state!=='preparation'||released.length!==war.teamSize,war},viewRoster,war.teamSize);
    const ordered=comparison.rows.filter(r=>r.ours).map(r=>({...r.ours,townhallLevel:memberTh(r.ours),mapPosition:r.position,displayPosition:r.position}));
    const enemyPositions=new Map(comparison.rows.filter(r=>r.enemy).map(r=>[r.enemy.tag,r.position]));
    const ended=war.state==='warEnded';
    const known=warAttackSlots(war,war.clan,{preparation:war.state==='preparation'}).players!==null;
    const player=(p,own,tag)=>p?`<div class="cwl-lineup-player"><img src="${thImg(memberTh(p))}" alt=""><div class="min-w-0"><span class="cwl-lineup-name">${own?`<a class="player-link" href="#/members/${encodeURIComponent(p.tag.replace(/^#/,''))}">${esc(p.name||p.tag)}</a>`:`<button type="button" class="player-link cw-player-name" data-enemy-profile="${esc(p.tag)}" data-own="${esc(tag)}">${esc(p.name||p.tag)}</button>`}</span><span class="li-sub">RH ${memberTh(p)??'—'} · #${own?p.displayPosition:enemyPositions.get(p.tag)??'—'}</span></div></div>`:'<span class="note">'+(t?.strategy==='free'&&(valid||provisional)?'Freie Zielwahl':'Kein freigegebenes Angriffsziel')+'</span>';
    const card=p=>{
        const attack=p.attacks?.[0],target=enemy.find(e=>e.tag===(attack?.defenderTag||(valid||provisional?t.targets?.[p.tag]:null)));
        const fit=!attack&&target?targetDifficulty(p,target,odds):null;
        return `<article class="cw-combat-card cwl-planner-match"><div class="cw-matchup-title"><span>Angreifer</span><strong>#${p.displayPosition??'—'}</strong><span>${attack?'Tatsächlicher Gegner':'Angriffsziel'}</span></div><div class="cw-matchup-grid"><div>${player(p,true)}</div><div>${player(target,false,p.tag)}</div></div>${attack?`<p class="note">Erledigt · <strong>${attack.stars} ★ · ${num(attack.destructionPercentage,1)}%</strong></p>`:!known?'<p class="note">Angriffsstatus nicht erfasst</p>':ended?'<p class="note">Kein Angriff erfasst</p>':fit?`<div class="cw-matchup-estimate"><span class="badge ${fit.tone}">${esc(fit.label)}</span><strong>${fit.pct??'—'}% 3★ · ${num(fit.mu,2)} ★ erwartet</strong><div class="scout-bar-track"><i class="scout-own" style="width:${fit.pct??0}%"></i></div></div>`:'<p class="note">'+(valid?'Keine verbindliche Zuweisung':'Kein freigegebenes Ziel')+'</p>'}</article>`;
    };
    const pending=ordered.filter(p=>!p.attacks?.length),done=ordered.filter(p=>p.attacks?.length);
    return `<div data-plan-card class="stack"><div class="card-head"><div><h3 class="card-title">Gesamter Angriffsplan · R${war.round}</h3><p class="card-sub">Ein Angriff pro Spieler · ${valid?(t.binding?'Verbindliche Ziele':'Empfehlungen'):provisional?'Vorläufig veröffentlichte Ziele · nicht verbindlich':'Keine bestätigte taktische Freigabe'}</p></div><span class="badge ${valid?'win':'prep'}">${valid?'Freigegeben':provisional?'Vorläufig freigegeben':ended?'Abgeschlossen':'Nicht freigegeben'}</span></div>${!valid&&!ended&&store.session?.shared===true?`<a class="btn" href="#/cwl/rounds/${encodeURIComponent(war.season)}">Kriegsplanung öffnen</a>`:''}<h4 class="card-title">${!known?'Angriffsstatus nicht erfasst':ended?'Nicht ausgeführte Angriffe':'Offene Angriffe'} · ${pending.length}</h4><div class="cwl-planner-match-grid">${pending.map(card).join('')||'<p class="note">Keine offenen Angriffe.</p>'}</div>${done.length?`<details ${ended?'open':''}><summary>Absolvierte Angriffe · ${done.length}</summary><div class="cwl-planner-match-grid">${done.map(card).join('')}</div></details>`:''}</div>`;
}
