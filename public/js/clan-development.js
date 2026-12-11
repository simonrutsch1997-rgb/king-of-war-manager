import {time} from './overview-management.js';
const DAY=86400000;
const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
const finite=Number.isFinite;
// The latest roster/profile reading is a dated observation, never a substitute
// for an older comparison period. Keep each field's last valid observation.
export function developmentDaily(history=[],enrichment=[],clan=null,profiles={}){
    const rows=new Map(history.map(r=>[r.date,{...r}]));
    for(const r of enrichment)rows.set(r.date,{...rows.get(r.date),...r});
    const date=clan?.snapshotDate, roster=clan?.memberList;
    if(date&&Array.isArray(roster)&&roster.length&&roster.length===clan.members){
        const valid=roster.every(m=>finite(m.townHallLevel)&&m.townHallLevel>0);
        const rated=roster.filter(m=>finite(profiles[m.tag]?.score)&&profiles[m.tag].th===m.townHallLevel);
        rows.set(date,{...rows.get(date),date,member_count:roster.length,
            ...(valid?{avg_th:mean(roster.map(m=>m.townHallLevel))}:{}),
            ...(clan.warLeague?.name?{league:clan.warLeague.name}:{}),
            ...(rated.length?{rush_known:rated.length,rush_count:rated.filter(m=>profiles[m.tag].score<85).length}:{})});
    }
    return [...rows.values()];
}
export function developmentPeriods({days=30,now=Date.now(),cw=[],cwl=[],raids=[],games=[],daily=[],scores=[],events=[],trackingSince=null,leagueHistory=[]}={}){
    const end=Math.floor(now/DAY)*DAY+DAY;
    const window=(start,finish,isCurrent=false)=>{
        const within=t=>finite(t)&&t>=start&&t<finish&&t<=now;
        const rate=(rows,date,key)=>{
            const values=rows.filter(r=>within(time(r[date]))&&finite(r[key])).map(r=>r[key]);
            return {value:mean(values),count:values.length};
        };
        const snapshots=daily.filter(r=>within(time(r.date))).sort((a,b)=>time(a.date)-time(b.date));
        const first=snapshots[0],last=snapshots.at(-1);
        const snapshot=key=>{const valid=snapshots.filter(r=>finite(r[key])),latest=valid.at(-1);return {value:latest?.[key]??null,count:valid.length,date:latest?.date};};
        const leagueRows=snapshots.filter(r=>r.league),leagueLast=leagueRows.at(-1);
        // Season outcomes are month-granular evidence, not daily snapshots.
        // Fall back to the latest confirmed season intersecting this window;
        // never imply an exact promotion date or inflate daily coverage.
        const season=leagueHistory.filter(r=>{
            const t=time(r.season+'-01');
            if(!finite(t)||!r.resultLeague?.name)return false;
            const next=new Date(t);next.setUTCMonth(next.getUTCMonth()+1);
            return t<finish&&t<=now&&+next>start;
        }).sort((a,b)=>b.season.localeCompare(a.season))[0];
        const league=leagueLast?{value:leagueLast.league,date:leagueLast.date,count:leagueRows.length}:
            season?{value:season.resultLeague.name,season:season.season,count:0,source:season.source||'admin-confirmed'}:{value:null,count:0};
        const tracked=finite(time(trackingSince))&&time(trackingSince)<=start;
        const changes=events.filter(r=>within(time(r.date)));
        const complete=tracked&&snapshots.length===days;
        const scoreRows=scores.filter(r=>(isCurrent||!r.live)&&within(time(r.date))&&finite(r.score)&&r.rated>0).sort((a,b)=>time(a.date)-time(b.date));
        const scoreLast=scoreRows.at(-1);
        const rushLast=snapshots.filter(r=>r.rush_known>0).at(-1);
        const cgRows=games.filter(r=>within(time(r.end))&&r.participation?.known>0);
        const cg={value:mean(cgRows.map(r=>r.participation.rate)),count:cgRows.length,known:cgRows.reduce((n,r)=>n+r.participation.known,0),total:cgRows.reduce((n,r)=>n+r.participation.total,0)};
        return {start,finish,snapshots:snapshots.length,cw:rate(cw,'endTime','rate'),cwl:rate(cwl,'endTime','rate'),raid:rate(raids,'endTime','cohortAttackUsage'),cg,
            members:snapshot('member_count'),th:snapshot('avg_th'),league,
            joins:{value:complete||isCurrent&&snapshots.length>1?changes.filter(r=>r.type==='join').length:null,count:snapshots.length,partial:!complete},
            leaves:{value:complete||isCurrent&&snapshots.length>1?changes.filter(r=>r.type==='leave').length:null,count:snapshots.length,partial:!complete},
            growth:{value:complete&&finite(first?.member_count)&&finite(last?.member_count)?last.member_count-first.member_count:null,count:snapshots.length},
            score:{value:scoreLast?.score??null,count:scoreRows.length,date:scoreLast?.date,rated:scoreLast?.rated,total:scoreLast?.total,coverage:scoreLast?.coverage,revision:scoreLast?.revision,modelRevision:scoreLast?.modelRevision??1,live:scoreLast?.live===true},rush:{value:rushLast?rushLast.rush_count/rushLast.rush_known:null,count:rushLast?.rush_known||0,total:rushLast?.member_count||0,date:rushLast?.date}};
    };
    return {current:window(end-days*DAY,end,true),previous:window(end-2*days*DAY,end-days*DAY)};
}
