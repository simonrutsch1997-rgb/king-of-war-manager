import {esc} from './util.js';

/** Shared centred subnavigation. Links navigate routes; buttons select a local
 * view. Callers own permissions, URL/state and event bindings. No data fetching. */
export function subnav(label,items,current,{id='',hook='data-value',group='',event=false}={}){
    const links=items.every(item=>item.href!==undefined);
    if(!links&&items.some(item=>item.href!==undefined))throw new Error('Mixed subnavigation types');
    if(!/^data-[a-z][a-z0-9-]*$/.test(hook))throw new Error('Invalid subnavigation hook');
    const tag=links?'nav':'div';
    const attrs=(id?' id="'+esc(id)+'"':'')+(!links?' role="group"':'')+(group?' data-seg="'+esc(group)+'"':'');
    return `<${tag} class="seg submenu member-subnav${event?' event-subnav':''}"${attrs} aria-label="${esc(label)}" data-ui-subnav>${items.map(({value,label,href})=>{
        const active=value===current;
        return links?`<a href="${esc(href)}"${active?' aria-current="page"':''}>${esc(label)}</a>`:
            `<button type="button" ${hook}="${esc(value)}" aria-pressed="${active}">${esc(label)}</button>`;
    }).join('')}</${tag}>`;
}

export function routeSubnav(label,tabs,current,options){
    return subnav(label,tabs.map(([value,href,label])=>({value,href,label})),current,options);
}
