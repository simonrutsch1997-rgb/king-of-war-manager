import {uiText,t as tr} from '../i18n.js';
import {esc} from '../util.js';

// All war phases use one semantic palette. Result and lineup status remain
// separate from the phase (a preparation round can have a published lineup).
function phaseMeta(phase){
    const map={future:['gold',uiText('Planung')],preparation:['prep',uiText('Vorbereitung')],inWar:['live',uiText('Kampftag')],ended:['draw',tr('Ended')],unconfirmed:['warn',tr('Final not captured')]};
    return map[phase];
}
export function warPhaseChoice(phase){
    const [tone,status]=phaseMeta(phase)||['draw',uiText('Unklar')];
    return {tone:tone==='live'?'loss':tone==='gold'?'warn':tone,status};
}
export function warPhaseStatusBadge(phase,{suffix=''}={}){
    const entry=phaseMeta(phase);if(!entry)return '';
    const [tone,label]=entry;
    return '<span class="badge '+tone+'" data-war-phase="'+phase+'"'+(phase==='unconfirmed'?' title="'+esc(tr('The last snapshot was taken before the war ended.'))+'"':'')+'>'+(phase==='inWar'?'<span class="dot live" aria-hidden="true"></span>':'')+esc(label+(suffix?' · '+suffix:''))+'</span>';
}

export function personalLineupBadge(status,selected){
    const label=uiText(status);
    const is=(...keys)=>keys.some(k=>label===uiText(k));
    const tone=is('Vorläufig','Eingeplant · vorläufig','Voraussichtlich aufgestellt','Voraussichtlich nicht aufgestellt','Prognose · dabei','Prognose · nicht dabei','Vorläufig freigegeben','Vorläufig aufgestellt','Vorläufig nicht aufgestellt','Nicht eingeplant')?'prep':
        is('Beendet')?'draw':is('Kein Angriff erfasst','Endstand offen')?'warn':selected===true?'win':'draw';
    return '<span class="badge '+tone+'">'+esc(label)+'</span>';
}

// A forecast is not a release; a released CWL lineup is not yet locked in game.
// Apply the same status everywhere a personal CWL lineup is presented.
export function cwlPersonalLineupStatus(data,tag){
    const selected=data?.lineup?.includes(tag),complete=Number.isInteger(data?.size)&&data.size>0&&data.lineup?.length===data.size;
    const own=data?.own?.find(m=>m.tag===tag);
    if(data?.fixed){
        if(selected&&own?.attacks?.length)return uiText('Erledigt');
        if(selected&&data.phase==='ended')return uiText('Kein Angriff erfasst');
        if(selected&&data.phase==='unconfirmed')return uiText('Endstand offen');
        if(selected)return uiText('Aufgestellt');
        return uiText(complete?'Nicht aufgestellt':'Aufstellung nicht erfasst');
    }
    if(data?.ownSource==='forecast')return uiText(selected?'Prognose · dabei':complete?'Prognose · nicht dabei':'Aufstellung offen');
    if(data?.released||data?.ownSource==='released')return uiText(selected?'Vorläufig freigegeben':complete?'Nicht eingeplant':'Aufstellung offen');
    if(data?.phase==='preparation'&&data.ownSource==='actual')return uiText(selected?'Vorläufig aufgestellt':complete?'Vorläufig nicht aufgestellt':'Aufstellung offen');
    return uiText('Aufstellung offen');
}
