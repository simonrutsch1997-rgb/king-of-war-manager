import {rushRiskHtml,riskBadge} from './rushRisk.js';
import {profileDashboard,dateMs} from '../player-dashboard.js';
import {chart,lineConfig,cssVar} from '../charts.js';
import {addDays,daysBetween} from '../stats.js';
import {performanceProfiles} from '../member-performance.js';
import { t as tr } from "../i18n.js";
/**
 * Player profile: tenure, war record, raids, donations over time and every attack.
 */
import { store, members, fetchPlayer, canViewMemberValue, canViewMemberSettings, isPrimaryAdmin } from '../store.js';
import {activityBadge} from '../member-activity.js';
import {readManagementAssessment} from '../management-data.js';
import {ruleDetailsHtml,noteMeta} from './managementDetails.js';
import {recommendationLabels,recommendationTones} from '../management-assessment.js';
import {renderAccountSummary,renderLeagueSummary,renderLeagueRankKpi,renderClanSummary,renderCompactLeagueComparison} from './playerSummary.js';
import {villageHistoryHtml,mountVillageImport} from './villageHistory.js';
import {leagueCatalog} from '../league-reference.js';
import { leagueHistory } from '../player-history-summary.js';
import { newMemberBadge } from '../member-new.js';
import { mountPlayerDashboard } from './playerDashboard.js';
import { statuses } from '../activity-data.js';
import { renderPlayerArchive } from './playerArchive.js';
import {valueDetailsHtml} from './memberValue.js';
import { loadOffense, offenseDetails } from '../scouting.js';
import { esc, num, pct, thImg, roleNames, fmtDate, fmtDay, parseCoc, starsHtml, icons } from '../util.js';
import { kpi, mountTable, exportButtons, tableData } from '../ui.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';

export function render(root, { tag }) {
    const showValue = canViewMemberValue();
    const ownProfile=store.session?.tag===tag&&store.session?.role!=='guest';
    const canImport=isPrimaryAdmin()||ownProfile;
    const current = members().find(m => m.tag === tag);
    root.innerHTML = `<a class="back-link" href="#/members">${icons.back}${tr("Members")}</a><p class="empty">${tr("Loading player…")}</p>`;
    let cancelled = false;

    fetchPlayer(tag).then(({ daily }) => {
        if (cancelled) return;
        const last = daily[daily.length - 1];
        const name = current?.name || last?.name || tag;
        const th = current?.townHallLevel || last?.town_hall;
        const role = current?.role || last?.role;
        const joined = store.history?.joinedAt?.[tag];

        const warMap=new Map([...store.cwl.flatMap(s=>s.wars||[]),...store.wars].filter(w=>w.id).map(w=>[w.id,w]));
        const evidence={tag,clan:store.clan?.tag,wars:[...warMap.values()],archiveWars:store.session?.tag===tag?(store.personalCombatWars??store.archiveWars):store.archiveWars};
        let attacks=[],matchup=[];
        const refreshCombat=archive=>{
            const d=profileDashboard({...evidence,archive},{days:'all',scope:'all'});
            attacks=d.attacks.map(a=>({date:new Date(dateMs(a.date)),opponent:a.enemy,kind:a.kind.toLowerCase(),defPos:a.defender,defTh:a.target,myTh:a.th,stars:a.stars,dest:a.destruction})).reverse();
            const groups=new Map();
            for(const a of d.attacks){if(!Number.isInteger(a.th)||!Number.isInteger(a.target))continue;const key=[a.kind,a.th,a.target].join('|'),r=groups.get(key)||{kind:a.kind.toLowerCase(),th:a.th,targetTh:a.target,n:0,stars:0,dest:0,triples:0};r.n++;r.stars+=a.stars;r.dest+=a.destruction;r.triples+=Number(a.stars===3);groups.set(key,r);}
            matchup=[...groups.values()];
        };
        refreshCombat();
        const raids = store.raids.filter(r=>r.state==='ended').map(r => ({ raid: r, m: (r.members || []).find(x => x.tag === tag) })).filter(x => x.m);
        const leagueRows=leagueHistory(daily);

        const tenure = current
            ? (joined ? (joined.beforeTracking ? tr("In the clan since before {0}", fmtDate(joined.date)) : tr("Joined {0}", fmtDate(joined.date))) : '')
            : (last ? tr("Left the clan · last seen {0}", fmtDate(last.date)) : tr("Not in any recorded roster"));

        root.innerHTML = `
            <a class="back-link" href="#/members">${icons.back}${tr("Members")}</a>
            <div class="page-head player-profile-head">
                <div class="player-profile-identity">
                    <div class="player-profile-townhall"><img id="playerTownHall" src="${thImg(th)}" alt="${tr("Town Hall {0}", th)}"></div>
                    <div class="player-profile-copy"><h1 class="page-title" id="playerName">${esc(name)}</h1>
                    <p class="page-sub" id="playerIdentity">${esc(tag)} · TH${th ?? '?'} · ${roleNames[role] || (last?tr("Former member"):tr("Player"))}${current ? ` · XP ${current.expLevel}` : ''}</p>
                    <p class="page-sub ${current ? '' : 'down'}">${tenure}</p><div id="plStatus" class="row-wrap">${current?newMemberBadge(joined):''}<span id="plRuleStatus" class="row-wrap"></span>${current&&showValue?`<span id="plRecommendation" class="row-wrap"></span><span id="plActivityStatus" class="row-wrap">${activityBadge(null,true)}</span>`:""}</div></div>
                </div>
                ${showValue&&(current||last)?'<button class="btn btn-primary" id="playerNoteJump" type="button" aria-controls="playerNoteForm" aria-expanded="false">Notiz erstellen</button>':''}
                ${exportButtons()}
            </div>
            <div class="stack player-profile-layout"><nav class="seg submenu member-subnav" id="playerProfileNav" aria-label="${tr('Player')}">${[['overview','Overview'],['combat','Combat'],...(showValue||ownProfile?[['activity','Activity']]:[]),['development','Ausbau'],['history','History'],...(showValue?[['management','Bewertung']]:[])].map(([id,label])=>`<button type="button" data-profile-tab="${id}" aria-pressed="${id==='overview'}">${tr(label)}</button>`).join('')}</nav>
            <div class="stack player-profile-sections">
                ${showValue&&(current||last)?`<section class="card player-notes-card" data-profile-section="overview" id="playerNotes"><div class="card-head"><div><h2 class="card-title">Interne Notizen</h2><p class="card-sub">Nur für Admins sichtbar</p></div></div><form class="stack" id="playerNoteForm" hidden><label class="field"><span>Neue Notiz</span><textarea class="input" name="text" maxlength="1000" required placeholder="Notiz zum Spieler…"></textarea></label><div class="row-wrap"><button class="btn btn-primary" type="submit">Notiz speichern</button><button class="btn" type="button" id="playerNoteCancel">Abbrechen</button></div></form><p class="note" id="playerNoteMessage" role="status" hidden></p><div id="playerNoteList"><p class="note">Laden…</p></div></section>`:''}
                ${current&&showValue?`<section class="card" id="playerManagementAssessment" data-profile-section="management" hidden><p class="note">${tr("Loading…")}</p></section>`:""}
                ${current&&showValue?'<section class="card" data-profile-section="overview" id="playerQuickAssessment"><p class="note">'+tr('Loading…')+'</p></section>':''}
                <div id="playerDashboard" class="stack"></div>
                <section id="playerLeagueRank" data-profile-section="overview" class="kpi player-league-rank"></section>
                <div id="playerArchive" hidden class="stack"><p class="note">${tr("Loading player archive…")}</p></div>
                <section class="card ps-card" id="playerLeagueHistory" data-profile-section="history" hidden></section><section class="card ps-card" id="playerAccountSummary" data-profile-section="development" hidden></section>
                <section class="card ps-card" id="playerClanHistory" data-profile-section="history" hidden></section>
                ${current&&showValue?`<details class="card" data-profile-section="management" hidden><summary class="card-title">${tr("Clan value")}</summary><a class="btn" href="#/members/value">${tr(canViewMemberSettings()?"Clan value weighting":"Clan value ranking")}</a><div id="playerValue"><p class="note">${tr("Loading…")}</p></div></details>`: ''}
                <section class="card" data-profile-section="development" hidden><h2 class="card-title">${tr("Offense")}</h2><div id="playerOffense"><p class="note">${tr("Loading…")}</p></div></section>
                ${showValue||ownProfile?`<section class="card" data-profile-section="development" hidden><h2 class="card-title">${tr("Village progress")}</h2>${canImport?'<div id="playerVillageImport"></div>':''}<div id="playerVillageHistory"><p class="note">${tr("Loading…")}</p></div></section>`: ""}
                <details class="card" id="playerTrackingDetails" data-profile-section="history" hidden><summary class="card-title">${tr('Detailed statistics and archives')}</summary><div class="stack"><div id="playerArchiveDetails" class="stack"></div>
                </div></details>
                <details class="card" id="playerCombatDetails" data-profile-section="combat" hidden><summary class="card-title">Angriffsdetails</summary><div class="stack">
                <section class="card" aria-labelledby="matchup-h"><div class="card-head"><div><h2 class="card-title" id="matchup-h">${tr("Historical TH matchups")}</h2><p class="card-sub">${tr("All recorded completed attacks; separate historical TH and CW/CWL.")}</p></div></div><div id="plMatchups"></div></section>
                <section class="card" aria-labelledby="atk-h"><div class="card-head"><div><h2 class="card-title" id="atk-h">${tr("War attacks")}</h2><p class="card-sub">Abgeschlossene, erfasste Angriffe</p></div></div><div id="plAttacks"></div></section>
                </div></details>
                ${raids.length ? `<section class="card" data-profile-section="activity" hidden aria-labelledby="raid-h"><div class="card-head"><div><h2 class="card-title" id="raid-h">${tr("Raid Weekends")}</h2></div></div><div id="plRaids"></div></section>` : ''}

                ${current&&isPrimaryAdmin()?`<details class="card" data-profile-section="management" hidden><summary class="card-title">${tr("Administrator role")}</summary><div id="playerAdminRole"><p class="note">${tr("Loading…")}</p></div></details>`:""}
            </div></div>`;

        let reference,leagueContext,warClans=[],village=null,accountProfile=null;
        const league=current?.leagueTier||(last?.league_id?{id:last.league_id,name:last.league_name,iconUrls:{small:last.league_icon}}:null);
        const catalog=leagueCatalog(members(),daily,league);
        const clan=current?{tag:store.clan?.tag,name:store.clan?.name,joined:joined&&!joined.beforeTracking?joined.date:null}:null;
        const drawLeague=()=>{const options={reference,context:leagueContext,current:leagueContext?.demo&&leagueContext.current?leagueContext.current:league,th,local:leagueRows,isCurrent:!!current,catalog};renderLeagueSummary(root.querySelector('#playerLeagueHistory'),options);renderLeagueRankKpi(root.querySelector('#playerLeagueRank'),options);renderCompactLeagueComparison(root.querySelector('#pd-overview-league'),options);};
        const drawClan=()=>renderClanSummary(root.querySelector('#playerClanHistory'),leagueContext,clan,warClans);
        const drawAccount=()=>renderAccountSummary(root.querySelector('#playerAccountSummary'),accountProfile,village);
        const get=url=>fetch(url,{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject()).catch(()=>null);
        drawLeague();drawClan();drawAccount();
        get('api/scouting/league-reference').then(r=>{if(!cancelled){reference=r;drawLeague();}});
        get('api/scouting/player-context/'+encodeURIComponent(tag)).then(r=>{if(!cancelled){leagueContext=r;drawLeague();drawClan();}});
        if(showValue||ownProfile)get('api/village-history/'+encodeURIComponent(tag)).then(r=>{if(!cancelled){village=r;drawAccount();root.querySelector('#playerVillageHistory').innerHTML=r?villageHistoryHtml(r):'<p class="note">'+tr('Village history unavailable.')+'</p>'; }});
        const roleBox=root.querySelector('#playerAdminRole');
        if(roleBox){
            const url='api/player-admin/'+encodeURIComponent(tag);
            const loadRole=async()=>{
                try{
                    const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error();
                    const {admin}=await r.json();if(cancelled)return;
                    roleBox.innerHTML=`<div class="row-wrap"><span class="badge">${tr(admin?'Management access':'Member')}</span><button type="button" class="btn">${tr(admin?'Revoke management access':'Grant management access')}</button></div><p class="note" role="status"></p>`;
                    const btn=roleBox.querySelector('button');
                    btn.addEventListener('click',async()=>{
                        if(!confirm(tr(admin?'Revoke administrator rights?':'Appoint administrator?')))return;
                        btn.disabled=true;
                        try{const r=await fetch(url,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({admin:!admin})});if(!r.ok)throw Error();await loadRole();}
                        catch{if(!cancelled){btn.disabled=false;roleBox.querySelector('[role=status]').textContent=tr('Could not update administrator role.');}}
                    });
                }catch{if(!cancelled)roleBox.textContent=tr('Could not load administrator role.');}
            };void loadRole();
        }
        const dashboard=mountPlayerDashboard(root.querySelector('#playerDashboard'),{
            tag,archiveWars:store.session?.tag===tag?(store.personalCombatWars??store.archiveWars):store.archiveWars,ownProfile,performance:showValue?performanceProfiles([...warMap.values()],store.clan?.tag,new Date().toISOString().replace(/[-:]/g,''),[{tag,th}],store.archiveWars,{matchupProfiles:store.matchupProfiles}).get(tag):null,showValue,showActivity:!!current&&showValue,clan:store.clan?.tag,defaultScope:current&&joined?.beforeTracking===false?'all':'own',daily,wars:[...warMap.values()],raids:store.raids,games:store.games,memberDates:store.memberDates
        });
        const dashboardRoot=root.querySelector('#playerDashboard');
        drawLeague();
        const importRoot=root.querySelector('#playerVillageImport');if(importRoot)mountVillageImport(importRoot,{tag,alive:()=>!cancelled,onSaved:data=>{village=data;drawAccount();root.querySelector('#playerVillageHistory').innerHTML=villageHistoryHtml(data);}});
        const rank=root.querySelector('#playerLeagueRank');rank.removeAttribute('data-profile-section');dashboardRoot.querySelector('#profileDashboardKpis').append(rank);
        const sections=root.querySelector('.player-profile-sections');sections.prepend(dashboardRoot);
        const quick=root.querySelector('#playerQuickAssessment'),notes=root.querySelector('#playerNotes');if(quick){quick.removeAttribute('data-profile-section');dashboardRoot.querySelector('#pd-overview-grid').append(quick);}if(notes)dashboardRoot.after(notes);
        const activateTab=id=>{
            for(const section of root.querySelectorAll('[data-profile-section]'))section.hidden=!section.dataset.profileSection.split(' ').includes(id);
            for(const button of root.querySelectorAll('[data-profile-tab]'))button.setAttribute('aria-pressed',String(button.dataset.profileTab===id));
            dashboard.update({tab:id});
        };
        root.querySelector('#playerProfileNav').addEventListener('click',e=>{const b=e.target.closest('[data-profile-tab]');if(b)activateTab(b.dataset.profileTab);});
        dashboard.update({openHistory:()=>activateTab('history'),openCombat:()=>activateTab('combat'),openTab:activateTab});
        activateTab('overview');
        const noteForm=root.querySelector('#playerNoteForm');
        if(noteForm){
            const list=root.querySelector('#playerNoteList'),msg=root.querySelector('#playerNoteMessage'),button=noteForm.querySelector('[type=submit]'),jump=root.querySelector('#playerNoteJump'),cancel=root.querySelector('#playerNoteCancel');
            const setEditor=open=>{noteForm.hidden=!open;jump.setAttribute('aria-expanded',String(open));};
            const status=text=>{msg.textContent=text;msg.hidden=!text;};
            const loadNotes=async()=>{
                try{
                    const r=await fetch('api/activity-monitor?tag='+encodeURIComponent(tag),{cache:'no-store',credentials:'same-origin'});
                    if(!r.ok)throw Error();const data=await r.json();if(cancelled)return;
                    list.innerHTML=(data.notes||[]).map(n=>`<article class="monitor-note"><div class="row-wrap"><span class="badge ${n.kind==='warning'?'warn':'draw'}">${({note:'Notiz',warning:'Verwarnung',absence:'Abwesenheit'})[n.kind]||'Notiz'}</span><span class="note">${noteMeta(n)}</span></div><p>${esc(n.text)}</p>${n.kind==='absence'?'<p class="note">'+esc(n.start_date)+' – '+esc(n.end_date)+'</p>':''}</article>`).join('')||'<p class="note">Noch keine Notizen.</p>';
                }catch{if(!cancelled)list.textContent='Notizen nicht verfügbar.';}
            };
            noteForm.addEventListener('submit',async e=>{e.preventDefault();button.disabled=true;cancel.disabled=true;jump.disabled=true;status('Speichern…');try{
                const r=await fetch('api/activity-monitor',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({tag,kind:'note',text:noteForm.elements.text.value})});
                if(!r.ok)throw Error();if(cancelled)return;noteForm.reset();setEditor(false);status('Notiz gespeichert.');await loadNotes();
            }catch{if(!cancelled)status('Notiz konnte nicht gespeichert werden.');}finally{if(!cancelled){button.disabled=false;cancel.disabled=false;jump.disabled=false;}}});
            jump.addEventListener('click',()=>{activateTab('overview');setEditor(true);status('');noteForm.elements.text.focus();noteForm.scrollIntoView({block:'center',behavior:'smooth'});});
            cancel.addEventListener('click',()=>{noteForm.reset();setEditor(false);status('');jump.focus();});
            void loadNotes();
        }

        if(current&&showValue)readManagementAssessment().then(result=>{
            if(cancelled)return;
            const row=result.rows.find(r=>r.tag===tag);if(!row)return;
            const assessment={activity:row.inactivity,daysWithoutEvidence:row.days,lastEvidence:row.lastEvidence};
            root.querySelector('#plActivityStatus').innerHTML=activityBadge(assessment.activity,true);
            const status=statuses[row.status];
            root.querySelector('#plRuleStatus').innerHTML='<span class="badge '+status[0]+'">'+tr(status[1])+'</span>';
            root.querySelector('#plRecommendation').innerHTML='<span class="badge '+recommendationTones[row.recommendation]+'">'+tr(recommendationLabels[row.recommendation])+'</span>';
            dashboard.update({activity:assessment,value:row.value,cgTarget:result.doc.settings.rules.games.enabled?result.doc.settings.rules.games.value:null});

            root.querySelector('#playerQuickAssessment').innerHTML=`<div class="card-head"><h2 class="card-title">Management</h2><button type="button" class="btn">Details</button></div><p><span class="badge ${recommendationTones[row.recommendation]}">${tr(recommendationLabels[row.recommendation])}</span></p><div class="profile-summary-rows"><div><span>Defensivrisiko</span><b>${riskBadge(row.rush?.defense)}</b></div><div><span>Regelverstöße</span><b class="${row.failures?'down':''}">${row.failures}</b></div><div><span>Verwarnungen</span><b>${result.monitor?row.notes.filter(n=>n.kind==='warning').length:'—'}</b></div><div><span>Spendenverhältnis</span><b>${row.donated==null||row.received==null?'—':row.received===0?(row.donated>0?num(row.donated)+' : 0':'—'):num(row.donated/row.received,1)+' : 1'}</b></div></div><p class="note">${tr('Evaluation period: last {0} days',result.doc.settings.periodDays)}</p>`;
            root.querySelector('#playerQuickAssessment button').addEventListener('click',()=>activateTab('management'));
            root.querySelector('#playerManagementAssessment').innerHTML=`<div class="card-head"><div><h2 class="card-title">${tr('Management assessment')}</h2><p class="card-sub">${tr('Evaluation period: last {0} days',result.doc.settings.periodDays)}</p></div><a class="btn" href="#/members/assessment">${tr('Activity monitoring')}</a></div><div class="kpis">${kpi('Score',row.value?.score==null?'—':num(row.value.score,1)+'/100',row.value?tr('Data coverage: {0}%',num(row.value.coverage,0)):'—')}<div><span class="badge ${recommendationTones[row.recommendation]}">${tr(recommendationLabels[row.recommendation])}</span><p class="note">${tr('Warnings')}: ${result.monitor?row.notes.filter(n=>n.kind==='warning').length:'—'}</p></div></div>${rushRiskHtml(row.rush)}${row.recruitment?`<section class="profile-management-rules"><h3 class="card-title">${tr('Recruitment assessment')}</h3><div class="kpis">${kpi('Eigene Prognose',num(row.recruitment.expected,2))}${kpi('Clan-Ø',num(row.recruitment.baseline,2))}${kpi('Wachstumsziel',num(row.recruitment.goal,2))}${kpi('Aufstiegsprognose / Clan',num(row.recruitment.promotionExpected,2)+(row.recruitment.promotionEstimated?' ~':'')+' / '+num(row.recruitment.promotionBaseline,2))}</div><p class="note">${esc(row.recruitment.nextLeague||'—')} · ${row.recruitment.samples} Vergleichsangriffe · ${row.recruitment.peerCount} Vergleichsspieler${row.recruitment.promotionEstimated?' · ~ Aufstiegsszenario aus belegtem Leistungsrückstand geschätzt':''}</p></section>`:''}<div class="profile-management-rules"><h3 class="card-title">${tr('Rule details')} · ${row.failures}</h3>${ruleDetailsHtml(row,result.doc.settings)}</div><p class="note">${tr('Recommendations are advisory. No automatic removal.')}</p>`;

            const snapshots=result.monitor?.history||[];
            if(snapshots.length){
                const first=snapshots[0].date,last=snapshots.at(-1).date;
                const days=Array.from({length:Math.min(90,daysBetween(first,last)+1)},(_,i)=>addDays(last,i-Math.min(90,daysBetween(first,last)+1)+1));
                const byDay=new Map(snapshots.map(h=>[h.date,h]));
                const values=days.map(d=>byDay.get(d)?.rows.find(r=>r.tag===tag)?.score??null);
                const box=document.createElement('section');box.className='profile-management-rules';
                box.innerHTML='<h3 class="card-title">Score-Verlauf</h3><div class="chart-box"><canvas aria-label="Historischer Score"></canvas></div><p class="note">Tägliche Momentaufnahmen nach damaliger Score-Gewichtung; fehlende Daten bleiben leer.</p>';
                root.querySelector('#playerManagementAssessment').append(box);
                const config=lineConfig(days,values,{label:'Score',color:cssVar('--accent-solid'),yMin:0,yMax:100});
                config.data.datasets[0].spanGaps=false;
                config.options.plugins.tooltip.callbacks.afterTitle=items=>{const rev=byDay.get(days[items[0]?.dataIndex])?.valueRevision;return rev==null?'':'Score-Revision '+rev;};
                chart(box.querySelector('canvas'),config);
            }
            root.querySelector('#playerValue').innerHTML=row.value?valueDetailsHtml(row.value):'<p class="note">'+tr('No data')+'</p>';
        }).catch(()=>{if(!cancelled){for(const id of ['#playerValue','#playerManagementAssessment','#playerQuickAssessment'])root.querySelector(id).innerHTML='<p class="note">'+tr('No data')+'</p>';}});
        void renderPlayerArchive(root.querySelector('#playerArchive'),tag,()=>!cancelled,archive=>{dashboard.update({archive});refreshCombat(archive);attackTable.setRows(attacks);matchTable.setRows(matchup);warClans=archive?.clans||[];drawClan();},root.querySelector('#playerArchiveDetails'),{profile:true});
        loadOffense([current||{tag,townHallLevel:th}],data=>{
            if(cancelled)return;
            const p=data[tag];accountProfile=p;drawAccount();dashboard.update({profile:p});
            root.querySelector('#playerOffense').innerHTML=offenseDetails(p);
            if(!current&&p?.name){
                root.querySelector('#playerName').textContent=p.name;
                if(p.th){const image=root.querySelector('#playerTownHall');image.src=thImg(p.th);image.alt=tr('Town Hall {0}',p.th);}
                root.querySelector('#playerIdentity').textContent=tag+' · TH'+(p.th??'?')+(p.clan?.name?' · '+p.clan.name:'');
            }
        },()=>!cancelled);
        const atkCols = [
            { key: 'date', label: tr("Date"), value: r => r.date.getTime(), render: r => `${fmtDay(r.date)}${r.kind === 'cwl' ? (" <span class=\"badge gold\">" + tr("CWL") + "</span>") : ''}`, exportValue: r => r.date.toISOString().slice(0, 10) },
            { key: 'opp', label: tr("Opponent"), value: r => r.opponent, render: r => esc(r.opponent||"—") },
            { key: 'target', label: tr("Target"), value: r => r.defPos, render: r => `${esc(r.defPos ?? '?')} · TH${r.defTh ?? '?'}`, exportValue: r => `#${r.defPos} TH${r.defTh}` },
            { key: 'diff', label: tr("TH diff"), num: true, value: r => r.defTh != null && r.myTh != null ? r.defTh - r.myTh : null, render: r => r.defTh != null && r.myTh != null ? (r.defTh - r.myTh > 0 ? `+${r.defTh - r.myTh}` : `${r.defTh - r.myTh}`) : '—' },
            { key: 'stars', label: tr("Stars"), num: true, value: r => r.stars, render: r => starsHtml(r.stars) },
            { key: 'dest', label: tr("Destruction"), num: true, value: r => r.dest, render: r => `${r.dest}%` }
        ];
        const matchCols=[
            {key:'kind',label:tr('Wars'),value:r=>r.kind==='cwl'?'CWL':'CW'},
            {key:'th',label:tr('Attacker TH'),num:true,value:r=>r.th,render:r=>'TH'+r.th},
            {key:'target',label:tr('Target'),num:true,value:r=>r.targetTh,render:r=>'TH'+r.targetTh+' ('+(r.targetTh===r.th?'±0':r.targetTh-r.th>0?'+'+(r.targetTh-r.th):r.targetTh-r.th)+')'},
            {key:'n',label:tr('Attacks'),num:true,value:r=>r.n},
            {key:'avg',label:tr('Avg stars'),num:true,value:r=>r.stars/r.n,render:r=>num(r.stars/r.n,2)},
            {key:'dest',label:tr('Avg destruction'),num:true,value:r=>r.dest/r.n,render:r=>num(r.dest/r.n,1)+'%'},
            {key:'triple',label:tr('Three-star rate'),num:true,value:r=>r.triples/r.n,render:r=>pct(r.triples,r.n,1)}
        ];
        const matchTable=mountTable(root.querySelector('#plMatchups'),{columns:matchCols,rows:matchup,caption:tr('Historical TH matchups'),noun:'attacks'});
        const attackTable=mountTable(root.querySelector('#plAttacks'), { columns: atkCols, rows: attacks, caption: tr("War attacks"), noun: 'attacks' });

        const raidCols = [
            { key: 'date', label: tr("Weekend"), value: r => r.raid.startTime, render: r => fmtDate(parseCoc(r.raid.startTime)), exportValue: r => parseCoc(r.raid.startTime).toISOString().slice(0, 10) },
            { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.m.attacks, render: r => `${r.m.attacks}/${r.m.attackLimit + r.m.bonusAttackLimit}` },
            { key: 'gold', label: tr("Capital gold"), num: true, value: r => r.m.capitalResourcesLooted, render: r => num(r.m.capitalResourcesLooted) }
        ];
        if (raids.length) mountTable(root.querySelector('#plRaids'), { columns: raidCols, rows: raids, caption: tr("Raid Weekends"), noun: 'weekends' });

        const title = tr("{0} player report", name);
        bindExports(root, {
            xlsx: () => exportExcel(title, [
                { name: tr("Attacks"), ...tableData(atkCols, attacks) },
                { name: tr('Historical TH matchups'), ...tableData(matchCols,matchup) },
                { name: tr("Raids"), ...tableData(raidCols, raids) },
                ...(showValue||ownProfile?[{ name: tr("Donations by day"), header: [tr("Date"), tr("Donated"), tr("Received"), tr("Trophies")], body: daily.map(d => [d.date, d.donations, d.donations_received, d.trophies]) }]:[])
            ]),
            pdf: () => exportPdf(title, `${tag} · TH${th}`, [
                { title: tr("War attacks"), ...tableData(atkCols, attacks) },
                { title: tr("Raid Weekends"), ...tableData(raidCols, raids) }
            ])
        });
        document.title = tr("{0} · Clan Stats", name);
    }).catch(()=>{if(!cancelled)root.innerHTML=`<a class="back-link" href="#/members">${icons.back}${tr('Members')}</a><p class="empty">${tr('No data')}</p>`;});

    return () => { cancelled = true; };
}

