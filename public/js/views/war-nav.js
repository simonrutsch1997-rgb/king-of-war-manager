import {uiText} from '../i18n.js';
import {t as tr} from '../i18n.js';
import {esc} from '../util.js';
import {store} from '../store.js';

function nav(label,current,tabs){
    return `<nav class="seg submenu member-subnav" aria-label="${esc(label)}">${tabs.map(([id,href,title])=>`<a href="${esc(href)}"${id===current?' aria-current="page"':''}>${esc(tr(title))}</a>`).join('')}</nav>`;
}
export function warNav(current){
    return nav('CW',current,[['current','#/wars','Current war'],...(store.session?.shared===true?[['plan','#/wars/plan','Edit war plan']]:[]),['history','#/wars/history','War archive'],['analysis','#/wars/analysis','War analysis']]);
}
export function cwlNav(current,season){
    const base='#/cwl'+(season?'/'+encodeURIComponent(season):'');
    return nav('CWL',current,[['standings',base,'Standings & rounds'],...(store.session?.shared===true?[['roster','#/cwl/planner'+(season?'/'+encodeURIComponent(season):''),uiText("Kaderplanung")],['rounds','#/cwl/rounds'+(season?'/'+encodeURIComponent(season):''),uiText("Kriegsplanung")],['forecast','#/cwl/forecast'+(season?'/'+encodeURIComponent(season):''),uiText("Saisonprognose")]]:[]),['scorecard',base+'/scorecard','Member scorecard'],['history','#/cwl/history','Season history']].map(([id,href,label])=>[id,id==='scorecard'&&!season?'#/cwl/scorecard':href,label]));
}
