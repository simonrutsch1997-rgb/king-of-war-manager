/** Pure profile aggregates. Observations, not projected skill or inferred absences. */
import {parseCoc} from './util.js';
import {completeWar} from './matchup-history.js';
const DAY=86400000;
export const dateMs=s=>typeof s==='string'?(/^\d{8}T/.test(s)?+parseCoc(s):Date.parse(s)):NaN;
const day=s=>Number.isFinite(dateMs(s))?new Date(dateMs(s)).toISOString().slice(0,10):null;
const valid=n=>Number.isFinite(n);
const count=n=>Number.isInteger(n)&&n>=0;
const average=(a,key)=>a.length?a.reduce((n,r)=>n+r[key],0)/a.length:null;
const type=w=>w.kind==='cwl'||w.kind==='CWL'?'CWL':'CW';
const th=m=>m?.townhallLevel??m?.townHallLevel;
const key=w=>[w.clan,w.enemy,Math.floor(dateMs(w.date)/60000),w.kind].join('|');
const attackValid=a=>Number.isInteger(a.stars)&&a.stars>=0&&a.stars<=3&&valid(a.destruction)&&a.destruction>=0&&a.destruction<=100;
function localRows(wars,tag){
    const rows=[];
    for(const w of wars){
        if(!completeWar(w))continue;
        const side=[w.clan,w.opponent].find(s=>s.members.some(m=>m.tag===tag));
        if(!side)continue;
        const other=side===w.clan?w.opponent:w.clan, m=side.members.find(m=>m.tag===tag);
        const attacks=(m.attacks||[]).map(a=>({date:w.endTime,clan:side.tag,enemy:other.tag,kind:type(w),th:th(m),target:th(other.members.find(t=>t.tag===a.defenderTag)),stars:a.stars,destruction:a.destructionPercentage,order:a.order,defender:a.defenderTag}));
        const defenses=other.members.flatMap(x=>(x.attacks||[]).filter(a=>a.defenderTag===tag).map(a=>({date:w.endTime,clan:other.tag,enemy:side.tag,kind:type(w),stars:a.stars,destruction:a.destructionPercentage,order:a.order,defender:tag})));
        const used=attacks.length, apm=w.attacksPerMember??(type(w)==='CWL'?1:2);
        rows.push({date:w.endTime,clan:side.tag,enemy:other.tag,kind:type(w),th:th(m),used,available:apm,usageAvailable:side.stars===w.teamSize*3?Math.max(used,1):apm,attacks,defenses,round:w.round,season:w.season});
    }
    return rows;
}
export function profileDashboard(data,{days=90,kind='all',scope='own',now=Date.now()}={}){
    const {tag,clan,daily=[],wars:inputWars=[],archive,raids=[],games,memberDates=[],cgTarget=null}=data;
    const wars=[...new Map(inputWars.map(w=>[w.id??[w.clan?.tag,w.opponent?.tag,w.endTime].join('|'),w])).values()];
    const from=days==='all'?-Infinity:now-Number(days)*DAY;
    const inRange=s=>dateMs(s)>=from&&dateMs(s)<=now;
    const matches=w=>(kind==='all'||w.kind===kind)&&(scope==='all'||w.clan===clan)&&inRange(w.date);
    const local=localRows(wars,tag), merged=new Map();
    for(const w of archive?.appearances||[])if(Number.isFinite(dateMs(w.date)))merged.set(key(w),w);
    for(const w of local)merged.set(key(w),w);
    const appearances=[...merged.values()].filter(matches).sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const attacks=appearances.flatMap(w=>(w.attacks||[]).filter(attackValid).map(a=>({...a,date:w.date,clan:w.clan,kind:w.kind})));
    // Include legacy attack-only records only when no corresponding appearance is known.
    const extra=new Set();
    for(const a of archive?.attacks?.items||[]){
        if(!attackValid(a)||!matches(a)||merged.has(key(a)))continue;
        const k=[key(a),a.order,a.defender,a.stars,a.destruction].join('|');
        if(!extra.has(k)){extra.add(k);attacks.push(a);}
    }
    attacks.sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const known=appearances.filter(w=>count(w.used)&&count(w.available)&&w.available>0&&w.used<=w.available);
    const used=known.reduce((n,w)=>n+w.used,0), available=known.reduce((n,w)=>n+w.available,0);
    const defenses=appearances.flatMap(w=>(w.defenses||[]).filter(attackValid).map(a=>({...a,date:w.date})));
    const stars=[0,0,0,0];for(const a of attacks)stars[a.stars]++;
    const byGap=new Map();
    for(const a of attacks)if(Number.isInteger(a.th)&&Number.isInteger(a.target)){
        const gap=a.target-a.th, list=byGap.get(gap)||[];list.push(a);byGap.set(gap,list);
    }
    const matchups=[...byGap].sort((a,b)=>a[0]-b[0]).map(([gap,a])=>({gap,n:a.length,stars:average(a,'stars'),destruction:average(a,'destruction')}));
    const rosterDays=new Set(daily.map(d=>d.date)), snapshotDays=new Set(memberDates);
    const raidRows=raids.filter(r=>r.state==='ended'&&inRange(r.endTime)&&Array.isArray(r.members)&&count(r.totalAttacks)&&r.members.every(m=>count(m.attacks))&&r.members.reduce((n,m)=>n+m.attacks,0)===r.totalAttacks).map(r=>{
        const m=r.members.find(m=>m.tag===tag), participated=!!m&&m.attacks>0;
        const d=day(r.startTime), eligible=rosterDays.has(d)&&snapshotDays.has(d);
        const max=m&&count(m.attackLimit)&&count(m.bonusAttackLimit)?m.attackLimit+m.bonusAttackLimit:null;
        return {date:r.startTime,eligible,participated,used:m?.attacks??(eligible?0:null),available:max>0&&m.attacks<=max?max:null,gold:m?.capitalResourcesLooted??(eligible?0:null)};
    }).filter(r=>r.eligible||r.participated).sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const eligible=raidRows.filter(r=>r.eligible), raided=eligible.filter(r=>r.participated).length;
    const cg=(games?.seasons||[]).filter(s=>inRange(s.end)).map(s=>{
        const p=s.players?.find(x=>x.tag===tag);
        const start=day(s.start), eligible=rosterDays.has(start)&&snapshotDays.has(start);
        const full=eligible&&p&&valid(p.value)&&valid(p.startValue)&&dateMs(p.startAt)<dateMs(s.start)&&dateMs(p.valueAt)>=dateMs(s.end);
        return {date:s.end,eligible,points:full?Math.max(0,p.value-p.startValue):null};
    }).filter(s=>s.eligible).sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const benchmark=local.filter(matches); // only verified local wars are suitable for like-for-like comparison
    const peers=[], sameTh=[];
    for(const w of wars){
        if(!completeWar(w)||!matches({date:w.endTime,kind:type(w),clan}))continue;
        const side=[w.clan,w.opponent].find(s=>s.tag===clan), m=side?.members.find(m=>m.tag===tag);
        if(!m)continue;
        for(const p of side.members)if(p.tag!==tag)for(const a of p.attacks||[]){
            peers.push(a.stars);if(th(p)===th(m))sameTh.push(a.stars);
        }
    }
    const snapshots=(archive?.snapshots||[]).filter(s=>inRange(s.date)&&valid(s.score)).sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const latest=snapshots.at(-1), comparable=snapshots.filter(s=>s.th===latest?.th&&s.target===latest?.target&&s.build===latest?.build);
    // For CWL rounds use the actual recorded round numbers. No guessed labels.
    const cwl=appearances.filter(w=>w.kind==='CWL'&&w.season&&Number.isInteger(w.round));
    const season=cwl.at(-1)?.season;
    const cwlRounds=cwl.filter(w=>w.season===season).sort((a,b)=>a.round-b.round);
    return {attacks,appearances,known,used,available,stars,avgStars:average(attacks,'stars'),avgDestruction:average(attacks,'destruction'),defenses,
        matchups,raidRows,raidEligible:eligible.length,raided,cg,cgTarget,cgLifetime:games?.lifetime?.[tag]?.value??null,
        donations:daily.filter(d=>inRange(d.date)),snapshots:comparable,cwlRounds,season,
        cwlSeasons:(kind==='CW'?[]:archive?.cwl?.items||[]).filter(s=>inRange(s.date)&&(scope==='all'||s.clan===clan)).sort((a,b)=>dateMs(a.date)-dateMs(b.date)),
        peerAvg:peers.length?peers.reduce((a,b)=>a+b,0)/peers.length:null,sameThAvg:sameTh.length?sameTh.reduce((a,b)=>a+b,0)/sameTh.length:null,benchmarkCount:benchmark.length};
}
