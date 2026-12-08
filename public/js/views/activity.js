import { t as tr } from '../i18n.js';
import { store, members } from '../store.js';
import { esc, num, fmtDate, thImg, roleNames } from '../util.js';
import { seg, bindToggle, select, bindSelect, kpi, mountTable, tableData, exportButtons, noDataMessage } from '../ui.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';
import { RULE_SPECS, PERIODS, validateRules } from '../activity-rules.js';
import { activityRows } from '../activity-model.js';

const labels = {
    games: () => tr("Clan Games points per event"),
    raids: () => tr("Raid weekend participation (%)"),
    cw: () => tr("CW appearances per 30 days"),
    missed: () => tr("Maximum missed attacks in period"),
    stars: () => tr("Minimum average stars per attack")
};
const statuses = {
    active: ['win', "Active"],
    review: ['warn', "Needs review"],
    violation: ['loss', "Rule violations"],
    unknown: ['draw', "Insufficient data"],
    grace: ['prep', "Grace period"],
    unrated: ['draw', "Rules not enabled"]
};
const rank = { violation:5, review:4, unknown:3, grace:2, active:1, unrated:0 };
const reason = ({rule,status,value,limit}) => status === 'fail'
    ? tr("{0}: {1} (limit {2})",labels[rule](),num(value, rule === 'stars' ? 2 : rule === 'raids' ? 1 : 0),num(limit,rule === 'stars' ? 1 : 0))
    : status === 'unknown' ? tr("{0}: insufficient data",labels[rule]()) : '';
const statusText = r => tr(statuses[r.status][1]);
const statusCell = r => {
    const [tone] = statuses[r.status];
    const details = r.assessments.map(reason).filter(Boolean);
    return `<span class="badge ${tone}" title="${esc(details.join('\n'))}">${esc(statusText(r))}</span>${r.failures ? `<div class="activity-reasons">${r.assessments.filter(a=>a.status==='fail').map(a=>esc(reason(a))).join('<br>')}</div>` : ''}`;
};
const numberCell = (value, digits=0) => value == null ? '—' : num(value,digits);
const pointsCell = r => r.currentPoints == null ? '—'
    : `${r.gamesPartial ? '≥' : ''}${num(r.currentPoints)}${r.gamesPartial ? ` <span class="badge warn" title="${esc(tr("Incomplete Clan Games baseline"))}">~</span>` : ''}`;
const raidCell = r => r.raidCount == null ? '—' : r.raidEligible > 0
    ? `${r.raided}/${r.raidEligible}` : r.raidCount ? `${r.raidCount}/—` : '—';

let selectedTab = 'overview';
let filter = 'all';
let query = '';

async function readRules() {
    const res = await fetch('api/clan-rules',{cache:'no-store',credentials:'same-origin'});
    if (!res.ok) throw new Error('Could not load clan rules');
    const data = await res.json();
    if (!validateRules(data.settings) || !Number.isSafeInteger(data.revision)) throw new Error('Invalid rules response');
    return data;
}

export function render(root) {
    if (!store.clan) { root.innerHTML = `<h1 class="page-title">${tr("Clan management")}</h1>${noDataMessage()}`; return; }
    root.innerHTML = `<div class="page-head">
        <div><h1 class="page-title">${tr("Clan management")}</h1><p class="page-sub">${tr("Member activity and shared clan rules")}</p></div>
        ${exportButtons()}
    </div>
    <div class="stack">
        ${seg('activityTab',tr("View"),[{value:'overview',label:tr("Activity")},{value:'rules',label:tr("Clan rules")}],selectedTab,{submenu:true})}
        <div id="activityContent" class="stack"><p class="note">${tr("Loading clan rules…")}</p></div>
    </div>`;
    let alive = true;
    const content = root.querySelector('#activityContent');
    let documentData = null;
    let rows = [];
    let columns = [];
    let loading = false;
    let saving = false;
    const enabled = () => Object.values(documentData?.settings?.rules || {}).filter(r=>r.enabled).length;
    const buildRows = () => activityRows({
        members:members(), wars:store.wars, raids:store.raids, games:store.games,
        history:store.history, memberDates:store.memberDates, available:store.dataAvailability
    },documentData.settings);
    const latestSeason = () => store.dataAvailability.games !== false ? store.games?.seasons?.[0] : null;
    const show = () => {
        if (!alive || !documentData) return;
        rows = buildRows();
        root.querySelectorAll('[data-export]').forEach(btn=>{btn.hidden=selectedTab==='rules';});
        if (selectedTab === 'rules') showRules();
        else showOverview();
    };
    const filtered = () => rows.filter(r=>(filter === 'all' || r.status === filter) &&
        (!query || r.name.toLowerCase().includes(query.toLowerCase()) || r.tag.toLowerCase().includes(query.toLowerCase())));
    function showOverview() {
        const season=latestSeason();
        const count = status => rows.filter(r=>r.status===status).length;
        const period = documentData.settings.periodDays;
        content.innerHTML = `
            <div class="kpis five">
                ${kpi(tr("Members"),num(rows.length),tr("Current members"))}
                ${kpi(tr("Active"),num(count('active')),tr("All enabled rules met"),'up')}
                ${kpi(tr("Needs review"),num(count('review')),tr("One confirmed rule breach"))}
                ${kpi(tr("Rule violations"),num(count('violation')),tr("Two or more confirmed rule breaches"),'down')}
                ${kpi(tr("Not yet rated"),num(count('unknown')+count('grace')+count('unrated')),tr("Missing data, grace period or rules disabled"))}
            </div>
            <section class="card">
                <div class="card-head"><div><h2 class="card-title">${tr("Member activity")}</h2><p class="card-sub">${tr("Evaluation period: last {0} days",period)} · ${season ? tr("Clan Games: {0}",fmtDate(new Date(season.start))) : tr("No Clan Games tracked yet")}</p></div>
                <span class="badge ${enabled()?'prep':'draw'}">${tr("{0} enabled rules",enabled())}</span></div>
                ${!enabled() ? `<p class="note">${tr("Enable clan rules in the settings to assess members.")}</p>` : ''}
                <div class="controls">
                    <label class="field" style="flex:1;min-width:160px"><span>${tr("Search")}</span><input id="activitySearch" class="input" type="search" autocomplete="off" placeholder="${tr("Player name or tag")}" value="${esc(query)}"></label>
                    ${select('activityStatus',tr("Status"),[{value:'all',label:tr("All")},...Object.keys(statuses).map(value=>({value,label:tr(statuses[value][1])}))],filter)}
                </div>
                <p class="note activity-hint">${tr("Only completed events count towards rules. Clan Games points are the latest recorded event; lifetime points include all clans. A dash means no reliable data, never zero.")}</p>
                <div id="activityTable"></div>
            </section>
            <section class="card"><h2 class="card-title">${tr("How activity is evaluated")}</h2>
                <p class="note">${tr("One confirmed breach is marked for review; two or more are marked as rule violations. Missing data, ongoing events and newly joined members are not violations.")}</p>
                <p class="note">${tr("Participation is evaluated only for weekends and wars after the member's grace period. The CW requirement is scaled to eligible days and capped at the number of wars actually recorded. The displayed CW and CWL counts include all completed tracked wars in the period.")}</p>
            </section>`;
        columns = [
            {key:'name',label:tr("Player"),sticky:true,value:r=>r.name,render:r=>`<div class="cell-player"><img src="${thImg(r.th)}" alt="TH${r.th}"><a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}">${esc(r.name)}</a></div>`},
            {key:'role',label:tr("Role"),value:r=>roleNames[r.role]||''},
            {key:'joined',label:tr("Member since"),value:r=>r.joined,render:r=>r.joined ? esc(r.beforeTracking?tr("Before {0}",fmtDate(r.joined)):fmtDate(r.joined)):'—',exportValue:r=>r.joined?(r.beforeTracking?tr("Before {0}",r.joined):r.joined):''},
            {key:'games',label:tr("Clan Games"),num:true,value:r=>r.currentPoints,render:pointsCell},
            {key:'lifetime',label:tr("Lifetime Clan Games points"),num:true,value:r=>r.lifetimePoints,render:r=>numberCell(r.lifetimePoints)},
            {key:'raids',label:tr("Raid weekends"),num:true,value:r=>r.raidRate,render:raidCell,exportValue:raidCell},
            {key:'cw',label:'CW',num:true,value:r=>r.cw,render:r=>numberCell(r.cw)},
            {key:'cwl',label:'CWL',num:true,value:r=>r.cwl,render:r=>numberCell(r.cwl)},
            {key:'missed',label:tr("Missed"),num:true,value:r=>r.missed,render:r=>numberCell(r.missed)},
            {key:'stars',label:tr("Avg stars"),num:true,value:r=>r.avgStars,render:r=>numberCell(r.avgStars,2),title:tr("Average of attacks actually made in completed CW and CWL wars.")},
            {key:'status',label:tr("Status"),value:r=>rank[r.status],render:statusCell,exportValue:statusText},
            {key:'reasons',label:tr("Rule details"),value:r=>r.assessments.map(reason).filter(Boolean).join('; '),className:'wrap',render:r=>`<span class="activity-reasons">${esc(r.assessments.filter(a=>a.status==='unknown').map(reason).join('; '))}</span>`,sortable:false}
        ];
        const table=mountTable(content.querySelector('#activityTable'),{columns,rows:filtered(),sort:{key:'status',dir:'desc'},caption:tr("Member activity"),noun:'members'});
        content.querySelector('#activitySearch').addEventListener('input',e=>{query=e.target.value.trim();table.setRows(filtered());});
        bindSelect(content,'activityStatus',v=>{filter=v;table.setRows(filtered());});
    }
    function showRules() {
        const {settings,canEdit,updatedAt}=documentData;
        content.innerHTML = `<section class="card">
            <div class="card-head"><div><h2 class="card-title">${tr("Clan rules")}</h2><p class="card-sub">${tr("Shared settings for the clan")}</p></div>
            <span class="badge ${canEdit?'win':'draw'}">${tr(canEdit?"Editable":"Read only")}</span></div>
            <p class="note">${tr("Each rule can be enabled separately. Settings are saved centrally and apply to everyone who uses this dashboard.")}</p>
            ${canEdit?'':`<p class="note">${tr("Only authorized clan managers can change the shared rules. Access permission must be configured by the site owner.")}</p>`}
            <form id="activityRuleForm" class="stack">
            <fieldset ${canEdit?'':'disabled'} class="activity-fieldset">
                <div class="controls">
                    <label class="field"><span>${tr("Evaluation period")}</span><select class="select" name="period">${PERIODS.map(p=>`<option value="${p}" ${p===settings.periodDays?'selected':''}>${tr("{0} days",p)}</option>`).join('')}</select></label>
                    <label class="field"><span>${tr("Grace period for new members (days)")}</span><input class="input input-num" type="number" min="0" max="90" step="1" name="grace" required value="${settings.graceDays}"></label>
                </div>
                <div class="activity-rule-list">${Object.entries(RULE_SPECS).map(([key,spec])=>{
                    const rule=settings.rules[key];
                    return `<div class="activity-rule-row"><label class="activity-rule-toggle"><input type="checkbox" class="check-input" data-enabled="${key}" ${rule.enabled?'checked':''}><span>${esc(labels[key]())}</span></label>
                    <input type="number" class="input input-num" data-limit="${key}" aria-label="${esc(labels[key]())}" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${rule.value}" ${rule.enabled?'required':'disabled'}></div>`;
                }).join('')}</div>
            </fieldset>
            <div class="row activity-rule-actions">
            <button type="submit" class="btn btn-primary" ${canEdit?'':'disabled'}>${tr("Save changes")}</button>
            <button type="button" class="btn" id="activityReloadRules">${tr("Reload saved rules")}</button>
            </div><p class="note" role="status" id="activityRuleMessage">${updatedAt?tr("Last saved: {0}",fmtDate(new Date(updatedAt))):tr("No rules saved yet")}</p></form>
        </section>`;
        const form=content.querySelector('#activityRuleForm'), message=content.querySelector('#activityRuleMessage');
        for (const k of Object.keys(RULE_SPECS)) form.querySelector(`[data-enabled="${k}"]`).addEventListener('change',e=>{
            const input=form.querySelector(`[data-limit="${k}"]`);
            input.disabled=!e.target.checked;
            input.required=e.target.checked;
        });
        form.querySelector('#activityReloadRules').addEventListener('click',load);
        form.addEventListener('submit',async e=>{
            e.preventDefault();
            if (!documentData.canEdit || saving) return;
            const candidate=validateRules({
                periodDays:+form.querySelector('[name="period"]').value,
                graceDays:+form.querySelector('[name="grace"]').value,
                rules:Object.fromEntries(Object.keys(RULE_SPECS).map(k=>[k,{
                    enabled:form.querySelector(`[data-enabled="${k}"]`).checked,
                    value:+form.querySelector(`[data-limit="${k}"]`).value
                }]))
            });
            if (!candidate) {message.textContent=tr("Invalid clan rules.");return;}
            saving=true;
            const button=form.querySelector('[type="submit"]');button.disabled=true;
            message.textContent=tr("Saving…");
            try {
                const res=await fetch('api/clan-rules',{method:'PUT',credentials:'same-origin',cache:'no-store',
                    headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},
                    body:JSON.stringify({settings:candidate,expectedRevision:documentData.revision})});
                const data=await res.json().catch(()=>({}));
                if (!alive) return;
                if (!res.ok) {message.textContent=tr(data.error||"Could not save clan rules.");return;}
                documentData=data;
                rows=buildRows();
                message.textContent=tr("Clan rules saved for everyone.");
            } catch {if(alive)message.textContent=tr("Could not save clan rules.");}
            finally {saving=false;if(alive)button.disabled=false;}
        });
    }
    async function load() {
        if (loading || saving) return;
        loading=true;
        content.innerHTML=`<p class="note">${tr("Loading clan rules…")}</p>`;
        try { const data=await readRules();if(alive){documentData=data;show();} }
        catch {if(alive){content.innerHTML=`<section class="card"><p class="note">${tr("Could not load clan rules.")}</p><button class="btn" id="activityRetry">${tr("Retry")}</button></section>`;content.querySelector('#activityRetry').addEventListener('click',load);}}
        finally {loading=false;}
    }
    bindToggle(root,'activityTab',v=>{if(saving){root.querySelectorAll('[data-seg=activityTab] button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===selectedTab)));return;}selectedTab=v;show();});
    bindExports(root,{
        xlsx:()=>documentData&&columns.length&&exportExcel(tr("Member activity"),[{name:tr("Activity"),...tableData(columns,filtered())}]),
        pdf:()=>documentData&&columns.length&&exportPdf(tr("Member activity"),tr("Evaluation period: last {0} days",documentData.settings.periodDays),[{title:tr("Activity"),...tableData(columns,filtered())}])
    });
    load();
    return ()=>{alive=false;};
}
