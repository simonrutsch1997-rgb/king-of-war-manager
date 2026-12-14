import {readManagementAssessment} from '../management-data.js';
import {uiText} from '../i18n.js';
import {viewState} from '../navigation-state.js';
import { t as tr } from '../i18n.js';
import { store, canViewMemberSettings, loadWarPlans } from '../store.js';
import { esc, num, fmtDate, thImg, roleNames } from '../util.js';
import { select, bindSelect, kpi, mountTable, tableData, exportButtons, noDataMessage } from '../ui.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';
import { RULE_SPECS, PERIODS, validateRules } from '../activity-rules.js';
import { readRules, statuses } from '../activity-data.js';
import { memberNav,memberSettingsNav } from './member-nav.js';
import {recruitmentDashboardHtml} from './recruitmentPolicy.js';

const labels = {
    games: () => tr("Clan Games points per event"),
    raids: () => uiText("Raid-Teilnahme")+" (%)",
    cw: () => tr("CW + CWL appearances per 30 days"),
    missed: () => tr("Maximum wars with missed attacks in period"),
    missedCwl: () => uiText("Maximal verpasste CWL-Angriffe im Zeitraum (auch in der Schonfrist)"),
    stars: () => tr("Minimum average stars per attack"),
    donations: () => uiText("Spendenverhältnis (%)")
};
const rank = { violation:5, review:4, unknown:3, grace:2, active:1, unrated:0 };
const reason = ({rule,status,value,limit})  => status === 'review' ? uiText("Für den nächsten CW prüfen") : status === 'fail'
    ? tr("{0}: {1} (limit {2})",labels[rule](),num(value, rule === 'stars' ? 2 : ['raids','donations'].includes(rule) ? 1 : 0),num(limit,rule === 'stars' ? 1 : 0))
    : status === 'unknown' ? tr("{0}: insufficient data",labels[rule]()) : '';
const statusText = r => tr(statuses[r.status][1]);
const statusCell = r => {
    const [tone] = statuses[r.status];
    const details = r.assessments.map(reason).filter(Boolean);
    return `<span class="badge ${tone}" title="${esc(details.join('\n'))}">${esc(statusText(r))}</span>`;
};
const numberCell = (value, digits=0) => value == null ? '—' : num(value,digits);
const pointsCell = r => r.currentPoints == null ? '—'
    : `${r.gamesPartial ? '≥' : ''}${num(r.currentPoints)}${r.gamesPartial ? ` <span class="badge warn" title="${esc(tr("Incomplete Clan Games baseline"))}">~</span>` : ''}`;
const assessedCell = (r, rule, value, digits=0) => {
    const assessment = r.assessments.find(a => a.rule === rule);
    const displayed = numberCell(value,digits);
    if (!assessment || value == null || assessment.value === value) return displayed;
    const hint = assessment.value == null ? tr("No eligible data for this rule")
        : tr("Value used for rule evaluation: {0}",num(assessment.value,digits));
    return `<span title="${esc(hint)}">${displayed}</span>`;
};
const raidCell = r => r.raidAvailable ? `${num(r.raidRate,1)} % · ${r.raidUsed}/${r.raidAvailable}` : '—';



export function render(root, { tab = 'activity', status } = {}) {
    if(!canViewMemberSettings()){root.innerHTML='<p class="note">'+tr('Forbidden')+'</p>';return;}
    const remembered=viewState('activity-filter',()=>({filter:tab==='activity'&&Object.hasOwn(statuses,status)?status:'all'}));
    let filter=remembered.filter;
    if(tab==='recruitment'){
        root.innerHTML=`<div class="page-head"><h1 class="page-title">${uiText("Aufnahmekriterien")}</h1></div><div class="stack">${memberNav('recruitment')}${memberSettingsNav('recruitment')}<div id="recruitmentPolicyContent">${store.clan?recruitmentDashboardHtml(store.clan,store.clan.memberList||[],store.history?.clanDaily||[]):noDataMessage()}</div></div>`;
        if(!store.clan)return;
        let alive=true;
        const content=root.querySelector('#recruitmentPolicyContent');
        fetch('api/clan-benchmark',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
            if(alive&&content&&canViewMemberSettings())content.innerHTML=recruitmentDashboardHtml(store.clan,store.clan.memberList||[],store.history?.clanDaily||[],data?.reference||null);
        }).catch(()=>{});
        return ()=>{alive=false;};
    }
    const selectedTab = tab === 'rules' ? 'rules' : 'activity';
    if (!store.clan) { root.innerHTML = `<h1 class="page-title">${tr("Members")}</h1><div class="stack">${memberNav(selectedTab)}
        ${selectedTab==='rules'?memberSettingsNav('rules'):''}${noDataMessage()}</div>`; return; }
    root.innerHTML = `<div class="page-head">
        <div><h1 class="page-title">${selectedTab==='rules'?uiText("Clanregeln"):tr("Members")}</h1><p class="page-sub">${selectedTab==='rules'?uiText("Gemeinsame Bewertungsgrenzen"):tr("Member activity and shared clan rules")}</p></div>
        ${selectedTab === 'activity' ? exportButtons() : ''}
    </div>
    <div class="stack">
        ${memberNav(selectedTab)}
        ${selectedTab==='rules'?memberSettingsNav('rules'):''}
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
    const latestSeason = () => store.dataAvailability.games !== false ? store.games?.seasons?.[0] : null;
    const show = () => {
        if (!alive || !documentData) return;
        if (selectedTab === 'rules') showRules();
        else showOverview();
    };
    const filtered = () => rows.filter(r=>filter === 'all' || r.status === filter);
    function showOverview() {
        const season=latestSeason();
        const count = status => rows.filter(r=>r.status===status).length;
        const period = documentData.settings.periodDays;
        content.innerHTML = `
            <div class="kpis member-status-summary">
                ${kpi(tr("Members"),num(rows.length),tr("Current members"))}
                ${kpi(tr("Compliant"),num(count('active')),tr("All enabled rules met"),'up')}
                ${kpi(tr("Needs review"),num(count('review')),uiText("Einzelfall oder Beobachtungsbedarf"))}
                ${kpi(tr("Critical"),num(count('violation')),uiText("Erhöhter Handlungsbedarf"),'down')}
                ${kpi(tr("Grace period"),num(count('grace')))}
                ${kpi(tr("Not yet rated"),num(count('unknown')+count('unrated')))}
            </div>
            <section class="card">
                <div class="card-head"><div><h2 class="card-title">${tr("Member activity")}</h2><p class="card-sub">${tr("Evaluation period: last {0} days",period)} · ${season ? tr("Clan Games: {0}",fmtDate(new Date(season.start))) : tr("No Clan Games tracked yet")}</p></div>
                <span class="badge ${enabled()?'prep':'draw'}">${tr("{0} enabled rules",enabled())}</span></div>
                ${!enabled() ? `<p class="note">${tr("Enable clan rules in the settings to assess members.")}</p>` : ''}
                <div class="controls">

                    ${select('activityStatus',tr("Status"),[{value:'all',label:tr("All")},...Object.keys(statuses).map(value=>({value,label:tr(statuses[value][1]),tone:statuses[value][0]}))],filter)}
                </div>
                <p class="note activity-hint">${tr("Only completed events count towards rules. Clan Games points are the latest recorded event; lifetime points include all clans. A dash means no reliable data, never zero.")}</p>
                <div id="activityTable"></div>
            </section>
            <section class="card"><h2 class="card-title">${tr("How activity is evaluated")}</h2>
                <p class="note">${uiText("Gelb steht für einen Einsatzhinweis, einen einzelnen Verstoß, ausgeschöpfte Toleranz oder eine aktive Verwarnung. Rot steht für mehrere oder wiederholte Verstöße, überschrittene CWL-Toleranz, zwei aktive Verwarnungen oder einen neuen Vorfall nach Verwarnung.")}</p>
                <p class="note">${tr("With no grace period, confirmed missed attacks in ended wars count even before roster tracking began, unless the war predates a known current membership.")}</p>
                <p class="note">${tr("Each enabled rule is evaluated independently. Recorded eligible raid weekends and at least three eligible attacks are sufficient for their respective rules. A confirmed breach takes priority over missing data for other rules.")}</p>
                <p class="note">${tr("Participation is evaluated only for weekends and wars after the member's grace period. The combined CW/CWL requirement is scaled to eligible days and capped at recorded regular wars plus CWL rounds the member was selected for. The displayed CW and CWL counts include all completed tracked wars in the period.")}</p>
            </section>`;
        columns = [
            {key:'status',label:tr("Status"),value:r=>rank[r.status],render:statusCell,exportValue:statusText},
            {key:'name',label:tr("Player"),sticky:true,value:r=>r.name,render:r=>`<div class="cell-player"><img src="${thImg(r.th)}" alt="TH ${r.th}"><a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}">${esc(r.name)}</a></div>`},
            {key:'role',label:tr("Role"),value:r=>roleNames[r.role]||''},
            {key:'joined',label:tr("Member since"),value:r=>r.joined,render:r=>r.joined ? esc(r.beforeTracking?tr("Before {0}",fmtDate(r.joined)):fmtDate(r.joined)):'—',exportValue:r=>r.joined?(r.beforeTracking?tr("Before {0}",r.joined):r.joined):''},
            {key:'games',label:tr("Clan Games"),num:true,value:r=>r.currentPoints,render:pointsCell},
            {key:'lifetime',label:tr("Lifetime Clan Games points"),num:true,value:r=>r.lifetimePoints,render:r=>numberCell(r.lifetimePoints)},
            {key:'raids',label:uiText("Raid-Teilnahme"),num:true,value:r=>r.raidRate,render:raidCell,exportValue:raidCell},
            {key:'cw',label:'CW',num:true,value:r=>r.cw,render:r=>numberCell(r.cw)},
            {key:'cwl',label:'CWL',num:true,value:r=>r.cwl,render:r=>numberCell(r.cwl)},
            {key:'missed',label:tr("Wars with missed attacks"),num:true,value:r=>r.missedEvents,render:r=>assessedCell(r,'missed',r.missedEvents)},
            {key:'stars',label:tr("Avg stars"),num:true,value:r=>r.avgStars,render:r=>assessedCell(r,'stars',r.avgStars,2),title:tr("Average of attacks actually made in completed CW and CWL wars.")},
            {key:'reasons',label:tr("Rule details"),value:r=>r.assessments.map(reason).filter(Boolean).join('; '),className:'wrap',render:r=>`<div class="activity-reasons">${r.assessments.map(reason).filter(Boolean).map(esc).join('<br>')}</div>`,sortable:false}
        ];
        const table=mountTable(content.querySelector('#activityTable'),{columns,rows:filtered(),rowClass:r=>`activity-status-${r.status}`,sort:{key:'status',dir:'desc'},caption:tr("Member activity"),noun:'members'});
        bindSelect(content,'activityStatus',v=>{filter=v;remembered.filter=v;table.setRows(filtered());});
    }
    function showRules() {
        const {settings,canEdit,updatedAt}=documentData;
        content.innerHTML = `<section class="card summary-frame">
            <div class="card-head"><div><h2 class="card-title">${tr("Clan rules")}</h2><p class="card-sub">${tr("Shared settings for the clan")}</p></div>
            <span class="badge ${canEdit?'win':'draw'}">${tr(canEdit?"Editable":"Read only")}</span></div>
            <div class="kpis matrix-kpis summary-frame-kpis">${kpi(uiText("Aktive Regeln"),enabled()+" / "+Object.keys(RULE_SPECS).length)}${kpi(uiText("Zeitraum"),settings.periodDays+(" "+uiText("Tage")))}${kpi(uiText("Schonfrist"),settings.graceDays+(" "+uiText("Tage")))}${kpi(uiText("Spendenregel"),settings.rules.donations.enabled?settings.rules.donations.value+"%":uiText("Inaktiv"))}</div>
            <div class="summary-frame-detail"><p class="note">${tr("Each rule can be enabled separately. Settings are saved centrally and apply to everyone who uses this dashboard.")}</p>
            <p class="note">${uiText("CWL-Nichtangriffe werden ausschließlich über die separate CWL-Regel gewertet. Die allgemeine Regel zählt CW-Nichtangriffe und bestätigte Planverstöße.")}</p>${canEdit?'':`<p class="note">${tr("Only authorized clan managers can change the shared rules. Access permission must be configured by the site owner.")}</p>`}
            <p class="note">${uiText("Bei der Kriegsteilnahme zählen volle Tage nach der Schonfrist ab Beitritt oder erster Sichtung. Abwesenheiten pausieren die Frist. Bei 3 Einsätzen je 30 Tage wird der erste nach 10 Tagen fällig. Zu wenige Einsätze geben einen gelben Planungshinweis. Pflichtangriffe werden separat gewertet.")}</p>
            <form id="activityRuleForm" class="stack">
            <fieldset ${canEdit?'':'disabled'} class="activity-fieldset">
                <div class="controls">
                    <label class="field"><span>${tr("Evaluation period")}</span><select class="select" name="period">${PERIODS.map(p=>`<option value="${p}" ${p===settings.periodDays?'selected':''}>${tr("{0} days",p)}</option>`).join('')}</select></label>
                    <label class="field"><span>${tr("Grace period for new members (days)")}</span><input class="input input-num" type="number" min="0" max="90" step="1" name="grace" required value="${settings.graceDays}"></label>
                </div>
                <div class="rule-settings-grid">${[[uiText("Krieg & Kampf"),['cw','missed','missedCwl','stars']],[uiText("Clanaktivität"),['games','raids','donations']]].map(([title,keys])=>`<section class="rule-settings-group"><h3 class="card-title">${title}</h3>${keys.map(key=>{
                    const spec=RULE_SPECS[key],rule=settings.rules[key];
                    const short={cw:uiText("Kriegsteilnahme"),missed:uiText("CW-Nichtangriffe / Plan"),missedCwl:'CWL-Nichtangriffe',stars:uiText("Ø Sterne"),games:uiText("Clanspiele"),raids:uiText("Raid-Teilnahme"),donations:uiText("Spendenverhältnis")}[key];
                    return `<div class="rule-setting"><label class="activity-rule-toggle"><input type="checkbox" class="check-input" data-enabled="${key}" ${rule.enabled?'checked':''}><strong>${short}</strong></label><div class="rule-setting-value"><small class="note">${['missed','missedCwl'].includes(key)?'Max.':'Min.'}</small><input type="number" class="input input-num" data-limit="${key}" aria-label="${esc(labels[key]())}" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${rule.value}" ${rule.enabled?'required':'disabled'}>${['raids','donations'].includes(key)?'%':''}</div><p class="note">${key==='raids'?uiText("Genutzte Angriffe geteilt durch verfügbare Angriffe im Zeitraum. Fünf pro Wochenende plus freigeschaltete Bonusangriffe. Nur bestätigte Wochenenden nach der Schonfrist zählen."):key==='donations'?uiText("Gespendet / erhalten · 100 % = 1:1. Mindestens 7 vollständig gemessene Tage nach Schonfrist; erkannte Saisonreset-Tage entfallen, andere Lücken verhindern die Bewertung. Keine erhaltenen Truppen = erfüllt."):esc(labels[key]())}</p></div>`;
                }).join('')}</section>`).join('')}</div>
            <section class="rule-settings-group"><h3 class="card-title">${uiText("Rush-Prüfung · Empfehlungen")}</h3><div class="rule-setting"><label class="activity-rule-toggle"><input type="checkbox" name="rushEnabled" ${settings.rushReview.enabled?'checked':''}><strong>${uiText("Rush-Risiko prüfen")}</strong></label><div class="rule-setting-value"><small>${uiText("Offensive · Min.")}</small><input type="number" class="input input-num" name="rushMin" min="0" max="100" step="1" value="${settings.rushReview.offenseMin}" required>%</div><p class="note">${uiText("Neue Mitglieder unter der Grenze oder mit mehrfach extrem auffälliger Verteidigung werden zur Kick-Prüfung markiert. Kein Regelverstoß, kein automatischer Kick.")}</p></div></section>
            </fieldset>
            <div class="row activity-rule-actions">
            <button type="submit" class="btn btn-primary" ${canEdit?'':'disabled'}>${tr("Save changes")}</button>
            <button type="button" class="btn" id="activityReloadRules">${tr("Reload saved rules")}</button>
            </div><p class="note" role="status" id="activityRuleMessage">${updatedAt?tr("Last saved: {0}",fmtDate(new Date(updatedAt))):tr("No rules saved yet")}</p></form></div>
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
                rushReview:{enabled:form.elements.rushEnabled.checked,offenseMin:+form.elements.rushMin.value},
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
                await loadWarPlans();
                if(!alive)return;
                showRules();content.querySelector("#activityRuleMessage").textContent=tr("Clan rules saved for everyone.");
            } catch {if(alive)message.textContent=tr("Could not save clan rules.");}
            finally {saving=false;if(alive)button.disabled=false;}
        });
    }
    async function load() {
        if (loading || saving) return;
        loading=true;
        content.innerHTML=`<p class="note">${tr("Loading clan rules…")}</p>`;
        try {
            if(selectedTab==='rules')documentData=await readRules();
            else{
                const assessment=await readManagementAssessment();
                documentData=assessment.doc;
                rows=assessment.rows;
            }
            if(alive)show();
        }
        catch {if(alive){content.innerHTML=`<section class="card"><p class="note">${tr("Could not load clan rules.")}</p><button class="btn" id="activityRetry">${tr("Retry")}</button></section>`;content.querySelector('#activityRetry').addEventListener('click',load);}}
        finally {loading=false;}
    }
    bindExports(root,{
        xlsx:()=>documentData&&columns.length&&exportExcel(tr("Member activity"),[{name:tr("Activity"),...tableData(columns,filtered())}]),
        pdf:()=>documentData&&columns.length&&exportPdf(tr("Member activity"),tr("Evaluation period: last {0} days",documentData.settings.periodDays),[{title:tr("Activity"),...tableData(columns,filtered())}])
    });
    load();
    return ()=>{alive=false;};
}
