import {uiText} from '../i18n.js';
import {viewState} from '../navigation-state.js';
import {readNotifications,acknowledgeNotification} from '../notification-data.js';
import {notificationModes,notificationDecisionReasons,visibleNotifications,notificationIdentity,acknowledged} from '../notification-policy.js';
import {overviewRaid} from '../overview-events.js';
import {liveRaidMetrics} from '../event-evidence.js';
import {comparisonTile,comparisonLeague} from './overviewComparison.js';
import {cwlTacticalOdds} from '../cwl-simulation.js';
import {cwlReviewReminders,cwlDynamicSuggestion} from '../cwl-tactics.js';
import {recruitmentPolicy,recruitmentUpgradeNotice} from '../recruitment-policy.js';
import {leagueAssets} from '../league-assets.js';
import {recordedCwlHistory} from '../cwl-confirmed-history.js';
import {leagueDisplay} from '../league-display.js';
import {developmentPeriods,developmentDaily} from '../clan-development.js';
import {t as tr} from '../i18n.js';
import {store,members,canViewMemberValue,canViewMemberSettings,fetchRaidParticipation,fetchOverviewEvidence} from '../store.js';
import {readManagementAssessment} from '../management-data.js';
import {recommendationLabels} from '../management-assessment.js';
import {statuses} from '../activity-data.js';
import {summaryRates,weeklyPerformance,activitySummary,cgParticipation,cgHistory,currentAlerts,notificationSources,inactivityAlerts,clanFeed,statusKeys,time} from '../overview-management.js';
import {esc,num,fmtDay,fmtSeason,countdown,icons} from '../util.js';
import {chart,lineConfig,cssVar} from '../charts.js';

const pct=v=>v==null?'—':num(v*100,1)+'%';
const colors={active:'good',review:'warn',violation:'bad',grace:'info',unknown:'muted',unrated:'line-strong'};
const statusLink=k=>'#/members/assessment/'+k;
const playerLink=tag=>'#/members/'+encodeURIComponent(tag.replace(/^#/,''));
const loading=()=>'<p class="note">'+tr('Loading…')+'</p>';
const empty=message=>'<p class="note">'+tr(message)+'</p>';
const tile=(label,value,detail,href,rate)=>`<a class="activity-participation-row" href="${href}"><span class="activity-participation-label">${label}</span><strong>${value}</strong>${rate==null?'':`<div class="overview-meter" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,rate*100))}%"></i></div>`}<span class="note">${detail}</span></a>`;
const icon=(name,tone)=>`<span class="overview-list-icon tone-${tone}">${icons[name]}</span>`;
const card=(title,sub,id,link,label)=>`<section class="card overview-management-card"><div class="card-head"><div><h2 class="card-title">${tr(title)}</h2><p class="card-sub">${tr(sub)}</p></div>${link?`<a class="btn" href="${link}">${tr(label)}</a>`:''}</div><div id="${id}">${loading()}</div></section>`;

export function mountOverviewManagement(root,history,{historyRoot=null,feedRoot=null,onScore=()=>{}}={}){
    const showInactivity=canViewMemberSettings();
    let inactivityState=showInactivity?'loading':'hidden';
    let ruleSettings=null,alive=true,activity=null,rulesState='loading',raidRows=[],raidState='loading',evidenceState='loading',evidence=null,cg=null,cgState='loading',value=null,valueState='loading';
    const now=Date.now(),roster=members(),joinedAt=store.history?.joinedAt||{},tag=store.clan.tag;
    root.innerHTML=`<div class="overview-management-grid">
        ${card('Action needed','Current reminders for clan leadership','ovActions','#/members','Squad')}
        ${card('Clan activity','Current rule status and participation','ovActivity')}
    </div>`;
    let notificationRecords=[],notificationState='loading',monitorHistory=[],actionError='',pendingAck=false,notificationByKey=new Map();
    const remembered=viewState('overview-management',()=>({feedFilter:'all',period:30}));
    let {feedFilter,period}=remembered,gameHistory=[],scoreHistory=[],scoreHistoryState='loading',liveScore=null;
    const historyHtml=`<section class="card development-comparison"><div class="card-head"><div><h2 class="card-title">${tr('Period comparison')}</h2><p class="card-sub">${tr('Current period vs previous equal period')}</p></div><div class="development-periods" role="group" aria-label="${tr('Period comparison')}">${[30,90,180].map(n=>`<button class="btn" type="button" data-period="${n}" aria-pressed="${n===period}">${n} ${tr('Days')}</button>`).join('')}</div></div><div id="ovComparison"></div></section><div class="overview-development-grid">

        ${feedRoot?'':card(uiText("Clanaktivitätsverlauf"),uiText("Letzte 30 Tage"),'ovFeed','#/members/history','Details')}
    </div>`;
    if(historyRoot)historyRoot.innerHTML=historyHtml;else root.insertAdjacentHTML('beforeend',historyHtml);
    if(feedRoot)feedRoot.innerHTML=card(uiText("Clanaktivitätsverlauf"),uiText("Joins, Austritte, TH-Upgrades und Kriege · letzte 30 Tage"),'ovFeed','#/members/history','Details');
    const el=id=>root.querySelector('#'+id)||historyRoot?.querySelector('#'+id)||feedRoot?.querySelector('#'+id);
    function drawComparison(){
        const rates=summaryRates(store.wars,store.history?.warlog,tag,raidRows,now);
        const daily=developmentDaily(store.history?.clanDaily||[],evidence?.development||[],store.clan,evidence?.scores||{});
        const scores=liveScore?[...scoreHistory.filter(r=>r.date!==liveScore.date),liveScore]:scoreHistory;
        const {current,previous}=developmentPeriods({days:period,now,cw:rates.cwRows,cwl:rates.cwlRows,raids:rates.raidRows,games:gameHistory,scores,daily,events:store.history?.events,trackingSince:store.history?.trackingSince,leagueHistory:recordedCwlHistory(tag,store.cwl)});
        const fields=[['cw',uiText("CW-Angriffe"),'#/wars/history','pct'],['cwl',uiText("CWL-Angriffe"),'#/cwl/scorecard','pct'],['raid',uiText("Raid-Angriffsquote"),'#/raids/history','pct'],['cg',uiText("Clanspiele"),'#/games','pct'],['score',uiText("Score"),'#/members','decimal'],['rush',uiText("Rush-Verdacht"),'#/members','pct']];
        const format=(row,type)=>row.value==null?'—':type==='pct'?pct(row.value):type==='text'?leagueDisplay({name:row.value},'cwl',30):(row.partial?'≥ ':'')+num(row.value,type==='decimal'?1:0);
        const dateRange=r=>fmtDay(new Date(r.start))+' – '+fmtDay(new Date(r.finish-86400000));
        const coverage=(row,key)=>key==='league'&&row.season?fmtSeason(row.season)+' · '+tr('Confirmed season result'):key==='score'?(row.date?(row.live?tr('Current reading')+' · ':'')+esc(row.date)+' · '+row.rated+'/'+row.total+' · '+tr('{0}% coverage',num(row.coverage,0)):tr(scoreHistoryState==='loading'?'Loading…':scoreHistoryState==='error'?'Data unavailable':'No historical snapshots')):key==='rush'&&row.date?esc(row.date)+' · '+row.count+'/'+row.total:key==='cg'?row.known+'/'+row.total+' · '+tr('{0} recorded events',row.count):row.date?esc(row.date)+' · '+row.count+'/'+period: ['score','rush'].includes(key)?tr('No historical snapshots'):['joins','leaves','growth'].includes(key)?row.count+'/'+period:tr('{0} recorded events',row.count);
        el('ovComparison').innerHTML=`<div class="development-window"><span>${tr('Current period')}: <strong>${dateRange(current)}</strong> · ${current.snapshots}/${period} ${tr('Days')} · ${current.snapshots===period?uiText("vollständig"):current.snapshots?uiText("teilweise erfasst"):uiText("keine Snapshots")}</span><span>${tr('Previous period')}: <strong>${dateRange(previous)}</strong> · ${previous.snapshots}/${period} ${tr('Days')} · ${previous.snapshots===period?uiText("vollständig"):previous.snapshots?uiText("teilweise erfasst"):uiText("keine Snapshots")}</span></div><div class="dashboard-comparison-grid">${fields.map(([key,label,href,type])=>{
            const a=current[key],b=previous[key],differentRevision=key==='score'&&a.value!=null&&b.value!=null&&(a.revision==null||b.revision==null||a.revision!==b.revision||a.modelRevision!==b.modelRevision),delta=!differentRevision&&!a.partial&&!b.partial&&typeof a.value==='number'&&typeof b.value==='number'?(a.value-b.value)*(type==='pct'?100:1):null;
            return comparisonTile({label:tr(label),href,current:format(a,type),previous:format(b,type),delta,partial:current.snapshots<period||previous.snapshots<period,coverage:coverage(a,key),previousCoverage:coverage(b,key),unit:type==='pct'?' PP':'',digits:type==='number'?0:1,reverse:key==='rush',changed:differentRevision,rate:type==='pct'&&a.value!=null?a.value*100:key==='score'?a.value:null});
        }).join('')}</div>${comparisonLeague({current:format(current.league,'text'),previous:format(previous.league,'text'),coverage:coverage(current.league,'league'),previousCoverage:coverage(previous.league,'league')})}<p class="note">${tr('Missing records are excluded, not counted as zero.')}}</p>`;
    }
    const section=el('ovComparison').closest('section');
    section.querySelectorAll('[data-period]').forEach(btn=>btn.addEventListener('click',()=>{period=Number(btn.dataset.period);remembered.period=period;section.querySelectorAll('[data-period]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));drawComparison();drawTrend();}));
    function drawActivity(){
        const a=activitySummary(activity),rates=summaryRates(store.wars,store.history?.warlog,tag,raidRows,now);
        const status=a?.total?`<div class="activity-summary-lead"><div><span class="note">${uiText("Regelkonform")}</span><strong>${pct(a.counts.active/a.total)}</strong></div><span class="note">${a.counts.active} / ${a.total} ${uiText("Mitglieder")}<br> ${a.counts.review+a.counts.violation} ${uiText("zu prüfen")}</span></div><div class="activity-segment-track" role="img" aria-label="${esc(statusKeys.map(k=>tr(statuses[k][1])+': '+a.counts[k]).join(', '))}">${statusKeys.filter(k=>a.counts[k]).map(k=>`<i style="flex:${a.counts[k]};background:var(--${colors[k]})"></i>`).join('')}</div><div class="activity-status-list">${statusKeys.map(k=>`<a href="${statusLink(k)}" style="--status-color:var(--${colors[k]})"><span><i></i>${tr(statuses[k][1])}</span><strong>${a.counts[k]}</strong><small>${num(100*a.counts[k]/a.total,0)}%</small></a>`).join('')}</div>`:empty(rulesState==='loading'?'Loading…':rulesState==='error'?'Clan rules unavailable':'No data');
        const weekend=overviewRaid(store.raids,now);
        const live=weekend?.live?liveRaidMetrics(weekend.raid,roster):null;
        const raidRate=weekend?.live?(live?.rosterCount?live.participants/live.rosterCount:null):rates.raid.rate;
        const raidNote=weekend?.live?(raidRate==null?uiText("Aktuelles Wochenende · Daten unvollständig"):live.participants+' / '+live.rosterCount+(" "+uiText("Mitglieder · aktuell"))):raidState==='loading'?tr('Loading…'):raidState==='error'?tr('Data unavailable'):rates.raid.count?tr('{0} recorded weekends · 30 days',rates.raid.count):uiText("Kein belegtes Wochenende · 30 Tage");
        const cgNote=cgState==='loading'?tr('Loading…'):cgState==='error'?tr('Data unavailable'):cg?.known?tr('{0}/{1} members verified · latest CG',cg.known,cg.total):tr('No verified CG roster');
        el('ovActivity').innerHTML=status+`<h3 class="dashboard-subheading">${uiText("Eventteilnahme")}</h3><div class="activity-participation-grid">
            ${tile(uiText("CWL-Angriffe"),pct(rates.cwl.rate),tr('{0} recorded wars · 30 days',rates.cwl.count),'#/cwl/scorecard',rates.cwl.rate)}
            ${tile(uiText("Raid · aktive Mitglieder"),pct(raidRate),raidNote,weekend?.live?'#/raids':'#/raids/history',raidRate)}
            ${tile(uiText("Clanspiele"),pct(cg?.rate),cgNote,'#/games',cg?.rate)}
        </div><p class="note">${tr('Missing records are excluded, not counted as zero.')}</p>`;
    }
    function drawActions(){
        let odds=null;
        const sources=notificationSources(store.dataAvailability,store.status);
        const reviews=store.warPlansState!=='ok'||!sources.cwl?[]:cwlReviewReminders(store.cwl,store.warPlans.cwlPublished,tag,(w,published)=>{
            if(published.strategy==='free'||published.updateMode==='static')return null;
            odds??=cwlTacticalOdds([...store.wars,...store.cwl.flatMap(s=>s.wars||[])],tag,{archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles});
            const current=new Set(roster.map(m=>m.tag)),departed=new Set(w.clan.members.filter(m=>current.size&&!current.has(m.tag)).map(m=>m.tag));
            return cwlDynamicSuggestion({players:w.clan.members,bases:w.opponent.members,odds,published,departed});
        },now);
        const cwlReviews=reviews.map(r=>({...r,notification:r.status==='optimization'?notificationIdentity('optimization',r.season+'|'+r.round,{changes:r.changes.slice().sort((a,b)=>a.tag.localeCompare(b.tag))}):null})).filter(r=>(notificationState!=='loading'||!r.notification)&&!acknowledged(r.notification,notificationRecords));
        const alerts=visibleNotifications(currentAlerts({wars:[...store.wars,...store.cwl.flatMap(s=>s.wars||[])],raids:store.raids,games:store.games?.seasons||[],members:roster,joinedAt:activity?joinedAt:{},activity,clanTag:tag,rules:ruleSettings,notificationRecords,monitorHistory,warPlans:store.warPlansState==='ok'?store.warPlans:null,sources},now),notificationRecords).filter(a=>notificationState!=='loading'||!a.notification);
        notificationByKey=new Map([...alerts,...cwlReviews].filter(a=>a.notification).map(a=>[a.notification.key,a.notification]));
        const ackButton=identity=>{
            if(!identity||notificationState!=='ready')return '';
            const key=esc(identity.key),disabled=pendingAck?'disabled':'';
            if(notificationModes[identity.type]==='decision'){
                return `<div class="dashboard-decision-actions" role="group" aria-label="${uiText("Vorschlag entscheiden")}"><button type="button" class="btn dashboard-decision-button is-accept" data-notification-key="${key}" data-notification-choice="accept" aria-label="Vorschlag bestätigen" title="Vorschlag bestätigen (keine automatische Maßnahme)" ${disabled}>✓</button><button type="button" class="btn dashboard-decision-button is-reject" data-notification-key="${key}" data-notification-choice="reject" aria-label="Vorschlag ablehnen" title="Vorschlag ablehnen" ${disabled}>×</button></div>`;
            }
            return `<button type="button" class="btn dashboard-ack-button dashboard-decision-button is-accept" aria-label="${uiText("Zur Kenntnis nehmen")}" title="${uiText("Zur Kenntnis nehmen")}" data-notification-key="${key}" ${disabled}>✓</button>`;
        };
        const managementTypes=['recruitKick','kickReview','warn','watch'];
        const reasons={checkLineup:uiText("Für den nächsten CW prüfen"),repeated:uiText("Wiederholter Verstoß"),limitReached:uiText("Toleranz ausgeschöpft"),newIncident:uiText("Neue Auffälligkeit"),twoWarnings:uiText("Zwei aktive Verwarnungen"),recruitment:uiText("Aufnahmekriterien nicht erfüllt"),recruitRush:uiText("Rush-Risiko"),defense:uiText("Defensivrisiko"),inactivity:uiText("Inaktivität"),'rule:games':uiText("Clanspiele"),'rule:raids':uiText("Überfallteilnahme"),'rule:raidAttacks':uiText("Raid-Angriffsquote"),'rule:cw':uiText("Kriegsteilnahme"),'rule:missed':uiText("CW-Nichtangriffe / Plan"),'rule:missedCwl':'CWL-Nichtangriff','rule:stars':uiText("Ø Sterne"),'rule:donations':uiText("Spendenverhältnis")};
        const titles={cwPlan:()=> uiText("CW · Angriffsplan fehlt"),war:a=>tr('{0} open {1} attacks',a.count,a.kind==='cwl'?'CWL':'CW'),raid:a=>tr('{0} members with open raid attacks',a.count),games:a=>tr('{0} members without recorded Clan Games progress',a.count),new:a=>(uiText("Neues Mitglied ·")+" ")+a.names[0]};
        const iconsByType={cwPlan:'bell',recruitKick:'bell',kickReview:'bell',warn:'activity',watch:'activity',war:'wars',raid:'raids',games:'activity',new:'members'};
        const alertHtml=a=>{
            const management=managementTypes.includes(a.type),title=management?tr(recommendationLabels[a.type])+' · '+a.names[0]:titles[a.type](a);
            const detail=a.type==='new'?'':management?(a.reasons||[]).map(r=>r==='inactivity'&&a.days?a.days+(" "+uiText("Tage ohne Aktivitätsnachweis")):reasons[r]).filter(Boolean).join(' · '):a.names.join(', ');
            const button=ackButton(a.notification);
            return `<div class="dashboard-action-entry"><a class="list-item overview-list-row dashboard-action-row" data-tone="${a.tone}" href="${esc(a.href)}">${icon(iconsByType[a.type],a.tone)}<div class="li-main"><div class="li-title">${esc(title)}</div>${detail?`<div class="li-sub">${esc(detail)}</div>`:''}</div>${a.end?`<span class="li-end note" data-countdown="${a.end}">${countdown(a.end)}</span>`:''}</a>${button}</div>`;
        };
        const proposed=sources.clan?recruitmentUpgradeNotice(recruitmentPolicy(store.clan,roster,store.history?.clanDaily||[],null,now)):null;
        const recruitmentIdentity=proposed?notificationIdentity('recruitment',tag,proposed):null;
        const recruiting=notificationState!=='loading'&&proposed&&!acknowledged(recruitmentIdentity,notificationRecords)?proposed:null;
        if(recruiting)notificationByKey.set(recruitmentIdentity.key,recruitmentIdentity);
        const recruitmentDetails=recruiting?[recruiting.th!=null?'TH '+recruiting.th:null,recruiting.league!=null?(recruiting.verifyLeague?(uiText("Mindestliga prüfen:")+" "):(uiText('Mindestliga:')+' '))+(recruiting.league===105000016?uiText("Hexe 16"):leagueAssets.get(recruiting.league)?.name||'—'):null].filter(Boolean).join(' · '):'';
        const recruitmentRow=recruiting?`<div class="dashboard-action-entry"><button type="button" class="list-item overview-list-row dashboard-action-row overview-recruitment-alert" data-recruitment-jump>${icon('trend','info')}<div class="li-main"><div class="li-title">${uiText("Eintrittsvoraussetzungen")} ${recruiting.verifyLeague&&recruiting.th==null?uiText("prüfen"):uiText("anheben")}</div><div class="li-sub">${esc(recruitmentDetails)}</div></div></button>${ackButton(recruitmentIdentity)}</div>`:'';
        const reviewRows=cwlReviews.map(r=>`<div class="dashboard-action-entry"><a class="list-item overview-list-row dashboard-action-row" data-tone="${r.live?'danger':'warning'}" href="#/cwl/rounds/${encodeURIComponent(r.season)}/${r.round}">${icon('bell',r.live?'danger':'warning')}<div class="li-main"><div class="li-title">CWL · R${r.round}: ${r.status==='lineup-review'?uiText("Aufstellung prüfen"):r.status==='missing-tactics'?uiText("Angriffsplan fehlt"):r.status==='optimization'?uiText("Angriffe optimieren"):uiText("Angriffsplan bestätigen")}</div><div class="li-sub">${esc(r.opponent)} · ${r.live?uiText("Kampftag"):uiText("Vorbereitung")} ${uiText("· Gegnerdaten verfügbar")}</div></div></a>${ackButton(r.notification)}</div>`).join('');
        const sorted=alerts.sort((a,b)=>['danger','warning','info'].indexOf(a.tone)-['danger','warning','info'].indexOf(b.tone)||(a.end??Infinity)-(b.end??Infinity));
        const management=alerts.filter(a=>managementTypes.includes(a.type)),operational=sorted.filter(a=>['war','raid','games'].includes(a.type)),organization=sorted.filter(a=>a.type==='new'||a.type==='cwPlan');
        const group=(label,html)=>html?'<h3 class="dashboard-subheading">'+label+'</h3>'+html:'';
        el('ovActions').innerHTML=(sorted.length||recruiting||reviewRows?`<div class="action-overview-lead"><strong>${sorted.length+cwlReviews.length+Number(!!recruiting)}</strong><span class="note">${uiText("Offene Fälle & Aufgaben")}</span></div><div class="list">${group(uiText("Mitgliedermanagement"),management.map(alertHtml).join(''))}${group(uiText("Laufende Aufgaben"),operational.map(alertHtml).join(''))}${group(uiText("Organisation & Planung"),reviewRows+organization.map(alertHtml).join('')+recruitmentRow)}</div>`:rulesState==='ready'&&notificationState==='ready'&&Object.values(sources).every(Boolean)&&(!showInactivity||inactivityState==='ready')?empty('No current reminders'): '')+(rulesState==='loading'||notificationState==='loading'||showInactivity&&inactivityState==='loading'?loading():'')+(rulesState==='error'?empty('Clan rules unavailable'):'')+(showInactivity&&inactivityState==='error'?empty('Activity evidence unavailable'):'')+ (notificationState==='error'?empty(uiText("Benachrichtigungsstatus nicht verfügbar. Meldungen bleiben sichtbar.")): '')+(actionError?`<p role="alert" class="note">${esc(actionError)}</p>`:'')+empty('Recommendations are advisory. No automatic removal.');

    }
    root.addEventListener('click',async event=>{
        const ack=event.target.closest('[data-notification-key]');
        if(ack){
            const identity=notificationByKey.get(ack.dataset.notificationKey);
            if(!identity||pendingAck||notificationState!=='ready')return;
            const decision=notificationModes[identity.type]==='decision';
            const reason=decision?notificationDecisionReasons[ack.dataset.notificationChoice]:'';
            if(decision&&!reason)return;
            pendingAck=true;actionError='';drawActions();
            try{const record=await acknowledgeNotification(identity,reason,notificationRecords.find(r=>r.key===identity.key)?.id??0);notificationRecords=[...notificationRecords.filter(r=>r.key!==record.key),record];}
            catch(e){actionError=e.message;if(e.status===409){try{notificationRecords=await readNotifications();}catch{notificationState='error';}}}finally{pendingAck=false;if(alive)drawActions();}
            return;
        }
        if(!event.target.closest('[data-recruitment-jump]'))return;
        const target=document.getElementById('overviewRecruitment');
        if(target){if(target.tagName==='DETAILS')target.open=true;target.setAttribute('tabindex','-1');target.focus({preventScroll:true});target.scrollIntoView({block:'start'});}
    });
    function drawTrend(){
        const rates=summaryRates(store.wars,store.history?.warlog,tag,raidRows,now);
        const cutoff=Math.floor(now/86400000)*86400000-(period-1)*86400000;
        const recent=(rows,key)=>rows.filter(r=>time(r[key])>=cutoff);
        const rows=weeklyPerformance(recent(rates.cwRows,'endTime'),recent(rates.raidRows,'startTime'),now,Math.ceil(period/7)+1,recent(rates.cwlRows,'endTime')).filter(r=>time(r.date)+7*86400000>cutoff);
        const hasData=rows.some(r=>r.cw!=null||r.cwl!=null||r.raid!=null);
        const wrap=el('ovTrend');if(!wrap)return;
        if(!wrap.querySelector('canvas')){
            wrap.innerHTML=`<div class="chart-box overview-trend-chart"><canvas aria-label="${tr('Weekly attack and raid participation')}"></canvas></div><div class="legend"><span><i style="background:var(--series-1)"></i>${tr('CW attack usage')}</span><span><i style="background:var(--series-2)"></i>${uiText("Raid · aktive Mitglieder")}</span><span><i style="background:var(--series-3)"></i>${tr('CWL attack usage')}</span></div><p class="note" id="ovTrendNote"></p>`;
        }
        const canvas=wrap.querySelector('canvas');
        if(hasData){
            const cfg=lineConfig(rows.map(r=>fmtDay(r.date)),rows.map(r=>r.cw==null?null:r.cw*100),{label:tr('CW attack usage'),yMin:0,yMax:100,yFormat:v=>v+'%'});
            const first=cfg.data.datasets[0];first.fill=false;first.spanGaps=false;
            const color=cssVar('--series-2');
            cfg.data.datasets.push({...first,label:uiText("Raid · aktive Mitglieder"),data:rows.map(r=>r.raid==null?null:r.raid*100),borderColor:color,backgroundColor:color+'22',pointBackgroundColor:color});
            const cwlColor=cssVar('--series-3');
            cfg.data.datasets.push({...first,label:tr('CWL attack usage'),data:rows.map(r=>r.cwl==null?null:r.cwl*100),borderColor:cwlColor,backgroundColor:cwlColor+'22',pointBackgroundColor:cwlColor});
            cfg.options.plugins.tooltip.callbacks.label=ctx=>{const r=rows[ctx.dataIndex],key=['cw','raid','cwl'][ctx.datasetIndex];return ctx.dataset.label+': '+pct(r[key])+' · '+tr(key==='raid'?'{0} recorded weekends':'{0} recorded wars',r[key+'Count']);};
            chart(canvas,cfg);
        }
        el('ovTrendNote').textContent=(!hasData?tr('No data')+' · ':'')+tr('Only completed events with confirmed totals; each recorded event has equal weight. Gaps indicate missing data.')+(raidState==='error'?' '+tr('Raid participation unavailable'):'');
    }
    function drawFeed(){
        const all=clanFeed(store.history?.events,evidence?.upgrades,history,now);
        const events=all.filter(e=>feedFilter==='all'||feedFilter==='war'&&e.type==='war'||feedFilter==='members'&&['join','leave'].includes(e.type)||feedFilter==='upgrade'&&e.type==='upgrade');
        const filters=("<div class=\"seg dashboard-feed-filters\" role=\"group\" aria-label=\""+uiText("Ereignisfilter")+"\">")+[['all',uiText("Alle")],['war',uiText("Kriege")],['members',uiText("Mitglieder")],['upgrade',uiText("Ausbau")]].map(([key,label])=>`<button type="button" data-feed-filter="${key}" aria-pressed="${feedFilter===key}">${label}</button>`).join('')+'</div>';
        el('ovFeed').innerHTML=filters+(events.length?`<div class="list dashboard-feed-timeline">${events.map(e=>{
            const war=e.type==='war',tone=war?({win:'success',loss:'danger',draw:'neutral'}[e.result]):e.type==='join'?'success':e.type==='leave'?'neutral':'info';
            const title=war?tr('{0} against {1}',tr({win:'Win',loss:'Loss',draw:'Draw'}[e.result]),esc(e.opponent?.name||'CWL')):e.type==='upgrade'?tr('{0}: TH{1} → TH{2}',esc(e.name),e.from,e.to):tr(e.type==='join'?'{0} joined':'{0} left',esc(e.name));
            const score=war&&Number.isFinite(e.clanStars)&&Number.isFinite(e.oppStars)?`${e.clanStars} : ${e.oppStars} ★`:'';
            const href=war?(e.id?'#/wars/'+encodeURIComponent(e.id):'#/wars'):playerLink(e.tag);
            return `<a class="list-item overview-list-row" href="${href}">${icon(war?'wars':e.type==='upgrade'?'trend':'members',tone)}<div class="li-main"><div class="li-title">${title}</div><div class="li-sub">${war?(e.kind==='cwl'?'CWL':'CW')+(score?' · '+score:''):e.type==='upgrade'?tr('Observed Town Hall upgrade'):tr(e.type==='join'?'Join':'Leave')}</div></div><span class="note overview-event-date dashboard-feed-date">${fmtDay(new Date(e.at))}</span></a>`;
        }).join('')}</div>`:empty('No recorded events in the last 30 days'))+(evidenceState==='error'?empty('Town Hall history unavailable'):'');
    }
    el('ovFeed').addEventListener('click',e=>{const b=e.target.closest('[data-feed-filter]');if(b){feedFilter=b.dataset.feedFilter;remembered.feedFilter=feedFilter;drawFeed();}});
    drawActivity();drawActions();drawTrend();drawFeed();drawComparison();
    readNotifications().then(records=>{notificationRecords=records;notificationState='ready';}).catch(()=>{notificationState='error';}).finally(()=>{if(alive)drawActions();});
    readManagementAssessment().then(result=>{
        if(!alive)return;
        monitorHistory=result.monitor?.history||[];scoreHistory=result.monitor?.scoreHistory||[];scoreHistoryState=result.monitor?'ready':'error';
        ruleSettings=result.doc?.settings;activity=result.rows;rulesState='ready';inactivityState=result.evidence?'ready':'error';
        const known=activity.map(r=>r.value).filter(v=>v?.score!=null);
        if(known.length){value={score:known.reduce((s,v)=>s+v.score,0)/known.length,coverage:known.reduce((s,v)=>s+v.coverage,0)/known.length,count:known.length};
            if(result.valueDoc&&!result.errors.length&&store.clan.snapshotDate&&!['wars','raids','games'].some(k=>store.dataAvailability[k]===false))liveScore={date:store.clan.snapshotDate,score:value.score,coverage:value.coverage,rated:value.count,total:roster.length,revision:result.valueDoc.revision+"."+result.doc.revision,modelRevision:5,live:true};
        }
        valueState=result.valueDoc?'ready':'error';
    }).catch(()=>{rulesState='error';inactivityState='error';valueState='error';scoreHistoryState='error';}).finally(()=>{if(alive){drawActivity();drawActions();drawComparison();const prior=liveScore&&scoreHistory.filter(r=>r.revision===liveScore.revision&&r.modelRevision===liveScore.modelRevision&&Number.isFinite(r.score)&&time(r.date)<=time(liveScore.date)-30*86400000).sort((a,b)=>time(b.date)-time(a.date))[0];onScore(value,valueState,prior?{delta:liveScore.score-prior.score,date:prior.date}:null);}});
    fetchRaidParticipation().then(rows=>{raidRows=rows;raidState='ready';}).catch(()=>{raidState='error';}).finally(()=>{if(alive){drawActivity();drawTrend();drawComparison();}});
    fetchOverviewEvidence().then(data=>{evidence=data;evidenceState='ready';}).catch(()=>{evidenceState='error';}).finally(()=>{if(alive){drawFeed();drawComparison();}});
    // The CG endpoint already supplies the captured historical roster.
    // No additional per-season roster requests or current-roster substitutions.
    gameHistory=store.dataAvailability?.games===false?[]:cgHistory(store.games?.seasons,now);
    const latest=(store.games?.seasons||[]).filter(s=>time(s.end)<=now).sort((a,b)=>time(b.end)-time(a.end))[0];
    cg=latest&&store.dataAvailability?.games!==false?cgParticipation(latest):null;
    cgState=store.dataAvailability.games===false?'error':'ready';
    drawActivity();drawComparison();
    return ()=>{alive=false;};
}
