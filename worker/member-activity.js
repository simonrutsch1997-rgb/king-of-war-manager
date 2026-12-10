/** Daily snapshots are evidence of changes, not login/online telemetry. */
const DAY=86400000;
const dayMs=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)?Date.parse(d+'T00:00:00Z'):NaN;
const valid=n=>Number.isFinite(n)&&n>=0;
const fields=['town_hall','exp_level','donations','attack_wins','war_stars'];
const observedAt=r=>{const t=Date.parse(r.updated_at);return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===r.date?t:NaN;};
export function snapshotActivity(rows,now=Date.now()){
    const sorted=[...rows].filter(r=>Number.isFinite(dayMs(r.date))).sort((a,b)=>a.date.localeCompare(b.date));
    const last=sorted.at(-1);
    if(!last)return null;
    const through=observedAt(last);
    if(!Number.isFinite(through)||through>now||now-through>26*3600000)return null;
    let since=through,lastEvidence=null,days=1;
    for(let i=sorted.length-1;i>0;i--){
        const a=sorted[i-1],b=sorted[i],ta=observedAt(a),tb=observedAt(b);
        if(dayMs(b.date)-dayMs(a.date)!==DAY||!Number.isFinite(ta)||!Number.isFinite(tb)||tb<=ta||tb-ta>48*3600000)break;
        // Core roster counters must exist in both snapshots; optional fields
        // only count if present on both sides.
        if(!['town_hall','exp_level','donations'].every(k=>valid(a[k])&&valid(b[k])))break;
        since=ta;days++;
        if(lastEvidence===null&&fields.some(k=>valid(a[k])&&valid(b[k])&&b[k]>a[k]))lastEvidence=tb;
    }
    return {since:new Date(since).toISOString(),through:new Date(through).toISOString(),lastEvidence:lastEvidence===null?null:new Date(lastEvidence).toISOString(),days};
}
export async function memberActivity(db,now=Date.now()){
    const {results}=await db.prepare(`SELECT m.tag,m.date,m.town_hall,m.exp_level,m.donations,c.updated_at,
        json_extract(m.data,'$.attackWins') AS attack_wins,json_extract(m.data,'$.warStars') AS war_stars
        FROM member_daily m JOIN clan_daily c ON c.date=m.date
        WHERE m.date>=date((SELECT MAX(date) FROM clan_daily),'-14 days')
        AND m.tag IN (SELECT tag FROM member_daily WHERE date=(SELECT MAX(date) FROM clan_daily))
        ORDER BY m.tag,m.date`).all();
    const groups=new Map();
    for(const r of results){const list=groups.get(r.tag)||[];list.push(r);groups.set(r.tag,list);}
    return {members:Object.fromEntries([...groups].map(([tag,rows])=>[tag,snapshotActivity(rows,now)]))};
}
