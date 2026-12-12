/** Selection presentation only. The calling view remains responsible for the
 * underlying status/grade; this module never assesses players or targets. */
import {esc} from './util.js';

const tones=new Set(['win','draw','warn','loss','prep']);
export const choiceGradeTone=Object.freeze({better:'win',neutral:'draw',tradeoff:'warn',risk:'loss',unknown:'prep'});
export function choiceTone(tone){return tones.has(tone)?tone:null;}

export function optionHtml(option,current){
    const tone=choiceTone(option.tone);
    const status=option.status?String(option.status):'';
    const label=String(option.label);
    return `<option value="${esc(option.value)}"${String(option.value)===String(current)?' selected':''}${tone?' data-choice-tone="'+tone+'"':''}${option.disabled?' disabled':''}${status?' data-choice-label="'+esc(label)+'" data-choice-status="'+esc(status)+'"':''}>${tone?'● ':''}${esc(label)}${status?' · '+esc(status):''}</option>`;
}

/** Rich selection rows show the same tone with a dot and a readable label.
 * The native select retains a textual dot for its closed state and fallback. */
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
