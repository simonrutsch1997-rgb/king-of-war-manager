import {t as tr} from '../i18n.js';
import {canViewMemberValue,canViewMemberSettings} from '../store.js';
import {statuses} from '../activity-data.js';
import {readManagementAssessment,readMonitor} from '../management-data.js';
import {donationMetrics,recommendationLabels,recommendationTones} from '../management-assessment.js';
export {donationMetrics};
import {donationGain,addDays,daysBetween} from '../stats.js';
import {esc,num,thImg,fmtDate} from '../util.js';
import {kpi,mountTable,tableData,select,bindSelect} from '../ui.js';
import {exportExcel,exportPdf} from '../export.js';
import {chart,clearChart,lineConfig,cssVar} from '../charts.js';

const labels={games:'Clan Games',raids:'Raid weekends',cw:'CW + CWL participation',missed:'Wars with missed attacks',missedCwl:'Verpasste CWL-Angriffe',stars:'Avg stars'};
const noteKinds={warning:'Warning',note:'Internal note',absence:'Absence'};
const title=()=>tr('Activity and assessment');
const fmt=(n,d=0)=>Number.isFinite(n)?num(n,d):'—';
const mean=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
const badge=(tone,label)=>`<span class="badge ${tone}">${esc(label)}</span>`;
const date=()=>new Date().toISOString().slice(0,10);
const writeMonitor=async payload=>{const r=await fetch('api/activity-monitor',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify(payload)});if(!r.ok)throw Error('Could not save entry.');};

export function monitorPriority(r){
    return (r.recommendation==='recruitKick'?2000:0)+(r.inactivity?.state==='flagged'?1000:0)+(r.status==='violation'?300:r.status==='review'?200:0)+10*(r.failures||0)+(r.inactivity?.days||0);
}
export function renderActivityMonitor(body,s){
    let rows=[],table=null,columns=[],period=30,scorePeriod=null,monitor=null,doc=null,donations=null,evidence=null,valueDoc=null,filter=s.monitorFilter||'all',query='',full=false;
    let assessment;const errors=[], admin=canViewMemberSettings(), alive=()=>body.isConnected;
    const statusText=r=>tr(r.status==='active'?'Rules met':statuses[r.status][1]);
    const reason=r=>r.assessments.filter(a=>a.status==='fail'||a.status==='unknown').map(a=>a.status==='unknown'?`${tr(labels[a.rule])}: ${tr('Insufficient data')}`:`${tr(labels[a.rule])}: ${fmt(a.value,a.rule==='stars'?2:0)} / ${fmt(a.limit,a.rule==='stars'?1:0)}`).join('; ');
    const chosen=()=>rows.filter(r=>(!query||r.name.toLowerCase().includes(query)||r.tag.toLowerCase().includes(query))&&(filter==='all'||filter.startsWith('rec:')&&r.recommendation===filter.slice(4)||filter==='attention'&&['watch','warn','kickReview','recruitKick'].includes(r.recommendation)||filter==='inactive'&&r.inactivity?.state==='flagged'||filter==='unknown'&&r.status==='unknown'||filter==='activityUnknown'&&r.inactivity?.state==='unknown'||r.status===filter));
    body.innerHTML=`<p class="note">${tr('Loading…')}</p>`;
    function build(){
        if(!alive()||!doc)return;
        rows=assessment.build(monitor);
        draw();
    }
    const display=(r,k,v,d=0)=>{const a=r.assessments.find(a=>a.rule===k);return a?.status==='fail'?badge('loss',fmt(a.value,d)+' / '+fmt(a.limit,d)):fmt(v,d);};
    function draw(){
        const count=k=>rows.filter(r=>r.status===k).length, scores=rows.map(r=>r.value?.score).filter(Number.isFinite), rate=mean(rows.map(r=>r.donationRate).filter(Number.isFinite));
        const activeRules=Object.entries(doc.settings.rules).filter(([,v])=>v.enabled);
        body.innerHTML=`<div class="row-wrap"><a class="btn" href="#/members/value">${tr("Clan value ranking")}</a></div><div class="kpis">
        ${kpi(tr('Rules met'),count('active'),tr('All enabled rules met'),'up')}
        ${kpi(tr('Needs review'),count('review'))}
        ${kpi(tr('Rule violations'),count('violation'),'',count('violation')?'down':'')}
        ${kpi(tr('Inactive members'),evidence?rows.filter(r=>r.inactivity.state==='flagged').length:'—',tr('Warning at 7 days')+' · '+tr('Activity unknown')+': '+rows.filter(r=>r.inactivity.state==='unknown').length,evidence&&rows.some(r=>r.inactivity.state==='flagged')?'down':'')}
        ${kpi(tr('Not yet rated'),count('unknown')+count('grace')+count('unrated'))}
        ${kpi(tr('Average clan value'),fmt(mean(scores),1),scorePeriod?tr('Evaluation period: last {0} days',scorePeriod):'')}
        </div><p class="note">${tr('Evaluation period: last {0} days',period)} · ${tr('Inactivity is independent of rule status. Donations and clan value do not create additional rule breaches.')} ${errors.map(e=>esc(tr(e))).join(' · ')}</p>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Member activity')}</h2><p class="card-sub">${tr('Average donations per observed day')}: ${fmt(rate,1)}</p></div></div>
        <div class="controls"><label class="field">${tr('Search players')}<input class="input" type="search" id="monitorSearch" value="${esc(query)}"></label>${select('monitorStatus',tr('Status'),[{value:'attention',label:tr('Needs attention')},{value:'all',label:tr('All')},{value:'inactive',label:tr('Inactive members')},{value:'activityUnknown',label:tr('Activity unknown')},...Object.entries(recommendationLabels).map(([key,label])=>({value:'rec:'+key,label:tr(label)})),...Object.keys(statuses).map(value=>({value,label:tr(value==='active'?'Rules met':statuses[value][1])}))],filter)}<label class="field">${tr('Table view')}<select class="select" id="monitorMode"><option value="compact" ${full?'':'selected'}>${tr('Overview')}</option><option value="full" ${full?'selected':''}>${tr('Details')}</option></select></label></div>
        <p class="note">${tr('Donation totals cover observed snapshots only; missing data is not zero. Score estimates are marked as provisional.')}</p><div id="monitorTable"></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Rule breaches by category')}</h2><p class="card-sub">${tr('Only enabled clan rules are evaluated.')}</p></div></div><div class="activity-rule-list">${activeRules.map(([key])=>{const n=rows.filter(r=>r.assessments.some(a=>a.rule===key&&a.status==='fail')).length;return `<div class="activity-rule-row"><span>${tr(labels[key])}</span><div class="atk-bar"><span style="width:${100*n/Math.max(1,rows.length)}%;background:var(--bad)"></span></div><b>${n}</b></div>`;}).join('')||tr('Rules not enabled')}</div></section>
        ${donationHtml()}
        ${admin?historyHtml()+notesHtml():''}`;
        columns=[
            {key:'name',label:tr('Player'),sticky:true,value:r=>r.name,render:r=>`<div class="cell-player"><img src="${thImg(r.th)}" alt="TH${r.th}"><a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}">${esc(r.name)}</a></div>`},
            {key:'status',label:tr('Status'),value:monitorPriority,render:r=>badge(statuses[r.status][0],statusText(r)),exportValue:statusText},
            {key:'recommendation',label:tr('Recommendation'),value:r=>r.recommendation,render:r=>badge(recommendationTones[r.recommendation],tr(recommendationLabels[r.recommendation])),exportValue:r=>tr(recommendationLabels[r.recommendation])},
            {key:'days',label:tr('Days without activity evidence'),num:true,value:r=>r.days,render:r=>r.inactivity.state==='flagged'?badge('loss',fmt(r.days)+'d'):r.days==null?'—':fmt(r.days)+'d'},
            {key:'activity',label:tr('Activity'),value:r=>r.inactivity.state==='flagged'?tr('Inactive members'):r.inactivity.state==='observed'?tr('Activity observed'):tr('Activity unknown'),render:r=>badge(r.inactivity.state==='flagged'?'loss':r.inactivity.state==='observed'?'win':'draw',r.inactivity.state==='flagged'?tr('Inactive members'):r.inactivity.state==='observed'?tr('Activity observed'):tr('Activity unknown'))},
            {key:'failures',label:tr('Rule violations'),num:true,value:r=>r.failures,render:r=>r.failures?badge('loss',r.failures):'0'},
            {key:'cw',label:'CW',num:true,value:r=>r.cw,render:r=>display(r,'cw',r.cw)},
            {key:'cwl',label:'CWL',num:true,value:r=>r.cwl},
            {key:'missed',label:tr('Wars with missed attacks'),num:true,value:r=>r.missedEvents,render:r=>display(r,'missed',r.missedEvents)},
            {key:'stars',label:tr('Avg stars'),num:true,value:r=>r.avgStars,render:r=>display(r,'stars',r.avgStars,2)},
            {key:'raids',label:tr('Raid weekends'),num:true,value:r=>r.raidRate,render:r=>r.raidEligible?`${r.raided}/${r.raidEligible}`:'—'},
            {key:'games',label:tr('Clan Games'),num:true,value:r=>r.currentPoints,render:r=>r.currentPoints==null?'—':(r.gamesPartial?'≥':'')+fmt(r.currentPoints)},
            {key:'donated',label:tr('Donated'),num:true,value:r=>r.donated,render:r=>`<span title="${esc(r.donationFrom||'—')} – ${esc(r.donationTo||'—')}">${fmt(r.donated)}</span>`},
            {key:'received',label:tr('Received'),num:true,value:r=>r.received},
            {key:'donationRate',label:tr('Donations per observed day'),num:true,value:r=>r.donationRate,render:r=>fmt(r.donationRate,1)},
            {key:'donationCompare',label:tr('Compared with clan average'),num:true,value:r=>rate>0&&r.donationRate!=null?100*r.donationRate/rate:null,render:r=>rate>0&&r.donationRate!=null?fmt(100*r.donationRate/rate)+'%':'—'},
            ...(canViewMemberValue()?[{key:'score',label:tr('Clan value'),num:true,value:r=>r.value?.score,render:r=>r.value?.score==null?'—':fmt(r.value.score,1)+(r.value.provisional?' <span class="badge warn" title="'+esc(tr('Provisional rating'))+'">~</span>':''),exportValue:r=>r.value?.score??null}]:[]),
            {key:'reasons',label:tr('Rule details'),value:reason,render:r=>esc(reason(r)),className:'wrap'},
            ...(admin?[{key:'warnings',label:tr('Warnings'),num:true,value:r=>monitor?r.notes.filter(n=>n.kind==='warning').length:null},{key:'absence',label:tr('Absence'),value:r=>monitor&&r.notes.some(n=>n.kind==='absence'&&n.start_date<=date()&&n.end_date>=date())?tr('Absent'):'—'}]:[])
        ];
        const primary=['name','status','recommendation','score','stars','missed','cw','cwl','raids','games'];
        columns.sort((a,b)=>(primary.includes(a.key)?primary.indexOf(a.key):99)-(primary.includes(b.key)?primary.indexOf(b.key):99));
        const mount=()=>{const old=body.querySelector('#monitorTable'), container=old.cloneNode(false);old.replaceWith(container);
            table=mountTable(container,{columns:full?columns:columns.filter(c=>primary.includes(c.key)),rows:chosen(),sort:{key:'status',dir:'desc'},caption:title(),noun:'members',limit:20,rowClass:r=>'activity-status-'+r.status});};
        mount();
        body.querySelector('#monitorSearch').addEventListener('input',e=>{query=e.target.value.trim().toLowerCase();table.setRows(chosen());});
        body.querySelector('#monitorMode').addEventListener('change',e=>{full=e.target.value==='full';mount();});
        bindSelect(body,'monitorStatus',v=>{filter=s.monitorFilter=v;table.setRows(chosen());});
        drawDonations();if(admin){bindNotes();drawHistory();}
    }
    function donationHtml(){
        return `<section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Donation history')}</h2><p class="card-sub">${tr('Changes between consecutive daily snapshots. Gaps remain unreported.')}</p></div></div><div class="controls">${select('donationPlayer',tr('Player'),rows.map(r=>({value:r.tag,label:r.name})),s.donationPlayer||rows[0]?.tag)}</div><div class="chart-box"><canvas id="monitorDonationChart"></canvas></div></section>`;
    }
    function drawDonations(){
        const plot=()=>{
            const tag=rows.some(r=>r.tag===s.donationPlayer)?s.donationPlayer:rows[0]?.tag, canvas=body.querySelector('#monitorDonationChart');
            if(!tag)return;
            const days=Array.from({length:period+1},(_,i)=>addDays(date(),i-period));
            const raw=donations?.players?.[tag]||[], byDate=new Map(raw.map(d=>[d[0],d]));
            const data=days.map(d=>{const a=byDate.get(addDays(d,-1)),b=byDate.get(d),member=rows.find(r=>r.tag===tag);if(!a||!b||(!member.beforeTracking&&member.joined&&a[0]<member.joined)||![a[1],a[2],b[1],b[2]].every(Number.isFinite))return null;return donationGain([a,b]);});
            const config=lineConfig(days,data.map(d=>d?.donated??null),{label:tr('Donated'),yMin:0});
            config.data.datasets.push({...lineConfig(days,data.map(d=>d?.received??null),{label:tr('Received'),color:cssVar('--series-2')}).data.datasets[0],fill:false});config.options.plugins.legend={display:true};chart(canvas,config);
        };bindSelect(body,'donationPlayer',v=>{s.donationPlayer=v;plot();});plot();
    }
    function historyHtml(){
        return `<section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Activity history')}</h2><p class="card-sub">${tr('Daily snapshots since monitoring started. Missing days remain blank.')}</p></div></div><div id="monitorHeat"></div><div class="controls">${select('historyPlayer',tr('Player'),rows.map(r=>({value:r.tag,label:r.name})),s.historyPlayer||rows[0]?.tag)}</div><div class="chart-box"><canvas id="monitorScoreChart"></canvas></div><p class="note">${tr('Score history uses the settings and evidence available on each recorded day.')}</p></section>`;
    }
    function drawHistory(){
        const heat=body.querySelector('#monitorHeat'), history=monitor?.history||[];
        if(!history.length){heat.innerHTML=`<p class="note">${tr('No monitoring snapshots yet.')}</p>`;return;}
        const days=Array.from({length:Math.min(56,Math.max(1,daysBetween(history[0].date,history.at(-1).date)+1))},(_,i)=>addDays(history.at(-1).date,-i)).reverse();
        const byDay=new Map(history.map(h=>[h.date,new Map(h.rows.map(r=>[r.tag,r]))]));
        const tone=r=>!r?'missing':r.inactivity==='flagged'?'violation':r.status;
        heat.innerHTML=`<div class="monitor-heat-scroll"><table class="monitor-heat"><thead><tr><th>${tr('Player')}</th>${days.map(d=>`<th title="${d}">${d.slice(8)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr><th>${esc(r.name)}</th>${days.map(d=>{const x=byDay.get(d)?.get(r.tag);return `<td><span class="monitor-cell monitor-${tone(x)}" title="${esc(d+' · '+(x?tr(statuses[x.status]?.[1]||'Unknown')+(x.inactivity==='flagged'?' · '+tr('Inactive members'):''):'—'))}"></span></td>`;}).join('')}</tr>`).join('')}</tbody></table></div><p class="note">${tr('Green: active · yellow: review · red: breach or inactivity · grey: unknown / grace · blank: no snapshot')}</p>`;
        const plot=()=>{const tag=rows.some(r=>r.tag===s.historyPlayer)?s.historyPlayer:rows[0]?.tag, canvas=body.querySelector('#monitorScoreChart');clearChart(canvas);
            if(!tag)return;
            const plotDays=Array.from({length:daysBetween(history[0].date,history.at(-1).date)+1},(_,i)=>addDays(history[0].date,i)); const metrics=plotDays.map(d=>byDay.get(d)?.get(tag)?.score??null);
            const avg=plotDays.map(d=>mean([...(byDay.get(d)?.values()||[])].map(r=>r.score).filter(Number.isFinite)));
            const config=lineConfig(plotDays,metrics,{label:rows.find(r=>r.tag===tag)?.name||'',yMin:0,yMax:100}); config.data.datasets.push({...lineConfig(plotDays,avg,{color:cssVar('--series-2'),label:tr('Average clan value')}).data.datasets[0],fill:false});config.options.plugins.legend={display:true};chart(canvas,config);
        };bindSelect(body,'historyPlayer',v=>{s.historyPlayer=v;plot();});plot();
    }
    function notesHtml(){
        return `<section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Internal monitoring notes')}</h2><p class="card-sub">${tr('Visible only to clan administrators. Absences do not change the underlying score or rules.')}</p></div></div><form id="monitorNoteForm" class="stack"><div class="controls">${select('notePlayer',tr('Player'),rows.map(r=>({value:r.tag,label:r.name})),s.notePlayer||rows[0]?.tag)}${select('noteKind',tr('Type'),Object.keys(noteKinds).map(value=>({value,label:tr(noteKinds[value])})),s.noteKind||'note')}</div>
        <div class="controls" id="monitorAbsence" ${s.noteKind==='absence'?'':'hidden'}><label class="field">${tr('From')}<input class="input" type="date" name="start" value="${date()}"></label><label class="field">${tr('To')}<input class="input" type="date" name="end" value="${date()}"></label></div>
        <label class="field">${tr('Reason / note')}<textarea class="input" name="text" maxlength="1000" required></textarea></label><div><button class="btn btn-primary" type="submit" ${monitor?'':'disabled'}>${tr('Save changes')}</button></div><p class="note" id="monitorNoteMessage" role="status"></p></form><div id="monitorNotesList"></div></section>`;
    }
    function bindNotes(){
        const form=body.querySelector('#monitorNoteForm'), list=body.querySelector('#monitorNotesList'), msg=body.querySelector('#monitorNoteMessage');
        const show=()=>{const tag=rows.some(r=>r.tag===s.notePlayer)?s.notePlayer:rows[0]?.tag;list.innerHTML=(monitor?.notes||[]).filter(n=>n.tag===tag).map(n=>`<div class="monitor-note"><div class="row-wrap">${badge(n.kind==='warning'?'warn':'draw',tr(noteKinds[n.kind]))}<span class="note">${esc(fmtDate(new Date(n.created_at)))}</span>${n.kind!=='warning'?`<button class="btn" data-delete-note="${n.id}">${tr('Delete')}</button>`:''}</div><p>${esc(n.text)}</p>${n.kind==='absence'?`<p class="note">${esc(n.start_date)} – ${esc(n.end_date)}</p>`:''}</div>`).join('')||`<p class="note">${tr('No entries')}</p>`;};
        bindSelect(body,'notePlayer',v=>{s.notePlayer=v;show();});bindSelect(body,'noteKind',v=>{s.noteKind=v;body.querySelector('#monitorAbsence').hidden=v!=='absence';});
        list.addEventListener('click',async e=>{const b=e.target.closest('[data-delete-note]');if(!b)return;b.disabled=true;try{await writeMonitor({action:'delete',id:+b.dataset.deleteNote});monitor=await readMonitor();build();}catch{msg.textContent=tr('Could not save entry.');b.disabled=false;}});
        form.addEventListener('submit',async e=>{e.preventDefault();const button=form.querySelector('button[type=submit]');button.disabled=true;try{await writeMonitor({tag:rows.some(r=>r.tag===s.notePlayer)?s.notePlayer:rows[0]?.tag,kind:s.noteKind||'note',text:form.elements.text.value,start:form.elements.start.value,end:form.elements.end.value});monitor=await readMonitor();build();}catch{msg.textContent=tr('Could not save entry.');button.disabled=false;}});show();
    }
    (async()=>{
        try{
            assessment=await readManagementAssessment();
            ({doc,valueDoc,monitor,donations,evidence}=assessment);
            period=doc.settings.periodDays;scorePeriod=valueDoc?.settings.periodDays;
            errors.push(...assessment.errors);
        }catch{if(alive())body.innerHTML='<p class="note">'+tr('Could not load clan rules')+'</p>';return;}
        build();
    })();
    const exported=()=>tableData(columns,table?.getSorted()||[]);
    return {xlsx:()=>table&&exportExcel(title(),[{name:title(),...exported()}],{subtitle:tr('Evaluation period: last {0} days',period)}),pdf:()=>table&&exportPdf(title(),tr('Evaluation period: last {0} days',period),[exported()])};
}
