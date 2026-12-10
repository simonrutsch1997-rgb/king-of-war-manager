import {getClan} from './api.js';
import {HttpError,checkCsrf} from './auth.js';
import {readJson} from './plans.js';
const ROUND_COUNT=7;
const seasonRoster=(clan,season)=>{const registered=season?.group?.clans?.find(c=>c.tag===clan.tag)?.members;return registered?.length?registered:clan.memberList||[];};

const fail=message=>{throw new HttpError(400,message);};
const validSeason=s=>/^20\d\d-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.test(s);
const own=(o,k)=>Object.hasOwn(o,k);
export function validateCwlPlan(body,roster,fixed,actualSize){
    if(!body||typeof body!=='object'||Array.isArray(body))fail('Invalid CWL plan.');
    const {teamSize,minRounds,selected,unavailable,lineups,reinstatedMisses={}}=body;
    if(![15,30].includes(teamSize)||(actualSize&&teamSize!==actualSize)||!Number.isInteger(minRounds)||minRounds<0||minRounds>7)fail('Invalid CWL settings.');
    const eligible=new Set(roster.map(m=>m.tag));
    if(!Array.isArray(selected)||selected.length>50||new Set(selected).size!==selected.length||selected.some(t=>!eligible.has(t)))fail('The selected roster is no longer valid.');
    if(!unavailable||typeof unavailable!=='object'||Array.isArray(unavailable)||!lineups||typeof lineups!=='object'||Array.isArray(lineups))fail('Invalid CWL lineups.');
    const chosen=new Set(selected), off={}, clean={}, reinstated={};
    if(!reinstatedMisses||typeof reinstatedMisses!=='object'||Array.isArray(reinstatedMisses))fail('Invalid CWL reinstatement.');
    for(const [tag,rounds] of Object.entries(reinstatedMisses)){
        if(!chosen.has(tag)||!Array.isArray(rounds)||rounds.length>7||rounds.some(r=>!Number.isInteger(r)||r<1||r>7))fail('Invalid CWL reinstatement.');
        reinstated[tag]=[...new Set(rounds)].sort((a,b)=>a-b);
    }
    for(const [tag,rounds] of Object.entries(unavailable)){
        if(!chosen.has(tag)||!Array.isArray(rounds)||rounds.length>7||rounds.some(r=>!Number.isInteger(r)||r<1||r>7))fail('Invalid CWL availability.');
        off[tag]=[...new Set(rounds)].sort();
    }
    if(Object.keys(lineups).some(k=>!/^([1-7])$/.test(k)))fail('Invalid CWL rounds.');
    for(let r=1;r<=ROUND_COUNT;r++){
        const d=lineups[r]??[];
        if(!Array.isArray(d)||new Set(d).size!==d.length||d.length>teamSize)fail('Invalid CWL lineup size.');
        // Fixed real game lineups always win over the saved plan.
        if(own(fixed,r)){clean[r]=fixed[r];continue;}
        if(d.some(t=>!chosen.has(t)||(off[t]||[]).includes(r)))fail('Unselected or unavailable CWL player.');
        clean[r]=d;
    }
    return {selected,teamSize,minRounds,unavailable:off,lineups:clean,reinstatedMisses:reinstated};
}
async function context(db,season){
    const clan=await getClan(db);
    if(!clan)throw new HttpError(409,'Current clan roster unavailable.');
    const g=await db.prepare('SELECT state,data FROM cwl_groups WHERE substr(season,1,7)=? ORDER BY season DESC LIMIT 1').bind(season.slice(0,7)).first();
    const group=g?JSON.parse(g.data):null;
    const rows=(await db.prepare("SELECT round,data FROM wars WHERE kind='cwl' AND ours=1 AND substr(season,1,7)=?").bind(season.slice(0,7)).all()).results;
    const fixed=g?.state==='ended'?Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,[]])):{};let actualSize=null;
    for(const row of rows){
        const w=JSON.parse(row.data);
        if(w.state==='notInWar')continue;
        fixed[row.round]=(w.clan?.members||[]).map(m=>m.tag);
        if([15,30].includes(w.teamSize))actualSize=w.teamSize;
    }
    return {roster:seasonRoster(clan,{group}),fixed,actualSize};
}
export async function handleCwlPlan(req,env,season,user,sourceDb=env.DB,publicOnly=false){
    if(!validSeason(season))throw new HttpError(400,'Invalid CWL season.');
    const db=env.DB;
    season=season.slice(0,7); // plans made before registration remain available after the group supplies a full date
    const row=await db.prepare('SELECT data,revision,updated_at FROM cwl_plans WHERE season=?').bind(season).first();
    if(publicOnly){
        if(req.method!=='GET'||(!user.shared&&(!user.tag?.startsWith('#')||user.role==='guest')))throw new HttpError(403,'Forbidden');
        const published=row?JSON.parse(row.data).published:null;
        return {published:published?{lineups:published.lineups,teamSize:published.teamSize,at:published.at}:null};
    }
    if(!user.shared)throw new HttpError(403,'Forbidden');
    if(req.method==='GET')return {plan:row?JSON.parse(row.data):null,revision:row?.revision??0,updatedAt:row?.updated_at??null,canEdit:user.shared===true};
    if(req.method!=='PUT')throw new HttpError(405,'Method not allowed.');
    if(!user.shared)throw new HttpError(403,'Read-only access.');
    checkCsrf(req);
    const body=await readJson(req);
    if(!Number.isSafeInteger(body?.expectedRevision)||body.expectedRevision<0)fail('Invalid CWL revision.');
    if(body.expectedRevision!==(row?.revision??0))throw new HttpError(409,'CWL plan has changed. Reload before saving.');
    const ctx=await context(sourceDb,season);
    const plan=validateCwlPlan(body,ctx.roster,ctx.fixed,ctx.actualSize);
    const updatedAt=new Date().toISOString();
    const prior=row?JSON.parse(row.data).published:null;
    plan.published=body.publish===true?{lineups:plan.lineups,teamSize:plan.teamSize,at:updatedAt}:prior||null;
    const data=JSON.stringify(plan);
    const result=row?await db.prepare('UPDATE cwl_plans SET data=?,revision=revision+1,updated_at=? WHERE season=? AND revision=?').bind(data,updatedAt,season,row.revision).run():
        await db.prepare('INSERT OR IGNORE INTO cwl_plans (season,data,revision,updated_at) VALUES (?,?,1,?)').bind(season,data,updatedAt).run();
    if(result.meta?.changes!==1)throw new HttpError(409,'CWL plan has changed. Reload before saving.');
    return {plan,revision:body.expectedRevision+1,updatedAt,canEdit:true};
}
