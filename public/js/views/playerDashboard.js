import {uiText} from '../i18n.js';
import {viewState} from '../navigation-state.js';
import {addDays,daysBetween} from '../stats.js';
import {donationDelta} from '../donations.js';
import {t as tr} from '../i18n.js';
import {esc,num,pct,fmtDay,fmtDate,fmtMonth} from '../util.js';
import {select,bindSelect,kpi} from '../ui.js';
import {chart,clearChart,lineConfig,cssVar} from '../charts.js';
import {categoryLabels,offenseScoreColor} from '../scouting.js';
import {activityPanelHtml} from '../member-activity.js';
import {profileDashboard,dateMs,monthlyAttackUsage,monthlyPerformance} from '../player-dashboard.js';

const labelDate=s=>fmtDay(new Date(dateMs(s)));
const dateTitle=s=>fmtDate(new Date(dateMs(s)));
const avg=(rows,k)=>rows.length?rows.reduce((n,r)=>n+r[k],0)/rows.length:null;
const series=(label,color,data,extra={})=>({label,data,backgroundColor:color,borderColor:color,borderWidth:1,borderRadius:4,...extra});
const palette=()=>({good:cssVar('--good'),warn:cssVar('--warn'),bad:cssVar('--bad'),muted:cssVar('--muted'),a:cssVar('--series-1'),b:cssVar('--series-2'),c:cssVar('--series-3')});
const metric=(value,unit='',digits=0)=>value==null?'—':num(value,digits)+unit;
const share=(n,d)=>pct(n,d,1);
const panel=(id,title,sub='')=>`<section class="card player-dashboard-card"><div class="card-head"><div><h3 class="card-title">${tr(title)}</h3><p class="card-sub">${tr(sub)}</p></div></div><div class="player-chart-summary" id="${id}-summary"></div><div class="chart-box sm"><canvas id="${id}" aria-label="${esc(tr(title))}"></canvas></div><p class="note" id="${id}-empty" hidden>${tr('No data')}</p></section>`;
function line(labels,data,{label,yMax,yFormat,color,second,tooltipTitle}={}){
    const conf=lineConfig(labels,data,{label,yMin:0,yMax,yFormat,color,tooltipTitle});
    conf.data.datasets[0].spanGaps=false;
    if(second){conf.data.datasets[0].fill=false;conf.data.datasets.push({...conf.data.datasets[0],label:second.label,data:second.data,borderColor:second.color,backgroundColor:second.color,pointBackgroundColor:second.color,borderDash:second.dash||[]});conf.options.plugins.legend={display:true,position:'bottom',labels:{usePointStyle:true,boxWidth:8}};}
    return conf;
}
function bar(labels,datasets,{max,format,stacked=false,horizontal=false,tooltipTitle}={}){
    return {type:'bar',data:{labels,datasets},options:{indexAxis:horizontal?'y':'x',scales:{
        x:horizontal?{min:0,max,ticks:{callback:format}}:{stacked,grid:{display:false},ticks:{maxTicksLimit:12,maxRotation:0}},
        y:horizontal?{grid:{display:false}}:{min:0,max,stacked,ticks:{precision:0,callback:format}}
    },plugins:{legend:{display:datasets.length>1,position:'bottom',labels:{usePointStyle:true,boxWidth:8}},tooltip:{callbacks:{title:tooltipTitle}}}}};
}
function doughnut(counts,colors){
    return {type:'doughnut',data:{labels:[0,1,2,3].map(n=>n+' ★'),datasets:[{data:counts,backgroundColor:colors,borderWidth:0}]},options:{cutout:'68%',plugins:{legend:{display:true,position:typeof window!=='undefined'&&window.matchMedia?.('(max-width:599px)').matches?'bottom':'right',labels:{usePointStyle:true,boxWidth:8}},tooltip:{callbacks:{label:c=>c.label+': '+num(c.raw)+' · '+share(c.raw,counts.reduce((a,b)=>a+b,0))}}}}};
}
const rangeOptions=[30,90,180,'all'].map(n=>({value:String(n),label:n==='all'?tr('All time'):tr('{0} days',n)}));
const kindOptions=[{value:'all',label:tr('All wars')},{value:'CW',label:'CW'},{value:'CWL',label:'CWL'}];
const scopeOptions=[{value:'own',label:tr('Own clan')},{value:'all',label:tr('All recorded clans')}];

/** Existing cards and chart tokens, one filter for the historical dashboard.
 * Current rules, current offense and member value intentionally remain unfiltered. */
export function mountPlayerDashboard(root,data){
    const showValue=data.showValue===true,ownProfile=data.ownProfile===true,foreign=!showValue&&!ownProfile;
    const filters=viewState('profile-filters:'+data.tag,()=>({days:'90',kind:'all',scope:data.defaultScope==='all'?'all':'own'}));
    root.innerHTML=`
        <div class="controls section-filters player-dashboard-controls" data-profile-section="overview combat activity development">
            ${select('profileRange',tr('Time range'),rangeOptions,filters.days)}
            <div data-profile-section="overview combat activity">${select('profileKind',tr('War type'),kindOptions,filters.kind)}</div>
            <div data-profile-section="overview combat activity">${select('profileScope',tr('Clan'),scopeOptions,filters.scope)}</div>
        </div>
        <section class="card summary-frame profile-summary-frame" data-profile-section="overview"><div class="card-head"><h2 class="card-title">${tr("Overview")}</h2></div><div class="kpis summary-frame-kpis" id="profileDashboardKpis"><div id="profileCoreKpis" style="display:contents"></div></div>
        <div class="grid-2 profile-overview-grid summary-frame-detail" id="pd-overview-grid" data-profile-section="overview">
            ${panel('pd-overview-stars',uiText("Leistungsentwicklung"),uiText("Ø Sterne pro Monat · erfasste Angriffe"))}
            ${foreign?panel('pd-overview-match',uiText("TH-Matchups"),uiText("Ø Sterne nach tatsächlicher TH-Differenz")):'<section class="card ps-card" id="pd-overview-activity"></section>'}
            <section class="card ps-card" id="pd-overview-development"></section>
            ${!showValue?(ownProfile?panel('pd-overview-donations',uiText("Spendenentwicklung"),uiText("Erfasste Änderungen pro Monat · keine Hochrechnung")):'<section class="card ps-card" id="pd-overview-league"></section>'):''}
        </div></section>
        <section class="card summary-frame profile-summary-frame" data-profile-section="combat" hidden><div class="card-head"><h2 class="card-title">${tr("Combat")}</h2></div><div class="kpis profile-kpis-three summary-frame-kpis" id="pd-combat-kpis"></div>
        <div class="summary-frame-detail">
            ${panel('pd-stars','Stars over time','Average stars per completed war; known attacks only.')}
        </div>
        <div class="grid-2 summary-frame-detail">
            ${panel('pd-match','TH matchup performance','Average stars by actual target TH difference.')}
            ${panel('pd-defense','Defense results','Stars received in recorded defenses.')}
        </div>
        <div class="summary-frame-detail">
            ${panel('pd-cwl','CWL performance','Latest recorded rounds in the selected period, or archived season totals.')}
        </div>
        </section>
        ${showValue?'<section class="card" data-profile-section="combat" hidden id="pd-prediction"></section>':''}
        <section class="card summary-frame profile-summary-frame" data-profile-section="activity" hidden><div class="card-head"><h2 class="card-title">${tr("Activity")}</h2></div><div id="pd-activity-kpis"></div>
        <div class="summary-frame-detail">
            ${panel('pd-reliability','Attack reliability','Monthly attack usage by war type.')}
        </div>
        <div class="grid-2 summary-frame-detail">
            ${panel('pd-raid','Raid participation','Attacks per completed weekend with recorded membership or participation.')}
            ${panel('pd-games','CG history','Verified points per completed CG event.')}
        </div>
        ${showValue||ownProfile?`<div class="summary-frame-detail">${panel('pd-donations','Donation history',uiText("Tägliche beobachtete Änderungen; Resetintervalle und andere Lücken bleiben leer."))}</div>`:''}
        </section>
        ${data.showActivity?'<section class="card ps-card" id="pd-activity" data-profile-section="activity" hidden></section>':''}
        <div class="profile-chart-full" data-profile-section="development" hidden>
            ${panel('pd-rush','Rush history','Comparable observed reference scores only; no retrospective estimates.')}
        </div>
        ${showValue?("<div data-profile-section=\"management\" hidden><a class=\"btn\" href=\"#/members/value\">"+uiText("Score-Rangliste")+"</a></div>"):''}
        <p id="pd-archive-note" class="note" data-profile-section="overview combat activity development"></p>`;
    const el=id=>root.querySelector('#'+id);
    const set=(id,config,has,summary)=>{
        const c=el(id);if(!c)return;
        c.parentElement.hidden=!has;el(id+'-empty').hidden=has;
        el(id+'-summary').innerHTML=summary||'';
        if(has&&!c.closest('[data-profile-section][hidden],details:not([open])'))chart(c,config);else clearChart(c);
    };
    const title=(rows)=>items=>dateTitle(rows[items[0].dataIndex].date);
    const draw=()=>{
        if(!root.isConnected)return;
        const d=profileDashboard(data,filters), p=palette();
        const previous=filters.days==='all'?null:profileDashboard(data,{...filters,now:Date.now()-Number(filters.days)*86400000});
        const delta=(a,b,unit='')=>a==null||b==null?'': ' · '+tr('Previous period')+': '+(a-b>=0?'+':'')+num(a-b,2)+unit;
        const model=data.performance;
        if(showValue)el('pd-prediction').innerHTML=`<h2 class="card-title">${tr('CWL forecast')}</h2><p class="card-sub">${uiText("Modellbasierte Prognose · historische Vergleichsangriffe")}</p><div class="kpis profile-kpis-three">${kpi(tr('Expected stars vs same TH'),metric(model?.combat,' ★',2))}${kpi(uiText("Prognostizierte Zuverlässigkeit"),metric(model?.reliability==null?null:model.reliability*100,'%',0))}${kpi(tr('Expected stars including usage'),metric(model?.matchupSamples?model.expected:null,' ★',2),tr('Matchup samples')+': '+(model?.matchupSamples??0))}</div>`;
        const text=(s)=>`<span class="note">${esc(s)}</span>`;
        el('profileCoreKpis').innerHTML=[
            ...(showValue?[kpi(uiText("Score"),data.value?.score==null?'—':num(data.value.score,1)+'/100',data.value?tr('Data coverage: {0}%',num(data.value.coverage,0)):tr('No data'))]:[kpi(tr('Three-star rate'),share(d.stars[3],d.attacks.length),d.attacks.length?d.stars[3]+'/'+d.attacks.length:tr('No data'))]),
            kpi(tr('Avg stars'),metric(d.avgStars,' ★',2),tr('{0} attacks',d.attacks.length)+delta(d.avgStars,previous?.avgStars,' ★')),
            kpi(tr('Attack usage'),share(d.used,d.available),d.available?`${d.used}/${d.available} · ${tr('{0} missed',d.available-d.used)}`:tr('No data'))
        ].join('');
        el('pd-combat-kpis').innerHTML=kpi(tr('Three-star rate'),share(d.stars[3],d.attacks.length))+kpi(tr('Avg destruction'),metric(d.avgDestruction,'%',1))+kpi(tr('Avg stars'),metric(d.avgStars,' ★',2),delta(d.avgStars,previous?.avgStars,' ★'));
        const usage=kind=>{const rows=d.known.filter(r=>r.kind===kind);return [rows.reduce((n,r)=>n+r.used,0),rows.reduce((n,r)=>n+(r.usageAvailable??r.available),0)];};
        const cg=d.cg.filter(r=>r.points!=null);
        const participation=[['CW',...usage('CW')],['CWL',...usage('CWL')],['Raids',d.raidUsage.used,d.raidUsage.available],[uiText("Clanspiele"),cg.filter(r=>r.points>0).length,cg.length]];
        const rows=participation.map(([label,n,total])=>`<div class="profile-summary-metric"><div><b>${label}</b><span>${total?share(n,total)+' · '+n+'/'+total:'—'}</span></div><div class="ps-bar" role="img" aria-label="${total?share(n,total):uiText("Keine Daten")}"><i style="width:${total?100*n/total:0}%;background:var(--good)"></i></div></div>`).join('');
        el('pd-activity-kpis').innerHTML=("<h2 class=\"card-title\">"+uiText("Teilnahme")+"</h2>")+rows;
        if(el('pd-overview-activity'))el('pd-overview-activity').innerHTML=("<div class=\"card-head\"><h2 class=\"card-title\">"+uiText("Aktivität")+"</h2><button class=\"btn\" type=\"button\" data-overview-tab=\"activity\">Details</button></div><p class=\"note\">"+uiText("Raids &amp; Clanspiele: eigener Clan")+"</p>")+rows;
        const prof=data.profile;
        el('pd-overview-development').innerHTML=("<div class=\"card-head\"><h2 class=\"card-title\">"+uiText("Ausbaustand")+"</h2><button class=\"btn\" type=\"button\" data-overview-tab=\"development\">Details</button></div><p class=\"note\">")+(prof?.target?tr('Reference: previous TH {0}',prof.target):tr('No data'))+'</p>'+Object.entries(categoryLabels).map(([key,label])=>{const n=prof?.categories?.[key]?.score;return `<div class="profile-summary-metric"><div><b>${tr(key==='equipment'?'Equipment':key==='troops'?'Troops':label)}</b><span>${metric(n,'%',0)}</span></div><div class="ps-bar" role="img" aria-label="${metric(n,'%',0)}"><i style="width:${Number.isFinite(n)?Math.min(100,Math.max(0,n)):0}%;background:${offenseScoreColor(n)}"></i></div></div>`;}).join('');
        const monthly=monthlyPerformance(d.attacks,d.peerByWar);
        set('pd-overview-stars',line(monthly.map(r=>fmtMonth(r.month)),monthly.map(r=>r.stars),{label:tr('Avg stars'),yMax:3,second:{label:uiText("Clan · gleiches TH (Ø je Krieg)"),color:p.b,data:monthly.map(r=>r.peer)}}),monthly.some(r=>r.stars!=null),text(tr('{0} attacks',d.attacks.length))+' <button class="btn" type="button" data-overview-tab="combat">Details</button>');
        if(data.showActivity)el('pd-activity').innerHTML=activityPanelHtml(data.activity);
        const groups=new Map();
        for(const a of d.attacks){const k=[a.date,a.clan,a.enemy].join('|');const g=groups.get(k)||{date:a.date,clan:a.clan,enemy:a.enemy,attacks:[]};g.attacks.push(a);groups.set(k,g);}
        const trend=[...groups.values()].sort((a,b)=>dateMs(a.date)-dateMs(b.date));
        set('pd-stars',line(trend.map(r=>labelDate(r.date)),trend.map(r=>avg(r.attacks,'stars')),{label:tr('Avg stars'),yMax:3,tooltipTitle:title(trend),second:{label:'Clan · gleiches TH',color:p.b,data:trend.map(r=>d.peerByWar.get([dateMs(r.date),r.clan,r.enemy].join('|'))??null)}}),trend.length,
            text(tr('Clan peers: {0} · same TH: {1}',metric(d.peerAvg,' ★',2),metric(d.sameThAvg,' ★',2)))+' '+text(tr('Comparison uses shared own-clan wars only.')));

        const gapLabel=r=>(r.gap===0?tr('Same TH'):'TH '+(r.gap>0?'+':'')+r.gap)+' · '+r.n+'×';
        set('pd-match',bar(d.matchups.map(gapLabel),[series(tr('Avg stars'),p.a,d.matchups.map(r=>r.stars))],{max:3,horizontal:true}),d.matchups.length,text(tr('Historical attacker and target TH, not current TH.'))+' <button type="button" class="btn" data-matchup-details>'+tr('Historical TH matchups')+'</button>');
        if(foreign)set('pd-overview-match',bar(d.matchups.map(gapLabel),[series(tr('Avg stars'),p.a,d.matchups.map(r=>r.stars))],{max:3,horizontal:true}),d.matchups.length,'<button class="btn" type="button" data-overview-tab="combat">Details</button>');
        const ds=[0,0,0,0];d.defenses.forEach(a=>ds[a.stars]++);
        set('pd-defense',doughnut(ds,[p.good,p.warn,p.b,p.bad]),d.defenses.length,text(tr('Avg stars')+': '+metric(avg(d.defenses,'stars'),' ★',2)+' · '+tr('Avg destruction')+': '+metric(avg(d.defenses,'destruction'),'%',1)));
        const months=monthlyAttackUsage(d.known);
        const usageConfig=bar(months.map(r=>fmtMonth(r.month+'-01')),[series('CW',p.a,months.map(r=>r.CW?.available?100*r.CW.used/r.CW.available:null)),series('CWL',p.b,months.map(r=>r.CWL?.available?100*r.CWL.used/r.CWL.available:null))],{max:100,format:v=>v+'%'});
        usageConfig.options.plugins.tooltip.callbacks.label=c=>{const r=months[c.dataIndex][c.dataset.label];return c.dataset.label+': '+num(c.raw,1)+'% ('+r.used+'/'+r.available+')';};
        set('pd-reliability',usageConfig,months.length,text(uiText("Genutzte Angriffe pro Monat · nur bestätigte Aufstellungen")));
        const raidLabels=d.raidRows.map(r=>labelDate(r.date));
        const raidConf=bar(raidLabels,[series(tr('Attacks used'),p.good,d.raidRows.map(r=>r.used)),series(tr('Unused attacks'),p.warn,d.raidRows.map(r=>r.available==null?null:Math.max(0,r.available-r.used)))],{max:6,stacked:true,tooltipTitle:title(d.raidRows)});
        set('pd-raid',raidConf,d.raidRows.some(r=>r.used!=null),
            text(tr('Member participation')+': '+share(d.raidUsage.used,d.raidUsage.available)+(d.raidUsage.available?' ('+d.raidUsage.used+'/'+d.raidUsage.available+')':'')+' · '+tr('Capital gold')+': '+num(d.raidRows.some(r=>r.gold!=null)?d.raidRows.reduce((n,r)=>n+(r.gold||0),0):null)));
        const cgKnown=d.cg.filter(r=>r.points!=null);
        const cgConfig=bar(d.cg.map(r=>fmtMonth(new Date(dateMs(r.date)).toISOString())),[series(tr('Points'),p.a,d.cg.map(r=>r.points))]);
        if(Number.isFinite(d.cgTarget)&&d.cgTarget>0){
            cgConfig.data.datasets.push({...series(tr('CG points target'),p.warn,d.cg.map(r=>r.target??d.cgTarget)),type:'line',borderDash:[5,4],pointRadius:0,fill:false});
            cgConfig.options.plugins.legend.display=true;
        }
        set('pd-games',cgConfig,cgKnown.length,text(tr('Recorded points')+': '+(cgKnown.length?num(cgKnown.reduce((n,r)=>n+r.points,0)):'—')+' · '+tr('Lifetime points')+': '+num(d.cgLifetime)));
        const roundRows=d.cwlRounds, seasonRows=d.cwlSeasons.filter(s=>Number.isFinite(s.stars));
        const rounds=roundRows.length>0;
        const cwlLabels=rounds?roundRows.map(r=>'R'+r.round):seasonRows.map(r=>fmtMonth(r.date));
        const cwlStars=rounds?roundRows.map(r=>r.attacks?.length?r.attacks.reduce((n,a)=>n+a.stars,0):r.used===0?0:null):seasonRows.map(r=>r.stars);
        const cwlKnown=cwlStars.some(s=>s!=null);
        set('pd-cwl',bar(cwlLabels,[series(tr('Stars'),p.a,cwlStars)],{max:rounds?3:undefined}),cwlKnown,cwlKnown?text(rounds?fmtMonth(d.season):tr('Archived CWL seasons'))+' · '+text(tr('Stars')+': '+num(cwlStars.reduce((a,b)=>a+(b||0),0))):'');
        set('pd-rush',line(d.snapshots.map(r=>labelDate(r.date)),d.snapshots.map(r=>r.score),{label:uiText("Rush"),yMax:100,yFormat:v=>v+'%',tooltipTitle:title(d.snapshots)}),d.snapshots.length,text(d.snapshots.length?tr('Reference: previous TH {0}',d.snapshots.at(-1).target):tr('No data')));
        if(showValue||ownProfile){
            const raw=d.donations,byDay=new Map(raw.map(r=>[r[0],r])),first=raw[0]?.[0],last=raw.at(-1)?.[0];
            const days=first&&last?Array.from({length:Math.max(0,daysBetween(first,last)+1)},(_,i)=>addDays(first,i)):[];
            const gains=days.map(day=>donationDelta(byDay.get(addDays(day,-1)),byDay.get(day)));
            if(!showValue&&ownProfile){
                const groups=new Map();
                days.forEach((date,i)=>{const month=date.slice(0,7),r=groups.get(month)||{month,donated:0,received:0,n:0};if(gains[i]){r.donated+=gains[i].donated;r.received+=gains[i].received;r.n++;}groups.set(month,r);});
                const months=[...groups.values()],known=months.filter(r=>r.n);
                set('pd-overview-donations',bar(months.map(r=>fmtMonth(r.month)),[series(tr('Donated'),p.good,months.map(r=>r.n?r.donated:null)),series(tr('Received'),p.b,months.map(r=>r.n?r.received:null))]),known.length,known.length?text(tr('Donated')+': '+num(known.reduce((n,r)=>n+r.donated,0)))+' '+text(tr('Received')+': '+num(known.reduce((n,r)=>n+r.received,0)))+' <button class="btn" type="button" data-overview-tab="activity">Details</button>':'');
            }
            set('pd-donations',line(days.map(labelDate),gains.map(r=>r?.donated??null),{label:tr('Donated'),second:{label:tr('Received'),data:gains.map(r=>r?.received??null),color:p.b},tooltipTitle:items=>days[items[0]?.dataIndex]}),gains.some(Boolean),text(gains.filter(Boolean).length+' / '+Math.max(0,days.length-1)+(" "+uiText("gemessene Tagesintervalle · Resetintervalle und andere Lücken nicht enthalten"))));
        }
        el('pd-archive-note').textContent=tr('Only recorded values are shown; unknown data is not zero. War dates are end dates. External archive coverage may be incomplete.')+(data.archive===undefined?' · '+tr('Loading player archive…'):data.archive===null?' · '+tr('Archive unavailable. Please try again later.'):'');
    };
    root.addEventListener?.('click',e=>{const link=e.target.closest('[data-overview-tab]');if(link){data.openTab?.(link.dataset.overviewTab);return;}if(e.target.closest('[data-matchup-details]')){data.openCombat?.();const target=document.getElementById('playerCombatDetails');if(target){target.open=true;const details=document.getElementById('plMatchups')?.closest('details');if(details)details.open=true;document.getElementById('plMatchups')?.scrollIntoView({block:'start'});}}});
    for(const [name,key] of [['profileRange','days'],['profileKind','kind'],['profileScope','scope']])bindSelect(root,name,v=>{filters[key]=v;draw();});
    draw();
    return {update:patch=>{Object.assign(data,patch);draw();}};
}
