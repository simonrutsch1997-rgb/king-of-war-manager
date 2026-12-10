/** Aggregate only observed, deduplicated archive records. No missing attack is inferred. */
const valid=a=>Number.isInteger(a.stars)&&a.stars>=0&&a.stars<=3&&Number.isFinite(a.destruction)&&a.destruction>=0&&a.destruction<=100;
const count=n=>Number.isInteger(n)&&n>=0;
function metrics(rows){
    const n=rows.length;
    return {n,stars:n?rows.reduce((s,a)=>s+a.stars,0)/n:null,destruction:n?rows.reduce((s,a)=>s+a.destruction,0)/n:null,triple:n?100*rows.filter(a=>a.stars===3).length/n:null};
}
export function historySummary(attacks=[],appearances=[]){
    const formats=[],matchups=[];
    for(const kind of ['CW','CWL']){
        const rows=attacks.filter(a=>a.kind===kind&&valid(a));
        const wars=appearances.filter(w=>w.kind===kind);
        const known=wars.filter(w=>count(w.used)&&count(w.available)&&w.available>0&&w.used<=w.available);
        const used=known.reduce((s,w)=>s+w.used,0),available=known.reduce((s,w)=>s+w.available,0);
        formats.push({kind,...metrics(rows),wars:wars.length,known:known.length,used,available,rate:available?100*used/available:null,missed:available?available-used:null});
        const gaps=new Map();
        for(const a of rows){if(!Number.isInteger(a.th)||!Number.isInteger(a.target)||a.th<1||a.target<1)continue;const gap=a.target-a.th;const list=gaps.get(gap)||[];list.push(a);gaps.set(gap,list);}
        for(const [gap,list] of [...gaps].sort((a,b)=>a[0]-b[0]))matchups.push({kind,gap,...metrics(list)});
    }
    return {formats,matchups};
}
/** Modern ranked tiers only, never infer a tier from trophies or legacy leagues. */
export function leagueHistory(daily=[]){
    const rows=[];
    for(const d of [...daily].sort((a,b)=>a.date.localeCompare(b.date))){
        if(!Number.isInteger(d.league_id)||d.league_id<=0||typeof d.league_name!=='string'||!d.league_name.trim())continue;
        const previous=rows.at(-1);
        if(!previous||previous.league_id!==d.league_id||previous.th!==d.town_hall||Date.parse(d.date)-Date.parse(previous.last)!==86400000)rows.push({date:d.date,last:d.date,league_id:d.league_id,league_name:d.league_name,th:d.town_hall});
        else previous.last=d.date;
    }
    return rows.reverse();
}
