import {t as tr} from '../i18n.js';
import {esc} from '../util.js';
export function eventNav(section,current,period){
    const base='#/'+section;
    const tabs=[['current',base,'Current event'],['history',base+'/history','History'],['players',base+'/players','Player statistics']];
    if(section==='raids')tabs.splice(1,0,['combat',base+'/combat'+(period?'/'+encodeURIComponent(period):''),'Attacks & defenses']);
    const label=section==='raids'?'Raid Weekends':'Clan Games';
    return `<nav class="seg submenu member-subnav event-subnav" aria-label="${esc(tr(label))}">${tabs.map(([id,href,title])=>`<a href="${href}"${id===current?' aria-current="page"':''}>${esc(tr(id==='current'?(section==='raids'?'Current weekend':'Current Clan Games'):title))}</a>`).join('')}</nav>`;
}

/** Count only confirmed historical roster opportunities; outside participants do not inflate rates. */
export function raidPlayerStats(evidence){
    const rows=new Map();
    for(const w of evidence||[]){
        if(!Array.isArray(w.rosterTags)||!Array.isArray(w.activeTags))continue;
        const active=new Set(w.activeTags);
        for(const tag of new Set(w.rosterTags)){
            const r=rows.get(tag)||{eligible:0,played:0};
            r.eligible++;if(active.has(tag))r.played++;
            rows.set(tag,r);
        }
    }
    return rows;
}
