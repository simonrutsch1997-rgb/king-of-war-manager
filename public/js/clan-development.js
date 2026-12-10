import {time} from './overview-management.js';
const DAY=86400000;
const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
const finite=Number.isFinite;
export function developmentPeriods({days=30,now=Date.now(),cw=[],cwl=[],raids=[],games=[],daily=[],scores=[],events=[],trackingSince=null}={}){
    const end=Math.floor(now/DAY)*DAY+DAY;
    const window=(start,finish)=>{
        const within=t=>finite(t)&&t>=start&&t<finish&&t<=now;
        const rate=(rows,date,key)=>{
            const values=rows.filter(r=>within(time(r[date]))&&finite(r[key])).map(r=>r[key]);
            return {value:mean(values),count:values.length};
        };
        const snapshots=daily.filter(r=>within(time(r.date))).sort((a,b)=>time(a.date)-time(b.date));
        const first=snapshots[0],last=snapshots.at(-1);
        const snapshot=key=>({value:finite(last?.[key])?last[key]:null,count:snapshots.filter(r=>finite(r[key])).length,date:last?.date});
        const tracked=finite(time(trackingSince))&&time(trackingSince)<=start;
        const changes=events.filter(r=>within(time(r.date)));
        const complete=tracked&&snapshots.length===days;
        const scoreRows=scores.filter(r=>within(time(r.date))&&finite(r.score)&&r.rated>0).sort((a,b)=>time(a.date)-time(b.date));
        const scoreLast=scoreRows.at(-1);
        const rushLast=snapshots.filter(r=>r.rush_known>0).at(-1);
        const cgRows=games.filter(r=>within(time(r.end))&&r.participation?.known>0);
        const cg={value:mean(cgRows.map(r=>r.participation.rate)),count:cgRows.length,known:cgRows.reduce((n,r)=>n+r.participation.known,0),total:cgRows.reduce((n,r)=>n+r.participation.total,0)};
        return {start,finish,snapshots:snapshots.length,cw:rate(cw,'endTime','rate'),cwl:rate(cwl,'endTime','rate'),raid:rate(raids,'startTime','participationRate'),cg,
            members:snapshot('member_count'),th:snapshot('avg_th'),league:{value:last?.league||null,date:last?.date,count:snapshots.filter(r=>r.league).length},
            joins:{value:complete?changes.filter(r=>r.type==='join').length:null,count:snapshots.length},
            leaves:{value:complete?changes.filter(r=>r.type==='leave').length:null,count:snapshots.length},
            growth:{value:complete&&finite(first?.member_count)&&finite(last?.member_count)?last.member_count-first.member_count:null,count:snapshots.length},
            score:{value:scoreLast?.score??null,count:scoreRows.length,date:scoreLast?.date,rated:scoreLast?.rated,total:scoreLast?.total,coverage:scoreLast?.coverage,revision:scoreLast?.revision},rush:{value:rushLast?rushLast.rush_count/rushLast.rush_known:null,count:rushLast?.rush_known||0,total:rushLast?.member_count||0,date:rushLast?.date}};
    };
    return {current:window(end-days*DAY,end),previous:window(end-2*days*DAY,end-days*DAY)};
}
