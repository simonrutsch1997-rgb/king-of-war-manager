import {uiText} from '../i18n.js';
import {cwlMatchupListHtml,cwlRoundOdds} from './cwlMatchupList.js';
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
    const ended=war.state==='warEnded';
    const actualTactic=valid||provisional?t:null;
    const data=roundData||{war,comparison,own:viewRoster,enemy,opponent:war.opponent,ownSource:provisional?'released':actual.length===war.teamSize?'actual':'partial',enemySource:enemy.length===war.teamSize?'actual':'partial'};
    const provider=cwlRoundOdds({war,clan:war.clan,opponent:data.opponent,own:data.own,enemy:data.enemy,round:war.round,season:war.season})||odds;
    const list=cwlMatchupListHtml({comparison:data.comparison,war,clan:war.clan,opponent:data.opponent,tactic:actualTactic,ownSource:data.ownSource,enemySource:data.enemySource,phase:data.phase,odds:provider});
    return `<div data-plan-card class="stack"><div class="card-head"><div><h3 class="card-title">${uiText("Gesamter Angriffsplan · R")}${war.round}</h3><p class="card-sub">${uiText("Ein Angriff pro Spieler ·")} ${valid?(t.binding?uiText("Verbindliche Ziele"):uiText("Empfehlungen")):provisional?uiText("Vorläufig veröffentlichte Ziele · nicht verbindlich"):uiText("Keine bestätigte taktische Freigabe")}</p></div><span class="badge ${valid?'win':'prep'}">${valid?uiText("Freigegeben"):provisional?uiText("Vorläufig freigegeben"):ended?uiText("Abgeschlossen"):uiText("Nicht freigegeben")}</span></div>${!valid&&!ended&&store.session?.shared===true?`<a class="btn" href="#/cwl/planner/${encodeURIComponent(war.season)}">${uiText("Kriegsplanung öffnen")}</a>`:''}${list}</div>`;
}
