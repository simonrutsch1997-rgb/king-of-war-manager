/** Confirmed clan attack totals, never estimated from player archives or incomplete snapshots. */
import { parseCoc } from './util.js';

const end = w => +parseCoc(w.endTime);
const kindOf = w => w.kind === 'cwl' || w.attacksPerMember === 1 ? 'cwl' : 'regular';
const valid = n => Number.isInteger(n) && n >= 0;
const sameWar = (a,b) => a.kind === b.kind && a.enemy.tag && a.enemy.tag === b.enemy.tag && Math.abs(end(a)-end(b)) < 3600000;
export function attackUsageRows(wars=[],log=[],tag) {
    const rows=[];
    function add(w,fromLog) {
        if (!fromLog && w.state !== 'warEnded') return;
        // CWL log entries are season aggregates, not individual wars.
        if (fromLog && (!['win','lose','tie'].includes(w.result) || kindOf(w)!=='regular' || !w.opponent?.tag)) return;
        const side=w.clan?.tag===tag?w.clan:w.opponent?.tag===tag?w.opponent:null;
        const enemy=side===w.clan?w.opponent:w.clan;
        if(!side||!enemy||!Number.isFinite(end(w))||!w.endTime||!Number.isInteger(w.teamSize)||w.teamSize<1) return;
        const kind=kindOf(w), apm=w.attacksPerMember??(kind==='cwl'?1:2);
        if(![1,2].includes(apm))return;
        const available=w.teamSize*apm, used=side.attacks;
        if(!valid(used)||used>available||(!fromLog&&w.finalizedFromWarLog))return;
        const row={id:fromLog?null:w.id,kind,endTime:w.endTime,teamSize:w.teamSize,enemy,used,available,rate:used/available};
        const i=rows.findIndex(r=>sameWar(r,row)||(r.id&&r.id===row.id));
        if(i<0)rows.push(row);
        else if(fromLog)rows[i]={...row,id:rows[i].id};
    }
    wars.forEach(w=>add(w,false));
    log.forEach(w=>add(w,true));
    // Keep detail links when only the log confirms the final attack count.
    for(const w of wars) {
        if(!w.id)continue;
        const enemy=w.clan?.tag===tag?w.opponent:w.opponent?.tag===tag?w.clan:null;
        if(!enemy)continue;
        const row=rows.find(r=>sameWar(r,{kind:kindOf(w),enemy,endTime:w.endTime}));
        if(row&&!row.id)row.id=w.id;
    }
    return rows.sort((a,b)=>end(b)-end(a));
}
export function averageAttackUsage(rows) {
    return {rate:rows.length?rows.reduce((s,r)=>s+r.rate,0)/rows.length:null,count:rows.length};
}
export function recentCWUsage(wars,log,tag) {
    return averageAttackUsage(attackUsageRows(wars,log,tag).filter(r=>r.kind==='regular').slice(0,30));
}
