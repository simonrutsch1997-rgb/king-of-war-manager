import { t as tr } from './i18n.js';
import { esc, num } from './util.js';

export const clanHref = (tag, context='') => '#/clans/'+encodeURIComponent(String(tag||'').replace(/^#/,''))+(context?'/'+encodeURIComponent(context):'');
export const offenseLabels = {healthy:'TH-appropriate',light:'Slightly rushed',rushed:'Rushed',severe:'Heavily rushed',unknown:'Unknown'};
export const offenseColors = {healthy:'win',light:'warn',rushed:'warn',severe:'loss'};
export const categoryLabels = {heroes:'Heroes',troops:'Troops & siege machines',spells:'Spells',pets:'Pets',equipment:'Hero equipment'};
export const scoreText = n => Number.isFinite(n) ? num(n,0)+'%' : '—';
// Same score bands as the overall Rush badge; incomplete values stay neutral.
export const RUSH_GREEN_MIN = 85;
export const offenseScoreColor = n => !Number.isFinite(n) ? 'var(--muted)' : n>=RUSH_GREEN_MIN ? 'var(--good)' : n>=60 ? 'var(--warn)' : 'var(--bad)';

export function rushBadge(profile, th) {
    if (!profile || !Number.isFinite(profile.score) || (th && profile.th !== th)) return `<span class="badge" title="${esc(tr('Offense: no data'))}">Rush —</span>`;
    const status = profile.score >= RUSH_GREEN_MIN ? 'healthy' : profile.score >= 80 ? 'light' : profile.score >= 60 ? 'rushed' : 'severe';
    const detail = [tr(offenseLabels[status]||'Unknown'), tr('Offense compared with TH {0}',profile.target), ...(profile.stale ? [tr('Outdated')] : [])].join(' · ');
    return `<span class="badge ${offenseColors[status]||''}" title="${esc(detail)}">Rush ${num(profile.score,0)} %</span>`;
}

export function offenseDetails(profile) {
    if (!profile?.categories) return '<p class="note">'+tr('No offense data available.')+'</p>';
    return `<div class="stack">
        <div class="row-wrap">${rushBadge(profile)} <span class="note">${tr('Reference: previous TH {0}',profile.target)} · ${esc(profile.fetchedAt?new Date(profile.fetchedAt).toLocaleString(): '—')}</span></div>
        <div class="offense-categories">${Object.entries(categoryLabels).map(([category,label])=>{
            const value=profile.categories[category]?.score;
            const color=offenseScoreColor(value);
            return `<div class="offense-category"><div class="offense-category-value"><span>${tr(label)}</span><b style="color:${color}">${scoreText(value)}</b></div></div>`;
        }).join('')}</div>
        <p class="note">${tr('Offense only; defenses, walls and traps are unavailable. L.A.S.S.I, Mighty Yak and Poison Lizard are excluded. Equipment is informational. Reference data: Goblins Farm, build {0}.',profile.build)}</p>
    </div>`;
}

export async function fetchClanProfile(tag) {
    const res=await fetch('api/scouting/clans/'+encodeURIComponent(tag),{cache:'no-store'});
    if (!res.ok) throw new Error('Clan profile '+res.status);
    return res.json();
}

// One small request at a time: never issue 50 upstream requests in a single Worker.
export async function loadOffense(roster, onBatch, alive=()=>true) {
    const entries=[...new Map(roster.filter(m=>m.tag).map(m=>[m.tag,m])).values()];
    for(let i=0;i<entries.length && alive();i+=5){
        const group=entries.slice(i,i+5);
        let data;
        try {
            const params=new URLSearchParams({tags:group.map(m=>m.tag).join(','),ths:group.map(m=>m.townHallLevel||m.townhallLevel||'').join(',')});
            const res=await fetch('api/scouting/players?'+params,{cache:'no-store'});
            if (!res.ok) throw new Error('Offense '+res.status);
            data=await res.json();
        } catch { data=Object.fromEntries(group.map(m=>[m.tag,null])); }
        if(alive()) onBatch(data);
    }
}

export function trackedPerformance(wars, tag, season=null){
    const map=new Map(), seen=new Set();
    for(const w of wars){
        if(!w.id||seen.has(w.id)||w.state!=='warEnded'||(season&&w.season!==season))continue;
        const side=w.clan?.tag===tag?w.clan:w.opponent?.tag===tag?w.opponent:null;
        const other=side===w.clan?w.opponent:w.clan;
        if(!side?.members?.length)continue;
        seen.add(w.id);
        const targets=new Map((other?.members||[]).map(m=>[m.tag,m.townhallLevel??m.townHallLevel]));
        const apm=w.attacksPerMember||(w.kind==='cwl'?1:2);
        const valid=a=>Number.isInteger(a.stars)&&a.stars>=0&&a.stars<=3&&Number.isFinite(a.destructionPercentage)&&a.destructionPercentage>=0&&a.destructionPercentage<=100&&(a.stars!==3||a.destructionPercentage===100);
        const complete=!w.finalizedFromWarLog&&side.members.length===w.teamSize&&Number.isFinite(side.attacks)&&side.members.reduce((n,m)=>n+(m.attacks||[]).length,0)===side.attacks&&side.members.every(m=>(m.attacks||[]).every(valid));
        for(const m of side.members){
            if(!m.tag)continue;
            const attacks=(m.attacks||[]).filter(valid);
            if(!complete&&!attacks.length)continue;
            const r=map.get(m.tag)||{wars:0,available:0,knownUsed:0,used:0,stars:0,destruction:0,triples:0,matchups:{higher:{n:0,stars:0},same:{n:0,stars:0},lower:{n:0,stars:0}}};
            r.wars++;
            if(complete){r.available+=apm;r.knownUsed+=attacks.length;}
            for(const a of attacks){
                r.used++;r.stars+=a.stars;r.destruction+=a.destructionPercentage;r.triples+=Number(a.stars===3);
                const target=targets.get(a.defenderTag),th=m.townhallLevel??m.townHallLevel;
                if(Number.isFinite(target)&&Number.isFinite(th)){
                    const bucket=r.matchups[target>th?'higher':target<th?'lower':'same'];
                    bucket.n++;bucket.stars+=a.stars;
                }
            }
            map.set(m.tag,r);
        }
    }
    return map;
}

// Current war is deliberately separate from completed-war averages.
export function currentScouting(war, tag) {
    const side=war?.clan?.tag===tag?war.clan:war?.opponent?.tag===tag?war.opponent:null;
    const other=side===war?.clan?war?.opponent:war?.clan;
    if(!side?.members?.length)return new Map();
    const targets=new Map((other?.members||[]).map(m=>[m.tag,m]));
    const apm=war.kind==='cwl'?1:(war.attacksPerMember||2);
    const complete=Number.isFinite(side.attacks)&&side.members.length===war.teamSize&&side.members.reduce((n,m)=>n+(m.attacks||[]).length,0)===side.attacks;
    return new Map(side.members.map(m=>{
        const attacks=(m.attacks||[]).map(a=>({...a,target:targets.get(a.defenderTag)}));
        return [m.tag,{attacks,used:attacks.length,remaining:complete?Math.max(0,apm-attacks.length):null,defense:m.bestOpponentAttack??null,complete}];
    }));
}
