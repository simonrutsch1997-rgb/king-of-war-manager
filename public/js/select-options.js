/** Selection presentation only. The calling view remains responsible for the
 * underlying status/grade; this module never assesses players or targets. */
import {esc} from './util.js';

const tones=new Set(['win','draw','warn','loss','prep']);
export const choiceGradeTone=Object.freeze({better:'win',neutral:'draw',tradeoff:'warn',risk:'loss',unknown:'prep'});
export function choiceTone(tone){return tones.has(tone)?tone:null;}

export function optionHtml(option,current){
    const tone=choiceTone(option.tone);
    return `<option value="${esc(option.value)}"${String(option.value)===String(current)?' selected':''}${tone?' data-choice-tone="'+tone+'"':''}${option.disabled?' disabled':''}>${tone?'● ':''}${esc(option.label)}</option>`;
}

/** Rich selection rows show the same tone with a dot and a readable label.
 * The native select uses a textual dot as a fallback on OS-native pickers. */
export function choiceBadge(tone,label){
    const safe=choiceTone(tone)||'draw';
    return `<span class="badge ${safe} choice-tone-badge" data-choice-tone="${safe}"><span class="choice-tone-dot" aria-hidden="true"></span>${esc(label)}</span>`;
}
