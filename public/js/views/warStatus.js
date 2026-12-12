import {uiText,t as tr} from '../i18n.js';
import {esc} from '../util.js';

// All war phases use one semantic palette. Result and lineup status remain
// separate from the phase (a preparation round can have a published lineup).
export function warPhaseStatusBadge(phase,{suffix=''}={}){
    const map={future:['gold',uiText('Planung')],preparation:['prep',uiText('Vorbereitung')],inWar:['live',uiText('Kampftag')],ended:['draw',tr('Ended')],unconfirmed:['warn',tr('Final not captured')]};
    const entry=map[phase];if(!entry)return '';
    const [tone,label]=entry;
    return '<span class="badge '+tone+'" data-war-phase="'+phase+'"'+(phase==='unconfirmed'?' title="'+esc(tr('The last snapshot was taken before the war ended.'))+'"':'')+'>'+(phase==='inWar'?'<span class="dot live" aria-hidden="true"></span>':'')+esc(label+(suffix?' · '+suffix:''))+'</span>';
}

export function personalLineupBadge(status,selected){
    const label=uiText(status);
    const is=(...keys)=>keys.some(k=>label===uiText(k));
    const tone=is('Vorläufig','Eingeplant · vorläufig','Voraussichtlich aufgestellt','Voraussichtlich nicht aufgestellt')?'prep':
        is('Beendet')?'draw':is('Kein Angriff erfasst')?'warn':selected===true?'win':'draw';
    return '<span class="badge '+tone+'">'+esc(label)+'</span>';
}
