import {uiText} from '../i18n.js';
import {esc,warPhase,warResult} from '../util.js';
import {roundClanBadge} from './cwlLineups.js';

// One presentation contract for every CWL round selector. Release state is
// optional planner metadata; it must not overwrite the observed war phase.
export function cwlRoundStatus({war,seasonEnded=false,now=Date.now()}={}){
    if(!war)return seasonEnded?{tone:'missing',label:uiText('Nicht erfasst')}:{tone:'future',label:uiText('Planung')};
    const phase=warPhase(war,now);
    if(phase==='ended'){
        const tone=warResult(war);
        return {tone,label:({win:uiText('Sieg'),loss:uiText('Niederlage'),draw:uiText('Remis')})[tone]};
    }
    if(phase==='inWar')return {tone:'live',label:uiText('Kampftag')};
    if(phase==='preparation')return {tone:'prep',label:uiText('Vorbereitung')};
    return {tone:'missing',label:uiText('Unbestätigt')};
}

export function cwlRoundReleaseLabel(status){
    return ({confirmed:uiText('Bestätigt'),'tactics-review':uiText('Ziele prüfen'),'lineup-review':uiText('Kader prüfen'),'missing-tactics':uiText('Ziele fehlen'),provisional:uiText('Plan vorl.'),lineup:uiText('Kader vorl.'),draft:uiText('Entwurf'),ended:uiText('Abgeschlossen')})[status]||'';
}

const hooks={dashboard:'data-dashboard-round',overview:'data-overview-round',planner:'data-focus-round'};

export function cwlRoundNavHtml(rounds,{selected,context,clans=[],seasonEnded=false,now=Date.now()}={}){
    const hook=hooks[context];
    if(!hook)throw new Error('Invalid CWL round selector context');
    return `<div class="seg cwl-round-tabs" role="group" aria-label="${esc(uiText('CWL-Rundenauswahl'))}" data-cwl-round-nav>${rounds.map(({round,war,opponent,release})=>{
        const {tone,label}=cwlRoundStatus({war,seasonEnded,now});
        const badge=roundClanBadge(opponent||war?.opponent,clans)||'<span class="round-unknown" aria-hidden="true">?</span>';
        const secondary=context==='planner'?cwlRoundReleaseLabel(release):'';
        const name=opponent?.name||war?.opponent?.name;
        return `<button type="button" class="cwl-round-button round-${tone}" data-cwl-round="${esc(round)}" ${hook}="${esc(round)}" aria-pressed="${round===selected}"${name?' title="'+esc(name)+'"':''}><strong>R${esc(round)}</strong>${badge}<small class="cwl-round-phase">${esc(label)}</small><small class="cwl-round-release-state"${secondary?'':' aria-hidden="true"'}>${esc(secondary)}</small></button>`;
    }).join('')}</div>`;
}
