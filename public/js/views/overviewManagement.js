import {t as tr} from '../i18n.js';
import {store,members,canViewMemberValue,canViewMemberSettings,fetchRaidParticipation,fetchOverviewEvidence,fetchMembersOn} from '../store.js';
import {readManagementAssessment} from '../management-data.js';
import {recommendationLabels} from '../management-assessment.js';
import {statuses} from '../activity-data.js';
import {summaryRates,weeklyPerformance,activitySummary,cgParticipation,currentAlerts,inactivityAlerts,clanFeed,statusKeys,time} from '../overview-management.js';
import {esc,num,fmtDay,countdown,icons} from '../util.js';
import {chart,lineConfig,cssVar} from '../charts.js';

const pct=v=>v==null?'—':num(v*100,1)+'%';
const colors={active:'good',review:'warn',violation:'bad',grace:'info',unknown:'muted',unrated:'line-strong'};
const statusLink=k=>'#/members/assessment/'+k;
const playerLink=tag=>'#/members/'+encodeURIComponent(tag.replace(/^#/,''));
const loading=()=>'<p class="note">'+tr('Loading…')+'</p>';
const empty=message=>'<p class="note">'+tr(message)+'</p>';
const tile=(label,value,detail,href)=>`<a class="overview-stat" href="${href}"><span class="muted">${label}</span><strong>${value}</strong><span class="note">${detail}</span></a>`;
const icon=(name,tone)=>`<span class="overview-list-icon tone-${tone}">${icons[name]}</span>`;
const card=(title,sub,id,link,label)=>`<section class="card overview-management-card"><div class="card-head"><div><h2 class="card-title">${tr(title)}</h2><p class="card-sub">${tr(sub)}</p></div>${link?`<a class="btn" href="${link}">${tr(label)}</a>`:''}</div><div id="${id}">${loading()}</div></section>`;

export function mountOverviewManagement(root,history,{historyRoot=null,onScore=()=>{}}={}){
    const showValue=canViewMemberValue();
    const showInactivity=canViewMemberSettings();
    let inactivityState=showInactivity?'loading':'hidden';
    let alive=true,activity=null,rulesState='loading',raidRows=[],raidState='loading',evidenceState='loading',evidence=null,cg=null,cgState='loading',value=null,valueState='loading';
    const now=Date.now(),roster=members(),joinedAt=store.history?.joinedAt||{},tag=store.clan.tag;
    root.innerHTML=`<section class="overview-section-head"><h2 class="card-title">${tr('Management')}</h2></section><div class="grid-2">
        ${card('Action needed','Current reminders for clan leadership','ovActions','#/members/assessment','Details')}
        ${card('Clan activity','Current rule status and participation','ovActivity','#/members/assessment','Details')}
    </div>`;
    const historyHtml=`<div class="grid-2">
        ${card('Performance trend','Weekly averages · last 12 weeks','ovTrend')}
        ${card('Clan feed','Latest recorded events · last 30 days','ovFeed','#/members/history','Details')}
    </div>`;
    if(historyRoot)historyRoot.innerHTML=historyHtml;else root.insertAdjacentHTML('beforeend',historyHtml);
    const el=id=>root.querySelector('#'+id)||historyRoot?.querySelector('#'+id);
    function drawActivity(){
        const a=activitySummary(activity),rates=summaryRates(store.wars,store.history?.warlog,tag,raidRows,now);
        const status=a?.total?`<div class="overview-status-track" role="img" aria-label="${esc(statusKeys.map(k=>tr(statuses[k][1])+': '+a.counts[k]).join(', '))}">${statusKeys.filter(k=>a.counts[k]).map(k=>`<span style="width:${100*a.counts[k]/a.total}%;background:var(--${colors[k]})"></span>`).join('')}</div>
            <div class="overview-status-legend">${statusKeys.map(k=>`<a href="${statusLink(k)}"><i style="background:var(--${colors[k]})"></i><span>${tr(statuses[k][1])}</span><strong>${a.counts[k]}</strong></a>`).join('')}</div>`:
            empty(rulesState==='loading'?'Loading…':rulesState==='error'?'Clan rules unavailable':'No data');
        const cwNote=rates.cw.count?tr('{0} recorded wars · 30 days',rates.cw.count):tr('No data');
        const raidNote=raidState==='loading'?tr('Loading…'):raidState==='error'?tr('Data unavailable'):tr('{0} recorded weekends · 30 days',rates.raid.count);
        const cgNote=cgState==='loading'?tr('Loading…'):cgState==='error'?tr('Data unavailable'):cg?.known?tr('{0}/{1} members verified · latest CG',cg.known,cg.total):tr('No verified CG roster');
        const vNote=valueState==='loading'?tr('Loading…'):valueState==='error'?tr('Data unavailable'):value?tr('{0}/{1} members · {2}% coverage',value.count,roster.length,num(value.coverage,0)):tr('No data');
        el('ovActivity').innerHTML=status+`<div class="overview-mini-grid">
            ${tile(tr('Avg CW attack usage'),pct(rates.cw.rate),cwNote,'#/wars/analysis/attack-usage')}
            ${tile(tr('Avg raid participation'),pct(rates.raid.rate),raidNote,'#/raids/history')}
            ${tile(tr('CG participation (recorded members)'),pct(cg?.rate),cgNote,'#/games')}
            ${showValue?tile(tr('Avg clan value'),value?num(value.score,1)+' / 100':'—',vNote,'#/members/value'):''}
        </div><p class="note">${tr('Missing records are excluded, not counted as zero.')}</p>`;
    }
    function drawActions(){
        const alerts=currentAlerts({wars:store.wars,raids:store.raids,members:roster,joinedAt,activity:null,clanTag:tag},now);
        for(const rec of ['kickReview','warn','watch']){
            const rows=(activity||[]).filter(r=>r.recommendation===rec);
            if(rows.length)alerts.push({type:rec,count:rows.length,names:rows.map(r=>r.name),href:'#/members/assessment/rec:'+rec,tone:rec==='kickReview'?'danger':'warning'});
        }
        for(const row of (activity||[]).filter(r=>r.inactivity?.state==='flagged'&&r.recommendation!=='absence'&&r.status!=='grace'))alerts.push({type:'inactive',count:1,names:[row.name],days:row.inactivity.days,href:playerLink(row.tag),tone:'warning'});
        const names=a=>a.names.length?esc(a.names.slice(0,3).join(', '))+(a.names.length>3?' '+tr('+{0} more',a.names.length-3):''):'';
        const titles={kickReview:a=>tr(recommendationLabels.kickReview)+' · '+a.count,warn:a=>tr(recommendationLabels.warn)+' · '+a.count,watch:a=>tr(recommendationLabels.watch)+' · '+a.count,inactive:a=>tr('No activity observed: {0}d',a.days),war:a=>tr('{0} open {1} attacks',a.count,a.kind==='cwl'?'CWL':'CW'),violation:a=>tr('{0} members with rule violations',a.count),review:a=>tr('{0} members need review',a.count),raid:a=>tr('{0} current members have not raided yet',a.count),new:a=>tr('{0} new members in the last 7 days',a.count)};
        const iconsByType={kickReview:'bell',warn:'activity',watch:'activity',inactive:'bell',war:'wars',violation:'activity',review:'activity',raid:'raids',new:'members'};
        const sorted=alerts.sort((a,b)=>['danger','warning','info'].indexOf(a.tone)-['danger','warning','info'].indexOf(b.tone));
        el('ovActions').innerHTML=(sorted.length?`<div class="list">${sorted.map(a=>`<a class="list-item overview-list-row" href="${esc(a.href)}">${icon(iconsByType[a.type],a.tone)}<div class="li-main"><div class="li-title">${titles[a.type](a)}</div>${a.names.length?`<div class="li-sub" title="${esc(a.names.join(', '))}">${names(a)}</div>`:''}</div>${a.end?`<span class="li-end note" data-countdown="${a.end}">${countdown(a.end)}</span>`:''}</a>`).join('')}</div>`:rulesState==='ready'&&(!showInactivity||inactivityState==='ready')?empty('No current reminders'): '')+(rulesState==='loading'||showInactivity&&inactivityState==='loading'?loading():'')+(rulesState==='error'?empty('Clan rules unavailable'):'')+(showInactivity&&inactivityState==='error'?empty('Activity evidence unavailable'):'')+empty('Recommendations are advisory. No automatic removal.');
    }
    function drawTrend(){
        const rates=summaryRates(store.wars,store.history?.warlog,tag,raidRows,now);
        const rows=weeklyPerformance(rates.cwRows,rates.raidRows,now,12,rates.cwlRows);
        const hasData=rows.some(r=>r.cw!=null||r.cwl!=null||r.raid!=null);
        const wrap=el('ovTrend');
        if(!wrap.querySelector('canvas')){
            wrap.innerHTML=`<div class="chart-box sm"><canvas aria-label="${tr('Weekly attack and raid participation')}"></canvas></div><div class="legend"><span><i style="background:var(--series-1)"></i>${tr('CW attack usage')}</span><span><i style="background:var(--series-2)"></i>${tr('Raid participation')}</span><span><i style="background:var(--series-3)"></i>${tr('CWL attack usage')}</span></div><p class="note" id="ovTrendNote"></p>`;
        }
        const canvas=wrap.querySelector('canvas');
        if(hasData){
            const cfg=lineConfig(rows.map(r=>fmtDay(r.date)),rows.map(r=>r.cw==null?null:r.cw*100),{label:tr('CW attack usage'),yMin:0,yMax:100,yFormat:v=>v+'%'});
            const first=cfg.data.datasets[0];first.fill=false;first.spanGaps=false;
            const color=cssVar('--series-2');
            cfg.data.datasets.push({...first,label:tr('Raid participation'),data:rows.map(r=>r.raid==null?null:r.raid*100),borderColor:color,backgroundColor:color+'22',pointBackgroundColor:color});
            const cwlColor=cssVar('--series-3');
            cfg.data.datasets.push({...first,label:tr('CWL attack usage'),data:rows.map(r=>r.cwl==null?null:r.cwl*100),borderColor:cwlColor,backgroundColor:cwlColor+'22',pointBackgroundColor:cwlColor});
            cfg.options.plugins.tooltip.callbacks.label=ctx=>{const r=rows[ctx.dataIndex],key=['cw','raid','cwl'][ctx.datasetIndex];return ctx.dataset.label+': '+pct(r[key])+' · '+tr(key==='raid'?'{0} recorded weekends':'{0} recorded wars',r[key+'Count']);};
            chart(canvas,cfg);
        }
        el('ovTrendNote').textContent=(!hasData?tr('No data')+' · ':'')+tr('Only completed events with confirmed totals; each recorded event has equal weight. Gaps indicate missing data.')+(raidState==='error'?' '+tr('Raid participation unavailable'):'');
    }
    function drawFeed(){
        const events=clanFeed(store.history?.events,evidence?.upgrades,history,now);
        el('ovFeed').innerHTML=(events.length?`<div class="list">${events.map(e=>{
            const war=e.type==='war',tone=war?({win:'success',loss:'danger',draw:'neutral'}[e.result]):e.type==='join'?'success':e.type==='leave'?'neutral':'info';
            const title=war?tr('{0} against {1}',tr({win:'Win',loss:'Loss',draw:'Draw'}[e.result]),esc(e.opponent?.name||'CWL')):e.type==='upgrade'?tr('{0}: TH{1} → TH{2}',esc(e.name),e.from,e.to):tr(e.type==='join'?'{0} joined':'{0} left',esc(e.name));
            const score=war&&Number.isFinite(e.clanStars)&&Number.isFinite(e.oppStars)?`${e.clanStars} : ${e.oppStars} ★`:'';
            const href=war?(e.id?'#/wars/'+encodeURIComponent(e.id):'#/wars'):playerLink(e.tag);
            return `<a class="list-item overview-list-row" href="${href}">${icon(war?'wars':e.type==='upgrade'?'trend':'members',tone)}<div class="li-main"><div class="li-title">${title}</div><div class="li-sub">${war?(e.kind==='cwl'?'CWL':'CW')+(score?' · '+score:''):e.type==='upgrade'?tr('Observed Town Hall upgrade'):tr(e.type==='join'?'Join':'Leave')}</div></div><span class="note overview-event-date">${fmtDay(new Date(e.at))}</span></a>`;
        }).join('')}</div>`:empty('No recorded events in the last 30 days'))+(evidenceState==='error'?empty('Town Hall history unavailable'):'');
    }
    drawActivity();drawActions();drawTrend();drawFeed();
    readManagementAssessment().then(result=>{
        if(!alive)return;
        activity=result.rows;rulesState='ready';inactivityState=result.evidence?'ready':'error';
        const known=activity.map(r=>r.value).filter(v=>v?.score!=null);
        if(known.length)value={score:known.reduce((s,v)=>s+v.score,0)/known.length,coverage:known.reduce((s,v)=>s+v.coverage,0)/known.length,count:known.length};
        valueState=result.valueDoc?'ready':'error';
    }).catch(()=>{rulesState='error';inactivityState='error';valueState='error';}).finally(()=>{if(alive){drawActivity();drawActions();onScore(value,valueState);}});
    fetchRaidParticipation().then(rows=>{raidRows=rows;raidState='ready';}).catch(()=>{raidState='error';}).finally(()=>{if(alive){drawActivity();drawTrend();}});
    fetchOverviewEvidence().then(data=>{evidence=data;evidenceState='ready';}).catch(()=>{evidenceState='error';}).finally(()=>{if(alive)drawFeed();});
    (async()=>{
        try{
            const season=(store.games?.seasons||[]).filter(s=>time(s.end)<=now).sort((a,b)=>time(b.end)-time(a.end))[0];
            if(season){
                const date=new Date(time(season.start)).toISOString().slice(0,10);
                if(store.memberDates.includes(date)){
                    const data=await fetchMembersOn(date),record=store.history?.clanDaily?.find(d=>d.date===date);
                    if(Array.isArray(data.members)&&record?.member_count===data.members.length)cg=cgParticipation(season,data.members);
                }
            }
            cgState='ready';
        }catch{cgState='error';}if(alive)drawActivity();
    })();
    return ()=>{alive=false;};
}
