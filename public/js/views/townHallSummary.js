import {viewState} from '../navigation-state.js';
import { t as tr } from '../i18n.js';
import { esc, assetUrl, thImg, num } from '../util.js';
import { fetchClanProfile } from '../scouting.js';
import {memberTh} from '../cwl-planner.js';

// API and normalized planner rosters share the same TH resolver. Unknown levels stay unknown.
export function townHallStats(roster = []) {
    const counts = new Map();
    let sum = 0, known = 0;
    for (const m of roster) {
        const th = memberTh(m);
        if (!Number.isInteger(th) || th < 1) continue;
        counts.set(th,(counts.get(th)||0)+1);
        sum += th;
        known++;
    }
    return {
        total:roster.length, known, unknown:roster.length-known,
        average:known?sum/known:null,
        levels:[...counts].sort((a,b)=>b[0]-a[0]).map(([th,count])=>({th,count}))
    };
}

/** One distribution renderer for the full roster, actual and predicted
 * lineups. Percentages use the supplied roster total, including unknown TH. */
export function rosterDistributionHtml(stats,{levels=stats.levels,className=''}={}) {
    if(!levels.length)return '';
    return `<div class="th-summary-levels roster-distribution${className?' '+esc(className):''}">${levels.map(({th,count})=>{
        const share=stats.total?100*count/stats.total:0;
        return `<div class="th-summary-level"><img src="${thImg(th)}" alt=""><span class="th-summary-label">TH ${th}</span><strong>${count}<span>×</span></strong><small class="note">${num(share,0)}%</small><div class="overview-meter" aria-hidden="true"><i style="width:${share}%"></i></div></div>`;
    }).join('')}</div>`;
}

/** Shared compact card. No dropdown; select the whole clan or an actual CW lineup. */
export function townHallSummaryHtml({clan, href, options, selected, status='', roster=[], sample=false, usage=null, dashboard=false}) {
    const stats=townHallStats(roster);
    const allLevels=dashboard?options.flatMap(o=>townHallStats(o.roster||[]).levels.map(l=>l.th)):[];
    const levels=stats.known&&allLevels.length?Array.from({length:Math.max(...allLevels)-Math.min(...allLevels)+1},(_,i)=>{const th=Math.max(...allLevels)-i;return {th,count:stats.levels.find(l=>l.th===th)?.count||0};}):stats.levels;
    return `<section class="card overview-th-summary${dashboard?' dashboard-roster':''}">
        <div class="th-summary-head">
            <a class="th-summary-clan row scout-clan-link" href="${esc(href)}" title="${esc(tr(dashboard?'Roster composition':'Open clan profile'))}">
                ${dashboard?'':`<img class="th-summary-badge" src="${esc(assetUrl(clan.badgeUrls?.small))}" alt="">`}
                <div class="min-w-0"><h2 class="card-title">${dashboard?tr('TH distribution'):esc(clan.name||clan.tag)}</h2><p class="card-sub">${status==='loading'?tr('Loading…'):stats.total?(dashboard?tr('Roster by TH'):tr('{0} members',stats.total)):tr('No roster available.')}${sample?' · '+tr('Demo roster'):''}</p></div>
            </a>
            <div class="th-summary-metrics"><div class="th-summary-avg"><span class="card-sub">${tr('Avg Town Hall')}</span><strong>${stats.average==null?'—':num(stats.average,1)}</strong></div>
            ${dashboard?`<div class="th-summary-avg"><span class="card-sub">${tr('Players')}</span><strong>${stats.total}</strong></div>`:`<div class="th-summary-avg" title="${esc(tr('Average usage across up to 30 completed CW with known attack totals.'))}"><span class="card-sub">${tr('Avg attack rate · last 30 CW')}</span><strong>${usage?.rate==null?'—':num(usage.rate*100,1)+' %'}</strong><span class="card-sub">${usage?.count?tr('{0} CW',usage.count):tr('No data')}</span></div>`}</div>
        </div>
        ${options.length>1?`<div class="th-summary-options" role="group" aria-label="${tr('Roster')}">${dashboard?`<select class="select" data-th-select aria-label="${tr('Roster')}">${options.map(o=>`<option value="${esc(o.value)}" ${selected===o.value?'selected':''}>${esc(o.label)}</option>`).join('')}</select>`:options.map(o=>`<button class="chip" type="button" data-th-scope="${esc(o.value)}" aria-pressed="${selected===o.value}">${esc(o.label)}</button>`).join('')}</div>`:''}
        ${rosterDistributionHtml(stats,{levels})||(!stats.total?'<p class="note">'+tr(status==='loading'?'Loading…':'No roster available.')+'</p>':'')}
        ${stats.unknown?`<p class="note">${tr('Town Hall unknown for {0} members',stats.unknown)}</p>`:''}
        ${status==='error'?'<p class="note">'+tr('Live clan profile unavailable. Recorded lineups are still available.')+'</p>':''}
        ${status==='stale'?'<p class="note">'+tr('Outdated')+'</p>':''}
    </section>`;
}

export function mountTownHallSummary(container,{clan,roster,warOptions=[],href,remote=false,usage=null,dashboard=false},request=fetchClanProfile){
    if(!container)return ()=>{};
    const options=[{value:'clan',label:tr('Clan members'),roster},...warOptions];
    const remembered=viewState('th-summary:'+String(container.id||href||clan.tag),()=>({selected:'clan'}));
    let alive=true, selected=options.some(o=>o.value===remembered.selected)?remembered.selected:'clan', status=remote?'loading':'', sample=false;
    const draw=()=>{
        if(!alive)return;
        const option=options.find(o=>o.value===selected)||options[0];
        container.innerHTML=townHallSummaryHtml({clan,href,options,selected,status:selected==='clan'?status:status==='error'?'error':'',roster:option.roster||[],sample:selected==='clan'&&sample,usage,dashboard});
    };
    const onClick=e=>{
        const button=e.target.closest('button[data-th-scope]');
        if(!button||!options.some(o=>o.value===button.dataset.thScope))return;
        selected=button.dataset.thScope;remembered.selected=selected;
        draw();
        // Keep keyboard focus after replacing the card.
        container.querySelector(`[data-th-scope="${selected}"]`)?.focus({preventScroll:true});
    };
    const onChange=e=>{if(e.target.matches('[data-th-select]')&&options.some(o=>o.value===e.target.value)){selected=e.target.value;remembered.selected=selected;draw();container.querySelector('[data-th-select]')?.focus();}};
    container.addEventListener('change',onChange);
    container.addEventListener('click',onClick);
    draw();
    if(remote)Promise.resolve().then(()=>request(clan.tag)).then(profile=>{
        if(!alive)return;
        clan={...clan,...profile};
        options[0].roster=Array.isArray(profile.memberList)?profile.memberList:[];
        sample=!!profile.rosterIsSample;
        if(Number.isFinite(profile.recent?.attackUsage)&&profile.recent.attackUsageWars>0)usage={rate:profile.recent.attackUsage,count:profile.recent.attackUsageWars};
        status=profile.stale?'stale':'';
        if(!options[0].roster.length){status='error';if(selected==='clan'&&warOptions.length)selected=warOptions[0].value;}
        draw();
    }).catch(()=>{
        if(!alive)return;
        status='error';
        if(selected==='clan'&&warOptions.length)selected=warOptions[0].value;
        draw();
    });
    return ()=>{alive=false;container.removeEventListener('click',onClick);container.removeEventListener('change',onChange);};
}
