import {donationRange,donationAssessable} from './donations.js';
import {confirmedCwlAttendance} from './cwl-planner.js';
import {cwlPublishedDecision} from './cwl-tactics.js';
import {warResult} from './util.js';
/** Shared rule definitions and pure, conservative activity calculations.
 * A missing record is never treated as a missed attack or zero points. */
import {mergeAppearances, warKey, normalizedDate} from './combat-evidence.js';
import {validCombatAttack, knownParticipation, attackStatistics, confirmedWarSide} from './combat-statistics.js';
import { parseCoc } from './util.js';
import {lossPlanPenalties,auditWarPlan,planApplies,cwMissedAttackDecision} from './warPlan.js';
import {confirmedRaidMembers, historicalRaidEvidence, raidPlayerEvidence, completedGameObservation, gameObservation, gameBaselineKnown, gameRuleTarget} from './event-evidence.js';

import { validateRules, defaultRules } from './activity-rules.js';

const DAY = 86400000;
const day = t => Math.floor(t / DAY);
const timestamp = s => s ? Date.parse(s) : NaN;
const eventTime = s => {
    if (!s) return NaN;
    const t = /^\d{8}T/.test(s) ? +parseCoc(s) : Date.parse(s);
    return Number.isFinite(t) ? t : NaN;
};
const finite = n => typeof n === 'number' && Number.isFinite(n);
const between = (t, from, to) => Number.isFinite(t) && t >= from && t <= to;
const result = (rule, status, value = null, limit = null) => ({ rule, status, value, limit });

/** Current roster only; time window uses completed event end dates. Grace
 * applies to known join dates, and excludes events starting during the grace
 * period even after it expires. For members present before tracking, the
 * first observed date is a lower bound, not an actual join date. */
/** Evaluate complete daily observations only; recognized season reset intervals
 * are excluded, other gaps block evaluation. Zero received means no obligation. */
export function donationRuleAssessment(records,from,to,target){
    if(!Number.isFinite(from)||!Number.isFinite(to))return result('donations','unknown',null,target);
    const first=new Date(Math.ceil(from/DAY)*DAY).toISOString().slice(0,10),last=new Date(to).toISOString().slice(0,10);
    const days=Math.round((Date.parse(last)-Date.parse(first))/DAY);
    const measured=donationRange(records,first,last);
    const coverage={days:measured.days,expectedDays:measured.expectedDays,resetDays:measured.resetDays,missingDays:measured.missingDays};
    if(days<7||!donationAssessable(measured))return {...result('donations','unknown',null,target),...coverage};
    const {donated:given,received}=measured;
    const value=received>0?100*given/received:null;
    return {...result('donations',received===0||value>=target?'pass':'fail',value,target),donated:given,received,...coverage};
}

export function activityRows(data, settings, now = Date.now()) {
    const rules = validateRules(settings) ?? defaultRules();
    const available = data.available ?? {};
    const has = key => available[key] !== false;
    const from = now - rules.periodDays * DAY;
    const tracking = timestamp(data.history?.trackingSince);
    const latestRoster = timestamp(data.memberDates?.[0] ?? data.history?.clanDaily?.at(-1)?.date);
    const observed = has('history') && has('memberDates') && finite(tracking) && finite(latestRoster) && latestRoster <= now && now - latestRoster < 3 * DAY;
    const snapshots = new Set((data.memberDates ?? []).map(timestamp).filter(finite).map(day));
    const wars = has('wars') ? [...new Map((data.wars ?? []).filter(w => w.state === 'warEnded' &&
        between(eventTime(w.endTime), from, now) && Array.isArray(w.clan?.members)&&(!data.clan?.tag||!w.clan.tag||w.clan.tag===data.clan.tag)).map(w=>[[w.clan.tag??data.clan?.tag,w.opponent?.tag??w.id,normalizedDate(w.endTime),w.kind].join('|'),w])).values()] : [];
    const fidelity=new Map();
    for(const w of wars){const p=data.warPlans?.plans?.[w.id];if(!p||p.frozen||!planApplies(w)||!confirmedWarSide(w,w.clan))continue;for(const r of auditWarPlan(w,p).rows){if(!r.attack||!['onTarget','cleanup','violation'].includes(r.verdict))continue;const entry=fidelity.get(r.attacker.tag)||{total:0,correct:0,violations:0};entry.total++;entry.correct+=Number(r.verdict!=='violation');entry.violations+=Number(r.verdict==='violation');fidelity.set(r.attacker.tag,entry);}}
    const penalties=new Map(wars.map(w=>[w.id,lossPlanPenalties(w,data.warPlans?.plans?.[w.id])]));
    for(const w of wars.filter(w=>w.kind==='cwl'&&confirmedWarSide(w,w.clan)&&confirmedWarSide(w,w.opponent))){
        const history=data.warPlans?.cwlPublished?.[String(w.season).slice(0,7)]?.history||[];
        for(const m of w.clan.members){
            const decision=cwlPublishedDecision(w,m.tag,m.attacks?.[0],history);
            if(!decision)continue;const {verdict,penalty:mode}=decision;
            const entry=fidelity.get(m.tag)||{total:0,correct:0,violations:0};entry.total++;entry.correct+=Number(verdict==='onTarget');entry.violations+=Number(verdict==='violation');fidelity.set(m.tag,entry);
            if(verdict==='violation'&&(mode==='always'||mode==='loss'&&warResult(w)==='loss'))penalties.get(w.id)?.set(m.tag,1);
        }
    }
    const raidCandidates = has('raids') ? (data.raids ?? []).filter(r => r.state === 'ended' &&
        between(eventTime(r.endTime), from, now)) : [];
    const raids = raidCandidates.filter(r=>confirmedRaidMembers(r.members,r.totalAttacks)!==null);
    const seasons = has('games') ? (data.games?.seasons ?? []) : [];
    const latestSeason = seasons[0] ?? null;
    const lifetime = has('games') ? data.games?.lifetime ?? {} : {};
    const members = has('clan') ? data.members ?? [] : [];
    return members.map(member => {
        const tag = member.tag;
        const overrides=new Map((data.ruleOverrides||[]).filter(x=>x.tag===tag).map(x=>[x.rule+'|'+x.event_key,x]));
        const ruleEvents=[];
        const activeEvent=(rule,event_key,label)=>{const override=overrides.get(rule+'|'+event_key),waived=override?.action==='waive';ruleEvents.push({rule,event_key,label,waived,override});return !waived;};
        const joined = has('history') ? data.history?.joinedAt?.[tag] : null;
        const joinedTime = timestamp(joined?.date);
        const exact = !!joined && !joined.beforeTracking && finite(joinedTime);
        const graceUntil = exact ? joinedTime + rules.graceDays * DAY : NaN;
        const inGrace = exact && now < graceUntil;
        const knownFrom = observed && finite(joinedTime) ? Math.max(tracking, joinedTime, exact ? graceUntil : -Infinity) : NaN;
        const eligibleFrom = Math.max(from, knownFrom);
        const donationSourceFresh=has('status')&&(!data.status||(finite(timestamp(data.status.lastSuccess))&&timestamp(data.status.lastSuccess)<=now&&now-timestamp(data.status.lastSuccess)<DAY&&!String(data.status.lastCollect?.steps?.clan||'').startsWith('error')));
        const donationWindow=has('donations')&&donationSourceFresh&&observed&&now-latestRoster<2*DAY&&finite(eligibleFrom)?{from:new Date(Math.ceil(eligibleFrom/DAY)*DAY).toISOString().slice(0,10),to:new Date(latestRoster).toISOString().slice(0,10)}:null;
        const eligibleDays = finite(eligibleFrom) ? Math.max(0, Math.ceil((now - eligibleFrom) / DAY)) : 0;
        const daysCovered = eligibleDays ? [...snapshots].filter(d => d >= day(eligibleFrom) && d <= day(now)).length : 0;
        // A whole observation window or a known shorter membership interval is required
        // before absence can be treated as evidence. Snapshot gaps cannot be zero-filled.
        const sufficient = observed && finite(eligibleFrom) && eligibleDays >= 7 &&
            (tracking <= from || (exact && joinedTime >= tracking && joinedTime >= from)) &&
            daysCovered >= Math.ceil(eligibleDays * 0.8);
        const ownWars = wars.flatMap(w => {
            const m = w.clan.members.find(p => p.tag === tag);
            return m ? [{ w, m }] : [];
        });
        // Merge local and archived observations by the same canonical identity
        // as player profiles. Keep nominal attack allowance for the admin rule.
        const local=ownWars.filter(({w})=>!w.finalizedFromWarLog).map(({w,m})=>{
            const attacks=(m.attacks||[]).map(a=>({stars:a.stars,destruction:a.destructionPercentage,order:a.order,defender:a.defenderTag}));
            const apm=w.attacksPerMember??(w.kind==='cwl'?1:2);
            const complete=w.kind==='cwl'?confirmedCwlAttendance(w):confirmedWarSide(w,w.clan);
            const decisions=complete&&w.kind!=='cwl'?Array.from({length:Math.max(0,apm-attacks.length)},(_,i)=>cwMissedAttackDecision(w,m,data.warPlans?.plans?.[w.id],attacks.length+i+1)):[];
            const ruleMisses=decisions.includes('missed')?decisions.filter(x=>x==='missed').length:decisions.includes('unclear')?null:0;
            return {tag,clan:w.clan.tag??data.clan?.tag,enemy:w.opponent?.tag??w.id,kind:w.kind==='cwl'?'CWL':'CW',date:w.endTime,
                attacks,used:complete?attacks.length:null,available:complete?apm:null,start:w.startTime,id:w.id,opponent:w.opponent?.name,ruleMisses,ruleMissesKnown:complete&&ruleMisses!==null,planPenalty:penalties.get(w.id)?.get(tag)||0};
        });
        const external=(has('archiveWars')&&data.clan?.tag?data.archiveWars||[]:[]).filter(a=>
            a.tag===tag&&a.clan===data.clan.tag&&a.enemy&&['CW','CWL'].includes(a.kind)&&between(eventTime(a.date),from,now));
        const merged=mergeAppearances(external,local);
        const localKeys=new Set(local.map(warKey));
        const archived=merged.filter(a=>!localKeys.has(warKey(a)));
        const archiveEligible=archived.filter(a=>!exact||eventTime(a.date)-DAY>=graceUntil);
        const eligible=a=>localKeys.has(warKey(a))?(rules.graceDays===0?(!exact||eventTime(a.start)>=joinedTime):finite(eligibleFrom)&&eventTime(a.start)>=eligibleFrom):archiveEligible.includes(a);
        const eligibleAttackWars=merged.filter(eligible);
        const cwCount=merged.filter(a=>a.kind==='CW').length;
        const cwlCount=merged.filter(a=>a.kind==='CWL').length;
        const validAttacks=merged.flatMap(a=>a.attacks.filter(validCombatAttack));
        const avgStars=attackStatistics(validAttacks).avgStars;
        const relevantAttacks=eligibleAttackWars.flatMap(a=>a.attacks.filter(validCombatAttack));
        const archiveMisses=a=>knownParticipation({...a,usageAvailable:a.available})?Math.min(a.available,a.available-a.used+(a.planPenalty||0)):null;
        const generalWars=eligibleAttackWars.filter(a=>a.kind!=='CWL'||a.planPenalty>0);
        const generalMisses=a=>{if(a.planPenalty>0)return 1;if(a.kind==='CWL')return 0;if(!knownParticipation({...a,usageAvailable:a.available}))return null;if(a.ruleMissesKnown)return a.ruleMisses;if(a.used===0)return 1;if(a.used===a.available)return 0;return null;};
        const activeMissed=generalWars.filter(a=>generalMisses(a)>0&&activeEvent('missed','war:'+warKey(a),a.opponent??a.enemy));
        const missed=activeMissed.length;
        const cwlCommitments=merged.filter(a=>a.kind==='CWL'&&(!exact||eventTime(localKeys.has(warKey(a))?a.start:a.date)>=joinedTime));
        const activeCwlMissed=cwlCommitments.filter(a=>knownParticipation({...a,usageAvailable:a.available})&&a.used<a.available&&activeEvent('missedCwl','war:'+warKey(a),a.opponent??a.enemy));
        const cwlMissed=activeCwlMissed.length;
        const physicalMisses=a=>knownParticipation({...a,usageAvailable:a.available})?a.available-a.used:null;
        const missedEvents=merged.filter(a=>physicalMisses(a)>0).length;
        const allMissed=merged.reduce((n,a)=>n+(physicalMisses(a)??0),0);
        const eligibleRegular = wars.filter(w => w.kind !== 'cwl' && finite(eligibleFrom) && eventTime(w.startTime) >= eligibleFrom);
        // Recorded lineups prove participation even before daily roster tracking.
        // A known join/grace date still excludes earlier commitments.
        const participationWars = local.filter(a => !exact || eventTime(a.start) >= graceUntil);
        const enteredCwl = participationWars.filter(a => a.kind === 'CWL').length+archiveEligible.filter(a=>a.kind==='CWL').length;
        const enteredWars = participationWars.length+archiveEligible.length;
        // Only selected CWL rounds are opportunities: benching must not raise the quota.
        const eligibleWarCount = eligibleRegular.length + enteredCwl+archiveEligible.filter(a=>a.kind==='CW'&&!eligibleRegular.some(w=>w.opponent?.tag===a.enemy&&Math.abs(eventTime(w.endTime)-eventTime(a.date))<1000)).length;
        // War log entries without detailed snapshots are not usable for participation.
        const missingWarDetails = eligibleRegular.some(w=>w.finalizedFromWarLog||!Number.isInteger(w.teamSize)||w.clan.members.length!==w.teamSize||new Set(w.clan.members.map(m=>m.tag)).size!==w.teamSize) || (data.history?.warlog ?? []).some(log => {
            const end = eventTime(log.endTime);
            return finite(eligibleFrom) && between(end, eligibleFrom, now) &&
                !wars.some(w => Math.abs(eventTime(w.endTime) - end) < 3600000 &&
                    (!log.opponent?.tag || w.opponent?.tag === log.opponent.tag));
        });
        const relevantRaids=raidCandidates.filter(r=>finite(eligibleFrom)&&eventTime(r.startTime)>=eligibleFrom);
        const eligibleRaids=raids.filter(r=>relevantRaids.includes(r)&&Array.isArray(r.rosterTags)&&r.rosterTags.includes(tag));
        const tookPart = r => raidPlayerEvidence(r,tag,true)?.participated === true;
        const raidCount = raids.filter(tookPart).length;
        const raidParticipated = eligibleRaids.filter(tookPart).length;
        const raidCoverageComplete = !relevantRaids.some(r=>!Array.isArray(r.rosterTags)||(r.rosterTags.includes(tag)&&!raids.includes(r)));
        const raidRate = eligibleRaids.length && raidCoverageComplete ? raidParticipated / eligibleRaids.length * 100 : null;
        const raidEvidence=eligibleRaids.map(r=>historicalRaidEvidence(r,tag));
        const assessedRaids=eligibleRaids.filter(r=>tookPart(r)||!historicalRaidEvidence(r,tag)||activeEvent('raids','raid:'+r.startTime,r.startTime));
        const assessedRaidEvidence=eligibleRaids.map(r=>({r,e:historicalRaidEvidence(r,tag)})).filter(({r,e})=>!e||e.rate==null||e.rate===1||activeEvent('raidAttacks','raid:'+r.startTime,r.startTime)).map(({e})=>e);
        const assessedRaidRate=raidCoverageComplete&&assessedRaids.length?assessedRaids.filter(tookPart).length/assessedRaids.length*100:raidCoverageComplete&&eligibleRaids.length?100:null;
        const assessedRaidAttackRate=raidCoverageComplete&&assessedRaidEvidence.every(e=>e?.rate!=null)&&eligibleRaids.length?(assessedRaidEvidence.length?100*assessedRaidEvidence.reduce((n,e)=>n+e.used,0)/assessedRaidEvidence.reduce((n,e)=>n+e.available,0):100):null;
        const raidAttackRate=raidCoverageComplete&&raidEvidence.length&&raidEvidence.every(e=>e?.rate!=null)?100*raidEvidence.reduce((n,e)=>n+e.used,0)/raidEvidence.reduce((n,e)=>n+e.available,0):null;
        const latestPlayer = latestSeason?.players?.find(p => p.tag === tag);
        const game = gameObservation(latestPlayer,latestSeason);
        const currentPoints = game.points;
        const gamesTotal = lifetime[tag]?.value;
        const gamesPartial = !!latestPlayer && (!gameBaselineKnown(latestPlayer,latestSeason)||!!latestSeason?.end&&!game.complete);
        // Evaluate each eligible completed event in the selected window,
        // not just the newest one. Unknown observations never become zero.
        const completedGames=seasons.filter(s=>s.end&&finite(eligibleFrom)&&timestamp(s.start)>=eligibleFrom&&between(timestamp(s.end),from,now)&&
            (!Array.isArray(s.rosterTags)||s.rosterTags.includes(tag)));
        const evaluatedGames=completedGames.map(s=>({season:s,evidence:completedGameObservation(s,tag),limit:gameRuleTarget(s,rules.rules.games.value)}));
        const failedGames=evaluatedGames.filter(g=>g.evidence&&g.evidence.points<g.limit&&activeEvent('games','games:'+g.season.start,g.season.start));
        const representative=(failedGames.length?failedGames:evaluatedGames.filter(g=>g.evidence)).sort((a,b)=>a.evidence.points-a.limit-(b.evidence.points-b.limit))[0];
        const assessments = [];
        for (const [key, rule] of Object.entries(rules.rules)) {
            if (!rule.enabled || key==='missedCwl'&&!cwlCommitments.length&&has('wars')) continue;
            const target = rule.value;
            let assessment = result(key,'unknown');
            if (key === 'missedCwl' && has('wars')) assessment = result(key,cwlMissed>target?'fail':cwlCommitments.length&&cwlCommitments.every(a=>knownParticipation({...a,usageAvailable:a.available}))?'pass':'unknown',cwlCommitments.length?cwlMissed:null,target);
            else if (inGrace) assessment = result(key,'grace');
            else if (key === 'donations'&&donationWindow) assessment=donationRuleAssessment(data.donations?.players?.[tag],timestamp(donationWindow.from),timestamp(donationWindow.to),target);
            else if (key === 'games' && representative)
                assessment = result(key,failedGames.length?'fail':evaluatedGames.every(g=>g.evidence)?'pass':'unknown',representative.evidence.points,representative.limit);
            // Completed weekends after known membership/grace are direct
            // opportunities. They don't require seven days of roster history
            // or any war data; evaluate the recorded eligible weekends.
            else if(key==='raidAttacks'&&has('raids')&&assessedRaidAttackRate!==null)
                assessment=result(key,assessedRaidAttackRate>=target?'pass':'fail',assessedRaidAttackRate,target);
            else if (key === 'raids' && has('raids') && assessedRaidRate!==null)
                assessment = result(key,assessedRaidRate >= target ? 'pass' : 'fail',assessedRaidRate,target);
            else if (key === 'cw' && has('wars')) {
                const fullNeed = Math.ceil(target * (exact ? Math.min(rules.periodDays, Math.max(0, Math.ceil((now-graceUntil)/DAY))) : rules.periodDays) / 30);
                const complete = sufficient && !missingWarDetails && eligibleWarCount > 0;
                const need = complete ? Math.min(eligibleWarCount, fullNeed) : fullNeed;
                // Positive evidence is valid independently of roster coverage.
                // Incomplete coverage must never turn a lower count into a breach.
                const value = enteredWars || complete ? enteredWars : null;
                assessment = result(key, value !== null && value >= need ? 'pass' : complete ? 'fail' : 'unknown', value, need);
            } else if (key === 'missed' && has('wars') && generalWars.length) {
                // A proven breach remains a breach even with gaps; a pass needs
                // complete coverage, otherwise additional missed attacks are unknown.
                assessment = result(key,missed > target ? 'fail' : sufficient && !missingWarDetails && generalWars.every(a=>generalMisses(a)!==null) ? 'pass' : 'unknown',missed,target);
            } else if (key === 'stars' && has('wars') && relevantAttacks.length >= 3) {
                // Three recorded attacks provide an observed average, even if
                // other criteria or earlier war history are not yet available.
                const avg = relevantAttacks.reduce((sum,a) => sum + a.stars,0) / relevantAttacks.length;
                assessment = result(key,avg >= target ? 'pass' : 'fail',avg,target);
            }
            if(assessment.status==='fail'&&['cw','stars','donations'].includes(key)){
                const evidence=key==='donations'?donationWindow?.to:eligibleAttackWars.map(a=>a.date).sort().at(-1)||joined?.date||data.history?.trackingSince;
                if(evidence){const eventKey='assessment:'+key+':'+evidence+':'+target;if(!activeEvent(key,eventKey,evidence))assessment={...assessment,status:'pass',waived:true};}
            }
            assessments.push(assessment);
        }
        const failedRules=new Set(assessments.filter(a=>a.status==='fail').map(a=>a.rule));
        const managementEvents=[];
        for(const r of eligibleRaids){
            const ev=historicalRaidEvidence(r,tag);
            if(ev&&(failedRules.has('raids')&&!ev.participated&&assessedRaids.includes(r)||failedRules.has('raidAttacks')&&ev.rate!==null&&ev.rate*100<rules.rules.raidAttacks.value&&overrides.get('raidAttacks|raid:'+r.startTime)?.action!=='waive'))
                managementEvents.push({key:'raid:'+r.startTime,at:r.endTime});
        }
        if(failedRules.has('games'))for(const g of failedGames)managementEvents.push({key:'games:'+g.season.start,at:g.season.end});
        const failures = assessments.filter(a => a.status === 'fail').length;
        const unknown = assessments.filter(a => a.status === 'unknown').length;
        // Severity depends on enabled rules, not on how many rules exist.
        // Failing the only enabled rule is a full rule violation.
        const strictCwl=assessments.some(a=>a.rule==='missedCwl'&&a.status==='fail');
        const violation = strictCwl || failures >= 2 || (assessments.length === 1 && failures === 1);
        const status = !assessments.length ? 'unrated' : strictCwl ? 'violation' : inGrace ? 'grace' : violation ? 'violation' :
            failures === 1 ? 'review' : unknown ? 'unknown' : 'active';
        return {
            tag, name: member.name, role: member.role, th: member.townHallLevel,
            planFidelity:fidelity.get(tag)||null,
            penalizedPlanWars:has('wars')?activeMissed.filter(a=>a.planPenalty>0).length:null,
            observedPlanPenaltyWars:has('wars')?merged.filter(a=>a.planPenalty>0).length:null,
            missedWars: merged.filter(a=>activeMissed.includes(a)||activeCwlMissed.includes(a)).map(a=>({id:a.id,kind:a.kind==='CWL'?'cwl':'regular',opponent:a.opponent??a.enemy,endTime:a.date,missing:physicalMisses(a),planPenalty:a.planPenalty||0,generalEligible:activeMissed.includes(a),cwlEligible:activeCwlMissed.includes(a)})),

            joined: joined?.date ?? null, beforeTracking: joined?.beforeTracking ?? false,
            currentPoints, gamesPartial, lifetimePoints: finite(gamesTotal) ? gamesTotal : null,
            lifetimeAt: lifetime[tag]?.valueAt ?? null,
            raidCount: has('raids') && raids.length && raids.length===raidCandidates.length ? raidCount : null,
            raided: has('raids') && finite(eligibleFrom) && raidCoverageComplete ? raidParticipated : null,
            raidEligible: has('raids') && finite(eligibleFrom) && raidCoverageComplete ? eligibleRaids.length : null,
            raidRate, raidAttackRate, cw: has('wars') && (cwCount || sufficient) ? cwCount : null, cwl: has('wars') && (cwlCount || sufficient) ? cwlCount : null,
            attackCount: has('wars') && (merged.length || sufficient) ? validAttacks.length : null,
            missed: has('wars') && (merged.some(a=>archiveMisses(a)!==null)) ? allMissed : null,
            missedCw: has('wars')&&merged.some(a=>a.kind==='CW'&&physicalMisses(a)!==null)?merged.filter(a=>a.kind==='CW').reduce((n,a)=>n+(physicalMisses(a)??0),0):null,
            missedCwl: has('wars')&&merged.some(a=>a.kind==='CWL'&&physicalMisses(a)!==null)?merged.filter(a=>a.kind==='CWL').reduce((n,a)=>n+(physicalMisses(a)??0),0):null,
            missedEvents: has('wars') && (merged.some(a=>archiveMisses(a)!==null)) ? missedEvents : null,
            avgStars, assessments, failures, unknown, status, managementEvents, donationWindow,ruleEvents
        };
    });
}
