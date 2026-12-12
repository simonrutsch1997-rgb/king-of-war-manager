/** Selection presentation only. The calling view remains responsible for the
 * underlying status/grade; this module never assesses players or targets. */
import {esc,num} from './util.js';
import {uiText} from './i18n.js';

const tones=new Set(['win','draw','warn','loss','prep']);
export const choiceGradeTone=Object.freeze({better:'win',neutral:'draw',tradeoff:'warn',risk:'loss',unknown:'prep'});
export function targetChoiceLabel(grade){
    return ({better:uiText('Sehr gut'),neutral:uiText('Geeignet'),tradeoff:uiText('Riskant'),risk:uiText('Ungeeignet'),unknown:uiText('Keine Prognose')})[grade]||uiText('Keine Prognose');
}
export function targetChoiceMetrics({p3,mu,delta}){
    if(!Number.isFinite(p3)||!Number.isFinite(mu))return uiText('Keine Prognosedaten');
    return Math.round(p3*100)+'% 3★ · '+num(mu,2)+' '+uiText('★ erwartet · Team:')+' '+(Number.isFinite(delta)?(delta>=0?'+':'')+num(delta,2):'—')+' ★';
}
export function choiceTone(tone){return tones.has(tone)?tone:null;}

export function optionHtml(option,current){
    const tone=choiceTone(option.tone);
    const status=option.status?String(option.status):'';
    const label=String(option.label);
    return `<option value="${esc(option.value)}"${String(option.value)===String(current)?' selected':''}${tone?' data-choice-tone="'+tone+'"':''}${option.disabled?' disabled':''}${status?' data-choice-label="'+esc(label)+'" data-choice-status="'+esc(status)+'"':''}>${esc(label)}${status?' · '+esc(status):''}</option>`;
}

/** Rich selection rows show the same tone with a dot and a readable label.
 * The native select retains the readable status but no color or marker. */
export function choiceBadge(tone,label){
    const safe=choiceTone(tone)||'draw';
    return `<span class="badge ${safe} choice-tone-badge" data-choice-tone="${safe}"><span class="choice-tone-dot" aria-hidden="true"></span>${esc(label)}</span>`;
}

/** Same label/status arrangement in every dropdown and rich planner row. */
export function choiceRowContent({label,sub,status,tone}){
    const safe=choiceTone(tone);
    const title=safe&&!status?choiceBadge(safe,label):`<span class="choice-row-label">${esc(label)}</span>`;
    return `<span class="choice-row-content"><span class="choice-row-main">${title}${status?choiceBadge(safe,status):''}</span>${sub?`<span class="choice-row-sub">${esc(sub)}</span>`:''}</span>`;
}
