import {t as tr} from '../i18n.js';
import {assetUrl,esc,thImg} from '../util.js';
import {memberTh} from '../cwl-planner.js';

const validTh=n=>Number.isInteger(n)&&n>0;
const validPosition=n=>Number.isInteger(n)&&n>0;
const normalize=m=>({...m,th:memberTh(m)??m.th});
const ranked=members=>members.slice().sort((a,b)=>(b.th||0)-(a.th||0)||(a.name||a.tag||'').localeCompare(b.name||b.tag||''));
const byPosition=members=>members.slice().sort((a,b)=>(validPosition(a.mapPosition)?a.mapPosition:Infinity)-(validPosition(b.mapPosition)?b.mapPosition:Infinity)||(b.th||0)-(a.th||0));
const unique=members=>[...new Map(members.map((m,i)=>[m.tag||i,m])).values()];

// Compare map positions when known, otherwise estimated TH order. A candidate
// is a concrete possible roster, never a mixture of players from several clans.
export function roundComparison(round,planned,teamSize,selectedTag){
    const actualOur=(round.war?.clan?.members||[]).map(normalize);
    const actualEnemy=(round.war?.opponent?.members||[]).map(normalize);
    const candidates=round.fixed&&!round.war||round.war?.state==='warEnded'?[]:round.scenarios||[];
    const scenario=candidates.find(c=>c.tag===selectedTag)||candidates[0];
    const ownConfirmed=round.fixed||round.war?.state==='preparation'&&actualOur.length===teamSize&&planned.length===teamSize&&actualOur.every(m=>planned.some(p=>p.tag===m.tag));
    const ours=unique(ownConfirmed?byPosition(actualOur):round.preserveOwnOrder?planned.map(normalize).sort((a,b)=>(b.th||0)-(a.th||0)):ranked(planned.map(normalize))).slice(0,teamSize);
    const complete=actualEnemy.length===teamSize&&unique(actualEnemy).length===teamSize&&teamSize>0;
    const useActual=complete||actualEnemy.length>0&&(round.fixed||!scenario?.players?.length);
    const theirs=unique(useActual?byPosition(actualEnemy):ranked((scenario?.players||[]).map(normalize))).slice(0,teamSize);
    const actual=complete;
    const mode=actual?'actual':useActual?'partial':scenario?'forecast':'unknown';
    const opponent=useActual?round.war.opponent:scenario||round.war?.opponent||null;
    const toSlots=(members,isActual)=>{
        // CWL snapshots may use sparse positions from the full registered
        // roster (e.g. #42 in a 15-player war). Retain order, not gaps.
        const positions=members.map(m=>m.mapPosition);
        if(isActual&&positions.every(p=>validPosition(p)&&p<=teamSize)&&new Set(positions).size===positions.length)
            return new Map(members.map(m=>[m.mapPosition,m]));
        return new Map(members.map((m,i)=>[i+1,m]));
    };
    const left=toSlots(ours,ownConfirmed),right=toSlots(theirs,useActual);
    const rows=Array.from({length:teamSize},(_,i)=>({position:i+1,ours:left.get(i+1),enemy:right.get(i+1)}));
    const compacted=rows.some(r=>[r.ours,r.enemy].some(m=>validPosition(m?.mapPosition)&&m.mapPosition!==r.position));
    return {mode,opponent,scenario,candidates:useActual?[]:candidates,ourCount:left.size,enemyCount:right.size,rows,compacted};
}

export function lineupPlayerHtml(m,{own=false,core=false,showPosition=false,position=null}={}){
    if(!m)return '<span class="muted">—</span>';
    const name=esc(m.name||m.tag||tr('Unknown'));
    const label=own&&m.tag?'<a class="player-link" href="#/members/'+encodeURIComponent(m.tag.replace(/^#/,''))+'">'+name+'</a>':name;
    return '<div class="cwl-lineup-player">'+(validTh(m.th)?'<img src="'+thImg(m.th)+'" alt="">':'')+
        '<div class="min-w-0"><span class="cwl-lineup-name">'+label+'</span><span class="li-sub">'+(validTh(m.th)?'TH '+m.th:tr('Unknown'))+
        '</span>'+(showPosition&&validPosition(position)?'<span class="li-sub">#'+position+'</span>':'')+(core?'<span class="badge win">'+tr('Protected core')+'</span>':'')+'</div></div>';
}

// Use the same clan badge source as the rest of the dashboard, preferring
// the actual war badge and falling back to the registered CWL clan.
export function roundClanBadge(clan,clans=[],size='small'){
    const registered=clans.find(c=>c.tag===clan?.tag);
    const url=clan?.badgeUrls?.[size]||clan?.badgeUrls?.small||clan?.badgeUrls?.medium||registered?.badgeUrls?.[size]||registered?.badgeUrls?.small||registered?.badgeUrls?.medium;
    if(!url)return '';
    return '<img class="cwl-round-clan-badge" src="'+esc(assetUrl(url))+'" alt="">';
}
