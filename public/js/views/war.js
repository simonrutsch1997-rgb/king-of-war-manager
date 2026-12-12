import {uiText} from '../i18n.js';
import {backHref,backLabel,viewState} from '../navigation-state.js';
import {bindCwlOpponentProfiles} from './memberCwl.js';
import {warPlayerCell,warMatchupRow,warMatchupMetric,warMatchupQuality} from './warMatchupRow.js';
import {resolveCwlRound} from '../cwl-round-data.js';
import {personalMember} from '../member-live-dashboard.js';
import {personalWarHtml,mountMemberTargets} from './memberLiveDashboard.js';
import {cwlPlanOutput} from './cwlPlanOutput.js';
import {attackStatistics,warAttackSlots} from '../combat-statistics.js';
import { t as tr, locale } from "../i18n.js";
/**
 * War detail: scoreboard, prediction, both sides' attacks and the base-by-base matchup.
 */
import { store } from '../store.js';
import { esc, thImg, starsHtml, icons, warPhase, num, parseCoc, fmtDate } from '../util.js';
import { seg, chips, bindToggle, select, bindSelect, kpi, exportButtons, mountPagedList } from '../ui.js';
import { warHero, fillPredictions, startCountdowns, drawTimeline } from './warParts.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';
import { planApplies, auditWarPlan } from '../warPlan.js';
import {memberOdds} from '../predict.js';
import {openLiveOpponent} from './liveOpponent.js';
import {warNav} from './war-nav.js';
import {roundComparison} from './cwlLineups.js';
import {taskCard} from './operational.js';
import {warTasks} from '../operational.js';
import { planCardHtml, mountPlanCard, targetDifficulty } from './warPlanCard.js';

/** "Nov 11, 7:00 PM" in the viewer's time zone. */
const fmtWhen = (d) => d.toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });



export function warLineupViews(war) {
    return [...((planApplies(war)||war.kind==='cwl') ? [{value:'plan',label:tr("War plan")}] : []), {value:'matchup',label:tr("Base matchups")}, {value:'us',label:tr("Our attacks")}, {value:'them',label:tr("Their attacks")}];
}

const pc=n=>Number.isFinite(n)?num(n*100,1)+'%':'—';
const playerLink=(m,enemy,own='')=>enemy?`<button type="button" class="player-link cw-player-name" data-enemy-profile="${esc(m.tag)}" data-own="${esc(own)}">${esc(m.name)}</button>`:`<a class="player-link cw-player-name" href="#/members/${encodeURIComponent(m.tag.replace(/^#/ ,''))}">${esc(m.name)}</a>`;
const statusLabel={onTarget:uiText("Plan eingehalten"),free:uiText("Freie Zielwahl"),cleanup:uiText("Erlaubter Aufräumangriff"),violation:uiText("Regelverstoß"),unclear:uiText("Nicht eindeutig prüfbar"),optedOut:uiText("Historische Ausnahme")};
function attackCell(a,targets,index,phase,confirmed,enemy,attacker,verdict){
    const t=a?targets.get(a.defenderTag):null,gap=t?t.townhallLevel-attacker.townhallLevel:null;
    const status=!confirmed?uiText("Nicht erfasst"):phase==='ended'?uiText("Nicht ausgeführt"):phase==='preparation'?uiText("Noch nicht begonnen"):uiText("Offen");
    const flag=verdict&&statusLabel[verdict.verdict]?'<span class="badge '+(verdict.verdict==='violation'?'loss':verdict.verdict==='unclear'?'prep':'win')+'" title="'+esc(uiText(verdict.reason))+'">'+statusLabel[verdict.verdict]+'</span>':'';
    const source=warPlayerCell(attacker,attacker.mapPosition,{enemy,ownTag:store.session?.tag,link:playerLink(attacker,enemy),detail:("<small class=\"note\">"+uiText("Angriff")+" ")+(index+1)+'</small>'+flag});
    const target=warPlayerCell(t,t?.mapPosition,{enemy:!enemy,link:t?playerLink(t,!enemy,enemy?'':attacker.tag):'',detail:gap?'<small class="note">'+(gap>0?'+':'')+gap+' TH</small>':'',empty:a?uiText("Ziel nicht erfasst"):uiText("Kein Ziel")});
    const center=a?warMatchupMetric({attack:a,label:enemy?uiText("Gegnerangriff"):uiText("Eigener Angriff")})+'<div class="atk-bar"><span style="width:'+Math.max(0,Math.min(100,a.destructionPercentage))+'%;background:var('+(a.stars===3?'--good':a.stars===2?'--warn':'--bad')+')"></span></div>':warMatchupMetric({empty:status,historical:true});
    return warMatchupRow({own:enemy?target:source,enemy:enemy?source:target,center,done:!!a,open:!a&&confirmed&&phase==='inWar',ownMatchup:attacker.tag===store.session?.tag||t?.tag===store.session?.tag});
}
export function rosterRow(m,targets,apm,enemy=false,phase='inWar',confirmed=true,verdicts=new Map()){
    const atks=(m.attacks||[]).slice().sort((a,b)=>a.order-b.order),total=atks.reduce((s,a)=>s+(Number.isInteger(a.stars)?a.stars:0),0);
    return `<article class="cw-combat-card"><div class="cw-combat-head"><div class="row min-w-0"><img class="th-img" src="${thImg(m.townhallLevel)}" alt=""><div class="min-w-0"><strong>#${m.mapPosition} · ${playerLink(m,enemy)}</strong><p class="note">TH ${m.townhallLevel} · ${atks.length}/${apm} ${uiText("Angriffe")}${confirmed?'':(" "+uiText("· Erfassung unvollständig"))}</p></div></div><div class="cw-attack-result"><strong>${total} ★</strong><small class="note">${uiText("Angriffssterne")}</small></div></div><div class="cw-combat-grid shared-war-slots">${Array.from({length:apm},(_,i)=>attackCell(atks[i],targets,i,phase,confirmed,enemy,m,verdicts.get(m.tag+'|'+atks[i]?.order))).join('')}</div></article>`;
}
export function matchupRow(ours,theirs,odds=null,{phase='inWar',confirmed=true,position=(ours||theirs)?.mapPosition,compacted=false,estimated=false,cwl=false}={}){
    const fit=ours&&theirs?targetDifficulty(ours,theirs,odds):null,reverse=ours&&theirs?targetDifficulty(theirs,ours,odds):null;
    const historic=phase==='ended'||phase==='unconfirmed';
    const cell=(m,enemy)=>{
        const best=m?.bestOpponentAttack;
        const defense=phase!=='preparation'&&m?("<div class=\"war-base-status\"><span class=\"note\">"+uiText("Basisstand")+"</span>")+ (best?starsHtml(best.stars)+'<strong>'+num(best.destructionPercentage,1)+(uiText("% zerstört")+"</strong>"):'<span class="note">'+(confirmed?uiText("Nicht angegriffen"):uiText("Nicht erfasst"))+'</span>')+'</div>':'';
        return warPlayerCell(m,position,{enemy,ownTag:store.session?.tag,link:m?(estimated&&enemy?esc(m.name):playerLink(m,enemy,ours?.tag)):'',detail:defense,empty:uiText("Basis nicht erfasst")});
    };
    const center=warMatchupMetric({fit,reverse,label:compacted||estimated?uiText("Positionsvergleich"):uiText("Spiegelvergleich"),empty:historic?uiText("Kadervergleich"):uiText("Keine Prognose"),historical:historic})+(!historic&&Number.isFinite(reverse?.mu)?("<small class=\"note\">"+uiText("Gegner")+" ")+num(reverse.mu,2)+' ★ erw.</small>':'');
    return warMatchupRow({own:cell(ours,false),enemy:cell(theirs,true),center,quality:historic?'unknown':warMatchupQuality(fit),ownMatchup:ours?.tag===store.session?.tag});

}
export function combatSummary(war,side,phase){
    if(phase==='preparation')return ("<p class=\"note\">"+uiText("Der Kampftag hat noch nicht begonnen.")+"</p>");
    const other=side===war.clan?war.opponent:war.clan,slots=warAttackSlots(war,side),total=war.teamSize*slots.limit;
    const stats=attackStatistics((side.members||[]).flatMap(m=>(m.attacks||[]).map(a=>({stars:a.stars,destruction:a.destructionPercentage}))));
    const usage=slots.remaining===null?null:(total-slots.remaining)/total;
    const tile=(label,value,sub)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${value}</strong><small class="note">${sub}</small></div>`;
    const confirmed=warAttackSlots(war,side).players!==null;
    const bases=other.members||[],known=bases.length===war.teamSize&&confirmed;
    const categories=[[uiText("Nicht angegriffen"),bases.filter(m=>!m.bestOpponentAttack).length,'scout-good'],[uiText("Teilweise zerstört"),bases.filter(m=>m.bestOpponentAttack&&m.bestOpponentAttack.stars<3).length,'scout-warn'],[uiText("3 Sterne"),bases.filter(m=>m.bestOpponentAttack?.stars===3).length,'scout-bad']];
    return `<div class="cw-attack-summary"><h3 class="card-title">${uiText("Kampfleistung ·")} ${esc(side.name||'')}</h3><div class="scout-kpis">${tile(uiText("Angriffsquote"),pc(usage),slots.remaining===null?uiText("Keine bestätigte Gesamtzahl"):(total-slots.remaining)+' / '+total+(" "+uiText("Angriffe")))}${tile(uiText("Dreisternequote"),pc(stats.tripleRate),stats.triples+(" "+uiText("Dreisterneangriffe")))}${tile(uiText("Ø Sterne"),stats.used?num(stats.avgStars,2)+' ★':'—',uiText("Pro bestätigtem Angriff"))}${tile(uiText("Ø Zerstörung"),stats.used?num(stats.avgDestruction,1)+'%':'—',uiText("Pro bestätigtem Angriff"))}</div><div class="cw-attack-charts"><div><h4 class="card-title">${uiText("Angriffsergebnisse")}</h4>${stats.used?`<div class="cw-star-chart">${stats.distribution.map((n,i)=>`<div><strong>${n}</strong><div class="cw-star-bar"><i style="height:${100*n/Math.max(1,...stats.distribution)}%"></i></div><span>${i} ★</span></div>`).join('')}</div>`:("<p class=\"note\">"+uiText("Keine bestätigten Einzelangriffe.")+"</p>")}</div><div><h4 class="card-title">${side===war.opponent?uiText("Unsere Verteidigung"):uiText("Gegnerische Basen")}</h4>${known?`<div class="scout-rush-bar">${categories.map(([label,n,cls])=>`<i class="${cls}" style="width:${100*n/war.teamSize}%" title="${label}: ${n}"></i>`).join('')}</div><div class="scout-rush-legend">${categories.map(([label,n,cls])=>`<div><i class="${cls}"></i><span>${label}</span><b>${n}</b></div>`).join('')}</div>`:("<p class=\"note\">"+uiText("Basisstatus nicht vollständig erfasst.")+"</p>")}</div></div><p class="note">${stats.used} ${uiText("bestätigte Einzelangriffe")}${confirmed?'':(" "+uiText("· Daten unvollständig"))}${uiText(". Angriffssterne sind nicht automatisch zusätzliche Clansterne.")}</p></div>`;
}
export function render(root, { id, current=false }) {
    const state=viewState("war:"+id+":"+current,()=>({side:"plan",filter:"all",sort:"pos"}));
    const war = store.wars.find(w => w.id === id)||store.cwl.flatMap(s=>s.wars||[]).find(w=>w.id===id);
    if (!war) {
        root.innerHTML = `<a class="back-link" href="${esc(backHref('#/wars'))}">${icons.back}${backLabel(tr("Wars"),tr("Back"))}</a><h1 class="page-title">${tr("War not found")}</h1><p class="empty">${tr("This war isn't in the tracked history.")}</p>`;
        return;
    }
    const phase = warPhase(war);
    const season=war.kind==='cwl'?store.cwl.find(s=>s.season===war.season):null;
    const published=season&&store.warPlans?.cwlPublished?.[season.season.slice(0,7)]?.published;
    const roundData=season?resolveCwlRound({season,clan:store.clan,round:war.round,published}):null;
    let odds=null;try{odds=memberOdds(war);}catch{}
    const apm = war.attacksPerMember || (war.kind==='cwl'?1:2);
    const hasPlan = planApplies(war);
    const views = warLineupViews(war);
    if (state.lastWar !== id || state.lastCurrent !== current || !views.some(v=>v.value===state.side)) state.side = views[0].value;
    state.lastWar = id;
    state.lastCurrent=current;
    const comparison=war.kind==='cwl'?roundComparison({fixed:true,war},[],war.teamSize):null;
    const displayRoster=(side,key)=>comparison?comparison.rows.filter(r=>r[key]).map(r=>({...r[key],mapPosition:r.position})):side.members;
    const ourMap=new Map(displayRoster(war.clan,'ours').map(m=>[m.tag,m]));
    const theirMap=new Map(displayRoster(war.opponent,'enemy').map(m=>[m.tag,m]));

    const attacksOf = (list) => list.flatMap(m => m.attacks || []);
    const ourAtks = attacksOf(war.clan.members), theirAtks = attacksOf(war.opponent.members);
    const avg = (arr, k) => arr.length ? arr.reduce((s, a) => s + a[k], 0) / arr.length : null;
    const triples = (arr) => arr.filter(a => a.stars === 3).length;
    const left = (list) => list.reduce((s, m) => s + apm - (m.attacks || []).length, 0);
    const cleanup = war.opponent.members.filter(m => { const s = m.bestOpponentAttack?.stars ?? 0; return s > 0 && s < 3; }).length;
    const untouched = war.opponent.members.filter(m => !m.bestOpponentAttack).length;

    root.innerHTML = `
        ${current?'':war.kind === 'cwl'
            ? `<a class="back-link" href="${esc(backHref('#/cwl/'+encodeURIComponent(war.season)))}">${icons.back}${backLabel(tr("CWL"),tr("Back"))}</a>`
            : `<a class="back-link" href="${esc(backHref('#/wars'+(phase==='ended'||phase==='unconfirmed'?'/history':'')))}">${icons.back}${backLabel(tr("Wars"),tr("Back"))}</a>`}
        <div class="page-head">
            <div><h1 class="page-title">${current?tr("Current war"):tr("vs {0}", esc(war.opponent.name))}</h1>
            <p class="page-sub">${tr("Battle day {0} – {1}", fmtWhen(parseCoc(war.startTime)), fmtWhen(parseCoc(war.endTime)))} · ${war.kind === 'cwl' ? tr("CWL round {0}", war.round) : tr("Regular war")} · ${war.teamSize} v ${war.teamSize}</p></div>
            ${exportButtons()}
        </div>
        ${current?warNav('current'):''}
        <div class="stack cw-layout">
            ${personalWarHtml(war,personalMember(store.session,store.clan?.memberList||[]))}
            ${warHero(war, { link: false, review: true, combatDetail:true,overview:true,roundDashboard:true,roundData })}
            <section class="card" aria-labelledby="roster-h">
                <div class="card-head"><h2 class="card-title" id="roster-h">${tr("Line-up")}</h2></div>
                ${seg('side', tr("View"), views, state.side, { submenu: true })}
                ${war.kind==='cwl'?cwlPlanOutput(war,odds,published,roundData):hasPlan?planCardHtml(war,{embedded:true}):''}
                <div data-roster-panel>
                <div class="controls" style="margin:12px 0">
                    <div data-attack-filters>${chips('filter', tr("Filter members"), [{ value: 'all', label: tr("Everyone") }, { value: 'left', label: phase==='ended'?uiText("Verpasste Angriffe"):tr("Attacks left") }, { value: 'noTriple', label: tr("No three-star") }], state.filter)}</div><div data-matchup-filters hidden>${chips('matchFilter',uiText("Basisfilter"),[{value:'all',label:uiText("Alle")},{value:'open',label:uiText("Offene Gegnerbasen")},{value:'critical',label:uiText("Kritische Matchups")},{value:'done',label:uiText("3 Sterne")}],'all')}</div>
                    ${select('sort', tr("Sort"), [{ value: 'pos', label: tr("Map position") }, { value: 'stars', label: tr("Stars") }, { value: 'th', label: tr("Town Hall") }], state.sort, { hideLabel: true })}

                </div>
                <div id="rosterHead"></div>
                <div id="roster"></div>
                </div>
            </section>
        </div>`;

    const roster = mountPagedList(root.querySelector('#roster'), { className: 'roster', pageSize: 10, noun: 'bases', emptyHtml: ("<p class=\"empty\">" + tr("No members match this filter.") + "</p>") });
    const head = root.querySelector('#rosterHead');
    let matchFilter='all';
    const draw = () => {
        const showPlan = state.side==='plan';
        const plan = root.querySelector('[data-plan-card]');
        if(plan) plan.hidden = !showPlan;
        root.querySelector('[data-roster-panel]').hidden = showPlan;
        if(showPlan) return;
        root.querySelector('#roster').hidden=false;root.querySelector('[data-roster-panel] .controls').hidden=false;
        root.querySelector('[data-matchup-filters]').hidden=state.side!=='matchup';
        root.querySelector('[data-attack-filters]').hidden=state.side==='matchup';
        root.querySelector('[data-select=sort]').closest('label').hidden=state.side==='matchup';
        if (state.side === 'matchup') {
            const n = war.teamSize;
            const byPos = (list) => new Map(list.map(m => [m.mapPosition, m]));
            const a = byPos(war.clan.members), b = byPos(war.opponent.members);
            const comparison=war.kind==='cwl'?roundComparison({fixed:true,war},[],n):{compacted:false,rows:Array.from({length:n},(_,i)=>({position:i+1,ours:a.get(i+1),enemy:b.get(i+1)}))};
            const known=warAttackSlots(war,war.clan).players!==null&&warAttackSlots(war,war.opponent).players!==null;
            head.innerHTML='<p class="note">'+(comparison.compacted?uiText("CWL-Aufstellungsreihenfolge nach gespeicherten Kartenpositionen. Nummerierung innerhalb der jeweiligen Kriegsaufstellung; dies ist keine bestätigte Spiegelzuweisung."):uiText("Spiegelvergleich, unabhängig vom zugewiesenen Kriegsplan."))+(" "+uiText("Prognosen und tatsächlicher Basisstand sind getrennt.")+"</p>");
            roster.setItems(comparison.rows.filter(r=>r.ours||r.enemy).filter(({ours:x,enemy:y})=>matchFilter==='all'||matchFilter==='open'&&known&&y&&(y.bestOpponentAttack?.stars??0)<3||matchFilter==='done'&&y?.bestOpponentAttack?.stars===3||matchFilter==='critical'&&x&&y&&['warn','loss'].includes(targetDifficulty(x,y,odds).tone)).map(({position,ours,enemy})=>matchupRow(ours,enemy,odds,{phase,confirmed:known,position,compacted:comparison.compacted,cwl:war.kind==='cwl'})));
            return;
        }
        const side=state.side==='us'?war.clan:war.opponent;
        head.innerHTML=combatSummary(war,side,phase);
        if(phase==='preparation'){root.querySelector('#roster').hidden=true;root.querySelector('[data-roster-panel] .controls').hidden=true;return;}
        const confirmed=warAttackSlots(war,side).players!==null;
        const saved=store.warPlans?.plans?.[war.id];
        const verdicts=store.session?.shared===true&&state.side==='us'&&saved&&!saved.frozen?new Map(auditWarPlan(war,saved).rows.filter(r=>r.attack).map(r=>[r.attacker.tag+'|'+r.attack.order,r])):new Map();
        const list = [...(state.side==='us'?ourMap:theirMap).values()];
        const targets = state.side === 'us' ? theirMap : ourMap;
        const stars = (m) => (m.attacks || []).reduce((s, x) => s + x.stars, 0);
        const rows = list
            .filter(m => state.filter === 'all'
                || (state.filter === 'left' && confirmed && (m.attacks || []).length < apm)
                || (state.filter === 'noTriple' && !(m.attacks || []).some(x => x.stars === 3)))
            .sort(state.sort === 'stars' ? (x, y) => stars(y) - stars(x) || x.mapPosition - y.mapPosition
                : state.sort === 'th' ? (x, y) => y.townhallLevel - x.townhallLevel || x.mapPosition - y.mapPosition
                : (x, y) => x.mapPosition - y.mapPosition);
        roster.setItems(rows.map(m => rosterRow(m, targets, apm,state.side==='them',phase,confirmed,verdicts)));
    };
    bindToggle(root,'matchFilter',v=>{matchFilter=v;draw();});
    bindToggle(root, 'side', v => { state.side = v; draw(); });
    bindToggle(root, 'filter', v => { state.filter = v; draw(); });
    bindSelect(root, 'sort', v => { state.sort = v; draw(); });
    draw();
    if(hasPlan)mountPlanCard(root, war,{readOnly:true});
    if(war.kind==='cwl')bindCwlOpponentProfiles(root,season||{wars:[war]});
    root.addEventListener('click',event=>{
        const button=event.target.closest('[data-enemy-profile]');if(!button)return;
        const enemy=theirMap.get(button.dataset.enemyProfile),own=ourMap.get(button.dataset.own);
        if(enemy)openLiveOpponent(war,enemy.tag,own?targetDifficulty(own,enemy,odds):null,{matchupContext:state.side==='matchup'?uiText("Basisvergleich"):state.side==='plan'?uiText("Angriffsplan"):uiText("Tatsächlicher Angriff")});
    });

    // Export: one row per attack for both sides.
    const rowsFor = (attackers, defenders, side) => attackers.flatMap(m => (m.attacks || []).map(a => {
        const d = defenders.get(a.defenderTag);
        return [side, m.mapPosition, m.name, m.townhallLevel, d?.mapPosition, d?.name, d?.townhallLevel, a.stars, a.destructionPercentage, a.order, a.duration];
    }));
    const header = [tr("Side"), tr("Pos"), tr("Attacker"), 'TH', tr("Target pos"), tr("Target"), tr("Target TH"), tr("Stars"), tr("Destruction %"), tr("Order"), tr("Duration (s)")];
    const body = () => [...rowsFor(war.clan.members, theirMap, war.clan.name), ...rowsFor(war.opponent.members, ourMap, war.opponent.name)].sort((a, b) => a[9] - b[9]);
    const title = tr("War vs {0}", war.opponent.name);
    bindExports(root, {
        xlsx: () => exportExcel(title, [
            { name: tr("Attacks"), header, body: body() },
            { name: tr("Summary"), header: ['', war.clan.name, war.opponent.name], body: [
                [tr("Stars"), war.clan.stars, war.opponent.stars],
                [tr("Destruction %"), war.clan.destructionPercentage, war.opponent.destructionPercentage],
                [tr("Attacks used"), war.clan.attacks || 0, war.opponent.attacks || 0]
            ] }
        ]),
        pdf: () => exportPdf(title, `${fmtDate(parseCoc(war.startTime))} · ${war.clan.stars}–${war.opponent.stars} · ${num(war.clan.destructionPercentage, 1)}% vs ${num(war.opponent.destructionPercentage, 1)}%`, [{ header, body: body() }])
    });

    fillPredictions(root, { detailed: store.session?.shared===true });
    if(season&&phase==='inWar'&&store.session?.shared===true){
        const hero=root.querySelector('.dashboard-unified-war');
        hero.insertAdjacentHTML('afterend','<details class="card war-analysis-detail"><summary>Prognoseverlauf · Rekonstruktion</summary><div data-timeline></div></details>');
        drawTimeline(hero.nextElementSibling,war);
    }
    let forecastWorker=null;
    if(season&&['preparation','inWar'].includes(phase))try{
        const job=forecastWorker=new Worker(new URL('../cwl-simulation-worker.js',import.meta.url),{type:'module'});
        const update=result=>{
            job.terminate();
            const hero=root.querySelector('.dashboard-unified-war');if(!hero?.isConnected||hero.getAttribute('aria-label')!==documentLabel)return;
            const data=resolveCwlRound({season,clan:store.clan,round:war.round,published,forecast:result});
            hero.outerHTML=warHero(war,{link:false,review:true,overview:true,roundDashboard:true,roundData:data,forecast:result?.rounds?.find(r=>r.round===war.round)??null});
        };
        const documentLabel=root.querySelector('.dashboard-unified-war')?.getAttribute('aria-label');
        job.onmessage=({data})=>update(data.result);job.onerror=()=>update(null);
        job.postMessage({overview:true,season,clan:store.clan,published,historyWars:[...store.wars,...store.cwl.flatMap(s=>s.wars||[])],archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles});
    }catch{}
    document.title = tr("{0} · Clan Stats", title);
    mountMemberTargets(root);
    const stopCountdowns=startCountdowns(root);
    return ()=>{forecastWorker?.terminate();stopCountdowns();};
}
