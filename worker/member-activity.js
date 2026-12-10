/** Daily snapshots are evidence of changes, not login/online telemetry. */
const DAY=86400000;
const dayMs=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)?Date.parse(d+'T00:00:00Z'):NaN;
const valid=n=>Number.isSafeInteger(n)&&n>=0;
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
    const detailed=(await db.prepare('SELECT tag,fetched_at,continuous_since,last_evidence FROM player_activity_evidence').all()).results;
    const byTag=new Map(detailed.map(r=>[r.tag,r]));
    return {members:Object.fromEntries([...groups].map(([tag,rows])=>{const snapshot=snapshotActivity(rows,now),detail=byTag.get(tag);return [tag,{...snapshot,detail:detail?{since:detail.continuous_since,through:detail.fetched_at,lastEvidence:detail.last_evidence}:null}];}))};
}

// Reuse the official player reads already performed for Clan Games. Only
// monotonic/increasing gameplay counters are evidence; defenses and received
// donations are deliberately excluded. No extra Supercell API requests.
const achievementNames=new Set(['Gold Grab','Elixir Escapade','Heroic Heist','Conqueror','War Hero','Games Champion','Aggressive Capitalism','Most Valuable Clanmate','Friend in Need','Champion Builder','Builder Hall','Nice and Tidy']);
export function playerCounters(p){
    const data={};
    for(const k of ['attackWins','warStars','donations','expLevel','townHallLevel','builderHallLevel','clanCapitalContributions'])if(valid(p[k]))data[k]=p[k];
    for(const a of p.achievements||[])if(achievementNames.has(a.name)&&valid(a.value))data['achievement:'+a.name]=a.value;
    return data;
}
const MAX_PLAYER_GAP=12*3600000;
export function nextPlayerEvidence(previous,p,at){
    const data=playerCounters(p),t=Date.parse(at),before=Date.parse(previous?.fetched_at);
    if(!Number.isFinite(t)||!Object.keys(data).length||Number.isFinite(before)&&t<=before)return null;
    let old={};
    try{old=previous?JSON.parse(previous.data)||{}:{}}catch{}
    const core=['attackWins','warStars','expLevel','achievement:Gold Grab','achievement:Elixir Escapade'];
    const comparable=core.every(k=>valid(data[k])&&valid(old[k]))&&core.filter(k=>k!=='attackWins').every(k=>data[k]>=old[k]);
    const continuous=Number.isFinite(before)&&t-before<=MAX_PLAYER_GAP&&comparable;
    const changed=Object.keys(data).some(k=>valid(old[k])&&data[k]>old[k]);
    return {data:JSON.stringify(data),fetched_at:at,continuous_since:continuous?previous.continuous_since:at,last_evidence:changed?at:previous?.last_evidence??null};
}
export async function playerActivityStatements(db,profiles,at){
    const {results}=await db.prepare('SELECT tag,data,fetched_at,continuous_since,last_evidence FROM player_activity_evidence').all();
    const previous=new Map(results.map(r=>[r.tag,r]));
    return profiles.flatMap(p=>{
        const next=nextPlayerEvidence(previous.get(p.tag),p,at);
        if(!next)return [];
        return [db.prepare(`INSERT INTO player_activity_evidence(tag,data,fetched_at,continuous_since,last_evidence) VALUES(?,?,?,?,?)
            ON CONFLICT(tag) DO UPDATE SET data=excluded.data,fetched_at=excluded.fetched_at,continuous_since=excluded.continuous_since,last_evidence=excluded.last_evidence
            WHERE excluded.fetched_at>player_activity_evidence.fetched_at`).bind(p.tag,next.data,next.fetched_at,next.continuous_since,next.last_evidence)];
    });
}
