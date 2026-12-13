import {inlineMetrics} from './analysisDetails.js';
import {analyticalStatCardHtml} from './playerCard.js';
import {clanIdentityHtml} from './clanCard.js';
import {uiText} from '../i18n.js';
import {t as tr} from '../i18n.js';
import {esc,num,fmtDate,leagueName,assetUrl,BLANK_IMG} from '../util.js';
import {seg,bindToggle,compactKpi} from '../ui.js';
import {categoryLabels,clanHref,offenseScoreColor} from '../scouting.js';
import {distributionForTH,rankedTier,comparisonTier,visibleLeagueRows} from '../league-reference.js';
import {leagueAssets} from '../league-assets.js';
const DAY=86400000;
const metric=(n,unit='',digits=1)=>Number.isFinite(n)?num(n,digits)+unit:'—';
const pct=n=>metric(n,'%');
const date=t=>fmtDate(new Date(t));
const title=(s)=>esc(tr(s));
const bar=(n,max=100,color='var(--series-1)')=>`<div class="ps-bar" role="img" aria-label="${esc(metric(n))}"><i style="width:${Number.isFinite(n)?Math.max(0,Math.min(100,n/max*100)):0}%;background:${color}"></i></div>`;
const usageBar=n=>`<div class="ps-bar ${Number.isFinite(n)&&n<100?'ps-missed':''}" role="img" aria-label="${esc(pct(n))}"><i style="width:${Number.isFinite(n)?Math.max(0,Math.min(100,n)):0}%;background:var(--good)"></i></div>`;
const note=s=>`<p class="note">${esc(s)}</p>`;
const legend=(color,label)=>`<span class="ps-legend"><i style="background:${color}"></i>${esc(label)}</span>`;
const good='var(--good)',neutral='var(--muted)',warn='var(--warn)',bad='var(--bad)';
export function renderWarSummary(root,summary,source={}){
    const {formats,matchups}=summary;
    root.innerHTML=`<div class="grid-2"><section class="card ps-card"><h2 class="card-title">${tr('Historical war performance')}</h2><p class="card-sub">${tr('All recorded clans · completed CW and CWL · all time')}</p>
        <div class="ps-pair">${formats.map(r=>`<div><b>${r.kind}</b><strong class="ps-number">${pct(r.rate)}</strong><span class="note">${tr('Attack rate')}</span>${usageBar(r.rate)}<div class="ps-meta"><span>${r.available?r.used+'/'+r.available:'—'} ${tr('Attacks')}</span><span class="${r.missed>0?'down':''}">${r.missed==null?'—':r.missed} ${tr('Missed attacks')}</span></div></div>`).join('')}</div>
        <div class="ps-key">${legend(good,'CW')}${legend(neutral,'CWL')}</div>
        ${[['stars','Avg stars',3,' ★',2],['destruction','Avg destruction',100,'%',1],['triple','Three-star rate',100,'%',1]].map(([k,label,max,unit,digits])=>`<div class="ps-metric"><b>${tr(label)}</b>${formats.map((r,i)=>`<div class="ps-bar-row">${bar(r[k],max,i?neutral:good)}<span>${metric(r[k],unit,digits)}</span></div>`).join('')}</div>`).join('')}
        ${note(formats.map(r=>r.kind+': '+tr('{0} attacks',r.n)).join(' · '))}${note(tr('Attack rate and missed attacks use only recorded wars with known attack limits.'))}${note(tr('Source: own war records and ClashKing (Creator Code: ClashKing).'))}
        ${source.unavailable||source.stale||source.failed||source.truncated?note(tr('Archive only partially refreshed.')):''}</section>
        <section class="card ps-card"><h2 class="card-title">${tr('Historical TH matchups')}</h2><div class="row-wrap">${seg('ps-war',tr('War type'),['CW','CWL'].map(v=>({value:v,label:v})),'CW')}${seg('ps-metric',tr('Metric'),[{value:'stars',label:tr('Avg stars')},{value:'triple',label:tr('Three-star rate')},{value:'destruction',label:tr('Destruction')}],'stars')}</div><div id="ps-matchups"></div>${note(tr('Historical attacker and target TH, not current TH.'))}</section></div>`;
    let kind='CW',key='stars';
    const draw=()=>{const rows=matchups.filter(r=>r.kind===kind);root.querySelector('#ps-matchups').innerHTML=rows.length?rows.map(r=>`<div class="ps-metric"><div class="ps-meta"><b>${r.gap===0?tr('Same TH'):'TH '+(r.gap>0?'+':'')+r.gap}</b><span class="note">${tr('{0} attacks',r.n)}</span><b>${metric(r[key],key==='stars'?' ★':'%',key==='stars'?2:1)}</b></div>${bar(r[key],key==='stars'?3:100,r.gap===0?good:neutral)}</div>`).join(''):note(tr('No data'));};
    bindToggle(root,'ps-war',v=>{kind=v;draw();});bindToggle(root,'ps-metric',v=>{key=v;draw();});draw();
}
function gauge(n,label,offense=false){
    const known=Number.isFinite(n),v=known?Math.min(100,Math.max(0,n)):0;
    return `<div class="ps-gauge"><svg viewBox="0 0 120 76" role="img" aria-label="${esc(label+' '+metric(n,'%'))}"><path d="M12 64 A48 48 0 0 1 108 64" fill="none" stroke="var(--surface-3)" stroke-width="9" stroke-linecap="round"/><path d="M12 64 A48 48 0 0 1 108 64" fill="none" stroke="${offense?offenseScoreColor(n):known?(v>=95?good:warn):neutral}" stroke-width="9" pathLength="100" stroke-dasharray="${v} 100"/><text x="60" y="56" text-anchor="middle" fill="currentColor" font-size="24" font-weight="600">${metric(n,'%',0)}</text></svg><b>${esc(label)}</b></div>`;
}
export function renderAccountSummary(root,profile,village){
    const v=village?.snapshots?.[0]?.progress;
    root.innerHTML=`<h2 class="card-title">${tr('Account quality')}</h2><div class="ps-pair">${[[profile,tr('Offense')],[v,tr('Village progress')]].map(([p,label])=>`<div class="card"><span class="note">${label}</span><h2>${metric(p?.score,'%',0)}</h2>${bar(p?.score,100,neutral)}<span class="note">${tr('Reference: previous TH {0}',p?.target??'—')}</span></div>`).join('')}</div>
        ${[[profile,categoryLabels],[v,{defenses:'Defenses',buildings:'Buildings',walls:'Walls',traps:'Traps'}]].map(([p,labels])=>`<div class="ps-category-group">${Object.entries(labels).map(([k,l])=>{const n=p?.categories?.[k]?.score;return `<div class="ps-category"><span>${tr(l)}</span>${bar(n,100,labels===categoryLabels?offenseScoreColor(n):Number.isFinite(n)?n>=95?good:n>=80?neutral:warn:neutral)}<b>${metric(n,'%',0)}</b></div>`;}).join('')}</div>`).join('')}
        ${note(tr('Scores use the previous TH reference, not completion of the current TH.'))}${!v?note(tr('No village exports yet. A snapshot is saved on each member sign-in.')):note(tr('Self-reported village data; not verified by Supercell.'))}`;
}
function leagueLabel(id,name,catalog){
    const known=catalog?.get(id)?.name||name;
    return known&&!/^(?:tier |liga |league )?\d+$/i.test(known)?leagueName(known):leagueAssets.get(id)?.name||(comparisonTier(id)?tr('League {0}',id-105000000):tr('Unranked'));
}
function leagueIcon(id,catalog){
    const live=assetUrl(catalog?.get(id)?.icon),fallback=assetUrl(leagueAssets.get(id)?.icon);
    return live!==BLANK_IMG?live:fallback!==BLANK_IMG?fallback:'';
}
function leagueMark(id,name,catalog){
    const icon=leagueIcon(id,catalog),label=leagueLabel(id,name,catalog);
    return `<span class="ps-league-mark"><span class="ps-league-icon">${icon?`<img src="${esc(icon)}" alt="" loading="lazy">`:''}</span><span>${esc(label)}</span></span>`;
}
export function topShareLabel(d){
    if(!d||!Number.isFinite(d.top)||d.top<=0)return '—';
    if(d.top<.1)return '<'+num(.1,1)+'%';
    return pct(Math.min(100,Math.ceil((d.top-1e-10)*10)/10));
}
function distributionSvg(d,id,catalog){
    const rows=visibleLeagueRows(d.rows);
    if(!rows.length)return '';
    const W=720,L=46,R=12,T=16,B=150,plot=W-L-R,step=plot/rows.length;
    const maxShare=Math.max(...rows.map(r=>r.n/d.total*100),.01);
    const scale=Math.pow(10,Math.floor(Math.log10(maxShare))),ceiling=Math.min(100,Math.ceil(maxShare/scale)*scale);
    const x=i=>L+(i+.5)*step,y=p=>B-p/ceiling*(B-T);
    const groups=[];
    rows.forEach((r,i)=>{
        const key=Math.floor((r.id-105000001)/3),last=groups.at(-1);
        if(last?.key===key)last.items.push({r,i});else groups.push({key,items:[{r,i}]});
    });
    const grid=[0,.5,1].map(f=>{const p=ceiling*f,yy=y(p);return `<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" class="ps-league-gridline"/><text x="${L-8}" y="${yy+4}" text-anchor="end" class="ps-league-axis">${num(p,p%1?1:0)}%</text>`;}).join('');
    const bars=rows.map((r,i)=>{
        const yy=y(r.n/d.total*100),cx=x(i),w=Math.max(2,step*.76),current=r.id===id,median=r.id===d.median;
        return `<g><title>${esc(leagueLabel(r.id,r.name,catalog))}: ${num(r.n)} · ${pct(r.n/d.total*100)}</title><rect x="${cx-w/2}" y="${yy}" width="${w}" height="${Math.max(0,B-yy)}" rx="1.5" class="ps-league-bar${current?' is-current':median?' is-median':''}"/>${median?`<line x1="${cx}" x2="${cx}" y1="${T}" y2="${B}" class="ps-league-median-line"/>`:''}${current?`<path d="M${cx-5} ${Math.max(T,yy-9)}h10l-5 6z" fill="${good}"/>`:''}</g>`;
    }).join('');
    const axis=groups.map(({items})=>{
        const first=items[0],last=items.at(-1),middle=items[Math.floor(items.length/2)],cx=(x(first.i)+x(last.i))/2,icon=leagueIcon(middle.r.id,catalog);
        const roman=['III','II','I'];
        const label=first.r.id>=105000034?(first.r.id===last.r.id?roman[first.r.id-105000034]:roman[first.r.id-105000034]+'–'+roman[last.r.id-105000034]):first.r.id===last.r.id?String(first.r.id-105000000):(first.r.id-105000000)+'–'+(last.r.id-105000000);
        return `<g><title>${esc(items.map(({r})=>leagueLabel(r.id,r.name,catalog)).join(' / '))}</title>${icon?`<image href="${esc(icon)}" x="${cx-15}" y="159" width="30" height="30"/>`:''}<text x="${cx}" y="204" text-anchor="middle" class="ps-league-axis">${esc(label)}</text></g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} 214" role="img" aria-label="${title('League distribution')}" class="ps-league-distribution">${grid}${bars}${axis}</svg>`;
}
function leagueDetails(d,id,catalog){
    const rows=visibleLeagueRows(d.rows);
    return `<details class="ps-league-details"><summary>${tr('{0} displayed league tiers',rows.length)}</summary><div class="ps-league-tier-list">${rows.map(r=>`<div class="ps-league-tier${r.id===id?' is-current':''}${r.id===d.median?' is-median':''}">${leagueMark(r.id,r.name,catalog)}<b>${pct(r.n/d.total*100)}</b></div>`).join('')}</div></details>`;
}
function leagueComparisonHtml(reference,d,id,name,th,catalog,isCurrent){
    if(!d)return note(reference===undefined?tr('Loading…'):!isCurrent||!comparisonTier(id)?tr('Ranked comparison not available for this league.'):tr('League distribution incomplete or unavailable.'));
    const medianName=d.rows.find(r=>r.id===d.median)?.name,sourceDate=Date.parse(reference.importedAt||reference.fetchedAt);
    return `<div class="ps-league-chart"><div class="ps-league-chart-head"><h3 class="ps-subtitle">${tr('League distribution')}</h3><span class="note">${tr('Share of TH {0}',esc(th))}</span></div>${distributionSvg(d,id,catalog)}<div class="ps-league-key"><div><span class="ps-league-key-dot is-current"></span><span class="note">${tr('Player')}</span>${leagueMark(id,name,catalog)}</div><div><span class="ps-league-key-dot is-median"></span><span class="note">${tr('Median')}</span>${leagueMark(d.median,medianName,catalog)}</div></div><p class="note">${esc(tr('Top share includes players in the same or higher league.'))}</p>${!visibleLeagueRows(d.rows).some(r=>r.id===id)?note(tr('Current league is outside the observed range for this TH.')):''}${leagueDetails(d,id,catalog)}</div>${reference.source==='clashspot'&&Number.isFinite(sourceDate)?note(tr(reference.manual?'Last HTML import: {0}':'Last successful retrieval: {0}',date(sourceDate))):reference.demo||reference.source==='clashspot'?'':Number.isFinite(Number(reference.season))?note(tr('Reference tournament: {0}',date(Number(reference.season)*1000))):''}`;
}
function leagueHeroHtml(d,id,name,th,catalog,isCurrent){
    const top=topShareLabel(d);
    return `<div class="ps-league-hero"><div class="ps-league-current"><span class="note">${tr(isCurrent?'Current league':'Last observation')}</span><strong>${id||name?leagueMark(id,name,catalog):'—'}</strong><span class="note">TH ${esc(th??'—')}</span></div><div class="ps-league-rank"><span class="note">${tr('Rank within TH {0}',esc(th??'—'))}</span><strong class="${d&&d.top>0&&d.top<=25?'up':''}">${top==='—'?'—':esc(tr('Top {0}',top))}</strong><span class="note">${d?tr('{0} ranked players',num(d.total)):tr('Same TH')}</span></div></div>`;
}
export function renderLeagueRankKpi(root,{reference,current,th,isCurrent=true,catalog=new Map()}){
    if(!root)return;
    const d=isCurrent?distributionForTH(reference,th,current?.id):null;
    const top=topShareLabel(d);
    root.innerHTML=compactKpi(tr('Rank within TH {0}',esc(th??'—')),top==='—'?'—':esc(tr('Top {0}',top)),d?tr('{0} ranked players',num(d.total)):reference===undefined?tr('Loading…'):tr('Ranked comparison not available for this league.'),'',{className:'player-league-rank-copy',valueClass:'player-league-rank-value'+(d&&d.top>0&&d.top<=25?' up':'')})+compactKpi(tr(isCurrent?'Current league':'Last observation'),current?.id||current?.name?leagueMark(current.id,current.name,catalog):'—','','',{className:'player-league-rank-current'});
}
function trendSvg(rows,catalog){
    if(!rows.length)return note(tr('No data'));
    const low=Math.min(...rows.map(r=>r.id)),high=Math.max(...rows.map(r=>r.id)),spanTier=Math.max(high-low,1),start=Number(rows[0].season),end=Number(rows.at(-1).season),span=Math.max(end-start,604800);
    const x=r=>100+(Number(r.season)-start)/span*230,y=r=>88-(r.id-low)/spanTier*64;
    const axis=[...new Set([low,high])];
    return `<svg viewBox="0 0 350 113" role="img" aria-label="${title('League history')}">${axis.map(id=>{const r=rows.find(r=>r.id===id),icon=leagueIcon(id,catalog),yy=y({id});return `<g><title>${esc(leagueLabel(id,r?.name,catalog))}</title>${icon?`<image href="${esc(icon)}" x="0" y="${yy-9}" width="17" height="17"/>`:''}<text x="94" y="${yy+3}" text-anchor="end" font-size="8" fill="currentColor">${esc(leagueLabel(id,r?.name,catalog))}</text></g>`;}).join('')}${rows.map((r,i)=>`${i&&Number(r.season)-Number(rows[i-1].season)<=8*86400?`<line x1="${x(rows[i-1])}" y1="${y(rows[i-1])}" x2="${x(r)}" y2="${y(r)}" stroke="${good}" stroke-width="2"/>`:''}<circle cx="${x(r)}" cy="${y(r)}" r="3.5" fill="${good}"><title>${esc(date(Number(r.season)*1000)+' · '+leagueLabel(r.id,r.name,catalog)+' · TH '+r.th)}</title></circle>`).join('')}<text x="100" y="108" font-size="9" fill="currentColor">${esc(date(start*1000))}</text>${end!==start?`<text x="330" y="108" text-anchor="end" font-size="9" fill="currentColor">${esc(date(end*1000))}</text>`:''}</svg>`;
}
export function renderLeagueSummary(root,{reference,context,current,th,local=[],isCurrent=true,catalog=new Map()}){
    const id=current?.id,name=current?.name,ranked=context?.ranked?.items||[],rows=ranked.slice(-8),d=isCurrent?distributionForTH(reference,th,id):null;
    const highest=[...ranked,...local.filter(r=>rankedTier(r.league_id)).map(r=>({id:r.league_id,name:r.league_name}))].reduce((best,r)=>!best||r.id>best.id?r:best,null);
    root.innerHTML=`<h2 class="card-title">${tr('League assessment')}</h2>${leagueHeroHtml(d,id,name,th,catalog,isCurrent)}${leagueComparisonHtml(reference,d,id,name,th,catalog,isCurrent)}
        <h3 class="ps-subtitle">${tr('League history')}</h3>${rows.length?trendSvg(rows,catalog):local.length?`<div class="ps-local-leagues">${local.slice(0,8).reverse().map(r=>`<div title="${esc(leagueLabel(r.league_id,r.league_name,catalog)+' · '+r.date)}">${leagueMark(r.league_id,r.league_name,catalog)}<small>${esc(r.date)}</small></div>`).join('')}</div>${note(tr('Observed ranked tiers in our clan snapshots; gaps are not inferred.'))}`:note(tr('No data'))}
        ${highest?`<div class="ps-pair"><div><span class="note">${tr('Highest recorded league')}</span><b>${leagueMark(highest.id,highest.name,catalog)}</b></div>${rows.length?`<div><span class="note">${tr('Change across displayed tournaments')}</span><b>${rows.at(-1).id-rows[0].id>0?'+':''}${rows.at(-1).id-rows[0].id}</b></div>`:''}</div>`:''}
        ${reference?.source==='clashspot'?note(tr('Source: ClashSpot · tracked players active in the last 45 days with a league, not all accounts.')):reference?.demo?note(tr('Simulated league distribution')):note(tr('Source: ClashKing · recorded Ranked players, not all accounts.'))}${reference?.reason?note(tr('League reference: {0}',tr(reference.reason))):''}${reference?.manual&&reference?.stale?note(tr('League reference older than 7 days; import a new file.')):''}${reference?.demo||context?.demo?note(tr('Demo: no external calls.')):''}${(!reference?.manual&&reference?.stale)||context?.ranked?.stale?note(tr('Archive only partially refreshed.')):''}`;
}
export function clanIntervals(events=[],current,now=Date.now()){
    const from=now-365*DAY,rows=[];let active=null;
    const close=(end)=>{if(active&&end>active.start&&end>from)rows.push({...active,end,start:Math.max(active.start,from)});active=null;};
    for(const e of [...events].sort((a,b)=>a.date.localeCompare(b.date)||(a.type===b.type?0:a.type==='leave'?-1:1))){
        const t=Date.parse(e.date);if(!Number.isFinite(t)||t>now)continue;
        if(e.type==='join'){if(active?.tag===e.tag)continue;/* unmatched interval is unknown, not inferred */active={tag:e.tag,name:e.name,start:t};}
        else if(e.type==='leave'&&active?.tag===e.tag)close(t);
    }
    if(active&&active.tag===current?.tag)close(now);
    if(current?.tag&&Number.isFinite(Date.parse(current.joined))&&!rows.some(r=>r.tag===current.tag&&r.end===now)){
        const start=Math.max(from,Date.parse(current.joined));if(start<now&&!rows.some(r=>r.end>start))rows.push({tag:current.tag,name:current.name,start,end:now});
    }
    return rows.sort((a,b)=>a.start-b.start);
}
function warClanCard(r){
    const rows=[];
    if(r.n>0&&Number.isFinite(r.stars)){
        rows.push([tr('Stars'),num(r.stars)]);
        if(r.n>1)rows.push([uiText('Ø Sterne'),num(r.stars/r.n,2)]);
    }
    return analyticalStatCardHtml({
        identityHtml:clanIdentityHtml(r,{variant:'compact',href:clanHref(r.tag)}),
        metrics:[{label:uiText('Kriege'),value:num(r.nWars)},{label:uiText('Angriffe'),value:num(r.n)}],
        footerHtml:esc(date(r.first)+' – '+date(r.last)),
        detailHtml:inlineMetrics(rows)
    });
}

export function renderClanSummary(root,context,current,warClans=[]){
    const now=Date.now(),from=now-365*DAY,rows=clanIntervals(context?.clans?.items,current,now),colors=[neutral,'var(--series-2)','var(--series-1)','var(--series-3)'];
    const color=(r,i)=>r.tag===current?.tag?good:colors[i%colors.length];
    root.innerHTML=`<h2 class="card-title">${tr('Clan history')}</h2><p class="card-sub">${tr('Last 12 months · observed join and leave events')}</p>
        ${rows.length?`<div class="ps-timeline">${rows.map((r,i)=>`<i style="left:${100*(r.start-from)/(365*DAY)}%;width:${100*(r.end-r.start)/(365*DAY)}%;background:${color(r,i)}" title="${esc(r.name+' · '+date(r.start)+' – '+date(r.end))}"></i>`).join('')}</div><div class="ps-meta"><span>${esc(date(from))}</span><span>${esc(date(now))}</span></div>${rows.map((r,i)=>({...r,color:color(r,i)})).reverse().slice(0,5).map(r=>`<div class="ps-clan"><i style="background:${r.color}"></i><div><a class="player-link" href="${clanHref(r.tag)}">${esc(r.name)}</a><small>${esc(date(r.start)+' – '+date(r.end))}</small></div><b>${tr('{0} days',Math.floor((r.end-r.start)/DAY))}</b></div>`).join('')}`:note(tr('No confirmed membership intervals.'))}
        ${rows.length>5?`<details class="ps-disclosure"><summary>${tr('All recorded clans')}</summary>${rows.slice(0,-5).reverse().map(r=>`<div class="ps-clan"><div><a class="player-link" href="${clanHref(r.tag)}">${esc(r.name)}</a><small>${esc(date(r.start)+' – '+date(r.end))}</small></div><b>${tr('{0} days',Math.floor((r.end-r.start)/DAY))}</b></div>`).join('')}</details>`:''}
        ${note(tr('Gaps are unknown; war appearances do not establish membership dates.'))}
        ${warClans.length?`<details class="ps-disclosure"><summary>${tr('Clans in recorded wars')}</summary><div class="war-clan-grid">${warClans.map(warClanCard).join('')}</div></details>`:''}
        ${context?.demo?note(tr('Demo: no external calls.')):''}${context?.clans?.truncated||context?.clans?.stale||context?.clans?.unavailable?note(tr('Archive only partially refreshed.')):''}`;
}

export function renderCompactLeagueComparison(root,{reference,current,th,isCurrent=true,catalog=new Map()}={}){
    if(!root)return;
    const d=isCurrent?distributionForTH(reference,th,current?.id):null;
    root.innerHTML=`<div class="card-head"><h2 class="card-title">${uiText("Ligavergleich")}</h2><button class="btn" type="button" data-overview-tab="history">Details</button></div>${d?distributionSvg(d,current.id,catalog):note(tr('Ranked comparison not available for this league.'))}${d?note(tr('Share of TH {0}',th)+' · '+tr('Top {0}',topShareLabel(d))):''}`;
}
