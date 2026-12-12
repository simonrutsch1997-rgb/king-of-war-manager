import {cwlPlanningGate,reconcileRegisteredRoster,reconcilePublishedRoster,registeredCwlRoster} from '../public/js/cwl-planner.js';
import {CWL_STRATEGIES,cwlReleaseConfirmed} from '../public/js/cwl-tactics.js';
import {parseCoc} from '../public/js/util.js';
import {isSnapshotPreview} from './preview.js';
import {replayWar,replaySeason} from './snapshot-cwl.js';
import {getMeta} from './store.js';
import {getClan} from './api.js';
import {HttpError,checkCsrf} from './auth.js';
import {readJson} from './plans.js';
const ROUND_COUNT=7;
// Seven 30v30 lineups, target maps, locks and availability are larger than a CW plan.
export const CWL_PLAN_BODY_LIMIT=64*1024;
const seasonRoster=(clan,group,size)=>registeredCwlRoster(clan.tag,group).length>=(size||15)?group.clans.find(c=>c.tag===clan.tag).members:clan.memberList||[];

const fail=message=>{throw new HttpError(400,message);};
const validSeason=s=>/^20\d\d-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.test(s);
const own=(o,k)=>Object.hasOwn(o,k);
export function validateCwlPlan(body,roster,fixed,actualSize,roundWars={},group=null,prior={},ownTag=null){
    if(!body||typeof body!=='object'||Array.isArray(body))fail('Invalid CWL plan.');
    const {teamSize,minRounds,selected,unavailable,lineups,reinstatedMisses={},excludeMissed=true}=body;
    if(typeof excludeMissed!=='boolean')fail('Invalid missed-attack policy.');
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
    const lineupLocks={};
    const rawLocks=body.lineupLocks??{};
    if(!rawLocks||typeof rawLocks!=='object'||Array.isArray(rawLocks)||Object.keys(rawLocks).some(k=>!/^([1-7])$/.test(k)))fail('Invalid lineup locks.');
    for(const [r,tags] of Object.entries(rawLocks)){
        if(!Array.isArray(tags)||tags.length>teamSize||tags.some(t=>!clean[r].includes(t)))fail('Invalid lineup lock.');
        if(!own(fixed,r))lineupLocks[r]=[...new Set(tags)];
    }
    const tactics={};
    const raw=body.tactics??{};
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!/^([1-7])$/.test(k)))fail('Invalid tactical rounds.');
    for(const [r,t] of Object.entries(raw)){
        const w=roundWars[r];
        if(w?.state==='warEnded'){if(prior[r])tactics[r]=prior[r];continue;}
        if(!t||!CWL_STRATEGIES.includes(t.strategy)||typeof t.binding!=='boolean'||!t.targets||typeof t.targets!=='object'||Array.isArray(t.targets)||!Array.isArray(t.locks))fail('Invalid CWL tactics.');
        const scheduled=group?.schedule?.find(m=>m.round===Number(r)&&[m.clanTag,m.opponentTag].includes(ownTag));
        const expected=scheduled&&(scheduled.clanTag===ownTag?scheduled.opponentTag:scheduled.clanTag);
        const clan=w?.opponent||group?.clans?.find(c=>c.tag===t.opponentTag);
        if(t.opponentTag&&(t.opponentTag===ownTag||expected&&t.opponentTag!==expected))fail('Invalid CWL opponent.');
        if(t.opponentTag!==null&&(!clan||clan.tag!==t.opponentTag))fail('Invalid CWL opponent.');
        // Before battle, a partially known game roster may still be supplemented
        // by the registered opponent roster. These targets remain provisional.
        const registeredEnemy=group?.clans?.find(c=>c.tag===t.opponentTag);
        const incompleteOpponent=w?.state==='preparation'&&w.opponent?.members?.length!==teamSize;
        const enemy=new Set([...(clan?.members||[]),...(incompleteOpponent?registeredEnemy?.members||[]:[])].map(m=>m.tag)),ours=new Set(clean[r]),targets={};
        for(const [tag,target] of Object.entries(t.targets)){
            if(!ours.has(tag)||!enemy.has(target))fail('Invalid CWL attack target.');
            const member=w?.clan?.members?.find(m=>m.tag===tag);
            if(member?.attacks?.length&&prior[r]?.targets?.[tag]!==target)fail('Completed CWL attacks cannot be edited.');
            targets[tag]=target;
        }
        for(const m of w?.clan?.members||[])if(m.attacks?.length&&prior[r]?.targets?.[m.tag]&&enemy.has(prior[r].targets[m.tag]))targets[m.tag]=prior[r].targets[m.tag];
        if(t.locks.some(tag=>!targets[tag]))fail('Invalid CWL target lock.');
        tactics[r]={strategy:t.strategy,binding:t.binding,updateMode:t.updateMode==='static'?'static':'suggest',opponentTag:t.opponentTag,confirmed:true,targets,locks:[...new Set(t.locks)]};
        tactics[r].confirmed=cwlReleaseConfirmed(w&&{...w,round:Number(r),teamSize},{tactics,lineups:clean});
        if(tactics[r].confirmed)tactics[r].enemyTags=w.opponent.members.map(m=>m.tag).sort();
    }
    for(const [r,t] of Object.entries(prior))if(roundWars[r]?.state==='warEnded')tactics[r]=t;
    return {selected,teamSize,minRounds,excludeMissed,unavailable:off,lineups:clean,reinstatedMisses:reinstated,lineupLocks,tactics};
}
// Copy only the requested round. A lineup change invalidates its old tactical
// release, not releases for other days. Legacy season-wide releases remain readable.
export function releaseCwlRound(plan,prior,release,roundWars,at){
    if(!release||!Number.isInteger(release.round)||release.round<1||release.round>7||!['lineup','tactics','round'].includes(release.kind))fail('Invalid CWL round release.');
    const r=release.round,w=roundWars[r];
    if(w?.state==='warEnded'||w?.endTime&&+parseCoc(w.endTime)<=Date.parse(at))fail('Completed CWL rounds cannot be released.');
    if(plan.lineups[r]?.length!==plan.teamSize||new Set(plan.lineups[r]).size!==plan.teamSize)fail('Complete the round lineup before releasing.');
    const result={lineups:{...prior?.lineups},tactics:{...prior?.tactics},rounds:{...prior?.rounds},teamSize:plan.teamSize,at};
    const old=result.lineups[r]||[],next=plan.lineups[r];
    const same=old.length===next.length&&old.every(t=>next.includes(t));
    const status={...result.rounds[r]};
    if(release.kind==='lineup'){
        result.lineups[r]=next.slice();status.lineupAt=at;
        if(!same){delete result.tactics[r];delete status.tacticsAt;}
    }else{
        const t=plan.tactics[r];
        if(release.kind==='tactics'&&!same)fail('Release the current lineup before releasing attack targets.');
        const confirmed=cwlReleaseConfirmed(w&&{...w,round:r,teamSize:plan.teamSize},{lineups:{[r]:next},tactics:{[r]:t}});
        if(!t||w?.state==='inWar'&&!confirmed)fail('Attack targets require confirmed own lineup on battle day.');
        for(const m of w?.clan?.members||[])if(m.attacks?.length&&prior?.tactics?.[r]?.targets?.[m.tag]&&t.targets?.[m.tag]!==prior.tactics[r].targets[m.tag])fail('Completed CWL attacks cannot be edited.');
        if(release.kind==='round'){result.lineups[r]=next.slice();if(!same)status.lineupAt=at;}
        result.tactics[r]={...t,confirmed};status.tacticsAt=at;
    }
    result.rounds[r]=status;
    return result;
}
async function context(db,season,env){
    const clan=await getClan(db);
    if(!clan)throw new HttpError(409,'Current clan roster unavailable.');
    const g=await db.prepare('SELECT state,data FROM cwl_groups WHERE substr(season,1,7)=? ORDER BY season DESC LIMIT 1').bind(season.slice(0,7)).first();
    const group=g?JSON.parse(g.data):null;
    const rows=(await db.prepare("SELECT round,data FROM wars WHERE kind='cwl' AND ours=1 AND substr(season,1,7)=?").bind(season.slice(0,7)).all()).results;
    const replay=isSnapshotPreview(env)&&env.PREVIEW_SCENARIO==='cwl'&&g?.state==='ended'&&(await replaySeason(db))?.slice(0,7)===season.slice(0,7);
    const roundWars={};
    const fixed=g?.state==='ended'&&!replay?Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,[]])):{};let actualSize=null;
    for(const row of rows){
        if(replay&&row.round>4)continue;
        const w=replay?replayWar(JSON.parse(row.data),row.round,Date.now()):JSON.parse(row.data);
        roundWars[row.round]=w;
        if(w.state==='notInWar')continue;
        if(w.state!=='preparation')fixed[row.round]=(w.clan?.members||[]).map(m=>m.tag);
        if([15,30].includes(w.teamSize))actualSize=w.teamSize;
    }
    return {roster:seasonRoster(clan,group,actualSize),fixed,actualSize,roundWars,group,clanTag:clan.tag};
}
export async function handleCwlPlan(req,env,season,user,sourceDb=env.DB,publicOnly=false){
    if(!validSeason(season))throw new HttpError(400,'Invalid CWL season.');
    const db=env.DB;
    season=season.slice(0,7); // plans made before registration remain available after the group supplies a full date
    const row=await db.prepare('SELECT data,revision,updated_at FROM cwl_plans WHERE season=?').bind(season).first();
    if(publicOnly){
        if(req.method!=='GET'||(!user.shared&&(!user.tag?.startsWith('#')||user.role==='guest')))throw new HttpError(403,'Forbidden');
        let published=row?JSON.parse(row.data).published:null;
        if(published){const ctx=await context(sourceDb,season,env);published=reconcilePublishedRoster(published,registeredCwlRoster(ctx.clanTag,ctx.group),ctx.actualSize||published.teamSize,ctx.roundWars);}
        return {published:published?{lineups:published.lineups,teamSize:published.teamSize,at:published.at,...(Object.keys(published.tactics||{}).length?{tactics:published.tactics}:{}),...(published.rounds?{rounds:published.rounds}:{})}:null};
    }
    if(!user.shared)throw new HttpError(403,'Forbidden');
    if(req.method==='GET'){
        let plan=row?JSON.parse(row.data):null;
        if(plan?.published){const ctx=await context(sourceDb,season,env);plan={...plan,published:reconcilePublishedRoster(plan.published,registeredCwlRoster(ctx.clanTag,ctx.group),ctx.actualSize||plan.teamSize,ctx.roundWars)};}
        return {plan,revision:row?.revision??0,updatedAt:row?.updated_at??null,canEdit:user.shared===true};
    }
    if(req.method!=='PUT')throw new HttpError(405,'Method not allowed.');
    if(!user.shared)throw new HttpError(403,'Read-only access.');
    checkCsrf(req);
    const body=await readJson(req,CWL_PLAN_BODY_LIMIT);
    if(!Number.isSafeInteger(body?.expectedRevision)||body.expectedRevision<0)fail('Invalid CWL revision.');
    if(body.expectedRevision!==(row?.revision??0))throw new HttpError(409,'CWL plan has changed. Reload before saving.');
    const ctx=await context(sourceDb,season,env);
    const old=row?JSON.parse(row.data):{};
    const resized=ctx.actualSize&&ctx.actualSize!==body.teamSize;
    const reconciled=reconcileRegisteredRoster({...body,...(resized?{teamSize:ctx.actualSize,lineups:{},tactics:{},lineupLocks:{}}:{}),manualRoster:old.manualRoster},ctx.clanTag,ctx.group,ctx.roundWars);
    // A round release validates the selected strategy independently. Unrelated
    // tactical drafts keep their last saved version if game data has changed.
    const validate=input=>validateCwlPlan(input,ctx.roster,ctx.fixed,ctx.actualSize,ctx.roundWars,ctx.group,old.tactics||{},ctx.clanTag);
    let plan;
    const deferredRounds=[];
    if(body.release){
        const r=body.release.round, tactics=reconciled.tactics||{};
        const selectedTactic=body.release.kind!=='lineup'&&tactics[r]?{[r]:tactics[r]}:{};
        plan=validate({...reconciled,tactics:selectedTactic});
        for(const [round,tactic] of Object.entries(tactics)){
            if(Object.hasOwn(selectedTactic,round))continue;
            try{
                const checked=validate({...reconciled,tactics:{[round]:tactic}});
                if(checked.tactics[round])plan.tactics[round]=checked.tactics[round];
            }catch(error){
                if(!(error instanceof HttpError))throw error;
                if(old.tactics?.[round])plan.tactics[round]=old.tactics[round];
                deferredRounds.push(round);
            }
        }
    }else plan=validate(reconciled);
    const manualRoster=body.confirmRoster===true?{teamSize:plan.teamSize,tags:plan.selected.slice()}:old.manualRoster||null;
    if(body.confirmRoster===true&&plan.selected.length<plan.teamSize)fail('Select at least the team size before confirming the CWL roster.');
    const gate=cwlPlanningGate({...ctx,...plan,manualRoster});
    if(!gate.open&&(body.release||body.publish===true||Object.entries(plan.lineups).some(([r,t])=>!own(ctx.fixed,r)&&t.length)||Object.keys(plan.tactics).length))fail('Confirm the CWL roster before planning war days.');
    plan.manualRoster=gate.source==='manual'?manualRoster:null;
    const updatedAt=new Date().toISOString();
    const prior=reconcilePublishedRoster(old.published,registeredCwlRoster(ctx.clanTag,ctx.group),ctx.actualSize||plan.teamSize,ctx.roundWars);
    plan.published=body.release?releaseCwlRound(plan,prior,body.release,ctx.roundWars,updatedAt):prior||null;
    if(body.publish===true&&!body.release){
        for(const [round,lineup] of Object.entries(plan.lineups))if(lineup.length===plan.teamSize&&ctx.roundWars[round]?.state!=='warEnded'&&(!ctx.roundWars[round]?.endTime||+parseCoc(ctx.roundWars[round].endTime)>Date.parse(updatedAt))){
            const tactic=plan.tactics[round];
            plan.published=releaseCwlRound(plan,plan.published,{round:Number(round),kind:tactic&&(ctx.roundWars[round]?.state!=='inWar'||tactic.confirmed)?'round':'lineup'},ctx.roundWars,updatedAt);
        }
    }
    plan.publicationHistory=Array.isArray(old.publicationHistory)?old.publicationHistory:[];
    if(plan.published){
        const previous=plan.publicationHistory.at(-1)?.tactics;
        if(JSON.stringify(previous)!==JSON.stringify(plan.published.tactics)||JSON.stringify(plan.publicationHistory.at(-1)?.lineups)!==JSON.stringify(plan.published.lineups)){const penalty=(await getMeta(db,'war_plan_defaults'))?.rules?.planPenalty||'loss',last=plan.publicationHistory.at(-1),roundPenalties={...last?.roundPenalties};for(const r of Object.keys(plan.published.tactics||{})){roundPenalties[r]=JSON.stringify(previous?.[r])===JSON.stringify(plan.published.tactics[r])?(roundPenalties[r]||last?.penalty||'loss'):penalty;}plan.publicationHistory.push({at:updatedAt,tactics:plan.published.tactics,lineups:plan.published.lineups,penalty,roundPenalties});}
    }
    const data=JSON.stringify(plan);
    const result=row?await db.prepare('UPDATE cwl_plans SET data=?,revision=revision+1,updated_at=? WHERE season=? AND revision=?').bind(data,updatedAt,season,row.revision).run():
        await db.prepare('INSERT OR IGNORE INTO cwl_plans (season,data,revision,updated_at) VALUES (?,?,1,?)').bind(season,data,updatedAt).run();
    if(result.meta?.changes!==1)throw new HttpError(409,'CWL plan has changed. Reload before saving.');
    return {plan,deferredRounds,revision:body.expectedRevision+1,updatedAt,canEdit:true};
}
