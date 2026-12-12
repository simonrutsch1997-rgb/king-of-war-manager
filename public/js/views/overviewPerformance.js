import {uiText} from '../i18n.js';
import {viewState} from '../navigation-state.js';
import {recordedCombat} from '../clan-benchmark.js';
import {summaryRates,time} from '../overview-management.js';
import {chart,cssVar,lineConfig} from '../charts.js';
import {num,fmtDay} from '../util.js';
const DAY=86400000;
export function overviewPerformanceSeries({wars=[],archiveWars=[],log=[],tag,now=Date.now(),days=90,metric='usage'}){
    const end=Math.floor(now/DAY)*DAY+DAY,start=end-days*DAY;
    const rates=summaryRates(wars,log,tag,[],now),sources={cw:rates.cwRows,cwl:rates.cwlRows};
    const value=(kind,from,to)=>{
        if(metric==='usage'){
            const rows=sources[kind].filter(r=>time(r.endTime)>=from&&time(r.endTime)<to);
            return rows.length?100*rows.reduce((n,r)=>n+r.rate,0)/rows.length:null;
        }
        const data=recordedCombat(wars.filter(w=>time(w.endTime)>=from&&time(w.endTime)<to),tag,kind,archiveWars.filter(w=>time(w.date)>=from&&time(w.date)<to),now);
        return metric==='stars'?data.stars:data.triples;
    };
    const rows=[];
    for(let from=start;from<end;from+=7*DAY){
        const to=Math.min(end,from+7*DAY);
        rows.push({date:new Date(from).toISOString().slice(0,10),cw:value('cw',from,to),cwl:value('cwl',from,to)});
    }
    const periods=Object.fromEntries(['cw','cwl'].map(k=>[k,{current:value(k,start,end),previous:value(k,start-days*DAY,start)}]));
    return {rows,periods};
}
export function mountOverviewPerformance(root,data){
    const remembered=viewState('overview-performance',()=>({days:90,metric:'usage'}));
    let {days,metric}=remembered;
    root.innerHTML=("<section class=\"card\"><div class=\"card-head\"><div><h2 class=\"card-title\">"+uiText("Kampfleistung")+"</h2><p class=\"card-sub\">"+uiText("CW und CWL im Wochenverlauf")+"</p></div><select data-period aria-label=\""+uiText("Zeitraum")+"\" class=\"dashboard-roster-select\"><option value=\"30\">"+uiText("30 Tage")+"</option><option value=\"90\" selected>"+uiText("90 Tage")+"</option><option value=\"180\">"+uiText("180 Tage")+"</option></select></div><div class=\"seg dashboard-performance-tabs\">")+[['stars',uiText("Ø Sterne")],['triples',uiText("Dreierquote")],['usage',uiText("Angriffsquote")]].map(([key,label])=>`<button type="button" data-metric="${key}" aria-pressed="${key===metric}">${label}</button>`).join('')+("</div><div class=\"kpis dashboard-performance-kpis\" data-values></div><div class=\"chart-box overview-trend-chart\"><canvas aria-label=\""+uiText("CW und CWL im Zeitverlauf")+"\"></canvas></div><div class=\"legend\"><span><i style=\"background:var(--series-1)\"></i>CW</span><span><i style=\"background:var(--series-3)\"></i>CWL</span></div><p class=\"note\">"+uiText("Zeiträume mit fehlenden Angriffsdaten bleiben leer. Vergleich zur gleich langen Vorperiode.")+"</p></section>");
    function draw(){
        const {rows,periods}=overviewPerformanceSeries({...data,days,metric}),suffix=metric==='stars'?' ★':' %';
        root.querySelector('[data-values]').innerHTML=Object.entries(periods).map(([k,p])=>{const delta=p.current==null||p.previous==null?null:p.current-p.previous;return `<div class="kpi"><p class="kpi-label">${k.toUpperCase()}</p><p class="kpi-value">${p.current==null?'—':num(p.current,metric==='stars'?2:1)+suffix}</p><p class="note">Vorperiode: ${p.previous==null?'—':num(p.previous,metric==='stars'?2:1)+suffix}</p><p class="kpi-sub ${delta>0?'up':delta<0?'down':''}">${delta==null?uiText("Kein Vergleich"):(delta>0?'+':'')+num(delta,metric==='stars'?2:1)+(metric==='stars'?' ★':' PP')}</p></div>`;}).join('');
        const cfg=lineConfig(rows.map(r=>fmtDay(r.date)),rows.map(r=>r.cw),{label:'CW',yMin:0,yMax:metric==='stars'?3:100,yFormat:v=>v+suffix});
        const a=cfg.data.datasets[0],color=cssVar('--series-3');a.fill='origin';a.spanGaps=false;a.borderWidth=3;a.pointRadius=4;a.pointHoverRadius=6;a.tension=0.25;a.backgroundColor=ctx=>{const {chart}=ctx;const area=chart.chartArea;if(!area)return cssVar('--series-1')+'22';const g=chart.ctx.createLinearGradient(0,area.top,0,area.bottom);g.addColorStop(0,cssVar('--series-1')+'42');g.addColorStop(1,cssVar('--series-1')+'03');return g;};
        cfg.data.datasets.push({...a,label:'CWL',data:rows.map(r=>r.cwl),borderColor:color,pointBackgroundColor:color,backgroundColor:ctx=>{const {chart}=ctx,area=chart.chartArea;if(!area)return color+'22';const g=chart.ctx.createLinearGradient(0,area.top,0,area.bottom);g.addColorStop(0,color+'40');g.addColorStop(1,color+'03');return g;}});
        chart(root.querySelector('canvas'),cfg);
    }
    root.querySelector('[data-period]').value=String(days);
    root.querySelector('[data-period]').addEventListener('change',e=>{days=Number(e.target.value);remembered.days=days;draw();});
    root.querySelectorAll('[data-metric]').forEach(b=>b.addEventListener('click',()=>{metric=b.dataset.metric;remembered.metric=metric;root.querySelectorAll('[data-metric]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw();}));
    draw();
}
